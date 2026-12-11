import { Component, computed, input, linkedSignal, output } from '@angular/core';
import {
  AFTER_SECONDS,
  PAGE_KEYS,
  SCROLL_PERCENTS,
  type Audience,
  type Device,
  type FormTrigger,
  type Frequency,
  type PageKey,
} from '@shared/forms/models/form.models';
import { IconComponent } from '../icon.component';
import { fromLocalInput, toLocalInput } from './dates';
import { ALL_PAGES, allPagesOn, lastShown, shownPages, toggleExcluded, toggleShown } from './pages';

const PAGE_LABELS: Record<PageKey, string> = {
  home: 'Homepage',
  'product-list': 'Product list',
  'product-details': 'Product details',
  about: 'About us',
  contact: 'Contact us',
  cart: 'Cart',
};
const AUDIENCES: Record<Audience, string> = { all: 'All visitors', new: 'New visitors', returning: 'Returning visitors' };
const FREQUENCIES: Record<Frequency, string> = {
  session: 'Once per session',
  always: 'Every eligible visit',
  visitor: 'Once per visitor',
  hours: 'Again some hours after it was closed',
};

type When = 'immediate' | 'delay' | 'scroll' | 'exit' | 'any';
const WHENS: Record<When, string> = {
  immediate: 'Immediately',
  delay: 'After a delay',
  scroll: 'After scrolling',
  exit: 'Exit intent',
  any: 'Any of these, whichever comes first',
};

export function whenOf(t: FormTrigger): When {
  const set: When[] = [];
  if (t.afterSeconds !== null) set.push('delay');
  if (t.scrollPercent !== null) set.push('scroll');
  if (t.exitIntent) set.push('exit');
  if (set.length > 1) return 'any';
  return set.length === 0 || (set[0] === 'delay' && t.afterSeconds === 0) ? 'immediate' : set[0];
}

export const frequencyOf = (t: FormTrigger): Frequency => t.frequency ?? 'hours';

/** The rows of the summary: what was chosen, in words. */
export function describeTrigger(t: FormTrigger): [string, string][] {
  const when: string[] = [];
  if (t.afterSeconds) when.push(`${t.afterSeconds} seconds`);
  if (t.scrollPercent !== null) when.push(`${t.scrollPercent}% scroll`);
  if (t.exitIntent) when.push('exit intent');
  const pages = (list: PageKey[]) => list.map((p) => PAGE_LABELS[p]).join(', ');
  const date = (iso: string) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const frequency = frequencyOf(t);
  return [
    ['Display', when.length && whenOf(t) !== 'immediate' ? `After ${when.join(' or ')}` : 'Immediately'],
    ['Frequency', frequency === 'hours' ? `Again ${t.cooldownHours} hours after it was closed` : FREQUENCIES[frequency]],
    ['Pages', t.pagesShow.length ? pages(t.pagesShow) : 'All pages'],
    ['Excluded', t.pagesHide.length ? pages(t.pagesHide) : 'None'],
    ['Devices', t.devices.length === 2 ? 'Desktop and mobile' : t.devices[0] === 'mobile' ? 'Mobile' : 'Desktop'],
    ['Audience', AUDIENCES[t.audience]],
    ['Schedule', t.startAt || t.endAt ? `${t.startAt ? date(t.startAt) : 'Now'} → ${t.endAt ? date(t.endAt) : 'no end'}` : 'Always available'],
    ['Priority', String(t.priority)],
  ];
}

@Component({
  selector: 'sp-trigger-step',
  imports: [IconComponent],
  template: `
    @let t = trigger();
    <div class="two-columns">
      <section class="card">
        <h2>Display timing &amp; placement</h2>
        <label>
          When to show
          <select (change)="setWhen(value($event))">
            @for (w of whens; track w[0]) {
              <option [value]="w[0]" [selected]="w[0] === when()">{{ w[1] }}</option>
            }
          </select>
        </label>

        @if (when() === 'any') {
          <div class="sub-options">
            <label class="check">
              <input type="checkbox" [checked]="t.afterSeconds !== null" (change)="changed.emit({ afterSeconds: t.afterSeconds === null ? 5 : null })" />
              After a delay
            </label>
            <label class="check">
              <input type="checkbox" [checked]="t.scrollPercent !== null" (change)="changed.emit({ scrollPercent: t.scrollPercent === null ? 50 : null })" />
              After scrolling
            </label>
            <label class="check">
              <input type="checkbox" [checked]="t.exitIntent" (change)="changed.emit({ exitIntent: !t.exitIntent })" />
              Exit intent
            </label>
          </div>
        }
        @if (t.afterSeconds !== null && when() !== 'immediate') {
          <label>
            Delay
            <select (change)="changed.emit({ afterSeconds: number($event) })">
              @for (s of seconds; track s) {
                <option [value]="s" [selected]="s === t.afterSeconds">{{ s }} seconds</option>
              }
            </select>
          </label>
        }
        @if (t.scrollPercent !== null) {
          <label>
            Scroll percentage
            <select (change)="changed.emit({ scrollPercent: number($event) })">
              @for (p of percents; track p) {
                <option [value]="p" [selected]="p === t.scrollPercent">{{ p }}% of page</option>
              }
            </select>
          </label>
        }
        @if (t.exitIntent) {
          <p class="notice">Exit intent works on desktop: the popup opens when the pointer leaves through the top of the page.</p>
        }

        <label>
          Display frequency
          <select (change)="changed.emit({ frequency: frequencyValue($event) })">
            @for (f of frequencies; track f[0]) {
              <option [value]="f[0]" [selected]="f[0] === frequency()">{{ f[1] }}</option>
            }
          </select>
        </label>
        @if (frequency() === 'hours') {
          <label>
            Hours after it was closed
            <input type="number" min="0" max="8760" [value]="t.cooldownHours" (change)="changed.emit({ cooldownHours: clamp($event, 0, 8760) })" />
          </label>
        }
        <label>
          Priority (1 is shown first)
          <input type="number" min="1" max="100" [value]="t.priority" (change)="changed.emit({ priority: clamp($event, 1, 100) })" />
        </label>

        <fieldset>
          <legend>Pages to show</legend>
          <div class="chips">
            <label class="chip">
              <input type="checkbox" [checked]="allOn()" (change)="showAll($event)" />
              All pages
            </label>
            @for (page of pages; track page) {
              <label class="chip">
                <input
                  type="checkbox"
                  [checked]="shown().includes(page)"
                  (change)="changed.emit(toggleShown(t, page))"
                />
                {{ pageLabels[page] }}
              </label>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend>Pages to exclude</legend>
          <div class="chips">
            @for (page of pages; track page) {
              <label class="chip">
                <input
                  type="checkbox"
                  [checked]="t.pagesHide.includes(page)"
                  [disabled]="lastShown(t, page)"
                  [title]="lastShown(t, page) ? 'The popup needs at least one page to show on.' : ''"
                  (change)="changed.emit(toggleExcluded(t, page))"
                />
                {{ pageLabels[page] }}
              </label>
            }
          </div>
        </fieldset>
        <fieldset>
          <legend>Devices</legend>
          <div class="segmented device-choice" role="group" aria-label="Devices">
            @for (d of deviceOptions; track d.value) {
              <button type="button" [attr.aria-pressed]="d.value === device()" (click)="setDevices(d.value)">
                @for (icon of d.icons; track icon) {
                  <sp-icon [name]="icon" [size]="18" />
                }
                {{ d.label }}
              </button>
            }
          </div>
        </fieldset>
      </section>

      <div>
        <section class="card">
          <h2>Availability</h2>
          <label class="check">
            <input type="checkbox" [checked]="scheduling()" (change)="toggleSchedule()" />
            Schedule this form
          </label>
          @if (scheduling()) {
            <label>Start date &amp; time <input type="datetime-local" [value]="local(t.startAt)" (change)="changed.emit({ startAt: utc($event) })" /></label>
            <label>End date &amp; time <input type="datetime-local" [value]="local(t.endAt)" (change)="changed.emit({ endAt: utc($event) })" /></label>
            <p class="muted">In your own time zone. Leave one empty for no limit.</p>
          }
          <label>
            Audience
            <select (change)="changed.emit({ audience: audienceValue($event) })">
              @for (a of audiences; track a[0]) {
                <option [value]="a[0]" [selected]="a[0] === t.audience">{{ a[1] }}</option>
              }
            </select>
          </label>
          <p class="notice">Popups never show on checkout and payment pages, and only one is shown at a time.</p>
        </section>
        <section class="card">
          <h2>Summary</h2>
          <dl class="summary">
            @for (row of summary(); track row[0]) {
              <dt>{{ row[0] }}</dt>
              <dd>{{ row[1] }}</dd>
            }
          </dl>
        </section>
      </div>
    </div>
  `,
})
export class TriggerStepComponent {
  readonly trigger = input.required<FormTrigger>();
  readonly changed = output<Partial<FormTrigger>>();

  protected readonly seconds = AFTER_SECONDS.filter((s) => s > 0);
  protected readonly percents = SCROLL_PERCENTS;
  protected readonly pages = PAGE_KEYS;
  protected readonly pageLabels = PAGE_LABELS;
  protected readonly whens = Object.entries(WHENS);
  protected readonly frequencies = Object.entries(FREQUENCIES);
  protected readonly audiences = Object.entries(AUDIENCES);
  protected readonly deviceOptions = [
    { value: 'mobile', label: 'Mobile', icons: ['mobile'] },
    { value: 'desktop', label: 'Desktop', icons: ['desktop'] },
    { value: 'both', label: 'Both devices', icons: ['mobile', 'desktop'] },
  ] as const;

  protected readonly when = computed(() => whenOf(this.trigger()));
  protected readonly frequency = computed(() => frequencyOf(this.trigger()));
  protected readonly summary = computed(() => describeTrigger(this.trigger()));
  protected readonly device = computed(() => (this.trigger().devices.length === 2 ? 'both' : this.trigger().devices[0]));
  /** Stays on while both dates are still empty. */
  protected readonly scheduling = linkedSignal<boolean, boolean>({
    source: () => !!(this.trigger().startAt || this.trigger().endAt),
    computation: (dated, previous) => dated || (previous?.value ?? false),
  });

  protected setWhen(when: string): void {
    const t = this.trigger();
    const afterSeconds = t.afterSeconds || 5;
    const scrollPercent = t.scrollPercent ?? 50;
    const off = { afterSeconds: null, scrollPercent: null, exitIntent: false };
    const choices: Record<string, Partial<FormTrigger>> = {
      immediate: off,
      delay: { ...off, afterSeconds },
      scroll: { ...off, scrollPercent },
      exit: { ...off, exitIntent: true },
      any: { afterSeconds, scrollPercent },
    };
    this.changed.emit(choices[when]);
  }

  protected toggleSchedule(): void {
    const on = !this.scheduling();
    this.scheduling.set(on);
    if (!on) this.changed.emit({ startAt: null, endAt: null });
  }

  protected setDevices(choice: string): void {
    const devices: Device[] = choice === 'both' ? ['mobile', 'desktop'] : [choice as Device];
    this.changed.emit({ devices });
  }

  protected readonly allOn = computed(() => allPagesOn(this.trigger()));
  protected readonly shown = computed(() => shownPages(this.trigger()));
  protected readonly toggleShown = toggleShown;
  protected readonly toggleExcluded = toggleExcluded;
  protected readonly lastShown = lastShown;

  /** "All pages" (no page excluded) can be switched on; a page ticked or excluded switches it off. */
  protected showAll(event: Event): void {
    (event.target as HTMLInputElement).checked = true;
    if (!this.allOn()) this.changed.emit({ ...ALL_PAGES });
  }

  protected value(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }
  protected number(event: Event): number {
    return Number(this.value(event));
  }
  protected audienceValue(event: Event): Audience {
    return this.value(event) as Audience;
  }
  protected frequencyValue(event: Event): Frequency {
    return this.value(event) as Frequency;
  }
  protected clamp(event: Event, min: number, max: number): number {
    const el = event.target as HTMLInputElement;
    const n = Math.min(max, Math.max(min, Math.round(Number(el.value)) || min));
    el.value = String(n);
    return n;
  }
  protected local(iso: string | null): string {
    return toLocalInput(iso);
  }
  protected utc(event: Event): string | null {
    return fromLocalInput(this.value(event));
  }
}

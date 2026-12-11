import { Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import type { ZbDiscount } from '@zenbasket/zb-sdk';
import { WHEEL, chanceTotal, type WheelSlice } from '@shared/forms/models/form.models';
import { DiscountPickerComponent } from '../discounts/discount-picker.component';
import { usesLeft } from '../discounts/discounts';
import { StoreDiscountsService } from '../discounts/store-discounts.service';
import { FormsApiService } from '../forms-api.service';
import { IconComponent } from '../icon.component';
import { EDITED_FORM_END, EDITED_FORM_ID } from './edited-form';

/**
 * The slices of a wheel: a summary in the settings, and the configuration window where each slice's words, coupon
 * code, chance and winners limit are set (with how many have won each coupon, for a saved form). The chances must
 * add up to 100% before it can be saved.
 */
@Component({
  selector: 'sp-wheel-slices',
  imports: [DiscountPickerComponent, IconComponent],
  template: `
    <div class="slices-field">
      <span class="field-label">{{ label() }}</span>
      <ul class="slice-list">
        @for (s of value(); track $index) {
          <li>
            <span class="slice-text">{{ s.text }}</span>
            <span class="muted">{{ s.coupon || 'No coupon' }} · {{ s.chance }}%{{ s.maxWins ? ' · max ' + s.maxWins + ' winners' : '' }}</span>
            @for (p of problemsOf(s); track p) {
              <small class="warn-text" role="status">{{ p }}</small>
            }
          </li>
        }
      </ul>
      <button type="button" (click)="open()">Configure slices</button>
      @if (hint()) {
        <small class="hint">{{ hint() }}</small>
      }
    </div>

    <dialog #dialog class="wide wheel-config" aria-labelledby="wheel-config-title">
      <div class="page-head">
        <h2 id="wheel-config-title">Wheel of fortune configuration</h2>
        <button type="button" (click)="dialog.close()">Close</button>
      </div>
      <p class="muted small">
        Each slice shows its result text. A slice with a coupon code wins it; leave the code empty for a losing slice. The chances
        must add up to 100%.
      </p>
      <p class="muted small">
        Max winners: set it to the discount's usage limit in your store. Once that many shoppers have won the code, its slice
        is left out of spins; when no coupon is left to win, the popup stops showing. Leave it empty for no limit.
      </p>
      <table class="slice-table">
        <thead>
          <tr>
            <th scope="col">Slice</th>
            <th scope="col">Result text</th>
            <th scope="col">Coupon code</th>
            <th scope="col">Chance (%)</th>
            <th scope="col">Max winners</th>
            @if (wins()) {
              <th scope="col">Won so far</th>
            }
            <th scope="col"><span class="visually-hidden">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          @for (s of draft(); track $index; let i = $index) {
            <tr>
              <td>{{ i + 1 }}</td>
              <td>
                <input
                  type="text"
                  required
                  [attr.maxlength]="max.textMax"
                  [attr.aria-label]="'Slice ' + (i + 1) + ' result text'"
                  [attr.aria-invalid]="!s.text.trim()"
                  [value]="s.text"
                  (input)="set(i, 'text', $event)"
                />
              </td>
              <td>
                <span class="coupon-cell">
                  <input
                    type="text"
                    [attr.maxlength]="max.couponMax"
                    placeholder="None"
                    [attr.aria-label]="'Slice ' + (i + 1) + ' coupon code'"
                    [value]="s.coupon"
                    (input)="set(i, 'coupon', $event)"
                  />
                  @if (canPick) {
                    <button type="button" class="link" [attr.aria-label]="'Choose a discount for slice ' + (i + 1)" (click)="choose(i)">Choose</button>
                  }
                </span>
              </td>
              <td>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  [attr.aria-label]="'Slice ' + (i + 1) + ' chance in percent'"
                  [value]="s.chance"
                  (input)="set(i, 'chance', $event)"
                />
              </td>
              <td>
                <input
                  type="number"
                  class="max-wins"
                  [attr.min]="max.maxWins.min"
                  [attr.max]="max.maxWins.max"
                  step="1"
                  placeholder="No limit"
                  [attr.aria-label]="'Slice ' + (i + 1) + ' max winners'"
                  [disabled]="!s.coupon.trim()"
                  [title]="s.coupon.trim() ? '' : 'Only a slice with a coupon code has winners'"
                  [value]="s.coupon.trim() ? (s.maxWins ?? '') : ''"
                  (input)="set(i, 'maxWins', $event)"
                />
              </td>
              @if (wins(); as won) {
                <td class="won" [class.error-text]="full(s, won)">
                  @if (s.coupon.trim()) {
                    {{ won[s.coupon.trim()] ?? 0 }}{{ full(s, won) ? ' (used up)' : '' }}
                  } @else {
                    <span class="muted">–</span>
                  }
                </td>
              }
              <td>
                <button
                  type="button"
                  class="icon danger-text"
                  [attr.aria-label]="'Remove slice ' + (i + 1)"
                  [disabled]="draft().length <= max.minSlices"
                  (click)="remove(i)"
                >
                  <sp-icon name="delete" [size]="16" />
                </button>
              </td>
            </tr>
          }
        </tbody>
      </table>
      @if (draftProblems().length) {
        <ul class="discount-warnings" role="status">
          @for (p of draftProblems(); track p) {
            <li class="warn-text">{{ p }}</li>
          }
        </ul>
      }
      <sp-discount-picker #picker (picked)="picked($event)" />
      <div class="dialog-foot">
        <button type="button" class="link" [disabled]="draft().length >= max.maxSlices" (click)="add()">
          <sp-icon name="plus" [size]="14" /> Add slice
        </button>
        <span class="total" [class.error-text]="total() !== 100" role="status">
          Total: {{ total() }}%{{ total() === 100 ? '' : ' (must be 100%)' }}
        </span>
        <button type="button" (click)="dialog.close()">Cancel</button>
        <button type="button" class="primary" [disabled]="!valid()" (click)="save()">Save</button>
      </div>
    </dialog>
  `,
})
export class WheelSlicesComponent {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  readonly value = input.required<readonly WheelSlice[]>();
  readonly changed = output<WheelSlice[]>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly picker = viewChild.required(DiscountPickerComponent);
  private readonly discounts = inject(StoreDiscountsService);
  private readonly popupEnd = inject(EDITED_FORM_END);
  protected readonly canPick = this.discounts.available;
  /** The slice a discount is being chosen for. */
  private choosing = -1;
  /** Warnings for the slices being edited, by slice. */
  protected readonly draftProblems = computed(() =>
    this.draft().flatMap((s, i) => this.problemsOf(s).map((p) => `Slice ${i + 1}: ${p}`)),
  );
  private readonly api = inject(FormsApiService);
  private readonly formId = inject(EDITED_FORM_ID);
  protected readonly max = WHEEL;
  protected readonly draft = signal<WheelSlice[]>([]);
  /** Winners so far by coupon code, for a saved form (null while new, loading or unavailable). */
  protected readonly wins = signal<Record<string, number> | null>(null);
  protected readonly total = computed(() => chanceTotal(this.draft()));
  protected readonly valid = computed(
    () =>
      this.total() === 100 &&
      this.draft().every((s) => s.text.trim() && (s.maxWins === undefined || (Number.isInteger(s.maxWins) && s.maxWins >= WHEEL.maxWins.min))),
  );

  constructor() {
    effect(() => {
      const ids = this.value().flatMap((s) => (s.discountId ? [s.discountId] : []));
      if (ids.length) void this.discounts.check(ids);
    });
  }

  /** Why a slice's coupon, picked from a store discount, may not work for shoppers. */
  protected problemsOf(s: WheelSlice): string[] {
    this.discounts.known();
    this.discounts.failed();
    return s.discountId && s.coupon ? this.discounts.problems({ code: s.coupon, discountId: s.discountId, ...(s.maxWins !== undefined ? { maxWins: s.maxWins } : {}) }, this.popupEnd()) : [];
  }

  protected choose(index: number): void {
    this.choosing = index;
    this.picker().open();
  }

  /** The chosen discount's code goes on the slice; its uses left become the winners limit when there is none. */
  protected async picked(d: ZbDiscount): Promise<void> {
    const index = this.choosing;
    if (index < 0) return;
    this.draft.update((slices) => slices.map((s, i) => (i === index ? { ...s, coupon: d.code, discountId: d.id } : s)));
    await this.discounts.check([d.id]);
    const details = this.discounts.known().get(d.id);
    const limit = details ? usesLeft(details) : undefined;
    if (limit === undefined) return;
    const maxWins = Math.min(WHEEL.maxWins.max, Math.max(WHEEL.maxWins.min, limit));
    this.draft.update((slices) =>
      slices.map((s, i) => (i === index && s.discountId === d.id && s.maxWins === undefined ? { ...s, maxWins } : s)),
    );
  }

  protected open(): void {
    this.draft.set(this.value().map((s) => ({ ...s })));
    this.dialog().nativeElement.showModal();
    const id = this.formId();
    this.wins.set(null);
    if (id) {
      // Only a help: the window works the same without it.
      this.api.couponWins(id).then(
        (won) => this.wins.set(won),
        () => this.wins.set(null),
      );
    }
  }

  /** This slice's coupon has as many winners as its limit allows. */
  protected full(s: WheelSlice, won: Record<string, number>): boolean {
    const code = s.coupon.trim();
    return !!code && s.maxWins !== undefined && (won[code] ?? 0) >= s.maxWins;
  }

  protected set(index: number, key: keyof WheelSlice, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    const value =
      key === 'chance'
        ? Math.min(100, Math.max(0, Math.round(Number(raw) || 0)))
        : key === 'maxWins'
          ? raw.trim() === ''
            ? undefined
            : Math.min(WHEEL.maxWins.max, Math.max(WHEEL.maxWins.min, Math.round(Number(raw) || WHEEL.maxWins.min)))
          : raw;
    this.draft.update((slices) =>
      slices.map((s, i) => {
        if (i !== index) return s;
        const next = { ...s, [key]: value };
        // A code typed by hand is no longer the discount's.
        if (key === 'coupon') delete next.discountId;
        return next;
      }),
    );
  }

  protected add(): void {
    this.draft.update((slices) => [...slices, { text: 'Try again', coupon: '', chance: 0 }]);
  }

  protected remove(index: number): void {
    this.draft.update((slices) => slices.filter((_, i) => i !== index));
  }

  protected save(): void {
    if (!this.valid()) return;
    this.changed.emit(
      this.draft().map((s) => {
        const coupon = s.coupon.trim();
        // A winners limit belongs to a coupon: a losing slice has none.
        return {
          text: s.text.trim(),
          coupon,
          chance: s.chance,
          ...(coupon && s.discountId ? { discountId: s.discountId } : {}),
          ...(coupon && s.maxWins !== undefined ? { maxWins: s.maxWins } : {}),
        };
      }),
    );
    this.dialog().nativeElement.close();
  }
}

import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { FormDefinition, FormSettings, FormTrigger } from '@shared/forms/models/form.models';
import { TEMPLATES, TEMPLATE_CATEGORIES, templateCategory } from '@shared/forms/templates/templates';
import { EDITED_FORM_END, EDITED_FORM_ID } from '../editor/edited-form';
import { discountRefs } from '../discounts/discounts';
import { StoreDiscountsService } from '../discounts/store-discounts.service';
import { FormPreviewComponent } from '../form-preview.component';
import { FormsApiService } from '../forms-api.service';
import { IconComponent } from '../icon.component';
import { PagerComponent } from '../pager.component';
import { Paging } from '../paging';
import { SkeletonComponent } from '../skeleton.component';
import { UiService } from '../ui.service';
import { DesignStepComponent } from './design-step.component';
import { AFTER_LABELS, SettingsStepComponent } from './settings-step.component';
import { TriggerStepComponent, describeTrigger } from './trigger-step.component';

const STEPS = ['Select template', 'Design', 'Trigger', 'Settings', 'Finish'] as const;
const DESIGN = 1;

interface Choice {
  id: string;
  name: string;
  own: boolean;
  definition: FormDefinition;
}

const matches = (t: Choice, type: string) => !type || (type === 'own' ? t.own : templateCategory(t.definition) === type);

/** Create: all five steps. Edit: starts at Design, and the template cannot be changed. */
@Component({
  selector: 'sp-form-wizard',
  providers: [
    { provide: EDITED_FORM_ID, useFactory: () => inject(FormWizardComponent).id },
    { provide: EDITED_FORM_END, useFactory: () => inject(FormWizardComponent).endAt },
  ],
  imports: [RouterLink, FormPreviewComponent, DesignStepComponent, IconComponent, PagerComponent, SkeletonComponent, TriggerStepComponent, SettingsStepComponent],
  template: `
    <div class="editor-shell" [class.wizard-shell]="step() !== design">
    <header class="editor-head" #head>
      <button type="button" class="icon back-box" [attr.aria-label]="backLabel()" [title]="backLabel()" (click)="back()">
        <sp-icon name="back" />
      </button>
      @if (id() && !definition()) {
        <!-- An existing form is loading: its name is not known yet. -->
        <h1><span class="visually-hidden">Form</span><i class="sk sk-title" aria-hidden="true"></i></h1>
      } @else {
        <h1>{{ step() === 0 ? 'New form' : name() || 'New form' }}</h1>
      }
      @if (definition()) {
        <span class="status" [class.live]="live()">{{ live() ? 'Live' : 'Unpublished' }}</span>
      }
      <span class="editor-step">Step {{ step() + 1 }} of {{ steps.length }} · {{ steps[step()] }}</span>
      <div class="editor-actions">
        @if (step() === 0) {
          <button type="button" (click)="cancel()">Cancel</button>
        } @else if (step() < 4) {
          <button type="button" [disabled]="saving()" (click)="save(false)">{{ id() ? 'Save' : 'Save draft' }}</button>
          <button type="button" class="primary" (click)="next()">Next: {{ steps[step() + 1] }}</button>
        } @else {
          <button type="button" [disabled]="saving()" (click)="save(false)">Save</button>
          <button type="button" class="primary" [disabled]="saving()" (click)="save(true)">{{ saving() ? 'Saving…' : 'Publish form' }}</button>
        }
      </div>
    </header>
    @if (problem()) {
      <p class="problem" role="alert">{{ problem() }}</p>
    }

    @if (step() === 0) {
      <div class="step-body template-layout">
        <section class="card template-filters">
          <h2 id="type-list-label">Form types</h2>
          <div class="type-list" role="group" aria-labelledby="type-list-label">
            @for (option of typeOptions(); track option.value) {
              <button type="button" class="type-item" [attr.aria-pressed]="type() === option.value" (click)="setType(option.value)">
                {{ option.label }} <span class="count">{{ option.count }}</span>
              </button>
            }
          </div>
          <a class="button" routerLink="/templates/new">+ Create template</a>
        </section>
        <div class="template-results">
          <div class="templates">
            @for (item of templatePages.page().rows; track item.id) {
              <article class="card template-card">
                <div class="thumb" aria-hidden="true" inert><sp-form-preview [definition]="item.definition" page="subscribe" /></div>
                <h3>{{ item.name }}</h3>
                <div class="pair">
                  <button type="button" (click)="openPreview(item)" [attr.aria-label]="'Preview ' + item.name">Preview</button>
                  <button type="button" class="primary" (click)="select(item)" [attr.aria-label]="'Select ' + item.name">Select</button>
                </div>
              </article>
            } @empty {
              <p class="empty">You have no templates of your own yet.</p>
            }
          </div>
          @if (templates().length) {
            <sp-pager [paging]="templatePages" label="Pages of templates" />
          }
        </div>
      </div>
      <dialog #preview class="wide" aria-label="Template preview" (close)="previewing.set(null)">
        @if (previewing(); as item) {
          <div class="page-head">
            <h2>{{ item.name }}</h2>
            <div class="row">
              <button type="button" (click)="preview.close()">Close</button>
              <button type="button" class="primary" (click)="preview.close(); select(item)">Select</button>
            </div>
          </div>
          <sp-form-preview [definition]="item.definition" />
        }
      </dialog>
    } @else if (definition(); as d) {
      @switch (step()) {
        @case (1) {
          <sp-design-step [definition]="d" (changed)="patch($event)" />
        }
        @case (2) {
          <div class="step-body"><sp-trigger-step [trigger]="d.trigger" (changed)="patchTrigger($event)" /></div>
        }
        @case (3) {
          <sp-settings-step [definition]="d" (changed)="patchSettings($event)" />
        }
        @case (4) {
          <div class="builder">
            <aside class="panel editor-panel" aria-label="Review">
              <section class="panel-section">
              <h2>Review configuration</h2>
              @if (defaultName()) {
                <fieldset>
                  <legend>Form name</legend>
                  <div class="name-choice">
                    <button type="button" [attr.aria-pressed]="!customName()" (click)="useDefaultName()">Template name</button>
                    <button type="button" [attr.aria-pressed]="customName()" (click)="customName.set(true)">Custom</button>
                  </div>
                  @if (customName()) {
                    <label>Custom name <input type="text" maxlength="100" [value]="name()" (input)="setName($event)" /></label>
                  } @else {
                    <p class="muted">{{ defaultName() }}</p>
                  }
                </fieldset>
              } @else {
                <label>Form name <input type="text" maxlength="100" [value]="name()" (input)="setName($event)" /></label>
              }
              <dl class="summary">
                <dt>Type</dt>
                <dd>Popup · {{ d.type === 'newsletter' ? 'Newsletter' : 'Notification' }}</dd>
                @for (row of triggerSummary(); track row[0]) {
                  <dt>{{ row[0] }}</dt>
                  <dd>{{ row[1] }}</dd>
                }
                @if (d.type === 'newsletter') {
                  <dt>After submission</dt>
                  <dd>{{ afterLabel(d) }}</dd>
                  <dt>Submission limit</dt>
                  <dd>{{ d.settings.submissionLimit ?? 'Unlimited' }}</dd>
                }
              </dl>
              </section>
              <section class="panel-section">
                <h2>Ready to publish?</h2>
                <p class="muted small">Publishing turns the form on. "Save" keeps it as it is: a new form starts off.</p>
              </section>
            </aside>
            <section class="canvas" aria-label="Preview">
              <sp-form-preview [definition]="d" />
            </section>
          </div>
        }
      }
    } @else {
      <sp-skeleton kind="editor" label="Loading the form…" />
    }
    </div>
  `,
})
export class FormWizardComponent implements OnInit {
  /** Set when editing. */
  readonly id = input<string>();
  /** A shipped template chosen on the forms page ("Use"): the wizard starts at Design with it. */
  readonly template = input<string>();

  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  private readonly discounts = inject(StoreDiscountsService);

  /** When the popup stops showing (its schedule's end), for the coupon checks. */
  readonly endAt = computed(() => this.definition()?.trigger.endAt ?? null);
  protected readonly steps = STEPS;
  /** Where the back arrow goes. */
  protected readonly backLabel = computed(() => {
    const step = this.step();
    if (step === 0 || (step === DESIGN && this.id())) return 'Back to the forms';
    return `Back to ${STEPS[step - 1]}`;
  });
  protected readonly design = DESIGN;
  /** Editing a form that is on: its status in the editor's header. */
  protected readonly live = signal(false);
  private readonly previewDialog = viewChild<ElementRef<HTMLDialogElement>>('preview');
  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');

  constructor() {
    // Each form checks its coupons against the store afresh.
    this.discounts.forget();
    // The header stays at the top while the step scrolls; what sticks below it (the canvas, the template filters)
    // needs its height, which grows when it wraps onto two lines on a narrow screen.
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const head = this.head().nativeElement;
      const observer = new ResizeObserver(() => head.parentElement?.style.setProperty('--editor-head', `${head.offsetHeight}px`));
      observer.observe(head);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
  private readonly own = signal<Choice[]>([]);
  private readonly builtIn: Choice[] = TEMPLATES.map((t) => ({ id: t.id, name: t.name, own: false, definition: t.create() }));

  protected readonly step = signal(0);
  protected readonly type = signal('');
  protected readonly previewing = signal<Choice | null>(null);
  /** Why the step cannot be left, or the form cannot be saved. */
  protected readonly problem = signal('');
  protected readonly definition = signal<FormDefinition | null>(null);
  protected readonly name = signal('');
  /** The template's name, which a new form is called unless "Custom" is chosen on the Finish step. */
  protected readonly defaultName = signal('');
  protected readonly customName = signal(false);
  protected readonly saving = signal(false);
  private readonly dirty = signal(false);
  private version = 0;

  private readonly all = computed(() => [...this.own(), ...this.builtIn]);
  protected readonly templates = computed(() => this.all().filter((t) => matches(t, this.type())));
  protected readonly templatePages = new Paging(this.templates);
  protected readonly typeOptions = computed(() =>
    [
      { value: '', label: 'All' },
      ...TEMPLATE_CATEGORIES,
      { value: 'own', label: 'My templates' },
    ].map((o) => ({ ...o, count: this.all().filter((t) => matches(t, o.value)).length })),
  );
  protected readonly triggerSummary = computed(() => {
    const d = this.definition();
    return d ? describeTrigger(d.trigger) : [];
  });

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) {
      const chosen = this.builtIn.find((t) => t.id === this.template());
      if (chosen) this.select(chosen);
      return this.loadOwnTemplates();
    }
    this.step.set(DESIGN);
    try {
      const form = await this.api.get(id);
      this.version = form.version;
      this.name.set(form.name);
      this.live.set(form.enabled);
      this.definition.set(form.definition);
    } catch (error) {
      this.ui.error(error);
      this.leave();
    }
  }

  /** The shipped templates work without them, so a failure only says so. */
  private async loadOwnTemplates(): Promise<void> {
    try {
      const own = await this.api.templates();
      this.own.set(own.map((t) => ({ id: t.id, name: t.name, own: true, definition: t.definition })));
    } catch (error) {
      this.ui.error(error);
    }
  }

  /** Another form type starts again at its first page; the counts are of every template, not the page. */
  protected setType(type: string): void {
    this.type.set(type);
    this.templatePages.restart();
  }

  protected openPreview(choice: Choice): void {
    this.previewing.set(choice);
    this.previewDialog()?.nativeElement.showModal();
  }

  protected afterLabel(definition: FormDefinition): string {
    return AFTER_LABELS[definition.settings.afterSubmit];
  }

  protected select(choice: Choice): void {
    this.definition.set({ ...structuredClone(choice.definition), templateId: choice.id });
    this.name.set(choice.name);
    this.defaultName.set(choice.name);
    this.customName.set(false);
    this.problem.set('');
    this.dirty.set(true);
    this.step.set(DESIGN);
  }

  protected patch(change: Partial<FormDefinition>): void {
    this.dirty.set(true);
    this.problem.set('');
    this.definition.update((d) => d && { ...d, ...change });
  }
  protected patchTrigger(change: Partial<FormTrigger>): void {
    const d = this.definition();
    if (d) this.patch({ trigger: { ...d.trigger, ...change } });
  }
  protected patchSettings(change: Partial<FormSettings>): void {
    const d = this.definition();
    if (d) this.patch({ settings: { ...d.settings, ...change } });
  }
  protected useDefaultName(): void {
    this.customName.set(false);
    this.name.set(this.defaultName());
    this.dirty.set(true);
  }

  protected setName(event: Event): void {
    this.dirty.set(true);
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected next(): void {
    this.problem.set(this.check(this.step()));
    if (!this.problem()) this.step.update((s) => s + 1);
  }

  /** Checks the step before leaving it; the server checks everything again. */
  private check(step: number): string {
    const d = this.definition();
    if (!d) return '';
    const { trigger, settings } = d;
    if (step === 2) {
      if (!trigger.devices.length) return 'Choose at least one device.';
      if (trigger.startAt && trigger.endAt && trigger.endAt <= trigger.startAt) return 'The end date must be after the start date.';
    }
    if (step === 3) {
      if (settings.afterSubmit === 'redirect' && !settings.redirectUrl) return 'Enter the page to redirect to.';
      const limit = settings.submissionLimit;
      if (limit !== null && Number.isNaN(limit)) return 'Set submission limit is required';
      if (limit !== null && (!Number.isInteger(limit) || limit < 1)) return 'Invalid input';
    }
    return '';
  }

  protected async back(): Promise<void> {
    this.problem.set('');
    if (this.step() > DESIGN || (this.step() === DESIGN && !this.id())) {
      this.step.update((s) => s - 1);
      return;
    }
    await this.cancel();
  }

  protected async cancel(): Promise<void> {
    if (this.dirty() && !(await this.ui.confirm('Leave without saving? Your changes will be lost.'))) return;
    this.leave();
  }

  /** From any step. The first step with a problem is opened. */
  protected async save(publish: boolean): Promise<void> {
    const definition = this.definition();
    const name = this.name().trim();
    if (!definition) return;
    for (const step of [2, 3]) {
      const problem = this.check(step);
      if (!problem) continue;
      this.step.set(step);
      return this.problem.set(problem);
    }
    if (!name) {
      this.step.set(4);
      return this.problem.set('Enter a form name.');
    }
    const id = this.id();
    this.saving.set(true);
    try {
      if (!(await this.couponsOk())) return;
      const saved = id ? await this.api.update(id, name, definition, this.version) : await this.api.create(name, definition);
      if (publish) await this.api.setEnabled(saved.id, true);
      this.ui.success(publish ? 'Form published successfully.' : id ? 'Form updated successfully.' : 'Form created successfully.');
      this.leave();
    } catch (error) {
      this.problem.set((error as Error).message || 'Unable to save the form. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }

  /**
   * Coupons picked from store discounts are checked against the store again before a save. Problems only warn: the
   * merchant may save anyway (a discount can be fixed in the store later).
   */
  private async couponsOk(): Promise<boolean> {
    const definition = this.definition();
    const refs = definition ? discountRefs(definition.design) : [];
    if (!refs.length || !this.discounts.available) return true;
    await this.discounts.check(refs.map((r) => r.discountId), true);
    const problems = [...new Set(refs.flatMap((r) => this.discounts.problems(r, this.endAt())))];
    if (!problems.length) return true;
    const shown = problems.slice(0, 3).join(' ') + (problems.length > 3 ? ` (and ${problems.length - 3} more)` : '');
    return this.ui.confirm(`Some coupons may not work for shoppers. ${shown} Save anyway?`);
  }

  private leave(): void {
    void this.router.navigateByUrl('/forms');
  }
}

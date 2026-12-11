import { Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import type { FormDefinition } from '@shared/forms/models/form.models';
import { TEMPLATE_CATEGORIES, blankDefinition, templateById, templateCategory, type TemplateCategory } from '@shared/forms/templates/templates';
import { FormsApiService } from '../forms-api.service';
import { UiService } from '../ui.service';
import { DesignStepComponent } from '../wizard/design-step.component';
import { SkeletonComponent } from '../skeleton.component';

/** Creates a template (blank, or from a ready-made one) or edits one of the merchant's own. */
@Component({
  selector: 'sp-template-editor',
  imports: [DesignStepComponent, SkeletonComponent],
  template: `
    <header class="page-head">
      <div>
        <h1>{{ id() ? 'Edit template' : 'Create template' }}</h1>
        <p>Click a component in the preview, or in the list, to edit it.</p>
      </div>
      <div class="row">
        <button type="button" (click)="cancel()">Cancel</button>
        <button type="button" class="primary" [disabled]="saving() || !definition()" (click)="save()">
          {{ saving() ? 'Saving…' : 'Save template' }}
        </button>
      </div>
    </header>
    @if (definition(); as d) {
      <section class="card row template-head">
        <label>Template name <input type="text" maxlength="100" [value]="name()" (input)="setName($event)" /></label>
        @if (!id() && !from()) {
          <div class="segmented" role="group" aria-label="Template type">
            @for (c of categories; track c.value) {
              <button type="button" [attr.aria-pressed]="category() === c.value" (click)="setType(c.value)">{{ c.label }}</button>
            }
          </div>
        }
      </section>
      <!-- A new start: the design step begins again (its page, step and undo history). -->
      @for (start of [started()]; track start) {
        <sp-design-step [definition]="d" (changed)="patch($event)" />
      }
    } @else {
      <sp-skeleton kind="editor" label="Loading the template…" />
    }
  `,
})
export class TemplateEditorComponent implements OnInit {
  /** Set when editing. */
  readonly id = input<string>();
  /** Set when starting from a ready-made template (query parameter). */
  readonly from = input<string>();

  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly categories = TEMPLATE_CATEGORIES;
  protected readonly definition = signal<FormDefinition | null>(null);
  /** Read from the design, as in the template list: a newsletter with a wheel is Spin to Win, with steps Multi-step. */
  protected readonly category = computed(() => {
    const d = this.definition();
    return d ? templateCategory(d) : null;
  });
  protected readonly started = signal(0);
  protected readonly name = signal('');
  protected readonly saving = signal(false);
  private readonly dirty = signal(false);
  private version = 0;

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) {
      const base = templateById(this.from() ?? '');
      this.definition.set(base?.create() ?? blankDefinition('newsletter'));
      this.name.set(base ? `My ${base.name}` : '');
      return;
    }
    try {
      const template = await this.api.template(id);
      this.version = template.version;
      this.name.set(template.name);
      this.definition.set(template.definition);
    } catch (error) {
      this.ui.error(error);
      this.leave();
    }
  }

  protected patch(change: Partial<FormDefinition>): void {
    this.dirty.set(true);
    this.definition.update((d) => d && { ...d, ...change });
  }

  protected setName(event: Event): void {
    this.dirty.set(true);
    this.name.set((event.target as HTMLInputElement).value);
  }

  /** Each type starts from its own blank design, so changing the type starts over. */
  protected async setType(type: TemplateCategory): Promise<void> {
    if (type === this.category()) return;
    if (this.dirty() && !(await this.ui.confirm('Changing the type starts the design over. Continue?'))) return;
    this.definition.set(blankDefinition(type));
    this.started.update((n) => n + 1);
    this.dirty.set(false);
  }

  protected async save(): Promise<void> {
    const definition = this.definition();
    const name = this.name().trim();
    if (!definition) return;
    if (!name) return this.ui.error(new Error('Enter a template name.'));
    const id = this.id();
    this.saving.set(true);
    try {
      if (id) await this.api.updateTemplate(id, name, definition, this.version);
      else await this.api.createTemplate(name, definition);
      this.ui.success(id ? 'Template updated successfully.' : 'Template created successfully.');
      this.leave();
    } catch (error) {
      this.ui.error(error);
    } finally {
      this.saving.set(false);
    }
  }

  protected async cancel(): Promise<void> {
    if (this.dirty() && !(await this.ui.confirm('Leave without saving? Your changes will be lost.'))) return;
    this.leave();
  }

  private leave(): void {
    void this.router.navigateByUrl('/templates');
  }
}

import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FormDefinition, TemplateRecord } from '@shared/forms/models/form.models';
import { TEMPLATES, TEMPLATE_CATEGORIES, templateCategory } from '@shared/forms/templates/templates';
import { FormPreviewComponent } from '../form-preview.component';
import { FormsApiService } from '../forms-api.service';
import { IconComponent } from '../icon.component';
import { PagerComponent } from '../pager.component';
import { Paging } from '../paging';
import { SkeletonComponent } from '../skeleton.component';
import { UiService } from '../ui.service';

/** The merchant's own templates, and the shipped ones to start from. */
@Component({
  selector: 'sp-templates-list',
  imports: [RouterLink, FormPreviewComponent, IconComponent, PagerComponent, SkeletonComponent],
  host: { class: 'home' },
  template: `
    <header class="page-head">
      <div>
        <a class="link back-link" routerLink="/forms"><sp-icon name="back" [size]="16" />Back to forms</a>
        <h1>Templates</h1>
        <p>Design a template once and use it for as many forms as you like.</p>
      </div>
      <a class="primary" routerLink="/templates/new"><sp-icon name="plus" [size]="16" />Create template</a>
    </header>

    <div class="section-head">
      <h2>My templates @if (own().length) {<span class="count">{{ own().length }}</span>}</h2>
    </div>
    @if (loading()) {
      <sp-skeleton kind="cards" label="Loading your templates…" />
    } @else if (failed()) {
      <div class="card empty" role="alert">
        <p>{{ failed() }}</p>
        <button type="button" (click)="load()">Try again</button>
      </div>
    } @else if (!own().length) {
      <p class="card empty">You have no templates yet. Create one, or customize a ready-made template below.</p>
    } @else {
      <div class="starters">
        @for (template of ownPages.page().rows; track template.id) {
          <article class="card starter">
            <div class="thumb" aria-hidden="true" inert><sp-form-preview [definition]="template.definition" page="subscribe" /></div>
            <div class="starter-body">
              <div>
                <h3>{{ template.name }}</h3>
                <span>{{ kind(template.definition) }}</span>
              </div>
              <div class="row-buttons" (focusout)="leaveMenu($event)" (keydown.escape)="closeMenu(more)">
                <a class="button" [routerLink]="['/templates', template.id, 'edit']" [attr.aria-label]="'Edit ' + template.name">Edit</a>
                <button
                  #more
                  type="button"
                  class="icon-button"
                  title="More"
                  [attr.aria-label]="'More for ' + template.name"
                  [attr.aria-expanded]="menuFor() === template.id"
                  [attr.aria-controls]="'menu-' + template.id"
                  (click)="menuFor.set(menuFor() === template.id ? null : template.id)"
                >
                  <sp-icon name="dots" [size]="16" />
                </button>
                @if (menuFor() === template.id) {
                  <div class="row-menu" [id]="'menu-' + template.id">
                    <button type="button" (click)="duplicate(template)">Duplicate</button>
                    <button type="button" class="danger-text" (click)="remove(template)">Delete</button>
                  </div>
                }
              </div>
            </div>
          </article>
        }
      </div>
      <sp-pager [paging]="ownPages" label="Pages of my templates" />
    }

    <div class="section-head">
      <h2>Ready-made templates <span class="count">{{ shipped.length }}</span></h2>
    </div>
    <div class="starters">
      @for (template of shippedPages.page().rows; track template.id) {
        <article class="card starter">
          <div class="thumb" aria-hidden="true" inert><sp-form-preview [definition]="template.definition" page="subscribe" /></div>
          <div class="starter-body">
            <div>
              <h3>{{ template.name }}</h3>
              <span>{{ kind(template.definition) }}</span>
            </div>
            <a class="button" routerLink="/templates/new" [queryParams]="{ from: template.id }" [attr.aria-label]="'Customize ' + template.name">Customize</a>
          </div>
        </article>
      }
    </div>
    <sp-pager [paging]="shippedPages" label="Pages of ready-made templates" />
  `,
})
export class TemplatesListComponent {
  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);

  protected readonly shipped = TEMPLATES.map((t) => ({ id: t.id, name: t.name, definition: t.create() }));
  protected readonly own = signal<TemplateRecord[]>([]);
  protected readonly ownPages = new Paging(this.own);
  protected readonly shippedPages = new Paging(() => this.shipped);
  protected readonly loading = signal(true);
  protected readonly failed = signal('');
  /** The template whose menu (Duplicate, Delete) is open. */
  protected readonly menuFor = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set('');
    try {
      this.own.set(await this.api.templates());
      this.ownPages.settle(); // Deleting the last template of the last page shows the page before it.
    } catch (error) {
      this.failed.set((error as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected kind(definition: FormDefinition): string {
    const category = templateCategory(definition);
    return TEMPLATE_CATEGORIES.find((c) => c.value === category)?.label ?? '';
  }

  protected leaveMenu(event: FocusEvent): void {
    const to = event.relatedTarget as Node | null;
    if (!to || !(event.currentTarget as HTMLElement).contains(to)) this.menuFor.set(null);
  }
  protected closeMenu(button: HTMLButtonElement): void {
    if (this.menuFor() === null) return;
    this.menuFor.set(null);
    button.focus();
  }

  protected duplicate(template: TemplateRecord): Promise<void> {
    return this.run(() => this.api.duplicateTemplate(template.id), 'Template duplicated successfully.');
  }

  protected async remove(template: TemplateRecord): Promise<void> {
    this.menuFor.set(null);
    const ok = await this.ui.confirm(`Delete the template "${template.name}"? Forms made from it are not changed. This action cannot be undone.`);
    if (ok) await this.run(() => this.api.removeTemplate(template.id), 'Template deleted successfully.');
  }

  private async run(action: () => Promise<unknown>, message: string): Promise<void> {
    this.menuFor.set(null);
    try {
      await action();
      this.ui.success(message);
    } catch (error) {
      this.ui.error(error);
    }
    await this.load();
  }
}

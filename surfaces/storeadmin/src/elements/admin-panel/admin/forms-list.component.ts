import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CATEGORY_LABELS, conversionRate, type Analytics, type FormCategory, type FormListCounts, type FormListItem } from '@shared/forms/models/form.models';
import { TEMPLATES, TEMPLATE_CATEGORIES, templateCategory } from '@shared/forms/templates/templates';
import { FormPreviewComponent } from './form-preview.component';
import { FormsApiService } from './forms-api.service';
import {
  PAGE_SIZES,
  SORTS,
  STATUS_LABELS,
  STATUS_TABS,
  lastDays,
  pageButtons,
  previousPeriod,
  statusNote,
  statusOf,
  trend,
  updatedAgo,
  type Page,
  type SortKey,
  type StatusTab,
} from './forms-table';
import { IconComponent } from './icon.component';
import { SkeletonComponent } from './skeleton.component';
import { SiteStatusService } from './site-status.service';
import { UiService } from './ui.service';

const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'custom', label: 'Custom range' },
];
/** How long typing in the search waits before asking the Worker. */
const SEARCH_DELAY_MS = 250;
/** Most form ids one bulk-delete request may carry (the Worker's `bulkDeleteSchema` limit). */
const BULK_DELETE_LIMIT = 80;
/** The four templates a new store is offered first: one of each kind. */
const STARTERS = ['welcome-offer', 'classic-spin', 'flash-sale', 'birthday-rewards'];

/** The plugin's first page: a welcome while the store has no forms, then the forms with their numbers. */
@Component({
  selector: 'sp-forms-list',
  imports: [RouterLink, IconComponent, FormPreviewComponent, SkeletonComponent],
  host: { class: 'home' },
  template: `
    @if (!loaded()) {
      @if (failed()) {
        <div class="card empty" role="alert">
          <p>{{ failed() }}</p>
          <button type="button" (click)="load()">Try again</button>
        </div>
      } @else {
        <sp-skeleton kind="forms" label="Loading your forms…" />
      }
    } @else if (!counts().all) {
      <section class="card welcome" aria-labelledby="welcome-title">
        <div>
          <h1 id="welcome-title">Grow your list with your first popup</h1>
          <p>Show an offer, collect emails and hand out coupons, without touching your theme.</p>
          <ol class="first-steps">
            <li><span class="num" aria-hidden="true">1</span><span><b>Pick a template</b> from {{ templateCount }} ready designs</span></li>
            <li><span class="num" aria-hidden="true">2</span><span><b>Make it yours</b> with your words, colors and coupon</span></li>
            <li><span class="num" aria-hidden="true">3</span><span><b>Choose when it shows</b>, then publish</span></li>
          </ol>
          <div class="row">
            <a class="primary" routerLink="/forms/new"><sp-icon name="plus" [size]="16" />Create your first form</a>
            <a class="button" routerLink="/templates">Browse templates</a>
          </div>
        </div>
        <div class="welcome-art" aria-hidden="true">
          <div class="bar"><i></i><i></i><i></i></div>
          <div class="screen">
            <div class="mini"><small>Welcome offer</small><strong>10% OFF</strong><span class="field"></span><span class="go"></span></div>
          </div>
        </div>
      </section>

      <div class="section-head">
        <h2>Start from a template</h2>
        <a class="link" routerLink="/forms/new">See all {{ templateCount }} templates</a>
      </div>
      <div class="starters">
        @for (item of starters; track item.id) {
          <article class="card starter">
            <div class="thumb" aria-hidden="true" inert><sp-form-preview [definition]="item.definition" page="subscribe" /></div>
            <div class="starter-body">
              <div>
                <h3>{{ item.name }}</h3>
                <span>{{ item.kind }}</span>
              </div>
              <a class="button" routerLink="/forms/new" [queryParams]="{ template: item.id }" [attr.aria-label]="'Use ' + item.name">Use</a>
            </div>
          </article>
        }
      </div>
      <p class="card tip"><sp-icon name="tip" />Popups never show on checkout or payment pages, and only one shows at a time.</p>
    } @else {
      <header class="page-head">
        <div>
          <h1>Forms</h1>
          <p>Collect emails and show offers to your shoppers.</p>
        </div>
        <div class="row">
          <div class="select-wrap">
            <sp-icon name="calendar" [size]="16" />
            <select aria-label="Reporting period" (change)="setRange(value($event))">
              @for (option of ranges; track option.value) {
                <option [value]="option.value" [selected]="option.value === range()">{{ option.label }}</option>
              }
            </select>
          </div>
          <a class="button" routerLink="/templates"><sp-icon name="grid" [size]="16" />Templates</a>
          <a class="primary" routerLink="/forms/new"><sp-icon name="plus" [size]="16" />New form</a>
        </div>
      </header>
      @if (range() === 'custom') {
        <div class="row custom-range" role="group" aria-label="Custom range">
          <label>From <input type="date" [value]="from()" [max]="to()" (change)="setDay(from, $event)" /></label>
          <label>To <input type="date" [value]="to()" [min]="from()" (change)="setDay(to, $event)" /></label>
        </div>
      }

      <section class="kpis" aria-label="Performance">
        @for (kpi of kpis(); track kpi.label) {
          <div class="card kpi">
            <span>{{ kpi.label }}</span>
            <strong>{{ kpi.value }}@if (kpi.of) {<span class="of">{{ kpi.of }}</span>}</strong>
            <small [class]="kpi.direction">{{ kpi.note }}</small>
          </div>
        }
      </section>

      <section class="card forms-card" aria-label="Forms">
        <div class="status-tabs" role="tablist" aria-label="Status" (keydown)="tabKeys($event)">
          @for (item of tabs; track item.key) {
            <button
              type="button"
              role="tab"
              class="status-tab"
              aria-controls="forms-panel"
              [attr.aria-selected]="tab() === item.key"
              [attr.tabindex]="tab() === item.key ? 0 : -1"
              (click)="setTab(item.key)"
            >
              {{ item.label }} <span class="count">{{ counts()[item.key] }}</span>
            </button>
          }
        </div>
        <div id="forms-panel" role="tabpanel" [attr.aria-label]="tabLabel()">
          <div class="tools">
            <div class="search">
              <sp-icon name="search" [size]="16" />
              <input type="search" aria-label="Search forms" placeholder="Search forms" [value]="search()" (input)="setSearch($event)" />
            </div>
            <select aria-label="Type" (change)="setType(value($event))">
              <option value="" [selected]="!type()">All types</option>
              @for (c of categories; track c.value) {
                <option [value]="c.value" [selected]="type() === c.value">{{ c.label }}</option>
              }
            </select>
            @if (selected().size) {
              <button type="button" class="danger-outline" (click)="removeSelected()">Delete {{ selected().size }} selected</button>
            }
            <select class="sort" aria-label="Sort" (change)="setSort(value($event))">
              @for (option of sorts; track option.key) {
                <option [value]="option.key" [selected]="option.key === sort()">Sort: {{ option.label }}</option>
              }
            </select>
          </div>

          @if (failed()) {
            <div class="empty" role="alert">
              <p>{{ failed() }}</p>
              <button type="button" (click)="load()">Try again</button>
            </div>
          } @else if (!page().total) {
            <div class="empty">
              <p>{{ search() ? 'No forms match your search.' : 'No forms match the selected filters.' }}</p>
              <button type="button" class="link" (click)="clearFilters()">Clear filters</button>
            </div>
          } @else {
            <div class="table-wrap">
              <table [attr.aria-busy]="loading()">
                <thead>
                  <tr>
                    <th class="pick">
                      <input type="checkbox" aria-label="Select all forms on this page" [checked]="allSelected()" (change)="toggleAll()" />
                    </th>
                    <th>Form</th>
                    <th>Status</th>
                    <th class="num" [attr.aria-sort]="sort() === 'views' ? 'descending' : null">
                      <span class="sorted">Views @if (sort() === 'views') {<sp-icon name="down" [size]="12" />}</span>
                    </th>
                    <th class="num" [attr.aria-sort]="sort() === 'submissions' ? 'descending' : null">
                      <span class="sorted">Submissions @if (sort() === 'submissions') {<sp-icon name="down" [size]="12" />}</span>
                    </th>
                    <th>Coupon</th>
                    <th [attr.aria-sort]="sort() === 'updated' ? 'descending' : null">
                      <span class="sorted">Last updated @if (sort() === 'updated') {<sp-icon name="down" [size]="12" />}</span>
                    </th>
                    <th><span class="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (form of page().rows; track form.id; let i = $index; let count = $count) {
                    @let status = statusOf(form);
                    <tr>
                      <td class="pick">
                        <input type="checkbox" [attr.aria-label]="'Select ' + form.name" [checked]="selected().has(form.id)" (change)="toggle(form.id)" />
                      </td>
                      <td>
                        <div class="form-cell">
                          <span class="form-thumb" aria-hidden="true"><i [style.background]="form.background"></i></span>
                          <div>
                            <a class="form-title" [routerLink]="['/forms', form.id, 'edit']">{{ form.name }}</a>
                            <span>{{ categoryLabels[form.category] }}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span [class]="'pill ' + status">{{ statusLabels[status] }}</span>
                        <span class="under">{{ note(form) }}</span>
                      </td>
                      <td class="num">{{ form.views.toLocaleString() }}</td>
                      <td class="num">
                        @if (form.type === 'notification') {
                          <span class="faint">—</span>
                        } @else {
                          {{ form.submissions.toLocaleString() }}
                          @if (form.views) {
                            <span class="under">{{ rate(form) }}%</span>
                          }
                        }
                      </td>
                      <td>
                        @if (form.coupon) {
                          <code class="code">{{ form.coupon }}</code>
                        } @else {
                          <span class="faint">—</span>
                        }
                      </td>
                      <td>{{ ago(form) }}</td>
                      <td>
                        <div class="row-buttons" (focusout)="leaveMenu($event)" (keydown.escape)="closeMenu(more)">
                          <a class="button" [routerLink]="['/forms', form.id, 'edit']" [attr.aria-label]="'Edit ' + form.name">Edit</a>
                          <a class="button icon-button" [routerLink]="['/forms', form.id, 'view']" title="Details" [attr.aria-label]="'Details of ' + form.name">
                            <sp-icon name="view" [size]="16" />
                          </a>
                          <button
                            #more
                            type="button"
                            class="icon-button"
                            title="More"
                            [attr.aria-label]="'More for ' + form.name"
                            [attr.aria-expanded]="menuFor() === form.id"
                            [attr.aria-controls]="'menu-' + form.id"
                            (click)="menuFor.set(menuFor() === form.id ? null : form.id)"
                          >
                            <sp-icon name="dots" [size]="16" />
                          </button>
                          @if (menuFor() === form.id) {
                            <div class="row-menu" [id]="'menu-' + form.id" [class.up]="count > 3 && i >= count - 2">
                              <button type="button" (click)="setEnabled(form)">{{ form.enabled ? 'Turn off' : 'Turn on' }}</button>
                              <button type="button" (click)="duplicate(form)">Duplicate</button>
                              <button type="button" class="danger-text" (click)="remove(form)">Delete</button>
                            </div>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="pager">
              <label class="per-page">
                Rows per page
                <select (change)="setPageSize(value($event))">
                  @for (size of pageSizes; track size) {
                    <option [value]="size" [selected]="size === pageSize()">{{ size }}</option>
                  }
                </select>
              </label>
              <span role="status">Showing <b>{{ page().first }}–{{ page().last }}</b> of {{ page().total }}</span>
              <nav class="pages" aria-label="Pages">
                <button type="button" class="page" aria-label="Previous page" [disabled]="page().page === 1" (click)="goTo(page().page - 1)"><sp-icon name="prev" [size]="16" /></button>
                @for (button of buttons(); track $index) {
                  @if (button === 'gap') {
                    <span class="gap" aria-hidden="true">…</span>
                  } @else {
                    <button
                      type="button"
                      class="page"
                      [attr.aria-label]="'Page ' + button"
                      [attr.aria-current]="button === page().page ? 'page' : null"
                      (click)="goTo(button)"
                    >
                      {{ button }}
                    </button>
                  }
                }
                <button type="button" class="page" aria-label="Next page" [disabled]="page().page === page().pages" (click)="goTo(page().page + 1)"><sp-icon name="next" [size]="16" /></button>
              </nav>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class FormsListComponent {
  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);
  private readonly site = inject(SiteStatusService);

  protected readonly ranges = RANGES;
  protected readonly tabs = STATUS_TABS;
  protected readonly sorts = SORTS;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly categoryLabels = CATEGORY_LABELS;
  protected readonly categories = (Object.keys(CATEGORY_LABELS) as FormCategory[]).map((value) => ({ value, label: CATEGORY_LABELS[value] }));
  protected readonly templateCount = TEMPLATES.length;
  protected readonly starters = STARTERS.flatMap((id) => {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return [];
    const definition = t.create();
    const kind = TEMPLATE_CATEGORIES.find((c) => c.value === templateCategory(definition))?.label ?? '';
    return [{ id, name: t.name, definition, kind }];
  });

  /**
   * The page shown. The Worker filters, sorts and pages (`GET /admin/forms`): only this page's forms are here, with
   * how many match (`total`) and how many of the store's forms are in each tab (`counts`).
   */
  protected readonly rows = signal<FormListItem[]>([]);
  protected readonly total = signal(0);
  protected readonly counts = signal<FormListCounts>({ all: 0, live: 0, scheduled: 0, off: 0 });
  protected readonly stats = signal<Analytics | null>(null);
  protected readonly loaded = signal(false);
  protected readonly loading = signal(true);
  protected readonly failed = signal('');
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly menuFor = signal<string | null>(null);

  protected readonly range = signal('30');
  protected readonly from = signal(lastDays(30, Date.now()).from);
  protected readonly to = signal(lastDays(30, Date.now()).to);
  protected readonly tab = signal<StatusTab>('all');
  protected readonly search = signal('');
  protected readonly type = signal<'' | FormCategory>('');
  protected readonly sort = signal<SortKey>('updated');
  protected readonly pageSize = signal<number>(PAGE_SIZES[0]);
  private readonly pageNumber = signal(1);
  /** Statuses and times are worked out against this; it moves on with every load. */
  private readonly now = signal(Date.now());
  /** The latest request of each kind; an older answer arriving later is dropped. */
  private pageRequest = 0;
  private statsRequest = 0;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly page = computed<Page<FormListItem>>(() => {
    const rows = this.rows();
    const start = (this.pageNumber() - 1) * this.pageSize();
    return {
      rows,
      page: this.pageNumber(),
      pages: Math.max(1, Math.ceil(this.total() / this.pageSize())),
      total: this.total(),
      first: rows.length ? start + 1 : 0,
      last: start + rows.length,
    };
  });
  protected readonly buttons = computed(() => pageButtons(this.page().page, this.page().pages));
  protected readonly tabLabel = computed(() => `${STATUS_TABS.find((t) => t.key === this.tab())?.label} forms`);
  protected readonly allSelected = computed(() => {
    const rows = this.page().rows;
    return rows.length > 0 && rows.every((f) => this.selected().has(f.id));
  });
  private readonly period = computed(() => (this.range() === 'custom' ? 'previous period' : `previous ${this.range()} days`));
  protected readonly kpis = computed(() => {
    const now = this.stats()?.current ?? { views: 0, submissions: 0, conversionRate: 0 };
    const before = this.stats()?.compare ?? null;
    const change = (a: number, b: number | undefined) => (b === undefined ? { text: '', direction: 'flat' } : trend(a, b, this.period()));
    const views = change(now.views, before?.views);
    const submissions = change(now.submissions, before?.submissions);
    return [
      { label: 'Views', value: now.views.toLocaleString(), of: '', note: views.text, direction: views.direction },
      { label: 'Submissions', value: now.submissions.toLocaleString(), of: '', note: submissions.text, direction: submissions.direction },
      { label: 'Conversion rate', value: `${now.conversionRate}%`, of: '', note: 'Submissions ÷ views', direction: 'flat' },
      { label: 'Live forms', value: `${this.counts().live}`, of: `of ${this.counts().all}`, note: 'One shows at a time', direction: 'flat' },
    ];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
    void this.load();
  }

  /** The page and the numbers of the period. */
  protected async load(): Promise<void> {
    this.failed.set('');
    await Promise.all([this.loadPage(), this.loadStats()]);
  }

  /** The page asked for, with the tab, search, type and sort chosen. A page past the last gives the last. */
  private async loadPage(): Promise<void> {
    const request = ++this.pageRequest;
    this.loading.set(true);
    try {
      const result = await this.api.list({
        status: this.tab(),
        search: this.search().trim(),
        category: this.type(),
        sort: this.sort(),
        page: this.pageNumber(),
        pageSize: this.pageSize(),
        from: this.from(),
        to: this.to(),
      });
      if (request !== this.pageRequest) return; // Something else was asked for meanwhile.
      this.now.set(Date.now());
      this.rows.set(result.rows);
      this.total.set(result.total);
      this.counts.set(result.counts);
      // Deleting the last form of the last page: the Worker gives the page before it.
      this.pageNumber.set(result.page);
      this.loaded.set(true);
      this.site.liveForms.set(result.counts.live);
    } catch (error) {
      if (request === this.pageRequest) this.failed.set((error as Error).message);
    } finally {
      if (request === this.pageRequest) this.loading.set(false);
    }
  }

  private async loadStats(): Promise<void> {
    const request = ++this.statsRequest;
    const range = { from: this.from(), to: this.to() };
    try {
      const stats = await this.api.analytics({ ...range, ...previousPeriod(range.from, range.to) });
      if (request === this.statsRequest) this.stats.set(stats);
    } catch (error) {
      if (request === this.statsRequest) this.failed.set((error as Error).message);
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected setRange(value: string): void {
    this.range.set(value);
    if (value === 'custom') return; // The dates stay as they are until one is changed.
    const days = lastDays(Number(value), Date.now());
    this.from.set(days.from);
    this.to.set(days.to);
    void this.load();
  }

  protected setDay(target: typeof this.from, event: Event): void {
    const value = this.value(event);
    if (!value) return;
    target.set(value);
    if (this.from() > this.to()) (target === this.from ? this.to : this.from).set(value);
    void this.load();
  }

  /** Any change to what is shown starts again at the first page, and forgets the ticks. */
  private refilter(change: () => void): void {
    clearTimeout(this.searchTimer);
    change();
    this.pageNumber.set(1);
    this.selected.set(new Set());
    this.menuFor.set(null);
    void this.loadPage();
  }
  protected setTab(tab: StatusTab): void {
    this.refilter(() => this.tab.set(tab));
  }
  /** The Worker is asked once typing pauses. */
  protected setSearch(event: Event): void {
    const words = this.value(event);
    this.search.set(words);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.refilter(() => undefined), SEARCH_DELAY_MS);
  }
  protected setType(value: string): void {
    this.refilter(() => this.type.set(value as '' | FormCategory));
  }
  protected setSort(value: string): void {
    this.refilter(() => this.sort.set(value as SortKey));
  }
  protected setPageSize(value: string): void {
    this.refilter(() => this.pageSize.set(Number(value)));
  }
  protected clearFilters(): void {
    this.refilter(() => {
      this.tab.set('all');
      this.search.set('');
      this.type.set('');
    });
  }
  protected goTo(page: number): void {
    this.pageNumber.set(page);
    this.menuFor.set(null);
    void this.loadPage();
  }

  /** The arrow keys, Home and End move between the status tabs, as in any tab list. */
  protected tabKeys(event: KeyboardEvent): void {
    const keys = STATUS_TABS.map((t) => t.key);
    const at = keys.indexOf(this.tab());
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: keys.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    this.setTab(keys[(to + keys.length) % keys.length]);
    const list = event.currentTarget as HTMLElement;
    queueMicrotask(() => list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  }

  protected statusOf(form: FormListItem) {
    return statusOf(form, this.now());
  }
  protected note(form: FormListItem): string {
    return statusNote(form, this.now());
  }
  protected ago(form: FormListItem): string {
    return updatedAgo(form.updatedAt, this.now());
  }
  protected rate(form: FormListItem): number {
    return conversionRate(form.views, form.submissions);
  }

  protected toggle(id: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
  protected toggleAll(): void {
    const ids = this.page().rows.map((f) => f.id);
    const all = this.allSelected();
    this.selected.update((s) => {
      const next = new Set(s);
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      return next;
    });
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

  protected setEnabled(form: FormListItem): Promise<void> {
    const enabled = !form.enabled;
    return this.run(() => this.api.setEnabled(form.id, enabled), `Form turned ${enabled ? 'on' : 'off'}.`);
  }
  protected duplicate(form: FormListItem): Promise<void> {
    return this.run(() => this.api.duplicate(form.id), 'Form duplicated successfully.');
  }
  protected async remove(form: FormListItem): Promise<void> {
    this.menuFor.set(null);
    if (!(await this.ui.confirm('Are you sure you want to delete this form? This action cannot be undone.'))) return;
    await this.run(() => this.api.remove([form.id]), 'Form deleted successfully.');
    this.unselect([form.id]);
  }
  protected async removeSelected(): Promise<void> {
    const ids = [...this.selected()];
    if (!(await this.ui.confirm(`Are you sure you want to delete ${ids.length === 1 ? 'the selected form' : `these ${ids.length} forms`}? This action cannot be undone.`))) return;
    this.menuFor.set(null);
    // The Worker takes at most BULK_DELETE_LIMIT ids per request, so larger selections go in batches.
    const removed: string[] = [];
    try {
      for (let i = 0; i < ids.length; i += BULK_DELETE_LIMIT) {
        const batch = ids.slice(i, i + BULK_DELETE_LIMIT);
        await this.api.remove(batch);
        removed.push(...batch);
      }
      this.ui.success('Forms removed successfully!');
    } catch (error) {
      // Earlier batches are already gone: untick them, keep the rest ticked so Delete can be tried again.
      this.ui.error(error);
    }
    this.unselect(removed);
    await this.load();
  }
  /** Deleted forms are no longer ticked (ticks can be on other pages, so they are not checked against this one). */
  private unselect(ids: readonly string[]): void {
    this.selected.update((s) => new Set([...s].filter((id) => !ids.includes(id))));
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

import { Component, DestroyRef, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import type { ZbDiscount } from '@zenbasket/zb-sdk';
import { STATUS_LABELS, byUsefulness, discountStatus, discountValue, formatDate, type DiscountStatus } from './discounts';
import { StoreDiscountsService } from './store-discounts.service';

const SEARCH_DELAY_MS = 300;
let nextId = 0;

/**
 * The window to choose one of the store's manual discounts: search by code or title, pages of 25. Expired discounts are
 * listed but can't be chosen. Emits the chosen discount; the caller copies its code.
 */
@Component({
  selector: 'sp-discount-picker',
  template: `
    <dialog #dialog class="wide discount-picker" [attr.aria-labelledby]="id + '-title'" (close)="closed()">
      <div class="page-head">
        <h2 [id]="id + '-title'">Choose a discount</h2>
        <button type="button" (click)="dialog.close()">Close</button>
      </div>
      <p class="muted small">Your store's manual discounts: shoppers type the code at checkout. Discounts are managed in Store Admin.</p>
      <label [for]="id + '-search'">Search</label>
      <input type="search" [id]="id + '-search'" placeholder="Code or title" [value]="query()" (input)="type($event)" />
      @if (error()) {
        <p class="error-text" role="alert">
          Could not load your discounts. You can still type a code.
          <button type="button" class="link" (click)="load(false)">Try again</button>
        </p>
      }
      <ul class="discount-list" [attr.aria-busy]="loading()">
        @for (d of items(); track d.id) {
          @let status = statusOf(d);
          <li>
            <button
              type="button"
              class="discount-row"
              [disabled]="status === 'expired'"
              [attr.aria-label]="d.code + (d.title ? ', ' + d.title : '') + ', ' + labels[status]"
              (click)="pick(d)"
            >
              <span class="discount-code">{{ d.code }}</span>
              <span class="discount-title">{{ d.title }}</span>
              <span class="discount-value">{{ valueOf(d) }}</span>
              <span [class]="'status-chip ' + status">{{ labels[status] }}</span>
              <span class="muted small discount-dates">{{ datesOf(d) }}</span>
            </button>
          </li>
        }
      </ul>
      @if (loading()) {
        <p class="muted" role="status">Loading discounts…</p>
      } @else if (!items().length && !error()) {
        <p class="muted" role="status">{{ query().trim() ? 'No manual discount matches “' + query().trim() + '”.' : 'Your store has no manual discounts yet.' }}</p>
      }
      <div class="dialog-foot">
        @if (more()) {
          <button type="button" class="link" [disabled]="loading()" (click)="load(true)">Load more</button>
        }
        <button type="button" (click)="dialog.close()">Cancel</button>
      </div>
    </dialog>
  `,
})
export class DiscountPickerComponent {
  readonly picked = output<ZbDiscount>();

  protected readonly id = `dp${nextId++}`;
  protected readonly labels = STATUS_LABELS;
  protected readonly query = signal('');
  protected readonly items = signal<ZbDiscount[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal(false);
  protected readonly more = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly discounts = inject(StoreDiscountsService);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Answers to an older search are dropped. */
  private request = 0;
  private offset = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  open(): void {
    this.query.set('');
    this.dialog().nativeElement.showModal();
    void this.load(false);
  }

  protected type(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(false), SEARCH_DELAY_MS);
  }

  /** The first page for the search, or (`next`) the page after the ones shown. */
  protected async load(next: boolean): Promise<void> {
    const request = ++this.request;
    if (!next) this.offset = 0;
    this.loading.set(true);
    this.error.set(false);
    try {
      const page = await this.discounts.search(this.query(), this.offset);
      if (request !== this.request) return;
      const items = byUsefulness(next ? [...this.items(), ...page.items] : page.items);
      this.offset += page.items.length;
      this.items.set(items);
      this.more.set(page.total !== undefined ? this.offset < page.total : page.items.length > 0 && page.items.length % 25 === 0);
    } catch {
      if (request !== this.request) return;
      if (!next) this.items.set([]);
      this.error.set(true);
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }

  protected statusOf(d: ZbDiscount): DiscountStatus {
    return discountStatus(d);
  }

  protected valueOf(d: ZbDiscount): string {
    return discountValue(d);
  }

  protected datesOf(d: ZbDiscount): string {
    if (d.startsAt && d.endsAt) return `${formatDate(d.startsAt)} – ${formatDate(d.endsAt)}`;
    if (d.endsAt) return `Until ${formatDate(d.endsAt)}`;
    if (d.startsAt) return `From ${formatDate(d.startsAt)}`;
    return 'No end date';
  }

  protected pick(d: ZbDiscount): void {
    if (discountStatus(d) === 'expired') return;
    this.picked.emit(d);
    this.dialog().nativeElement.close();
  }

  protected closed(): void {
    clearTimeout(this.timer);
    this.request++;
    this.loading.set(false);
  }
}

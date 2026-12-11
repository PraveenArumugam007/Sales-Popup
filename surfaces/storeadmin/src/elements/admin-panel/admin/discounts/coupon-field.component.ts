import { Component, computed, effect, inject, input, output } from '@angular/core';
import type { ZbDiscount, ZbDiscountDetails } from '@zenbasket/zb-sdk';
import { EDITED_FORM_END } from '../editor/edited-form';
import { DiscountPickerComponent } from './discount-picker.component';
import { STATUS_LABELS, discountStatus, discountUsage, discountValue } from './discounts';
import { StoreDiscountsService } from './store-discounts.service';

/** A coupon code and the store discount it was picked from (missing: typed by hand). */
export interface CouponValue {
  code: string;
  discountId?: string;
}

let nextId = 0;

/**
 * The Coupon component's code: typed, or picked from the store's manual discounts. A picked code is checked against the
 * store, with a warning when shoppers could not use it. Typing a code unlinks it from its discount.
 */
@Component({
  selector: 'sp-coupon-field',
  imports: [DiscountPickerComponent],
  template: `
    @let v = value();
    <div class="coupon-field">
      <label [for]="id">{{ label() }}</label>
      <div class="coupon-row">
        <input
          type="text"
          [id]="id"
          [attr.maxlength]="maxLength()"
          [attr.aria-describedby]="v.discountId ? id + '-from' : null"
          [value]="v.code"
          (input)="typed($event)"
        />
        @if (canPick) {
          <button type="button" (click)="picker.open()">Choose a discount</button>
        }
      </div>
      @if (v.discountId) {
        <small class="hint" [id]="id + '-from'">
          @if (linked(); as d) {
            From your discount {{ d.title || d.code }}{{ valueOf(d) ? ' · ' + valueOf(d) : '' }} · {{ statusOf(d) }}{{ usageOf(d) ? ' · ' + usageOf(d) : '' }}
          } @else {
            From one of your store's discounts.
          }
        </small>
      }
      @for (p of problems(); track p) {
        <small class="warn-text" role="status">{{ p }}</small>
      }
      @if (renamed(); as code) {
        <button type="button" class="link" (click)="changed.emit({ code, discountId: v.discountId })">Use {{ code }}</button>
      }
    </div>
    <sp-discount-picker #picker (picked)="pick($event)" />
  `,
})
export class CouponFieldComponent {
  readonly label = input.required<string>();
  readonly value = input.required<CouponValue>();
  readonly maxLength = input<number>(60);
  readonly changed = output<CouponValue>();

  protected readonly id = `cf${nextId++}`;
  private readonly discounts = inject(StoreDiscountsService);
  private readonly popupEnd = inject(EDITED_FORM_END);
  protected readonly canPick = this.discounts.available;

  protected readonly linked = computed(() => {
    const id = this.value().discountId;
    return id ? (this.discounts.known().get(id) ?? null) : null;
  });
  protected readonly problems = computed(() => {
    const { code, discountId } = this.value();
    this.discounts.failed();
    return discountId ? this.discounts.problems({ code, discountId }, this.popupEnd()) : [];
  });
  /** The discount's code when the store changed it since it was picked. */
  protected readonly renamed = computed(() => {
    const d = this.linked();
    return d && d.code !== this.value().code.trim() ? d.code : null;
  });

  constructor() {
    effect(() => {
      const id = this.value().discountId;
      if (id) void this.discounts.check([id]);
    });
  }

  protected typed(event: Event): void {
    // A code typed by hand is no longer the discount's.
    this.changed.emit({ code: (event.target as HTMLInputElement).value });
  }

  protected pick(d: ZbDiscount): void {
    this.changed.emit({ code: d.code, discountId: d.id });
  }

  protected statusOf(d: ZbDiscount): string {
    return STATUS_LABELS[discountStatus(d)];
  }

  protected usageOf(d: ZbDiscountDetails): string {
    return discountUsage(d);
  }

  protected valueOf(d: ZbDiscount): string {
    return discountValue(d);
  }
}

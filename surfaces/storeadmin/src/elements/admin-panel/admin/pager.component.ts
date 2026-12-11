import { Component, input } from '@angular/core';
import { PAGE_SIZES } from './forms-table';
import { IconComponent } from './icon.component';
import type { Paging } from './paging';

/** The forms table's pager (size, "Showing 1–10 of 24", page buttons), for the lists of cards. */
@Component({
  selector: 'sp-pager',
  imports: [IconComponent],
  host: { class: 'pager' },
  template: `
    @let p = paging().page();
    <label class="per-page">
      {{ unit() }} per page
      <select (change)="paging().setSize(+$any($event.target).value)">
        @for (size of sizes; track size) {
          <option [value]="size" [selected]="size === paging().size()">{{ size }}</option>
        }
      </select>
    </label>
    <span role="status">Showing <b>{{ p.first }}–{{ p.last }}</b> of {{ p.total }}</span>
    <nav class="pages" [attr.aria-label]="label()">
      <button type="button" class="page" aria-label="Previous page" [disabled]="p.page === 1" (click)="paging().goTo(p.page - 1)"><sp-icon name="prev" [size]="16" /></button>
      @for (button of paging().buttons(); track $index) {
        @if (button === 'gap') {
          <span class="gap" aria-hidden="true">…</span>
        } @else {
          <button type="button" class="page" [attr.aria-label]="'Page ' + button" [attr.aria-current]="button === p.page ? 'page' : null" (click)="paging().goTo(button)">
            {{ button }}
          </button>
        }
      }
      <button type="button" class="page" aria-label="Next page" [disabled]="p.page === p.pages" (click)="paging().goTo(p.page + 1)"><sp-icon name="next" [size]="16" /></button>
    </nav>
  `,
})
export class PagerComponent {
  protected readonly sizes = PAGE_SIZES;
  readonly paging = input.required<Paging<unknown>>();
  /** What is counted, e.g. "Templates": "Templates per page". */
  readonly unit = input('Templates');
  /** The name of the page buttons, unique on the page. */
  readonly label = input('Pages');
}

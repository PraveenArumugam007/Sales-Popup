// Pages of a list worked out in the browser, as the forms table does (`pageOf`, `pageButtons`, sizes 10/25/50).
// Used by the template lists, which get every template at once (a store has at most 100 of its own).
import { computed, signal, type Signal } from '@angular/core';
import { PAGE_SIZES, pageButtons, pageOf, type Page } from './forms-table';

export class Paging<T> {
  readonly size = signal<number>(PAGE_SIZES[0]);
  private readonly asked = signal(1);
  /** The page shown: the one asked for, kept within the pages there are. */
  readonly page: Signal<Page<T>>;
  readonly buttons: Signal<(number | 'gap')[]>;

  constructor(items: () => readonly T[]) {
    this.page = computed(() => pageOf(items(), this.asked(), this.size()));
    this.buttons = computed(() => pageButtons(this.page().page, this.page().pages));
  }

  goTo(page: number): void {
    this.asked.set(page);
  }

  /** A change to what is shown (filter, search, page size) starts again at the first page. */
  restart(): void {
    this.asked.set(1);
  }

  setSize(size: number): void {
    this.size.set(size);
    this.restart();
  }

  /**
   * After the list changed under the page (a template deleted): keep the page shown, so emptying the last page
   * stays one page back instead of jumping forward again when the list grows.
   */
  settle(): void {
    this.asked.set(this.page().page);
  }
}

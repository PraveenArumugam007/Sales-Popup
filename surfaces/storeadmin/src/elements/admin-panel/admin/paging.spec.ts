import { computed, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { Paging } from './paging';

const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('paging a list of templates', () => {
  it('shows pages of 10 by default, like the forms table', () => {
    const paging = new Paging(() => numbers(24));
    expect(paging.page()).toMatchObject({ rows: numbers(10), page: 1, pages: 3, first: 1, last: 10, total: 24 });
    paging.goTo(3);
    expect(paging.page()).toMatchObject({ rows: [21, 22, 23, 24], first: 21, last: 24 });
    expect(paging.buttons()).toEqual([1, 2, 3]);
  });

  it('starts again at page 1 when the size changes', () => {
    const paging = new Paging(() => numbers(60));
    paging.goTo(4);
    paging.setSize(25);
    expect(paging.page()).toMatchObject({ page: 1, pages: 3, last: 25 });
  });

  it('starts again at page 1 when the form type changes, and the counts stay those of every template', () => {
    const all = numbers(20).map((n) => ({ n, kind: n <= 5 ? 'spin' : 'newsletter' }));
    const type = signal('');
    const shown = computed(() => all.filter((t) => !type() || t.kind === type()));
    const counts = computed(() => ({ all: all.length, spin: all.filter((t) => t.kind === 'spin').length }));
    const paging = new Paging(shown);
    paging.goTo(2);
    expect(paging.page().rows[0].n).toBe(11);
    type.set('spin');
    paging.restart();
    expect(paging.page()).toMatchObject({ page: 1, pages: 1, total: 5 });
    expect(counts()).toEqual({ all: 20, spin: 5 });
  });

  it('steps back one page when deleting empties the last page, and stays there', () => {
    const own = signal(numbers(11));
    const paging = new Paging(own);
    paging.goTo(2);
    expect(paging.page().rows).toEqual([11]);
    own.set(numbers(10)); // The only template on page 2 was deleted.
    paging.settle();
    expect(paging.page()).toMatchObject({ page: 1, pages: 1, last: 10 });
    own.set(numbers(11)); // A duplicate later does not jump forward again.
    expect(paging.page().page).toBe(1);
  });

  it('keeps the page when a deletion leaves it with templates', () => {
    const own = signal(numbers(25));
    const paging = new Paging(own);
    paging.goTo(2);
    own.set(numbers(24));
    paging.settle();
    expect(paging.page()).toMatchObject({ page: 2, first: 11, last: 20 });
  });

  it('shows nothing, on page 1 of 1, for an empty list', () => {
    expect(new Paging(() => []).page()).toMatchObject({ rows: [], page: 1, pages: 1, first: 0, last: 0 });
  });
});

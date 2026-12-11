import { describe, expect, it } from 'vitest';
import type { FormListItem } from '@shared/forms/models/form.models';
import { lastDays, pageButtons, pageOf, previousPeriod, statusNote, statusOf, trend, updatedAgo } from './forms-table';

const NOW = Date.parse('2026-12-04T12:00:00Z');
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW + days * DAY).toISOString();

function form(name: string, extra: Partial<FormListItem> = {}): FormListItem {
  return {
    id: name.toLowerCase().replace(/\W+/g, '-'),
    name,
    type: 'newsletter',
    category: 'newsletter',
    enabled: true,
    startAt: null,
    endAt: null,
    background: '#ffffff',
    templateId: 'classic-newsletter',
    version: 1,
    coupon: null,
    views: 0,
    submissions: 0,
    createdAt: at(-10),
    updatedAt: at(-1),
    ...extra,
  };
}

const live = form('Summer Sale', { views: 400, submissions: 30, updatedAt: at(-0.1) });
const later = form('Flash notice', { type: 'notification', category: 'notification', startAt: at(8), views: 0, createdAt: at(-2) });
const off = form('Birthday', { enabled: false, views: 90, submissions: 40, createdAt: at(-30), updatedAt: at(-20) });
const ended = form('autumn offer', { endAt: at(-3), views: 900, createdAt: at(-60), updatedAt: at(-3) });
const all = [live, later, off, ended];

describe('the forms table', () => {
  // The tabs, search, type and sort are the Worker's now: worker/test/forms-list.test.ts checks the same forms there.
  it('puts each form under one status', () => {
    expect(all.map((f) => statusOf(f, NOW))).toEqual(['live', 'scheduled', 'off', 'ended']);
  });

  it('pages the rows, keeping the page within those there are', () => {
    const items = Array.from({ length: 24 }, (_, i) => i + 1);
    expect(pageOf(items, 1, 10)).toMatchObject({ page: 1, pages: 3, total: 24, first: 1, last: 10 });
    expect(pageOf(items, 3, 10)).toMatchObject({ rows: [21, 22, 23, 24], first: 21, last: 24 });
    expect(pageOf(items, 9, 10).page).toBe(3);
    expect(pageOf(items, 0, 25)).toMatchObject({ page: 1, pages: 1, last: 24 });
    expect(pageOf([], 1, 10)).toMatchObject({ rows: [], page: 1, pages: 1, first: 0, last: 0 });
  });

  it('shows every page button when there are few, else the ends and those around the current page', () => {
    expect(pageButtons(1, 3)).toEqual([1, 2, 3]);
    expect(pageButtons(1, 10)).toEqual([1, 2, 3, 4, 5, 'gap', 10]);
    expect(pageButtons(5, 10)).toEqual([1, 'gap', 4, 5, 6, 'gap', 10]);
    expect(pageButtons(10, 10)).toEqual([1, 'gap', 6, 7, 8, 9, 10]);
  });

  it('says when a form was updated, and when it starts or ends', () => {
    expect(updatedAgo(at(0), NOW)).toBe('Just now');
    expect(updatedAgo(new Date(NOW - 2 * 3_600_000).toISOString(), NOW)).toBe('2 hours ago');
    expect(updatedAgo(at(-1), NOW)).toBe('Yesterday');
    expect(updatedAgo(at(-3), NOW)).toBe('3 days ago');
    expect(updatedAgo(at(-15), NOW)).toBe('2 weeks ago');
    expect(updatedAgo('2025-03-02T10:00:00Z', NOW)).toBe('2 Mar 2025');
    expect(statusNote(later, NOW)).toBe('Starts 12 Dec');
    expect(statusNote(ended, NOW)).toBe('Ended 1 Dec');
    expect(statusNote(live, NOW)).toBe('No end date');
    expect(statusNote(off, NOW)).toBe('Turned off');
  });

  it('compares a period with the one before it', () => {
    expect(trend(118, 100, 'previous 30 days')).toEqual({ text: '↑ 18% vs previous 30 days', direction: 'up' });
    expect(trend(91, 100, 'previous period')).toEqual({ text: '↓ 9% vs previous period', direction: 'down' });
    expect(trend(5, 0, 'previous 7 days').direction).toBe('up');
    expect(trend(0, 0, 'previous 7 days')).toEqual({ text: 'No change vs previous 7 days', direction: 'flat' });
    expect(lastDays(30, NOW)).toEqual({ from: '2026-11-05', to: '2026-12-04' });
    expect(previousPeriod('2026-11-05', '2026-12-04')).toEqual({ compareFrom: '2026-10-06', compareTo: '2026-11-04' });
  });
});

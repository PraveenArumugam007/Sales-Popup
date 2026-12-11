// The forms list's table, as pure functions: a form's status, paging, and the words for times and changes. The
// tabs, search, type, sort and pages are worked out by the Worker (`GET /admin/forms`, one page at a time); the same
// rules for the status are in `statusSql` in worker/src/modules/forms/repository.ts.
import type { FormListItem, FormListSort, FormListStatus } from '@shared/forms/models/form.models';

export type FormStatus = 'live' | 'scheduled' | 'ended' | 'off';
export type StatusTab = FormListStatus;
export type SortKey = FormListSort;

export const STATUS_TABS: readonly { key: StatusTab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'off', label: 'Off' },
];
export const SORTS: readonly { key: SortKey; label: string }[] = [
  { key: 'updated', label: 'Last updated' },
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'name', label: 'Name' },
  { key: 'views', label: 'Most views' },
  { key: 'submissions', label: 'Most submissions' },
];
export const PAGE_SIZES = [10, 25, 50] as const;
export const STATUS_LABELS: Record<FormStatus, string> = { live: 'Live', scheduled: 'Scheduled', ended: 'Ended', off: 'Off' };

type Dated = Pick<FormListItem, 'enabled' | 'startAt' | 'endAt'>;

/** Off: turned off. Ended: on, but its end date has passed. Scheduled: on, starting later. */
export function statusOf(form: Dated, now: number): FormStatus {
  if (!form.enabled) return 'off';
  if (form.endAt && Date.parse(form.endAt) <= now) return 'ended';
  return form.startAt && Date.parse(form.startAt) > now ? 'scheduled' : 'live';
}

export interface Page<T> {
  rows: T[];
  /** The page shown, 1-based: the one asked for, kept within the pages there are. */
  page: number;
  pages: number;
  total: number;
  /** The first and last row shown, 1-based; both 0 when there are none. */
  first: number;
  last: number;
}

export function pageOf<T>(items: readonly T[], page: number, size: number): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const rows = items.slice(start, start + size);
  return { rows, page: current, pages, total: items.length, first: rows.length ? start + 1 : 0, last: start + rows.length };
}

/** The page buttons: all of them when there are few, else the first, the last and the ones around the current. */
export function pageButtons(page: number, pages: number): (number | 'gap')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  const middle = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return [1, ...(from > 2 ? ['gap' as const] : []), ...middle, ...(to < pages - 1 ? ['gap' as const] : []), pages];
}

const DAY_MS = 86_400_000;
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DATE_YEAR = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** "12 Dec", with the year when it is not this year's. */
export function shortDate(iso: string, now: number): string {
  const date = new Date(iso);
  return (date.getFullYear() === new Date(now).getFullYear() ? DATE : DATE_YEAR).format(date);
}

/** "Just now", "2 hours ago", "Yesterday", "3 days ago", "2 weeks ago", then the date. */
export function updatedAgo(iso: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(iso));
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(ms / DAY_MS);
  if (days < 2) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 35) return `${Math.floor(days / 7)} weeks ago`;
  return shortDate(iso, now);
}

/** The line under a form's status: when it starts or ends. */
export function statusNote(form: Dated, now: number): string {
  switch (statusOf(form, now)) {
    case 'live':
      return form.endAt ? `Until ${shortDate(form.endAt, now)}` : 'No end date';
    case 'scheduled':
      return `Starts ${shortDate(form.startAt as string, now)}`;
    case 'ended':
      return `Ended ${shortDate(form.endAt as string, now)}`;
    default:
      return 'Turned off';
  }
}

export interface Trend {
  text: string;
  direction: 'up' | 'down' | 'flat';
}

/** This period against the one before it, e.g. "↑ 18% vs previous 30 days". */
export function trend(current: number, before: number, period: string): Trend {
  const vs = `vs ${period}`;
  if (current === before) return { text: `No change ${vs}`, direction: 'flat' };
  if (before === 0) return { text: `↑ from 0 ${vs}`, direction: 'up' };
  const percent = Math.round((Math.abs(current - before) / before) * 100);
  return current > before ? { text: `↑ ${percent}% ${vs}`, direction: 'up' } : { text: `↓ ${percent}% ${vs}`, direction: 'down' };
}

export const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The last `days` days, today included. */
export function lastDays(days: number, now: number): { from: string; to: string } {
  return { from: isoDay(now - (days - 1) * DAY_MS), to: isoDay(now) };
}

/** The period of the same length that ends the day before this one. */
export function previousPeriod(from: string, to: string): { compareFrom: string; compareTo: string } {
  const start = Date.parse(from);
  const end = start - DAY_MS;
  return { compareFrom: isoDay(end - (Date.parse(to) - start)), compareTo: isoDay(end) };
}

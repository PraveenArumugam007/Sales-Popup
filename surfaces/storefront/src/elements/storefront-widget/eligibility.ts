import type { Device, PageKey, StorefrontRule } from '@shared/forms/models/form.models';
import type { VisitorStore } from './visitor-store';

export interface PageContext {
  page: PageKey | null;
  device: Device;
  /** Server-corrected time, epoch ms. */
  now: number;
}

/** May this form show on this page, for this visitor, right now? (Its trigger is a separate question.) */
export function isEligible(rule: StorefrontRule, ctx: PageContext, visitor: Pick<VisitorStore, 'mayShow' | 'returning'>): boolean {
  const t = rule.trigger;
  if (t.pagesShow.length && (ctx.page === null || !t.pagesShow.includes(ctx.page))) return false;
  if (ctx.page !== null && t.pagesHide.includes(ctx.page)) return false;
  if (!t.devices.includes(ctx.device)) return false;
  if (t.audience !== 'all' && (t.audience === 'returning') !== visitor.returning) return false;
  if (t.startAt && ctx.now < Date.parse(t.startAt)) return false;
  if (t.endAt && ctx.now >= Date.parse(t.endAt)) return false;
  return visitor.mayShow(rule.id, t);
}

/** Lowest priority number first, then the form that was created first. */
export function byPriority(a: StorefrontRule, b: StorefrontRule): number {
  return a.trigger.priority - b.trigger.priority || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

/** Matches the storefront's own phone breakpoint. */
export const deviceOf = (width: number): Device => (width < 768 ? 'mobile' : 'desktop');

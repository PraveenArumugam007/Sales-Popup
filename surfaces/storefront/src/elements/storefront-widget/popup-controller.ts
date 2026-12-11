/**
 * Decides which popup shows, and when. One per store and page load: it outlives the element, because the
 * storefront re-renders its header (and the element with it) while timers are running.
 *
 *   page view -> eligible forms -> watch their triggers -> queue -> best one opens -> closed -> next
 */

import type { StorefrontDesign, StorefrontRule, SubmissionResult } from '@shared/forms/models/form.models';
import { byPriority, deviceOf, isEligible } from './eligibility';
import type { FormsApi } from './forms-api';
import { isPaymentPage, pageKeyOf } from './page-key';
import { watchTriggers } from './trigger-watcher';
import type { VisitorStore } from './visitor-store';

/** Triggers reached together (two forms, both "immediately") are compared before one is chosen. */
const SETTLE_MS = 60;
/** A short pause before a queued popup follows one the shopper just closed. */
const NEXT_POPUP_MS = 3000;
/** Browsers without the Navigation API get no event for a router's own navigation. */
const POLL_MS = 500;

/** A popup on screen, with when this visitor first saw it; `won`: reopened on the prize the visitor already won. */
export type ShownDesign = StorefrontDesign & { seenAt: number; won?: SubmissionResult };
export type PopupListener = (design: ShownDesign | null) => void;

interface NavigationLike {
  addEventListener(type: 'currententrychange', listener: () => void): void;
}

export class PopupController {
  private rules: StorefrontRule[] = [];
  private clockOffset = 0;
  private readonly queue = new Map<string, StorefrontRule>();
  private stops: (() => void)[] = [];
  private current: ShownDesign | null = null;
  private opening = false;
  /** Changes with every page view, so work started on the last page is dropped. */
  private visit = 0;
  private path = '';
  private timer: number | undefined;
  private started = false;
  private readonly listeners = new Set<PopupListener>();

  constructor(
    private readonly api: Pick<FormsApi, 'rules' | 'design' | 'view'>,
    private readonly visitor: Pick<VisitorStore, 'mayShow' | 'returning' | 'shown' | 'closed' | 'submitted' | 'won' | 'unclosedPrizes'>,
    private readonly win: Window = window,
  ) {}

  /** The listener is told at once what is open, so a re-created element shows the same popup. */
  subscribe(listener: PopupListener): () => void {
    this.listeners.add(listener);
    listener(this.current);
    return () => this.listeners.delete(listener);
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    try {
      const { serverTime, forms } = await this.api.rules();
      this.clockOffset = Date.parse(serverTime) - Date.now();
      this.rules = forms;
    } catch {
      this.started = false; // The store works without popups; the next element tries again.
      return;
    }
    // A prize won but not closed yet (the page was refreshed during the spin): shown again first, even when the
    // wheel has since run out of prizes. Other popups wait until it is closed (`openNext` skips while one is open).
    await this.resumePrize();
    if (!this.rules.length) return;
    this.watchPage();
    this.enterPage();
  }

  closeCurrent(): void {
    if (!this.current) return;
    this.visitor.closed(this.current.id);
    this.show(null);
    this.schedule(NEXT_POPUP_MS);
  }

  /**
   * Called as soon as the server accepted the submission (before a wheel spins), so leaving or refreshing the page
   * meanwhile cannot bring the form back for a second try. A prize is kept until the shopper closes it.
   */
  markSubmitted(result?: SubmissionResult): void {
    if (!this.current) return;
    if (result?.prize) this.visitor.won(this.current.id, result);
    else this.visitor.submitted(this.current.id);
  }

  private async resumePrize(): Promise<void> {
    if (isPaymentPage(this.win.location.pathname)) return;
    for (const { formId, result } of this.visitor.unclosedPrizes()) {
      let design: StorefrontDesign;
      try {
        design = await this.api.design(formId);
      } catch {
        continue; // Deleted or switched off since: nothing to show.
      }
      if (!this.current) this.show({ ...design, seenAt: this.visitor.shown(design.id), won: result });
      return;
    }
  }

  private watchPage(): void {
    const check = () => {
      if (this.win.location.pathname !== this.path) this.enterPage();
    };
    const navigation = (this.win as unknown as { navigation?: NavigationLike }).navigation;
    if (navigation) navigation.addEventListener('currententrychange', check);
    else this.win.setInterval(check, POLL_MS);
    this.win.addEventListener('popstate', check);
  }

  /** A new page view: everything pending belongs to the last page. An open popup stays until it is closed. */
  private enterPage(): void {
    this.visit++;
    this.path = this.win.location.pathname;
    this.stops.forEach((stop) => stop());
    this.queue.clear();
    this.stops = this.rules
      .filter((rule) => this.eligible(rule))
      .map((rule) =>
        watchTriggers(
          rule.trigger,
          () => {
            this.queue.set(rule.id, rule);
            this.schedule(SETTLE_MS);
          },
          this.win,
        ),
      );
  }

  private eligible(rule: StorefrontRule): boolean {
    if (isPaymentPage(this.win.location.pathname)) return false;
    return isEligible(
      rule,
      { page: pageKeyOf(this.win.location.pathname), device: deviceOf(this.win.innerWidth), now: Date.now() + this.clockOffset },
      this.visitor,
    );
  }

  private schedule(delay: number): void {
    this.win.clearTimeout(this.timer);
    this.timer = this.win.setTimeout(() => void this.openNext(), delay);
  }

  private async openNext(): Promise<void> {
    if (this.current || this.opening) return;
    const visit = this.visit;
    const next = [...this.queue.values()].sort(byPriority)[0];
    if (!next) return;
    this.queue.delete(next.id);
    if (!this.eligible(next)) return this.openNext();

    this.opening = true;
    let design: StorefrontDesign | null = null;
    try {
      design = await this.api.design(next.id);
    } catch {
      // Disabled or ended since the rules were read: try the next one.
    } finally {
      this.opening = false;
    }
    // Left the page meanwhile: that page's queue is gone; the new page may have filled its own.
    if (!design || visit !== this.visit || !this.eligible(next)) return this.openNext();
    this.show({ ...design, seenAt: this.visitor.shown(design.id) });
    this.api.view(design.id);
  }

  private show(design: ShownDesign | null): void {
    this.current = design;
    this.listeners.forEach((listener) => listener(design));
  }
}

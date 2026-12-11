import { Injectable, computed, inject, signal } from '@angular/core';
import { FormsApiService } from './forms-api.service';
import { UiService } from './ui.service';

export interface SiteStatus {
  text: string;
  live: boolean;
  /** Whether the pill opens the "Show forms on my website" switch. */
  menu: boolean;
}

/**
 * The header's pill. With no form live (a new store, say) there is nothing to show or hide, so the pill only says
 * so and opens no switch. A store hidden from its website keeps the switch: it is the way to show it again.
 */
export function siteStatus(show: boolean | null, live: number | null): SiteStatus | null {
  if (show === null || live === null) return null;
  if (!show) return { text: 'Hidden from your store', live: false, menu: true };
  return live ? { text: 'Live on your store', live: true, menu: true } : { text: 'No forms live yet', live: false, menu: false };
}

/** What the app header says about the store: the plugin-wide switch, and how many forms are live. */
@Injectable({ providedIn: 'root' })
export class SiteStatusService {
  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);

  /** The plugin-wide switch; null until it is known. */
  readonly showOnWebsite = signal<boolean | null>(null);
  /** Set by the forms list each time it loads; null until then. */
  readonly liveForms = signal<number | null>(null);
  readonly saving = signal(false);

  readonly status = computed(() => siteStatus(this.showOnWebsite(), this.liveForms()));

  async load(): Promise<void> {
    try {
      this.showOnWebsite.set((await this.api.settings()).showOnWebsite);
    } catch {
      // The admin works without it; the header simply shows no status.
    }
  }

  async toggle(): Promise<void> {
    const on = !this.showOnWebsite();
    if (!on && !(await this.ui.confirm('Hide all forms from your website? Shoppers will not see any form until you turn this on again.'))) return;
    this.saving.set(true);
    try {
      this.showOnWebsite.set((await this.api.setShowOnWebsite(on)).showOnWebsite);
      this.ui.success(on ? 'Forms are shown on your website.' : 'Forms are hidden from your website.');
    } catch (error) {
      this.ui.error(error);
    } finally {
      this.saving.set(false);
    }
  }
}

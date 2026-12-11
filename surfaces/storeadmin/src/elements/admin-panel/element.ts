/**
 * Registers <zb-sales-popup-admin-panel>. Zoneless, with a router in memory: the element never patches the host page's
 * globals and never reads or writes its URL, history or title. Loading the bundle twice is harmless.
 */

import { LocationStrategy } from '@angular/common';
import { CSP_NONCE, provideZonelessChangeDetection } from '@angular/core';
import { createCustomElement } from '@angular/elements';
import { createApplication } from '@angular/platform-browser';
import { TitleStrategy, provideRouter, withComponentInputBinding } from '@angular/router';
import { AdminElementComponent } from './admin/admin-element.component';
import { NoTitleStrategy, adminRoutes } from './admin/admin.routes';
import { MemoryLocationStrategy } from './admin/memory-location-strategy';

export const tag = 'zb-sales-popup-admin-panel';
const REGISTERED = Symbol.for('zb-sales-popup-admin-panel.registered');

/** Store Admin element `admin-panel`. The host assigns `zbService` and the surface `config` (`apiBaseUrl`). */
export async function define(): Promise<void> {
  const host = globalThis as typeof globalThis & { [REGISTERED]?: boolean };
  if (host[REGISTERED] || customElements.get(tag)) return;
  host[REGISTERED] = true;
  try {
    const nonce = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
    const app = await createApplication({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter(adminRoutes, withComponentInputBinding()),
        { provide: LocationStrategy, useClass: MemoryLocationStrategy },
        { provide: TitleStrategy, useClass: NoTitleStrategy },
        ...(nonce ? [{ provide: CSP_NONCE, useValue: nonce }] : []),
      ],
    });
    const element = createCustomElement(AdminElementComponent, { injector: app.injector });
    customElements.define(tag, element as unknown as CustomElementConstructor);
  } catch (error) {
    host[REGISTERED] = false;
    console.error(`Failed to register <${tag}>`, error);
  }
}


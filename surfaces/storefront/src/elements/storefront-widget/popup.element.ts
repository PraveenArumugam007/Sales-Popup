/**
 * <sales-popup>: the element the manifest names. It is mounted once on every store page (slot `page.header`),
 * draws nothing until a popup opens, and speaks the extension contract: it reports `ready`, or the platform
 * hides its slot (and any popup inside it) and holds Add to cart while it waits.
 */

import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { fontsOf, popupWidthCss, thankYouLook, type Block, type PageLook, type StorefrontDesign } from '@shared/forms/models/form.models';
import { fontsReady } from '@common/storefront-view/fonts';
import { defineFormView, type FormSubmit, type FormViewElement } from '@common/storefront-view/form-view.element';
import { FormsApi, FormsApiError, submissionOf } from './forms-api';
import { PopupController, type ShownDesign } from './popup-controller';
import { VisitorStore } from './visitor-store';
import type { ZenBasketSdk } from '@zenbasket/zb-sdk';

export const SALES_POPUP_TAG = 'zb-sales-popup-storefront-widget';
export const EXTENSION_ID = 'sales-popup';

interface Session {
  api: FormsApi;
  controller: PopupController;
}

/** Kept outside the element: the storefront may remove and re-create it while timers run. */
const sessions = new Map<string, Session>();
/** How long a popup waits for its fonts before it opens anyway (in its fallback fonts). */
const FONT_WAIT_MS = 3000;

/** The store id the host SDK reports (`core.store.getStoreId()`), or '' without one. */
function storeOf(sdk: unknown): string {
  try {
    const id = (sdk as ZenBasketSdk | null | undefined)?.core?.store?.getStoreId?.();
    return id === undefined || id === null ? '' : String(id);
  } catch {
    return '';
  }
}

function sessionFor(apiBaseUrl: string, storeId: string): Session {
  const key = `${apiBaseUrl}|${storeId}`;
  let session = sessions.get(key);
  if (!session) {
    const api = new FormsApi(apiBaseUrl, storeId);
    session = { api, controller: new PopupController(api, new VisitorStore(storeId)) };
    sessions.set(key, session);
  }
  return session;
}

export class SalesPopupElement extends LitElement {
  static override properties = {
    storeId: { type: String, attribute: 'store-id' },
    apiBaseUrl: { type: String, attribute: 'api-base-url' },
    /** The ZenBasket host's SDK; the store comes from it when no `store-id` is given. */
    zbService: { attribute: false },
    design: { state: true },
    thankYou: { state: true },
    thankYouBackground: { state: true },
    confetti: { state: true },
    busy: { state: true },
    error: { state: true },
  };

  static override styles = css`
    :host {
      display: contents;
    }
    dialog {
      box-sizing: border-box;
      width: var(--w);
      max-width: none;
      max-height: calc(100dvh - 32px);
      overflow: auto;
      padding: 0;
      border: 0;
      background: transparent;
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 55%);
    }
    .flyout {
      box-sizing: border-box;
      position: fixed;
      inset: auto;
      margin: 0;
      width: var(--w);
      max-width: none;
      max-height: calc(100dvh - 32px);
      overflow: auto;
      padding: 0;
      border: 0;
      background: transparent;
      /* Follows the popup's own shape, so nothing outside a round corner is cut off. */
      filter: drop-shadow(0 10px 20px rgb(0 0 0 / 25%));
    }
    /* The corner it sits in (style.corner), 16px from both edges. */
    .flyout.top-left,
    .flyout.top-right {
      top: 16px;
    }
    .flyout.bottom-left,
    .flyout.bottom-right {
      bottom: 16px;
    }
    .flyout.top-left,
    .flyout.bottom-left {
      left: 16px;
    }
    .flyout.top-right,
    .flyout.bottom-right {
      right: 16px;
    }
  `;

  declare storeId: string;
  declare apiBaseUrl: string;
  declare zbService: unknown;
  declare private design: ShownDesign | null;
  /** The popup waiting for its fonts. */
  private coming: ShownDesign | null = null;
  declare private thankYou: readonly Block[] | null;
  declare private thankYouBackground: PageLook | null;
  declare private confetti: boolean;
  declare private busy: boolean;
  declare private error: string;

  private readonly instanceId = crypto.randomUUID();
  private session: Session | null = null;
  private unsubscribe: (() => void) | null = null;
  /** One id per opened popup, so pressing Submit again after a lost answer is the same submission. */
  private submissionId = '';

  constructor() {
    super();
    this.storeId = '';
    this.apiBaseUrl = '';
    this.design = null;
    this.thankYou = null;
    this.thankYouBackground = null;
    this.confetti = false;
    this.busy = false;
    this.error = '';
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.announce();
    this.connect();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.session = null;
  }

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    super.attributeChangedCallback(name, old, value);
    // After an attribute change the platform forgets what this element reported, so it is said again, once
    // the platform is done (it resets its state after setting the attributes, in the same task).
    if (this.isConnected) queueMicrotask(() => this.announce());
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (this.isConnected && (changed.has('storeId') || changed.has('apiBaseUrl') || changed.has('zbService'))) this.connect();
  }

  protected override updated(): void {
    const box = this.renderRoot.querySelector<HTMLElement>('dialog, .flyout');
    if (!box) return;
    if (box instanceof HTMLDialogElement) {
      if (!box.open) box.showModal();
    } else if (box.showPopover && !box.matches(':popover-open')) {
      box.showPopover();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const design = this.design;
    if (!design) return nothing;
    const { style } = design;
    const blocks = this.thankYou ?? design.subscribe;
    const heading = blocks.find((b) => b.kind === 'heading');
    const label = heading?.kind === 'heading' && heading.text ? heading.text : 'Message';
    const view = html`<zb-sales-popup-view
      .look=${this.thankYou ? thankYouLook(style, this.thankYouBackground) : style}
      .blocks=${blocks}
      .apiBaseUrl=${this.apiBaseUrl}
      .seenAt=${design.seenAt}
      .confetti=${this.confetti}
      .busy=${this.busy}
      .error=${this.error}
      @form-close=${this.close}
      @form-submit=${this.submit}
    ></zb-sales-popup-view>`;
    const size = `--w:${popupWidthCss(style.width)}`;
    return style.layout === 'flyout'
      ? html`<div class="flyout ${style.corner}" style=${size} popover="manual" role="dialog" aria-label=${label}>${view}</div>`
      : html`<dialog style=${size} aria-label=${label} @close=${this.close}>${view}</dialog>`;
  }

  private connect(): void {
    const storeId = this.storeId || storeOf(this.zbService);
    if (!storeId || !this.apiBaseUrl) return;
    const session = sessionFor(this.apiBaseUrl, storeId);
    if (session === this.session) return;
    this.unsubscribe?.();
    this.session = session;
    this.unsubscribe = session.controller.subscribe((design) => {
      if (design === this.design || design === this.coming) return;
      this.coming = design;
      const fonts = design ? fontsOf({ ...design, thankYou: design.won?.thankYou }) : [];
      // Its fonts first, for at most 3 seconds, so the popup does not open in one font and change to another.
      if (!fonts.length) return this.show(design);
      void fontsReady(fonts, this.apiBaseUrl, FONT_WAIT_MS).then(() => this.coming === design && this.show(design));
    });
    void session.controller.start();
  }

  private show(design: ShownDesign | null): void {
    this.design = design;
    // Reopened after a refresh on a prize already won: straight to it, no new spin.
    this.thankYou = design?.won?.thankYou.length ? design.won.thankYou : null;
    this.thankYouBackground = design?.won ? design.won.thankYouBackground : null;
    this.confetti = false;
    this.busy = false;
    this.error = '';
    this.submissionId = crypto.randomUUID();
  }

  private close = (): void => {
    this.session?.controller.closeCurrent();
  };

  private submit = async (event: CustomEvent<FormSubmit>): Promise<void> => {
    const { session, design } = this;
    if (!session || !design || this.busy) return;
    this.busy = true;
    this.error = '';
    try {
      const result = await session.api.submit(design.id, submissionOf(event.detail, this.submissionId));
      if (this.design !== design) return;
      // Remembered at once, before the wheel spins: a refresh during the spin shows this prize again, not a new wheel.
      if (result.afterSubmit !== 'reload') session.controller.markSubmitted(result);
      // Spin to win: the wheel stops on the slice the server picked, then the thank-you page shows the prize.
      if (result.prize) {
        await this.renderRoot.querySelector<FormViewElement>('zb-sales-popup-view')?.spin(result.prize.slice);
        if (this.design !== design) return;
      }
      if (result.afterSubmit === 'reload') {
        this.renderRoot.querySelector<FormViewElement>('zb-sales-popup-view')?.reset();
        this.submissionId = crypto.randomUUID();
        return;
      }
      if (result.afterSubmit === 'redirect' && result.redirectUrl) {
        location.assign(result.redirectUrl);
      } else if (result.afterSubmit === 'success' && result.thankYou.length) {
        this.thankYou = result.thankYou;
        this.thankYouBackground = result.thankYouBackground;
        this.confetti = result.confetti;
      } else {
        session.controller.closeCurrent();
      }
    } catch (error) {
      this.error = error instanceof FormsApiError ? error.message : 'Something went wrong. Please try again.';
    } finally {
      this.busy = false;
    }
  };

  private announce(): void {
    if (!this.isConnected) return;
    this.dispatchEvent(
      new CustomEvent('zb:event', {
        bubbles: true,
        composed: true,
        detail: { contract: 1, extensionId: EXTENSION_ID, instanceId: this.instanceId, type: 'ready', data: { available: true } },
      }),
    );
  }
}

export function defineSalesPopup(tag = SALES_POPUP_TAG): void {
  defineFormView();
  if (!customElements.get(tag)) customElements.define(tag, SalesPopupElement);
}

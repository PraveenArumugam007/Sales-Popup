/**
 * Draws one form: the popup card and its components. The storefront and the admin preview both use this
 * element, so what a merchant previews is what a shopper gets. It knows nothing about triggers or the API.
 * All merchant text is rendered as text, never as HTML.
 */

import { LitElement, html, nothing, svg, type TemplateResult } from 'lit';
import { formViewStyles } from './form-view.styles';
import { fontsReady } from './fonts';
import {
  BLOCK_WIDTH,
  SYSTEM_FONTS,
  fontStack,
  fontsOf,
  COUNTDOWN_LABELS,
  COUNTDOWN_UNITS,
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  alignOf,
  borderCss,
  channelOf,
  cornersOf,
  hasWidth,
  heightRange,
  iconFramed,
  imageSrc,
  inkOn,
  ICON_BORDER,
  isBanner,
  isSide,
  paintColor,
  paintCss,
  segmentsOf,
  COLUMN_SPLIT,
  COLUMNS,
  radiusCss,
  requiredMessage,
  rowsOf,
  selectedOf,
  sidesCss,
  stepsOf,
  widthOf,
  type Align,
  type Block,
  type ButtonBlock,
  type ChoiceBlock,
  type ColumnBlock,
  type ColumnsSegment,
  type CountdownBlock,
  type CouponBlock,
  type DesignStyle,
  type DividerBlock,
  type HeadingBlock,
  type IconBlock,
  type InputBlock,
  type InputField,
  type NoThanksBlock,
  type PopupIcon,
  type ProgressBlock,
  type Typography,
  type WheelBlock,
  wheelRim,
} from '@shared/forms/models/form.models';
import { POPUP_ICON_PATHS } from '@shared/forms/models/popup-icons';
import { DEFAULT_COUNTRY, DIAL_CODES, countryOptions, withDialCode } from '@shared/forms/models/countries';
import { cleanRich, hasFormatting, isSafeHref, parseRich, plainText, serializeRich, type RichNode } from '@shared/forms/models/rich-text';

export const FORM_VIEW_TAG = 'zb-sales-popup-view';
/** The bot trap's input name: not "website", "url" or the like, which autofill fills in for real people. */
export const TRAP_FIELD = 'zb-hp-x7';
/** Whole turns of a spin, and how long it takes (the same as the transition in the styles). */
const WHEEL_TURNS = 6;
const WHEEL_SPIN_MS = 4600;

export interface FormSubmit {
  fields: Partial<Record<InputField, string>>;
  consent: boolean;
  /** Only when the form has an SMS consent box. */
  smsConsent?: boolean;
  /** The options chosen, by question (choice component id). */
  answers?: Record<string, string[]>;
  website: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad2 = (n: number | string) => String(n).padStart(2, '0');
/** A line icon, drawn with the text color. */
const iconSvg = (name: PopupIcon, size: number) =>
  html`<svg viewBox="0 0 24 24" width=${size} height=${size} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d=${POPUP_ICON_PATHS[name]}></path></svg>`;

const INPUT_TYPES: Record<InputField, { type: string; autocomplete: string }> = {
  email: { type: 'email', autocomplete: 'email' },
  firstName: { type: 'text', autocomplete: 'given-name' },
  lastName: { type: 'text', autocomplete: 'family-name' },
  phone: { type: 'tel', autocomplete: 'tel' },
  birthday: { type: 'date', autocomplete: 'bday' },
};
/**
 * The winning confetti: two bursts from the bottom corners that shoot up, slow down and flutter as they fall.
 * Every piece gets its own path, timing, shape and spin from a fixed sequence, so each render draws the same
 * pieces (a re-render never makes them jump). The motion is in the styles (`.confetti`); sizes in the container's
 * cqw / cqh, so the bursts fit any popup.
 */
const CONFETTI = ((): string[] => {
  const colors = ['#f43f5e', '#fb923c', '#facc15', '#fbbf24', '#34d399', '#38bdf8', '#818cf8', '#e879f9'];
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = (v: number) => v.toFixed(2);
  return Array.from({ length: 72 }, (_, i) => {
    const right = i % 2 === 1;
    const shape = i % 6; // 0-2 a square-ish piece, 3-4 a streamer, 5 a dot
    const streamer = shape === 3 || shape === 4;
    const [w, h] = shape === 5 ? [7, 7] : streamer ? [4, 16 + rand() * 8] : [7 + rand() * 4, 10 + rand() * 5];
    const time = 2.8 + rand() * 1.6;
    const delay = i < 44 ? rand() * 0.18 : 0.45 + rand() * 0.35;
    return [
      `left:${n(right ? 93 + rand() * 5 : 2 + rand() * 5)}cqw`,
      `--dx:${n((18 + rand() * 52) * (right ? -1 : 1))}cqw`,
      `--up:${n(50 + rand() * 45)}cqh`,
      `--t:${n(time)}s`,
      `--d:${n(delay)}s`,
      `--c:${colors[Math.floor(rand() * colors.length)]}`,
      `--w:${n(w)}px`,
      `--h:${n(h)}px`,
      `--r:${shape === 5 ? '50%' : '1px'}`,
      `--f:${n(streamer ? 0.9 + rand() * 0.6 : 0.45 + rand() * 0.55)}s`,
      `--ax:${n(rand())}`,
      `--rz:${Math.round(rand() * 360)}deg`,
      `--sw:${n((rand() * 2 - 1) * 14)}px`,
    ].join(';');
  });
})();
const ALIGN_SELF: Record<Align, string> = { left: 'flex-start', center: 'center', right: 'flex-end' };
/** Space between blocks, across and down (px). */
export const GAP = 12;
/** Up to this top right radius the close button sits inside the curve; above it, outside. */
export const CLOSE_INSIDE_UP_TO = 100;

/** Editor: a tool next to the selected component. */
export type BlockAction = 'delete' | 'duplicate' | 'up' | 'down';
export interface BlockActionEvent {
  id: string;
  action: BlockAction;
}
/** Editor: the text of a component typed on the popup. `rich` is missing when it has no formatting. */
export interface BlockText {
  id: string;
  text: string;
  rich?: string;
}
/** Editor: formatting commands of the bar above a text (the browser's own editing commands). */
const FORMATS = [
  ['bold', 'Bold', 'B'],
  ['italic', 'Italic', 'I'],
  ['underline', 'Underline', 'U'],
  ['strikeThrough', 'Strike-through', 'S'],
  ['superscript', 'Superscript', 'x²'],
  ['subscript', 'Subscript', 'x₂'],
] as const;
const EMOJIS = ['😀', '😍', '🎉', '🔥', '⭐', '❤️', '🎁', '🛍️', '💸', '⏰', '✅', '👉', '📣', '🌸', '☀️', '❄️'];
/** Components whose words can be formatted. */
const RICH_KINDS: ReadonlySet<Block['kind']> = new Set(['heading', 'text', 'button', 'nothanks', 'input', 'consent']);

/** Draws formatted text as elements. Links only where a link may be (not inside a button). */
export function richTemplate(nodes: readonly RichNode[], links = true): (TemplateResult | string)[] {
  return nodes.map((n) => {
    if (typeof n === 'string') return n;
    const inner = richTemplate(n.children, links);
    switch (n.tag) {
      case 'a':
        if (!links) return html`${inner}`;
        return n.href.startsWith('/')
          ? html`<a href=${n.href}>${inner}</a>`
          : html`<a href=${n.href} target="_blank" rel="noopener noreferrer">${inner}</a>`;
      case 'b':
        return html`<b>${inner}</b>`;
      case 'i':
        return html`<i>${inner}</i>`;
      case 'u':
        return html`<u>${inner}</u>`;
      case 's':
        return html`<s>${inner}</s>`;
      case 'sup':
        return html`<sup>${inner}</sup>`;
      case 'sub':
        return html`<sub>${inner}</sub>`;
    }
  });
}

/** What the browser's editing left in a text, read back as the allowed formatting only. */
export function richFromDom(parent: Node): RichNode[] {
  const out: RichNode[] = [];
  parent.childNodes.forEach((node, index) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push((node.textContent ?? '').replace(/\u00a0/g, ' '));
      return;
    }
    if (!(node instanceof Element)) return;
    const children = richFromDom(node);
    const tag = node.localName;
    const bold = tag === 'b' || tag === 'strong' || /font-weight:\s*(bold|[6-9]00)/.test(node.getAttribute('style') ?? '');
    if (tag === 'br') out.push('\n');
    else if (tag === 'div' || tag === 'p') out.push(...(index ? ['\n'] : []), ...children);
    else if (bold) out.push({ tag: 'b', children });
    else if (tag === 'i' || tag === 'em') out.push({ tag: 'i', children });
    else if (tag === 'u') out.push({ tag: 'u', children });
    else if (tag === 's' || tag === 'strike' || tag === 'del') out.push({ tag: 's', children });
    else if (tag === 'sup' || tag === 'sub') out.push({ tag, children });
    else if (tag === 'a' && isSafeHref(node.getAttribute('href') ?? '')) out.push({ tag: 'a', href: node.getAttribute('href')!, children });
    else out.push(...children);
  });
  return out;
}

/** Editor: where a dragged component would go. */
export interface DropAt {
  /** null: an empty page. */
  id: string | null;
  after: boolean;
  /** Into a column of a Two columns component (its first marker's id), at the end of that column. */
  col?: { start: string; side: 'first' | 'second' };
}

/** Tool icons (24px grid), drawn with the text color. */
const TOOL_PATHS: Record<BlockAction, string> = {
  delete: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v5 M14 11v5',
  duplicate: 'M9 9h11v11H9z M5 15H4V4h11v1',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
};
const TOOL_LABELS: Record<BlockAction, string> = { delete: 'Delete', duplicate: 'Duplicate', up: 'Move up', down: 'Move down' };

export interface BlockResize {
  id: string;
  width?: number;
  height?: number;
}

/** A drag that started on a handle of the selected block. Lengths in the block's own CSS pixels. */
export interface ResizeStart {
  axis: 'x' | 'y' | 'xy';
  width: number;
  height: number;
  /** The width the percent is taken of. */
  content: number;
  /** Space between blocks in a row: a block of W% is W% of (content + gap), less the gap. */
  gap: number;
  align: Align;
  heightRange: { min: number; max: number } | null;
}

const clamp = (n: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(n)));

/** The size after moving the handle by dx, dy. A centered block grows on both sides, so twice as fast. */
export function resizedBlock(s: ResizeStart, dx: number, dy: number): Omit<BlockResize, 'id'> {
  const size: Omit<BlockResize, 'id'> = {};
  if (s.axis !== 'y') {
    const grow = s.align === 'center' ? 2 * dx : s.align === 'right' ? -dx : dx;
    size.width = clamp(((s.width + grow + s.gap) / (s.content + s.gap)) * 100, BLOCK_WIDTH);
  }
  if (s.axis !== 'x' && s.heightRange) size.height = clamp(s.height + dy, s.heightRange);
  return size;
}

/** Weight, letter spacing and line height; nothing for what the merchant has not set. */
export function typographyCss(t: Typography): string {
  return [
    t.weight ? `font-weight:${t.weight}` : '',
    t.letterSpacing !== undefined ? `letter-spacing:${t.letterSpacing}px` : '',
    t.lineHeight ? `line-height:${t.lineHeight / 100}` : '',
  ]
    .filter(Boolean)
    .join(';');
}

/** Seconds left: to a date, or a number of seconds from when this shopper first saw the popup. */
export function countdownLeft(b: CountdownBlock, now: number, seenAt: number): number {
  const end = b.mode === 'dynamic' ? seenAt + (b.duration ?? 0) * 1000 : Date.parse(b.endsAt);
  return Math.max(0, Math.floor((end - now) / 1000)) || 0;
}

const css_ = (...parts: (string | number | false | undefined)[]) => parts.filter(Boolean).join(';');

/** Every phone country code with its name in the shopper's language, sorted once. */
let countryList: [string, string][] | null = null;
function phoneCountries(): [string, string][] {
  return (countryList ??= countryOptions(typeof navigator === 'undefined' ? undefined : navigator.language));
}

/** The birthday as `YYYY-MM-DD`, or `--MM-DD` without a year; '' until day and month are chosen. */
export function birthdayOf(data: FormData): string {
  const day = String(data.get('birthday-day') ?? '');
  const month = String(data.get('birthday-month') ?? '');
  const year = String(data.get('birthday-year') ?? '').trim();
  if (!day || !month) return '';
  return /^\d{4}$/.test(year) ? `${year}-${month}-${day}` : `--${month}-${day}`;
}

/** `https:` or a path on the store: the same rule the server applies. */
function safeLink(url: string): string | null {
  if (/^\/(?![/\\])/.test(url)) return url;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export class FormViewElement extends LitElement {
  static override properties = {
    look: { attribute: false },
    blocks: { attribute: false },
    confetti: { type: Boolean },
    busy: { type: Boolean },
    error: { type: String },
    selectedId: { attribute: false },
    editable: { type: Boolean, reflect: true },
    apiBaseUrl: { attribute: false },
    seenAt: { attribute: false },
    canDuplicate: { attribute: false },
    dropAt: { attribute: false },
    step: { type: Number },
    sample: { type: Boolean },
    wheelTurn: { state: true },
    wonText: { state: true },
    formatMode: { state: true },
    linkError: { state: true },
    now: { state: true },
    copied: { state: true },
    country: { state: true },
  };

  static override styles = formViewStyles;

  declare look: DesignStyle | null;
  declare blocks: readonly Block[];
  declare confetti: boolean;
  declare busy: boolean;
  declare error: string;
  /** Admin only: the component being edited. */
  declare selectedId: string | null;
  /** Admin only: a click picks the component instead of using it. */
  declare editable: boolean;
  /** Where uploaded images are loaded from. */
  declare apiBaseUrl: string;
  /** When this shopper first saw the popup (ms): a per-visitor countdown starts here. */
  declare seenAt: number;
  /** Editor: whether the selected component may be copied. */
  declare canDuplicate: boolean;
  /** Editor: the drop marker while a new component is dragged over the popup. */
  declare dropAt: DropAt | null;
  private resizeObserver: ResizeObserver | undefined;
  /** The step of a form in steps that is shown (from 0). The storefront moves it; the editor sets it. */
  declare step: number;
  /** Admin previews: an image not chosen yet is shown as a place for it (shoppers get nothing there). */
  declare sample: boolean;
  /** Degrees the wheel has turned, in all; it only ever turns forward. */
  declare private wheelTurn: number;
  /** Where the wheel stopped, read out once it has. */
  declare private wonText: string;
  /** Editor: the link or emoji part of the format bar, when open. */
  declare private formatMode: 'link' | 'emoji' | null;
  declare private linkError: boolean;
  /** Editor: the text selection a link is added to while its address is typed. */
  private savedRange: Range | null = null;
  declare private now: number;
  declare private copied: boolean;
  /** The phone country code the shopper chose; null: the merchant's. */
  declare private country: string | null;
  private ticker: ReturnType<typeof setInterval> | undefined;

  constructor() {
    super();
    this.look = null;
    this.blocks = [];
    this.confetti = false;
    this.busy = false;
    this.error = '';
    this.selectedId = null;
    this.editable = false;
    this.apiBaseUrl = '';
    this.now = Date.now();
    this.seenAt = this.now;
    this.canDuplicate = true;
    this.dropAt = null;
    this.formatMode = null;
    this.linkError = false;
    this.step = 0;
    this.sample = false;
    this.wheelTurn = 0;
    this.wonText = '';
    this.copied = false;
    this.country = null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.ticker = setInterval(() => {
      if (this.blocks.some((b) => b.kind === 'countdown')) this.now = Date.now();
    }, 1000);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.ticker);
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('selectedId')) this.formatMode = null;
    if (changed.has('look') || changed.has('blocks') || changed.has('apiBaseUrl')) this.loadFonts();
    // Another popup, or its thank-you page: from the first step.
    if (changed.has('blocks') && !this.editable) this.step = 0;
    this.step = Math.max(0, Math.min(this.step, stepsOf(this.blocks).length - 1));
  }

  /** The fonts of this page, each loaded once; until one is there (or if it never is) its text uses the fallback. */
  private fontsKey = '';
  private loadFonts(): void {
    const fonts = fontsOf({ style: this.look ?? undefined, subscribe: this.blocks });
    const key = fonts.map((f) => f.src + f.family).join();
    if (key === this.fontsKey || !this.apiBaseUrl) return;
    this.fontsKey = key;
    void fontsReady(fonts, this.apiBaseUrl, 0);
  }

  /** A component's own font, after the popup's font when it can't be drawn. */
  private fontCss(b: Block): string {
    const stack = fontStack(b.font, fontStack(this.look?.font) ?? SYSTEM_FONTS.sans.stack);
    return stack ? `font-family:${stack}` : '';
  }

  /**
   * The first field that is not filled in right, in a part of the form; required fields left empty get the
   * merchant's own message.
   */
  private firstInvalid(scope: ParentNode): HTMLInputElement | HTMLSelectElement | null {
    for (const field of scope.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[data-message], select[data-message]')) {
      field.setCustomValidity('');
      if (field.dataset['message'] && field.validity.valueMissing) field.setCustomValidity(field.dataset['message']);
    }
    // Checkboxes of a required question: at least one.
    for (const group of scope.querySelectorAll<HTMLElement>('[data-required-group]')) {
      const boxes = [...group.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
      boxes.forEach((box) => box.setCustomValidity(''));
      if (boxes.length && !boxes.some((box) => box.checked)) boxes[0].setCustomValidity('Please choose at least one option.');
    }
    return scope.querySelector<HTMLInputElement | HTMLSelectElement>('input:invalid, select:invalid');
  }

  /** Next or previous step. Next only once this step's fields are right (not when skipped); empty steps are passed over. */
  private go(by: 1 | -1, check = true): void {
    if (this.editable) return;
    const steps = stepsOf(this.blocks);
    if (by > 0 && check) {
      const scope = this.renderRoot.querySelector(`[data-step="${this.step}"]`);
      const invalid = scope && this.firstInvalid(scope);
      if (invalid) {
        invalid.reportValidity();
        invalid.focus();
        return;
      }
    }
    let next = this.step + by;
    while (next > 0 && next < steps.length - 1 && !steps[next].length) next += by;
    if (next < 0 || next >= steps.length || !steps[next].length) return;
    this.step = next;
    // A keyboard or screen reader user lands on the new step, not back at the top of the page.
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(`[data-step="${next}"]`)?.querySelector<HTMLElement>('input, button, a, [tabindex]')?.focus(),
    );
  }

  protected override updated(): void {
    this.fillEditables();
    this.placeTools();
    const card = this.renderRoot.querySelector('.card');
    if (this.editable && card && !this.resizeObserver && typeof ResizeObserver === 'function') {
      // An image that finishes loading moves the components below it.
      this.resizeObserver = new ResizeObserver(() => this.placeTools());
      this.resizeObserver.observe(card);
    }
  }

  /**
   * Editor: the text being edited is not drawn by Lit (that would move the caret on every key), but written here,
   * from the cleaned markup, whenever it is not being typed in.
   */
  private fillEditables(): void {
    const active = (this.renderRoot as ShadowRoot).activeElement;
    for (const el of this.renderRoot.querySelectorAll<HTMLElement>('[data-rich]')) {
      const block = this.blocks.find((b) => b.id === el.dataset['rich']);
      if (!block || el === active) continue;
      const markup = serializeRich(this.richOf(block));
      if (el.dataset['shown'] !== markup) {
        el.innerHTML = markup; // Only the allowed tags, escaped text and checked links: see serializeRich.
        el.dataset['shown'] = markup;
      }
    }
  }

  private richOf(b: Block): RichNode[] {
    const rich = 'rich' in b ? b.rich : undefined;
    if (rich) return parseRich(rich);
    const plain = b.kind === 'heading' || b.kind === 'text' || b.kind === 'nothanks' ? b.text : 'label' in b ? b.label : '';
    return plain ? [plain] : [];
  }

  /** The words of a component: formatted, plain, or (editor, selected) a place to type them. */
  private words(b: Block, links: boolean, block = false): TemplateResult | (TemplateResult | string)[] {
    if (this.editable && b.id === this.selectedId && RICH_KINDS.has(b.kind)) {
      return html`<span
        class=${block ? 'rich-edit block-text' : 'rich-edit'}
        contenteditable="true"
        role="textbox"
        aria-label="Text"
        aria-multiline=${b.kind === 'text' || b.kind === 'consent' ? 'true' : 'false'}
        data-rich=${b.id}
        @input=${this.onRichInput}
        @keydown=${this.onRichKey}
        @paste=${this.onRichPaste}
        @focusout=${() => this.requestUpdate()}
      ></span>`;
    }
    return richTemplate(this.richOf(b), links);
  }

  private onRichInput = (event: Event): void => {
    const el = event.currentTarget as HTMLElement;
    const block = this.blocks.find((b) => b.id === el.dataset['rich']);
    if (!block) return;
    const multiline = block.kind === 'text' || block.kind === 'consent';
    let nodes = parseRich(cleanRich(serializeRich(richFromDom(el))));
    if (!multiline) nodes = parseRich(serializeRich(nodes).replace(/<br>/g, ' '));
    const markup = serializeRich(nodes);
    el.dataset['shown'] = markup;
    this.emit<BlockText>('block-text', { id: block.id, text: plainText(nodes), ...(hasFormatting(nodes) ? { rich: markup } : {}) });
  };

  /** Enter makes a new line only in a text or consent; a heading or a button stays on one line. */
  private onRichKey = (event: KeyboardEvent): void => {
    const el = event.currentTarget as HTMLElement;
    const block = this.blocks.find((b) => b.id === el.dataset['rich']);
    if (event.key === ' ') event.stopPropagation();
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (block?.kind === 'text' || block?.kind === 'consent') document.execCommand('insertLineBreak');
  };

  /** Pasted text comes in plain: formatting from another page is not kept. */
  private onRichPaste = (event: ClipboardEvent): void => {
    event.preventDefault();
    document.execCommand('insertText', false, event.clipboardData?.getData('text/plain') ?? '');
  };

  private selection(): Selection | null {
    const root = this.renderRoot as ShadowRoot & { getSelection?: () => Selection | null };
    return root.getSelection?.() ?? document.getSelection();
  }

  /** A command of the format bar on the text being edited. */
  private format(command: string): void {
    const el = this.renderRoot.querySelector<HTMLElement>('[data-rich]');
    if (!el) return;
    if (command === 'link' || command === 'emoji') {
      const sel = this.selection();
      this.savedRange = sel && sel.rangeCount && el.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
      this.formatMode = this.formatMode === command ? null : command;
      this.linkError = false;
      if (command === 'link') void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('.link-box input')?.focus());
      return;
    }
    el.focus();
    document.execCommand(command);
  }

  /** Back to the text, with the words that were selected before the link or emoji box took the focus. */
  private restoreSelection(): HTMLElement | null {
    const el = this.renderRoot.querySelector<HTMLElement>('[data-rich]');
    if (!el) return null;
    el.focus();
    const sel = this.selection();
    if (sel && this.savedRange) {
      sel.removeAllRanges();
      sel.addRange(this.savedRange);
    }
    return el;
  }

  private addLink(url: string): void {
    const href = url.trim();
    if (!isSafeHref(href)) {
      this.linkError = true;
      return;
    }
    if (!this.restoreSelection()) return;
    if (this.selection()?.isCollapsed) document.execCommand('insertText', false, href);
    else document.execCommand('createLink', false, href);
    this.formatMode = null;
  }

  private addEmoji(emoji: string): void {
    if (!this.restoreSelection()) return;
    document.execCommand('insertText', false, emoji);
    this.savedRange = this.selection()?.rangeCount ? this.selection()!.getRangeAt(0).cloneRange() : null;
  }

  /** Editor: the bar above a text, with the only formatting the popup keeps. */
  private formatBar(): TemplateResult | typeof nothing {
    const block = this.blocks.find((b) => b.id === this.selectedId);
    if (!block || !RICH_KINDS.has(block.kind)) return nothing;
    const keep = (e: Event) => e.preventDefault(); // keeps the text selected
    const links = block.kind !== 'button' && block.kind !== 'nothanks';
    return html`<div class="format" role="toolbar" aria-label="Text formatting" @mousedown=${keep}>
      ${FORMATS.map(([command, label, text]) => html`<button type="button" class="fmt ${command}" data-format=${command} aria-label=${label} title=${label}>${text}</button>`)}
      ${links
        ? html`<button type="button" class="fmt" data-format="link" aria-label="Insert link" title="Insert link" aria-expanded=${this.formatMode === 'link'}>🔗</button>
            <button type="button" class="fmt" data-format="unlink" aria-label="Remove link" title="Remove link">⛓️‍💥</button>`
        : nothing}
      <button type="button" class="fmt" data-format="emoji" aria-label="Emoji" title="Emoji" aria-expanded=${this.formatMode === 'emoji'}>🙂</button>
    </div>
    ${this.formatMode === 'link'
        ? html`<div class="format-pop link-box">
            <input
              type="url"
              aria-label="Link address"
              placeholder="https://… or /collections/sale"
              aria-invalid=${this.linkError ? 'true' : 'false'}
              @keydown=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  this.addLink((e.target as HTMLInputElement).value);
                } else if (e.key === 'Escape') this.formatMode = null;
              }}
            />
            <button type="button" data-format="apply-link">Add</button>
            ${this.linkError ? html`<span class="link-error" role="alert">Use an https:// address or a store path like /sale.</span>` : nothing}
          </div>`
        : nothing}
    ${this.formatMode === 'emoji'
        ? html`<div class="format-pop emoji-box" @mousedown=${keep}>
            ${EMOJIS.map((e) => html`<button type="button" class="fmt" data-emoji=${e} aria-label=${`Insert ${e}`}>${e}</button>`)}
          </div>`
        : nothing}`;
  }

  /** Puts the tools layer over the selected component. Outside the card, which cuts off what is beyond it. */
  private placeTools(): void {
    const tools = this.renderRoot.querySelector<HTMLElement>('.tools');
    const box = this.renderRoot.querySelector<HTMLElement>('.block.selected');
    const card = this.renderRoot.querySelector<HTMLElement>('.card');
    if (!tools || !box || !card) return;
    const scale = card.getBoundingClientRect().width / card.offsetWidth || 1;
    const host = this.getBoundingClientRect();
    const r = box.getBoundingClientRect();
    const px = (n: number) => `${Math.round((n / scale) * 10) / 10}px`;
    Object.assign(tools.style, { top: px(r.top - host.top), left: px(r.left - host.left), width: px(r.width), height: px(r.height) });
  }

  protected override firstUpdated(): void {
    this.renderRoot.addEventListener('click', this.pick, { capture: true });
    this.renderRoot.addEventListener('pointerdown', this.startResize);
  }

  private startResize = (event: Event): void => {
    const down = event as PointerEvent;
    const handle = (down.target as Element).closest<HTMLElement>('[data-handle]');
    const box = handle?.parentElement;
    const block = this.blocks.find((b) => b.id === box?.dataset['id']);
    const body = box?.closest<HTMLElement>('.body');
    if (!this.editable || !handle || !box || !body || !block || down.button !== 0) return;
    down.preventDefault();
    // The preview may draw the popup smaller (CSS zoom): pointer moves are in screen pixels.
    const scale = body.getBoundingClientRect().width / body.offsetWidth || 1;
    const pad = getComputedStyle(body);
    const column = box.closest<HTMLElement>('.col');
    const target = box.querySelector('img, .button');
    const start: ResizeStart = {
      axis: handle.dataset['handle'] as ResizeStart['axis'],
      width: box.getBoundingClientRect().width / scale,
      height: target ? target.getBoundingClientRect().height / scale : 0,
      // Inside a column, the width is the column's.
      content: column ? column.clientWidth : body.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight),
      gap: GAP,
      align: alignOf(block),
      heightRange: heightRange(block.kind),
    };
    let last = '';
    const move = (e: PointerEvent) => {
      const size = resizedBlock(start, (e.clientX - down.clientX) / scale, (e.clientY - down.clientY) / scale);
      const key = JSON.stringify(size);
      if (key !== last) this.emit<BlockResize>('block-resize', { id: block.id, ...size });
      last = key;
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.setPointerCapture(down.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  private pick = (event: Event): void => {
    if (!this.editable) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as Element;
    const format = target.closest<HTMLElement>('[data-format], [data-emoji]');
    if (format) {
      const command = format.dataset['format'];
      if (format.dataset['emoji']) this.addEmoji(format.dataset['emoji']);
      else if (command === 'apply-link') this.addLink(this.renderRoot.querySelector<HTMLInputElement>('.link-box input')?.value ?? '');
      else if (command) this.format(command);
      return;
    }
    if (target.closest('.link-box')) return;
    const tool = target.closest<HTMLButtonElement>('[data-action]');
    if (tool) {
      if (!tool.disabled && this.selectedId) {
        this.emit<BlockActionEvent>('block-action', { id: this.selectedId, action: tool.dataset['action'] as BlockAction });
      }
      return;
    }
    const id = (event.target as Element).closest<HTMLElement>('[data-id]')?.dataset['id'];
    if (id) this.emit('block-select', id);
  };

  /** Empties the form ("Reload form" after a submission). */
  reset(): void {
    this.renderRoot.querySelector('form')?.reset();
    this.wonText = '';
  }

  /** Admin preview: back to an empty first step, as a shopper would see it again. */
  restart(): void {
    this.reset();
    this.step = 0;
  }

  /**
   * Spins the wheel until the slice the server picked is under the pointer, and resolves once it has stopped and
   * the shopper has had a moment to see it. Without motion (reduced motion), it is there at once.
   */
  async spin(slice: number): Promise<void> {
    const wheel = this.blocks.find((b): b is WheelBlock => b.kind === 'wheel');
    if (!wheel || !wheel.slices.length) return;
    const angle = 360 / wheel.slices.length;
    // Not always the very middle of the slice, so it looks like a real spin.
    const target = -slice * angle + (Math.random() - 0.5) * angle * 0.6;
    const whole = this.wheelTurn - (((this.wheelTurn % 360) + 360) % 360);
    this.wonText = '';
    this.wheelTurn = whole + 360 * WHEEL_TURNS + (((target % 360) + 360) % 360);
    await this.updateComplete;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    await new Promise((done) => setTimeout(done, still ? 300 : WHEEL_SPIN_MS + 200));
    this.wonText = wheel.slices[slice]?.text ?? '';
    await new Promise((done) => setTimeout(done, 1200));
  }

  protected override render(): TemplateResult | typeof nothing {
    const s = this.look;
    if (!s) return nothing;
    const ink = inkOn(paintColor(s.background, '#ffffff'));
    const image = s.imageUrl && s.imageSide !== 'none' ? imageSrc(s.imageUrl, this.apiBaseUrl) : '';
    const cssUrl = image ? `url(${JSON.stringify(encodeURI(image))})` : '';
    let background = paintCss(s.background);
    if (image && s.imageSide === 'background') {
      const size = s.backgroundFit === 'fit' ? 'contain' : 'cover';
      // A gradient is a layer under the image; a color is the color under both.
      background = `${cssUrl} ${s.backgroundPosition ?? 'center'} / ${size} no-repeat, ${background}`;
    }
    // Outside the card, which cuts off everything beyond its curve.
    const outside = cornersOf(s)[1] > CLOSE_INSIDE_UP_TO;
    const close = html`<button
      class=${outside ? `close outside${s.layout === 'flyout' ? ' on-page' : ''}` : 'close'}
      type="button"
      aria-label="Close"
      @click=${() => this.emit('form-close')}
    >&times;</button>`;
    const corners = cornersOf(s)
      .map((r, i) => `--${['tl', 'tr', 'br', 'bl'][i]}:${r}px;`)
      .join('');
    // The image mixes with the background color under it.
    const blend = image && s.imageSide === 'background' ? `background-blend-mode:${s.backgroundBlend ?? 'normal'};` : '';
    // Admin previews: a side image not chosen yet shows where it goes.
    const placeholder = !image && (this.sample || this.editable) && isSide(s.imageSide);
    const side = image && isSide(s.imageSide)
      ? html`<div class="art" style="background-image:${cssUrl}"></div>`
      : placeholder
        ? html`<div class="art placeholder">${iconSvg('star', 24)}<span>Add your image</span></div>`
        : nothing;
    const banner = image && isBanner(s.imageSide) ? html`<img class="banner" src=${image} alt="" />` : nothing;
    const steps = stepsOf(this.blocks);
    const back =
      s.backArrow && this.step > 0 && steps.length > 1
        ? html`<button class="back" type="button" aria-label="Back" @click=${() => this.go(-1)}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5 M11 6l-6 6 6 6"></path></svg>
          </button>`
        : nothing;
    const cardSide = image || placeholder ? s.imageSide : '';
    // The page's own padding, if it has one.
    const pad = s.padding === undefined ? '' : (Array.isArray(s.padding) ? s.padding : [s.padding, s.padding, s.padding, s.padding]).map((n, i) => `--pad-${'trbl'[i]}:${n}px;`).join('');
    return html`
      <div class="card ${cardSide}" style="${s.font ? `font-family:${fontStack(s.font)};` : ''}background:${background};border-radius:${radiusCss(s)};${corners}${pad}${blend}--ink:${ink};--image-width:${s.imageWidth ?? IMAGE_WIDTH.default}%;--image-height:${s.imageHeight ?? IMAGE_HEIGHT.default}px">
        ${s.frame ? html`<div class="frame" style="border-color:${s.frame};border-radius:${Math.max(0, s.radius - 8)}px"></div>` : nothing}
        ${side}${s.imageSide === 'top' ? banner : nothing}
        <form class=${this.dropAt && this.dropAt.id === null ? 'body drop-empty' : 'body'} novalidate @submit=${this.onSubmit}>
          ${steps.map((blocks, i) => {
            const segments = segmentsOf(blocks);
            return html`<div class="step" data-step=${i} ?hidden=${i !== this.step}>
              ${segments.map((seg, k) =>
                seg.kind === 'full' ? this.rows(seg.blocks, i, steps.length) : this.columns(seg, k === 0, k === segments.length - 1, i, steps.length),
              )}
            </div>`;
          })}
          <div class="trap" aria-hidden="true">
            <!-- A bot trap. Its name and label match nothing that browser autofill or password managers fill in
                 (they ignore autocomplete="off" and fill hidden fields too), so only bots that fill every field
                 write here. -->
            <label
              >Leave empty
              <input name=${TRAP_FIELD} tabindex="-1" autocomplete="off" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other"
            /></label>
          </div>
          <div role="alert">${this.error ? html`<p class="error">${this.error}</p>` : nothing}</div>
        </form>
        ${s.imageSide === 'bottom' ? banner : nothing}
        ${back}${outside ? nothing : close}
        ${this.confetti
          ? html`<div class="confetti" aria-hidden="true">
              ${CONFETTI.map((style) => html`<i style=${style}><i><b></b></i></i>`)}
            </div>`
          : nothing}
      </div>
      ${outside ? close : nothing}${this.tools()}
    `;
  }

  /** Blocks in rows: side by side where their widths fit together. */
  private rows(blocks: readonly Block[], step: number, steps: number): TemplateResult[] {
    return rowsOf(blocks).map(
      (row) =>
        html`<div class=${row.length > 1 ? 'row shared' : 'row'} style=${this.rowStyle(row)}>
          ${row.map(
            (b) =>
              html`<div class=${this.blockClass(b)} data-id=${b.id} style=${css_(this.place(b), b.padding !== undefined && `padding:${sidesCss(b.padding)}`, this.fontCss(b))}>
                ${this.block(b, step, steps)}${this.handles(b)}
              </div>`,
          )}
        </div>`,
    );
  }

  /** Two columns: the page's side-by-side Layout, or a Two columns component. `top`/`bottom`: first or last on the step. */
  private columns({ start, first, second }: ColumnsSegment, top: boolean, bottom: boolean, step: number, steps: number): TemplateResult {
    if (start.element) return this.columnsElement(start, first, second, step, steps);
    const cls = [
      'cols',
      start.background ? 'filled' : '',
      start.background && top ? 'bleed-top' : '',
      start.background && bottom ? 'bleed-bottom' : '',
      start.valign === 'top' ? 'top' : '',
      start.mobile === 'hide-first' ? 'hide-first' : start.mobile === 'hide-second' ? 'hide-second' : '',
    ].filter(Boolean);
    return html`<div class=${cls.join(' ')} style="--split:${start.split ?? 50}%">
      <div class="col first" style=${start.background ? `background:${start.background}` : ''}>${this.rows(first, step, steps)}</div>
      <div class="col second">${this.rows(second, step, steps)}</div>
    </div>`;
  }

  /** A Two columns component: selectable as one component; each column takes components dropped into it. */
  private columnsElement(start: ColumnBlock, first: Block[], second: Block[], step: number, steps: number): TemplateResult {
    const col = (side: 'first' | 'second', blocks: Block[]) => {
      const into = this.dropAt?.col?.start === start.id && this.dropAt.col.side === side;
      const empty = !blocks.length && this.editable ? html`<p class="col-empty">Drop a component here</p>` : nothing;
      return html`<div class="col ${side}${into ? ' drop-into' : ''}" data-col="${start.id}:${side}">${blocks.length ? this.rows(blocks, step, steps) : empty}</div>`;
    };
    const cls = `${this.blockClass(start)} cols element${start.valign === 'middle' ? '' : ' top'}`;
    return html`<div class=${cls} data-id=${start.id} style="--split:${start.split ?? COLUMN_SPLIT.default}%;--gap:${start.gap ?? COLUMNS.gap.default}px">
      ${col('first', first)}${col('second', second)}
    </div>`;
  }

  private blockClass(b: Block): string {
    const drop = this.dropAt?.id === b.id ? (this.dropAt.after ? ' drop-after' : ' drop-before') : '';
    return `block${b.id === this.selectedId ? ' selected' : ''}${drop}`;
  }

  /** Editor: delete and duplicate on the left of the selected component, move up and down on its right. */
  private tools(): TemplateResult | typeof nothing {
    const index = this.editable ? this.blocks.findIndex((b) => b.id === this.selectedId) : -1;
    if (index < 0) return nothing;
    const tool = (action: BlockAction, disabled: boolean) =>
      html`<button type="button" class="tool" data-action=${action} aria-label=${TOOL_LABELS[action]} title=${TOOL_LABELS[action]} ?disabled=${disabled}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d=${TOOL_PATHS[action]} />
        </svg>
      </button>`;
    return html`<div class="tools" role="group" aria-label="Component tools">
      ${this.formatBar()}
      <div class="side start">${tool('delete', false)}${tool('duplicate', !this.canDuplicate)}</div>
      <div class="side end">${tool('up', index === 0)}${tool('down', index === this.blocks.length - 1)}</div>
    </div>`;
  }

  /** A narrower block sits left, in the middle or right. */
  private place(b: Block): string {
    const width = widthOf(b);
    if (width >= 100) return '';
    // Widths that add up to 100% fill the row exactly, gaps included.
    const less = Math.round(GAP * (1 - width / 100) * 100) / 100;
    return `flex:0 0 calc(${width}% - ${less}px)`;
  }

  /**
   * A row's blocks sit together: left, centered or right when they agree, else spread out. A row with an input
   * lines up at the bottom, so a button sits level with the field and not with its label.
   */
  private rowStyle(row: readonly Block[]): string {
    const aligns = new Set(row.map(alignOf));
    const justify = aligns.size === 1 ? ALIGN_SELF[row[0] ? alignOf(row[0]) : 'center'] : 'space-between';
    const items = row.length > 1 && row.some((b) => b.kind === 'input') ? ';align-items:flex-end' : '';
    return row.length === 1 && widthOf(row[0]) >= 100 ? '' : `justify-content:${justify}${items}`;
  }

  private handles(b: Block): TemplateResult | typeof nothing {
    if (!this.editable || b.id !== this.selectedId) return nothing;
    const side = alignOf(b) === 'right' ? 'start' : 'end';
    const x = hasWidth(b.kind);
    const y = !!heightRange(b.kind) && !(b.kind === 'image' && !b.url);
    const handle = (axis: string) => html`<span class="handle ${axis} ${axis === 'y' ? '' : side}" data-handle=${axis} aria-hidden="true"></span>`;
    return html`${x ? handle('x') : nothing}${y ? handle('y') : nothing}${x && y ? handle('xy') : nothing}`;
  }

  private block(b: Block, step = 0, steps = 1): TemplateResult {
    const textStyle = (t: { size: number; color: string; align: string } & Typography) =>
      css_(`font-size:${t.size}px;color:${t.color};text-align:${t.align}`, typographyCss(t));
    switch (b.kind) {
      case 'heading':
        return this.heading(b, textStyle(b));
      case 'text':
        return html`<p style=${textStyle(b)}>${this.words(b, true, true)}</p>`;
      case 'image':
        if (b.url) {
          const img = html`<img src=${imageSrc(b.url, this.apiBaseUrl)} alt=${b.alt} style=${this.imageSize(b)} />`;
          const link = b.link ? safeLink(b.link) : null;
          return link ? html`<a class="image-link" href=${link} @click=${this.onLink}>${img}</a>` : img;
        }
        return this.sample || this.editable
          ? html`<div class="placeholder" style=${b.height ? `height:${b.height}px` : ''}>${iconSvg('star', 24)}<span>Add your image</span></div>`
          : html`<div></div>`;
      case 'input':
        return b.field === 'birthday' ? this.birthday(b) : this.input(b);
      case 'consent':
        return html`<label class="consent"
          ><input type="checkbox" name=${channelOf(b) === 'sms' ? 'smsConsent' : 'consent'} ?required=${b.required} /><span>${this.words(b, true)}</span></label
        >`;
      case 'icon':
        return this.icon(b);
      case 'divider':
        return this.divider(b);
      case 'column':
        return html``;
      case 'progress':
        return this.progress(b, step, steps);
      case 'choice':
        return this.choice(b);
      case 'reward':
        return html`<p class="reward" style=${textStyle(b)}>${b.text}</p>`;
      case 'button':
        return this.button(b);
      case 'coupon':
        return this.coupon(b);
      case 'countdown':
        return this.countdown(b);
      case 'nothanks':
        return this.noThanks(b);
      case 'spacer':
        return html`<div style="height:${b.height}px"></div>`;
      case 'step':
        return html``;
      case 'wheel':
        return this.wheel(b);
    }
  }

  private icon(b: IconBlock): TemplateResult {
    // A background or a border has room around the icon; its corners are rounded in percent (50: a circle).
    const shape = css_(
      `color:${b.color}`,
      b.background && `background:${paintCss(b.background)}`,
      b.border && `border:${b.borderWidth ?? ICON_BORDER.width}px solid ${b.borderColor ?? b.color}`,
      iconFramed(b) && `padding:${Math.round(b.size * 0.6)}px;border-radius:${b.radius ?? ICON_BORDER.radius}%`,
    );
    return html`<div class="icon-row" style="justify-content:${ALIGN_SELF[b.align ?? 'center']}">
      <span class="icon-shape" style=${shape}>${iconSvg(b.icon, b.size)}</span>
    </div>`;
  }

  private divider(b: DividerBlock): TemplateResult {
    return html`<hr class="divider" style="border-top:${b.thickness}px ${b.style ?? 'solid'} ${b.color}" />`;
  }

  /** Where the shopper is: dots, a bar, or "Step 2 of 3". */
  private progress(b: ProgressBlock, step: number, steps: number): TemplateResult {
    const track = b.track ?? `color-mix(in srgb, ${b.color} 25%, transparent)`;
    const style = `--fill:${b.color};--track:${track};justify-content:${ALIGN_SELF[b.align ?? 'center']}`;
    const label = `Step ${step + 1} of ${steps}`;
    if (b.style === 'numbers') return html`<p class="progress" style="${style};color:${b.color}">${label}</p>`;
    if (b.style === 'bar') {
      return html`<div class="progress" style=${style} role="img" aria-label=${label}>
        <span class="bar"><i style="width:${Math.round(((step + 1) / steps) * 100)}%"></i></span>
      </div>`;
    }
    return html`<div class="progress" style=${style} role="img" aria-label=${label}>
      ${Array.from({ length: steps }, (_, i) => html`<span class=${i === step ? 'dot on' : 'dot'}></span>`)}
    </div>`;
  }

  private choice(b: ChoiceBlock): TemplateResult {
    const box = css_(
      b.textColor && `color:${b.textColor}`,
      b.background && `background:${paintCss(b.background)}`,
      b.border === false ? 'border-style:none' : b.borderColor && `border-color:${b.borderColor}`,
      b.border !== false && b.borderWidth !== undefined && `border-width:${sidesCss(b.borderWidth)}`,
      b.radius !== undefined && `border-radius:${sidesCss(b.radius)}`,
      // Its own padding sets the height, down to 24px, the smallest target that is still easy to tap.
      b.optionPadding !== undefined && `padding:${sidesCss(b.optionPadding)};min-height:24px`,
    );
    const name = `answer:${b.id}`;
    const label = html`${b.label}${b.required ? ' *' : ''}`;
    const chosen = selectedOf(b);
    if (b.control === 'dropdown') {
      return html`<label class="field">
        <span>${label}</span>
        <select name=${name} style=${box} ?required=${b.required}>
          <option value="">${b.placeholder || 'Choose an option'}</option>
          ${b.options.map((o) => html`<option value=${o} ?selected=${chosen.includes(o)}>${o}</option>`)}
        </select>
      </label>`;
    }
    const type = b.control === 'radio' ? 'radio' : 'checkbox';
    // A checkbox question that is required needs one box ticked; radio buttons check that themselves.
    const clear = (e: Event) =>
      (e.currentTarget as HTMLElement).querySelectorAll<HTMLInputElement>('input').forEach((i) => i.setCustomValidity(''));
    return html`<fieldset class="choice ${b.layout ?? 'vertical'}" ?data-required-group=${b.required && type === 'checkbox'} @change=${clear}>
      <legend>${label}</legend>
      ${b.options.map(
        (o) =>
          html`<label class="option" style=${box}
            ><input type=${type} name=${name} value=${o} ?checked=${chosen.includes(o)} ?required=${b.required && type === 'radio'} />${o}</label
          >`,
      )}
    </fieldset>`;
  }

  /** Day and month, and the year when asked for. */
  private birthday(b: InputBlock): TemplateResult {
    const style = css_(
      b.textColor && `color:${b.textColor}`,
      b.background && `background:${paintCss(b.background)}`,
      b.borderColor && `border-color:${b.borderColor}`,
      b.borderWidth !== undefined && `border-width:${sidesCss(b.borderWidth)}`,
    );
    const message = requiredMessage(b);
    const day = html`<select name="birthday-day" aria-label="Day" autocomplete="bday-day" style=${style} data-message=${message} ?required=${b.required}>
      <option value="">Day</option>
      ${Array.from({ length: 31 }, (_, i) => html`<option value=${pad2(i + 1)}>${i + 1}</option>`)}
    </select>`;
    const month = html`<select name="birthday-month" aria-label="Month" autocomplete="bday-month" style=${style} data-message=${message} ?required=${b.required}>
      <option value="">Month</option>
      ${MONTHS.map((m, i) => html`<option value=${pad2(i + 1)}>${m}</option>`)}
    </select>`;
    return html`<fieldset class="field">
      <legend>${this.words(b, true)}${b.required ? ' *' : ''}</legend>
      <div class="dmy">
        ${b.order === 'md' ? [month, day] : [day, month]}
        ${b.year
          ? html`<input name="birthday-year" type="number" inputmode="numeric" min="1900" max="2100" placeholder="Year" aria-label="Year (optional)" autocomplete="bday-year" style=${style} />`
          : nothing}
      </div>
    </fieldset>`;
  }

  private wheel(b: WheelBlock): TemplateResult {
    const n = Math.max(2, b.slices.length);
    const angle = 360 / n;
    const r = 92;
    const at = (deg: number) => {
      const t = (deg * Math.PI) / 180;
      return `${(100 + r * Math.sin(t)).toFixed(2)} ${(100 - r * Math.cos(t)).toFixed(2)}`;
    };
    const fontSize = n > 8 ? 8 : n > 6 ? 9.5 : 11;
    const chars = n > 8 ? 12 : 14;
    // Slice i is centered i slices clockwise from the top; its words run out from the middle.
    const ink = (i: number) => (b.textColors?.length ? b.textColors[i % b.textColors.length] : b.textColor);
    const slices = b.slices.map(
      (s, i) => svg`<path d="M100 100 L${at(i * angle - angle / 2)} A${r} ${r} 0 0 1 ${at(i * angle + angle / 2)} Z" fill=${b.colors[i % b.colors.length] ?? '#475569'} stroke="#ffffff" stroke-width="1"></path>
        <text transform="rotate(${i * angle - 90} 100 100)" x=${100 + r * 0.58} y="100" fill=${ink(i)} font-size=${fontSize} font-weight="700" text-anchor="middle" dominant-baseline="central">${s.text.length > chars ? `${s.text.slice(0, chars - 1)}…` : s.text}</text>`,
    );
    // A wide rim with lights, or a thin ring.
    const ring = wheelRim(b);
    const rim = !ring.thin
      ? svg`<circle cx="100" cy="100" r="96" fill="none" stroke=${ring.color} stroke-width="9"></circle>
          ${Array.from({ length: 16 }, (_, i) => {
            const t = (i * 22.5 * Math.PI) / 180;
            return svg`<circle cx=${(100 + 96 * Math.sin(t)).toFixed(2)} cy=${(100 - 96 * Math.cos(t)).toFixed(2)} r="2.2" fill="#fffbeb"></circle>`;
          })}`
      : svg`<circle cx="100" cy="100" r="93" fill="none" stroke=${ring.color} stroke-width="3"></circle>`;
    const hub = b.centerIcon ? 18 : 14;
    const area = css_(
      b.layoutPadding !== undefined && `padding:${sidesCss(b.layoutPadding)}`,
      b.background && `background:${paintCss(b.background)}`,
      b.image &&
        `background-image:url(${JSON.stringify(encodeURI(imageSrc(b.image, this.apiBaseUrl)))});background-size:${b.imageFit === 'fit' ? 'contain' : 'cover'};background-position:${b.imagePosition ?? 'center'};background-repeat:no-repeat`,
      !!b.height && `min-height:${b.height}px`,
      `justify-content:${b.valign === 'top' ? 'flex-start' : b.valign === 'bottom' ? 'flex-end' : 'center'}`,
    );
    return html`<div class="wheel-area" style=${area}>
      ${b.label ? html`<p class="wheel-label">${b.label}</p>` : nothing}
      <div class="wheel" style=${css_(b.wheelPadding !== undefined && `padding:${sidesCss(b.wheelPadding)}`)}>
        <svg viewBox="0 0 200 200" role="img" aria-label=${`Prize wheel: ${b.slices.map((s) => s.text).join(', ')}`}>
          <g class="spin" style="transform:rotate(${this.wheelTurn}deg)">
            ${slices}
            ${rim}
          </g>
          <circle cx="100" cy="100" r=${hub} fill="#ffffff" stroke=${b.pointerColor} stroke-width="3"></circle>
          ${b.centerIcon
            ? svg`<g transform="translate(100 100) scale(0.95) translate(-12 -12)" fill="none" stroke=${b.pointerColor} stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d=${POPUP_ICON_PATHS[b.centerIcon]}></path></g>`
            : nothing}
          <polygon points="88,0 112,0 100,24" fill=${b.pointerColor} stroke="#ffffff" stroke-width="2" stroke-linejoin="round"></polygon>
        </svg>
      </div>
      <p class="visually-hidden" role="status">${this.wonText ? `The wheel stopped on ${this.wonText}.` : ''}</p>
    </div>`;
  }

  /** H1 to H4; H2 when not chosen. */
  private heading(b: HeadingBlock, style: string): TemplateResult {
    const words = this.words(b, true, true);
    switch (b.level ?? 2) {
      case 1:
        return html`<h1 style=${style}>${words}</h1>`;
      case 3:
        return html`<h3 style=${style}>${words}</h3>`;
      case 4:
        return html`<h4 style=${style}>${words}</h4>`;
      default:
        return html`<h2 style=${style}>${words}</h2>`;
    }
  }

  private coupon(b: CouponBlock): TemplateResult {
    const style = css_(
      b.color && `color:${b.color}`,
      b.background && `background:${paintCss(b.background)}`,
      b.borderColor && `border-color:${b.borderColor}`,
      b.radius !== undefined && `border-radius:${b.radius}px`,
    );
    return html`<div class="coupon" style=${style}>
      <code>${b.code}</code>
      <button type="button" @click=${() => this.copy(b.code)}>${this.copied ? 'Copied' : 'Copy'}</button>
    </div>`;
  }

  /** A link-style button that closes the popup. */
  private noThanks(b: NoThanksBlock): TemplateResult {
    const style = css_(
      `color:${b.color};font-size:${b.size}px;text-align:${b.align}`,
      typographyCss(b),
      b.background && `background:${paintCss(b.background)}`,
    );
    return html`<button class=${b.background ? 'nothanks filled' : 'nothanks'} type="button" style=${style} @click=${() => this.emit('form-close')}>${this.words(b, false)}</button>`;
  }

  /** A sized image fills its width; with a height it is cropped (fill) or shown whole (fit). */
  private imageSize(b: Extract<Block, { kind: 'image' }>): string {
    if (!b.width && !b.height) return '';
    const height = b.height ? `;height:${b.height}px;object-fit:${b.fit === 'fit' ? 'contain' : 'cover'}` : '';
    return `width:100%${height}`;
  }

  private input(b: InputBlock): TemplateResult {
    const { type, autocomplete } = INPUT_TYPES[b.field];
    const style = css_(
      b.textColor && `color:${b.textColor}`,
      b.background && `background:${paintCss(b.background)}`,
      b.borderColor && `border-color:${b.borderColor}`,
      b.borderWidth !== undefined && `border-width:${sidesCss(b.borderWidth)}`,
    );
    const field = html`<input
      id="field-${b.id}"
      name=${b.field}
      type=${type}
      autocomplete=${autocomplete}
      placeholder=${b.placeholder}
      maxlength="200"
      style=${style}
      data-message=${requiredMessage(b)}
      ?required=${b.required}
      @input=${(e: Event) => (e.target as HTMLInputElement).setCustomValidity('')}
    />`;
    const words = html`<span class=${b.hideLabel ? 'visually-hidden' : ''}>${this.words(b, true)}${b.required ? ' *' : ''}</span>`;
    if (b.field !== 'phone') return html`<label class="field">${words}${field}</label>`;
    // The country code: a short "+91" on screen; the list, and screen readers, give the country's name.
    const country = this.phoneCountry(b);
    const pick = (e: Event) => (this.country = (e.target as HTMLSelectElement).value);
    return html`<div class="field">
      <label for="field-${b.id}">${words}</label>
      <div class="tel">
        <span class="cc" style=${style}>
          <span aria-hidden="true">+${DIAL_CODES[country]}</span>
          <select name="phone-country" aria-label="Country code" autocomplete="tel-country-code" @change=${pick}>
            ${phoneCountries().map(([code, name]) => html`<option value=${code} ?selected=${code === country}>${name}</option>`)}
          </select>
        </span>
        ${field}
      </div>
    </div>`;
  }

  /** The phone's country code: the shopper's choice, else the merchant's. */
  private phoneCountry(b: InputBlock): string {
    const code = this.country ?? b.country ?? DEFAULT_COUNTRY;
    return code in DIAL_CODES ? code : DEFAULT_COUNTRY;
  }

  private button(b: ButtonBlock): TemplateResult {
    const style = css_(
      `background:${paintCss(b.background)};color:${b.color}`,
      b.height && `min-height:${b.height}px`,
      b.size && `font-size:${b.size}px`,
      typographyCss(b),
      b.inner !== undefined && `padding:${sidesCss(b.inner)}`,
      b.border && borderCss(b.border, sidesCss(b.border.width)),
      b.radius !== undefined && `border-radius:${sidesCss(b.radius)}`,
    );
    const link = b.action === 'link' ? safeLink(b.url) : null;
    const label = this.words(b, false);
    if (link) return html`<a class="button" style=${style} href=${link} @click=${this.onLink}>${label}</a>`;
    if (b.action === 'submit') {
      return html`<button class="button" style=${style} type="submit" ?disabled=${this.busy}>${this.busy ? 'Please wait…' : label}</button>`;
    }
    if (b.action === 'skip') return html`<button class="button" style=${style} type="button" @click=${this.skip}>${label}</button>`;
    if (b.action === 'next' || b.action === 'prev') {
      const by = b.action === 'prev' ? -1 : 1;
      return html`<button class="button" style=${style} type="button" @click=${() => this.go(by, b.action === 'next')}>${label}</button>`;
    }
    return html`<button class="button" style=${style} type="button" @click=${() => this.emit('form-close')}>${label}</button>`;
  }

  private countdown(b: CountdownBlock): TemplateResult {
    const left = countdownLeft(b, this.now, this.seenAt);
    const values = [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
    const box = b.background ? paintCss(b.background) : (b.theme === 'dark' ? '#111827' : b.theme === 'light' ? '#ffffff' : '');
    const style = css_(
      `color:${b.color}`,
      box && `--box:${box}`,
      b.numberSize && `--number:${b.numberSize}px`,
      b.labelSize && `--label:${b.labelSize}px`,
    );
    const sep = b.separator?.show
      ? html`<span class="sep" aria-hidden="true" style="font-size:${b.separator.size}px;color:${b.separator.color}">:</span>`
      : nothing;
    return html`<div class=${box ? 'countdown boxed' : 'countdown'} style=${style} role="timer" aria-live="off">
      ${COUNTDOWN_UNITS.map(
        (unit, i) =>
          html`${i ? sep : nothing}<div>
              <b>${String(values[i]).padStart(2, '0')}</b
              ><span style=${b.labelColor ? `color:${b.labelColor}` : ''}>${b.labels?.[unit] || COUNTDOWN_LABELS[unit]}</span>
            </div>`,
      )}
    </div>`;
  }

  /** Skip step: the next step unchecked; on the last step, the form is sent without what was typed on it. */
  private skip = (): void => {
    if (this.editable) return;
    if (this.step < stepsOf(this.blocks).length - 1) return this.go(1, false);
    const scope = this.renderRoot.querySelector(`[data-step="${this.step}"]`);
    scope?.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select').forEach((el) => {
      if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) el.checked = false;
      else el.value = '';
    });
    this.renderRoot.querySelector('form')?.requestSubmit();
  };

  private onSubmit = (event: Event): void => {
    event.preventDefault();
    if (this.busy || this.editable) return;
    const form = event.target as HTMLFormElement;
    const invalid = this.firstInvalid(form);
    if (invalid) {
      // On another step: that step is shown first, so the message can be seen.
      const step = Number(invalid.closest<HTMLElement>('[data-step]')?.dataset['step'] ?? this.step);
      this.step = step;
      void this.updateComplete.then(() => {
        invalid.reportValidity();
        invalid.focus();
      });
      return;
    }
    const data = new FormData(form);
    const fields: FormSubmit['fields'] = {};
    const answers: Record<string, string[]> = {};
    let sms: boolean | undefined;
    for (const b of this.blocks) {
      if (b.kind === 'choice') {
        const chosen = data.getAll(`answer:${b.id}`).map(String).filter(Boolean);
        if (chosen.length) answers[b.id] = chosen;
      }
      if (b.kind === 'consent' && channelOf(b) === 'sms') sms = data.has('smsConsent');
      if (b.kind !== 'input') continue;
      const typed = b.field === 'birthday' ? birthdayOf(data) : String(data.get(b.field) ?? '').trim();
      const value = b.field === 'phone' ? withDialCode(typed, this.phoneCountry(b)) : typed;
      if (value) fields[b.field] = value;
    }
    this.emit<FormSubmit>('form-submit', {
      fields,
      consent: data.has('consent'),
      ...(sms === undefined ? {} : { smsConsent: sms }),
      ...(Object.keys(answers).length ? { answers } : {}),
      website: String(data.get(TRAP_FIELD) ?? ''),
    });
  };

  /** The admin preview cancels this, so a click on a link button does not leave the builder. */
  private onLink = (event: Event): void => {
    const go = this.dispatchEvent(new CustomEvent('form-link', { cancelable: true }));
    if (!go) event.preventDefault();
  };

  private async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.copied = true;
    } catch {
      // No clipboard permission: the code can still be selected by hand.
    }
  }

  private emit<T>(type: string, detail?: T): void {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

export function defineFormView(): void {
  if (!customElements.get(FORM_VIEW_TAG)) customElements.define(FORM_VIEW_TAG, FormViewElement);
}

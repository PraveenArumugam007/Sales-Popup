import { CUSTOM_ELEMENTS_SCHEMA, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, input, inject, output, signal, untracked, viewChild } from '@angular/core';
import {
  hasWheel,
  pageBlocks,
  pickSlice,
  popupWidthOn,
  resultPage,
  stepsOf,
  thankYouLook,
  type Block,
  type DesignPage,
  type DesignStyle,
  type FormDefinition,
  type Prize,
  type WheelBlock,
} from '@shared/forms/models/form.models';
import { FormsApiService } from './forms-api.service';
import { IconComponent } from './icon.component';
import {
  defineFormView,
  type BlockActionEvent,
  type BlockResize,
  type BlockText,
  type DropAt,
  type FormViewElement,
} from '@common/storefront-view/form-view.element';
import { TILE_DRAG_TYPE, type NewComponent } from './editor/component-picker.component';
import { stepPages } from '@shared/forms/steps';
import { columnEnd, pairOf } from '@shared/forms/columns';

/** The screens the preview stands for. */
const SCREEN = { desktop: 1366, mobile: 375 };
/** The phone frame around the mobile screen: the screen and its two 10px edges. */
const PHONE_WIDTH = SCREEN.mobile + 20;
/** The browser window's edges and the space around the popup in it. */
const BROWSER_INSET = 50;

export type FormPage = DesignPage;

/** After a submission in the preview: the page the shopper would get. */
interface Result {
  blocks: Block[];
  look: DesignStyle;
  confetti: boolean;
}

/**
 * The form as shoppers see it, drawn by the same element the storefront uses. The full preview (no page given)
 * works as on the store: Next goes to the next step, the submit button spins the wheel and opens the winning,
 * losing or thank-you page, and closing it offers to show it again (except on that last page, which stays open).
 * Nothing is sent to the server.
 */
@Component({
  selector: 'sp-form-preview',
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [IconComponent],
  template: `
    @if (live()) {
      <div class="canvas-bar">
        <div class="device" role="group" aria-label="Device">
          <button type="button" class="icon" aria-label="Desktop" title="Desktop" [attr.aria-pressed]="!mobile()" (click)="mobile.set(false)"><sp-icon name="desktop" [size]="18" /></button>
          <button type="button" class="icon" aria-label="Mobile" title="Mobile" [attr.aria-pressed]="mobile()" (click)="mobile.set(true)"><sp-icon name="mobile" [size]="18" /></button>
        </div>
        <div class="canvas-tools"><ng-content /></div>
      </div>
      <ng-content select="sp-page-tabs" />
    } @else if (showTabs()) {
      <div class="row preview-bar">
        <div class="segmented" role="group" aria-label="Page">
          @for (p of pages(); track p.index) {
            <button type="button" [attr.aria-pressed]="current() === 'subscribe' && shownStep() === p.index" (click)="pickStep(p.index)">{{ p.name }}</button>
          }
          @if (definition().type === 'newsletter') {
            <button type="button" [attr.aria-pressed]="current() === 'thankYou'" (click)="pickPage('thankYou')">{{ spin() ? 'Winning page' : 'Thank you page' }}</button>
          }
          @if (hasLosing()) {
            <button type="button" [attr.aria-pressed]="current() === 'losing'" (click)="pickPage('losing')">Losing page</button>
          }
        </div>
        <div class="device" role="group" aria-label="Device">
          <button type="button" class="icon" aria-label="Desktop" title="Desktop" [attr.aria-pressed]="!mobile()" (click)="mobile.set(false)"><sp-icon name="desktop" [size]="18" /></button>
          <button type="button" class="icon" aria-label="Mobile" title="Mobile" [attr.aria-pressed]="mobile()" (click)="mobile.set(true)"><sp-icon name="mobile" [size]="18" /></button>
        </div>
      </div>
      <p class="muted small preview-hint">Try it as a shopper: the buttons work as on your store. Nothing is saved or sent.</p>
    }
    <div
      class="stage"
      #stage
      (dragover)="dragOver($event)"
      (dragleave)="dragLeave($event)"
      (drop)="drop($event)"
    >
      @if (ended(); as message) {
        <div class="preview-ended" role="status">
          <p>{{ message }}</p>
          <button type="button" class="primary" (click)="restart()">Show the popup again</button>
        </div>
      }
      <div
        class="screen"
        [class.phone]="framed() && mobile()"
        [class.desktop]="framed() && !mobile()"
        [class.flyout]="look().layout === 'flyout'"
        [class.left]="look().layout === 'flyout' && look().corner.endsWith('left')"
        [class.top]="look().layout === 'flyout' && look().corner.startsWith('top')"
        [hidden]="!!ended()"
        [style.zoom]="phoneZoom()"
      >
      @if (framed() && !mobile()) {
        <div class="browser-bar" aria-hidden="true">
          <span class="dots"><i></i><i></i><i></i></span>
          <span class="address">your-store.com</span>
        </div>
      }
      <div class="screen-page">
      <zb-sales-popup-view
        #view
        [hidden]="!!ended()"
        [style.width.px]="width()"
        [style.zoom]="framed() && mobile() ? null : zoom()"
        [look]="look()"
        [blocks]="blocks()"
        [apiBaseUrl]="apiBaseUrl()"
        [selectedId]="selectedId()"
        [editable]="editable()"
        [sample]="true"
        [busy]="busy()"
        [confetti]="confetti()"
        [canDuplicate]="canDuplicate()"
        [seenAt]="seenAt()"
        [step]="shownStep()"
        [dropAt]="dropAt()"
        (block-select)="pick($event)"
        (block-action)="blockAction.emit($any($event).detail)"
        (block-text)="blockText.emit($any($event).detail)"
        (block-resize)="blockResize.emit($any($event).detail)"
        (form-submit)="submit()"
        (form-close)="close()"
        (form-link)="$event.preventDefault()"
      ></zb-sales-popup-view>
      </div>
      </div>
    </div>
  `,
})
export class FormPreviewComponent {
  readonly definition = input.required<FormDefinition>();
  readonly page = input<FormPage | null>(null);
  readonly selectedId = input<string | null>(null);
  readonly editable = input(false);
  /** The editor's preview: a title and the device tabs, for the page that is being edited. */
  readonly live = input(false);
  readonly blockSelect = output<string>();
  /** Editor only: a block was resized by its handles. */
  readonly blockResize = output<BlockResize>();
  /** Editor: whether the selected component may be copied. */
  readonly canDuplicate = input(true);
  /** Editor: the step shown, of a form in steps. */
  readonly step = input(0);
  /** Editor: a tool beside the selected component was used. */
  readonly blockAction = output<BlockActionEvent>();
  /** Editor: words typed (and formatted) on the popup. */
  readonly blockText = output<BlockText>();
  /** Editor: a component tile was dropped; `index` is where it goes. */
  readonly componentDrop = output<NewComponent & { index: number }>();
  protected readonly dropAt = signal<DropAt | null>(null);
  /** A per-shopper countdown starts again with every change, so it shows the whole time that was set. */
  protected readonly seenAt = computed(() => (this.definition(), Date.now()));

  protected readonly apiBaseUrl = inject(FormsApiService).baseUrl;
  protected readonly picked = signal<FormPage>('subscribe');
  /** The template preview's own step tabs: the step pages, then the subscribe page. */
  protected readonly pages = computed(() => stepPages(this.definition().design));
  private readonly pickedStep = signal(0);
  protected readonly shownStep = computed(() => (this.page() === null ? Math.min(this.pickedStep(), this.pages().length - 1) : this.step()));
  protected readonly mobile = signal(false);
  protected readonly showTabs = computed(() => this.page() === null);
  /** Works as on the store: the full preview, not the editor or a thumbnail. */
  private readonly interactive = computed(() => this.page() === null && !this.live() && !this.editable());
  protected readonly spin = computed(() => hasWheel(this.definition().design));
  protected readonly hasLosing = computed(() => this.spin() && !!this.definition().design.losing?.length);
  protected readonly current = computed<FormPage>(() => this.page() ?? this.picked());
  /** The page a submission in the preview led to. */
  private readonly result = signal<Result | null>(null);
  /** The popup was closed (or left): what would happen, and a way to show it again. */
  protected readonly ended = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly confetti = computed(() => !!this.result()?.confetti);
  protected readonly width = computed(() =>
    popupWidthOn(this.mobile() ? SCREEN.mobile : SCREEN.desktop, this.definition().design.style.width),
  );
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly view = viewChild.required<ElementRef<FormViewElement>>('view');
  private readonly room = signal(0);
  /** A popup wider than the preview area is drawn smaller, so its proportions stay right. */
  protected readonly zoom = computed(() => (this.room() ? Math.min(1, (this.room() - (this.framed() ? BROWSER_INSET : 0)) / this.width()) : 1));
  /**
   * The editor and the full preview show the popup on a screen: a phone on Mobile, a browser window on Desktop.
   * Thumbnails show the popup alone.
   */
  protected readonly framed = computed(() => this.live() || this.page() === null);
  /** On Mobile the popup is shown on a phone's screen; a phone wider than the preview area is drawn smaller. */
  protected readonly phoneZoom = computed(() => (this.framed() && this.mobile() && this.room() ? Math.min(1, this.room() / PHONE_WIDTH) : null));
  protected readonly look = computed(() => {
    const shown = this.result();
    if (shown) return shown.look;
    const { style, thankYouBackground, losingBackground } = this.definition().design;
    const page = this.current();
    return page === 'thankYou' ? thankYouLook(style, thankYouBackground) : page === 'losing' ? thankYouLook(style, losingBackground) : style;
  });
  protected readonly blocks = computed(() => this.result()?.blocks ?? pageBlocks(this.definition().design, this.current()));

  /**
   * Where a tile dragged to this point would go: before or after the component under the pointer, or at the end of
   * the column of a Two columns component when it is over the column itself (an empty one, or below its components).
   */
  private dropPlace(event: DragEvent): DropAt {
    const blocks = this.blocks();
    const box = event.composedPath().find((n): n is HTMLElement => n instanceof HTMLElement && (!!n.dataset['id'] || !!n.dataset['col']));
    const col = box?.dataset['col'];
    if (col) {
      const [start, side] = col.split(':');
      // No block is marked before or after: the column itself is.
      return { id: '', after: false, col: { start, side: side === 'second' ? 'second' : 'first' } };
    }
    if (box) {
      const r = box.getBoundingClientRect();
      return { id: box.dataset['id']!, after: event.clientY > r.top + r.height / 2 };
    }
    const shown = stepsOf(blocks)[this.step()] ?? [];
    return shown.length ? { id: shown[shown.length - 1].id, after: true } : { id: null, after: true };
  }

  protected dragOver(event: DragEvent): void {
    if (!this.editable() || !event.dataTransfer?.types.includes(TILE_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const at = this.dropPlace(event);
    const now = this.dropAt();
    const sameCol = now?.col?.start === at.col?.start && now?.col?.side === at.col?.side;
    if (!now || now.id !== at.id || now.after !== at.after || !sameCol) this.dropAt.set(at);
  }

  protected dragLeave(event: DragEvent): void {
    const to = event.relatedTarget as Node | null;
    if (!to || !this.stage().nativeElement.contains(to)) this.dropAt.set(null);
  }

  protected drop(event: DragEvent): void {
    const raw = event.dataTransfer?.getData(TILE_DRAG_TYPE);
    const at = this.dropAt();
    this.dropAt.set(null);
    if (!this.editable() || !raw || !at) return;
    event.preventDefault();
    try {
      const tile = JSON.parse(raw) as NewComponent;
      const blocks = this.blocks();
      // -1: an empty step, so at the end of the step being shown. After a Two columns component: after its end.
      const pair = at.id ? pairOf(blocks, at.id) : null;
      const index = at.col
        ? columnEnd(blocks, at.col.start, at.col.side)
        : at.id === null
          ? -1
          : pair && at.after
            ? pair.end + 1
            : blocks.findIndex((b) => b.id === at.id) + (at.after ? 1 : 0);
      this.componentDrop.emit({ ...tile, index });
    } catch {
      // Not one of our tiles.
    }
  }

  protected pickStep(step: number): void {
    this.clear();
    this.picked.set('subscribe');
    this.pickedStep.set(step);
  }

  protected pickPage(page: FormPage): void {
    this.clear();
    this.picked.set(page);
  }

  protected pick(event: Event): void {
    this.blockSelect.emit((event as CustomEvent<string>).detail);
  }

  /**
   * A shopper sent the form (the popup has checked the fields). As on the store, the wheel picks a slice by its
   * chances and spins to it, then the page that follows is shown.
   */
  protected async submit(): Promise<void> {
    const d = this.definition();
    if (!this.interactive() || this.busy() || d.type !== 'newsletter') return;
    this.busy.set(true);
    try {
      const wheel = d.design.subscribe.find((b): b is WheelBlock => b.kind === 'wheel');
      let prize: Prize | null = null;
      if (wheel) {
        const slice = pickSlice(wheel.slices, Math.random() * 100);
        await this.view().nativeElement.spin(slice);
        prize = { slice, text: wheel.slices[slice].text, coupon: wheel.slices[slice].coupon };
      }
      if (this.definition() !== d) return;
      const { afterSubmit, redirectUrl } = d.settings;
      if (afterSubmit === 'redirect') return this.ended.set(`After sending the form, shoppers go to ${redirectUrl || 'the page you set'}.`);
      if (afterSubmit === 'hide') return this.ended.set('After sending the form, the popup closes.');
      if (afterSubmit === 'reload') return this.view().nativeElement.restart();
      const page = resultPage(d.design, prize);
      const losing = !!prize && !prize.coupon && !!d.design.losing?.length;
      this.result.set({ blocks: page.blocks, look: thankYouLook(d.design.style, page.background), confetti: !losing && d.design.confetti });
      this.picked.set(losing ? 'losing' : 'thankYou');
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * The close button, "No, thanks" or a close button on the popup. The last page (thank you, winning or losing)
   * does not close in the preview, so it stays in view.
   */
  protected close(): void {
    if (this.interactive() && this.current() === 'subscribe') this.ended.set('The shopper closed the popup.');
  }

  /** From the start: the first step, empty. */
  protected restart(): void {
    this.clear();
    this.picked.set('subscribe');
    this.pickedStep.set(0);
    this.view().nativeElement.restart();
  }

  private clear(): void {
    this.result.set(null);
    this.ended.set(null);
  }

  constructor() {
    defineFormView();
    // Another form, or a changed one: the preview starts over.
    effect(() => {
      this.definition();
      untracked(() => this.clear());
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observer = new ResizeObserver(([entry]) => this.room.set(entry.contentRect.width));
      observer.observe(this.stage().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}

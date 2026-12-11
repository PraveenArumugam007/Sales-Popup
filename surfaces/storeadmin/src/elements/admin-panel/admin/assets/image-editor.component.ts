import { Component, ElementRef, OnDestroy, afterRenderEffect, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { assetRef, imageSrc } from '@shared/forms/models/form.models';
import { FormsApiService } from '../forms-api.service';
import { IconComponent } from '../icon.component';
import { UiService } from '../ui.service';
import { AssetUploadService } from './asset-upload.service';
import {
  ASPECTS,
  HANDLES,
  currentEdit,
  cropOf,
  cropToRatio,
  cropToSize,
  dragCrop,
  drawEdited,
  flip,
  goTo,
  isOriginal,
  outputSize,
  pushEdit,
  rotateTo,
  rotatedSize,
  startHistory,
  type EditHistory,
  type Handle,
  type ImageEdit,
  type Rect,
  type Size,
} from './image-edit';

type Tool = 'crop' | 'rotate' | 'flip';
const ZOOM_MIN = 0.1;
const ZOOM_MAX = 8;
/** The canvas drawn is at most this many pixels on a side; zoomed in further, it is scaled up. */
const MAX_CANVAS = 4096;

/**
 * Edits an image on a canvas (crop, rotate, flip), then saves the result as a new image in "My images"; the
 * original stays as it was. Images from other sites can be edited only when they allow it (CORS).
 */
@Component({
  selector: 'sp-image-editor',
  imports: [IconComponent],
  host: { '(keydown)': 'onKey($event)' },
  template: `
    <dialog #dialog class="wide image-editor" aria-labelledby="image-editor-title" (close)="closed()">
      <div class="page-head">
        <h2 id="image-editor-title">Edit image</h2>
        <button type="button" (click)="dialog.close()">Close</button>
      </div>

      @if (failed()) {
        <p role="alert">{{ failed() }}</p>
      } @else if (!size()) {
        <p class="empty">Loading the image…</p>
      } @else {
        <div class="editor-tools" role="toolbar" aria-label="Edit">
          @for (t of tools; track t[0]) {
            <button type="button" [attr.aria-pressed]="tool() === t[0]" (click)="tool.set(t[0])">
              <sp-icon [name]="t[0]" [size]="16" /> {{ t[1] }}
            </button>
          }
        </div>

        <div class="tool-options">
          @switch (tool()) {
            @case ('crop') {
              <div class="chips" role="group" aria-label="Crop shape">
                @for (a of aspects; track a[0]) {
                  <button type="button" [attr.aria-pressed]="aspectLabel() === a[0]" (click)="setAspect(a[0], a[1])">{{ a[0] }}</button>
                }
              </div>
              <label class="inline">
                Width
                <input type="number" min="8" [max]="box().w" [value]="round(crop().w)" (change)="setSize($event, 'w')" />
              </label>
              <label class="inline">
                Height
                <input type="number" min="8" [max]="box().h" [value]="round(crop().h)" (change)="setSize($event, 'h')" />
              </label>
              <span class="muted small">px</span>
              <button type="button" class="link" [disabled]="!edit().crop" (click)="clearCrop()">Clear crop</button>
            }
            @case ('rotate') {
              <button type="button" (click)="rotateBy(-30)" aria-label="Rotate 30 degrees left">-30°</button>
              <input
                type="range"
                min="-180"
                max="180"
                step="1"
                aria-label="Angle"
                [value]="preview()?.rotate ?? edit().rotate"
                (input)="previewAngle($event)"
                (change)="commitAngle($event)"
              />
              <label class="inline">
                <span class="visually-hidden">Angle in degrees</span>
                <input type="number" min="-180" max="180" [value]="preview()?.rotate ?? edit().rotate" (change)="commitAngle($event)" />
                °
              </label>
              <button type="button" (click)="rotateBy(30)" aria-label="Rotate 30 degrees right">+30°</button>
            }
            @case ('flip') {
              <button type="button" (click)="apply('Flip horizontal', flipped('x'))">Flip horizontal</button>
              <button type="button" (click)="apply('Flip vertical', flipped('y'))">Flip vertical</button>
            }
          }
        </div>

        <div class="editor-tools minor" role="toolbar" aria-label="View and history">
          <button type="button" class="icon" aria-label="Zoom out" title="Zoom out" [disabled]="zoom() <= zoomMin" (click)="zoomBy(1 / 1.25)">
            <sp-icon name="zoomOut" [size]="16" />
          </button>
          <button type="button" class="zoom" title="Fit in view" (click)="zoom.set(fit())">{{ percent() }}%</button>
          <button type="button" class="icon" aria-label="Zoom in" title="Zoom in" [disabled]="zoom() >= zoomMax" (click)="zoomBy(1.25)">
            <sp-icon name="zoomIn" [size]="16" />
          </button>
          <button type="button" class="icon" aria-label="Hand: drag to move around" title="Hand: drag to move around" [attr.aria-pressed]="hand()" (click)="hand.set(!hand())">
            <sp-icon name="hand" [size]="16" />
          </button>
          <span class="sep" aria-hidden="true"></span>
          <button type="button" class="icon" aria-label="History" title="History" [attr.aria-pressed]="showHistory()" (click)="showHistory.set(!showHistory())">
            <sp-icon name="history" [size]="16" />
          </button>
          <button type="button" class="icon" aria-label="Undo" title="Undo (Ctrl+Z)" [disabled]="history().at === 0" (click)="undo()">
            <sp-icon name="undo" [size]="16" />
          </button>
          <button type="button" class="icon" aria-label="Redo" title="Redo (Ctrl+Y)" [disabled]="history().at >= history().steps.length - 1" (click)="redo()">
            <sp-icon name="redo" [size]="16" />
          </button>
          <button type="button" class="icon" aria-label="Reset" title="Reset to the original" [disabled]="isOriginal(edit())" (click)="reset()">
            <sp-icon name="reset" [size]="16" />
          </button>
          <button type="button" class="icon danger-text" aria-label="Delete image" title="Delete image" (click)="remove()">
            <sp-icon name="delete" [size]="16" />
          </button>
        </div>

        <div class="editor-body">
          <div
            #stage
            class="stage"
            [class.hand]="hand()"
            [class.panning]="panning()"
            (pointerdown)="panStart($event)"
            (pointermove)="panMove($event)"
            (pointerup)="panning.set(null)"
            (pointercancel)="panning.set(null)"
            (wheel)="onWheel($event)"
          >
            <div class="paper" [style.width.px]="shown().w * zoom()" [style.height.px]="shown().h * zoom()">
              <canvas #canvas aria-hidden="true"></canvas>
              @if (tool() === 'crop') {
                @let c = crop();
                <div
                  class="crop"
                  tabindex="0"
                  role="group"
                  [attr.aria-label]="'Crop ' + round(c.w) + ' by ' + round(c.h) + ' pixels. Arrow keys move it.'"
                  [style.left.px]="c.x * zoom()"
                  [style.top.px]="c.y * zoom()"
                  [style.width.px]="c.w * zoom()"
                  [style.height.px]="c.h * zoom()"
                  (pointerdown)="cropStart($event, 'move')"
                  (keydown)="cropKey($event)"
                >
                  @for (h of handles; track h) {
                    <span class="handle" [class]="'handle ' + h" (pointerdown)="cropStart($event, h)"></span>
                  }
                </div>
              }
            </div>
          </div>
          @if (showHistory()) {
            <ol class="history" aria-label="History">
              @for (step of history().steps; track $index) {
                <li>
                  <button type="button" [attr.aria-current]="$index === history().at ? 'step' : null" [class.undone]="$index > history().at" (click)="history.set(goTo(history(), $index))">
                    {{ step.label }}
                  </button>
                </li>
              }
            </ol>
          }
        </div>

        <div class="dialog-foot">
          @if (saveError()) {
            <span class="error-text small" role="alert">{{ saveError() }}</span>
          } @else {
            <span class="muted small">{{ out().w }} × {{ out().h }} px. Saved as a new image; the original stays in My images.</span>
          }
          <button type="button" (click)="dialog.close()">Cancel</button>
          <button type="button" class="primary" [disabled]="progress() !== null || isOriginal(edit())" (click)="save()">
            {{ progress() === null ? 'Save image' : 'Saving… ' + progress() + '%' }}
          </button>
        </div>
      }
    </dialog>
  `,
})
export class ImageEditorComponent implements OnDestroy {
  /** The image: an uploaded one (asset:…) or an https address. */
  readonly value = input.required<string>();
  /** The new image (asset:…), or '' when it was deleted. */
  readonly picked = output<string>();

  private readonly api = inject(FormsApiService);
  private readonly uploads = inject(AssetUploadService);
  private readonly ui = inject(UiService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  protected readonly tools: readonly (readonly [Tool, string])[] = [
    ['crop', 'Crop'],
    ['rotate', 'Rotate'],
    ['flip', 'Flip'],
  ];
  protected readonly aspects = ASPECTS;
  protected readonly handles = HANDLES;
  protected readonly zoomMin = ZOOM_MIN;
  protected readonly zoomMax = ZOOM_MAX;
  protected readonly goTo = goTo;
  protected readonly isOriginal = isOriginal;
  protected readonly round = Math.round;

  protected readonly tool = signal<Tool>('crop');
  protected readonly hand = signal(false);
  protected readonly showHistory = signal(false);
  protected readonly zoom = signal(1);
  protected readonly failed = signal('');
  protected readonly progress = signal<number | null>(null);
  /** Shown in the editor: a message line would be behind it. */
  protected readonly saveError = signal('');
  protected readonly history = signal<EditHistory>(startHistory());
  /** While the angle slider is dragged: shown, not yet a step. */
  protected readonly preview = signal<ImageEdit | null>(null);
  protected readonly aspectLabel = signal('Free');
  private readonly aspect = signal<number | null>(null);
  protected readonly panning = signal<{ x: number; y: number; left: number; top: number } | null>(null);

  private readonly image = signal<{ bitmap: ImageBitmap; type: string } | null>(null);
  protected readonly size = computed<Size | null>(() => {
    const image = this.image();
    return image && { w: image.bitmap.width, h: image.bitmap.height };
  });
  protected readonly edit = computed(() => currentEdit(this.history()));
  /** What is drawn: the slider's angle while it is moved. */
  private readonly drawn = computed(() => this.preview() ?? this.edit());
  protected readonly box = computed(() => rotatedSize(this.size() ?? { w: 1, h: 1 }, this.drawn().rotate));
  protected readonly crop = computed(() => cropOf(this.drawn(), this.size() ?? { w: 1, h: 1 }));
  /** Cropping shows the whole image, with the crop on it; otherwise only what is kept. */
  protected readonly shown = computed<Size>(() => (this.tool() === 'crop' ? this.box() : this.crop()));
  protected readonly out = computed(() => outputSize(this.edit(), this.size() ?? { w: 1, h: 1 }));
  protected readonly fit = signal(1);
  protected readonly percent = computed(() => Math.round(this.zoom() * 100));
  private running: AbortController | null = null;
  private dragging: { handle: Handle; x: number; y: number; start: Rect } | null = null;

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      const image = this.image();
      if (!canvas || !image) return;
      const size = this.size()!;
      const shown = this.shown();
      const css = this.zoom();
      // Sharp on a high density screen, but never a giant canvas.
      const scale = Math.min(css * devicePixelRatio, MAX_CANVAS / Math.max(shown.w, shown.h));
      canvas.width = Math.max(1, Math.round(shown.w * scale));
      canvas.height = Math.max(1, Math.round(shown.h * scale));
      const ctx = canvas.getContext('2d');
      if (ctx) drawEdited(ctx, image.bitmap, size, this.drawn(), scale, this.tool() !== 'crop');
    });
  }

  ngOnDestroy(): void {
    this.running?.abort();
    this.image()?.bitmap.close();
  }

  /** Opens the editor on the current image, from its original. */
  async open(): Promise<void> {
    this.history.set(startHistory());
    this.preview.set(null);
    this.failed.set('');
    this.saveError.set('');
    this.tool.set('crop');
    this.hand.set(false);
    this.setAspect('Free', null);
    this.image()?.bitmap.close();
    this.image.set(null);
    this.dialog().nativeElement.showModal();
    try {
      const response = await fetch(imageSrc(this.value(), this.api.baseUrl()), { mode: 'cors', credentials: 'omit' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const type = this.uploads.limits().imageTypes.includes(blob.type) ? blob.type : 'image/png';
      const bitmap = await createImageBitmap(blob);
      this.image.set({ bitmap, type });
      this.zoomToFit();
    } catch {
      this.failed.set(
        this.value().startsWith('asset:')
          ? 'The image could not be loaded. Please try again.'
          : "The site this image is on doesn't allow it to be edited here. Upload a copy of it to edit it.",
      );
    }
  }

  protected closed(): void {
    this.running?.abort();
    this.running = null;
    this.progress.set(null);
  }

  private zoomToFit(): void {
    // Once the dialog is laid out: the stage's own size.
    requestAnimationFrame(() => {
      const stage = this.stage()?.nativeElement;
      const shown = this.shown();
      const fit = stage ? Math.min(1, (stage.clientWidth - 32) / shown.w, (stage.clientHeight - 32) / shown.h) : 1;
      this.fit.set(Math.max(ZOOM_MIN, fit));
      this.zoom.set(this.fit());
    });
  }

  protected zoomBy(factor: number): void {
    this.zoom.set(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom() * factor)));
  }

  protected onWheel(event: WheelEvent): void {
    if (!event.ctrlKey) return; // A plain wheel scrolls; Ctrl and the wheel (or a pinch) zooms.
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
  }

  /** A new step in the history. */
  protected apply(label: string, edit: ImageEdit): void {
    this.preview.set(null);
    this.history.set(pushEdit(this.history(), label, edit));
  }

  protected flipped(axis: 'x' | 'y'): ImageEdit {
    return flip(this.edit(), this.size()!, axis);
  }

  protected rotateBy(deg: number): void {
    this.apply('Rotate', rotateTo(this.edit(), this.size()!, this.edit().rotate + deg));
  }

  protected previewAngle(event: Event): void {
    this.preview.set(rotateTo(this.edit(), this.size()!, Number((event.target as HTMLInputElement).value)));
  }

  protected commitAngle(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value)) return;
    const next = rotateTo(this.edit(), this.size()!, value);
    if (next.rotate === this.edit().rotate) this.preview.set(null);
    else this.apply('Rotate', next);
  }

  protected setAspect(label: string, ratio: number | null): void {
    this.aspectLabel.set(label);
    const size = this.size();
    const value = ratio === 0 && size ? size.w / size.h : ratio;
    this.aspect.set(value);
    if (value && size) this.apply(`Crop ${label}`, { ...this.edit(), crop: cropToRatio(this.crop(), this.box(), value) });
  }

  protected setSize(event: Event, side: 'w' | 'h'): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (!(value > 0)) return;
    const c = this.crop();
    const ratio = this.aspect();
    const w = side === 'w' ? value : ratio ? value * ratio : c.w;
    const h = side === 'h' ? value : ratio ? value / ratio : c.h;
    this.apply('Crop', { ...this.edit(), crop: cropToSize(c, this.box(), w, h) });
  }

  protected clearCrop(): void {
    this.aspectLabel.set('Free');
    this.aspect.set(null);
    this.apply('Clear crop', { ...this.edit(), crop: null });
  }

  protected cropStart(event: PointerEvent, handle: Handle): void {
    if (this.hand() || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.dragging = { handle, x: event.clientX, y: event.clientY, start: this.crop() };
    const move = (e: PointerEvent) => {
      const d = this.dragging;
      if (!d) return;
      const z = this.zoom();
      this.preview.set({ ...this.edit(), crop: dragCrop(d.start, d.handle, (e.clientX - d.x) / z, (e.clientY - d.y) / z, this.box(), this.aspect()) });
    };
    const end = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      const preview = this.preview();
      this.dragging = null;
      if (preview) this.apply('Crop', preview);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  /** Arrow keys move the crop by a pixel (ten with Shift); with Alt, they resize it. */
  protected cropKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 10 : 1;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (!by) return;
    event.preventDefault();
    const crop = dragCrop(this.crop(), event.altKey ? 'se' : 'move', by[0], by[1], this.box(), this.aspect());
    this.apply('Crop', { ...this.edit(), crop });
  }

  protected panStart(event: PointerEvent): void {
    const stage = this.stage()?.nativeElement;
    if (!stage || !this.hand() || event.button !== 0) return;
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    this.panning.set({ x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop });
  }

  protected panMove(event: PointerEvent): void {
    const pan = this.panning();
    const stage = this.stage()?.nativeElement;
    if (!pan || !stage) return;
    stage.scrollLeft = pan.left - (event.clientX - pan.x);
    stage.scrollTop = pan.top - (event.clientY - pan.y);
  }

  protected undo(): void {
    this.preview.set(null);
    this.history.set(goTo(this.history(), this.history().at - 1));
  }

  protected redo(): void {
    this.preview.set(null);
    this.history.set(goTo(this.history(), this.history().at + 1));
  }

  /** Back to the original. A step of its own, so it can be undone. */
  protected reset(): void {
    this.aspectLabel.set('Free');
    this.aspect.set(null);
    this.apply('Reset', { rotate: 0, flipX: false, flipY: false, crop: null });
  }

  protected onKey(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return;
    // The editor's own undo, never the form's around it.
    event.stopPropagation();
    if ((event.target as HTMLElement).matches('input')) return; // A box's own undo.
    event.preventDefault();
    if (key === 'z' && !event.shiftKey) this.undo();
    else this.redo();
  }

  /** Takes the image out of the component (it stays in My images). */
  protected async remove(): Promise<void> {
    if (!(await this.ui.confirm('Remove this image from the component? It stays in My images.'))) return;
    this.dialog().nativeElement.close();
    this.picked.emit('');
  }

  protected async save(): Promise<void> {
    const image = this.image();
    const size = this.size();
    if (!image || !size) return;
    const out = this.out();
    const canvas = document.createElement('canvas');
    canvas.width = out.w;
    canvas.height = out.h;
    const ctx = canvas.getContext('2d');
    this.saveError.set('');
    if (!ctx) return this.saveError.set('This browser cannot edit images.');
    drawEdited(ctx, image.bitmap, size, this.edit(), 1, true);

    const run = new AbortController();
    this.running = run;
    this.progress.set(0);
    try {
      let blob = await toBlob(canvas, image.type);
      // A big PNG photo can be over the limit; as WebP it is far smaller.
      await this.uploads.loadLimits();
      const { maxUploadBytes } = this.uploads.limits();
      if (blob.size > maxUploadBytes && image.type !== 'image/jpeg') blob = await toBlob(canvas, 'image/webp');
      if (blob.size > maxUploadBytes) blob = await toBlob(canvas, 'image/jpeg');
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type] ?? 'png';
      const file = new File([blob], `edited-image.${ext}`, { type: blob.type });
      const asset = await this.uploads.upload(file, (p) => run === this.running && this.progress.set(p), run.signal);
      if (run !== this.running) return;
      this.picked.emit(assetRef(asset.id));
      this.ui.success('Image saved successfully.');
      this.dialog().nativeElement.close();
    } catch (error) {
      if (run === this.running) this.saveError.set(error instanceof Error ? error.message : 'The image could not be saved. Please try again.');
    } finally {
      if (run === this.running) {
        this.running = null;
        this.progress.set(null);
      }
    }
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be saved.'))), type, 0.92),
  );
}

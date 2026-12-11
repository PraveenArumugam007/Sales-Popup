import { Component, ElementRef, OnDestroy, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import {
  SYSTEM_FONTS,
  SYSTEM_FONT_IDS,
  assetRef,
  fontLabel,
  fontStack,
  isFontSpec,
  type AssetRecord,
  type FontChoice,
  type SystemFont,
} from '@shared/forms/models/form.models';
import { loadFont } from '@common/storefront-view/fonts';
import { FormsApiService } from '../forms-api.service';
import { UiService } from '../ui.service';
import { FontLibraryService } from './font-library.service';
import { missingGlyphs } from './font-probe';
import { AssetUploadService } from './asset-upload.service';
import { FONT_EXTENSIONS, fontHint } from './image-limits';

const SHOWN_MISSING = 5;

/**
 * Picks a font: none (the popup's or the store's), a system font, or one of the store's uploaded fonts; uploads and
 * deletes fonts. Warns when the chosen uploaded font can't draw some characters of `text` (the shopper's browser then
 * draws them in another font): it never blocks saving.
 */
@Component({
  selector: 'sp-font-field',
  template: `
    <div class="font-field">
      <label [for]="id">{{ label() }}</label>
      <select [id]="id" [attr.aria-describedby]="notice() ? id + '-notice' : null" [disabled]="busy()" (change)="choose($event)">
        <option value="" [selected]="!value()">{{ noneLabel() }}</option>
        <optgroup label="System fonts">
          @for (f of system; track f.id) {
            <option [value]="'sys:' + f.id" [selected]="value() === f.id" [style.font-family]="f.stack">{{ f.label }}</option>
          }
        </optgroup>
        <optgroup label="Your fonts">
          @for (f of fonts(); track f.id) {
            <option [value]="f.ref" [selected]="selectedSrc() === f.ref">{{ f.label }}</option>
          } @empty {
            <option disabled>{{ library.loading() ? 'Loading…' : 'No fonts uploaded yet' }}</option>
          }
        </optgroup>
      </select>
      @if (sample()) {
        <p class="font-sample" [style.font-family]="sample()" aria-hidden="true">Aa Bb Cc 123</p>
      }
      @if (notice()) {
        <p class="muted warn-text" [id]="id + '-notice'" role="status">{{ notice() }}</p>
      }
      @if (progress() !== null) {
        <div class="row">
          <progress max="100" [value]="progress()" aria-label="Uploading font"></progress>
          <button type="button" (click)="cancel()">Cancel</button>
        </div>
      } @else {
        <div class="image-actions">
          <button type="button" (click)="file.click()">Upload font</button>
          <button type="button" (click)="openManager()">My fonts</button>
        </div>
        <p class="muted">{{ hint() }}</p>
      }
      <input #file type="file" hidden [accept]="accept" (change)="onFile($event)" />
    </div>

    <dialog #manager aria-label="My fonts">
      <div class="page-head">
        <h2>My fonts</h2>
        <button type="button" (click)="manager.close()">Close</button>
      </div>
      @if (library.failed()) {
        <p>{{ library.failed() }}</p>
      } @else if (!fonts().length) {
        <p class="empty">{{ library.loading() ? 'Loading…' : 'No fonts have been uploaded yet.' }}</p>
      } @else {
        <ul class="font-list">
          @for (f of fonts(); track f.id) {
            <li>
              <span [style.font-family]="f.stack" [title]="f.asset.filename">{{ f.label }}</span>
              <button type="button" class="link danger-text" [attr.aria-label]="'Delete ' + f.label" (click)="remove(f.asset)">Delete</button>
            </li>
          }
        </ul>
      }
    </dialog>
  `,
})
export class FontFieldComponent implements OnDestroy {
  readonly label = input.required<string>();
  readonly value = input<FontChoice | undefined>();
  /** What "no font of its own" means here: "Store font" for the popup, "Popup font" for a component. */
  readonly noneLabel = input('Popup font');
  /** The words drawn in this font, checked for characters it lacks. */
  readonly text = input('');
  readonly picked = output<FontChoice | undefined>();

  protected readonly library = inject(FontLibraryService);
  private readonly uploads = inject(AssetUploadService);
  private readonly api = inject(FormsApiService);
  private readonly ui = inject(UiService);
  private readonly manager = viewChild.required<ElementRef<HTMLDialogElement>>('manager');

  private static next = 0;
  protected readonly id = `font${FontFieldComponent.next++}`;
  protected readonly accept = FONT_EXTENSIONS;
  protected readonly system = SYSTEM_FONT_IDS.map((id) => ({ id, ...SYSTEM_FONTS[id] }));
  protected readonly hint = computed(() => fontHint(this.uploads.limits()));
  protected readonly progress = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly missing = signal<string[]>([]);
  protected readonly loadError = signal('');
  private running: AbortController | null = null;

  protected readonly selectedSrc = computed(() => {
    const v = this.value();
    return isFontSpec(v) ? v.src : '';
  });
  /** The library, each font drawn in itself once it is loaded (the preview loads the chosen one). */
  protected readonly fonts = computed(() => {
    const own = this.value();
    const list = this.library.fonts().map((asset) => ({ id: asset.id, asset, ref: assetRef(asset.id), label: fontLabel(asset.filename), stack: '' }));
    // A font this form uses but the library no longer lists (deleted elsewhere, or not loaded yet): still shown.
    if (isFontSpec(own) && !list.some((f) => f.ref === own.src)) {
      list.unshift({ id: own.src, asset: { id: own.src.slice(6), filename: own.label ?? own.family } as AssetRecord, ref: own.src, label: own.label ?? own.family, stack: '' });
    }
    return list.map((f) => ({ ...f, stack: this.stacks()[f.ref] ?? '' }));
  });
  /** Family stacks of the library fonts loaded so far, for the font list. */
  private readonly stacks = signal<Record<string, string>>({});
  protected readonly sample = computed(() => {
    const v = this.value();
    return v ? (fontStack(v) ?? '') : '';
  });
  protected readonly notice = computed(() => {
    if (this.loadError()) return `${this.loadError()} The popup uses another font for its text.`;
    const chars = this.missing();
    if (!chars.length) return '';
    const shown = chars.slice(0, SHOWN_MISSING).join(' ');
    return `This font can't draw: ${shown}${chars.length > SHOWN_MISSING ? ' …' : ''}. Shoppers see those characters in another font.`;
  });

  constructor() {
    void this.library.load();
    void this.uploads.loadLimits();
    // The chosen font: loaded (for the preview), and checked against the words drawn in it.
    effect((onCleanup) => {
      const v = this.value();
      const text = this.text();
      let live = true;
      onCleanup(() => (live = false));
      this.missing.set([]);
      this.loadError.set('');
      if (!isFontSpec(v)) return;
      missingGlyphs(v, text, this.api.baseUrl()).then(
        (chars) => live && this.missing.set(chars),
        (error: unknown) => live && this.loadError.set((error as Error).message),
      );
    });
  }

  ngOnDestroy(): void {
    this.cancel();
  }

  protected async choose(event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement;
    const value = select.value;
    if (!value) return this.picked.emit(undefined);
    if (value.startsWith('sys:')) return this.picked.emit(value.slice(4) as SystemFont);
    const current = this.value();
    if (isFontSpec(current) && current.src === value) return;
    const asset = this.library.fonts().find((f) => assetRef(f.id) === value);
    if (!asset) return;
    this.busy.set(true);
    try {
      this.picked.emit(await this.library.specOf(asset));
    } finally {
      this.busy.set(false);
    }
  }

  protected onFile(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = ''; // The same file can be chosen again after a failure.
    if (file) void this.start(file);
  }

  protected cancel(): void {
    this.running?.abort();
    this.running = null;
    this.progress.set(null);
  }

  private async start(file: File): Promise<void> {
    const run = new AbortController();
    this.running = run;
    this.progress.set(0);
    try {
      const asset = await this.library.upload(file, (percent) => run === this.running && this.progress.set(percent), run.signal);
      if (run === this.running) this.picked.emit(await this.library.specOf(asset));
    } catch (error) {
      if (run === this.running) this.ui.error(error);
    } finally {
      if (run === this.running) this.cancel();
    }
  }

  protected async openManager(): Promise<void> {
    this.manager().nativeElement.showModal();
    await this.library.reload();
    // Each name in its own font.
    const base = this.api.baseUrl();
    for (const asset of this.library.fonts()) {
      const ref = assetRef(asset.id);
      if (this.stacks()[ref]) continue;
      const spec = { src: ref, family: 'Preview' };
      loadFont(spec, base).then(
        () => this.stacks.update((s) => ({ ...s, [ref]: fontStack(spec) ?? '' })),
        () => undefined,
      );
    }
  }

  protected async remove(asset: AssetRecord): Promise<void> {
    if (!(await this.ui.confirm(`Delete the font "${fontLabel(asset.filename)}"? This action cannot be undone.`))) return;
    try {
      await this.library.remove(asset);
      this.ui.success('Font deleted successfully.');
    } catch (error) {
      this.ui.error(error);
    }
  }
}

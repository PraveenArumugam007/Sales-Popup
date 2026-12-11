import { Component, ElementRef, OnDestroy, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { assetRef, imageSrc, type AssetRecord } from '@shared/forms/models/form.models';
import { FormsApiService } from '../forms-api.service';
import { UiService } from '../ui.service';
import { AssetUploadService } from './asset-upload.service';
import { uploadHint } from './image-limits';
import { ImageEditorComponent } from './image-editor.component';

/** Picks an image: upload it (button or drop), choose one uploaded before, or give an https address; and edits it. */
@Component({
  selector: 'sp-image-field',
  imports: [ImageEditorComponent],
  template: `
    <div
      class="image-field"
      [class.over]="over()"
      (dragover)="onDragOver($event)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <span class="field-label">{{ label() }}</span>
      @if (value()) {
        <img [src]="src()" alt="" />
      }
      @if (progress() !== null) {
        <div class="row">
          <progress max="100" [value]="progress()" aria-label="Uploading"></progress>
          <button type="button" (click)="cancel()">Cancel</button>
        </div>
      } @else {
        <div class="image-actions">
          <button type="button" (click)="file.click()">{{ value() ? 'Replace' : 'Upload image' }}</button>
          <button type="button" (click)="openLibrary()">My images</button>
          @if (value()) {
            <button type="button" (click)="editor.open()">Edit</button>
            <button type="button" class="danger-text" (click)="picked.emit('')">Remove</button>
          }
        </div>
        <p class="muted">{{ hint() }} You can also drop a file here.</p>
      }
      <sp-image-editor #editor [value]="value()" (picked)="picked.emit($event)" />
      <input #file type="file" hidden [accept]="accept()" (change)="onFile($event)" />
      <label>
        Or an image address (https)
        <input type="url" [value]="address()" (change)="onAddress($event)" />
      </label>
    </div>

    <dialog #library class="wide" aria-label="My images">
      <div class="page-head">
        <h2>My images</h2>
        <button type="button" (click)="library.close()">Close</button>
      </div>
      @if (failed()) {
        <p>{{ failed() }}</p>
      } @else if (!assets().length) {
        <p class="empty">{{ loading() ? 'Loading…' : 'No images have been uploaded yet.' }}</p>
      } @else {
        <div class="library">
          @for (asset of assets(); track asset.id) {
            <figure>
              <button type="button" [attr.aria-label]="'Use ' + asset.filename" (click)="choose(asset)">
                <img [src]="srcOf(asset)" alt="" loading="lazy" />
              </button>
              <figcaption>
                <span [title]="asset.filename">{{ asset.filename }}</span>
                <button type="button" class="link danger-text" [attr.aria-label]="'Delete ' + asset.filename" (click)="remove(asset)">Delete</button>
              </figcaption>
            </figure>
          }
        </div>
      }
    </dialog>
  `,
})
export class ImageFieldComponent implements OnDestroy {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly picked = output<string>();

  private readonly api = inject(FormsApiService);
  private readonly uploads = inject(AssetUploadService);
  private readonly ui = inject(UiService);
  private readonly library = viewChild.required<ElementRef<HTMLDialogElement>>('library');

  protected readonly accept = computed(() => this.uploads.limits().imageTypes.join(','));
  protected readonly hint = computed(() => uploadHint(this.uploads.limits()));

  constructor() {
    void this.uploads.loadLimits();
  }
  protected readonly over = signal(false);
  /** null: nothing is being uploaded. */
  protected readonly progress = signal<number | null>(null);
  protected readonly assets = signal<AssetRecord[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal('');
  protected readonly src = computed(() => imageSrc(this.value(), this.api.baseUrl()));
  protected readonly address = computed(() => (this.value().startsWith('asset:') ? '' : this.value()));
  private running: AbortController | null = null;

  ngOnDestroy(): void {
    this.cancel();
  }

  protected srcOf(asset: AssetRecord): string {
    return imageSrc(assetRef(asset.id), this.api.baseUrl());
  }

  protected onFile(event: Event): void {
    const el = event.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = ''; // The same file can be chosen again after a failure.
    if (file) void this.start(file);
  }

  protected onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.over.set(true);
  }

  protected onDrop(event: DragEvent): void {
    this.over.set(false);
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    if (this.progress() === null) void this.start(file);
  }

  protected onAddress(event: Event): void {
    const value = (event.target as HTMLInputElement).value.trim();
    if (!value && this.value().startsWith('asset:')) return; // An empty address is not "remove the upload".
    this.picked.emit(value);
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
      const asset = await this.uploads.upload(file, (percent) => run === this.running && this.progress.set(percent), run.signal);
      if (run === this.running) this.picked.emit(assetRef(asset.id));
    } catch (error) {
      if (run === this.running) this.ui.error(error);
    } finally {
      if (run === this.running) this.cancel();
    }
  }

  protected async openLibrary(): Promise<void> {
    this.library().nativeElement.showModal();
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set('');
    try {
      this.assets.set(await this.api.assets());
    } catch (error) {
      this.failed.set((error as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected choose(asset: AssetRecord): void {
    this.library().nativeElement.close();
    this.picked.emit(assetRef(asset.id));
  }

  protected async remove(asset: AssetRecord): Promise<void> {
    if (!(await this.ui.confirm(`Delete "${asset.filename}"? This action cannot be undone.`))) return;
    try {
      await this.api.removeAsset(asset.id);
      if (this.value() === assetRef(asset.id)) this.picked.emit('');
      this.ui.success('Image deleted successfully.');
    } catch (error) {
      this.ui.error(error);
    }
    await this.load();
  }
}

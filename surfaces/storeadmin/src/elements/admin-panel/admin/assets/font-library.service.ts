import { Injectable, inject, signal } from '@angular/core';
import { assetRef, fontLabel, safeFamily, type AssetRecord, type FontSpec } from '@shared/forms/models/form.models';
import { FormsApiService } from '../forms-api.service';
import { AssetUploadService } from './asset-upload.service';
import { detectWeights } from './font-probe';

/** The store's uploaded fonts, shared by every font setting of the editor. */
@Injectable({ providedIn: 'root' })
export class FontLibraryService {
  private readonly api = inject(FormsApiService);
  private readonly uploads = inject(AssetUploadService);
  readonly fonts = signal<AssetRecord[]>([]);
  readonly loading = signal(false);
  readonly failed = signal('');
  private loaded: Promise<void> | null = null;

  /** Asks the Worker once; `reload` asks again. */
  load(): Promise<void> {
    this.loaded ??= this.fetch();
    return this.loaded;
  }

  reload(): Promise<void> {
    this.loaded = this.fetch();
    return this.loaded;
  }

  private async fetch(): Promise<void> {
    this.loading.set(true);
    this.failed.set('');
    try {
      this.fonts.set(await this.api.assets('font'));
    } catch (error) {
      this.failed.set((error as Error).message);
      this.loaded = null;
    } finally {
      this.loading.set(false);
    }
  }

  async upload(file: File, onProgress: (percent: number) => void, signal: AbortSignal): Promise<AssetRecord> {
    const asset = await this.uploads.upload(file, onProgress, signal, 'font');
    await this.reload();
    return asset;
  }

  async remove(asset: AssetRecord): Promise<void> {
    await this.api.removeAsset(asset.id);
    await this.reload();
  }

  /**
   * What a form stores for a library font: a safe family name from the file's name (the full name is the label),
   * and the weight range when it is a variable font.
   */
  async specOf(asset: AssetRecord): Promise<FontSpec> {
    const spec: FontSpec = { src: assetRef(asset.id), family: safeFamily(asset.filename), label: fontLabel(asset.filename) };
    const weights = await detectWeights(spec, this.api.baseUrl());
    return weights ? { ...spec, weights } : spec;
  }
}

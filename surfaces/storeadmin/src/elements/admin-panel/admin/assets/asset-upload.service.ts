import { Injectable, inject, signal } from '@angular/core';
import { DEFAULT_ASSET_LIMITS, type AssetLimits, type AssetRecord } from '@shared/forms/models/form.models';
import { ApiError, FormsApiService } from '../forms-api.service';
import { DirectUploadError, uploadDirect } from './direct-upload';
import { fileProblem, fontProblem, fontType, rejectionText } from './image-limits';

/** Uploads an image or a font straight to storage; through the API only where that is not configured (local development). */
@Injectable({ providedIn: 'root' })
export class AssetUploadService {
  private readonly api = inject(FormsApiService);
  /** What the Worker accepts; its defaults until `loadLimits()` has the Worker's own values. */
  readonly limits = signal<AssetLimits>(DEFAULT_ASSET_LIMITS);
  private loading: Promise<void> | null = null;

  /** Asks the Worker once. A failure keeps the defaults (the Worker still checks every file) and asks again next time. */
  loadLimits(): Promise<void> {
    this.loading ??= this.api.assetLimits().then(
      (limits) => this.limits.set(limits),
      () => {
        this.loading = null;
      },
    );
    return this.loading;
  }

  async upload(file: File, onProgress: (percent: number) => void, signal: AbortSignal, kind: 'image' | 'font' = 'image'): Promise<AssetRecord> {
    await this.loadLimits();
    const problem = kind === 'font' ? fontProblem(file, this.limits()) : fileProblem(file, this.limits());
    if (problem) throw new Error(problem);
    // A font's type comes from its name (browsers give most fonts none); the Worker checks the bytes either way.
    const contentType = kind === 'font' ? fontType(file.name) : file.type;
    const info = { filename: file.name.slice(-200), contentType, size: file.size };
    try {
      return await uploadDirect<AssetRecord>(
        file,
        {
          initiate: async (uploadId) => {
            const start = await this.api.startUpload(info, uploadId).catch((error: unknown) => {
              // "The library is full" is for the merchant to read, not a generic failure.
              if (error instanceof ApiError && error.code === 'too_many_assets') {
                throw new DirectUploadError('rejected', error.message, false, error.status);
              }
              throw error;
            });
            return start.status === 'stored' ? { kind: 'stored', result: start.asset } : { kind: 'pending', put: start };
          },
          complete: (uploadId) => this.api.completeUpload(uploadId),
        },
        { signal, onProgress: ({ loaded, total }) => onProgress(Math.round((loaded / total) * 100)) },
      );
    } catch (error) {
      if (!(error instanceof DirectUploadError)) throw error;
      if (error.code === 'not-configured') {
        const asset = await this.api.uploadThroughApi(kind === 'font' ? new File([file], file.name, { type: contentType }) : file);
        signal.throwIfAborted();
        return asset;
      }
      throw new Error(rejectionText(error.reason ?? '', this.limits()) ?? error.message);
    }
  }
}

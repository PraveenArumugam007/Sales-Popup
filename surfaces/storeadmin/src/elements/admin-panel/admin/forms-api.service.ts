import { Injectable, inject, signal } from '@angular/core';
import type { Analytics, AssetLimits, AssetRecord, FormDefinition, FormListCounts, FormListItem, FormListPage, FormRecord, SubmissionRow, TemplateRecord } from '@shared/forms/models/form.models';
import type { PresignedPut } from './assets/direct-upload';
import { ZenBasketBridge } from '../zenbasket/zenbasket-bridge';
import { ADMIN_API } from '@shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

interface Envelope<T> {
  data?: T;
  meta?: { pagination?: { page?: number; pageSize?: number; total: number; totalPages: number }; counts?: FormListCounts };
  error?: { code?: string; message?: string; details?: { issues?: { path: string; message: string }[]; reason?: string } };
}

export type UploadStart = { uploadId: string; status: 'stored'; asset: AssetRecord } | (PresignedPut & { status: 'pending' });

type Query = Record<string, string | number | undefined>;

@Injectable({ providedIn: 'root' })
export class FormsApiService {
  private readonly bridge = inject(ZenBasketBridge);
  readonly baseUrl = signal('');

  /** One page of the forms list; the Worker filters, sorts and pages. */
  async list(query: Query): Promise<FormListPage> {
    const res = await this.send('GET', `/forms${search(query)}`);
    const json = (await res.json()) as Envelope<FormListItem[]>;
    const pagination = json.meta?.pagination;
    return {
      rows: json.data ?? [],
      page: pagination?.page ?? 1,
      pageSize: pagination?.pageSize ?? Number(query['pageSize'] ?? 25),
      total: pagination?.total ?? 0,
      totalPages: pagination?.totalPages ?? 0,
      counts: json.meta?.counts ?? { all: 0, live: 0, scheduled: 0, off: 0 },
    };
  }
  analytics(query: Query): Promise<Analytics> {
    return this.data('GET', `/analytics${search(query)}`);
  }
  get(id: string): Promise<FormRecord> {
    return this.data('GET', `/forms/${id}`);
  }
  create(name: string, definition: FormDefinition): Promise<FormRecord> {
    return this.data('POST', '/forms', { name, definition });
  }
  update(id: string, name: string, definition: FormDefinition, expectedVersion: number): Promise<FormRecord> {
    return this.data('PUT', `/forms/${id}`, { name, definition, expectedVersion });
  }
  /** The plugin-wide switch: whether the store's forms are shown on its website at all. */
  settings(): Promise<{ showOnWebsite: boolean }> {
    return this.data('GET', '/settings');
  }
  setShowOnWebsite(showOnWebsite: boolean): Promise<{ showOnWebsite: boolean }> {
    return this.data('PUT', '/settings', { showOnWebsite });
  }
  setEnabled(id: string, enabled: boolean): Promise<FormRecord> {
    return this.data('PATCH', `/forms/${id}/enabled`, { enabled });
  }
  duplicate(id: string): Promise<FormRecord> {
    return this.data('POST', `/forms/${id}/duplicate`);
  }
  remove(ids: readonly string[]): Promise<{ removed: number }> {
    return this.data('POST', '/forms/bulk-delete', { ids });
  }
  /** How many shoppers won each coupon code of a saved form's wheel. */
  couponWins(id: string): Promise<Record<string, number>> {
    return this.data('GET', `/forms/${id}/coupon-wins`);
  }
  async submissions(id: string, page: number, pageSize: number): Promise<{ rows: SubmissionRow[]; total: number; totalPages: number }> {
    const res = await this.send('GET', `/forms/${id}/submissions${search({ page, pageSize })}`);
    const json = (await res.json()) as Envelope<SubmissionRow[]>;
    return { rows: json.data ?? [], total: json.meta?.pagination?.total ?? 0, totalPages: json.meta?.pagination?.totalPages ?? 0 };
  }
  templates(): Promise<TemplateRecord[]> {
    return this.data('GET', '/templates');
  }
  template(id: string): Promise<TemplateRecord> {
    return this.data('GET', `/templates/${id}`);
  }
  createTemplate(name: string, definition: FormDefinition): Promise<TemplateRecord> {
    return this.data('POST', '/templates', { name, definition });
  }
  updateTemplate(id: string, name: string, definition: FormDefinition, expectedVersion: number): Promise<TemplateRecord> {
    return this.data('PUT', `/templates/${id}`, { name, definition, expectedVersion });
  }
  duplicateTemplate(id: string): Promise<TemplateRecord> {
    return this.data('POST', `/templates/${id}/duplicate`);
  }
  async removeTemplate(id: string): Promise<void> {
    await this.send('DELETE', `/templates/${id}`);
  }
  /** The image library, or the font library. */
  assets(kind: 'image' | 'font' = 'image'): Promise<AssetRecord[]> {
    return this.data('GET', kind === 'font' ? '/assets?kind=font' : '/assets');
  }
  assetLimits(): Promise<AssetLimits> {
    return this.data('GET', '/assets/limits');
  }
  startUpload(file: { filename: string; contentType: string; size: number }, uploadId?: string): Promise<UploadStart> {
    return this.data('POST', '/assets/upload-url', { ...file, uploadId });
  }
  completeUpload(uploadId: string): Promise<AssetRecord> {
    return this.data('POST', '/assets/complete', { uploadId });
  }
  /** Through the Worker: only where presigned uploads are not configured (local development). */
  async uploadThroughApi(file: File): Promise<AssetRecord> {
    const res = await this.send('POST', `/assets${search({ filename: file.name })}`, file);
    return ((await res.json()) as Envelope<AssetRecord>).data as AssetRecord;
  }
  async removeAsset(id: string): Promise<void> {
    await this.send('DELETE', `/assets/${id}`);
  }
  async csv(id: string): Promise<Blob> {
    return (await this.send('GET', `/forms/${id}/submissions.csv`)).blob();
  }

  private async data<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.send(method, path, body);
    return ((await res.json()) as Envelope<T>).data as T;
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    const request = (token: string) =>
      fetch(`${this.baseUrl().replace(/\/+$/, '')}${ADMIN_API}${path}`, {
        method,
        credentials: 'omit',
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': body instanceof File ? body.type : 'application/json' }) },
        body: body === undefined || body instanceof File ? body : JSON.stringify(body),
      });
    let res: Response;
    try {
      res = await request(await this.bridge.accessToken());
      if (res.status === 401) res = await request(await this.bridge.accessToken(true));
    } catch (error) {
      const network = error instanceof TypeError;
      throw new ApiError(0, 'network', network ? 'Something went wrong. Please check your connection and try again.' : String((error as Error).message));
    }
    if (res.ok) return res;
    const json = (await res.json().catch(() => ({}))) as Envelope<never>;
    const issues = json.error?.details?.issues?.map((i) => i.message);
    const denied = res.status === 401 || res.status === 403;
    const message = denied
      ? "You don't have permission to perform this action."
      : issues?.length
        ? [...new Set(issues)].join(' ')
        : (json.error?.message ?? 'Something went wrong. Please try again.');
    throw new ApiError(res.status, json.error?.code ?? 'unknown', message, json.error?.details);
  }
}

function search(query: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

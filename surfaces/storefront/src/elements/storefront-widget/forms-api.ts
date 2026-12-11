import { STOREFRONT_API } from '@shared';
import { deviceOf } from './eligibility';
import type { FormSubmit } from '@common/storefront-view/form-view.element';
import type { StorefrontDesign, StorefrontRules, SubmissionInput, SubmissionResult } from '@shared/forms/models/form.models';

/** A refused request, with a message that is safe to show the shopper. */
export class FormsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function submissionOf({ fields, consent, smsConsent, answers, website }: FormSubmit, submissionId: string): SubmissionInput {
  return {
    submissionId,
    fields,
    consent,
    ...(smsConsent === undefined ? {} : { smsConsent }),
    ...(answers ? { answers } : {}),
    pagePath: location.pathname.slice(0, 500),
    device: deviceOf(innerWidth),
    ...(website ? { website } : {}),
  };
}

const GENERIC = 'Something went wrong. Please check your connection and try again.';

export class FormsApi {
  constructor(
    readonly baseUrl: string,
    private readonly storeId: string,
  ) {}

  rules(): Promise<StorefrontRules> {
    return this.request('GET', '');
  }
  design(id: string): Promise<StorefrontDesign> {
    return this.request('GET', `/${id}/design`);
  }
  /** Counting a view must never disturb the page. */
  view(id: string): void {
    void this.request('POST', `/${id}/views`).catch(() => undefined);
  }
  submit(id: string, input: SubmissionInput): Promise<SubmissionResult> {
    return this.request('POST', `/${id}/submissions`, input);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}${STOREFRONT_API}${path}?storeId=${encodeURIComponent(this.storeId)}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        credentials: 'omit',
        keepalive: method === 'POST',
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new FormsApiError(0, 'network', GENERIC);
    }
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as {
      data?: T;
      error?: { code?: string; message?: string; details?: { issues?: { message?: string }[] } };
    } | null;
    if (!res.ok || !json || json.data === undefined) {
      const issue = json?.error?.details?.issues?.[0]?.message;
      const message = res.status >= 500 ? GENERIC : (issue ?? json?.error?.message ?? GENERIC);
      throw new FormsApiError(res.status, json?.error?.code ?? 'unknown', message);
    }
    return json.data;
  }
}

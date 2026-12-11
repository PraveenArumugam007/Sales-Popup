/**
 * What this browser remembers: when each popup was closed or submitted, and whether the visitor has been here
 * before. Only a convenience (a shopper can clear it); limits that matter are enforced by the server.
 */

import type { FormTrigger, SubmissionResult } from '@shared/forms/models/form.models';

const HOUR_MS = 3_600_000;
/** A prize not yet closed is shown again on the next page load for this long. */
const WON_KEEP_MS = 7 * 24 * HOUR_MS;

interface FormMemory {
  shown?: boolean;
  closedAt?: number;
  submitted?: boolean;
  /** When this visitor first saw the popup (ms), where a per-visitor countdown starts. */
  seenAt?: number;
  /**
   * A spin the server accepted, kept until the shopper closes its prize: a refresh during the spin (or before the
   * prize was closed) shows the same prize again instead of a new wheel.
   */
  won?: { result: SubmissionResult; at: number };
}

export class VisitorStore {
  /** Used when storage is blocked, so a popup still does not come back on every page. */
  private readonly shownNow = new Set<string>();
  private readonly memory = new Map<string, FormMemory>();
  readonly returning: boolean;

  constructor(
    private readonly storeId: string,
    private readonly local: Storage | null = safeStorage('localStorage'),
    private readonly session: Storage | null = safeStorage('sessionStorage'),
  ) {
    const key = `sales-popup.${storeId}.visit`;
    const sessionValue = read(session, key);
    this.returning = sessionValue ? sessionValue === 'returning' : read(local, key) !== null;
    if (!sessionValue) write(session, key, this.returning ? 'returning' : 'new');
    write(local, key, '1');
  }

  mayShow(formId: string, trigger: Pick<FormTrigger, 'frequency' | 'cooldownHours'>, now = Date.now()): boolean {
    const m = this.get(formId);
    if (m.submitted) return false;
    if (trigger.frequency === 'always') return true;
    if (trigger.frequency === 'visitor') return !m.shown;
    if (trigger.frequency === 'session') return !this.shownNow.has(formId) && read(this.session, this.key(formId)) === null;
    return m.closedAt === undefined || now - m.closedAt >= trigger.cooldownHours * HOUR_MS;
  }

  /** Returns when the visitor first saw it. */
  shown(formId: string, now = Date.now()): number {
    this.shownNow.add(formId);
    write(this.session, this.key(formId), '1');
    const m = this.get(formId);
    const seenAt = typeof m.seenAt === 'number' && m.seenAt <= now ? m.seenAt : now;
    this.set(formId, { ...m, shown: true, seenAt });
    return seenAt;
  }

  /** Closing a prize means it has been seen: it is not shown again. */
  closed(formId: string, now = Date.now()): void {
    const { won: _seen, ...rest } = this.get(formId);
    this.set(formId, { ...rest, closedAt: now });
  }

  submitted(formId: string): void {
    this.set(formId, { ...this.get(formId), submitted: true });
  }

  /** The server accepted a spin: submitted, with its prize kept until it is closed. */
  won(formId: string, result: SubmissionResult, now = Date.now()): void {
    this.set(formId, { ...this.get(formId), submitted: true, won: { result, at: now } });
  }

  /** The forms with a prize this visitor has not closed yet (recent ones only), with the answer to show again. */
  unclosedPrizes(now = Date.now()): { formId: string; result: SubmissionResult }[] {
    const prefix = this.key('');
    const ids = new Set(this.memory.keys());
    for (const key of keys(this.local)) if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
    const found: { formId: string; result: SubmissionResult }[] = [];
    for (const formId of ids) {
      const won = this.get(formId).won;
      if (won && typeof won.at === 'number' && now - won.at < WON_KEEP_MS && won.result?.prize) found.push({ formId, result: won.result });
    }
    return found;
  }

  private key(formId: string): string {
    return `sales-popup.${this.storeId}.form.${formId}`;
  }

  private get(formId: string): FormMemory {
    const kept = this.memory.get(formId);
    if (kept) return kept;
    try {
      const parsed: unknown = JSON.parse(read(this.local, this.key(formId)) ?? '{}');
      return typeof parsed === 'object' && parsed !== null ? (parsed as FormMemory) : {};
    } catch {
      return {};
    }
  }

  private set(formId: string, value: FormMemory): void {
    this.memory.set(formId, value);
    write(this.local, this.key(formId), JSON.stringify(value));
  }
}

function safeStorage(name: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return globalThis[name] ?? null;
  } catch {
    return null;
  }
}
function read(storage: Storage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
function keys(storage: Storage | null): string[] {
  try {
    return storage ? Array.from({ length: storage.length }, (_, i) => storage.key(i) ?? '') : [];
  } catch {
    return [];
  }
}
function write(storage: Storage | null, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Blocked or full: the in-memory copy is enough for this visit.
  }
}

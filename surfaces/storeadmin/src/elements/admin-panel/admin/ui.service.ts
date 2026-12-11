import { Injectable, signal } from '@angular/core';

export interface Toast {
  message: string;
  kind: 'success' | 'error';
}
interface Confirm {
  message: string;
  resolve(ok: boolean): void;
}

/** The message line and the confirmation dialog, drawn by the admin shell. */
@Injectable({ providedIn: 'root' })
export class UiService {
  readonly toast = signal<Toast | null>(null);
  readonly question = signal<Confirm | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;

  success(message: string): void {
    this.show({ message, kind: 'success' });
  }

  error(error: unknown, fallback = 'Something went wrong. Please try again.'): void {
    this.show({ message: error instanceof Error && error.message ? error.message : fallback, kind: 'error' });
  }

  confirm(message: string): Promise<boolean> {
    this.question()?.resolve(false);
    return new Promise((resolve) => this.question.set({ message, resolve }));
  }

  answer(ok: boolean): void {
    this.question()?.resolve(ok);
    this.question.set(null);
  }

  private show(toast: Toast): void {
    clearTimeout(this.timer);
    this.toast.set(toast);
    this.timer = setTimeout(() => this.toast.set(null), toast.kind === 'error' ? 8000 : 4000);
  }
}

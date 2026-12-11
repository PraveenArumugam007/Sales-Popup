import type { FormTrigger } from '@shared/forms/models/form.models';

/**
 * Watches one form's triggers on one page view and calls `onReached` once, for whichever comes first. With
 * every trigger off it is reached immediately. Returns the function that stops watching.
 */
export function watchTriggers(trigger: FormTrigger, onReached: () => void, win: Window = window): () => void {
  const stop = new AbortController();
  const { signal } = stop;
  const fire = () => {
    if (signal.aborted) return;
    stop.abort();
    onReached();
  };

  const immediate = trigger.afterSeconds === null && trigger.scrollPercent === null && !trigger.exitIntent;
  if (immediate || trigger.afterSeconds !== null) {
    const timer = win.setTimeout(fire, (trigger.afterSeconds ?? 0) * 1000);
    signal.addEventListener('abort', () => win.clearTimeout(timer));
  }

  const { scrollPercent } = trigger;
  if (scrollPercent !== null) {
    const check = () => {
      const max = win.document.documentElement.scrollHeight - win.innerHeight;
      // Scroll positions are fractional on zoomed screens: allow one pixel so 100% can be reached.
      if (max > 0 && win.scrollY + 1 >= (max * scrollPercent) / 100) fire();
    };
    win.addEventListener('scroll', check, { passive: true, signal });
  }

  if (trigger.exitIntent) {
    win.document.addEventListener(
      'mouseout',
      (event) => {
        if (!event.relatedTarget && event.clientY <= 0) fire();
      },
      { signal },
    );
  }
  return () => stop.abort();
}

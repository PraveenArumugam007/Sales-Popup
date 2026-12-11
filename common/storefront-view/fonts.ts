/**
 * Uploaded fonts in the page, for the popup and the admin's preview. Each file is fetched once and registered with
 * `document.fonts` under `fontFamilyName` (a FontFace in `document.fonts` is used inside shadow roots too, where an
 * `@font-face` rule is not). The host page only needs the API in `connect-src`: fonts are fetched, not linked.
 *
 * A font that can't be loaded is not registered, so its text keeps the fallback of its `fontStack`: one font failing
 * never stops the popup. Failures are not kept, so the next popup tries again.
 */
import { fontFamilyName, fontName, imageSrc, type FontSpec } from '@shared/forms/models/form.models';

export class FontLoadError extends Error {
  readonly code = 'font-load-failed';
}

const loaded = new Map<string, Promise<string>>();

/** Where a file is, for a message: host and path, never a query (it could hold a token). */
function describeUrl(url: string): string {
  try {
    const { host, pathname } = new URL(url, location.href);
    return `${host}${pathname}`;
  } catch {
    return 'its address';
  }
}

/** Registers the font; resolves to its family name, or fails with a FontLoadError that names the font and file. */
export function loadFont(font: FontSpec, apiBaseUrl: string): Promise<string> {
  const family = fontFamilyName(font);
  let pending = loaded.get(family);
  if (!pending) {
    pending = register(font, family, imageSrc(font.src, apiBaseUrl));
    loaded.set(family, pending);
    pending.catch(() => loaded.delete(family));
  }
  return pending;
}

async function register(font: FontSpec, family: string, url: string): Promise<string> {
  const name = fontName(font);
  const where = describeUrl(url);
  let data: ArrayBuffer;
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
    if (!response.ok) throw new FontLoadError(`Font "${name}" could not be loaded: ${where} returned HTTP ${response.status}.`);
    data = await response.arrayBuffer();
  } catch (error) {
    if (error instanceof FontLoadError) throw error;
    throw new FontLoadError(`Font "${name}" could not be loaded from ${where}.`);
  }
  try {
    // A variable font says its weight range, so bold picks a real weight instead of being drawn thicker.
    const face = new FontFace(family, data, font.weights ? { weight: `${font.weights.min} ${font.weights.max}` } : undefined);
    await face.load();
    document.fonts.add(face);
  } catch {
    throw new FontLoadError(`Font "${name}" (${where}) is not a valid font file.`);
  }
  return family;
}

/** Loads every font at once. Resolves when all are done, or after `timeoutMs`: a popup never waits long for a font. */
export async function fontsReady(fonts: readonly FontSpec[], apiBaseUrl: string, timeoutMs: number): Promise<void> {
  if (!fonts.length || typeof FontFace === 'undefined') return;
  const all = Promise.allSettled(fonts.map((f) => loadFont(f, apiBaseUrl))).then((results) => {
    for (const r of results) if (r.status === 'rejected') console.warn(`Sales Popup: ${(r.reason as Error).message} Its text uses another font.`);
  });
  await Promise.race([all, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}

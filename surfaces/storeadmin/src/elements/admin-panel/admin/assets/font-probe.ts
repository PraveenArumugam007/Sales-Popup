/**
 * What the editor finds out about an uploaded font by drawing with it (admin only, never in the storefront bundle):
 * the characters it has no glyph for, and the weight range of a variable font.
 */
import { fontFamilyName, imageSrc, type FontSpec, type FontWeights } from '@shared/forms/models/form.models';
import { loadFont } from '@common/storefront-view/fonts';
import { BLANK_FONT_BASE64 } from './blank-font';

interface Render {
  width: number;
  pixels: Uint8ClampedArray;
}

/** An embedded font with an empty glyph for every character: behind the tested font, nothing else is ever drawn. */
const BLANK_FAMILY = 'zb-glyph-probe-blank';
const PROBE_SIZE = 48;
const PROBE_CANVAS = 128;
/** Inside the canvas, so a mark that inks left of its origin is still seen. */
const PROBE_X = 40;
const PROBE_BASELINE = 80;

const memo = new Map<string, boolean>();
const blankMemo = new Map<string, Render>();
let probe: CanvasRenderingContext2D | null | undefined;
let blank: Promise<boolean> | null = null;

function context(): CanvasRenderingContext2D | null {
  if (probe === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PROBE_CANVAS;
    try {
      probe = canvas.getContext('2d', { willReadFrequently: true });
    } catch {
      probe = null; // jsdom without a canvas package
    }
  }
  return probe;
}

/** Registers the blank font from its bytes (no request), once; false where it can't be used. */
function registerBlank(): Promise<boolean> {
  blank ??= (async () => {
    try {
      for (const face of document.fonts) if (face.family === BLANK_FAMILY) return true;
      const bytes = Uint8Array.from(atob(BLANK_FONT_BASE64), (c) => c.charCodeAt(0));
      const face = new FontFace(BLANK_FAMILY, bytes.buffer);
      await face.load();
      document.fonts.add(face);
      return true;
    } catch {
      return false;
    }
  })();
  return blank;
}

function render(ctx: CanvasRenderingContext2D, stack: string, char: string): Render {
  ctx.clearRect(0, 0, PROBE_CANVAS, PROBE_CANVAS);
  ctx.font = `${PROBE_SIZE}px ${stack}`;
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(char, PROBE_X, PROBE_BASELINE);
  return { width: ctx.measureText(char).width, pixels: ctx.getImageData(0, 0, PROBE_CANVAS, PROBE_CANVAS).data };
}

const hasInk = (r: Render): boolean => {
  for (let i = 3; i < r.pixels.length; i += 4) if (r.pixels[i] !== 0) return true;
  return false;
};
const same = (a: Render, b: Render): boolean => a.width === b.width && a.pixels.every((v, i) => v === b.pixels[i]);

/**
 * Whether `family` draws `char` itself. Drawn with the font, then the blank font: a character the font lacks draws
 * nothing. An engine may draw some characters (colour emoji) with a font of its own whatever the list says; then the
 * font has the character only if it changes the drawing.
 */
export function supports(ctx: CanvasRenderingContext2D, family: string, char: string): boolean {
  const key = `${family}\u0000${char}`;
  let result = memo.get(key);
  if (result === undefined) {
    const withFont = render(ctx, `"${family}","${BLANK_FAMILY}"`, char);
    let blankOnly = blankMemo.get(char);
    if (!blankOnly) blankMemo.set(char, (blankOnly = render(ctx, `"${BLANK_FAMILY}"`, char)));
    result = hasInk(blankOnly) ? !same(withFont, blankOnly) : hasInk(withFont);
    memo.set(key, result);
  }
  return result;
}

/**
 * The characters of `text` the font can't draw (each once, in order). Empty when it can't be told (no canvas, the
 * blank font could not be registered): the editor warns, it never blocks. Fails when the font can't be loaded.
 */
export async function missingGlyphs(font: FontSpec, text: string, apiBaseUrl: string): Promise<string[]> {
  const family = await loadFont(font, apiBaseUrl);
  const ctx = context();
  if (!ctx || !(await registerBlank())) return [];
  const chars = [...new Set([...text.normalize('NFC')].filter((c) => c.trim()))];
  return chars.filter((c) => !supports(ctx, family, c));
}

const SAMPLE = 'HAMBURGEFONTSIV hamburgefontsiv 0123456789';
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

/**
 * The weight range of a variable font, null for a font with one weight. The font is registered as covering every
 * weight: a font with one weight then draws the same at each, a variable one gets wider with weight until the end
 * of its range.
 */
export async function detectWeights(font: FontSpec, apiBaseUrl: string): Promise<FontWeights | null> {
  const ctx = context();
  if (!ctx || typeof FontFace === 'undefined') return null;
  const family = `${fontFamilyName(font)}-weights`;
  let face: FontFace;
  try {
    const response = await fetch(imageSrc(font.src, apiBaseUrl), { mode: 'cors', credentials: 'same-origin' });
    if (!response.ok) return null;
    face = new FontFace(family, await response.arrayBuffer(), { weight: '100 900' });
    await face.load();
  } catch {
    return null;
  }
  document.fonts.add(face);
  try {
    const widths = WEIGHTS.map((w) => {
      ctx.font = `${w} 100px "${family}"`;
      return ctx.measureText(SAMPLE).width;
    });
    return weightsFrom(widths);
  } finally {
    document.fonts.delete(face);
  }
}

/** From the sample's width at 100, 200 ... 900: the range where it changes, or null when it never does. */
export function weightsFrom(widths: readonly number[]): FontWeights | null {
  const first = widths[0];
  const last = widths[widths.length - 1];
  if (first === last && widths.every((w) => w === first)) return null;
  const lightest = widths.findLastIndex((w) => w === first);
  const boldest = widths.findIndex((w) => w === last);
  if (lightest >= boldest) return null;
  return { min: WEIGHTS[lightest], max: WEIGHTS[boldest] };
}

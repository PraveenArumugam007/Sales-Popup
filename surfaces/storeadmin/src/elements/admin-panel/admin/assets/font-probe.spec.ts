import { afterEach, describe, expect, it, vi } from 'vitest';
import { missingGlyphs, supports, weightsFrom } from './font-probe';

/**
 * A canvas that "draws" what a font list would: the first family in it that has the character inks the canvas.
 * `own` is what the engine draws with a font of its own when no font of the list has it (colour emoji).
 */
function fakeCanvas(fonts: Record<string, string>, own = ''): CanvasRenderingContext2D {
  let drawn: { family: string; char: string } | null = null;
  let font = '';
  return {
    set font(value: string) {
      font = value;
    },
    get font() {
      return font;
    },
    clearRect: () => (drawn = null),
    fillText(char: string) {
      const families = [...font.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
      const family = families.find((f) => fonts[f]?.includes(char)) ?? (own.includes(char) ? 'emoji' : undefined);
      drawn = family ? { family, char } : null;
    },
    measureText: () => ({ width: drawn ? 10 : 0 }),
    getImageData() {
      const pixels = new Uint8ClampedArray(16);
      if (drawn) pixels[3] = drawn.family === 'emoji' ? 1 : (drawn.family.length % 200) + 2;
      return { data: pixels };
    },
  } as unknown as CanvasRenderingContext2D;
}

describe('the missing-character check', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a character the font has is drawn; one it lacks falls through to the blank font and draws nothing', () => {
    const ctx = fakeCanvas({ 'zb-1-Brand': 'Hello' });
    expect(supports(ctx, 'zb-1-Brand', 'H')).toBe(true);
    expect(supports(ctx, 'zb-1-Brand', '₹')).toBe(false);
  });

  it('an emoji the browser draws itself counts only if the font changes the drawing', () => {
    expect(supports(fakeCanvas({ 'zb-2-Plain': 'abc' }, '🎉'), 'zb-2-Plain', '🎉')).toBe(false);
    expect(supports(fakeCanvas({ 'zb-3-Emoji': '🎉' }, '🎉'), 'zb-3-Emoji', '🎉')).toBe(true);
  });

  it('without a canvas, nothing is reported (the editor warns, it never blocks)', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(8)));
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.resolve(this);
        }
      },
    );
    Object.defineProperty(document, 'fonts', { configurable: true, value: { add: () => undefined, [Symbol.iterator]: [][Symbol.iterator] } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(await missingGlyphs({ src: 'asset:00000000-0000-4000-8000-0000000000aa', family: 'Brand' }, 'Hi ₹', 'https://api.example.com')).toEqual([]);
  });
});

describe('weightsFrom', () => {
  it('finds the weight range of a variable font from how wide its text is at each weight', () => {
    expect(weightsFrom([10, 10, 11, 12, 13, 14, 15, 15, 15])).toEqual({ min: 200, max: 700 });
    expect(weightsFrom([10, 11, 12, 13, 14, 15, 16, 17, 18])).toEqual({ min: 100, max: 900 });
  });
  it('a font with one weight has none', () => {
    expect(weightsFrom([10, 10, 10, 10, 10, 10, 10, 10, 10])).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fontFamilyName, imageSrc, type FontSpec } from '@shared/forms/models/form.models';
import { FontLoadError, fontsReady, loadFont } from './fonts';

const API = 'https://api.example.com';
let added: string[];
let bad = false;

beforeEach(() => {
  added = [];
  bad = false;
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(
        readonly family: string,
        readonly data: ArrayBuffer,
        readonly descriptors?: FontFaceDescriptors,
      ) {}
      load() {
        return bad ? Promise.reject(new Error('OTS parsing error')) : Promise.resolve(this);
      }
    },
  );
  Object.defineProperty(document, 'fonts', { configurable: true, value: { add: (face: { family: string }) => added.push(face.family) } });
});
afterEach(() => vi.unstubAllGlobals());

let n = 0;
const fresh = (family = 'Brand Sans'): FontSpec => ({ src: `asset:00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, family });

describe('loadFont', () => {
  it('fetches each file once and registers it under its own name', async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array(8)));
    vi.stubGlobal('fetch', fetch);
    const font = { ...fresh(), weights: { min: 300, max: 800 } };
    const [a, b] = await Promise.all([loadFont(font, API), loadFont(font, API)]);
    expect(a).toBe(fontFamilyName(font));
    expect(b).toBe(a);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(imageSrc(font.src, API), { mode: 'cors', credentials: 'same-origin' });
    expect(added).toEqual([a]);
  });

  it('two files with the same name are two fonts', async () => {
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(8)));
    const one = await loadFont(fresh('Same'), API);
    const two = await loadFont(fresh('Same'), API);
    expect(one).not.toBe(two);
  });

  it('names the font and its file when it fails, and tries again next time', async () => {
    const font = fresh();
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    const failure = await loadFont(font, API).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(FontLoadError);
    const where = imageSrc(font.src, API).replace('https://', '');
    expect((failure as FontLoadError).message).toBe(`Font "Brand Sans" could not be loaded: ${where} returned HTTP 404.`);

    vi.stubGlobal('fetch', async () => new Response(new Uint8Array(8)));
    bad = true;
    await expect(loadFont(font, API)).rejects.toThrow('is not a valid font file');
    bad = false;
    await expect(loadFont(font, API)).resolves.toBe(fontFamilyName(font));
  });

  it('a popup waits for its fonts only so long, and a failing one never stops it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    await fontsReady([fresh()], API, 1000);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Its text uses another font.'));
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    const started = Date.now();
    await fontsReady([fresh()], API, 20);
    expect(Date.now() - started).toBeLessThan(1000);
    warn.mockRestore();
  });
});

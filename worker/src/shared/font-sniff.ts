/**
 * What a font file really is, from its first bytes. Browsers give most fonts no type, or a guessed one, so this is
 * the only place that decides whether a file is a font.
 */

export type DetectedFontType = 'font/woff2' | 'font/woff' | 'font/ttf' | 'font/otf';

/** A font type, `'collection'` for a font collection (several fonts in one file, not accepted), or null. */
export function sniffFont(b: Uint8Array): DetectedFontType | 'collection' | null {
  if (b.length < 12) return null;
  const tag = String.fromCharCode(b[0], b[1], b[2], b[3]);
  if (tag === 'ttcf') return 'collection';
  if (tag === 'wOF2' || tag === 'wOFF') {
    // A WOFF wraps an OpenType font: the wrapped font's version comes next.
    const flavor = String.fromCharCode(b[4], b[5], b[6], b[7]);
    if (!isSfntVersion(b, 4) && flavor !== 'OTTO') return null;
    return tag === 'wOF2' ? 'font/woff2' : 'font/woff';
  }
  // OpenType: a table directory of 1 to 100 tables.
  const tables = (b[4] << 8) | b[5];
  if (tables < 1 || tables > 100) return null;
  if (tag === 'OTTO') return 'font/otf';
  if (isSfntVersion(b, 0)) return 'font/ttf';
  return null;
}

/** TrueType version 1.0, or the old Apple tags. */
function isSfntVersion(b: Uint8Array, at: number): boolean {
  const tag = String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
  return (b[at] === 0 && b[at + 1] === 1 && b[at + 2] === 0 && b[at + 3] === 0) || tag === 'true' || tag === 'typ1';
}

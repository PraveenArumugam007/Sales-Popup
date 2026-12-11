import { describe, expect, it } from 'vitest';
import { FONTS, fontFamilyName, fontLabel, fontStack, fontsOf, safeFamily, type FontSpec } from './fonts';

const spec = (src: string, family = 'Brand Sans'): FontSpec => ({ src, family });

describe('fonts', () => {
  it('make a safe family name from any file name, and keep the full name as the label', () => {
    expect(safeFamily('Café Sans (Bold).woff2')).toBe('Cafe Sans Bold');
    expect(safeFamily('Open Sans.ttf')).toBe('Open Sans');
    expect(safeFamily('123 Grotesk.otf')).toBe('Grotesk');
    expect(safeFamily('漢字.woff')).toBe('Font');
    expect(safeFamily(`${'a'.repeat(80)}.woff2`)).toHaveLength(64);
    for (const name of ['Café Sans (Bold).woff2', '"; } * { x', '9', '']) expect(safeFamily(name)).toMatch(FONTS.family);
    expect(fontLabel('Café Sans (Bold).woff2')).toBe('Café Sans (Bold)');
    expect(fontLabel(`${'a'.repeat(50)}.woff2`)).toHaveLength(FONTS.labelMax);
  });

  it('register two files with the same name under different names', () => {
    expect(fontFamilyName(spec('asset:a'))).not.toBe(fontFamilyName(spec('asset:b')));
    expect(fontFamilyName(spec('asset:a'))).toMatch(/^zb-[0-9a-f]{8}-Brand_Sans$/);
  });

  it('draw an uploaded font over a fallback, a system font as its stack, and nothing as inherited', () => {
    expect(fontStack(undefined)).toBeNull();
    expect(fontStack('serif')).toContain('serif');
    expect(fontStack(spec('asset:a'), 'Georgia,serif')).toBe(`"${fontFamilyName(spec('asset:a'))}",Georgia,serif`);
  });

  it('list each uploaded font of a design once', () => {
    const a = spec('asset:a');
    const design = { style: { font: a }, subscribe: [{ font: 'mono' as const }, { font: spec('asset:b') }], thankYou: [{ font: a }, {}], losing: [{ font: spec('asset:c') }] };
    expect(fontsOf(design).map((f) => f.src)).toEqual(['asset:a', 'asset:b', 'asset:c']);
  });
});

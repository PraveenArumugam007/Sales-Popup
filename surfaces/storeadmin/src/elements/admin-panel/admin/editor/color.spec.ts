import { describe, expect, it } from 'vitest';
import { hexToHsva, hsvaToHex, normalHex } from './color';

describe('colors in the picker', () => {
  it('reads typed codes as stored colors: short, long, see-through, with or without #', () => {
    expect(normalHex('#5B4EF5')).toBe('#5b4ef5');
    expect(normalHex('abc')).toBe('#aabbcc');
    expect(normalHex(' #5b4ef580 ')).toBe('#5b4ef580');
    expect(normalHex('#5b4ef5ff')).toBe('#5b4ef5');
    for (const bad of ['red', '#12345', '#ggg', '', null, undefined]) expect(normalHex(bad)).toBeNull();
  });

  it('turns a color into hue, saturation, brightness and transparency, and back', () => {
    expect(hexToHsva('#ff0000')).toEqual({ h: 0, s: 1, v: 1, a: 1 });
    expect(hexToHsva('#00000000')).toEqual({ h: 0, s: 0, v: 0, a: 0 });
    expect(hexToHsva('#0000ff').h).toBe(240);
    expect(hexToHsva('#ffffff80').a).toBeCloseTo(0.5, 2);
    for (const hex of ['#5b4ef5', '#123456', '#ffffff', '#000000', '#e5393580', '#01579b00', '#2196f3', '#fdd835', '#455a64']) expect(hsvaToHex(hexToHsva(hex))).toBe(hex);
  });

  it('writes an opaque color without its transparency, and keeps everything in range', () => {
    expect(hsvaToHex({ h: 120, s: 1, v: 1, a: 1 })).toBe('#00ff00');
    expect(hsvaToHex({ h: 0, s: 0, v: 1, a: 0 })).toBe('#ffffff00');
    expect(hsvaToHex({ h: 0, s: 0, v: 2, a: 5 })).toBe('#ffffff');
  });
});

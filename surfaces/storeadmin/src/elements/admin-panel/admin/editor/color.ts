/**
 * A stored color: `#rrggbb`, or `#rrggbbaa` when it is see-through (short `#rgb` colors are read too). The picker
 * works in hue, saturation, value and alpha.
 */

/** What the picker moves: hue 0–360, saturation, value and alpha 0–1. */
export interface Hsva {
  h: number;
  s: number;
  v: number;
  a: number;
}

/** A typed or stored color, as stored (`#rrggbb` / `#rrggbbaa`, lower case), or null when it is not one. */
export function normalHex(typed: string | null | undefined): string | null {
  let hex = (typed ?? '').trim().toLowerCase();
  if (!hex.startsWith('#')) hex = '#' + hex;
  if (/^#[0-9a-f]{3}$/.test(hex)) return '#' + [...hex.slice(1)].map((c) => c + c).join('');
  if (/^#[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^#[0-9a-f]{8}$/.test(hex)) return hex.endsWith('ff') ? hex.slice(0, 7) : hex;
  return null;
}

/** A stored color in the picker's terms; anything else is black. */
export function hexToHsva(color: string | null | undefined): Hsva {
  const hex = normalHex(color) ?? '#000000';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const a = hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max, a };
}

/** The picker's color as stored: `#rrggbb`, or `#rrggbbaa` below full opacity. */
export function hsvaToHex({ h, s, v, a }: Hsva): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const byte = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
  const alpha = Math.min(1, Math.max(0, a));
  return '#' + byte(f(5)) + byte(f(3)) + byte(f(1)) + (alpha < 1 ? byte(alpha) : '');
}

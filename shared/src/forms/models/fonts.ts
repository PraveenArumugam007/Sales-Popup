/**
 * Fonts of a popup. The popup has one font (`DesignStyle.font`) and each component may have its own (`font`).
 * Missing: the store's own font for the popup, the popup's font for a component.
 *
 * A font is a system font stack (no download) or a font the merchant uploaded to the store's font library. An
 * uploaded one is stored with what is needed to draw it, so a form never depends on the library's other data:
 * `src` is `asset:<id>` (the Worker's delivery URL is made from it, like images), never an environment's URL.
 */

export const SYSTEM_FONTS = {
  sans: { label: 'Sans serif', stack: 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif' },
  serif: { label: 'Serif', stack: 'Georgia,Cambria,"Times New Roman",Times,serif' },
  mono: { label: 'Monospace', stack: 'ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace' },
  rounded: { label: 'Rounded', stack: 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold",Nunito,system-ui,sans-serif' },
  handwriting: { label: 'Handwriting', stack: '"Segoe Print","Bradley Hand","Comic Sans MS",cursive' },
} as const;
export type SystemFont = keyof typeof SYSTEM_FONTS;
export const SYSTEM_FONT_IDS = Object.keys(SYSTEM_FONTS) as SystemFont[];

/** A variable font's weight axis: CSS picks a weight in it instead of making text bold artificially. */
export interface FontWeights {
  min: number;
  max: number;
}
export interface FontSpec {
  /** `asset:<id>` of a font in the store's library. */
  src: string;
  /** Safe name (see `safeFamily`); the name the merchant sees is `label`. */
  family: string;
  label?: string;
  weights?: FontWeights;
}
export type FontChoice = SystemFont | FontSpec;

export const FONTS = {
  /** Uploaded fonts one form may use: each is a download for the shopper. */
  maxPerForm: 8,
  /** Fonts in a store's library. */
  maxLibrary: 50,
  family: /^[A-Za-z][A-Za-z0-9 _-]{0,63}$/,
  labelMax: 40,
  types: ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'],
  extensions: { '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf' } as Record<string, string>,
} as const;

export const isFontSpec = (f: FontChoice | undefined | null): f is FontSpec => typeof f === 'object' && f !== null;
export const isFontType = (contentType: string): boolean => contentType.startsWith('font/');

const withoutExtension = (name: string): string => name.replace(/\.(woff2?|ttf|otf)$/i, '');

/**
 * A family name that is always valid, from a name such as "Café Sans (Bold).woff2": accents are dropped
 * ("Cafe Sans Bold"), other characters removed, a letter first, 64 characters at most.
 */
export function safeFamily(name: string): string {
  const plain = withoutExtension(name)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^A-Za-z]+/, '');
  return plain.slice(0, 64).trim() || 'Font';
}

/** The name the merchant sees: the file's name, without its extension, 40 characters at most. */
export const fontLabel = (name: string): string => withoutExtension(name).trim().slice(0, FONTS.labelMax).trim() || 'Font';

export const fontName = (f: FontChoice): string => (isFontSpec(f) ? f.label || f.family : SYSTEM_FONTS[f].label);

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The name an uploaded font is registered under in the page. It has the file in it, so two forms that give the same
 * name to different files never draw with each other's.
 */
export const fontFamilyName = (f: FontSpec): string => `zb-${fnv1a(f.src)}-${f.family.replace(/ /g, '_')}`;

/**
 * The CSS `font-family` for a choice; null for none (inherit). An uploaded font falls back to `fallback` while it
 * loads or when it can't be loaded, so text is always readable.
 */
export function fontStack(choice: FontChoice | undefined, fallback: string = SYSTEM_FONTS.sans.stack): string | null {
  if (!choice) return null;
  if (isFontSpec(choice)) return `"${fontFamilyName(choice)}",${fallback}`;
  return SYSTEM_FONTS[choice]?.stack ?? null;
}

/** Every uploaded font a form uses, once each (by file). */
type WithFont = { font?: FontChoice };
export function fontsOf(design: { style?: WithFont; subscribe?: readonly WithFont[]; thankYou?: readonly WithFont[]; losing?: readonly WithFont[] }): FontSpec[] {
  const blocks = [...(design.subscribe ?? []), ...(design.thankYou ?? []), ...(design.losing ?? [])];
  const all = [design.style?.font, ...blocks.map((b) => b.font)];
  const seen = new Map<string, FontSpec>();
  for (const f of all) if (isFontSpec(f) && !seen.has(f.src)) seen.set(f.src, f);
  return [...seen.values()];
}

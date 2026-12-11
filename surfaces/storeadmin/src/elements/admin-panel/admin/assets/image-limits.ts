// The words for what an image may be, from the Worker's limits (`GET /admin/assets/limits`), so the admin never
// promises more, or less, than the Worker accepts.
import { FONTS, type AssetLimits } from '@shared/forms/models/form.models';

const NAMES: Record<string, string> = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP' };

/** "5 MB", "2.5 MB". */
export function megabytes(bytes: number): string {
  const mb = Math.floor((bytes / 1024 / 1024) * 10) / 10;
  return `${mb} MB`;
}

/** "PNG, JPEG or WebP". */
export function typeNames(types: readonly string[]): string {
  const names = types.map((t) => NAMES[t] ?? t.replace(/^image\//, '').toUpperCase());
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : (names[0] ?? '');
}

/** The hint under the upload buttons. */
export function uploadHint(limits: AssetLimits): string {
  return `${typeNames(limits.imageTypes)}, up to ${megabytes(limits.maxUploadBytes)}.`;
}

/** Why this file cannot be uploaded, before trying; '' when it can. */
export function fileProblem(file: { type: string; size: number }, limits: AssetLimits): string {
  if (!limits.imageTypes.includes(file.type)) return `Choose a ${typeNames(limits.imageTypes)} image.`;
  if (file.size > limits.maxUploadBytes) return `Images can be at most ${megabytes(limits.maxUploadBytes)}.`;
  if (!file.size) return 'The file is empty.';
  return '';
}

/** A font's type, from its file name: browsers give most fonts no type. '' when it is not a font file. */
export function fontType(filename: string): string {
  const extension = /\.[a-z0-9]+$/i.exec(filename)?.[0].toLowerCase() ?? '';
  return FONTS.extensions[extension] ?? '';
}

export const FONT_EXTENSIONS = Object.keys(FONTS.extensions).join(',');

/** The hint under the font upload button. */
export function fontHint(limits: AssetLimits): string {
  return `WOFF2, WOFF, TTF or OTF, up to ${megabytes(limits.maxUploadBytes)}.`;
}

/** Why this font file cannot be uploaded, before trying; '' when it can. */
export function fontProblem(file: { name: string; size: number }, limits: AssetLimits): string {
  if (!fontType(file.name)) return /\.tt[cf]?c$/i.test(file.name) ? 'Font collections (.ttc) are not accepted. Upload one font of the collection.' : 'Choose a WOFF2, WOFF, TTF or OTF font file.';
  if (file.size > limits.maxUploadBytes) return `Fonts can be at most ${megabytes(limits.maxUploadBytes)}.`;
  if (!file.size) return 'The file is empty.';
  return '';
}

/** The Worker's reasons for refusing an uploaded file, in words. */
export function rejectionText(reason: string, limits: AssetLimits): string | undefined {
  const types = typeNames(limits.imageTypes);
  return {
    invalid_content: `The file is not a ${types} image.`,
    content_type_mismatch: 'The file is not the type its name says it is.',
    image_dimensions: `The image is too large (more than ${Math.floor(limits.maxImagePixels / 1_000_000)} megapixels).`,
    invalid_font: 'The file is not a WOFF2, WOFF, TTF or OTF font.',
    font_collection: 'Font collections (.ttc) are not accepted. Upload one font of the collection.',
  }[reason];
}

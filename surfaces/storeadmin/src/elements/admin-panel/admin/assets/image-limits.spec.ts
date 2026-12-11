import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSET_LIMITS } from '@shared/forms/models/form.models';
import { fileProblem, megabytes, rejectionText, typeNames, uploadHint } from './image-limits';

const MB = 1024 * 1024;

describe('image limits in words', () => {
  it('reads the same as before with the default limits', () => {
    expect(uploadHint(DEFAULT_ASSET_LIMITS)).toBe('PNG, JPEG or WebP, up to 5 MB.');
    expect(fileProblem({ type: 'image/gif', size: 10 }, DEFAULT_ASSET_LIMITS)).toBe('Choose a PNG, JPEG or WebP image.');
    expect(fileProblem({ type: 'image/png', size: 5 * MB + 1 }, DEFAULT_ASSET_LIMITS)).toBe('Images can be at most 5 MB.');
    expect(fileProblem({ type: 'image/png', size: 0 }, DEFAULT_ASSET_LIMITS)).toBe('The file is empty.');
    expect(fileProblem({ type: 'image/png', size: 5 * MB }, DEFAULT_ASSET_LIMITS)).toBe('');
    expect(rejectionText('image_dimensions', DEFAULT_ASSET_LIMITS)).toBe('The image is too large (more than 25 megapixels).');
    expect(rejectionText('something_else', DEFAULT_ASSET_LIMITS)).toBeUndefined();
  });

  it('follows the limits the Worker sends', () => {
    const limits = { ...DEFAULT_ASSET_LIMITS, maxUploadBytes: 10 * MB, maxImagePixels: 40_000_000, imageTypes: ['image/png', 'image/webp'] };
    expect(uploadHint(limits)).toBe('PNG or WebP, up to 10 MB.');
    expect(fileProblem({ type: 'image/png', size: 8 * MB }, limits)).toBe('');
    expect(fileProblem({ type: 'image/jpeg', size: 1 }, limits)).toBe('Choose a PNG or WebP image.');
    expect(rejectionText('image_dimensions', limits)).toBe('The image is too large (more than 40 megapixels).');
  });

  it('writes sizes and types plainly', () => {
    expect(megabytes(2.5 * MB)).toBe('2.5 MB');
    expect(megabytes(MB)).toBe('1 MB');
    expect(typeNames(['image/png'])).toBe('PNG');
    expect(typeNames(['image/avif'])).toBe('AVIF');
  });
});

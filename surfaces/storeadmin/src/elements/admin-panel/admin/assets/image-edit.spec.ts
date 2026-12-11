import { describe, expect, it } from 'vitest';
import {
  HISTORY_LIMIT,
  ORIGINAL,
  cropToRatio,
  cropToSize,
  currentEdit,
  dragCrop,
  flip,
  goTo,
  normalizeAngle,
  outputSize,
  pushEdit,
  rotateTo,
  rotatedSize,
  startHistory,
} from './image-edit';

const size = { w: 400, h: 200 };

describe('image editor', () => {
  it('turns any angle into -180 to 179', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(210)).toBe(-150);
    expect(normalizeAngle(-210)).toBe(150);
    expect(normalizeAngle(180)).toBe(-180);
    expect(normalizeAngle(360)).toBe(0);
  });

  it('a turned image fills a bigger box', () => {
    expect(rotatedSize(size, 90)).toEqual({ w: 200, h: 400 });
    expect(rotatedSize(size, -180)).toEqual({ w: 400, h: 200 });
    const box = rotatedSize(size, 30);
    expect(box.w).toBeCloseTo(400 * Math.cos(Math.PI / 6) + 200 * 0.5, 2);
  });

  it('saves the crop, or the whole turned image', () => {
    expect(outputSize(ORIGINAL, size)).toEqual({ w: 400, h: 200 });
    expect(outputSize({ ...ORIGINAL, rotate: 90 }, size)).toEqual({ w: 200, h: 400 });
    expect(outputSize({ ...ORIGINAL, crop: { x: 10, y: 10, w: 100.4, h: 50.6 } }, size)).toEqual({ w: 100, h: 51 });
  });

  it('turning keeps the crop around the same place, inside the new box', () => {
    const crop = { x: 150, y: 50, w: 100, h: 100 };
    const turned = rotateTo({ ...ORIGINAL, crop }, size, 90);
    // The box is now 200 by 400: the middle moved from (200, 100) to (100, 200).
    expect(turned.crop).toEqual({ x: 50, y: 150, w: 100, h: 100 });
    // Too big for the new box: made smaller.
    expect(rotateTo({ ...ORIGINAL, crop: { x: 0, y: 0, w: 400, h: 200 } }, size, 90).crop).toEqual({ x: 0, y: 100, w: 200, h: 200 });
  });

  it('flipping mirrors what is on screen, crop and angle too', () => {
    const edit = flip({ ...ORIGINAL, rotate: 30, crop: { x: 10, y: 20, w: 50, h: 40 } }, size, 'x');
    expect(edit.flipX).toBe(true);
    expect(edit.rotate).toBe(-30);
    const box = rotatedSize(size, 30);
    expect(edit.crop?.x).toBeCloseTo(box.w - 60, 6);
    expect(edit.crop?.y).toBe(20);
    // Twice is as it was.
    expect(flip(flip(ORIGINAL, size, 'y'), size, 'y')).toEqual(ORIGINAL);
  });

  it('drags the crop, inside the image', () => {
    const start = { x: 100, y: 50, w: 100, h: 100 };
    expect(dragCrop(start, 'move', 500, -500, size, null)).toEqual({ x: 300, y: 0, w: 100, h: 100 });
    expect(dragCrop(start, 'se', 20, 10, size, null)).toEqual({ x: 100, y: 50, w: 120, h: 110 });
    expect(dragCrop(start, 'nw', -1000, -1000, size, null)).toEqual({ x: 0, y: 0, w: 200, h: 150 });
    // Never smaller than the smallest crop.
    expect(dragCrop(start, 'e', -1000, 0, size, null).w).toBe(8);
  });

  it('keeps the shape when a ratio is chosen', () => {
    const start = { x: 100, y: 50, w: 100, h: 100 };
    const corner = dragCrop(start, 'se', 40, 0, size, 1);
    expect(corner).toEqual({ x: 100, y: 50, w: 140, h: 140 });
    // Only as far as the image goes: 150 down from y 50.
    expect(dragCrop(start, 'se', 400, 0, size, 1)).toEqual({ x: 100, y: 50, w: 150, h: 150 });
    // An edge grows both ways around its middle.
    const edge = dragCrop(start, 's', 0, 20, size, 2);
    expect(edge.h).toBe(120);
    expect(edge.w).toBe(240);
    expect(edge.x + edge.w / 2).toBe(150);
  });

  it('crops to a ratio or an exact size', () => {
    const whole = { x: 0, y: 0, w: 400, h: 200 };
    expect(cropToRatio(whole, size, 1)).toEqual({ x: 100, y: 0, w: 200, h: 200 });
    expect(cropToRatio(whole, size, 16 / 9).w).toBeCloseTo(355.56, 1);
    expect(cropToSize(whole, size, 120, 80)).toEqual({ x: 140, y: 60, w: 120, h: 80 });
    expect(cropToSize(whole, size, 9999, 9999)).toEqual(whole);
  });

  it('history: undo, redo, going back and a new step after it', () => {
    let h = startHistory();
    h = pushEdit(h, 'Rotate', { ...ORIGINAL, rotate: 30 });
    h = pushEdit(h, 'Flip', { ...ORIGINAL, rotate: -30, flipX: true });
    expect(currentEdit(goTo(h, h.at - 1)).rotate).toBe(30);
    h = goTo(h, 0);
    expect(currentEdit(h)).toEqual(ORIGINAL);
    h = pushEdit(h, 'Crop', { ...ORIGINAL, crop: { x: 0, y: 0, w: 10, h: 10 } });
    expect(h.steps.map((s) => s.label)).toEqual(['Original', 'Crop']);
    for (let i = 0; i < HISTORY_LIMIT + 10; i++) h = pushEdit(h, 'Rotate', { ...ORIGINAL, rotate: i });
    expect(h.steps).toHaveLength(HISTORY_LIMIT);
    expect(h.steps[0].label).toBe('Original');
  });
});

/**
 * The image editor's model, with no DOM: what the merchant did to an image (rotate, flip, crop), its history,
 * and the arithmetic of the crop box. The editor draws it on a canvas and saves the result as a new image.
 */

/** A rectangle in pixels of the source image, measured in the box the rotated image fills (top left is 0, 0). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

export interface ImageEdit {
  /** Degrees, -180 to 179, clockwise. */
  rotate: number;
  flipX: boolean;
  flipY: boolean;
  /** null: the whole image. */
  crop: Rect | null;
}

export const ORIGINAL: ImageEdit = { rotate: 0, flipX: false, flipY: false, crop: null };
/** The smallest crop, in pixels of the image. */
export const MIN_CROP = 8;
/** The crop presets; 0 is the image's own shape. */
export const ASPECTS: readonly (readonly [label: string, ratio: number | null])[] = [
  ['Free', null],
  ['Original', 0],
  ['1:1', 1],
  ['4:3', 4 / 3],
  ['3:4', 3 / 4],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
];

const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Any angle as -180 to 179 whole degrees. */
export const normalizeAngle = (deg: number): number => ((((Math.round(deg) + 180) % 360) + 360) % 360) - 180;

/** The box an image of this size fills once rotated. */
export function rotatedSize(size: Size, deg: number): Size {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  // Rounded so that 90 degrees is exactly the size turned, not 1e-13 off.
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { w: round(size.w * c + size.h * s), h: round(size.w * s + size.h * c) };
}

/** The part of the box that is kept. */
export const cropOf = (edit: ImageEdit, size: Size): Rect => {
  const box = rotatedSize(size, edit.rotate);
  return edit.crop ?? { x: 0, y: 0, w: box.w, h: box.h };
};

/** The size of the saved image. */
export function outputSize(edit: ImageEdit, size: Size): Size {
  const crop = cropOf(edit, size);
  return { w: Math.max(1, Math.round(crop.w)), h: Math.max(1, Math.round(crop.h)) };
}

/** The crop kept inside a box, made smaller only when it no longer fits. */
export function fitRect(rect: Rect, box: Size): Rect {
  const w = clamp(rect.w, MIN_CROP, box.w);
  const h = clamp(rect.h, MIN_CROP, box.h);
  return { x: clamp(rect.x, 0, box.w - w), y: clamp(rect.y, 0, box.h - h), w, h };
}

/** A new angle. The crop stays where it is on screen (around the middle), inside the new box. */
export function rotateTo(edit: ImageEdit, size: Size, deg: number): ImageEdit {
  const rotate = normalizeAngle(deg);
  if (!edit.crop) return { ...edit, rotate };
  const before = rotatedSize(size, edit.rotate);
  const after = rotatedSize(size, rotate);
  const moved = { ...edit.crop, x: edit.crop.x + (after.w - before.w) / 2, y: edit.crop.y + (after.h - before.h) / 2 };
  return { ...edit, rotate, crop: fitRect(moved, after) };
}

/**
 * Mirrors what is on screen, left to right (x) or top to bottom (y). The image is flipped before it is turned,
 * so the angle changes sign; the crop is mirrored with it.
 */
export function flip(edit: ImageEdit, size: Size, axis: 'x' | 'y'): ImageEdit {
  const box = rotatedSize(size, edit.rotate);
  const crop = edit.crop && (axis === 'x' ? { ...edit.crop, x: box.w - edit.crop.x - edit.crop.w } : { ...edit.crop, y: box.h - edit.crop.y - edit.crop.h });
  // flipped and turned by -a looks like turned by a, then mirrored.
  return {
    rotate: normalizeAngle(-edit.rotate),
    flipX: axis === 'x' ? !edit.flipX : edit.flipX,
    flipY: axis === 'y' ? !edit.flipY : edit.flipY,
    crop: crop && fitRect(crop, rotatedSize(size, -edit.rotate)),
  };
}

export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: readonly Exclude<Handle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * The crop after dragging a handle by dx, dy (pixels of the image). With a ratio, the side or corner across from
 * the handle stays put (the middle, for an edge) and the crop keeps its shape.
 */
export function dragCrop(start: Rect, handle: Handle, dx: number, dy: number, box: Size, ratio: number | null): Rect {
  if (handle === 'move') return { ...start, x: clamp(start.x + dx, 0, box.w - start.w), y: clamp(start.y + dy, 0, box.h - start.h) };
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (handle.includes('w')) left = clamp(left + dx, 0, right - MIN_CROP);
  if (handle.includes('e')) right = clamp(right + dx, left + MIN_CROP, box.w);
  if (handle.includes('n')) top = clamp(top + dy, 0, bottom - MIN_CROP);
  if (handle.includes('s')) bottom = clamp(bottom + dy, top + MIN_CROP, box.h);
  if (!ratio) return { x: left, y: top, w: right - left, h: bottom - top };

  // The point that stays put, and how far the crop can reach from it.
  const ax = handle.includes('w') ? right : handle.includes('e') ? left : start.x + start.w / 2;
  const ay = handle.includes('n') ? bottom : handle.includes('s') ? top : start.y + start.h / 2;
  const room = (a: number, side: 'start' | 'end' | 'middle', size: number) => (side === 'end' ? a : side === 'start' ? size - a : 2 * Math.min(a, size - a));
  const sideX = handle.includes('w') ? 'end' : handle.includes('e') ? 'start' : 'middle';
  const sideY = handle.includes('n') ? 'end' : handle.includes('s') ? 'start' : 'middle';
  // An edge sets one side; a corner, the one moved more.
  let w = right - left;
  let h = bottom - top;
  if (handle === 'n' || handle === 's' || (handle.length === 2 && Math.abs(dy) * ratio > Math.abs(dx))) w = h * ratio;
  else h = w / ratio;
  const maxW = room(ax, sideX, box.w);
  const maxH = room(ay, sideY, box.h);
  if (w > maxW) [w, h] = [maxW, maxW / ratio];
  if (h > maxH) [w, h] = [maxH * ratio, maxH];
  const x = sideX === 'end' ? ax - w : sideX === 'start' ? ax : ax - w / 2;
  const y = sideY === 'end' ? ay - h : sideY === 'start' ? ay : ay - h / 2;
  return { x, y, w, h };
}

/** The largest crop of this shape around the middle of the current one. */
export function cropToRatio(current: Rect, box: Size, ratio: number): Rect {
  const cx = current.x + current.w / 2;
  const cy = current.y + current.h / 2;
  let w = box.w;
  let h = w / ratio;
  if (h > box.h) [w, h] = [box.h * ratio, box.h];
  return fitRect({ x: cx - w / 2, y: cy - h / 2, w, h }, box);
}

/** A crop of an exact size, around the middle of the current one. */
export function cropToSize(current: Rect, box: Size, w: number, h: number): Rect {
  const cx = current.x + current.w / 2;
  const cy = current.y + current.h / 2;
  return fitRect({ x: cx - w / 2, y: cy - h / 2, w, h }, box);
}

/** Draws the image, rotated and flipped, the whole box or only the crop, at `scale` pixels per image pixel. */
export function drawEdited(ctx: CanvasRenderingContext2D, image: CanvasImageSource, size: Size, edit: ImageEdit, scale: number, cropped: boolean): void {
  const box = rotatedSize(size, edit.rotate);
  const crop = cropped ? cropOf(edit, size) : { x: 0, y: 0, ...box };
  ctx.save();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);
  ctx.translate(-crop.x + box.w / 2, -crop.y + box.h / 2);
  ctx.rotate((edit.rotate * Math.PI) / 180);
  ctx.scale(edit.flipX ? -1 : 1, edit.flipY ? -1 : 1);
  ctx.drawImage(image, -size.w / 2, -size.h / 2, size.w, size.h);
  ctx.restore();
}

/** What was done, step by step, for undo, redo and the history list. */
export interface EditHistory {
  steps: readonly { label: string; edit: ImageEdit }[];
  /** The step shown. */
  at: number;
}

export const HISTORY_LIMIT = 50;
export const startHistory = (): EditHistory => ({ steps: [{ label: 'Original', edit: ORIGINAL }], at: 0 });

/** A new step after the one shown; steps undone before it are dropped. */
export function pushEdit(history: EditHistory, label: string, edit: ImageEdit): EditHistory {
  const steps = [...history.steps.slice(0, history.at + 1), { label, edit }];
  // The original is always kept, so that it can be gone back to.
  const kept = steps.length > HISTORY_LIMIT ? [steps[0], ...steps.slice(steps.length - HISTORY_LIMIT + 1)] : steps;
  return { steps: kept, at: kept.length - 1 };
}

export const goTo = (history: EditHistory, at: number): EditHistory => ({ ...history, at: clamp(at, 0, history.steps.length - 1) });
export const currentEdit = (history: EditHistory): ImageEdit => history.steps[history.at].edit;
export const isOriginal = (edit: ImageEdit): boolean => edit.rotate === 0 && !edit.flipX && !edit.flipY && !edit.crop;

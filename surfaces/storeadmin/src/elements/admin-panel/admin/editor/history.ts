/**
 * Undo and redo for the editor. Changes to the same setting in quick succession (a slider being dragged, a word
 * being typed) are one step, so one Undo takes back the whole drag.
 */

export const MERGE_MS = 800;
const LIMIT = 100;

export class EditHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastKey = '';
  private lastAt = -Infinity;

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Call before a change, with the state it changes. */
  record(before: T, key: string, now = Date.now()): void {
    const merge = key !== '' && key === this.lastKey && now - this.lastAt < MERGE_MS;
    this.lastKey = key;
    this.lastAt = now;
    this.future = [];
    if (merge) return;
    this.past.push(before);
    if (this.past.length > LIMIT) this.past.shift();
  }

  /** The state to go back to, or null; `current` becomes the redo step. */
  undo(current: T): T | null {
    const previous = this.past.pop();
    if (previous === undefined) return null;
    this.future.push(current);
    this.lastKey = '';
    return previous;
  }

  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    this.lastKey = '';
    return next;
  }
}

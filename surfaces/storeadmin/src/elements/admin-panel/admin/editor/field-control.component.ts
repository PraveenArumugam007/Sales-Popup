import { Component, computed, input, output } from '@angular/core';
import { paintColor, type Paint, type Sides } from '@shared/forms/models/form.models';
import { FontFieldComponent } from '../assets/font-field.component';
import { CouponFieldComponent } from '../discounts/coupon-field.component';
import { ImageFieldComponent } from '../assets/image-field.component';
import { IconComponent } from '../icon.component';
import { ColorInputComponent } from './color-input.component';
import { RichFieldComponent } from './rich-field.component';
import { OptionListComponent } from './option-list.component';
import { WheelSlicesComponent } from './wheel-slices.component';
import { fromLocalInput, toLocalInput } from '../wizard/dates';
import type { Field, PaintMode, PaintValue } from './settings';

let nextId = 0;

const PAINT_TILES: readonly { mode: PaintMode; label: string }[] = [
  { mode: 'solid', label: 'Solid' },
  { mode: 'gradient', label: 'Gradient' },
  { mode: 'transparent', label: 'Transparent' },
  { mode: 'image', label: 'Image' },
];
const normalWhite = (c: string) => /^#(fff|ffffff)(ff)?$/i.test(c);

const SIDE_LABELS = ['Top', 'Right', 'Bottom', 'Left'];
const CORNER_LABELS = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
const UNITS = [
  { label: 'Days', seconds: 86_400, max: 365 },
  { label: 'Hours', seconds: 3600, max: 23 },
  { label: 'Minutes', seconds: 60, max: 59 },
  { label: 'Seconds', seconds: 1, max: 59 },
];

/** One setting of a component, drawn for its type. Emits the new value; the page decides what it changes. */
@Component({
  selector: 'sp-field-control',
  imports: [ColorInputComponent, CouponFieldComponent, FontFieldComponent, IconComponent, ImageFieldComponent, OptionListComponent, RichFieldComponent, WheelSlicesComponent],
  template: `
    @let f = field();
    @let v = value();
    @switch (f.type === 'corners' ? 'sides' : f.type) {
      @case ('image') {
        <sp-image-field [label]="f.label" [value]="$any(v) ?? ''" (picked)="changed.emit($event)" />
      }
      @case ('font') {
        <sp-font-field [label]="f.label" [value]="$any(v)" [noneLabel]="f.noneLabel ?? 'Popup font'" [text]="f.text ?? ''" (picked)="changed.emit($event)" />
      }
      @case ('coupon') {
        <sp-coupon-field [label]="f.label" [value]="$any(v)" [maxLength]="f.maxLength ?? 60" (changed)="changed.emit($event)" />
      }
      @case ('colors') {
        <fieldset class="colors-grid">
          <legend>{{ f.label }}</legend>
          @for (c of $any(v); track $index) {
            <sp-color-input [label]="'Slice ' + ($index + 1) + ' color'" [value]="c" [compact]="true" [live]="true" (changed)="listItem($index, $event)" />
          }
        </fieldset>
      }
      @case ('slices') {
        <sp-wheel-slices [label]="f.label" [hint]="f.hint" [value]="$any(v)" (changed)="changed.emit($event)" />
      }
      @case ('clear') {
        <div class="clear-row">
          <small class="hint">{{ f.hint }}</small>
          <button type="button" (click)="changed.emit(undefined)">{{ f.label }}</button>
        </div>
      }
      @case ('toggle') {
        <div class="toggle-row">
          <span [id]="id + 'l'">{{ f.label }}</span>
          <button
            type="button"
            class="switch"
            role="switch"
            [attr.aria-checked]="!!v"
            [attr.aria-labelledby]="id + 'l'"
            [attr.aria-describedby]="f.blocked || f.hint ? id + 'h' : null"
            [disabled]="!!f.blocked && !v"
            (click)="changed.emit(!v)"
          ></button>
        </div>
        @if (f.blocked || f.hint) {
          <small class="hint" [id]="id + 'h'">{{ f.blocked || f.hint }}</small>
        }
      }
      @case ('checks') {
        <fieldset class="checks">
          <legend>{{ f.label }}</legend>
          @for (option of f.options; track option[0]) {
            <label class="check"><input type="checkbox" [checked]="$any(v ?? []).includes(option[0])" (change)="tick(option[0])" />{{ option[1] }}</label>
          }
        </fieldset>
      }
      @case ('choice') {
        <fieldset>
          <legend>{{ f.label }}</legend>
          <div class="segmented">
            @for (option of f.options; track option[0]) {
              <button type="button" [attr.aria-pressed]="option[0] === v" (click)="changed.emit(option[0])">{{ option[1] }}</button>
            }
          </div>
          @if (f.hint) {
            <small class="hint">{{ f.hint }}</small>
          }
        </fieldset>
      }
      @case ('range') {
        <label [for]="id">{{ f.label }}</label>
        <span class="slider">
          <input type="range" [id]="id" [min]="f.min" [max]="f.max" [step]="f.step ?? 1" [value]="v" (input)="number($event)" />
          <input
            type="number"
            class="num"
            [attr.aria-label]="f.label + (f.unit ? ' (' + f.unit + ')' : '')"
            [min]="f.min"
            [max]="f.max"
            [step]="f.step ?? 1"
            [value]="v === f.none && f.noneLabel ? '' : v"
            [placeholder]="f.noneLabel ?? ''"
            (change)="number($event)"
          />
          <span class="unit" aria-hidden="true">{{ f.unit }}</span>
        </span>
        @if (f.hint) {
          <small class="hint">{{ f.hint }}</small>
        }
        @if (f.noneLabel) {
          <small class="hint">0 = {{ f.noneLabel }}</small>
        }
      }
      @case ('sides') {
        <fieldset class="sides">
          <legend>{{ f.label }} ({{ f.unit }})</legend>
          @if (isArray(v)) {
            <div class="grid4">
              @for (label of sideLabels(); track $index) {
                <label>
                  {{ label }}
                  <input type="number" [min]="f.min" [max]="f.max" [value]="$any(v)[$index]" (change)="side($index, $event)" />
                </label>
              }
            </div>
          } @else {
            <span class="slider">
              <input type="range" [attr.aria-label]="all()" [min]="f.min" [max]="f.max" [value]="v" (input)="number($event)" />
              <input type="number" class="num" [attr.aria-label]="all()" [min]="f.min" [max]="f.max" [value]="v" (change)="number($event)" />
            </span>
          }
          <div class="toggle-row">
            <span [id]="id + 'm'">More options</span>
            <button type="button" class="switch" role="switch" [attr.aria-checked]="isArray(v)" [attr.aria-labelledby]="id + 'm'" (click)="toggleSides()"></button>
          </div>
        </fieldset>
      }
      @case ('paint') {
        @let mode = paintMode();
        <fieldset class="paint">
          <legend>{{ f.label }}</legend>
          <div class="paint-tiles">
            @for (tile of paintTiles(); track tile.mode) {
              <button type="button" class="paint-tile" [attr.aria-pressed]="mode === tile.mode" (click)="setPaintMode(tile.mode)">
                <span class="tile-name">{{ tile.label }}</span>
                <span class="tile-look {{ tile.mode }}" aria-hidden="true" [style.--chip]="tile.mode === 'solid' ? solidColor() : null">
                  @if (tile.mode === 'image') {
                    <sp-icon name="image" [size]="22" />
                  }
                </span>
              </button>
            }
          </div>
          @switch (mode) {
            @case ('solid') {
              <sp-color-input [label]="f.label" [value]="solidColor()" [live]="true" (changed)="emitPaint($event)" />
            }
            @case ('gradient') {
              @let g = gradient();
              <div class="paint-colors">
                <span class="field-label">From</span>
                <sp-color-input label="Gradient start" [value]="g.from" [live]="true" (changed)="emitPaint({ type: 'gradient', from: $event, to: g.to, angle: g.angle })" />
                <span class="field-label">To</span>
                <sp-color-input label="Gradient end" [value]="g.to" [live]="true" (changed)="emitPaint({ type: 'gradient', from: g.from, to: $event, angle: g.angle })" />
              </div>
              <label [for]="id">Direction</label>
              <span class="slider">
                <input type="range" [id]="id" min="0" max="360" [value]="g.angle" (input)="gradientAngle($event)" />
                <output>{{ g.angle }}°</output>
              </span>
            }
            @case ('image') {
              <sp-image-field [label]="f.label + ' image'" [value]="paintValue().image ?? ''" (picked)="emitImage($event)" />
            }
          }
        </fieldset>
      }
      @case ('duration') {
        <fieldset>
          <legend>{{ f.label }}</legend>
          <div class="grid4">
            @for (unit of units; track unit.label) {
              <label>
                {{ unit.label }}
                <input type="number" min="0" [max]="unit.max" [value]="part($any(v), unit.seconds, unit.max)" (change)="duration(unit.seconds, $event)" />
              </label>
            }
          </div>
        </fieldset>
      }
      @case ('datetime') {
        <fieldset>
          <legend>{{ f.label }}</legend>
          <div class="pair">
            <label>Date <input #date type="date" [value]="local().slice(0, 10)" (change)="dateTime(date.value, time.value)" /></label>
            <label>Time <input #time type="time" [value]="local().slice(11, 16)" (change)="dateTime(date.value, time.value)" /></label>
          </div>
        </fieldset>
      }
      @case ('select') {
        <label>
          {{ f.label }}
          <select (change)="pick($event)" [attr.aria-describedby]="f.hint ? id + 'h' : null">
            @for (option of f.options; track option[0]) {
              <option [value]="option[0]" [selected]="option[0] === v">{{ option[1] }}</option>
            }
          </select>
        </label>
        @if (f.hint) {
          <small class="hint" [id]="id + 'h'">{{ f.hint }}</small>
        }
      }
      @case ('lines') {
        <sp-option-list [label]="f.label" [value]="$any(v) ?? []" [max]="f.max ?? 10" [maxLength]="f.maxLength ?? 80" (changed)="changed.emit($event)" />
      }
      @case ('rich') {
        <sp-rich-field [label]="f.label" [value]="$any(v)" [maxLength]="f.maxLength ?? 200" [links]="f.links ?? true" (changed)="changed.emit($event)" />
      }
      @case ('area') {
        <label>
          {{ f.label }}
          <textarea rows="3" [attr.maxlength]="f.maxLength" [value]="v ?? ''" (input)="text($event)"></textarea>
        </label>
      }
      @case ('color') {
        <div class="color-row">
          <span class="field-label" aria-hidden="true">{{ f.label }}</span>
          <sp-color-input [label]="f.label" [value]="$any(v)" [fallback]="$any(f).fallback ?? '#000000'" [live]="true" (changed)="changed.emit($event)" />
        </div>
      }
      @default {
        <label>
          {{ f.label }}
          <input [type]="f.type === 'url' ? 'url' : 'text'" [attr.maxlength]="f.maxLength" [placeholder]="f.placeholder ?? ''" [value]="v ?? ''" (input)="text($event)" />
          @if (f.hint) {
            <small class="hint">{{ f.hint }}</small>
          }
        </label>
      }
    }
  `,
})
export class FieldControlComponent {
  readonly field = input.required<Field>();
  readonly value = input<unknown>();
  readonly changed = output<unknown>();

  protected readonly id = `fc${nextId++}`;
  protected readonly units = UNITS;
  protected readonly sideLabels = computed(() => (this.field().type === 'corners' ? CORNER_LABELS : SIDE_LABELS));
  protected readonly all = computed(() => (this.field().type === 'corners' ? 'All corners' : 'All sides'));
  protected readonly local = computed(() => toLocalInput(String(this.value() ?? '')) || toLocalInput(new Date().toISOString()));
  protected readonly isArray = Array.isArray;

  /** One item of a list (a slice color): the whole new list. */
  protected listItem(index: number, value: string): void {
    this.changed.emit((this.value() as string[]).map((x, i) => (i === index ? value : x)));
  }

  protected text(event: Event): void {
    this.changed.emit((event.target as HTMLInputElement).value);
  }

  /** A checklist: the ticked options, in their own order. */
  protected tick(option: string | number): void {
    const ticked = new Set((this.value() as (string | number)[] | undefined) ?? []);
    if (ticked.has(option)) ticked.delete(option);
    else ticked.add(option);
    this.changed.emit((this.field().options ?? []).map(([o]) => o).filter((o) => ticked.has(o)));
  }

  /** The option's own value: a number stays a number. */
  protected pick(event: Event): void {
    const chosen = (event.target as HTMLSelectElement).value;
    this.changed.emit(this.field().options?.find(([value]) => String(value) === chosen)?.[0] ?? chosen);
  }

  protected number(event: Event): void {
    const n = this.clamp(event);
    if (n !== undefined) this.changed.emit(n);
  }

  protected side(index: number, event: Event): void {
    const n = this.clamp(event);
    const current = this.value() as [number, number, number, number];
    if (n !== undefined) this.changed.emit(current.map((x, i) => (i === index ? n : x)));
  }

  /** On: every side starts at the shared value. Off: the first side's value is used for all. */
  protected toggleSides(): void {
    const v = this.value() as Sides;
    this.changed.emit(Array.isArray(v) ? v[0] : [v, v, v, v]);
  }

  // ---- a background: Solid, Gradient, Transparent, or (where `imageKey` is set) Image ----

  protected readonly paintValue = computed(() => (this.value() ?? { paint: undefined, image: null }) as PaintValue);
  protected readonly paintMode = computed((): PaintMode => {
    const { paint, image } = this.paintValue();
    if (this.field().imageKey && image !== null && image !== undefined) return 'image';
    if (!paint || typeof paint === 'string') return 'solid';
    return paint.type === 'solid' ? 'solid' : paint.type;
  });
  protected readonly paintTiles = computed(() => PAINT_TILES.filter((t) => t.mode !== 'image' || !!this.field().imageKey));
  /** The color the Solid tile shows: the background's, a gradient's first color, or white. */
  protected readonly solidColor = computed(() => paintColor(this.paintValue().paint, '#ffffff'));
  protected readonly gradient = computed(() => {
    const p = this.paintValue().paint;
    if (p && typeof p !== 'string' && p.type === 'gradient') return p;
    const from = this.solidColor();
    return { type: 'gradient' as const, from, to: normalWhite(from) ? '#e5e7eb' : '#ffffff', angle: 90 };
  });

  /** Another tile: its own look, starting from the current color. Leaving Image removes the image (Undo brings it back). */
  protected setPaintMode(mode: PaintMode): void {
    if (mode === this.paintMode()) return;
    const { paint, image } = this.paintValue();
    if (mode === 'image') return this.changed.emit({ paint, image: image ?? '' } satisfies PaintValue);
    const next: Paint = mode === 'solid' ? this.solidColor() : mode === 'gradient' ? this.gradient() : { type: 'transparent' };
    this.changed.emit({ paint: next, image: null } satisfies PaintValue);
  }

  protected emitPaint(paint: Paint): void {
    this.changed.emit({ paint, image: null } satisfies PaintValue);
  }

  protected emitImage(image: string): void {
    this.changed.emit({ paint: this.paintValue().paint, image } satisfies PaintValue);
  }

  protected gradientAngle(event: Event): void {
    this.emitPaint({ ...this.gradient(), angle: Number((event.target as HTMLInputElement).value) });
  }

  protected part(total: number, seconds: number, max: number): number {
    return Math.min(max, Math.floor((total ?? 0) / seconds) % (seconds === 86_400 ? Infinity : seconds === 3600 ? 24 : 60));
  }

  protected duration(seconds: number, event: Event): void {
    const el = event.target as HTMLInputElement;
    const unit = UNITS.find((u) => u.seconds === seconds)!;
    const n = Math.min(unit.max, Math.max(0, Math.round(Number(el.value) || 0)));
    el.value = String(n);
    const total = Number(this.value() ?? 0);
    const old = this.part(total, seconds, unit.max);
    const f = this.field();
    this.changed.emit(Math.min(f.max ?? Infinity, Math.max(f.min ?? 1, total + (n - old) * seconds)));
  }

  protected dateTime(date: string, time: string): void {
    const iso = date ? fromLocalInput(`${date}T${time || '00:00'}`) : null;
    if (iso) this.changed.emit(iso);
  }

  /** The typed number, kept in range and on the step; undefined for an empty box. */
  private clamp(event: Event): number | undefined {
    const el = event.target as HTMLInputElement;
    const f = this.field();
    if (el.value === '') {
      if (f.none !== undefined) return f.none as number;
      el.value = String(this.value());
      return undefined;
    }
    const step = f.step ?? 1;
    const n = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Math.round(Number(el.value) / step) * step));
    el.value = String(n);
    return n;
  }
}

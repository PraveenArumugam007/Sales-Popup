import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { hexToHsva, hsvaToHex, normalHex, type Hsva } from './color';

let nextId = 0;

/**
 * A color with its transparency: a swatch (over a checkerboard, so see-through colors show as such) that opens the
 * picker, and the hex code beside it. The picker has a saturation and brightness area, a hue slider, a transparency
 * slider and the hex code. Emits `#rrggbb`, or `#rrggbbaa` when
 * see-through. `compact`: the swatch alone (the wheel's slice colors).
 */
@Component({
  selector: 'sp-color-input',
  template: `
    <span class="color-input" [class.compact]="compact()">
      <button
        #chip
        type="button"
        class="color-chip"
        [style.--chip]="hex()"
        aria-haspopup="dialog"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? id : null"
        [attr.aria-label]="label() + ', ' + hexText()"
        [title]="compact() ? label() + ': ' + hexText() : ''"
        (click)="toggle()"
      ></button>
      @if (!compact()) {
        <input class="hex" type="text" spellcheck="false" maxlength="9" [attr.aria-label]="label() + ' hex code'" [value]="hexText()" (change)="typed($event)" />
      }
      @if (open()) {
        <div #pop class="color-pop" role="dialog" [id]="id" [attr.aria-label]="label()" (keydown.escape)="close(true)">
          <div
            #area
            class="sv-area"
            role="slider"
            tabindex="0"
            aria-label="Saturation and brightness"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="round(hsva().s * 100)"
            [attr.aria-valuetext]="'Saturation ' + round(hsva().s * 100) + '%, brightness ' + round(hsva().v * 100) + '%'"
            [style.--hue]="hsva().h"
            (pointerdown)="areaDown($event)"
            (pointermove)="areaMove($event)"
            (pointerup)="areaUp($event)"
            (keydown)="areaKey($event)"
          >
            <span class="sv-thumb" [style.left.%]="hsva().s * 100" [style.top.%]="(1 - hsva().v) * 100"></span>
          </div>
          <div class="pop-sliders">
            <span class="pop-now" aria-hidden="true" [style.--chip]="hex()"></span>
            <span class="pop-ranges">
              <input type="range" class="hue" min="0" max="360" aria-label="Hue" [value]="hsva().h" (input)="setPart('h', $event)" (change)="commit()" />
              <input
                type="range"
                class="alpha"
                min="0"
                max="100"
                aria-label="Transparency"
                [attr.aria-valuetext]="round(hsva().a * 100) + '% opaque'"
                [style.--solid]="solid()"
                [value]="round(hsva().a * 100)"
                (input)="setPart('a', $event)"
                (change)="commit()"
              />
            </span>
          </div>
          <input class="hex" type="text" spellcheck="false" maxlength="9" [attr.aria-label]="label() + ' hex code'" [value]="hexText()" (change)="typed($event)" />
        </div>
      }
    </span>
  `,
})
export class ColorInputComponent {
  readonly value = input<string | null | undefined>();
  /** Shown while there is no color. */
  readonly fallback = input('#000000');
  readonly label = input('Color');
  /** Emit while dragging in the picker, not only when the drag ends. */
  readonly live = input(false);
  /** The swatch alone, without the hex code beside it. */
  readonly compact = input(false);
  readonly changed = output<string>();

  protected readonly id = `cp${nextId++}`;
  protected readonly open = signal(false);
  private readonly shown = computed(() => normalHex(this.value()) ?? normalHex(this.fallback()) ?? '#000000');
  /**
   * The picker's own state. It follows the stored color, but keeps its hue (and saturation) when the color it
   * gave back is the same: a grey has no hue of its own, and the slider would jump back to red.
   */
  protected readonly hsva = linkedSignal<string, Hsva>({
    source: this.shown,
    computation: (hex, previous) => (previous && hsvaToHex(previous.value) === hex ? previous.value : hexToHsva(hex)),
  });
  protected readonly hex = computed(() => hsvaToHex(this.hsva()));
  protected readonly hexText = computed(() => this.hex().toUpperCase());
  /** The color without its transparency (the transparency slider runs from nothing to it). */
  protected readonly solid = computed(() => hsvaToHex({ ...this.hsva(), a: 1 }));
  protected readonly round = Math.round;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly chip = viewChild.required<ElementRef<HTMLButtonElement>>('chip');
  private readonly area = viewChild<ElementRef<HTMLElement>>('area');
  private readonly injector = inject(Injector);
  private dragging = false;
  /** The merchant changed the color in the picker: only then is it sent (opening it alone changes nothing). */
  private dirty = false;

  private readonly pop = viewChild<ElementRef<HTMLElement>>('pop');

  /** A click anywhere else closes the picker (the path crosses the admin's shadow root). */
  private readonly outside = (event: Event) => {
    if (!event.composedPath().includes(this.host)) this.close(false);
  };
  /** The picker stays where it opened: scrolling the page or the settings (or resizing) closes it. */
  private readonly moved = (event: Event) => {
    if (!(event.target instanceof Node && this.pop()?.nativeElement.contains(event.target))) this.close(false);
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.listen(false));
  }

  protected toggle(): void {
    if (this.open()) return this.close(false);
    this.open.set(true);
    this.listen(true);
    afterNextRender(
      () => {
        this.place();
        this.area()?.nativeElement.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** `refocus`: back to the swatch (Escape); a click elsewhere leaves the focus where it went. */
  protected close(refocus: boolean): void {
    if (!this.open()) return;
    this.commit();
    this.open.set(false);
    this.listen(false);
    if (refocus) this.chip().nativeElement.focus();
  }

  private listen(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    document[method]('pointerdown', this.outside, true);
    document[method]('scroll', this.moved, true);
    window[method]('resize', this.moved);
  }

  /**
   * Under the swatch (above it when there is no room below; over it when neither has room), inside the window: the
   * settings column is narrower
   * than the picker. Placed against the window, then corrected by what it measures, in case an ancestor (not the
   * window) is what fixed positions are measured from.
   */
  private place(): void {
    const pop = this.pop()?.nativeElement;
    if (!pop) return;
    const chip = this.chip().nativeElement.getBoundingClientRect();
    const margin = 8;
    const { offsetWidth: w, offsetHeight: h } = pop;
    const left = Math.max(margin, Math.min(chip.left, innerWidth - w - margin));
    const below = chip.bottom + 6;
    const fits = below + h <= innerHeight - margin;
    const above = chip.top - 6 - h;
    // Neither side has room (a short window): as low as it fits, over the swatch if need be.
    const top = fits ? below : above >= margin ? above : Math.max(margin, Math.min(below, innerHeight - h - margin));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    const at = pop.getBoundingClientRect();
    pop.style.left = `${2 * left - at.left}px`;
    pop.style.top = `${2 * top - at.top}px`;
    pop.classList.add('placed');
  }

  /** A typed hex code; one that is not a color puts the current one back. */
  protected typed(event: Event): void {
    const el = event.target as HTMLInputElement;
    const hex = normalHex(el.value);
    if (!hex) {
      el.value = this.hexText();
      return;
    }
    this.hsva.set(hexToHsva(hex));
    this.dirty = true;
    el.value = this.hexText();
    this.commit();
  }

  protected setPart(part: 'h' | 'a', event: Event): void {
    const n = Number((event.target as HTMLInputElement).value);
    this.hsva.update((c) => ({ ...c, [part]: part === 'a' ? n / 100 : n }));
    this.dirty = true;
    if (this.live()) this.commit();
  }

  protected areaDown(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    el.setPointerCapture?.(event.pointerId);
    this.dragging = true;
    this.areaAt(event);
  }

  protected areaMove(event: PointerEvent): void {
    if (this.dragging) this.areaAt(event);
  }

  protected areaUp(event: PointerEvent): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.areaAt(event);
    this.commit();
  }

  /** Left and right: saturation; up and down: brightness. Shift moves ten times as far. */
  protected areaKey(event: KeyboardEvent): void {
    const step = event.shiftKey ? 0.1 : 0.01;
    const by: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const move = by[event.key];
    if (!move) return;
    event.preventDefault();
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    this.hsva.update((c) => ({ ...c, s: clamp(c.s + move[0]), v: clamp(c.v + move[1]) }));
    this.dirty = true;
    this.commit();
  }

  /** Sends the picker's color when the merchant changed it and it differs from the stored one. */
  protected commit(): void {
    const hex = this.hex();
    if (!this.dirty) return;
    this.dirty = false;
    if (hex !== normalHex(this.value())) this.changed.emit(hex);
  }

  private areaAt(event: PointerEvent): void {
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!r.width || !r.height) return;
    const clamp = (x: number) => Math.min(1, Math.max(0, x));
    this.hsva.update((c) => ({ ...c, s: clamp((event.clientX - r.left) / r.width), v: clamp(1 - (event.clientY - r.top) / r.height) }));
    this.dirty = true;
    if (this.live()) this.commit();
  }

}

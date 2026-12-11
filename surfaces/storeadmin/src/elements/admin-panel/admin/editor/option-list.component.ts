import { Component, ElementRef, Injector, afterNextRender, inject, input, output } from '@angular/core';
import { IconComponent } from '../icon.component';
import { nextOption } from './settings';

/**
 * The options of a question, one box each: type to rename, the bin removes one, "Add option" adds one. A change is
 * kept while it is a valid option (not empty, not a repeat); leaving a box with an invalid one puts the last valid
 * words back.
 */
@Component({
  selector: 'sp-option-list',
  imports: [IconComponent],
  template: `
    <fieldset class="option-list">
      <legend class="field-label">{{ label() }}</legend>
      <ol>
        @for (o of value(); track $index; let i = $index) {
          <li>
            <input
              type="text"
              [attr.maxlength]="maxLength()"
              [attr.aria-label]="'Option ' + (i + 1)"
              [value]="o"
              (input)="edit(i, $event)"
              (change)="settle(i, $event)"
              (keydown.enter)="enter(i, $event)"
            />
            <button
              type="button"
              class="icon danger-text"
              [attr.aria-label]="'Remove option ' + (i + 1)"
              [disabled]="value().length <= min()"
              (click)="remove(i)"
            >
              <sp-icon name="delete" [size]="16" />
            </button>
          </li>
        }
      </ol>
      <button type="button" class="link add-option" [disabled]="value().length >= max()" (click)="add()">
        <sp-icon name="plus" [size]="14" /> Add option
      </button>
      <small class="hint">Up to {{ max() }} options, {{ maxLength() }} characters each.</small>
    </fieldset>
  `,
})
export class OptionListComponent {
  readonly label = input.required<string>();
  readonly value = input.required<readonly string[]>();
  readonly min = input(1);
  readonly max = input(10);
  readonly maxLength = input(80);
  readonly changed = output<string[]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The words if they can be option `index`: not empty and not another option's. */
  private valid(index: number, raw: string): string | null {
    const text = raw.trim().slice(0, this.maxLength());
    return text && !this.value().some((o, i) => i !== index && o === text) ? text : null;
  }

  protected edit(index: number, event: Event): void {
    const el = event.target as HTMLInputElement;
    const text = this.valid(index, el.value);
    el.setAttribute('aria-invalid', String(text === null));
    if (text !== null && text !== this.value()[index]) this.changed.emit(this.value().map((o, i) => (i === index ? text : o)));
  }

  protected settle(index: number, event: Event): void {
    const el = event.target as HTMLInputElement;
    el.value = this.valid(index, el.value) ?? this.value()[index];
    el.removeAttribute('aria-invalid');
  }

  /** Enter adds the next option (or moves to it), as in a list. */
  protected enter(index: number, event: Event): void {
    event.preventDefault();
    if (index < this.value().length - 1) this.focus(index + 1);
    else this.add();
  }

  protected add(): void {
    if (this.value().length >= this.max()) return;
    this.changed.emit([...this.value(), nextOption(this.value())]);
    this.focus(this.value().length, true);
  }

  protected remove(index: number): void {
    if (this.value().length <= this.min()) return;
    this.changed.emit(this.value().filter((_, i) => i !== index));
    this.focus(Math.max(0, index - 1));
  }

  /** After the list is drawn again: focus option `index` (and select its words, for a new one). */
  private focus(index: number, select = false): void {
    afterNextRender(
      () => {
        const box = this.host.nativeElement.querySelectorAll<HTMLInputElement>('li input')[index];
        box?.focus();
        if (select) box?.select();
      },
      { injector: this.injector },
    );
  }
}

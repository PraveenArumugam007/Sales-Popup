import { Component, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import type { Block } from '@shared/forms/models/form.models';
import { IconComponent } from '../icon.component';
import { FieldControlComponent } from './field-control.component';
import { applyEdit, nameOf, valueOf, visibleSections, type Field, type FieldContext } from './settings';

/** A change and what it was, so quick changes to one setting are undone together. */
export interface BlockEdit {
  block: Block;
  key: string;
}

/** The settings page of one component: its name, then its sections as expansion panels (several can be open). */
@Component({
  selector: 'sp-component-settings',
  imports: [FieldControlComponent, IconComponent],
  template: `

    <div class="settings-head">
      <button type="button" class="icon" aria-label="Back to the components" (click)="back.emit()"><sp-icon name="back" /></button>
      @if (renaming()) {
        <input
          #name
          class="rename"
          aria-label="Component name"
          maxlength="60"
          [value]="title()"
          (keydown.enter)="rename(name.value)"
          (keydown.escape)="cancelRename()"
          (blur)="rename(name.value)"
        />
      } @else {
        <h2>{{ title() }}</h2>
        <button type="button" class="icon" [attr.aria-label]="'Rename ' + title()" (click)="startRename()"><sp-icon name="edit" /></button>
      }
    </div>
    <div class="sections">
      @for (s of sections(); track s.title) {
        <details class="section" [open]="openTitles().has(s.title)" (toggle)="toggled(s.title, $event)">
          <summary [attr.data-section]="s.title">
            {{ s.title }}
            <sp-icon name="next" [size]="16" />
          </summary>
          @if (openTitles().has(s.title)) {
            <div class="section-fields">
              @for (field of s.fields; track block().id + field.key) {
                <sp-field-control [field]="field" [value]="read(field)" (changed)="edit(field, $event)" />
              }
            </div>
          }
        </details>
      }
    </div>
  `,
})
export class ComponentSettingsComponent {
  readonly block = input.required<Block>();
  readonly context = input.required<FieldContext>();
  readonly changed = output<BlockEdit>();
  readonly back = output<void>();

  protected readonly renaming = signal(false);
  protected readonly title = computed(() => nameOf(this.block()));
  protected readonly sections = computed(() => visibleSections(this.block(), this.context()));
  /**
   * The sections open, by title: several at once, each opening in place. They stay open when another component is
   * picked, so styling several fields alike needs no reopening.
   */
  protected readonly openTitles = signal<ReadonlySet<string>>(new Set());

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Where focus goes once the page has changed, so a keyboard user is not sent back to the top. */
  private focusNext = '';

  constructor() {
    afterRenderEffect(() => {
      this.renaming();
      const target = this.focusNext && this.host.nativeElement.querySelector<HTMLElement>(this.focusNext);
      this.focusNext = '';
      if (target) {
        target.focus();
        if (target instanceof HTMLInputElement) target.select();
      }
    });
  }

  /** The browser opened or closed a section (click, Enter or Space on its title); focus stays on the title. */
  protected toggled(title: string, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open === this.openTitles().has(title)) return;
    this.openTitles.update((titles) => {
      const next = new Set(titles);
      if (open) next.add(title);
      else next.delete(title);
      return next;
    });
  }

  protected startRename(): void {
    this.focusNext = '.rename';
    this.renaming.set(true);
  }

  protected read(field: Field): unknown {
    return valueOf(this.block(), field);
  }

  protected edit(field: Field, value: unknown): void {
    this.changed.emit({ block: applyEdit(this.block(), field, value), key: `${this.block().id}:${field.key}` });
  }

  protected cancelRename(): void {
    this.focusNext = '.settings-head .icon:last-child';
    this.renaming.set(false);
  }

  protected rename(value: string): void {
    if (!this.renaming()) return;
    this.cancelRename();
    const name = value.trim().slice(0, 60);
    const { name: _old, ...rest } = this.block();
    const next = (name && name !== nameOf({ ...rest } as Block) ? { ...rest, name } : rest) as Block;
    if (next.name !== this.block().name) this.changed.emit({ block: next, key: '' });
  }
}

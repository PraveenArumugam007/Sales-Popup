import { Component, computed, input, output } from '@angular/core';
import type { InputField } from '@shared/forms/models/form.models';
import { IconComponent } from '../icon.component';
import { BASIC_TILES, FORM_TILES, tileBlocked, tileField, type PageRules, type Tile } from './settings';

/** What a tile adds: dragged onto the popup, or chosen with a click or the keyboard (added at the end). */
export interface NewComponent {
  kind: Tile['kind'];
  field?: InputField;
  control?: Tile['control'];
}
/** The drag data type, so the popup accepts only tiles. */
export const TILE_DRAG_TYPE = 'application/x-sales-popup-component';

@Component({
  selector: 'sp-component-picker',
  imports: [IconComponent],
  template: `
    <div class="settings-head">
      <button type="button" class="icon" aria-label="Back to the components" (click)="back.emit()"><sp-icon name="back" /></button>
      <h2>Components</h2>
    </div>
    <p class="muted">Drag a component onto the popup, or click it to add it at the end.</p>
    @for (group of groups(); track group.title) {
      <h3 class="tile-group">{{ group.title }}</h3>
      <ul class="tiles">
        @for (tile of group.tiles; track tile.label) {
          <li>
            <button
              type="button"
              class="tile"
              [disabled]="!!tile.blocked"
              [attr.title]="tile.blocked || null"
              [attr.aria-describedby]="tile.blocked ? 'why-' + tile.icon : null"
              [draggable]="!tile.blocked"
              (dragstart)="drag($event, tile)"
              (click)="add(tile)"
            >
              <sp-icon [name]="tile.icon" [size]="28" />
              <span>{{ tile.label }}</span>
            </button>
            @if (tile.blocked) {
              <span class="visually-hidden" [id]="'why-' + tile.icon">{{ tile.blocked }}</span>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class ComponentPickerComponent {
  readonly rules = input.required<PageRules>();
  readonly picked = output<NewComponent>();
  readonly back = output<void>();

  protected readonly groups = computed(() => {
    const rules = this.rules();
    const tiles = (list: readonly Tile[]) => list.map((tile) => ({ ...tile, blocked: tileBlocked(tile, rules) }));
    return [
      { title: 'Basic elements', tiles: tiles(BASIC_TILES) },
      { title: 'Form fields', tiles: tiles(FORM_TILES) },
    ];
  });

  private chosen(tile: Tile): NewComponent {
    const used = this.rules().blocks.flatMap((b) => (b.kind === 'input' ? [b.field] : []));
    const field = tileField(tile, used);
    if (tile.control) return { kind: tile.kind, control: tile.control };
    return field ? { kind: tile.kind, field } : { kind: tile.kind };
  }

  protected add(tile: Tile): void {
    this.picked.emit(this.chosen(tile));
  }

  protected drag(event: DragEvent, tile: Tile): void {
    event.dataTransfer?.setData(TILE_DRAG_TYPE, JSON.stringify(this.chosen(tile)));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }
}

import { Component, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import {
  BLENDS,
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  POPUP_PADDING,
  POPUP_WIDTH,
  RADIUS,
  widthVw,
  channelOf,
  COLUMN_SPLIT,
  columnsProblem,
  hasWheel,
  inkOn,
  isBanner,
  isRequired,
  paintColor,
  isSide,
  pageBlocks,
  skipProblem,
  stepsOf,
  thankYouLook,
  type Block,
  type ConsentChannel,
  type DesignPage,
  type DesignStyle,
  type FormDefinition,
  type FormDesign,
  type ImageSide,
  type InputField,
  type PageLook,
} from '@shared/forms/models/form.models';
import { createBlocks, newId } from '@shared/forms/templates/blocks';
import type { BlockActionEvent, BlockResize, BlockText } from '@common/storefront-view/form-view.element';
import { FontFieldComponent } from '../assets/font-field.component';
import { ImageFieldComponent } from '../assets/image-field.component';
import { ColorInputComponent } from '../editor/color-input.component';
import { FieldControlComponent } from '../editor/field-control.component';
import { ComponentPickerComponent, type NewComponent } from '../editor/component-picker.component';
import { ComponentSettingsComponent, type BlockEdit } from '../editor/component-settings.component';
import { EditHistory } from '../editor/history';
import { PageTabsComponent, type OpenTab, type StepRename } from '../editor/page-tabs.component';
import { MAX_BLOCKS, blockText, canDuplicate, iconOf, nameOf, type FieldContext, type PageRules, type PaintValue } from '../editor/settings';
import { hasColumnElements, isMedia, sideLayoutOf, sideSettings, withSideLayout, type SideLayout } from '../editor/layout';
import { copyPair, movePair, movePairTo, outsidePairs, pairOf, removePair } from '@shared/forms/columns';
import { SUBSCRIBE_NAME, addStepPage, duplicateStepPage, moveStepPage, removeStepPage, renameStep, stepPages } from '@shared/forms/steps';
import { FormPreviewComponent, type FormPage } from '../form-preview.component';
import { IconComponent } from '../icon.component';
import { fromLocalInput } from './dates';

/** A popup style setting (the component settings are in `editor/settings.ts`). */
type Field = {
  key: string;
  label: string;
  type: 'number' | 'color' | 'paint' | 'image' | 'range' | 'check' | 'date' | 'select' | 'corners' | 'sides' | 'font';
  /** Paint: it has the Image tile (the page's image as its background). */
  imageKey?: string;
  options?: [string, string][];
  min?: number;
  max?: number;
  unit?: string;
  /** Shown only then. */
  when?: (style: DesignStyle) => boolean;
};

/** A row of the component list. */
type ListRow =
  | { type: 'block'; key: string; block: Block; index: number; depth: number; hidden: boolean }
  | { type: 'form'; key: string; depth: number }
  | { type: 'side'; key: string; index: number; depth: number; text: string };

/** The width of the side-image templates (650px of a 1366px screen), wide enough for two columns. */
const SIDE_WIDTH_VW = Math.round((650 / 1366) * 100);

const isBackground = (s: DesignStyle) => !!s.imageUrl && s.imageSide === 'background';

/**
 * Each page has these of its own: the background (color, gradient or transparent; no image tile here), then its one
 * image with where it goes (top, bottom, left, right or the background) and how, then Padding.
 */
const PAGE_FIELDS: Field[] = [
  { key: 'background', label: 'Background', type: 'paint' },
  { key: 'imageUrl', label: 'Image', type: 'image' },
  {
    key: 'imageSide',
    label: 'Image position',
    type: 'select',
    options: [
      ['top', 'Top'],
      ['bottom', 'Bottom'],
      ['left', 'Left'],
      ['right', 'Right'],
      ['background', 'Background'],
    ],
    when: (s) => !!s.imageUrl,
  },
  {
    key: 'imageWidth',
    label: 'Image width',
    type: 'range',
    min: IMAGE_WIDTH.min,
    max: IMAGE_WIDTH.max,
    unit: '%',
    when: (s) => !!s.imageUrl && isSide(s.imageSide),
  },
  {
    key: 'imageHeight',
    label: 'Image height',
    type: 'range',
    min: IMAGE_HEIGHT.min,
    max: IMAGE_HEIGHT.max,
    unit: 'px',
    when: (s) => !!s.imageUrl && isBanner(s.imageSide),
  },
  {
    key: 'backgroundFit',
    label: 'Background style',
    type: 'select',
    options: [
      ['fill', 'Fill'],
      ['fit', 'Fit'],
    ],
    when: isBackground,
  },
  {
    key: 'backgroundPosition',
    label: 'Background alignment',
    type: 'select',
    options: [
      ['center', 'Center'],
      ['top', 'Top'],
      ['right', 'Right'],
      ['bottom', 'Bottom'],
      ['left', 'Left'],
    ],
    when: isBackground,
  },
  {
    key: 'backgroundBlend',
    label: 'Background blend',
    type: 'select',
    options: BLENDS.map((b) => [b, (b[0].toUpperCase() + b.slice(1)).replace('-', ' ')]),
    when: isBackground,
  },
  { key: 'padding', label: 'Padding', type: 'sides', min: POPUP_PADDING.min, max: POPUP_PADDING.max, unit: 'px' },
];
const PAGE_KEYS: ReadonlySet<string> = new Set(PAGE_FIELDS.map((f) => f.key));

/** Where and how big the popup is. Shared by both pages. */
const BOX_FIELDS: Field[] = [
  {
    key: 'position',
    label: 'Position',
    type: 'select',
    options: [
      ['center', 'Center'],
      ['top-left', 'Top left corner'],
      ['top-right', 'Top right corner'],
      ['bottom-left', 'Bottom left corner'],
      ['bottom-right', 'Bottom right corner'],
    ],
  },
  { key: 'width', label: 'Width', type: 'range', min: POPUP_WIDTH.min, max: POPUP_WIDTH.max, unit: 'vw' },
  { key: 'radius', label: 'Corner radius (px)', type: 'number', min: RADIUS.min, max: RADIUS.max, when: (s) => !s.cornerRadii },
  { key: 'eachCorner', label: 'Set each corner separately', type: 'check' },
  { key: 'cornerRadii', label: 'Corner radius (px)', type: 'corners', min: RADIUS.min, max: RADIUS.max, when: (s) => !!s.cornerRadii },
  { key: 'frameOn', label: 'Decorative inner border', type: 'check' },
  { key: 'frame', label: 'Inner border color', type: 'color', when: (s) => !!s.frame },
  { key: 'backArrow', label: 'Back arrow on later steps', type: 'check' },
  { key: 'font', label: 'Font', type: 'font' },
];

/** The name of a page in the editor; a Spin to Win form's thank-you page is its winning page. */
export const pageLabel = (page: DesignPage, spin: boolean): string =>
  page === 'losing' ? 'Losing page' : page === 'thankYou' ? (spin ? 'Winning page' : 'Thank you page') : 'Subscribe page';

/**
 * The Design step, laid out as in "Components & Form Fields": the components of the page (or the settings of
 * the chosen one) on the left, the popup on the right with its page tabs, undo and redo and the device tabs.
 */
@Component({
  selector: 'sp-design-step',
  imports: [FormPreviewComponent, FontFieldComponent, ImageFieldComponent, ColorInputComponent, ComponentPickerComponent, ComponentSettingsComponent, FieldControlComponent, IconComponent, PageTabsComponent],
  host: { '(keydown)': 'shortcut($event)' },
  template: `
    <div class="builder">
      <aside class="panel editor-panel" aria-label="Editor">
        @if (selected(); as block) {
          <sp-component-settings [block]="block" [context]="context()" (changed)="editBlock($event)" (back)="deselect()" />
        } @else if (adding()) {
          <sp-component-picker [rules]="rules()" (picked)="add($event)" (back)="closePicker()" />
        } @else {
          <div class="segmented panel-tabs" role="group" aria-label="Panel">
            <button type="button" [attr.aria-pressed]="tab() === 'components'" (click)="tab.set('components')">Components</button>
            <button type="button" [attr.aria-pressed]="tab() === 'style'" (click)="tab.set('style')">Styles</button>
          </div>
          @if (tab() === 'components') {
            <div class="list-head">
              <h2 id="list-title">Components</h2>
              <span class="count" [title]="'Up to ' + max + ' on this popup'">{{ blocks().length }} / {{ max }}</span>
            </div>
            @if (listed().length) {
              <ol class="component-list" aria-labelledby="list-title" aria-describedby="reorder-hint">
                @for (row of tree(); track row.key) {
                  @if (row.type === 'form') {
                    <li class="group-row" [style.--depth]="row.depth"
                      [class.nested]="row.depth > 0">
                      <button type="button" class="group-toggle" [attr.aria-expanded]="!collapsed().has(row.key)" (click)="toggleGroup(row.key)">
                        <sp-icon name="chevron" [size]="14" />
                        Form
                      </button>
                    </li>
                  } @else if (row.type === 'side') {
                    <li
                      class="group-row side"
                      [style.--depth]="row.depth"
                      [class.nested]="row.depth > 0"
                      [class.over-after]="over()?.index === row.index"
                      (dragover)="dragOver($event, row.index, true)"
                      (drop)="dropAt($event)"
                    >
                      <span class="group-label">{{ row.text }}</span>
                    </li>
                  } @else if (!row.hidden) {
                    @let block = row.block;
                    @let i = row.index;
                    <li
                      draggable="true"
                      [style.--depth]="row.depth"
                      [class.nested]="row.depth > 0"
                      [class.recent]="recent() === block.id"
                      [class.dragging]="dragIndex() === i"
                      [class.over-before]="over()?.index === i && !over()?.after"
                      [class.over-after]="over()?.index === i && over()?.after"
                      (dragstart)="dragStart($event, i)"
                      (dragover)="dragOver($event, i)"
                      (drop)="dropAt($event)"
                      (dragend)="dragEnd()"
                    >
                      <span class="grip" aria-hidden="true"><sp-icon name="grip" [size]="14" /></span>
                      <span class="kind" aria-hidden="true"><sp-icon [name]="icon(block)" [size]="16" /></span>
                      <button
                        type="button"
                        class="block-name"
                        [attr.data-block]="block.id"
                        (click)="select(block.id)"
                        (keydown.alt.arrowup)="keyMove($event, i, -1)"
                        (keydown.alt.arrowdown)="keyMove($event, i, 1)"
                      >
                        {{ name(block) }}
                      </button>
                      <span class="row-actions">
                        <button
                          type="button"
                          class="icon"
                          [attr.aria-label]="'Duplicate ' + name(block)"
                          title="Duplicate"
                          [disabled]="!duplicable(block)"
                          (click)="duplicateRow(block.id)"
                        >
                          <sp-icon name="duplicate" [size]="15" />
                        </button>
                        <button type="button" class="icon" [attr.aria-label]="'Delete ' + name(block)" title="Delete" (click)="deleteRow(block.id)">
                          <sp-icon name="delete" [size]="15" />
                        </button>
                      </span>
                    </li>
                  }
                }
              </ol>
              <p id="reorder-hint" class="muted small">Drag to change the order, or use Alt + Up / Down.</p>
            } @else {
              <p class="muted">This page is empty.</p>
            }
            <button type="button" class="primary add-component" [disabled]="blocks().length >= max" (click)="openPicker()">
              <sp-icon name="plus" [size]="16" />
              Add component
            </button>
          } @else {
            @if (page() === 'subscribe') {
              <details open class="layout-group">
                <summary>Layout</summary>
                <div class="layout-tiles" role="group" aria-label="Arrangement">
                  @for (tile of layoutTiles; track tile) {
                    <button
                      type="button"
                      class="layout-tile"
                      [attr.aria-pressed]="side() === tile"
                      [disabled]="tile !== 'stacked' && side() !== tile && !canSide()"
                      (click)="setLayout(tile)"
                    >
                      <span [class]="'layout-pic ' + tile" aria-hidden="true"><b></b><i></i></span>
                      {{ tile === 'stacked' ? 'Stacked' : mediaName() + (tile === 'media-left' ? ' left' : ' right') }}
                    </button>
                  }
                </div>
                @if (sideBlocked()) {
                  <small class="hint">{{ sideBlocked() }}</small>
                } @else if (side() === 'stacked' && !hasMedia()) {
                  <small class="hint">No image yet? Picking a side adds an empty image there for you, and widens a narrow popup so both columns fit.</small>
                }
                @if (sideCols(); as c) {
                  <label>
                    Left side width
                    <span class="slider">
                      <input type="range" [min]="split.min" [max]="split.max" [value]="c.split ?? split.default" (input)="editSide('split', $event)" />
                      <output>{{ c.split ?? split.default }}%</output>
                    </span>
                  </label>
                  <div class="color-row">
                    <span class="field-label" aria-hidden="true">Left side color</span>
                    <sp-color-input label="Left side color" [value]="c.background ?? '#f3f4f6'" (changed)="editSide('background', $event)" />
                  </div>
                  @if (c.background) {
                    <button type="button" class="link-button" (click)="clearSideColor()">Remove the color</button>
                  }
                  <label>
                    Vertical alignment
                    <select (change)="editSide('valign', $event)">
                      <option value="top" [selected]="c.valign === 'top'">Top</option>
                      <option value="middle" [selected]="c.valign !== 'top'">Middle</option>
                    </select>
                  </label>
                  <label>
                    On phones
                    <select (change)="editSide('mobile', $event)">
                      <option value="stack" [selected]="!c.mobile || c.mobile === 'stack'">One under the other</option>
                      <option value="hide-first" [selected]="c.mobile === 'hide-first'">Hide the left side</option>
                      <option value="hide-second" [selected]="c.mobile === 'hide-second'">Hide the right side</option>
                    </select>
                  </label>
                }
              </details>
            }
            @for (group of styleGroups(); track group.key) {
              <details open>
                <summary>{{ group.title }}</summary>
                @for (field of group.fields; track field.id) {
                  @let value = styleValue(field.key);
                  @if (field.type === 'image') {
                    <sp-image-field [label]="field.label" [value]="value ?? ''" (picked)="setImage($event)" />
                  } @else if (field.type === 'font') {
                    <sp-font-field [label]="field.label" [value]="value" noneLabel="Store font" [text]="popupText()" (picked)="setStyle(field, $event)" />
                  } @else if (field.type === 'check') {
                    <label class="check"><input type="checkbox" [checked]="value" (change)="editStyle(field, $event)" />{{ field.label }}</label>
                  } @else if (field.type === 'paint') {
                    <sp-field-control [field]="$any(field)" [value]="pageBackground()" (changed)="setPageBackground($any($event))" />
                  } @else if (field.type === 'color') {
                    <div class="color-row">
                      <span class="field-label" aria-hidden="true">{{ field.label }}</span>
                      <sp-color-input [label]="field.label" [value]="value" (changed)="setStyle(field, $event)" />
                    </div>
                  } @else if (field.type === 'sides') {
                    <sp-field-control [field]="$any(field)" [value]="value" (changed)="setStyle(field, $event)" />
                  } @else if (field.type === 'corners') {
                    <fieldset class="corners">
                      <legend>{{ field.label }}</legend>
                      @for (corner of corners; track corner.index) {
                        <label>
                          {{ corner.label }}
                          <input type="number" [value]="value[corner.index]" [min]="field.min" [max]="field.max" (change)="editCorner(field, corner.index, $event)" />
                        </label>
                      }
                    </fieldset>
                  } @else {
                    <label>
                      {{ field.label }}
                      @if (field.type === 'select') {
                        <select (change)="editStyle(field, $event)">
                          @for (option of field.options; track option[0]) {
                            <option [value]="option[0]" [selected]="option[0] === value">{{ option[1] }}</option>
                          }
                        </select>
                      } @else if (field.type === 'range') {
                        <span class="slider">
                          <input type="range" [min]="field.min" [max]="field.max" [value]="value" (input)="editStyle(field, $event)" />
                          <output>{{ value }}{{ field.unit }}</output>
                        </span>
                      } @else {
                        <input [type]="field.type" [value]="value" [attr.min]="field.min" [attr.max]="field.max" (change)="editStyle(field, $event)" />
                      }
                    </label>
                  }
                }
              </details>
            }
          }
        }
      </aside>
      <section class="canvas" aria-label="Popup">
        <sp-form-preview
          [definition]="definition()"
          [page]="page()"
          [selectedId]="selectedId()"
          [editable]="true"
          [live]="true"
          [canDuplicate]="selectedCanDuplicate()"
          [step]="shownStep()"
          (blockSelect)="select($event)"
          (blockResize)="resize($event)"
          (blockAction)="act($event)"
          (blockText)="typed($event)"
          (componentDrop)="add($event, $event.index)"
        >
          @if (definition().type === 'newsletter') {
            <sp-page-tabs
              [pages]="pages()"
              [open]="openTab()"
              [canSteps]="true"
              [thankYouName]="spin() ? 'Winning page' : 'Thank you page'"
              [hasLosing]="spin()"
              [full]="definition().design.subscribe.length + 3 > max"
              (show)="openPage($event.page, $event.step)"
              (add)="addStep($event)"
              (rename)="renamePage($event)"
              (delete)="deleteStep($event)"
              (duplicate)="duplicateStep($event)"
              (move)="moveStep($event.from, $event.to)"
            />
          }
          <button type="button" class="icon" aria-label="Undo" title="Undo (Ctrl+Z)" [disabled]="!canUndo()" (click)="undo()"><sp-icon name="undo" /></button>
          <button type="button" class="icon" aria-label="Redo" title="Redo (Ctrl+Y)" [disabled]="!canRedo()" (click)="redo()"><sp-icon name="redo" /></button>
        </sp-form-preview>
      </section>
    </div>
  `,
})
export class DesignStepComponent {
  protected readonly corners = [
    { index: 0, label: 'Top left' },
    { index: 1, label: 'Top right' },
    { index: 3, label: 'Bottom left' },
    { index: 2, label: 'Bottom right' },
  ];
  protected readonly max = MAX_BLOCKS;
  readonly definition = input.required<FormDefinition>();
  readonly changed = output<Partial<FormDefinition>>();

  protected readonly page = signal<FormPage>('subscribe');
  /** A Spin to Win form: its thank-you page is the winning page, and it has a losing page. */
  protected readonly spin = computed(() => hasWheel(this.definition().design));
  protected readonly tab = signal<'components' | 'style'>('components');
  protected readonly adding = signal(false);
  protected readonly selectedId = signal<string | null>(null);
  /** The open page as it looks: what the background settings show. */
  protected readonly look = computed(() => {
    const { style, thankYouBackground, losingBackground } = this.definition().design;
    const page = this.page();
    return page === 'thankYou' ? thankYouLook(style, thankYouBackground) : page === 'losing' ? thankYouLook(style, losingBackground) : style;
  });
  protected readonly styleGroups = computed(() => {
    const look = this.look();
    const page = this.page();
    // The id has the page in it: switching pages ends an upload that was meant for the other one.
    const shown = (fields: Field[]) => fields.filter((f) => !f.when || f.when(look)).map((f) => ({ ...f, id: `${page}:${f.key}:${f.max ?? ''}` }));
    const pageName = pageLabel(page, this.spin());
    return [
      { key: 'page', title: this.definition().type === 'newsletter' ? `${pageName} design` : 'Design', fields: shown(PAGE_FIELDS) },
      { key: 'box', title: 'Popup settings', fields: shown(BOX_FIELDS) },
    ];
  });
  protected readonly blocks = computed(() => pageBlocks(this.definition().design, this.page()));
  /** The words drawn in the popup's font: of every page, but the components with a font of their own. */
  protected readonly popupText = computed(() => {
    const { subscribe, thankYou, losing } = this.definition().design;
    return [...subscribe, ...thankYou, ...(losing ?? [])]
      .filter((b) => !b.font)
      .map(blockText)
      .join(' ');
  });
  protected readonly selected = computed(() => this.blocks().find((b) => b.id === this.selectedId()) ?? null);
  private readonly usedFields = computed(() => this.blocks().flatMap((b): InputField[] => (b.kind === 'input' ? [b.field] : [])));
  protected readonly rules = computed<PageRules>(() => ({
    type: this.definition().type,
    page: this.page(),
    blocks: this.blocks(),
    stepBlocks: this.listed(),
    hasWheel: this.spin(),
  }));
  /** Only a newsletter's subscribe page can be split into steps. */
  protected readonly canSteps = computed(() => this.page() === 'subscribe' && this.definition().type === 'newsletter');
  /** The step pages and the subscribe page, as tabs. */
  protected readonly pages = computed(() => stepPages(this.definition().design));
  private readonly stepIndex = signal(0);
  /** The step of the selected component, else the one picked. */
  protected readonly shownStep = computed(() => {
    if (this.page() !== 'subscribe') return 0;
    const pages = this.pages();
    const at = this.blocks().findIndex((b) => b.id === this.selectedId());
    const withSelected = at >= 0 ? pages.findIndex((p) => at >= p.start && at < p.end) : -1;
    return withSelected >= 0 ? withSelected : Math.min(this.stepIndex(), pages.length - 1);
  });
  protected readonly openTab = computed<OpenTab>(() => ({ page: this.page(), step: this.shownStep() }));
  /** Where the components of the open tab are in the page's list (end not included). */
  protected readonly range = computed(() => {
    const blocks = this.blocks();
    if (this.page() !== 'subscribe') return { start: 0, end: blocks.length };
    const { start, end } = this.pages()[this.shownStep()];
    return { start, end };
  });
  protected readonly listed = computed(() => this.blocks().slice(this.range().start, this.range().end));
  /**
   * The list as a tree. The markers of a side-by-side layout are not components: they show as "Left side" and
   * "Right side" with what is on each side under them. A Two columns component is a row of its own, with "Column 1"
   * and "Column 2" under it and their components under those. A run of form fields, with the buttons after it, sits
   * under a "Form" group that can be folded. Only how the list looks: the order is the page's.
   */
  protected readonly tree = computed((): ListRow[] => {
    const rows: ListRow[] = [];
    const start = this.range().start;
    const collapsed = this.collapsed();
    /** How deep the components of the open column are. */
    let side = 0;
    let element = false;
    let form = '';
    this.listed().forEach((block, n) => {
      const index = start + n;
      if (block.kind === 'column') {
        form = '';
        if (block.role === 'start') element = !!block.element;
        if (block.role === 'end') {
          side = 0;
          return;
        }
        if (element) {
          if (block.role === 'start') rows.push({ type: 'block', key: block.id, block, index, depth: 0, hidden: false });
          rows.push({ type: 'side', key: `${block.id}:col`, index, depth: 1, text: block.role === 'start' ? 'Column 1' : 'Column 2' });
          side = 2;
        } else {
          rows.push({ type: 'side', key: block.id, index, depth: 0, text: block.role === 'start' ? 'Left side' : 'Right side' });
          side = 1;
        }
        return;
      }
      const field = block.kind === 'input' || block.kind === 'consent' || block.kind === 'choice';
      if (field && !form) {
        form = block.id;
        rows.push({ type: 'form', key: `form:${block.id}`, depth: side });
      } else if (!field && !(form && (block.kind === 'button' || block.kind === 'nothanks'))) form = '';
      const depth = side + (form ? 1 : 0);
      rows.push({ type: 'block', key: block.id, block, index, depth, hidden: !!form && collapsed.has(`form:${form}`) });
    });
    return rows;
  });
  /** Folded Form groups. */
  protected readonly collapsed = signal<ReadonlySet<string>>(new Set());
  /** The component whose settings were open last: marked in the list on the way back. */
  protected readonly recent = signal<string | null>(null);
  protected toggleGroup(key: string): void {
    this.collapsed.update((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }
  protected readonly split = COLUMN_SPLIT;
  /** The open step's layout. */
  protected readonly side = computed(() => sideLayoutOf(this.listed()));
  protected readonly sideCols = computed(() => sideSettings(this.listed()));
  protected readonly mediaName = computed(() => (this.listed().some((b) => b.kind === 'wheel') ? 'Wheel' : 'Image'));
  protected readonly layoutTiles: readonly SideLayout[] = ['stacked', 'media-left', 'media-right'];
  protected readonly hasMedia = computed(() => this.listed().some(isMedia));
  /** Why the image cannot go beside the content, or '' when it can. Without an image, one is added (one block more). */
  protected readonly sideBlocked = computed(() => {
    if (this.side() !== 'stacked') return '';
    if (hasColumnElements(this.listed())) return "Remove the Two columns components first: they can't go inside a side.";
    const more = this.hasMedia() ? 3 : 4;
    return this.blocks().length + more > MAX_BLOCKS ? 'This popup is full: remove a component to put an image beside the rest.' : '';
  });
  protected readonly canSide = computed(() => !this.sideBlocked());
  protected readonly icon = iconOf;
  protected readonly pageName = computed(() => (this.page() === 'subscribe' ? this.pages()[this.shownStep()].name : pageLabel(this.page(), this.spin())));
  protected readonly context = computed<FieldContext>(() => ({
    usedFields: this.usedFields(),
    canSubmit: this.canSteps(),
    inSteps: this.canSteps() && this.pages().length > 1,
    usedChannels: this.usedChannels(),
    stepRequired: this.selectedStep().some(isRequired),
    stepSkips: this.selectedStep().some((b) => b.kind === 'button' && b.action === 'skip'),
    ink: inkOn(paintColor(this.look().background, '#ffffff')),
  }));
  /** The step the selected component is on (the whole page when it has no steps). */
  private readonly selectedStep = computed(() => {
    const id = this.selectedId();
    return stepsOf(this.blocks()).find((step) => step.some((b) => b.id === id)) ?? [];
  });
  private readonly usedChannels = computed(() => this.blocks().flatMap((b): ConsentChannel[] => (b.kind === 'consent' ? [channelOf(b)] : [])));
  protected readonly selectedCanDuplicate = computed(() => {
    const block = this.selected();
    return !!block && canDuplicate(block, this.blocks());
  });

  private readonly history = new EditHistory<FormDesign>();
  /** Changes whenever the history does, so the buttons update. */
  private readonly historyVersion = signal(0);
  protected readonly canUndo = computed(() => (this.historyVersion(), this.history.canUndo));
  protected readonly canRedo = computed(() => (this.historyVersion(), this.history.canRedo));

  protected readonly dragIndex = signal<number | null>(null);
  protected readonly over = signal<{ index: number; after: boolean } | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Where focus goes after the panel changes, so a keyboard user keeps their place. */
  private focusNext = '';

  constructor() {
    afterRenderEffect(() => {
      this.selectedId();
      this.adding();
      this.blocks();
      const target = this.focusNext && this.host.nativeElement.querySelector<HTMLElement>(this.focusNext);
      if (target) {
        this.focusNext = '';
        target.focus();
      }
    });
  }

  protected name(block: Block): string {
    return nameOf(block);
  }

  /** A new step page before the subscribe page, with a heading and a Continue button to start from; it opens. */
  protected addStep(name: string): void {
    const subscribe = this.definition().design.subscribe;
    const next = addStepPage(subscribe, name);
    if (!next || next.length > MAX_BLOCKS) return;
    this.commit({ ...this.definition().design, subscribe: next }, '');
    // The new list, not `pages()`: the definition comes back in with the next change detection.
    this.openPage('subscribe', stepPages({ subscribe: next }).length - 2);
  }

  protected renamePage({ breakId, name }: StepRename): void {
    const { design } = this.definition();
    if (breakId) this.commit({ ...design, subscribe: renameStep(design.subscribe, breakId, name) }, '');
    else {
      // The usual name is kept as no name.
      const { subscribeName: _old, ...rest } = design;
      this.commit(name === SUBSCRIBE_NAME ? rest : { ...rest, subscribeName: name }, '');
    }
  }

  /** Deletes a step page with its components; the subscribe page opens. */
  protected deleteStep(breakId: string): void {
    const { design } = this.definition();
    const next = removeStepPage(design.subscribe, breakId);
    this.commit({ ...design, subscribe: next }, '');
    this.openPage('subscribe', stepPages({ subscribe: next }).length - 1);
  }

  /** A copy of a step page, after it; the copy opens. */
  protected duplicateStep(breakId: string): void {
    const { design } = this.definition();
    const at = this.pages().findIndex((p) => p.breakId === breakId);
    const next = duplicateStepPage(design.subscribe, breakId);
    if (!next || next.length > MAX_BLOCKS) return;
    this.commit({ ...design, subscribe: next }, '');
    this.openPage('subscribe', at + 1);
  }

  /** Step pages change places; the moved one stays open. */
  protected moveStep(from: number, to: number): void {
    const { design } = this.definition();
    this.commit({ ...design, subscribe: moveStepPage(design.subscribe, from, to) }, '');
    this.openPage('subscribe', to);
  }

  protected openPage(page: FormPage, step = 0): void {
    this.stepIndex.set(step);
    this.page.set(page);
    this.selectedId.set(null);
    this.recent.set(null);
    this.adding.set(false);
  }

  protected select(id: string): void {
    this.adding.set(false);
    this.selectedId.set(id);
    this.focusNext = '.settings-head .icon';
  }

  protected deselect(): void {
    const id = this.selectedId();
    this.selectedId.set(null);
    this.recent.set(id);
    this.tab.set('components');
    if (id) this.focusNext = `[data-block="${CSS.escape(id)}"]`;
  }

  protected duplicable(block: Block): boolean {
    return canDuplicate(block, this.blocks());
  }

  /** From the list: a copy right after it; the list stays open. */
  protected duplicateRow(id: string): void {
    const blocks = this.blocks();
    const index = blocks.findIndex((b) => b.id === id);
    if (index < 0 || !canDuplicate(blocks[index], blocks)) return;
    const copied = this.duplicated(blocks, index);
    if (!copied) return;
    this.set(copied.blocks);
    this.focusNext = `[data-block="${CSS.escape(copied.id)}"]`;
  }

  /** The list with a copy of the component at `index` after it (a Two columns component with what is in it). */
  private duplicated(blocks: readonly Block[], index: number): { blocks: Block[]; id: string } | null {
    const block = blocks[index];
    const pair = block.kind === 'column' && block.element ? pairOf(blocks, block.id) : null;
    if (pair) {
      const next = copyPair(blocks, block.id, newId);
      return next ? { blocks: next, id: next[pair.end + 1].id } : null;
    }
    if (block.kind === 'column') return null;
    const copy = { ...block, id: newId() };
    return { blocks: [...blocks.slice(0, index + 1), copy, ...blocks.slice(index + 1)], id: copy.id };
  }

  /**
   * The list without the component at `index`. A Two columns component goes with what is in it; the markers of a
   * Layout pair go together and what was on its sides stays, full width (the Layout is changed in Styles).
   */
  private without(blocks: readonly Block[], index: number): Block[] {
    const block = blocks[index];
    if (block.kind !== 'column') return blocks.filter((_, i) => i !== index);
    const pair = pairOf(blocks, block.id);
    if (!pair) return blocks.filter((_, i) => i !== index);
    if (pair.element) return removePair(blocks, block.id);
    return blocks.filter((_, i) => i !== pair.start && i !== pair.next && i !== pair.end);
  }

  /** From the list; Undo brings it back. */
  protected deleteRow(id: string): void {
    const blocks = this.blocks();
    const index = blocks.findIndex((b) => b.id === id);
    if (index < 0) return;
    const next = this.without(blocks, index);
    this.set(next);
    // The row that is now where the deleted one was, else the one before it.
    const kept = new Set(next.map((b) => b.id));
    const isRow = (b: Block | undefined) => !!b && kept.has(b.id) && b.kind !== 'step' && (b.kind !== 'column' || (b.role === 'start' && !!b.element));
    const after = blocks.slice(index + 1).find((b) => kept.has(b.id) && (b.kind !== 'column' || isRow(b)));
    const near = isRow(after) ? after : blocks.slice(0, index).reverse().find(isRow);
    this.focusNext = near ? `[data-block="${CSS.escape(near.id)}"]` : '.add-component';
  }

  /** The Layout setting of the open step. */
  protected setLayout(layout: SideLayout): void {
    if (layout !== 'stacked' && this.sideBlocked()) return;
    const blocks = this.blocks();
    const { start, end } = this.range();
    // No image yet: an empty one goes on the chosen side, ready to be uploaded.
    const step = withSideLayout(blocks.slice(start, end), layout, () => createBlocks('image', [])[0]);
    if (layout !== 'stacked' && blocks.length - (end - start) + step.length > MAX_BLOCKS) return;
    const next = [...blocks.slice(0, start), ...step, ...blocks.slice(end)];
    const { design } = this.definition();
    // Below about 560px two columns stack, so a narrow popup is widened to what side-image templates use.
    if (layout === 'stacked' || widthVw(design.style.width) >= SIDE_WIDTH_VW) return this.set(next);
    this.commit({ ...design, [this.page()]: next, style: { ...design.style, width: SIDE_WIDTH_VW } }, '');
  }

  /** A setting of the open step's sides, kept on its first marker. */
  protected editSide(key: 'split' | 'background' | 'valign' | 'mobile', event: Event | string): void {
    const c = this.sideCols();
    if (!c) return;
    const raw = typeof event === 'string' ? event : (event.target as HTMLInputElement).value;
    const value = key === 'split' ? Math.min(COLUMN_SPLIT.max, Math.max(COLUMN_SPLIT.min, Math.round(Number(raw)))) : raw;
    this.set(
      this.blocks().map((b) => (b.id === c.id ? ({ ...b, [key]: value } as Block) : b)),
      `side:${key}`,
    );
  }

  protected clearSideColor(): void {
    const c = this.sideCols();
    if (!c) return;
    const { background: _gone, ...rest } = c;
    this.set(this.blocks().map((b) => (b.id === c.id ? rest : b)));
  }

  protected openPicker(): void {
    this.adding.set(true);
    this.focusNext = '.settings-head .icon';
  }

  protected closePicker(): void {
    this.adding.set(false);
    this.focusNext = '.add-component';
  }

  /** From the picker (at the end) or dropped on the popup (where it was dropped). Its settings open. */
  protected add(tile: NewComponent, at?: number): void {
    const blocks = this.blocks();
    if (blocks.length >= MAX_BLOCKS) return;
    const end = this.range().end;
    let index = at === undefined || at < 0 ? end : at;
    // Two columns never go inside other columns: dropped in one, they go just after it.
    if (tile.kind === 'column') index = outsidePairs(blocks, index);
    let added = createBlocks(tile.kind, this.usedFields(), tile.field, tile.control);
    if (blocks.length + added.length > MAX_BLOCKS) return;
    // A second consent box asks for the other channel.
    added = added.map((b) =>
      b.kind === 'consent' && this.usedChannels().includes('email') ? { ...b, channel: 'sms', label: 'I agree to receive SMS marketing messages.' } : b,
    );
    const insert = (i: number) => [...blocks.slice(0, i), ...added, ...blocks.slice(i)];
    const subscribe = this.page() === 'subscribe';
    let next = insert(index);
    // What cannot go where it was dropped (the wheel or the step progress in a column) goes at the end of the step.
    if (columnsProblem(next, subscribe)) next = insert(end);
    if (columnsProblem(next, subscribe)) return;
    this.set(next);
    this.select(added[0].id);
  }

  /** The tools beside the selected component in the preview. */
  protected act({ id, action }: BlockActionEvent): void {
    const blocks = this.blocks();
    const index = blocks.findIndex((b) => b.id === id);
    if (index < 0) return;
    if (action === 'delete') {
      this.set(this.without(blocks, index));
      this.selectedId.set(null);
    } else if (action === 'duplicate') {
      if (!canDuplicate(blocks[index], blocks)) return;
      const copied = this.duplicated(blocks, index);
      if (!copied) return;
      this.set(copied.blocks);
      this.selectedId.set(copied.id);
    } else {
      // Within its step: a step break is moved in the list.
      const to = index + (action === 'up' ? -1 : 1);
      if (blocks[to]?.kind !== 'step') this.move(index, to);
    }
  }

  /** The Two columns component that starts at `index`, if one does. */
  private elementAt(blocks: readonly Block[], index: number): string | null {
    const b = blocks[index];
    return b?.kind === 'column' && b.role === 'start' && b.element ? b.id : null;
  }

  /**
   * Within the open tab, one place up or down: a component moves to another step by deleting and adding it there.
   * A Two columns component moves whole, over its neighbour; a component steps into or out of a column at its edges.
   */
  private move(from: number, to: number): void {
    const blocks = this.blocks();
    const { start, end } = this.range();
    if (from === to || to < start || to >= end) return;
    const element = this.elementAt(blocks, from);
    let next: Block[] | null;
    if (element) next = movePair(blocks, element, to < from ? -1 : 1);
    else if (blocks[from].kind === 'column') return;
    else {
      next = [...blocks];
      const [block] = next.splice(from, 1);
      next.splice(to, 0, block);
    }
    // The column markers keep their order, and what cannot be in a column stays out of it.
    if (next && !columnsProblem(next, this.page() === 'subscribe')) this.set(next);
  }

  protected keyMove(event: Event, index: number, by: number): void {
    event.preventDefault();
    const id = this.blocks()[index]?.id;
    this.move(index, index + by);
    if (id) this.focusNext = `[data-block="${CSS.escape(id)}"]`;
  }

  protected dragStart(event: DragEvent, index: number): void {
    this.dragIndex.set(index);
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  /** `toTop`: over the "Left side" or "Right side" heading, which puts it first on that side. */
  protected dragOver(event: DragEvent, index: number, toTop = false): void {
    if (this.dragIndex() === null) return;
    event.preventDefault();
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const after = toTop || event.clientY > r.top + r.height / 2;
    const now = this.over();
    if (!now || now.index !== index || now.after !== after) this.over.set({ index, after });
  }

  protected dropAt(event: DragEvent): void {
    const from = this.dragIndex();
    const over = this.over();
    this.dragEnd();
    if (from === null || !over) return;
    event.preventDefault();
    const target = over.index + (over.after ? 1 : 0);
    const blocks = this.blocks();
    const element = this.elementAt(blocks, from);
    if (!element) return this.move(from, target > from ? target - 1 : target);
    // A Two columns component moves whole, within the open tab and never into other columns.
    const { start, end } = this.range();
    if (target < start || target > end) return;
    const next = movePairTo(blocks, element, target);
    if (next && !columnsProblem(next, this.page() === 'subscribe')) this.set(next);
  }

  protected dragEnd(): void {
    this.dragIndex.set(null);
    this.over.set(null);
  }

  /** Words typed on the popup: the plain text always, the formatted markup when there is formatting. */
  protected typed({ id, text, rich }: BlockText): void {
    this.set(
      this.blocks().map((b) => {
        if (b.id !== id) return b;
        const { rich: _old, ...rest } = b as Block & { rich?: string };
        const key = b.kind === 'heading' || b.kind === 'text' || b.kind === 'nothanks' ? 'text' : 'label';
        return { ...rest, [key]: text, ...(rich ? { rich } : {}) } as Block;
      }),
      `${id}:text`,
    );
  }

  protected editBlock({ block, key }: BlockEdit): void {
    const next = this.blocks().map((b) => (b.id === block.id ? block : b));
    // MS-06: never a Skip step button beside a required field (the settings page already offers neither).
    if (skipProblem(next) && !skipProblem(this.blocks())) return;
    this.set(next, key);
  }

  /** Dragged in the preview: the same values the sliders set. */
  protected resize({ id, width, height }: BlockResize): void {
    const size = {
      ...(width === undefined ? {} : { width: width >= 100 ? undefined : width }),
      ...(height === undefined ? {} : { height }),
    };
    this.set(
      this.blocks().map((b) => (b.id === id ? ({ ...b, ...size } as Block) : b)),
      `${id}:resize`,
    );
  }

  protected undo(): void {
    const previous = this.history.undo(this.definition().design);
    if (previous) this.restore(previous);
  }

  protected redo(): void {
    const next = this.history.redo(this.definition().design);
    if (next) this.restore(next);
  }

  private restore(design: FormDesign): void {
    this.changed.emit({ design });
    this.historyVersion.update((v) => v + 1);
  }

  /** Ctrl+Z / Ctrl+Y (Cmd on a Mac). A text box keeps its own undo for what is being typed. */
  protected shortcut(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    const target = event.composedPath()[0] as HTMLElement | undefined;
    if (target?.matches?.('textarea, input:not([type=range], [type=checkbox], [type=color])')) return;
    event.preventDefault();
    if (key === 'y' || event.shiftKey) this.redo();
    else this.undo();
  }

  /** A first image is shown at once, instead of waiting for a position to be chosen. */
  protected setImage(imageUrl: string): void {
    const { imageSide } = this.look();
    this.changePage({ imageUrl, imageSide: imageSide === 'none' ? 'left' : imageSide });
  }

  private setImageSide(imageSide: ImageSide): void {
    const { backgroundFit = 'fill', backgroundPosition = 'center', backgroundBlend = 'normal' } = this.look();
    this.changePage({
      imageSide,
      ...(imageSide === 'background' ? { backgroundFit, backgroundPosition, backgroundBlend } : {}),
    });
  }

  /** The page's background for its tiles (its image is set apart, under Image). */
  protected readonly pageBackground = computed((): PaintValue => ({ paint: this.look().background, image: null }));

  /** Solid, gradient or transparent; the page's image stays as it is. */
  protected setPageBackground({ paint }: PaintValue): void {
    this.changePage({ background: paint }, `style:${this.page()}:background`);
  }

  protected styleValue(key: string): any {
    const look = this.look();
    if (key === 'imageWidth') return look.imageWidth ?? IMAGE_WIDTH.default;
    if (key === 'imageHeight') return look.imageHeight ?? IMAGE_HEIGHT.default;
    if (key === 'width') return widthVw(look.width);
    if (key === 'padding') return look.padding ?? POPUP_PADDING.default;
    if (key === 'eachCorner') return !!look.cornerRadii;
    if (key === 'frameOn') return !!look.frame;
    if (key === 'backArrow') return !!look.backArrow;
    if (key === 'position') return look.layout === 'flyout' ? look.corner : 'center';
    return (look as unknown as Record<string, unknown>)[key];
  }

  private changeStyle(change: Partial<DesignStyle>, key = ''): void {
    const { design } = this.definition();
    this.commit({ ...design, style: { ...design.style, ...change } }, key);
  }

  /** Changes the look of the open page only. */
  private changePage(change: PageLook, key = ''): void {
    const { design } = this.definition();
    const page = this.page();
    this.commit(
      page === 'thankYou'
        ? { ...design, thankYouBackground: { ...design.thankYouBackground, ...change } }
        : page === 'losing'
          ? { ...design, losingBackground: { ...design.losingBackground, ...change } }
          : { ...design, style: { ...design.style, ...change } },
      key,
    );
  }

  protected editStyle(field: Field, event: Event): void {
    const value = parse(field, event);
    if (value !== undefined) this.setStyle(field, value);
  }

  protected setStyle(field: Field, value: unknown): void {
    const key = `style:${this.page()}:${field.key}`;
    if (field.key === 'imageSide') return this.setImageSide(value as ImageSide);
    if (field.key === 'frameOn') return this.changeStyle({ frame: value ? inkOn(paintColor(this.look().background, '#ffffff')) === '#ffffff' ? '#d6b46a' : '#9ca3af' : undefined });
    if (field.key === 'backArrow') return this.changeStyle({ backArrow: value ? true : undefined });
    if (field.key === 'eachCorner') {
      // On: every corner starts at the shared radius. Off: the shared radius is used again.
      const r = this.look().radius;
      return this.changeStyle({ cornerRadii: value ? [r, r, r, r] : undefined });
    }
    if (PAGE_KEYS.has(field.key)) return this.changePage({ [field.key]: value }, key);
    if (field.key !== 'position') return this.changeStyle({ [field.key]: value }, key);
    if (value === 'center') return this.changeStyle({ layout: 'modal' });
    this.changeStyle({ layout: 'flyout', corner: value as DesignStyle['corner'] });
  }

  protected editCorner(field: Field, index: number, event: Event): void {
    const value = parse({ ...field, type: 'number' }, event);
    const radii = this.look().cornerRadii;
    if (!radii) return;
    // An emptied box shows the radius that is still used.
    if (typeof value !== 'number') return void ((event.target as HTMLInputElement).value = String(radii[index]));
    this.changeStyle({ cornerRadii: radii.map((r, i) => (i === index ? value : r)) as DesignStyle['cornerRadii'] }, `style:corner:${index}`);
  }

  private set(blocks: Block[], key = ''): void {
    this.commit({ ...this.definition().design, [this.page()]: blocks }, key);
  }

  /** Every change goes through here, so it can be undone. */
  private commit(design: FormDesign, key: string): void {
    this.history.record(this.definition().design, key);
    this.historyVersion.update((v) => v + 1);
    this.changed.emit({ design });
  }
}

/** The typed value of an editor input; undefined when it cannot be used (an empty number or date). */
function parse(field: Field, event: Event): string | number | boolean | undefined {
  const el = event.target as HTMLInputElement;
  switch (field.type) {
    case 'check':
      return el.checked;
    case 'range':
    case 'number': {
      if (el.value === '') return undefined;
      const n = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, Math.round(Number(el.value))));
      el.value = String(n);
      return n;
    }
    case 'date':
      return fromLocalInput(el.value) ?? undefined;
    default:
      return el.value.trim() === '' ? '' : el.value;
  }
}

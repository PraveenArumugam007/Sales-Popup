/**
 * What can be set on each component, in the sections of its settings page (as in "Components & Form Fields").
 * Pure data and functions: the settings page draws these, and the tests check them without a browser.
 */

import {
  BACKGROUND_POSITIONS,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  BORDER_SIDES,
  BORDER_STYLES,
  ICON_BORDER,
  iconFramed,
  CHOICE,
  COLUMNS,
  COLUMN_SPLIT,
  COUNTDOWN_LABELS,
  COUNTDOWN_MAX_SECONDS,
  COUNTDOWN_SIZES,
  HEADING_SIZES,
  LETTER_SPACING,
  LINE_HEIGHT,
  POPUP_ICONS,
  SIDES,
  UNIQUE_KINDS,
  WHEEL,
  channelOf,
  requiredMessage,
  selectedOf,
  type Block,
  type BlockKind,
  type ChoiceBlock,
  type ConsentChannel,
  type Paint,
  type DesignPage,
  type HeadingLevel,
  type InputBlock,
  type InputField,
  wheelRim,
} from '@shared/forms/models/form.models';
import { DEFAULT_COUNTRY, countryOptions } from '@shared/forms/models/countries';
import { copyPairBlocked, pairs } from '@shared/forms/columns';
import { POPUP_ICON_LABELS } from '@shared/forms/models/popup-icons';
import { BLOCK_LABELS, FIELD_LABELS } from '@shared/forms/templates/blocks';
import type { IconName } from '../icon.component';
import type { CouponValue } from '../discounts/coupon-field.component';

export type FieldType =
  | 'text'
  /** Words with formatting: edits `key` (the plain words) and `rich` together. */
  | 'rich'
  | 'area'
  | 'number'
  | 'color'
  | 'url'
  | 'image'
  | 'range'
  | 'toggle'
  | 'datetime'
  | 'select'
  | 'choice'
  | 'sides'
  | 'corners'
  /** A background: Solid, Gradient, Transparent, and Image where `imageKey` is set. The value is a `PaintValue`. */
  | 'paint'
  | 'duration'
  | 'clear'
  | 'colors'
  | 'slices'
  /** A list of short texts, one per line (a question's options). */
  | 'lines'
  /** Several of `options` ticked: the value is the ticked ones, in the options' order. */
  | 'checks'
  /** A font: none (`noneLabel`), a system font or an uploaded one. `text` is checked for characters it lacks. */
  | 'font'
  /** A coupon code, typed or picked from the store's discounts: edits `key` and `discountId` together (a `CouponValue`). */
  | 'coupon';

export type Option = readonly [value: string | number, label: string];

export interface Field {
  /** Where the value is kept on the component; a dot reaches into an object, e.g. `border.color`. */
  key: string;
  label: string;
  type: FieldType;
  options?: readonly Option[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Shown when the component has no value of its own (what it looks like then). */
  fallback?: unknown;
  /** The value that means "not set": stored as nothing. */
  none?: unknown;
  noneLabel?: string;
  /** Between `none` and this, a value is raised to it. */
  floor?: number;
  hint?: string;
  placeholder?: string;
  maxLength?: number;
  /** Rich text: links may be added (not inside a button). */
  links?: boolean;
  /** Paint: where the background image is kept; it adds the Image tile. */
  imageKey?: string;
  /** Shown only then. */
  when?: (b: Block) => boolean;
  /** Why the control can't be used now (it is shown switched off, with this reason). */
  blocked?: string;
  /** Font: the words drawn in it. */
  text?: string;
}

/** A background tile. */
export type PaintMode = 'solid' | 'gradient' | 'transparent' | 'image';
/** What a paint field edits: the background, and its image (null: none; '': chosen, not uploaded yet). */
export interface PaintValue {
  paint: Paint | undefined;
  image: string | null;
}

export interface Section {
  title: string;
  fields: readonly Field[];
}

/** What the page around a component allows. */
export interface FieldContext {
  /** Form fields already on the page, so each is asked once. */
  usedFields: readonly InputField[];
  /** A thank-you page or a notification has nothing to submit. */
  canSubmit: boolean;
  /** The page is in steps (a newsletter's subscribe page with a step break). */
  inSteps: boolean;
  /** Consent channels already asked on the page. */
  usedChannels?: readonly ConsentChannel[];
  /** The selected component's step has a required field, so it can't get a Skip step button (MS-06)... */
  stepRequired?: boolean;
  /** ...and the other way round: it has a Skip step button, so no field on it may become required. */
  stepSkips?: boolean;
  /** The page's text color (picked for its background), where components without their own color show. */
  ink?: string;
}

// ---- reading and writing values --------------------------------------------------------------

export function readPath(source: object, key: string): unknown {
  return key.split('.').reduce<unknown>((value, part) => (value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined), source);
}

/** A copy with the value set; `undefined` removes it. A missing parent object starts from `parents[key]`. */
function writePath(source: object, key: string, value: unknown, parents: Record<string, object>): object {
  const [head, ...rest] = key.split('.');
  const record = source as Record<string, unknown>;
  if (!rest.length) {
    const next = { ...record };
    if (value === undefined) delete next[head];
    else next[head] = value;
    return next;
  }
  const inner = (record[head] as object | undefined) ?? parents[head] ?? {};
  return { ...record, [head]: writePath(inner, rest.join('.'), value, parents) };
}

/** Objects a field inside them starts from, so the result is always complete. */
const PARENTS: Record<string, object> = {
  border: { color: '#111827', width: 1, style: 'solid' },
  separator: { show: true, size: 32, color: '#111827' },
  labels: {},
};

/** The value a control shows. */
/** The words of a rich text field, and their formatted markup when they have formatting. */
export interface RichValue {
  text: string;
  rich?: string;
}

export function valueOf(block: Block, field: Field): unknown {
  if (field.type === 'paint') {
    const image = field.imageKey ? readPath(block, field.imageKey) : undefined;
    return { paint: (readPath(block, field.key) ?? field.fallback) as Paint | undefined, image: typeof image === 'string' ? image : null } satisfies PaintValue;
  }
  if (field.type === 'rich') return { text: String(readPath(block, field.key) ?? ''), rich: 'rich' in block ? block.rich : undefined } satisfies RichValue;
  if (field.type === 'coupon') {
    const discountId = 'discountId' in block ? block.discountId : undefined;
    return { code: String(readPath(block, field.key) ?? ''), ...(discountId ? { discountId } : {}) } satisfies CouponValue;
  }
  if (field.key === 'buttonAlign' && block.kind === 'button') return block.width ? (block.align ?? 'center') : 'justify';
  if (field.key === 'selectedOne' && block.kind === 'choice') return selectedOf(block)[0] ?? '';
  if (field.key === 'borderEach' && block.kind === 'button') return !!block.border?.each;
  return readPath(block, field.key) ?? field.fallback ?? field.none;
}

/** The component after a control changed. Some settings move others along (a heading level sets its size). */
export function applyEdit(block: Block, field: Field, raw: unknown): Block {
  if (field.type === 'rich') {
    const { text, rich } = raw as RichValue;
    const { rich: _old, ...rest } = block as Block & { rich?: string };
    return { ...rest, [field.key]: text, ...(rich ? { rich } : {}) } as Block;
  }
  if (field.type === 'coupon') {
    const { code, discountId } = raw as CouponValue;
    const { discountId: _old, ...rest } = block as Block & { discountId?: string };
    return { ...rest, [field.key]: code, ...(discountId ? { discountId } : {}) } as Block;
  }
  if (field.type === 'paint') {
    const { paint, image } = raw as PaintValue;
    const next = writePath(block, field.key, paint, PARENTS);
    return (field.imageKey ? writePath(next, field.imageKey, image ?? undefined, PARENTS) : next) as Block;
  }
  if (field.key === 'selectedOne' && block.kind === 'choice') {
    const { selected: _s, ...rest } = block;
    return raw ? { ...rest, selected: [String(raw)] } : rest;
  }
  if (field.key === 'borderEach' && block.kind === 'button') {
    const border = block.border ?? { color: '#111827', width: 1, style: 'solid' as const };
    if (!raw) {
      const { each: _e, ...shared } = border;
      return { ...block, border: shared };
    }
    // Each side starts from the shared look.
    const each = Object.fromEntries(BORDER_SIDES.map((s) => [s, { color: border.color, style: border.style }])) as NonNullable<typeof border.each>;
    return { ...block, border: { ...border, each } };
  }
  let value = raw;
  if (Array.isArray(value) && !value.length && field.type === 'checks') value = undefined;
  if (typeof value === 'number' && field.floor !== undefined && value !== field.none && value < field.floor) value = field.floor;
  if (value === field.none || value === '' && field.type !== 'text' && field.type !== 'area') value = undefined;
  if (field.key === 'buttonAlign' && block.kind === 'button') {
    if (value !== 'justify' && value !== undefined) return { ...block, align: value as 'left' | 'center' | 'right', width: block.width ?? 50 };
    const { width: _w, align: _a, ...full } = block;
    return full;
  }
  let next = writePath(block, field.key, value, PARENTS) as Block;
  if (next.kind === 'heading' && field.key === 'level' && value) next = { ...next, size: HEADING_SIZES[value as HeadingLevel] };
  // Numbers stay readable on the boxes of the new theme.
  if (next.kind === 'countdown' && field.key === 'theme' && value) {
    const ink = value === 'dark' ? '#ffffff' : '#111827';
    if (next.color === (value === 'dark' ? '#111827' : '#ffffff')) next = { ...next, color: ink };
  }
  if (next.kind === 'countdown' && field.key === 'mode' && value === 'dynamic' && !next.duration) next = { ...next, duration: 86_400 };
  if (next.kind === 'button' && next.action !== 'link' && next.url) next = { ...next, url: '' };
  // Options chosen at first stay real options (and one at most for radio buttons and a dropdown).
  if (next.kind === 'choice' && next.selected) {
    const { selected: _s, ...rest } = next;
    const kept = selectedOf(next);
    next = kept.length ? { ...rest, selected: kept } : rest;
  }
  return next;
}

const COLUMN_NAMES = { start: 'Two columns', next: 'Column 2', end: 'End of columns' } as const;
const PRESET_LABELS: Record<(typeof COLUMNS.presets)[number], string> = { 50: '50 / 50', 33: '33 / 67', 67: '67 / 33' };
const CHOICE_NAMES: Record<ChoiceBlock['control'], string> = { checkbox: 'Checkboxes', radio: 'Radio buttons', dropdown: 'Dropdown' };

/** The name in the component list: the merchant's own, or what it is. */
export function nameOf(block: Block): string {
  if (block.name) return block.name;
  if (block.kind === 'input') return FIELD_LABELS[block.field];
  if (block.kind === 'column') return COLUMN_NAMES[block.role];
  if (block.kind === 'choice') return CHOICE_NAMES[block.control];
  if (block.kind === 'consent' && channelOf(block) === 'sms') return 'SMS consent';
  return BLOCK_LABELS[block.kind];
}

// ---- the fields --------------------------------------------------------------------------------


const ALIGN: readonly Option[] = [
  ['left', 'Left'],
  ['center', 'Center'],
  ['right', 'Right'],
];
const TEXT_ALIGN: readonly Option[] = [...ALIGN, ['justify', 'Justify']];
const WEIGHT = (fallback: 400 | 700): Field => ({
  key: 'weight',
  label: 'Font weight',
  type: 'choice',
  options: [
    [400, 'Regular'],
    [700, 'Bold'],
  ],
  fallback,
});
const LETTERS: Field = { key: 'letterSpacing', label: 'Letter spacing', type: 'range', min: LETTER_SPACING.min, max: LETTER_SPACING.max, step: 0.5, unit: 'px', fallback: 0 };
const LINE: Field = { key: 'lineHeight', label: 'Line height', type: 'range', min: LINE_HEIGHT.min, max: LINE_HEIGHT.max, unit: '%', fallback: 130 };
const PADDING = (label = 'Container padding'): Field => ({ key: 'padding', label, type: 'sides', min: SIDES.min, max: 100, unit: 'px', fallback: 0 });
const WIDTH: Field = {
  key: 'width',
  label: 'Width',
  type: 'range',
  min: BLOCK_WIDTH.min,
  max: BLOCK_WIDTH.max,
  unit: '%',
  none: 100,
  hint: 'Components next to each other share a row when their widths add up to 100% or less.',
};
const POSITION: Field = { key: 'align', label: 'Position', type: 'choice', options: ALIGN, fallback: 'center', when: (b) => 'width' in b && !!b.width && b.width < 100 };
const HEIGHT = (range: { min: number; max: number }): Field => ({
  key: 'height',
  label: 'Height',
  type: 'range',
  min: 0,
  max: range.max,
  unit: 'px',
  none: 0,
  noneLabel: 'Auto',
  floor: range.min,
});
/** A question's new option: "Option N", the first N not used yet. */
export function nextOption(options: readonly string[]): string {
  let n = options.length + 1;
  while (options.includes(`Option ${n}`)) n++;
  return `Option ${n}`;
}
/** A question's border settings show while its border is on. */
const hasBorder = (b: Block): boolean => b.kind === 'choice' && b.border !== false;
const iconBorder = (b: Block): boolean => b.kind === 'icon' && !!b.border;
const STYLE_OPTIONS: readonly Option[] = BORDER_STYLES.map((s) => [s, s[0].toUpperCase() + s.slice(1)]);
/** A button whose border sides each have their own color and style. */
const eachSide = (b: Block): boolean => b.kind === 'button' && !!b.border?.each;
const general = (...fields: Field[]): Section =>({ title: 'General', fields: [PADDING(), ...fields] });

const typography = (min: number, max: number, weight: 400 | 700): Field[] => [
  WEIGHT(weight),
  { key: 'size', label: 'Font size', type: 'range', min, max, unit: 'px' },
  { key: 'color', label: 'Color', type: 'color' },
  { key: 'align', label: 'Text alignment', type: 'choice', options: TEXT_ALIGN },
  LETTERS,
  LINE,
];

const inputFields = (block: InputBlock): Section[] => {
  const field = block.field;
  return [
  {
    title: 'Input',
    fields: [
      { key: 'field', label: 'Asks for', type: 'select', options: (Object.keys(FIELD_LABELS) as InputField[]).map((f) => [f, FIELD_LABELS[f]]) },
      { key: 'label', label: 'Label', type: 'rich', maxLength: 80 },
      { key: 'placeholder', label: 'Placeholder', type: 'text', maxLength: 80, when: () => field !== 'birthday' },
      { key: 'hideLabel', label: 'Hide the label', type: 'toggle', fallback: false, hint: 'Screen readers still read it; the placeholder shows what to type.', when: () => field !== 'birthday' },
      { key: 'year', label: 'Ask for the year too', type: 'toggle', fallback: false, when: () => field === 'birthday', hint: 'Day and month are always asked; the year is optional for shoppers.' },
      {
        key: 'order',
        label: 'Order',
        type: 'choice',
        options: [
          ['dm', 'Day / Month'],
          ['md', 'Month / Day'],
        ],
        fallback: 'dm',
        when: () => field === 'birthday',
      },
      {
        key: 'country',
        label: 'Default country code',
        type: 'select',
        options: countryOptions('en'),
        fallback: DEFAULT_COUNTRY,
        hint: 'Shoppers can choose another country. A number typed with + keeps its own code.',
        when: () => field === 'phone',
      },
      { key: 'required', label: 'Required', type: 'toggle' },
      {
        key: 'message',
        label: 'Validation message',
        type: 'text',
        maxLength: 120,
        placeholder: requiredMessage({ label: block.label }),
        hint: 'Leave empty to use the message shown in the box.',
        when: (b) => b.kind === 'input' && b.required,
      },
    ],
  },
  { title: 'Text', fields: [{ key: 'textColor', label: 'Text color', type: 'color', fallback: '#111827' }] },
  { title: 'Background', fields: [{ key: 'background', label: 'Background', type: 'paint', fallback: '#ffffff' }] },
  {
    title: 'Border',
    fields: [
      { key: 'borderColor', label: 'Border color', type: 'color', fallback: '#6b7280' },
      { key: 'borderWidth', label: 'Border width', type: 'sides', min: 0, max: 10, unit: 'px', fallback: 1 },
    ],
  },
  general(WIDTH, POSITION),
  ];
};

/** The sections of each component's settings page. */
/** Components with text of their own: they get a Font setting. */
const FONT_KINDS: ReadonlySet<BlockKind> = new Set(['heading', 'text', 'button', 'nothanks', 'reward', 'input', 'choice', 'consent', 'countdown', 'coupon']);
const NOT_WORDS = /^(#|https?:|asset:|\/)/;

/** Every word a component shows (and some setting values, which are plain letters every font has). */
export function blockText(block: Block): string {
  const words: string[] = block.kind === 'countdown' ? Object.values(COUNTDOWN_LABELS) : [];
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (key !== 'id' && key !== 'name' && !NOT_WORDS.test(value)) words.push(value);
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, key));
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(block, '');
  return words.join(' ');
}

/** The Font setting, next to the other text settings (before the weight). */
function withFont(block: Block, sections: readonly Section[]): readonly Section[] {
  if (!FONT_KINDS.has(block.kind) || !sections.length) return sections;
  const font: Field = { key: 'font', label: 'Font', type: 'font', noneLabel: 'Popup font', text: blockText(block) };
  const at = sections.findIndex((s) => s.fields.some((f) => f.key === 'weight'));
  const index = at < 0 ? 0 : at;
  return sections.map((section, i) => {
    if (i !== index) return section;
    const weight = section.fields.findIndex((f) => f.key === 'weight');
    const fields = [...section.fields];
    fields.splice(weight < 0 ? fields.length : weight, 0, font);
    return { ...section, fields };
  });
}

export function sectionsOf(block: Block): readonly Section[] {
  return withFont(block, ownSections(block));
}

function ownSections(block: Block): readonly Section[] {
  switch (block.kind) {
    case 'heading':
      return [
        {
          title: 'Heading',
          fields: [
            { key: 'text', label: 'Content', type: 'rich', maxLength: 200 },
            {
              key: 'level',
              label: 'Heading type',
              type: 'select',
              options: (Object.entries(HEADING_SIZES) as [string, number][]).map(([level, size]) => [Number(level), `H${level} (${size}px)`]),
              fallback: 2,
            },
            ...typography(12, 72, 700),
          ],
        },
        general(WIDTH),
      ];
    case 'text':
      return [
        { title: 'Text', fields: [{ key: 'text', label: 'Content', type: 'rich', maxLength: 1000 }, ...typography(10, 40, 400)] },
        general(WIDTH),
      ];
    case 'button':
      return [
        {
          title: 'Action',
          fields: [
            {
              key: 'action',
              label: 'Action',
              type: 'select',
              options: [
                ['submit', 'Submit the form'],
                ['close', 'Close the popup'],
                ['link', 'Open link'],
                ['next', 'Next step'],
                ['prev', 'Previous step'],
                ['skip', 'Skip step'],
              ],
              hint: 'Skip step goes on without checking the fields: use it where they are all optional. On the last step it sends the form without them.',
            },
            { key: 'url', label: 'Link', type: 'url', placeholder: 'https://… or /collections/sale', when: (b) => b.kind === 'button' && b.action === 'link' },
          ],
        },
        {
          title: 'Button options',
          fields: [
            { key: 'label', label: 'Text', type: 'rich', maxLength: 60, links: false },
            { key: 'color', label: 'Text color', type: 'color' },
            { key: 'background', label: 'Background', type: 'paint' },
            WEIGHT(700),
            { key: 'size', label: 'Font size', type: 'range', min: 10, max: 40, unit: 'px', fallback: 16 },
            { key: 'buttonAlign', label: 'Button alignment', type: 'choice', options: TEXT_ALIGN, hint: 'Justify: the full width.' },
          ],
        },
        {
          title: 'Spacing',
          fields: [LINE, { key: 'inner', label: 'Padding', type: 'sides', min: 0, max: 60, unit: 'px', fallback: [10, 16, 10, 16] }, HEIGHT(BLOCK_HEIGHT.button)],
        },
        {
          title: 'Border',
          fields: [
            { key: 'border.width', label: 'Border width', type: 'sides', min: 0, max: 20, unit: 'px', fallback: 0 },
            { key: 'borderEach', label: 'Set each side', type: 'toggle', fallback: false, hint: 'Its own color and style for the top, right, bottom and left.' },
            { key: 'border.color', label: 'Border color', type: 'color', fallback: '#111827', when: (b) => !eachSide(b) },
            { key: 'border.style', label: 'Border style', type: 'select', options: STYLE_OPTIONS, fallback: 'solid', when: (b) => !eachSide(b) },
            ...BORDER_SIDES.flatMap((side): Field[] => {
              const name = side[0].toUpperCase() + side.slice(1);
              return [
                { key: `border.each.${side}.color`, label: `${name} color`, type: 'color', fallback: '#111827', when: eachSide },
                { key: `border.each.${side}.style`, label: `${name} style`, type: 'select', options: STYLE_OPTIONS, fallback: 'solid', when: eachSide },
              ];
            }),
          ],
        },
        { title: 'Rounded border', fields: [{ key: 'radius', label: 'Rounded border', type: 'corners', min: 0, max: 100, unit: 'px', fallback: 6 }] },
        general(WIDTH),
      ];
    case 'image':
      return [
        {
          title: 'Image',
          fields: [
            { key: 'url', label: 'Image', type: 'image' },
            { key: 'alt', label: 'Description', type: 'text', maxLength: 200, hint: 'Read out by screen readers. Leave empty for a decorative image.' },
            { key: 'link', label: 'Link (optional)', type: 'url', placeholder: 'https://… or /collections/sale', hint: 'Opens when shoppers click the image.' },
          ],
        },
        {
          title: 'Style',
          fields: [
            PADDING('Image padding'),
            WIDTH,
            POSITION,
            HEIGHT(BLOCK_HEIGHT.image),
            {
              key: 'fit',
              label: 'Image style',
              type: 'select',
              options: [
                ['fill', 'Fill (crop to the height)'],
                ['fit', 'Fit (show the whole image)'],
              ],
              fallback: 'fill',
              when: (b) => b.kind === 'image' && !!b.height,
            },
          ],
        },
      ];
    case 'countdown': {
      const dynamic = (b: Block) => b.kind === 'countdown' && b.mode === 'dynamic';
      const boxed = (b: Block) => b.kind === 'countdown' && !!b.theme;
      const separator = (b: Block) => b.kind === 'countdown' && !!b.separator?.show;
      return [
        {
          title: 'Time settings',
          fields: [
            {
              key: 'mode',
              label: 'Timer',
              type: 'choice',
              options: [
                ['dynamic', 'Dynamic timer'],
                ['fixed', 'Fixed timer'],
              ],
              fallback: 'fixed',
              hint: 'Dynamic: each shopper gets the same time, from when they first see the popup.',
            },
            { key: 'duration', label: 'Runs for', type: 'duration', min: 1, max: COUNTDOWN_MAX_SECONDS, when: dynamic },
            { key: 'endsAt', label: 'Ends at', type: 'datetime', when: (b) => !dynamic(b) },
          ],
        },
        {
          title: 'Unit labels',
          fields: (Object.entries(COUNTDOWN_LABELS) as [string, string][]).map(([unit, label]) => ({
            key: `labels.${unit}`,
            label: unit[0].toUpperCase() + unit.slice(1),
            type: 'text' as const,
            maxLength: 20,
            placeholder: label,
          })),
        },
        {
          title: 'Style',
          fields: [
            {
              key: 'theme',
              label: 'Template',
              type: 'select',
              options: [
                ['', 'No boxes'],
                ['light', 'Light theme (for dark backgrounds)'],
                ['dark', 'Dark theme (for light backgrounds)'],
              ],
              none: '',
            },
            { key: 'background', label: 'Background', type: 'paint', fallback: block.kind === 'countdown' && block.theme === 'light' ? '#ffffff' : '#111827', when: boxed },
            { key: 'color', label: 'Number color', type: 'color' },
            { key: 'numberSize', label: 'Number size', type: 'range', min: COUNTDOWN_SIZES.number.min, max: COUNTDOWN_SIZES.number.max, unit: 'px', fallback: COUNTDOWN_SIZES.number.default },
            { key: 'labelColor', label: 'Unit label color', type: 'color', fallback: block.color },
            { key: 'labelSize', label: 'Unit label size', type: 'range', min: COUNTDOWN_SIZES.label.min, max: COUNTDOWN_SIZES.label.max, unit: 'px', fallback: COUNTDOWN_SIZES.label.default },
            { key: 'separator.show', label: 'Show separator', type: 'toggle', fallback: false },
            { key: 'separator.size', label: 'Separator size', type: 'range', min: 8, max: 64, unit: 'px', fallback: 32, when: separator },
            { key: 'separator.color', label: 'Separator color', type: 'color', fallback: '#111827', when: separator },
          ],
        },
        general(WIDTH, POSITION),
      ];
    }
    case 'coupon':
      return [
        {
          title: 'Coupon configuration',
          fields: [
            { key: 'code', label: 'Coupon code', type: 'coupon', maxLength: 60 },
            { key: 'color', label: 'Text color', type: 'color', fallback: '#111827', hint: 'The code and the Copy button. Without a border color, the dashed border too.' },
          ],
        },
        { title: 'Background', fields: [{ key: 'background', label: 'Background', type: 'paint', fallback: { type: 'transparent' } }] },
        {
          title: 'Border',
          fields: [
            { key: 'borderColor', label: 'Border color', type: 'color', fallback: '#111827' },
            { key: 'radius', label: 'Border radius', type: 'range', min: 0, max: 100, unit: 'px', fallback: 6 },
          ],
        },
        general(WIDTH, POSITION),
      ];
    case 'input':
      return inputFields(block);
    case 'consent':
      return [
        {
          title: 'Consent',
          fields: [
            { key: 'label', label: 'Consent text', type: 'rich', maxLength: 500 },
            {
              key: 'channel',
              label: 'Consent for',
              type: 'choice',
              options: [
                ['email', 'Email marketing'],
                ['sms', 'SMS marketing'],
              ],
              fallback: 'email',
              hint: 'Each channel is asked once, and kept separately with the submission.',
            },
            { key: 'required', label: 'Required', type: 'toggle' },
          ],
        },
        general(),
      ];
    case 'icon':
      return [
        {
          title: 'Icon',
          fields: [
            { key: 'icon', label: 'Icon', type: 'select', options: POPUP_ICONS.map((i) => [i, POPUP_ICON_LABELS[i]] as const) },
            { key: 'size', label: 'Size', type: 'range', min: 16, max: 96, unit: 'px' },
            { key: 'color', label: 'Color', type: 'color' },
            { key: 'align', label: 'Position', type: 'choice', options: ALIGN, fallback: 'center' },
          ],
        },
        {
          title: 'Background and border',
          fields: [
            { key: 'background', label: 'Background', type: 'paint', fallback: { type: 'transparent' } },
            { key: 'border', label: 'Show border', type: 'toggle', fallback: false },
            { key: 'borderColor', label: 'Border color', type: 'color', fallback: block.color, when: iconBorder },
            { key: 'borderWidth', label: 'Border width', type: 'range', min: 1, max: ICON_BORDER.maxWidth, unit: 'px', fallback: ICON_BORDER.width, when: iconBorder },
            {
              key: 'radius',
              label: 'Border radius',
              type: 'range',
              min: 0,
              max: ICON_BORDER.radius,
              unit: '%',
              fallback: ICON_BORDER.radius,
              hint: '50% is a circle.',
              when: (b) => b.kind === 'icon' && iconFramed(b),
            },
          ],
        },
        general(),
      ];
    case 'divider':
      return [
        {
          title: 'Divider',
          fields: [
            { key: 'color', label: 'Color', type: 'color' },
            { key: 'thickness', label: 'Thickness', type: 'range', min: 1, max: 8, unit: 'px' },
            { key: 'style', label: 'Style', type: 'select', options: BORDER_STYLES.map((s) => [s, s[0].toUpperCase() + s.slice(1)]), fallback: 'solid' },
          ],
        },
        general(WIDTH, POSITION),
      ];
    case 'column':
      if (block.role !== 'start') return [];
      if (block.element) {
        return [
          {
            title: 'Columns',
            fields: [
              { key: 'split', label: 'Width', type: 'choice', options: COLUMNS.presets.map((p) => [p, PRESET_LABELS[p]]), fallback: COLUMN_SPLIT.default },
              { key: 'split', label: 'First column width', type: 'range', min: COLUMN_SPLIT.min, max: COLUMN_SPLIT.max, unit: '%', fallback: COLUMN_SPLIT.default },
              { key: 'gap', label: 'Space between', type: 'range', min: COLUMNS.gap.min, max: COLUMNS.gap.max, unit: 'px', fallback: COLUMNS.gap.default },
              {
                key: 'valign',
                label: 'Vertical alignment',
                type: 'choice',
                options: [
                  ['top', 'Top'],
                  ['middle', 'Middle'],
                ],
                fallback: 'top',
                hint: 'On phones the columns go under each other.',
              },
            ],
          },
        ];
      }
      return [
        {
          title: 'Columns',
          fields: [
            { key: 'split', label: 'First column width', type: 'range', min: COLUMN_SPLIT.min, max: COLUMN_SPLIT.max, unit: '%', fallback: COLUMN_SPLIT.default },
            {
              key: 'valign',
              label: 'Vertical alignment',
              type: 'choice',
              options: [
                ['top', 'Top'],
                ['middle', 'Middle'],
              ],
              fallback: 'middle',
            },
            { key: 'background', label: 'First column color', type: 'color', fallback: '#f3f4f6', hint: 'Fills the first column to the edge of the popup.' },
            { key: 'background', label: 'Remove column color', type: 'clear', when: (b) => b.kind === 'column' && !!b.background },
            {
              key: 'mobile',
              label: 'On mobile',
              type: 'select',
              options: [
                ['stack', 'Stack the columns'],
                ['hide-first', 'Hide the first column'],
                ['hide-second', 'Hide the second column'],
              ],
              fallback: 'stack',
            },
          ],
        },
      ];
    case 'progress':
      return [
        {
          title: 'Progress',
          fields: [
            {
              key: 'style',
              label: 'Style',
              type: 'choice',
              options: [
                ['dots', 'Dots'],
                ['bar', 'Bar'],
                ['numbers', 'Step numbers'],
              ],
              hint: 'Follows the steps as they are added, deleted or moved.',
            },
            { key: 'color', label: 'Color', type: 'color' },
            { key: 'track', label: 'Track color', type: 'color', fallback: '#e5e7eb', when: (b) => b.kind === 'progress' && b.style !== 'numbers' },
            { key: 'align', label: 'Alignment', type: 'choice', options: ALIGN, fallback: 'center' },
          ],
        },
        general(),
      ];
    case 'choice':
      return [
        {
          title: 'Question',
          fields: [
            {
              key: 'control',
              label: 'Answer with',
              type: 'choice',
              options: [
                ['checkbox', 'Checkboxes'],
                ['radio', 'Radio buttons'],
                ['dropdown', 'Dropdown'],
              ],
              hint: 'Checkboxes: any number of options. Radio buttons and dropdown: one.',
            },
            { key: 'label', label: 'Question', type: 'text', maxLength: 120 },
            { key: 'options', label: 'Options', type: 'lines', maxLength: CHOICE.optionMax, max: CHOICE.maxOptions },
            { key: 'placeholder', label: 'Placeholder', type: 'text', maxLength: 80, placeholder: 'Choose an option', when: (b) => b.kind === 'choice' && b.control === 'dropdown' },
            {
              key: 'selected',
              label: 'Ticked at first',
              type: 'checks',
              options: block.kind === 'choice' ? block.options.map((o) => [o, o]) : [],
              when: (b) => b.kind === 'choice' && b.control === 'checkbox',
            },
            {
              key: 'selectedOne',
              label: 'Chosen at first',
              type: 'select',
              options: [['', 'None'], ...(block.kind === 'choice' ? block.options.map((o): Option => [o, o]) : [])],
              when: (b) => b.kind === 'choice' && b.control !== 'checkbox',
            },
            { key: 'required', label: 'Required', type: 'toggle' },
            {
              key: 'layout',
              label: 'Layout',
              type: 'choice',
              options: [
                ['vertical', 'Vertical'],
                ['horizontal', 'Horizontal'],
                ['grid', 'Two columns'],
              ],
              fallback: 'vertical',
              when: (b) => b.kind === 'choice' && b.control !== 'dropdown',
            },
          ],
        },
        {
          title: 'Colors',
          fields: [
            { key: 'textColor', label: 'Text color', type: 'color', fallback: '#111827' },
            { key: 'background', label: 'Background', type: 'paint', fallback: '#ffffff' },
          ],
        },
        {
          title: 'Border',
          fields: [
            { key: 'border', label: 'Show border', type: 'toggle', fallback: true },
            { key: 'borderColor', label: 'Border color', type: 'color', fallback: '#6b7280', when: hasBorder },
            { key: 'borderWidth', label: 'Border width', type: 'sides', min: 0, max: 10, unit: 'px', fallback: 1, when: hasBorder },
            { key: 'radius', label: 'Rounded border', type: 'corners', min: 0, max: 40, unit: 'px', fallback: 6 },
          ],
        },
        {
          title: 'Spacing',
          fields: [
            {
              key: 'optionPadding',
              label: 'Option padding',
              type: 'sides',
              min: CHOICE.paddingMin,
              max: CHOICE.paddingMax,
              unit: 'px',
              fallback: CHOICE.padding,
              hint: 'The space inside each option box (or the dropdown), around its text.',
            },
          ],
        },
        general(WIDTH, POSITION),
      ];
    case 'reward':
      return [
        {
          title: 'Reward value',
          fields: [
            {
              key: 'text',
              label: 'Sample',
              type: 'text',
              maxLength: 40,
              hint: 'Shoppers see the slice the wheel lands on here; this sample is only for the editor.',
            },
            ...typography(16, 72, 700),
          ],
        },
        general(WIDTH),
      ];
    case 'nothanks':
      return [
        {
          title: 'Text',
          fields: [
            { key: 'text', label: 'Text', type: 'rich', maxLength: 80 },
            { key: 'color', label: 'Text color', type: 'color' },
            { key: 'background', label: 'Background', type: 'paint', fallback: { type: 'transparent' } },
            { key: 'size', label: 'Font size', type: 'range', min: 10, max: 40, unit: 'px' },
            WEIGHT(400),
            { key: 'align', label: 'Alignment', type: 'choice', options: ALIGN },
            LINE,
            LETTERS,
          ],
        },
        general(),
      ];
    case 'spacer':
      return [{ title: 'Spacer', fields: [{ key: 'height', label: 'Height', type: 'range', min: 4, max: 120, unit: 'px' }] }];
    case 'step':
      return [];
    case 'wheel':
      return [
        {
          title: 'Wheel configuration',
          fields: [
            { key: 'label', label: 'Label name', type: 'text', maxLength: 80, hint: 'Shown above the wheel. Leave empty for none.' },
            { key: 'colors', label: 'Slice colors', type: 'colors' },
            { key: 'textColor', label: 'Wheel text color', type: 'color', when: (b) => b.kind === 'wheel' && !b.textColors },
            {
              key: 'textColors',
              label: 'Slice text colors',
              type: 'colors',
              fallback: block.kind === 'wheel' ? block.colors.map(() => block.textColor) : [],
              hint: 'Each slice color with its own text color.',
            },
            { key: 'textColors', label: 'One text color for all', type: 'clear', when: (b) => b.kind === 'wheel' && !!b.textColors },
            { key: 'pointerColor', label: 'Pointer color', type: 'color' },
            { key: 'rimColor', label: 'Rim color', type: 'color', fallback: block.kind === 'wheel' ? wheelRim(block).color : '', hint: 'The ring around the wheel.' },
            {
              key: 'thinRim',
              label: 'Thin ring',
              type: 'toggle',
              fallback: block.kind === 'wheel' && wheelRim(block).thin,
              hint: 'Off: a wide rim with lights.',
            },
            {
              key: 'centerIcon',
              label: 'Icon in the middle',
              type: 'select',
              options: [['', 'None'], ...POPUP_ICONS.map((i) => [i, POPUP_ICON_LABELS[i]] as const)],
              none: '',
            },
            {
              key: 'slices',
              label: 'Slice content',
              type: 'slices',
              hint: 'The submit button spins the wheel. A slice with a coupon shows the winning page; one without, the losing page.',
            },
          ],
        },
        { title: 'Padding', fields: [{ key: 'wheelPadding', label: 'Wheel padding', type: 'sides', min: SIDES.min, max: 100, unit: 'px', fallback: 0 }] },
        {
          title: 'Layout',
          fields: [
            { key: 'layoutPadding', label: 'Layout padding', type: 'sides', min: SIDES.min, max: 100, unit: 'px', fallback: 0 },
            { ...HEIGHT(WHEEL.height), hint: 'The area can be taller than the wheel; see Content alignment.' },
            WIDTH,
            POSITION,
          ],
        },
        {
          title: 'Background',
          fields: [
            { key: 'background', label: 'Background', type: 'paint', imageKey: 'image', fallback: { type: 'transparent' } },
            {
              key: 'imageFit',
              label: 'Background style',
              type: 'select',
              options: [
                ['fill', 'Fill (cover the area)'],
                ['fit', 'Fit (show the whole image)'],
              ],
              fallback: 'fill',
              when: (b) => b.kind === 'wheel' && !!b.image,
            },
            {
              key: 'imagePosition',
              label: 'Background position',
              type: 'select',
              options: BACKGROUND_POSITIONS.map((p) => [p, p[0].toUpperCase() + p.slice(1)] as const),
              fallback: 'center',
              when: (b) => b.kind === 'wheel' && !!b.image,
            },
          ],
        },
        {
          title: 'Content alignment',
          fields: [
            {
              key: 'valign',
              label: 'Vertical alignment',
              type: 'select',
              options: [
                ['top', 'Top'],
                ['middle', 'Middle'],
                ['bottom', 'Bottom'],
              ],
              fallback: 'middle',
            },
          ],
        },
      ];
  }
}

/** The sections with only the fields that apply now, and choices the page allows. */
export function visibleSections(block: Block, context: FieldContext): Section[] {
  return sectionsOf(block).map((section) => ({
    ...section,
    fields: section.fields
      .filter((f) => !f.when || f.when(block))
      .map((f) => {
        if (block.kind === 'input' && f.key === 'field') {
          const taken = context.usedFields.filter((used) => used !== block.field);
          return { ...f, options: f.options?.filter(([value]) => !taken.includes(value as InputField)) };
        }
        if (block.kind === 'button' && f.key === 'action') {
          // MS-06: no Skip step where a field must be filled in (unless this button already is one, so it can be changed).
          const noSkip = context.stepRequired && block.action !== 'skip';
          const off = [...(context.canSubmit ? [] : ['submit']), ...(context.inSteps ? [] : ['next', 'prev', 'skip']), ...(noSkip ? ['skip'] : [])];
          const options = f.options?.filter(([value]) => !off.includes(value as string));
          return noSkip && context.inSteps ? { ...f, options, hint: `${f.hint} Not on this step: it has a required field.` } : { ...f, options };
        }
        if (f.key === 'required' && context?.stepSkips && !('required' in block && block.required)) {
          return { ...f, blocked: 'This step has a Skip step button, so its fields stay optional.' };
        }
        if (block.kind === 'consent' && f.key === 'channel') {
          const taken = context.usedChannels?.filter((c) => c !== channelOf(block)) ?? [];
          return { ...f, options: f.options?.filter(([value]) => !taken.includes(value as ConsentChannel)) };
        }
        // A coupon not given its own colors shows in the page's text color: the color fields start from it.
        if (block.kind === 'coupon' && context?.ink &&(f.key === 'color' || f.key === 'borderColor')) {
          return { ...f, fallback: f.key === 'borderColor' ? (block.color ?? context.ink) : context.ink };
        }
        return f;
      }),
  }));
}

/** The tiles of "Add component". */
export interface Tile {
  kind: BlockKind;
  field?: InputField;
  control?: ChoiceBlock['control'];
  label: string;
  icon: IconName;
}
export const BASIC_TILES: readonly Tile[] = [
  { kind: 'heading', label: 'Heading', icon: 'heading' },
  { kind: 'text', label: 'Text', icon: 'text' },
  { kind: 'button', label: 'Button', icon: 'button' },
  { kind: 'image', label: 'Image', icon: 'image' },
  { kind: 'icon', label: 'Icon', icon: 'star' },
  { kind: 'divider', label: 'Divider', icon: 'divider' },
  { kind: 'column', label: 'Two columns', icon: 'columns' },
  { kind: 'countdown', label: 'Countdown', icon: 'countdown' },
  { kind: 'coupon', label: 'Coupon', icon: 'coupon' },
  { kind: 'reward', label: 'Reward value', icon: 'reward' },
  { kind: 'progress', label: 'Progress', icon: 'progress' },
  { kind: 'spacer', label: 'Spacer', icon: 'spacer' },
];
export const FORM_TILES: readonly Tile[] = [
  { kind: 'input', field: 'firstName', label: 'Name', icon: 'name' },
  { kind: 'input', field: 'email', label: 'Email', icon: 'email' },
  { kind: 'input', field: 'phone', label: 'Phone number', icon: 'phone' },
  { kind: 'input', field: 'birthday', label: 'Birthday', icon: 'birthday' },
  { kind: 'choice', control: 'checkbox', label: 'Checkboxes', icon: 'checkbox' },
  { kind: 'choice', control: 'radio', label: 'Radio buttons', icon: 'radio' },
  { kind: 'choice', control: 'dropdown', label: 'Dropdown', icon: 'dropdown' },
  { kind: 'nothanks', label: 'No, thanks', icon: 'nothanks' },
  { kind: 'consent', label: 'Consent', icon: 'consent' },
  { kind: 'wheel', label: 'Wheel of fortune', icon: 'wheel' },
];

/** The most components a page may have (the server refuses more). */
export { MAX_BLOCKS } from '@shared/forms/models/form.models';
import { MAX_BLOCKS } from '@shared/forms/models/form.models';

export interface PageRules {
  type: 'newsletter' | 'notification';
  page: DesignPage;
  blocks: readonly Block[];
  /** The step being edited, of a page in steps (else the whole page). */
  stepBlocks?: readonly Block[];
  /** The form has a wheel of fortune (so a winning page). */
  hasWheel?: boolean;
}

/** The field a tile adds now, or null when it cannot be added; "Name" is the first name, then the last. */
export function tileField(tile: Tile, used: readonly InputField[]): InputField | null | undefined {
  if (tile.kind !== 'input') return undefined;
  if (tile.field === 'firstName') return !used.includes('firstName') ? 'firstName' : !used.includes('lastName') ? 'lastName' : null;
  return tile.field && !used.includes(tile.field) ? tile.field : null;
}

/** Why a tile cannot be added now; empty when it can. */
export function tileBlocked(tile: Tile, rules: PageRules): string {
  const { blocks } = rules;
  const room = tile.kind === 'column' ? 3 : 1;
  if (blocks.length + room > MAX_BLOCKS) return `A page can have up to ${MAX_BLOCKS} components.`;
  const formOnly = tile.kind === 'input' || tile.kind === 'consent' || tile.kind === 'wheel' || tile.kind === 'choice';
  if (formOnly && (rules.page !== 'subscribe' || rules.type === 'notification')) return 'Only on the subscribe page of a newsletter form.';
  // A notification shows its coupon at once; a newsletter only after the email is given.
  if (tile.kind === 'coupon' && (rules.type === 'newsletter' ? rules.page !== 'thankYou' : rules.page !== 'subscribe')) {
    return rules.type === 'newsletter' ? 'Only on the thank-you page.' : 'Only on the popup page.';
  }
  if (tile.kind === 'reward' && !(rules.page === 'thankYou' && rules.hasWheel)) return 'Only on the winning page of a Spin to Win form.';
  if (tile.kind === 'progress' && rules.page !== 'subscribe') return 'Only on the popup page.';
  if (tile.kind === 'column') {
    const step = pairs(rules.stepBlocks ?? blocks);
    if (step.some((p) => !p.element)) return 'Not with a side-by-side Layout: set Layout to Stacked first (Styles).';
    if (step.length >= COLUMNS.maxPerStep) return `A step has at most ${COLUMNS.maxPerStep} Two columns.`;
  }
  const used = blocks.flatMap((b) => (b.kind === 'input' ? [b.field] : []));
  if (tile.kind === 'input' && tileField(tile, used) === null) return 'Already on this page.';
  if (tile.kind === 'consent' && blocks.filter((b) => b.kind === 'consent').length >= 2) return 'Already on this page (one for email, one for SMS).';
  if ((tile.kind === 'coupon' || tile.kind === 'wheel' || tile.kind === 'reward') && blocks.some((b) => b.kind === tile.kind)) return 'Already on this page.';
  return '';
}

/**
 * Form fields, consent boxes, the coupon, the wheel and the reward stay unique on a page. Two columns are copied as a
 * whole, from their first marker (`copyPairBlocked` says when they cannot be); the Layout's markers never are.
 */
export const canDuplicate = (block: Block, blocks: readonly Block[]): boolean => {
  if (block.kind === 'column') return block.role === 'start' && !!block.element && !copyPairBlocked(blocks, block.id);
  return !UNIQUE_KINDS.includes(block.kind) && blocks.length < MAX_BLOCKS;
};

/** A component's icon in the component list: the one of its tile in "Add component". */
export function iconOf(block: Block): IconName {
  const tiles = [...BASIC_TILES, ...FORM_TILES];
  const tile =
    (block.kind === 'input' && tiles.find((t) => t.kind === 'input' && t.field === block.field)) ||
    (block.kind === 'choice' && tiles.find((t) => t.kind === 'choice' && t.control === block.control)) ||
    tiles.find((t) => t.kind === block.kind);
  return tile ? tile.icon : 'text';
}

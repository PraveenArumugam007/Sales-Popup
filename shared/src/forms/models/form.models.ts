/**
 * The form contract shared by the admin, the storefront popup and the Worker. Plain types, constants and
 * pure helpers only (no imports but the API prefixes and the fonts), so every side uses this one file.
 */
import { STOREFRONT_API } from '../../index';
import { FONTS, type FontChoice } from './fonts';

export * from './fonts';

export type FormType = 'newsletter' | 'notification';

export const PAGE_KEYS = ['home', 'product-list', 'product-details', 'about', 'contact', 'cart'] as const;
export type PageKey = (typeof PAGE_KEYS)[number];

export const AFTER_SECONDS = [0, 3, 5, 10, 15, 20, 30, 40, 50, 60] as const;
export const SCROLL_PERCENTS = [25, 50, 75, 100] as const;
export const DEVICES = ['mobile', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];
export const FREQUENCIES = ['session', 'always', 'visitor', 'hours'] as const;
/** How often one shopper sees a popup. `hours`: again `cooldownHours` after it was closed. */
export type Frequency = (typeof FREQUENCIES)[number];
export type Audience = 'all' | 'new' | 'returning';

// ---- design ---------------------------------------------------------------------------------

export type Align = 'left' | 'center' | 'right';
export type TextAlign = Align | 'justify';
export const INPUT_FIELDS = ['email', 'firstName', 'lastName', 'phone', 'birthday'] as const;
export type InputField = (typeof INPUT_FIELDS)[number];

/** One value for every side, or top, right, bottom, left (px). For corners: top left, top right, bottom right, bottom left. */
export type Sides = number | [number, number, number, number];
export const SIDES = { min: 0, max: 200 } as const;
export const sidesCss = (s: Sides): string => (Array.isArray(s) ? s.map((n) => `${n}px`).join(' ') : `${s}px`);

interface BlockBase {
  id: string;
  /** The merchant's own name for the component in the editor list. Never shown to shoppers. */
  name?: string;
  /** Space around the component (container padding), px. */
  padding?: Sides;
  /** Its own font; missing: the popup's font. Shown in the settings of components with text. */
  font?: FontChoice;
}
/** How text looks. Missing values keep the look the component had before these settings existed. */
export interface Typography {
  weight?: 400 | 700;
  /** px */
  letterSpacing?: number;
  /** Percent of the font size. */
  lineHeight?: number;
}
export const LETTER_SPACING = { min: -5, max: 20 } as const;
export const LINE_HEIGHT = { min: 80, max: 300 } as const;
export const HEADING_SIZES = { 1: 32, 2: 24, 3: 18, 4: 16 } as const;
export type HeadingLevel = keyof typeof HEADING_SIZES;
/** A block that can be narrower than the content: percent of its width. Missing means full width. */
interface Sized {
  width?: number;
}
/** Where a narrower block sits. */
interface Placed extends Sized {
  align?: Align;
}
export interface HeadingBlock extends BlockBase, Sized, Typography {
  kind: 'heading';
  text: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  /** H1 to H4. Missing: H2, as before. */
  level?: HeadingLevel;
  size: number;
  color: string;
  align: TextAlign;
}
export interface TextBlock extends BlockBase, Sized, Typography {
  kind: 'text';
  text: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  size: number;
  color: string;
  align: TextAlign;
}
export interface ImageBlock extends BlockBase, Placed {
  kind: 'image';
  url: string;
  alt: string;
  /** Pixels. Missing means the image's own height. */
  height?: number;
  /** With a height: fill crops the image, fit shows all of it. */
  fit?: 'fill' | 'fit';
  /** Opened when the image is clicked (https or a store path); missing: not a link. */
  link?: string;
}
export interface InputBlock extends BlockBase, Placed {
  kind: 'input';
  field: InputField;
  /** Birthday only: also ask for the year (day and month are always asked). */
  year?: boolean;
  /** Birthday only: day then month, or month then day. Missing: day first. */
  order?: BirthdayOrder;
  /** Phone only: the country code chosen at first (ISO 3166 code, see `COUNTRY_CODES`). Missing: `DEFAULT_COUNTRY`. */
  country?: string;
  /** The label is read out but not shown; the placeholder shows what to type. */
  hideLabel?: boolean;
  label: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  placeholder: string;
  required: boolean;
  /** Shown when a required field is left empty. Missing: `requiredMessage`, e.g. "Email is required". */
  message?: string;
  /** Text typed in the field, and its label. */
  textColor?: string;
  background?: Paint;
  borderColor?: string;
  borderWidth?: Sides;
}
export const BIRTHDAY_ORDERS = ['dm', 'md'] as const;
export type BirthdayOrder = (typeof BIRTHDAY_ORDERS)[number];
/** What a required field says when it is left empty and the merchant wrote no message of their own. */
export const requiredMessage = (b: Pick<InputBlock, 'label' | 'message'>): string =>
  b.message?.trim() || `${b.label.replace(/[\s:*]+$/, '') || 'This field'} is required.`;
export interface ConsentBlock extends BlockBase {
  kind: 'consent';
  label: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  required: boolean;
  /** What the shopper agrees to be contacted by. Missing: email. Each channel is asked once. */
  channel?: ConsentChannel;
}
export const CONSENT_CHANNELS = ['email', 'sms'] as const;
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];
export const channelOf = (b: ConsentBlock): ConsentChannel => b.channel ?? 'email';

/** Line icons a popup can show (24px grid, drawn with a stroke). The paths are in `popup-icons.ts`. */
export const POPUP_ICONS = [
  'mail', 'gift', 'crown', 'heart', 'check', 'party', 'truck', 'zap', 'megaphone', 'sparkles',
  'calendar', 'cake', 'user', 'phone', 'bag', 'wallet', 'star', 'tag', 'bell', 'clock',
] as const;
export type PopupIcon = (typeof POPUP_ICONS)[number];
export interface IconBlock extends BlockBase, Placed {
  kind: 'icon';
  icon: PopupIcon;
  /** px */
  size: number;
  color: string;
  /** Behind the icon; missing or transparent: none. Forms saved before 2026-12-11 have a plain color (a circle). */
  background?: Paint;
  /** A border around the icon; missing: none. */
  border?: boolean;
  /** Missing: the icon's color. */
  borderColor?: string;
  /** px. Missing: `ICON_BORDER.width`. */
  borderWidth?: number;
  /** Rounded corners of the background and border, in percent of their size: 50 is a circle. Missing: 50. */
  radius?: number;
}
/** The limits of an icon's border and rounded corners. */
export const ICON_BORDER = { width: 2, maxWidth: 10, radius: 50 } as const;
/** An icon with a background or a border has room around it; a bare icon has none. */
export function iconFramed(b: Pick<IconBlock, 'background' | 'border'>): boolean {
  const fill = b.background === undefined ? 'transparent' : typeof b.background === 'string' ? b.background : b.background.type;
  return fill !== 'transparent' || !!b.border;
}
export interface DividerBlock extends BlockBase, Placed {
  kind: 'divider';
  color: string;
  /** px */
  thickness: number;
  style?: BorderStyle;
}
/**
 * Two columns, marked in the list like a step break: the components after `start` are the first column, after
 * `next` the second, and after `end` full width again. Two kinds (see `columnsProblem`): the page's side-by-side
 * Layout (one per step, popup page only) and Two columns components (`element`, up to `COLUMNS.maxPerStep` per step,
 * any page). They never nest and never share a step.
 */
export interface ColumnBlock extends BlockBase {
  kind: 'column';
  role: 'start' | 'next' | 'end';
  // Only on `start`:
  /** A Two columns component the merchant added; missing for the page's Layout. */
  element?: true;
  /** Two columns component: the space between the columns, px. Missing: `COLUMNS.gap.default`. */
  gap?: number;
  /** The first column's share of the width, percent. Missing: 50. */
  split?: number;
  /** Fills the first column to the popup's edge. */
  background?: string;
  valign?: 'top' | 'middle';
  /** On a phone the columns stack; one of them may be left out. */
  mobile?: 'stack' | 'hide-first' | 'hide-second';
}
export const COLUMN_SPLIT = { min: 30, max: 70, default: 50 } as const;
/** Two columns components: how many per step, the space between, and the quick width choices (first column, %). */
export const COLUMNS = { maxPerStep: 3, gap: { min: 0, max: 40, default: 16 }, presets: [50, 33, 67] } as const;
/** Where the shopper is in a form in steps. */
export interface ProgressBlock extends BlockBase, Placed {
  kind: 'progress';
  style: 'dots' | 'bar' | 'numbers';
  color: string;
  /** The part still to go. Missing: the color, faded. */
  track?: string;
}
/** A question with options: checkboxes (any number), radio buttons (one) or a dropdown (one). */
export interface ChoiceBlock extends BlockBase, Placed {
  kind: 'choice';
  control: 'checkbox' | 'radio' | 'dropdown';
  label: string;
  options: string[];
  required: boolean;
  /** Dropdown only: shown before an option is chosen. */
  placeholder?: string;
  /** Options chosen when the popup opens (radio buttons and dropdown: at most one). */
  selected?: string[];
  /** Checkboxes and radio buttons: under each other, in a row, or in two columns. Missing: vertical. */
  layout?: ChoiceLayout;
  textColor?: string;
  background?: Paint;
  /** false: the option boxes (or the dropdown) have no border. Missing: a border. */
  border?: boolean;
  borderColor?: string;
  borderWidth?: Sides;
  /** Rounded corners of each option box (or the dropdown). Missing: 6px. */
  radius?: Sides;
  /** The space inside each option box (or the dropdown). Missing: `CHOICE.padding`. */
  optionPadding?: Sides;
}
export const CHOICE_LAYOUTS = ['vertical', 'horizontal', 'grid'] as const;
export type ChoiceLayout = (typeof CHOICE_LAYOUTS)[number];
/** The chosen-at-first options that are still options; one at most for radio buttons and a dropdown. */
export function selectedOf(b: Pick<ChoiceBlock, 'control' | 'options' | 'selected'>): string[] {
  const kept = (b.selected ?? []).filter((o) => b.options.includes(o));
  return b.control === 'checkbox' ? kept : kept.slice(0, 1);
}
export const CHOICE = {
  minOptions: 1,
  maxOptions: 10,
  optionMax: 80,
  padding: [8, 12, 8, 12] as [number, number, number, number],
  paddingMin: 0,
  paddingMax: 40,
} as const;
/** Winning page of a wheel: the slice it landed on, filled in by the server. Its own text is a sample. */
export interface RewardBlock extends BlockBase, Sized, Typography {
  kind: 'reward';
  text: string;
  size: number;
  color: string;
  align: TextAlign;
}
export const BORDER_STYLES = ['solid', 'dotted', 'dashed'] as const;
export type BorderStyle = (typeof BORDER_STYLES)[number];
export interface Border {
  color: string;
  width: Sides;
  style: BorderStyle;
  /** Its own color and style on each side; `color` and `style` are then not used. */
  each?: Record<BorderSide, SideLook>;
}
export const BORDER_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type BorderSide = (typeof BORDER_SIDES)[number];
export interface SideLook {
  color: string;
  style: BorderStyle;
}
/** The CSS of a border, one look for all sides or one per side. */
export function borderCss(b: Border, widths: string): string {
  if (!b.each) return `border:${b.style} ${b.color};border-width:${widths}`;
  const each = b.each;
  return `border-style:${BORDER_SIDES.map((s) => each[s].style).join(' ')};border-color:${BORDER_SIDES.map((s) => each[s].color).join(' ')};border-width:${widths}`;
}
export interface ButtonBlock extends BlockBase, Placed, Typography {
  kind: 'button';
  label: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  /** next / prev: the next or previous step of a form in steps. */
  action: ButtonAction;
  url: string;
  background: Paint;
  color: string;
  /** Pixels; a longer label still fits. Missing means the normal height. */
  height?: number;
  /** Font size, px. Missing: the page's size. */
  size?: number;
  /** Space inside the button around its label, px. */
  inner?: Sides;
  border?: Border;
  /** Rounded corners, px. */
  radius?: Sides;
}
/** Thank-you page only: a shopper gets the code from the server after a submission was accepted. */
/** A solid color, a two-color gradient (angle in degrees) or nothing. */
export type Fill = { type: 'solid'; color: string } | { type: 'gradient'; from: string; to: string; angle: number } | { type: 'transparent' };
export const fillCss = (f: Fill): string =>
  f.type === 'solid' ? f.color : f.type === 'gradient' ? `linear-gradient(${f.angle}deg, ${f.from}, ${f.to})` : 'transparent';
/**
 * A background: a color (`#rrggbb`, or `#rrggbbaa` when see-through), as forms have always saved it, or a Fill for a
 * gradient or nothing at all.
 */
export type Paint = string | Fill;
export const paintCss = (p: Paint): string => (typeof p === 'string' ? p : fillCss(p));
/** One color that stands for a background (to pick readable text on it): a gradient's first color; none: `under`. */
export const paintColor = (p: Paint | undefined, under: string): string =>
  !p ? under : typeof p === 'string' ? p : p.type === 'solid' ? p.color : p.type === 'gradient' ? p.from : under;

export interface CouponBlock extends BlockBase, Placed {
  kind: 'coupon';
  code: string;
  /**
   * The ZenBasket manual discount the code was picked from (its id, as the SDK gives it), so the editor can check it
   * again. Missing: a code typed by hand. Never sent to shoppers (see `forShoppers`).
   */
  discountId?: string;
  /** The code and the Copy button. Missing: the popup's text color. */
  color?: string;
  background?: Paint;
  /** Missing: the text color, dashed. */
  borderColor?: string;
  radius?: number;
}
export const COUNTDOWN_UNITS = ['days', 'hours', 'minutes', 'seconds'] as const;
export type CountdownUnit = (typeof COUNTDOWN_UNITS)[number];
export interface CountdownBlock extends BlockBase, Placed {
  kind: 'countdown';
  /** fixed: counts down to `endsAt`. dynamic: counts down `duration` seconds from when the shopper first saw the popup. */
  mode?: 'fixed' | 'dynamic';
  endsAt: string;
  duration?: number;
  /** The number color. */
  color: string;
  /** Missing: days, hours, min, sec. */
  labels?: Partial<Record<CountdownUnit, string>>;
  /** Boxes behind the numbers: light (for dark popups) or dark (for light ones). Missing: no boxes. */
  theme?: 'light' | 'dark';
  /** The boxes' color; missing: the theme's. */
  background?: Paint;
  labelColor?: string;
  /** px. Missing: 24 for the numbers, 12 for the unit labels. */
  numberSize?: number;
  labelSize?: number;
  separator?: { show: boolean; size: number; color: string };
}
export const COUNTDOWN_SIZES = { number: { min: 12, max: 64, default: 24 }, label: { min: 8, max: 24, default: 12 } } as const;
export const COUNTDOWN_MAX_SECONDS = 365 * 86_400;
export const COUNTDOWN_LABELS: Record<CountdownUnit, string> = { days: 'days', hours: 'hours', minutes: 'min', seconds: 'sec' };
/** A link-style button that closes the popup, e.g. "No, thanks". */
export interface NoThanksBlock extends BlockBase, Typography {
  kind: 'nothanks';
  text: string;
  /** The same words with formatting (see `rich-text.ts`); drawn instead of the plain text when set. */
  rich?: string;
  color: string;
  size: number;
  align: Align;
  /** Missing: none (a plain link). */
  background?: Paint;
}
/** skip: the next step without checking this one (only where all its fields are optional, see `skipProblem`). */
export const BUTTON_ACTIONS = ['submit', 'close', 'link', 'next', 'prev', 'skip'] as const;
export const isStepAction = (action: ButtonAction): boolean => action === 'next' || action === 'prev' || action === 'skip';
export type ButtonAction = (typeof BUTTON_ACTIONS)[number];
/** Splits the subscribe page into steps: what comes after it is shown after "Next step". */
export interface StepBlock extends BlockBase {
  kind: 'step';
}
/** At most this many steps: up to three step pages, then the subscribe page (so one less step break). */
export const MAX_STEPS = 4;
/** Components a page has only once (form fields count per field), so they are never copied. */
export const UNIQUE_KINDS: readonly BlockKind[] = ['input', 'consent', 'coupon', 'wheel', 'reward'];
/** The most components a page may have (a form in steps has all its steps on its subscribe page). */
export const MAX_BLOCKS = 30;

/** The page in steps. A page without step breaks is one step. Empty steps are kept (the editor shows them). */
export function stepsOf<B extends Block>(blocks: readonly B[]): B[][] {
  const steps: B[][] = [[]];
  for (const b of blocks) {
    if (b.kind === 'step') steps.push([]);
    else steps[steps.length - 1].push(b);
  }
  return steps;
}

/** A field the shopper must fill in or tick. */
export const isRequired = (b: Block): boolean => (b.kind === 'input' || b.kind === 'choice' || b.kind === 'consent') && b.required;

/**
 * MS-06: a Skip step button only on a step whose fields are all optional (skipping would leave a required one empty).
 * Null when every step is fine.
 */
export function skipProblem(blocks: readonly Block[]): string | null {
  const bad = stepsOf(blocks).findIndex((s) => s.some((b) => b.kind === 'button' && b.action === 'skip') && s.some(isRequired));
  return bad < 0 ? null : `Step ${bad + 1} has a Skip step button and a required field: make its fields optional, or use another action.`;
}

export interface SpacerBlock extends BlockBase {
  kind: 'spacer';
  height: number;
}

/** One slice of the wheel: its words, the coupon code it wins ('' for a losing slice) and its chance in percent. */
export interface WheelSlice {
  text: string;
  coupon: string;
  chance: number;
  /** The ZenBasket manual discount `coupon` was picked from, as on `CouponBlock`. Missing: typed by hand. */
  discountId?: string;
  /**
   * How many shoppers may win this slice's coupon, counted by the code (set it to the discount's usage limit in the
   * store). Once reached the slice is left out of spins. Missing: no limit. Never sent to shoppers.
   */
  maxWins?: number;
}
export const WHEEL = {
  minSlices: 2,
  maxSlices: 10,
  colors: 10,
  textMax: 40,
  couponMax: 40,
  height: { min: 0, max: 800 },
  maxWins: { min: 1, max: 10_000_000 },
} as const;
export const WHEEL_VALIGN = ['top', 'middle', 'bottom'] as const;
export type WheelValign = (typeof WHEEL_VALIGN)[number];
export const BACKGROUND_POSITIONS = ['center', 'top', 'right', 'bottom', 'left'] as const;
export type BackgroundPosition = (typeof BACKGROUND_POSITIONS)[number];
/**
 * Spin to win. The shopper spins with the submit button; the server picks the slice from the chances, so the
 * coupon codes and chances never reach shoppers' browsers (see `publicWheel`).
 */
export interface WheelBlock extends BlockBase, Placed {
  kind: 'wheel';
  /** Shown above the wheel; '' for none. */
  label: string;
  /** The slices' colors, in turn (slice 11 would have the first color again). */
  colors: string[];
  textColor: string;
  /** Each slice color's own text color, in turn; missing: `textColor` for all. */
  textColors?: string[];
  pointerColor: string;
  /** The ring around the wheel; missing: the pointer color. */
  rimColor?: string;
  /**
   * A thin ring instead of the wide rim with lights. Missing: thin when there is no `rimColor` (wheels made before
   * the switch), wide when there is one.
   */
  thinRim?: boolean;
  /** An icon in the middle of the wheel. */
  centerIcon?: PopupIcon;
  slices: WheelSlice[];
  /** Around the wheel itself. */
  wheelPadding?: Sides;
  /** Inside the wheel's area, around its label and the wheel. */
  layoutPadding?: Sides;
  /** The area's own color and image. */
  background?: Paint;
  image?: string;
  imageFit?: 'fill' | 'fit';
  imagePosition?: BackgroundPosition;
  /** The area's least height, px; 0 or missing: as tall as what is in it. */
  height?: number;
  /** Where the label and the wheel sit in a taller area. */
  valign?: WheelValign;
}

export const chanceTotal = (slices: readonly WheelSlice[]): number => slices.reduce((n, s) => n + s.chance, 0);

/**
 * Which slices can still be won: a slice whose coupon has reached its `maxWins` (`won`: winners so far, by coupon
 * code) is closed. Null when the limits have used up every coupon the wheel could give: the spin is refused then,
 * rather than collecting an email for a wheel that can only lose. Otherwise the slices with a closed one's chance
 * set to 0, so its share goes to the open ones (`pickSlice` with a roll scaled to `chanceTotal`).
 */
export function openSlices(slices: readonly WheelSlice[], won: ReadonlyMap<string, number>): WheelSlice[] | null {
  const open = slices.map((s) => (s.coupon && s.maxWins !== undefined && (won.get(s.coupon) ?? 0) >= s.maxWins ? { ...s, chance: 0 } : s));
  const canWin = (list: readonly WheelSlice[]) => list.some((s) => s.coupon && s.chance > 0);
  return canWin(open) || !canWin(slices) ? open : null;
}

/** The slice a roll from 0 up to (not including) 100 lands on: each slice takes its chance of the hundred. */
export function pickSlice(slices: readonly WheelSlice[], roll: number): number {
  let total = 0;
  let last = 0;
  for (let i = 0; i < slices.length; i++) {
    if (slices[i].chance <= 0) continue;
    total += slices[i].chance;
    last = i;
    if (roll < total) return i;
  }
  return last;
}

/** What shoppers' browsers get: the words only. */
/** How the wheel's ring is drawn: thin or wide with lights, and its color. */
export const wheelRim = (b: WheelBlock): { thin: boolean; color: string } => ({ thin: b.thinRim ?? !b.rimColor, color: b.rimColor ?? b.pointerColor });

export const publicWheel =(b: WheelBlock): WheelBlock => ({ ...b, slices: b.slices.map((s) => ({ text: s.text, coupon: '', chance: 0 })) });

/** A ZenBasket discount id, as the SDK gives it: a positive whole number, as a string. */
export const DISCOUNT_ID = /^[1-9][0-9]{0,19}$/;

/**
 * A block as shoppers' browsers get it: a wheel without its coupons and chances, a coupon without the id of the
 * store discount it came from.
 */
export function forShoppers(b: Block): Block {
  if (b.kind === 'wheel') return publicWheel(b);
  if (b.kind === 'coupon' && b.discountId !== undefined) {
    const { discountId: _, ...rest } = b;
    return rest;
  }
  return b;
}

/** What a spin won. */
export interface Prize {
  slice: number;
  text: string;
  coupon: string;
}

export type Block =
  | HeadingBlock
  | TextBlock
  | ImageBlock
  | InputBlock
  | ConsentBlock
  | ButtonBlock
  | CouponBlock
  | CountdownBlock
  | NoThanksBlock
  | SpacerBlock
  | StepBlock
  | WheelBlock
  | IconBlock
  | DividerBlock
  | ColumnBlock
  | ProgressBlock
  | ChoiceBlock
  | RewardBlock;
export type BlockKind = Block['kind'];

/** A step's blocks: full width before and after its columns, and the two columns (empty when it has none). */
export interface StepLayout<B extends Block = Block> {
  before: B[];
  columns: { start: ColumnBlock; first: B[]; second: B[] } | null;
  after: B[];
}
export function layoutOf<B extends Block>(blocks: readonly B[]): StepLayout<B> {
  const layout: StepLayout<B> = { before: [], columns: null, after: [] };
  let part: 'before' | 'first' | 'second' | 'after' = 'before';
  for (const b of blocks) {
    if (b.kind === 'column') {
      if (b.role === 'start' && part === 'before') {
        layout.columns = { start: b, first: [], second: [] };
        part = 'first';
      } else if (b.role === 'next' && part === 'first') part = 'second';
      else if (b.role === 'end' && layout.columns) part = 'after';
      continue;
    }
    if (part === 'before' || part === 'after') layout[part].push(b);
    else layout.columns![part].push(b);
  }
  return layout;
}

/** A step's blocks in order: runs of full-width blocks, and pairs of columns (markers left out). */
export type Segment<B extends Block = Block> = { kind: 'full'; blocks: B[] } | ColumnsSegment<B>;
export interface ColumnsSegment<B extends Block = Block> {
  kind: 'cols';
  start: ColumnBlock;
  first: B[];
  second: B[];
}
export function segmentsOf<B extends Block>(blocks: readonly B[]): Segment<B>[] {
  const out: Segment<B>[] = [];
  let cols: ColumnsSegment<B> | null = null;
  let side: 'first' | 'second' = 'first';
  for (const b of blocks) {
    if (b.kind === 'column') {
      if (b.role === 'start' && !cols) {
        cols = { kind: 'cols', start: b, first: [], second: [] };
        out.push(cols);
        side = 'first';
      } else if (b.role === 'next' && cols) side = 'second';
      else if (b.role === 'end' && cols) cols = null;
      continue;
    }
    if (cols) cols[side].push(b);
    else {
      const last = out[out.length - 1];
      if (last?.kind === 'full') last.blocks.push(b);
      else out.push({ kind: 'full', blocks: [b] });
    }
  }
  return out;
}

/** What cannot go inside a Two columns component (the page's Layout puts the wheel on a side itself). */
const NOT_IN_COLUMNS: Partial<Record<BlockKind, string>> = { wheel: 'The wheel', progress: 'The step progress' };

/**
 * Why a page's columns are not right, or null. Per step: markers as start, next, end, never nested; at most one
 * side-by-side Layout (popup page only); at most `COLUMNS.maxPerStep` Two columns components, never next to a
 * Layout; no wheel or progress inside a Two columns component. `popupPage`: the subscribe page (with its steps).
 */
export function columnsProblem(blocks: readonly Block[], popupPage: boolean): string | null {
  for (const step of stepsOf(blocks)) {
    let open: ColumnBlock | null = null;
    let expected: 'next' | 'end' = 'next';
    let layouts = 0;
    let elements = 0;
    for (const b of step) {
      if (b.kind !== 'column') {
        const name = open?.element ? NOT_IN_COLUMNS[b.kind] : undefined;
        if (name) return `${name} cannot go inside Two columns.`;
        continue;
      }
      if (b.role === 'start') {
        if (open) return 'Two columns cannot go inside other columns.';
        open = b;
        expected = 'next';
        if (b.element) elements++;
        else layouts++;
      } else if (!open || b.role !== expected) {
        return 'Two columns need their start, second column and end, in this order.';
      } else if (b.role === 'next') expected = 'end';
      else open = null;
    }
    if (open) return 'Two columns need their start, second column and end, in this order.';
    if (layouts > 1) return 'A step has one side-by-side Layout.';
    if (layouts && !popupPage) return 'The side-by-side Layout is only on the popup page.';
    if (layouts && elements) return 'Two columns cannot be added to a step with a side-by-side Layout.';
    if (elements > COLUMNS.maxPerStep) return `A step has at most ${COLUMNS.maxPerStep} Two columns.`;
  }
  return null;
}

/** Sizes a merchant can give a block. */
export const BLOCK_WIDTH = { min: 20, max: 100 } as const;
export const BLOCK_HEIGHT = { image: { min: 40, max: 600 }, button: { min: 32, max: 120 } } as const;
export const hasWidth = (kind: BlockKind): boolean =>
  kind !== 'consent' && kind !== 'spacer' && kind !== 'nothanks' && kind !== 'step' && kind !== 'column';
export const heightRange = (kind: BlockKind): { min: number; max: number } | null =>
  kind === 'image' || kind === 'button' ? BLOCK_HEIGHT[kind] : null;
/** Percent of the content a block takes; 100 when it has no width of its own. */
export const widthOf = (b: Block): number => ('width' in b && b.width) || 100;

/** Blocks in list order, a new row whenever the next one does not fit in what is left of 100%. */
export function rowsOf<B extends Block>(blocks: readonly B[]): B[][] {
  const rows: B[][] = [];
  let used = 100;
  for (const b of blocks) {
    const width = widthOf(b);
    if (used + width > 100) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push(b);
    used += width;
  }
  return rows;
}

/** Where a block sits when it is narrower than the content. */
export const alignOf = (b: Block): Align => {
  const align = 'align' in b ? b.align : undefined;
  return align === 'justify' ? 'left' : align || 'center';
};

/** Where the one image of a page is: beside or above the content, or behind it. */
export type ImageSide = 'none' | 'top' | 'bottom' | 'left' | 'right' | 'background';

export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light', 'hard-light', 'color', 'luminosity'] as const;
export type Blend = (typeof BLENDS)[number];

/** What each page has of its own: its color and one image. */
export interface PageLook {
  background?: Paint;
  imageUrl?: string;
  imageSide?: ImageSide;
  /** Left and right: percent of the popup's width. */
  imageWidth?: number;
  /** Top and bottom: pixels. */
  imageHeight?: number;
  // Only for a background:
  /** Fill covers the whole form (parts may be cut off); fit shows the whole image. */
  backgroundFit?: 'fill' | 'fit';
  backgroundPosition?: 'center' | 'top' | 'right' | 'bottom' | 'left';
  /** How the image mixes with the background color. */
  backgroundBlend?: Blend;
  /** Space between the popup's edge and its content; missing: 32px on top, 24px on the other sides. */
  padding?: Sides;
}

/** The corners of the screen a flyout can sit in. */
export const FLYOUT_CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type FlyoutCorner = (typeof FLYOUT_CORNERS)[number];

/** The shared look of a form. Its page look is the one of the subscribe page. */
export interface DesignStyle extends PageLook {
  layout: 'modal' | 'flyout';
  /** Flyout only: the corner it sits in. */
  corner: FlyoutCorner;
  /** Percent of the screen's width (vw). Read it with `widthVw`: forms saved before have pixels. */
  width: number;
  background: Paint;
  radius: number;
  /** Each corner on its own, in CSS order: top left, top right, bottom right, bottom left. Wins over `radius`. */
  cornerRadii?: [number, number, number, number];
  imageUrl: string;
  imageSide: ImageSide;
  /** A thin decorative border inside the popup's edge; missing: none. */
  frame?: string;
  /** A form in steps: a back arrow in the top left corner of every step after the first. */
  backArrow?: boolean;
  /** The popup's font; missing: the store's own font. */
  font?: FontChoice;
}

/** The thank-you page has its own image. Until it has its own color, it uses the color of the subscribe page. */
/** Black or white, whichever is readable on a background, for text the merchant does not color. */
export function inkOn(background: string): string {
  const hex = background.length === 4 ? [...background.slice(1)].map((c) => c + c).join('') : background.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#111827' : '#ffffff';
}

/**
 * The page a shopper gets after an accepted submission. With a wheel: the losing page for a slice without a coupon
 * (when the form has one), else the winning (thank-you) page with the reward and coupon filled in. A winning page
 * without a reward or coupon component gets the prize at the top, as forms made before these components did.
 */
export function resultPage(design: FormDesign, prize: Prize | null): { blocks: Block[]; background: PageLook | null } {
  if (prize && !prize.coupon && design.losing?.length) return { blocks: design.losing, background: design.losingBackground ?? null };
  const background = design.thankYouBackground ?? null;
  const blocks = design.thankYou;
  if (!prize) return { blocks, background };
  if (blocks.some((b) => b.kind === 'reward' || b.kind === 'coupon')) {
    const filled = blocks.flatMap((b): Block[] => {
      if (b.kind === 'reward') return [{ ...b, text: prize.text }];
      if (b.kind === 'coupon') return prize.coupon ? [{ ...b, code: prize.coupon }] : [];
      return [b];
    });
    return { blocks: filled, background };
  }
  return { blocks: [...prizeBlocks(prize, inkOn(paintColor(thankYouLook(design.style, background).background, '#ffffff'))), ...blocks], background };
}

/** What a spin won, at the top of the thank-you page: its words, and its coupon code to copy. */
export function prizeBlocks(prize: Prize, ink: string): Block[] {
  const words: Block = { id: 'prize-text', kind: 'heading', text: prize.text, level: 3, size: 22, color: ink, align: 'center' };
  return prize.coupon ? [words, { id: 'prize-coupon', kind: 'coupon', code: prize.coupon }] : [words];
}

export function thankYouLook(style: DesignStyle, own?: PageLook | null): DesignStyle {
  const none = { imageWidth: undefined, imageHeight: undefined, backgroundFit: undefined, backgroundPosition: undefined, backgroundBlend: undefined };
  return { ...style, ...none, imageUrl: '', imageSide: 'none', ...own };
}

/** A radius larger than half the popup is drawn as the largest that fits (a pill or an oval). */
export const RADIUS = { min: 0, max: 1000 } as const;
/** Top left, top right, bottom right, bottom left. */
export const cornersOf = (s: Pick<DesignStyle, 'radius' | 'cornerRadii'>): [number, number, number, number] =>
  s.cornerRadii ?? [s.radius, s.radius, s.radius, s.radius];
export const radiusCss = (s: Pick<DesignStyle, 'radius' | 'cornerRadii'>): string =>
  s.cornerRadii ? s.cornerRadii.map((r) => `${r}px`).join(' ') : `${s.radius}px`;

/** In vw. `floor` (px) keeps a popup readable on small screens, `gap` (px) is what stays free around it. */
/** The popup's own padding (each page has its own). Rounder corners may still push the content further in. */
export const POPUP_PADDING = { min: 0, max: 120, default: [32, 24, 24, 24] as [number, number, number, number] } as const;
export const POPUP_WIDTH = { min: 20, max: 90, default: 35, floor: 360, gap: 32 } as const;

/** Forms saved before vw have pixels (260 to 900): they become their share of a common laptop screen. */
export const widthVw = (width: number): number =>
  width > 100 ? Math.min(POPUP_WIDTH.max, Math.max(POPUP_WIDTH.min, Math.round((width / 1366) * 100))) : width;
export const popupWidthCss = (width: number): string =>
  `min(100vw - ${POPUP_WIDTH.gap}px, max(${POPUP_WIDTH.floor}px, ${widthVw(width)}vw))`;
/** The same rule in pixels, for the preview of a given screen. */
export const popupWidthOn = (screen: number, width: number): number =>
  Math.min(screen - POPUP_WIDTH.gap, Math.max(POPUP_WIDTH.floor, (screen * widthVw(width)) / 100));

/** Beside the content an image must leave room for it. */
export const IMAGE_WIDTH = { min: 20, max: 70, default: 42 } as const;
export const IMAGE_HEIGHT = { min: 60, max: 400, default: 180 } as const;
export const isSide = (side: ImageSide | undefined): boolean => side === 'left' || side === 'right';
export const isBanner = (side: ImageSide | undefined): boolean => side === 'top' || side === 'bottom';

export interface FormDesign {
  style: DesignStyle;
  subscribe: Block[];
  /** Empty for a notification, which has no thank-you page. */
  thankYou: Block[];
  /** Its color and image. */
  thankYouBackground?: PageLook;
  confetti: boolean;
  /** The editor's name for the subscribe page of a form in steps; never shown to shoppers. */
  subscribeName?: string;
  /** Spin to win: the page for a slice without a coupon. Missing or empty: the thank-you page is shown. */
  losing?: Block[];
  losingBackground?: PageLook;
}
/** The pages of a design that hold components. */
export type DesignPage = 'subscribe' | 'thankYou' | 'losing';
export const pageBlocks = (design: FormDesign, page: DesignPage): Block[] => design[page] ?? [];
export const hasWheel = (design: Pick<FormDesign, 'subscribe'>): boolean => design.subscribe.some((b) => b.kind === 'wheel');

// ---- behaviour ------------------------------------------------------------------------------

export interface FormTrigger {
  /** null: off. With every trigger off the popup opens immediately. */
  afterSeconds: number | null;
  scrollPercent: number | null;
  exitIntent: boolean;
  /** Empty: all pages. */
  pagesShow: PageKey[];
  /** Empty: none. */
  pagesHide: PageKey[];
  devices: Device[];
  audience: Audience;
  startAt: string | null;
  endAt: string | null;
  /** 1 is shown first; equal priorities show the oldest form first. */
  priority: number;
  /** Forms saved before it existed do not have it: they use `hours`. */
  frequency?: Frequency;
  /** Only with the frequency `hours`. */
  cooldownHours: number;
}

export interface FormSettings {
  afterSubmit: 'success' | 'redirect' | 'hide' | 'reload';
  redirectUrl: string;
  /** Refuse an email that this store has already collected. */
  blockExisting: boolean;
  /**
   * A form with a wheel: an email that has already spun it gets its earlier prize again instead of a new spin.
   * Missing: on (forms saved before it existed included).
   */
  oneSpinPerEmail?: boolean;
  /** Shown when the email is refused; `EMAIL_PLACEHOLDER` in it becomes the email the shopper typed. */
  existingMessage: string;
  submissionLimit: number | null;
}
export const EMAIL_PLACEHOLDER = '{{customer_email}}';

export interface FormDefinition {
  type: FormType;
  templateId: string;
  design: FormDesign;
  trigger: FormTrigger;
  settings: FormSettings;
}

// ---- API ------------------------------------------------------------------------------------

export interface FormRecord {
  id: string;
  name: string;
  enabled: boolean;
  version: number;
  definition: FormDefinition;
  createdAt: string;
  updatedAt: string;
}

/** A template a merchant made. Its definition is copied into every form made from it. */
export interface TemplateRecord {
  id: string;
  name: string;
  version: number;
  definition: FormDefinition;
  createdAt: string;
  updatedAt: string;
}

/** An uploaded image. Designs refer to it as `asset:<id>`. */
export interface AssetRecord {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  width: number | null;
  height: number | null;
  createdAt: string;
}

/** What the Worker accepts as an image (`GET /admin/assets/limits`); the admin checks files against it first. */
export interface AssetLimits {
  /** MIME types, e.g. `image/png`. */
  imageTypes: string[];
  maxUploadBytes: number;
  maxImagePixels: number;
  /** Images a store can keep. */
  maxAssets: number;
  /** MIME types of fonts, e.g. `font/woff2` (the file's extension decides: browsers often give fonts no type). */
  fontTypes: string[];
  /** Fonts a store can keep. */
  maxFonts: number;
}

/** The Worker's defaults, used by the admin until (or if never) it has the Worker's own values. */
export const DEFAULT_ASSET_LIMITS: Readonly<AssetLimits> = {
  imageTypes: ['image/png', 'image/jpeg', 'image/webp'],
  maxUploadBytes: 5 * 1024 * 1024,
  maxImagePixels: 25_000_000,
  maxAssets: 500,
  fontTypes: [...FONTS.types],
  maxFonts: FONTS.maxLibrary,
};

const ASSET_PREFIX = 'asset:';
export const assetRef = (id: string): string => ASSET_PREFIX + id;

/** Where an image is loaded from: an uploaded one from the API, any other address as it is. */
export function imageSrc(url: string, apiBaseUrl: string): string {
  if (!url.startsWith(ASSET_PREFIX)) return url;
  return `${apiBaseUrl.replace(/\/+$/, '')}${STOREFRONT_API}/assets/${url.slice(ASSET_PREFIX.length)}`;
}

/**
 * The four kinds of popup a merchant sees (templates, forms list). Only `type` is stored; the kind is read from what
 * the design has: a newsletter with a wheel is Spin to Win, one with steps is Multi-step.
 */
export type FormCategory = 'newsletter' | 'notification' | 'spin' | 'multistep';
export function categoryOf(definition: Pick<FormDefinition, 'type' | 'design'>): FormCategory {
  if (definition.type === 'notification') return 'notification';
  if (definition.design.subscribe.some((b) => b.kind === 'wheel')) return 'spin';
  if (definition.design.subscribe.some((b) => b.kind === 'step')) return 'multistep';
  return 'newsletter';
}
export const CATEGORY_LABELS: Readonly<Record<FormCategory, string>> = {
  newsletter: 'Newsletter',
  notification: 'Notification',
  spin: 'Spin to Win',
  multistep: 'Multi-step',
};

/** The forms list's status tabs. Off covers forms turned off and forms whose end date has passed. */
export type FormListStatus = 'all' | 'live' | 'scheduled' | 'off';
export type FormListSort = 'updated' | 'newest' | 'oldest' | 'name' | 'views' | 'submissions';
/** How many forms of the store are in each tab, whatever the search and type. */
export type FormListCounts = Record<FormListStatus, number>;

/** One page of the forms list (`GET /admin/forms`), with what the tabs and pager need. */
export interface FormListPage {
  rows: FormListItem[];
  /** The page given, 1-based: the one asked for, kept within the pages there are. */
  page: number;
  pageSize: number;
  /** Forms that match the tab, search and type. */
  total: number;
  totalPages: number;
  counts: FormListCounts;
}

export interface FormListItem {
  id: string;
  startAt: string | null;
  endAt: string | null;
  background: string;
  name: string;
  type: FormType;
  category: FormCategory;
  templateId: string;
  enabled: boolean;
  version: number;
  coupon: string | null;
  views: number;
  submissions: number;
  createdAt: string;
  updatedAt: string;
}

/** What a shopper's browser gets for every form that may show. No design and no coupon. */
export interface StorefrontRule {
  id: string;
  version: number;
  type: FormType;
  createdAt: string;
  trigger: FormTrigger;
}

export interface StorefrontRules {
  serverTime: string;
  forms: StorefrontRule[];
}

/** The design needed to open a popup. The thank-you page is only returned by an accepted submission. */
export interface StorefrontDesign {
  id: string;
  version: number;
  type: FormType;
  style: DesignStyle;
  subscribe: Block[];
}

export interface SubmissionInput {
  /** Made by the browser, so a retry never counts twice. */
  submissionId: string;
  fields: Partial<Record<InputField, string>>;
  consent: boolean;
  /** The SMS consent box, when the form has one. */
  smsConsent?: boolean;
  /** The options chosen for each question (choice component id). */
  answers?: Record<string, string[]>;
  pagePath: string;
  device: Device;
  /** Honeypot: people never see this field. */
  website?: string;
}
/** A birthday without its year: `--MM-DD` (ISO 8601), or a whole date. */
export const BIRTHDAY = /^(\d{4}|-)-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export interface SubmissionResult {
  afterSubmit: FormSettings['afterSubmit'];
  redirectUrl: string;
  thankYou: Block[];
  thankYouBackground: PageLook | null;
  confetti: boolean;
  /** A form with a wheel: the slice the shopper's spin stops on. Its words and coupon are also on the thank-you page. */
  prize?: Prize | null;
}

export interface SubmissionRow {
  id: string;
  email: string;
  /**
   * What was typed in; with a wheel, what it won (`prize`, `coupon`, `slice`); `smsConsent` ('yes'); and `answers`,
   * the questions and the options chosen as JSON `[question, answer][]`.
   */
  fields: Partial<Record<InputField | 'prize' | 'coupon' | 'slice' | 'smsConsent' | 'answers', string>>;
  consent: boolean;
  consentText: string;
  pagePath: string;
  device: Device;
  createdAt: string;
}

/** A submission's answers to questions as "Question: answer" pairs ('' when there are none). */
export function answersText(json: string | undefined): string {
  if (!json) return '';
  try {
    return (JSON.parse(json) as [string, string][]).map(([q, a]) => `${q}: ${a}`).join('; ');
  } catch {
    return '';
  }
}

export interface Totals {
  views: number;
  submissions: number;
  /** Percent, two decimals. */
  conversionRate: number;
}

export interface Analytics {
  current: Totals;
  compare: Totals | null;
}

export function conversionRate(views: number, submissions: number): number {
  return views > 0 ? Math.round((submissions / views) * 10000) / 100 : 0;
}

/** The form's coupon: on the thank-you page, or on the popup itself (a notification). */
export function couponOf(design: FormDesign): string | null {
  const block = [...design.thankYou, ...design.subscribe].find((b): b is CouponBlock => b.kind === 'coupon');
  return block?.code || null;
}

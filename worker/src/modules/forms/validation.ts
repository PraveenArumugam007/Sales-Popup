/**
 * Request validation. A stored definition is later rendered on shoppers' pages, so it is strict: unknown
 * properties are refused, colors are hex, and urls are https (or a path on the store, for links).
 */

import { z } from 'zod';
import {
  AFTER_SECONDS,
  DISCOUNT_ID,
  FLYOUT_CORNERS,
  FONTS,
  ICON_BORDER,
  SYSTEM_FONT_IDS,
  type SystemFont,
  fontsOf,
  BLENDS,
  BLOCK_HEIGHT,
  BLOCK_WIDTH,
  BORDER_STYLES,
  BACKGROUND_POSITIONS,
  BUTTON_ACTIONS,
  BIRTHDAY,
  BIRTHDAY_ORDERS,
  CHOICE,
  CHOICE_LAYOUTS,
  COLUMN_SPLIT,
  COLUMNS,
  CONSENT_CHANNELS,
  MAX_BLOCKS,
  MAX_STEPS,
  COUNTDOWN_MAX_SECONDS,
  COUNTDOWN_SIZES,
  COUNTDOWN_UNITS,
  DEVICES,
  FREQUENCIES,
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  INPUT_FIELDS,
  LETTER_SPACING,
  LINE_HEIGHT,
  PAGE_KEYS,
  POPUP_ICONS,
  POPUP_PADDING,
  POPUP_WIDTH,
  RADIUS,
  SCROLL_PERCENTS,
  SIDES,
  WHEEL,
  WHEEL_VALIGN,
  chanceTotal,
  channelOf,
  columnsProblem,
  skipProblem,
  isStepAction,
  widthVw,
} from '@shared/forms/models/form.models';
import type { Block, ButtonAction } from '@shared/forms/models/form.models';
import { cleanRich } from '@shared/forms/models/rich-text';
import { DIAL_CODES } from '@shared/forms/models/countries';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
/** `#rgb`, `#rrggbb`, or `#rrggbbaa` for a see-through color. */
const color = z.string().regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'Use a hex color such as #1a1a1a.');
const text = (max: number) => z.string().max(max);
const align = z.enum(['left', 'center', 'right']);
/** Formatted text: kept only with the allowed tags and safe links (anything else is dropped, its words kept). */
const rich = (max: number) => z.string().max(max * 4).transform(cleanRich).optional();
const isoDate = z.iso.datetime({ offset: true });
const width = z.number().int().min(BLOCK_WIDTH.min).max(BLOCK_WIDTH.max).optional();
const placed = { width, align: align.optional() };
const heightIn = (r: { min: number; max: number }) => z.number().int().min(r.min).max(r.max).optional();
const radius = z.number().int().min(RADIUS.min).max(RADIUS.max);
const textAlign = z.enum(['left', 'center', 'right', 'justify']);
const side = z.number().int().min(SIDES.min).max(SIDES.max);
const sides = z.union([side, z.tuple([side, side, side, side])]);
/** Every component: its name in the editor and the space around it. */
/** A system font, or a font of the store's library with a safe name (it goes into CSS). */
const weight100 = z.number().int().min(100).max(900).multipleOf(100);
const fontChoice = z.union([
  z.enum(SYSTEM_FONT_IDS as [SystemFont, ...SystemFont[]]),
  z.strictObject({
    src: z.string().regex(/^asset:[0-9a-f-]{36}$/, "A font must be one of the store's fonts."),
    family: z.string().regex(FONTS.family, 'A font name may only have letters, digits, spaces, _ and -, and starts with a letter.'),
    label: z.string().trim().min(1).max(FONTS.labelMax).optional(),
    weights: z
      .strictObject({ min: weight100, max: weight100 })
      .refine((w) => w.min <= w.max, 'The lightest weight must not be above the boldest.')
      .optional(),
  }),
]);
const base = { id, name: text(60).optional(), padding: sides.optional(), font: fontChoice.optional() };
const typography = {
  weight: z.union([z.literal(400), z.literal(700)]).optional(),
  letterSpacing: z.number().min(LETTER_SPACING.min).max(LETTER_SPACING.max).optional(),
  lineHeight: z.number().int().min(LINE_HEIGHT.min).max(LINE_HEIGHT.max).optional(),
};
const fill = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('solid'), color }),
  z.strictObject({ type: z.literal('gradient'), from: color, to: color, angle: z.number().int().min(0).max(360) }),
  z.strictObject({ type: z.literal('transparent') }),
]);
/** A background: a color, as forms have always saved it, or a gradient or nothing (see `Paint`). */
const paint = z.union([color, fill]);

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
/** A path on the store itself. `//host` and `/\host` would leave it, so they are refused. */
const isStorePath = (value: string) => /^\/(?![/\\])/.test(value);

/** An uploaded image (`asset:<id>`, so it does not depend on where the API is hosted) or any https image. */
export const ASSET_REF = /^asset:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const imageUrl = z
  .string()
  .max(2048)
  .refine((v) => v === '' || ASSET_REF.test(v) || isHttpsUrl(v), 'Upload an image or use an https image address.');
const linkUrl = z
  .string()
  .max(2048)
  .refine((v) => v === '' || isHttpsUrl(v) || isStorePath(v), 'Use an https address or a path such as /products.');

const heading = z.strictObject({
  ...base,
  kind: z.literal('heading'),
  text: text(200),
  rich: rich(200),
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  size: z.number().int().min(12).max(72),
  color,
  align: textAlign,
  width,
  ...typography,
});
const paragraph = z.strictObject({
  ...base,
  kind: z.literal('text'),
  text: text(1000),
  rich: rich(1000),
  size: z.number().int().min(10).max(40),
  color,
  align: textAlign,
  width,
  ...typography,
});
const image = z.strictObject({
  ...base,
  kind: z.literal('image'),
  url: imageUrl,
  alt: text(200),
  ...placed,
  height: heightIn(BLOCK_HEIGHT.image),
  fit: z.enum(['fill', 'fit']).optional(),
  link: linkUrl.optional(),
});
const input = z.strictObject({
  ...base,
  kind: z.literal('input'),
  field: z.enum(INPUT_FIELDS),
  year: z.boolean().optional(),
  order: z.enum(BIRTHDAY_ORDERS).optional(),
  country: z.string().refine((c) => c in DIAL_CODES, 'Choose a country from the list.').optional(),
  hideLabel: z.boolean().optional(),
  label: text(80).min(1),
  rich: rich(80),
  placeholder: text(80),
  required: z.boolean(),
  message: text(120).optional(),
  textColor: color.optional(),
  background: paint.optional(),
  borderColor: color.optional(),
  borderWidth: sides.optional(),
  ...placed,
});
const consent = z.strictObject({
  ...base,
  kind: z.literal('consent'),
  label: text(500).min(1),
  rich: rich(500),
  required: z.boolean(),
  channel: z.enum(CONSENT_CHANNELS).optional(),
});
const icon = z.strictObject({
  ...base,
  kind: z.literal('icon'),
  icon: z.enum(POPUP_ICONS),
  size: z.number().int().min(12).max(120),
  color,
  background: paint.optional(),
  border: z.boolean().optional(),
  borderColor: color.optional(),
  borderWidth: z.number().int().min(1).max(ICON_BORDER.maxWidth).optional(),
  radius: z.number().int().min(0).max(ICON_BORDER.radius).optional(),
  ...placed,
});
const divider = z.strictObject({
  ...base,
  kind: z.literal('divider'),
  color,
  thickness: z.number().int().min(1).max(8),
  style: z.enum(BORDER_STYLES).optional(),
  ...placed,
});
const column = z.strictObject({
  ...base,
  kind: z.literal('column'),
  role: z.enum(['start', 'next', 'end']),
  element: z.literal(true).optional(),
  gap: z.number().int().min(COLUMNS.gap.min).max(COLUMNS.gap.max).optional(),
  split: z.number().int().min(COLUMN_SPLIT.min).max(COLUMN_SPLIT.max).optional(),
  background: color.optional(),
  valign: z.enum(['top', 'middle']).optional(),
  mobile: z.enum(['stack', 'hide-first', 'hide-second']).optional(),
});
const progress = z.strictObject({
  ...base,
  kind: z.literal('progress'),
  style: z.enum(['dots', 'bar', 'numbers']),
  color,
  track: color.optional(),
  ...placed,
});
const optionPad = z.number().int().min(CHOICE.paddingMin).max(CHOICE.paddingMax);
const choice = z.strictObject({
  ...base,
  kind: z.literal('choice'),
  control: z.enum(['checkbox', 'radio', 'dropdown']),
  label: text(120).min(1),
  options: z
    .array(z.string().trim().min(1).max(CHOICE.optionMax))
    .min(CHOICE.minOptions)
    .max(CHOICE.maxOptions)
    .refine((o) => new Set(o).size === o.length, 'Each option can be used once.'),
  required: z.boolean(),
  placeholder: text(80).optional(),
  selected: z.array(z.string().max(CHOICE.optionMax)).max(CHOICE.maxOptions).optional(),
  layout: z.enum(CHOICE_LAYOUTS).optional(),
  textColor: color.optional(),
  background: paint.optional(),
  border: z.boolean().optional(),
  borderColor: color.optional(),
  borderWidth: sides.optional(),
  radius: sides.optional(),
  optionPadding: z.union([optionPad, z.tuple([optionPad, optionPad, optionPad, optionPad])]).optional(),
  ...placed,
});
const reward = z.strictObject({
  ...base,
  kind: z.literal('reward'),
  text: text(40),
  size: z.number().int().min(12).max(72),
  color,
  align: textAlign,
  width,
  ...typography,
});
const sideLook = z.strictObject({ color, style: z.enum(BORDER_STYLES) });
const button = z.strictObject({
  ...base,
  kind: z.literal('button'),
  label: text(60).min(1),
  rich: rich(60),
  action: z.enum(BUTTON_ACTIONS),
  url: linkUrl,
  background: paint,
  color,
  ...placed,
  height: heightIn(BLOCK_HEIGHT.button),
  size: z.number().int().min(10).max(40).optional(),
  ...typography,
  inner: sides.optional(),
  border: z
    .strictObject({
      color,
      width: sides,
      style: z.enum(BORDER_STYLES),
      each: z.strictObject({ top: sideLook, right: sideLook, bottom: sideLook, left: sideLook }).optional(),
    })
    .optional(),
  radius: sides.optional(),
});
// The ZenBasket discount a coupon code was picked from. The Worker cannot reach the store, so it only checks the form.
const discountId = z.string().regex(DISCOUNT_ID, 'That is not a ZenBasket discount id.');
const coupon = z.strictObject({
  ...base,
  kind: z.literal('coupon'),
  code: text(60),
  discountId: discountId.optional(),
  ...placed,
  color: color.optional(),
  background: paint.optional(),
  borderColor: color.optional(),
  radius: z.number().int().min(0).max(100).optional(),
}).refine((b) => b.discountId === undefined || !!b.code.trim(), { message: 'A coupon picked from a discount needs its code.', path: ['code'] });
const countdown = z.strictObject({
  ...base,
  kind: z.literal('countdown'),
  mode: z.enum(['fixed', 'dynamic']).optional(),
  endsAt: isoDate,
  duration: z.number().int().min(1).max(COUNTDOWN_MAX_SECONDS).optional(),
  color,
  labels: z.partialRecord(z.enum(COUNTDOWN_UNITS), text(20)).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  background: paint.optional(),
  labelColor: color.optional(),
  numberSize: z.number().int().min(COUNTDOWN_SIZES.number.min).max(COUNTDOWN_SIZES.number.max).optional(),
  labelSize: z.number().int().min(COUNTDOWN_SIZES.label.min).max(COUNTDOWN_SIZES.label.max).optional(),
  separator: z.strictObject({ show: z.boolean(), size: z.number().int().min(8).max(64), color }).optional(),
  ...placed,
});
const noThanks = z.strictObject({
  ...base,
  kind: z.literal('nothanks'),
  text: text(80).min(1),
  rich: rich(80),
  color,
  size: z.number().int().min(10).max(40),
  align,
  background: paint.optional(),
  ...typography,
});
const spacer = z.strictObject({ ...base, kind: z.literal('spacer'), height: z.number().int().min(4).max(120) });
const step = z.strictObject({ ...base, kind: z.literal('step') });
const wheelSlice = z.strictObject({
  text: z.string().trim().min(1, 'Every slice needs its result text.').max(WHEEL.textMax),
  // Shown to the shopper as it is, to type at checkout: no spaces or markup.
  coupon: z
    .string()
    .trim()
    .max(WHEEL.couponMax)
    .regex(/^[^\s<>"'`]*$/, 'A coupon code has no spaces or quotes.'),
  chance: z.number().int().min(0).max(100),
  discountId: discountId.optional(),
  maxWins: z
    .number('Max winners must be a whole number.')
    .int('Max winners must be a whole number.')
    .min(WHEEL.maxWins.min, 'Max winners must be at least 1.')
    .max(WHEEL.maxWins.max)
    .optional(),
})
  .refine((s) => s.maxWins === undefined || !!s.coupon, { message: 'Max winners needs a coupon code on the slice.', path: ['maxWins'] })
  .refine((s) => s.discountId === undefined || !!s.coupon, { message: 'A slice picked from a discount needs its coupon code.', path: ['coupon'] });
const wheel = z.strictObject({
  ...base,
  kind: z.literal('wheel'),
  ...placed,
  label: text(80),
  colors: z.array(color).length(WHEEL.colors),
  textColor: color,
  textColors: z.array(color).length(WHEEL.colors).optional(),
  pointerColor: color,
  rimColor: color.optional(),
  thinRim: z.boolean().optional(),
  centerIcon: z.enum(POPUP_ICONS).optional(),
  slices: z.array(wheelSlice).min(WHEEL.minSlices).max(WHEEL.maxSlices),
  wheelPadding: sides.optional(),
  layoutPadding: sides.optional(),
  background: paint.optional(),
  image: imageUrl.optional(),
  imageFit: z.enum(['fill', 'fit']).optional(),
  imagePosition: z.enum(BACKGROUND_POSITIONS).optional(),
  height: z.number().int().min(WHEEL.height.min).max(WHEEL.height.max).optional(),
  valign: z.enum(WHEEL_VALIGN).optional(),
});

const subscribeBlock = z.discriminatedUnion('kind', [
  heading, paragraph, image, button, countdown, spacer, noThanks, input, consent, step, wheel, icon, divider, column, progress, choice,
  // A notification shows its coupon at once; a newsletter only after a submission (checked below).
  coupon,
]);
const thankYouBlock = z.discriminatedUnion('kind', [heading, paragraph, image, button, countdown, spacer, noThanks, coupon, icon, divider, reward, column]);
const losingBlock = z.discriminatedUnion('kind', [heading, paragraph, image, button, countdown, spacer, noThanks, icon, divider, column]);

const popupSide = z.number().int().min(POPUP_PADDING.min).max(POPUP_PADDING.max);
const imageSide = z.enum(['none', 'top', 'bottom', 'left', 'right', 'background']);
const pageLook = {
  imageWidth: z.number().int().min(IMAGE_WIDTH.min).max(IMAGE_WIDTH.max).optional(),
  imageHeight: z.number().int().min(IMAGE_HEIGHT.min).max(IMAGE_HEIGHT.max).optional(),
  backgroundBlend: z.enum(BLENDS).optional(),
  backgroundFit: z.enum(['fill', 'fit']).optional(),
  backgroundPosition: z.enum(['center', 'top', 'right', 'bottom', 'left']).optional(),
  padding: z.union([popupSide, z.tuple([popupSide, popupSide, popupSide, popupSide])]).optional(),
};

const pageLookObject = z.strictObject({
  background: paint.optional(),
  ...pageLook,
  imageUrl: imageUrl.optional(),
  imageSide: imageSide.optional(),
});

const design = z.strictObject({
  style: z.strictObject({
    layout: z.enum(['modal', 'flyout']),
    corner: z.enum(FLYOUT_CORNERS),
    width: z.number().int().max(900).transform(widthVw).pipe(z.number().min(POPUP_WIDTH.min).max(POPUP_WIDTH.max)),
    background: paint,
    radius,
    cornerRadii: z.tuple([radius, radius, radius, radius]).optional(),
    imageUrl,
    imageSide,
    ...pageLook,
    frame: color.optional(),
    backArrow: z.boolean().optional(),
    font: fontChoice.optional(),
  }),
  subscribe: z.array(subscribeBlock).min(1).max(MAX_BLOCKS),
  thankYou: z.array(thankYouBlock).max(MAX_BLOCKS),
  thankYouBackground: pageLookObject.optional(),
  confetti: z.boolean(),
  subscribeName: text(30).optional(),
  losing: z.array(losingBlock).max(MAX_BLOCKS).optional(),
  losingBackground: pageLookObject.optional(),
});

const trigger = z
  .strictObject({
    afterSeconds: z
      .number()
      .refine((v) => (AFTER_SECONDS as readonly number[]).includes(v))
      .nullable(),
    scrollPercent: z
      .number()
      .refine((v) => (SCROLL_PERCENTS as readonly number[]).includes(v))
      .nullable(),
    exitIntent: z.boolean(),
    pagesShow: z.array(z.enum(PAGE_KEYS)).max(PAGE_KEYS.length),
    pagesHide: z.array(z.enum(PAGE_KEYS)).max(PAGE_KEYS.length),
    devices: z.array(z.enum(DEVICES)).min(1, 'Choose at least one device.').max(DEVICES.length),
    audience: z.enum(['all', 'new', 'returning']),
    startAt: isoDate.nullable(),
    endAt: isoDate.nullable(),
    priority: z.number().int().min(1).max(100),
    frequency: z.enum(FREQUENCIES).optional(),
    cooldownHours: z.number().int().min(0).max(8760),
  })
  .superRefine((t, ctx) => {
    if (t.startAt && t.endAt && Date.parse(t.endAt) <= Date.parse(t.startAt)) {
      ctx.addIssue({ code: 'custom', path: ['endAt'], message: 'The end date must be after the start date.' });
    }
    if (t.pagesShow.some((p) => t.pagesHide.includes(p))) {
      ctx.addIssue({ code: 'custom', path: ['pagesHide'], message: 'A page cannot be both shown and hidden.' });
    }
  });

const settings = z
  .strictObject({
    afterSubmit: z.enum(['success', 'redirect', 'hide', 'reload']),
    redirectUrl: linkUrl,
    blockExisting: z.boolean(),
    oneSpinPerEmail: z.boolean().optional(),
    existingMessage: text(200),
    submissionLimit: z.number('Invalid input').int('Invalid input').min(1, 'Invalid input').max(10_000_000).nullable(),
  })
  .superRefine((s, ctx) => {
    if (s.afterSubmit === 'redirect' && !s.redirectUrl) {
      ctx.addIssue({ code: 'custom', path: ['redirectUrl'], message: 'Enter the page to redirect to.' });
    }
  });

export const definitionSchema = z
  .strictObject({ type: z.enum(['newsletter', 'notification']), templateId: id, design, trigger, settings })
  .superRefine((d, ctx) => {
    const blocks = d.design.subscribe;
    const add = (message: string) => ctx.addIssue({ code: 'custom', path: ['design', 'subscribe'], message });
    const losing = d.design.losing ?? [];
    const ids = [...blocks, ...d.design.thankYou, ...losing].map((b) => b.id);
    if (new Set(ids).size !== ids.length) add('Component ids must be unique.');
    if (fontsOf(d.design).length > FONTS.maxPerForm) {
      ctx.addIssue({ code: 'custom', path: ['design'], message: `A popup can use ${FONTS.maxPerForm} uploaded fonts at most.` });
    }
    const fields = blocks.flatMap((b) => (b.kind === 'input' ? [b.field] : []));
    if (new Set(fields).size !== fields.length) add('Each input field can be used once.');
    const channels = blocks.flatMap((b) => (b.kind === 'consent' ? [channelOf(b)] : []));
    if (new Set(channels).size !== channels.length) add('Only one consent checkbox per channel (email, SMS) is allowed.');
    // Columns on every page: the Layout only on the popup page, Two columns components anywhere.
    const columnPages: [('subscribe' | 'thankYou' | 'losing'), readonly Block[]][] = [['subscribe', blocks], ['thankYou', d.design.thankYou], ['losing', losing]];
    for (const [page, list] of columnPages) {
      const problem = columnsProblem(list, page === 'subscribe');
      if (problem) ctx.addIssue({ code: 'custom', path: ['design', page], message: problem });
    }
    if (d.type === 'newsletter' && blocks.some((b) => b.kind === 'coupon')) {
      add('A coupon on a newsletter is shown after the form is sent: put it on the thank-you page.');
    }
    const skip = skipProblem(blocks);
    if (skip) add(skip);
    for (const b of blocks) {
      if (b.kind !== 'choice' || !b.selected) continue;
      if (b.selected.some((o) => !b.options.includes(o))) add(`"${b.label}": an option chosen at first is not one of its options.`);
      if (b.control !== 'checkbox' && b.selected.length > 1) add(`"${b.label}": radio buttons and a dropdown start with one option chosen at most.`);
    }
    const steps = blocks.filter((b) => b.kind === 'step').length + 1;
    if (steps > MAX_STEPS) add(`A form can have up to ${MAX_STEPS} steps.`);
    const stepButton = (b: { kind: string; action?: string }) => b.kind === 'button' && isStepAction(b.action as ButtonAction);
    if (d.type !== 'newsletter' && (steps > 1 || blocks.some(stepButton))) add('Only a newsletter can have steps.');
    if (d.design.thankYou.some(stepButton) || losing.some(stepButton)) add('The thank-you page has no steps.');
    const wheels = blocks.filter((b) => b.kind === 'wheel');
    if (wheels.length > 1) add('Only one wheel of fortune is allowed.');
    if (wheels.length && d.type !== 'newsletter') add('Only a newsletter can have a wheel of fortune.');
    for (const w of wheels) {
      const total = chanceTotal(w.slices);
      if (total !== 100) add(`The chances of the wheel's slices add up to ${total}%; they must add up to 100%.`);
    }
    // The prize is shown on the thank-you page, so that is where a spin must end.
    if (wheels.length && d.settings.afterSubmit !== 'success') {
      ctx.addIssue({
        code: 'custom',
        path: ['settings', 'afterSubmit'],
        message: 'A form with a wheel of fortune shows the prize on its thank-you page: choose "Show thank-you page" after submit.',
      });
    }
    if (d.type === 'newsletter') {
      if (!blocks.some((b) => b.kind === 'input' && b.field === 'email' && b.required)) add('A newsletter needs a required email field.');
      if (!blocks.some((b) => b.kind === 'button' && b.action === 'submit')) add('A newsletter needs a submit button.');
    } else {
      if (blocks.some((b) => b.kind === 'input' || b.kind === 'consent' || b.kind === 'choice' || (b.kind === 'button' && b.action === 'submit'))) {
        add('A notification does not collect data.');
      }
      if (d.design.thankYou.length || losing.length) add('A notification has no thank-you page.');
    }
  });

const name = z.string().trim().min(1, 'Enter a form name.').max(100);

export const createFormSchema = z.strictObject({ name, definition: definitionSchema });
export const updateFormSchema = z.strictObject({ name, definition: definitionSchema, expectedVersion: z.number().int().min(1) });
export const enabledSchema = z.strictObject({ enabled: z.boolean() });
export const bulkDeleteSchema = z.strictObject({
  ids: z.array(z.uuid()).min(1, 'Please select at least one form to remove.').max(80),
});

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)));
export const rangeSchema = z
  .object({ from: day.optional(), to: day.optional(), compareFrom: day.optional(), compareTo: day.optional() })
  .refine((r) => !r.from || !r.to || r.from <= r.to, { message: 'The range is reversed.' });
export const listSchema = z.object({
  search: z.string().trim().max(100).optional(),
  /** The stored type. */
  type: z.enum(['newsletter', 'notification']).optional(),
  /** The kind shown to merchants (Spin to Win and Multi-step are newsletters). */
  category: z.enum(['newsletter', 'notification', 'spin', 'multistep']).optional(),
  enabled: z.enum(['true', 'false']).optional(),
  /** A status tab of the forms list. */
  status: z.enum(['all', 'live', 'scheduled', 'off']).default('all'),
  sort: z.enum(['updated', 'newest', 'oldest', 'name', 'views', 'submissions']).default('newest'),
  from: day.optional(),
  to: day.optional(),
});
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const storeQuerySchema = z.object({ storeId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/) });
const field = z.string().trim().max(200);
export const submissionSchema = z.strictObject({
  submissionId: z.uuid(),
  fields: z.strictObject({
    email: field.pipe(z.email('Enter a valid email address.')),
    firstName: field.optional(),
    lastName: field.optional(),
    phone: field.regex(/^[0-9+()\-.\s]*$/, 'Enter a valid phone number.').optional(),
    birthday: z
      .string()
      .regex(BIRTHDAY, 'Enter a valid birthday.')
      .refine((v) => v.startsWith('--') || !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Enter a valid birthday.')
      .optional(),
  }),
  consent: z.boolean(),
  smsConsent: z.boolean().optional(),
  answers: z.record(id, z.array(z.string().max(CHOICE.optionMax)).max(CHOICE.maxOptions)).optional(),
  pagePath: z.string().max(500),
  device: z.enum(DEVICES),
  website: z.string().max(200).optional(),
});

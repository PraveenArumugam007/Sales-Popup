/** Factories for the components a form is built from, and the defaults of a new form. */

import {
  COLUMNS,
  POPUP_WIDTH,
  type Align,
  type Block,
  type BlockKind,
  type ButtonAction,
  type ChoiceBlock,
  type ColumnBlock,
  type DesignStyle,
  type FormSettings,
  type FormTrigger,
  type InputField,
  type PopupIcon,
  type ProgressBlock,
} from '../models/form.models';

export const newId = (): string => crypto.randomUUID().slice(0, 8);

export const heading = (text: string, color = '#111827', size = 28, align: Align = 'center'): Block => ({
  id: newId(), kind: 'heading', text, size, color, align,
});
export const text = (value: string, color = '#4b5563', size = 15, align: Align = 'center'): Block => ({
  id: newId(), kind: 'text', text: value, size, color, align,
});
export const input = (field: InputField, label: string, required: boolean, placeholder = ''): Block => ({
  id: newId(), kind: 'input', field, label, placeholder, required,
});
export const consent = (label: string, required = false): Block => ({ id: newId(), kind: 'consent', label, required });
export const button = (
  label: string,
  background = '#111827',
  action: ButtonAction = 'submit',
  url = '',
  color = '#ffffff',
): Block => ({ id: newId(), kind: 'button', label, action, url, background, color });
export const coupon = (code: string): Block => ({ id: newId(), kind: 'coupon', code });
export const countdown = (endsAt: string, color = '#111827'): Block => ({ id: newId(), kind: 'countdown', endsAt, color });
export const spacer = (height = 16): Block => ({ id: newId(), kind: 'spacer', height });
/** Readable with white words: every color is at least 4.5:1 against white. */
export const WHEEL_COLORS = ['#dc2626', '#c2410c', '#a16207', '#15803d', '#0f766e', '#2563eb', '#4f46e5', '#9333ea', '#db2777', '#475569'];
export const wheel = (): Block => ({
  id: newId(),
  kind: 'wheel',
  label: 'Spin to win!',
  colors: [...WHEEL_COLORS],
  textColor: '#ffffff',
  pointerColor: '#111827',
  slices: [
    { text: '10% OFF', coupon: 'SPIN10', chance: 25 },
    { text: 'No luck', coupon: '', chance: 20 },
    { text: '15% OFF', coupon: 'SPIN15', chance: 15 },
    { text: 'Free shipping', coupon: 'FREESHIP', chance: 15 },
    { text: 'Next time', coupon: '', chance: 15 },
    { text: '20% OFF', coupon: 'SPIN20', chance: 10 },
  ],
});
export const image = (url = '', alt = ''): Block => ({ id: newId(), kind: 'image', url, alt });
export const noThanks = (value = 'No, thanks', color = '#6b7280'): Block => ({
  id: newId(), kind: 'nothanks', text: value, color, size: 14, align: 'center',
});

export const icon = (name: PopupIcon, color = '#111827', size = 32, background?: string): Block => ({
  id: newId(), kind: 'icon', icon: name, size, color, ...(background ? { background } : {}),
});
export const divider = (color = '#d1d5db', thickness = 1, width?: number): Block => ({
  id: newId(), kind: 'divider', color, thickness, ...(width ? { width } : {}),
});
/** The three markers of two columns; the settings are on the first. */
export const columns = (look: Omit<ColumnBlock, 'id' | 'kind' | 'role'> = {}): [ColumnBlock, ColumnBlock, ColumnBlock] => [
  { id: newId(), kind: 'column', role: 'start', ...look },
  { id: newId(), kind: 'column', role: 'next' },
  { id: newId(), kind: 'column', role: 'end' },
];
export const progress = (style: ProgressBlock['style'] = 'dots', color = '#111827'): Block => ({ id: newId(), kind: 'progress', style, color });
export const choice = (control: ChoiceBlock['control'], label: string, options: string[], required = false): Block => ({
  id: newId(), kind: 'choice', control, label, options, required,
});
export const reward = (sample = '20% OFF', color = '#111827', size = 40): Block => ({
  id: newId(), kind: 'reward', text: sample, size, color, align: 'center',
});

const WEEK_MS = 7 * 24 * 3600 * 1000;

export const FIELD_LABELS: Record<InputField, string> = {
  email: 'Email',
  firstName: 'First name',
  lastName: 'Last name',
  phone: 'Phone number',
  birthday: 'Birthday',
};

/** A new component as it is added from the "Add component" menu. `field` picks the form field to add. */
export function createBlock(kind: BlockKind, usedFields: readonly InputField[] = [], field?: InputField): Block {
  switch (kind) {
    case 'heading':
      return heading('Heading');
    case 'text':
      return text('Write something here.');
    case 'image':
      return image();
    case 'input': {
      const chosen = field ?? (Object.keys(FIELD_LABELS) as InputField[]).find((f) => !usedFields.includes(f)) ?? 'email';
      return input(chosen, FIELD_LABELS[chosen], chosen === 'email');
    }
    case 'consent':
      return consent('I agree to receive marketing emails.');
    case 'button':
      return button('Button', '#111827', 'close');
    case 'coupon':
      return coupon('WELCOME10');
    case 'countdown':
      // A new one starts as a dynamic timer (one day per shopper), as in the editor spec.
      return { id: newId(), kind: 'countdown', mode: 'dynamic', duration: 86_400, endsAt: new Date(Date.now() + WEEK_MS).toISOString(), color: '#111827' };
    case 'nothanks':
      return noThanks();
    case 'spacer':
      return spacer();
    case 'step':
      return { id: newId(), kind: 'step' };
    case 'wheel':
      return wheel();
    case 'icon':
      return icon('gift');
    case 'divider':
      return divider();
    case 'column':
      // Two columns are three markers: add them with `createBlocks`.
      throw new Error('createBlocks makes Two columns');
    case 'progress':
      return progress();
    case 'choice':
      return choice('checkbox', 'Question', ['Option 1', 'Option 2']);
    case 'reward':
      return reward();
  }
}

/** What a tile adds: one component, or for Two columns its three markers. */
export function createBlocks(kind: BlockKind, usedFields: readonly InputField[] = [], field?: InputField, control?: ChoiceBlock['control']): Block[] {
  if (kind === 'column') return columns({ element: true, split: COLUMNS.presets[0], valign: 'top', gap: COLUMNS.gap.default });
  if (kind === 'choice' && control) {
    const label = control === 'dropdown' ? 'Choose one' : control === 'radio' ? 'Pick one' : 'Pick any';
    return [choice(control, label, ['Option 1', 'Option 2', 'Option 3'])];
  }
  return [createBlock(kind, usedFields, field)];
}

export const BLOCK_LABELS: Record<BlockKind, string> = {
  heading: 'Heading',
  text: 'Text',
  image: 'Image',
  input: 'Input field',
  consent: 'Consent checkbox',
  button: 'Button',
  coupon: 'Coupon',
  countdown: 'Countdown',
  nothanks: 'No, thanks',
  spacer: 'Spacer',
  step: 'Step break',
  wheel: 'Wheel of fortune',
  icon: 'Icon',
  divider: 'Divider',
  column: 'Two columns',
  progress: 'Progress',
  choice: 'Question',
  reward: 'Reward value',
};

export function defaultStyle(patch: Partial<DesignStyle> = {}): DesignStyle {
  return {
    layout: 'modal',
    corner: 'bottom-right',
    width: POPUP_WIDTH.default,
    background: '#ffffff',
    radius: 12,
    imageUrl: '',
    imageSide: 'none',
    ...patch,
  };
}

/** Every trigger is off: the popup opens immediately, on all pages and devices. */
export function defaultTrigger(): FormTrigger {
  return {
    afterSeconds: null,
    scrollPercent: null,
    exitIntent: false,
    pagesShow: [],
    pagesHide: [],
    devices: ['mobile', 'desktop'],
    audience: 'all',
    startAt: null,
    endAt: null,
    priority: 10,
    frequency: 'session',
    cooldownHours: 24,
  };
}

export function defaultSettings(): FormSettings {
  return {
    afterSubmit: 'success',
    redirectUrl: '',
    blockExisting: false,
    existingMessage: 'This email has already been used.',
    submissionLimit: null,
  };
}

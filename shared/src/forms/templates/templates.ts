/**
 * The templates a merchant starts from: the twenty of "Popups - Pre-defined Templates.pdf", five of each kind, in
 * its order. They ship with the plugin; Super Admin managed templates need a platform surface that does not exist
 * yet (docs/PROJECT_CONTEXT.md). Colors and text only, no bundled artwork: image components start empty (the
 * editor and the preview show where the merchant's image goes). Coupon codes are placeholders: each must exist in
 * the store to work.
 */

import {
  categoryOf,
  type Block,
  type CountdownBlock,
  type FormCategory,
  type FormDefinition,
  type FormDesign,
  type FormType,
  type InputField,
  type PopupIcon,
  type StepBlock,
  type WheelSlice,
} from '../models/form.models';
import {
  button,
  choice,
  columns,
  consent,
  countdown,
  coupon,
  defaultSettings,
  defaultStyle,
  defaultTrigger,
  divider,
  heading,
  icon,
  image,
  input,
  newId,
  noThanks,
  progress,
  reward,
  text,
  wheel,
} from './blocks';

/** The groups of the template list ("Forms - Popup & Inline.pdf"): read from what a design has, so a merchant's own templates are grouped too. */
export type TemplateCategory = FormCategory;
export const templateCategory: (definition: FormDefinition) => TemplateCategory = categoryOf;
export const TEMPLATE_CATEGORIES: readonly { value: TemplateCategory; label: string }[] = [
  { value: 'newsletter', label: 'Newsletter popup' },
  { value: 'notification', label: 'Notification popup' },
  { value: 'spin', label: 'Spin to Win popup' },
  { value: 'multistep', label: 'Multi-step popup' },
];

export interface FormTemplate {
  id: string;
  name: string;
  type: FormType;
  create(): FormDefinition;
}

const CONSENT = 'I agree to receive marketing emails.';
const DAY_MS = 24 * 3600 * 1000;
/** The PDF gives widths in pixels; popups are sized in vw, as a share of a common laptop screen. */
const vw = (px: number): number => Math.round((px / 1366) * 100);

/** A template's colors: the page, its headings, its body text, the button and the words on it. */
interface Palette {
  background: string;
  ink: string;
  body: string;
  accent: string;
  accentInk: string;
  /** Small print and "No, thanks". */
  muted: string;
  /** Fields on a dark page are white. */
  field?: { background: string; borderColor: string };
}

// Building blocks with a look. Extra settings are spread over the factory's block.
const set = (b: Block, extra: Record<string, unknown>): Block => ({ ...b, ...extra }) as Block;
const eyebrow = (value: string, color: string): Block => set(text(value, color, 13), { weight: 700, letterSpacing: 1 });
const title = (value: string, color: string, size = 28): Block => set(heading(value, color, size), { level: 2 });
const big = (value: string, color: string, size = 52): Block => set(heading(value, color, size), { level: 1, weight: 700, lineHeight: 110 });
const sub = (value: string, color: string): Block => set(heading(value, color, 20), { level: 3 });
const note = (value: string, color: string): Block => text(value, color, 12);
const art = (name: PopupIcon, color: string, size = 32, background?: string): Block => icon(name, color, size, background);
const field = (p: Palette, name: InputField, placeholder: string, required: boolean, label = placeholder.replace(/ \*$| \(optional\)$/, '')): Block =>
  set(input(name, label, required, placeholder), { hideLabel: true, ...(p.field ?? {}) });
const cta = (p: Palette, label: string, action: 'submit' | 'close' | 'link' | 'next' | 'skip' = 'submit', url = ''): Block =>
  button(label, p.accent, action, url, p.accentInk);
const later = (p: Palette, value = 'No, thanks'): Block => noThanks(value, p.muted);
const shopLink = (p: Palette, label: string): Block => cta(p, label, 'link', '/products');
const code = (value: string, borderColor: string): Block =>
  set(coupon(value), { background: { type: 'solid', color: '#ffffff' }, borderColor, radius: 8 });
const timer = (endsAt: string, color: string, box: string, labelColor: string): Block =>
  set(countdown(endsAt, color), {
    mode: 'fixed',
    background: box,
    labelColor,
    labels: { days: 'Days', hours: 'Hours', minutes: 'Mins', seconds: 'Secs' },
  } satisfies Partial<CountdownBlock>);
const pageBreak = (name: string): StepBlock => ({ id: newId(), kind: 'step', name });

function definition(id: string, type: FormType, design: Omit<FormDesign, 'confetti'> & { confetti?: boolean }, endAt: string | null = null): FormDefinition {
  const news = type === 'newsletter';
  return {
    type,
    templateId: id,
    design: { confetti: news, ...design },
    trigger: { ...defaultTrigger(), endAt },
    settings: news ? defaultSettings() : { ...defaultSettings(), afterSubmit: 'hide' },
  };
}

// I. Newsletter popups -------------------------------------------------------------------------------------------

/** "Standard Thank You": a check, a thank-you line and a button back to the store. */
const standardThanks = (p: Palette): Block[] => [
  art('check', p.ink),
  title('Thank You for Subscribing!', p.ink, 24),
  text("You're on the list. Stay tuned for our latest updates.", p.body),
  cta(p, 'Continue Shopping', 'close'),
];
/** "Coupon Thank You": the welcome code to copy. */
const couponThanks = (p: Palette, value: string): Block[] => [
  art('gift', p.ink),
  title('Your Offer Is Unlocked!', p.ink, 24),
  text('Use this coupon at checkout.', p.body),
  code(value, p.ink),
  shopLink(p, 'Shop Now'),
];

const CLASSIC: Palette = { background: '#ffffff', ink: '#1f2937', body: '#4b5563', accent: '#00546f', accentInk: '#ffffff', muted: '#5b6472' };
const WELCOME: Palette = { background: '#fcf1e3', ink: '#6e3f1f', body: '#6b4c35', accent: '#87502a', accentInk: '#ffffff', muted: '#6b4c35' };
const COMMUNITY: Palette = { background: '#ffffff', ink: '#3d3027', body: '#5f554c', accent: '#3f342b', accentInk: '#ffffff', muted: '#5f554c' };
const EXCLUSIVE: Palette = {
  background: '#1f1f1f', ink: '#ffffff', body: '#e5e5e5', accent: '#f2bd5f', accentInk: '#1f1f1f', muted: '#d1d5db',
  field: { background: '#ffffff', borderColor: '#ffffff' },
};
const VIP: Palette = {
  background: '#1a3d34', ink: '#f5e6c4', body: '#e3ece7', accent: '#e0c48c', accentInk: '#173f35', muted: '#e3ece7',
  field: { background: '#ffffff', borderColor: '#ffffff' },
};
const GOLD = '#e0c48c';

const NEWSLETTERS: FormTemplate[] = [
  {
    id: 'classic-newsletter',
    name: 'Classic Newsletter',
    type: 'newsletter',
    create: () =>
      definition('classic-newsletter', 'newsletter', {
        style: defaultStyle({ width: vw(400), background: CLASSIC.background }),
        subscribe: [
          art('mail', CLASSIC.accent),
          title('Stay in the Loop', CLASSIC.ink),
          text('Subscribe to receive exclusive offers, new arrivals and the latest updates.', CLASSIC.body),
          field(CLASSIC, 'email', 'Enter your email address', true, 'Email'),
          consent(CONSENT),
          cta(CLASSIC, 'Subscribe'),
          note('No spam. Unsubscribe at any time.', CLASSIC.muted),
          later(CLASSIC),
        ],
        thankYou: standardThanks(CLASSIC),
      }),
  },
  {
    id: 'welcome-offer',
    name: 'Welcome Offer',
    type: 'newsletter',
    create: () =>
      definition('welcome-offer', 'newsletter', {
        style: defaultStyle({ width: vw(450), background: WELCOME.background }),
        subscribe: [
          art('gift', WELCOME.accent),
          eyebrow('A LITTLE GIFT FOR YOU', WELCOME.accent),
          big('10% OFF', WELCOME.ink),
          sub('Your First Order', WELCOME.ink),
          text('Join our mailing list and unlock your exclusive welcome discount.', WELCOME.body),
          field(WELCOME, 'firstName', 'Your name (optional)', false, 'Name'),
          field(WELCOME, 'email', 'Email address', true),
          consent(CONSENT),
          cta(WELCOME, 'Unlock My Discount'),
          note('You can unsubscribe at any time.', WELCOME.muted),
          later(WELCOME),
        ],
        thankYou: couponThanks(WELCOME, 'WELCOME10'),
      }),
  },
  {
    id: 'image-newsletter',
    name: 'Image with Newsletter',
    type: 'newsletter',
    create: () => {
      const [start, next, end] = columns({ split: 40, background: '#e8d5b9', valign: 'middle', mobile: 'stack' });
      return definition('image-newsletter', 'newsletter', {
        style: defaultStyle({ width: vw(650), background: COMMUNITY.background }),
        subscribe: [
          start,
          set(image('', ''), { height: 360, fit: 'fill' }),
          next,
          eyebrow('BE PART OF OUR COMMUNITY', '#7a5f43'),
          title('Discover Something New', COMMUNITY.ink),
          text('Get early access to new collections, exclusive offers and style inspiration.', COMMUNITY.body),
          field(COMMUNITY, 'email', 'Email address', true),
          consent(CONSENT),
          cta(COMMUNITY, 'Join the Newsletter'),
          later(COMMUNITY, 'Maybe later'),
          end,
        ],
        thankYou: standardThanks(COMMUNITY),
      });
    },
  },
  {
    id: 'limited-time-offer',
    name: 'Limited-Time Offer',
    type: 'newsletter',
    create: () => {
      // The offer ends with the countdown, and so does the popup.
      const ends = new Date(Date.now() + 3 * DAY_MS).toISOString();
      return definition(
        'limited-time-offer',
        'newsletter',
        {
          style: defaultStyle({ width: vw(450), background: EXCLUSIVE.background }),
          subscribe: [
            eyebrow('SUBSCRIBER EXCLUSIVE', EXCLUSIVE.accent),
            title("Don't Miss Out!", EXCLUSIVE.ink, 26),
            big('20% OFF', EXCLUSIVE.accent),
            text('Subscribe now to unlock your limited-time offer.', EXCLUSIVE.body),
            timer(ends, EXCLUSIVE.accent, '#333333', '#e5e5e5'),
            field(EXCLUSIVE, 'email', 'Enter your email address', true, 'Email'),
            consent(CONSENT),
            cta(EXCLUSIVE, 'Claim My Offer'),
            note('Offer valid for a limited period. Terms apply.', EXCLUSIVE.muted),
            later(EXCLUSIVE),
          ],
          thankYou: [
            art('gift', EXCLUSIVE.accent),
            title('Your Offer Is Unlocked!', EXCLUSIVE.ink, 24),
            text('Use this coupon at checkout before the offer ends.', EXCLUSIVE.body),
            set(coupon('SAVE20'), { borderColor: EXCLUSIVE.accent }),
            shopLink(EXCLUSIVE, 'Shop Now'),
          ],
        },
        ends,
      );
    },
  },
  {
    id: 'vip-early-access',
    name: 'VIP Early Access',
    type: 'newsletter',
    create: () =>
      definition('vip-early-access', 'newsletter', {
        style: defaultStyle({ width: vw(480), background: VIP.background, frame: '#c8a96a' }),
        subscribe: [
          art('crown', GOLD),
          eyebrow("YOU'RE INVITED", GOLD),
          title('Join Our VIP List', VIP.ink),
          text('Be the first to know. Enjoy exclusive benefits reserved for our subscribers.', VIP.body),
          text('✓  Early access to new collections', VIP.body, 15, 'left'),
          text('✓  Exclusive member-only offers', VIP.body, 15, 'left'),
          text('✓  Special sale announcements', VIP.body, 15, 'left'),
          divider('#8a7a55'),
          field(VIP, 'firstName', 'Full name (optional)', false, 'Full name'),
          field(VIP, 'email', 'Email address', true),
          consent(CONSENT),
          cta(VIP, 'Become a VIP'),
          note('Unsubscribe whenever you wish.', VIP.muted),
          later(VIP, 'Maybe later'),
        ],
        thankYou: [
          art('crown', GOLD),
          title('Welcome to the VIP List!', VIP.ink, 24),
          text("You're on the list. Look out for early access and member-only offers.", VIP.body),
          cta(VIP, 'Continue Shopping', 'close'),
        ],
      }),
  },
];

// II. Notification popups ----------------------------------------------------------------------------------------

const POSTER: Palette = { background: '#ffffff', ink: '#111827', body: '#4b5563', accent: '#111827', accentInk: '#ffffff', muted: '#4b5563' };
const ARRIVALS: Palette = { background: '#f6f1e7', ink: '#3d342a', body: '#5c5247', accent: '#4f4334', accentInk: '#ffffff', muted: '#5c5247' };
const DISCOUNT: Palette = { background: '#fdf2df', ink: '#6e3f1f', body: '#6b4c35', accent: '#7e512b', accentInk: '#ffffff', muted: '#6b4c35' };
const FLASH: Palette = { background: '#191919', ink: '#ffffff', body: '#e5e5e5', accent: '#ffc04d', accentInk: '#191919', muted: '#d1d5db' };
const NOTICE: Palette = { background: '#ffffff', ink: '#1f2937', body: '#4b5563', accent: '#00546f', accentInk: '#ffffff', muted: '#4b5563' };

const NOTIFICATIONS: FormTemplate[] = [
  {
    id: 'promotional-poster',
    name: 'Promotional Poster',
    type: 'notification',
    create: () =>
      definition('promotional-poster', 'notification', {
        // The merchant's ready-made poster is the whole popup; it can link to a sale page.
        style: defaultStyle({ width: vw(500), background: POSTER.background }),
        subscribe: [set(image('', 'Promotional poster'), { height: 420, fit: 'fill', padding: 0 })],
        thankYou: [],
      }),
  },
  {
    id: 'new-arrivals',
    name: 'New Arrivals',
    type: 'notification',
    create: () => {
      const [start, next, end] = columns({ split: 45, background: '#56603f', valign: 'middle', mobile: 'stack' });
      return definition('new-arrivals', 'notification', {
        style: defaultStyle({ width: vw(650), background: ARRIVALS.background }),
        subscribe: [
          start,
          set(image('', ''), { height: 360, fit: 'fill' }),
          next,
          eyebrow('JUST LANDED', '#7a5a30'),
          title('Discover Our New Collection', ARRIVALS.ink),
          divider('#b08d5b', 1, 20),
          text('Fresh styles. Timeless elegance. Find your next favourite today.', ARRIVALS.body),
          shopLink(ARRIVALS, 'Explore Collection'),
          later(ARRIVALS, 'Maybe later'),
          end,
        ],
        thankYou: [],
      });
    },
  },
  {
    id: 'exclusive-discount',
    name: 'Exclusive Discount',
    type: 'notification',
    create: () =>
      definition('exclusive-discount', 'notification', {
        style: defaultStyle({ width: vw(450), background: DISCOUNT.background }),
        subscribe: [
          art('gift', DISCOUNT.accent, 28, '#f1dcb5'),
          eyebrow('A SPECIAL OFFER FOR YOU', DISCOUNT.accent),
          big('20% OFF', DISCOUNT.ink),
          sub('Your Next Purchase', DISCOUNT.ink),
          text('Enjoy exclusive savings on your favourite products.', DISCOUNT.body),
          note('USE COUPON CODE', DISCOUNT.muted),
          code('SAVE20', '#8a6a4a'),
          shopLink(DISCOUNT, 'Shop Now'),
          note('Terms and conditions apply.', DISCOUNT.muted),
          later(DISCOUNT),
        ],
        thankYou: [],
      }),
  },
  {
    id: 'flash-sale',
    name: 'Flash Sale',
    type: 'notification',
    create: () => {
      // The popup stops showing when the sale ends.
      const ends = new Date(Date.now() + 2 * DAY_MS).toISOString();
      return definition(
        'flash-sale',
        'notification',
        {
          style: defaultStyle({ width: vw(500), background: FLASH.background }),
          subscribe: [
            art('zap', FLASH.accent),
            eyebrow('LIMITED-TIME EVENT', FLASH.accent),
            big('FLASH SALE', FLASH.ink, 44),
            big('UP TO 60% OFF', FLASH.accent, 44),
            text('Your favourite products at unbeatable prices.', FLASH.body),
            note('HURRY! SALE ENDS IN', FLASH.muted),
            timer(ends, FLASH.accent, '#2e2e2e', '#e5e5e5'),
            shopLink(FLASH, 'Shop the Sale'),
            note('Available while stocks last.', FLASH.muted),
            later(FLASH, 'Continue browsing'),
          ],
          thankYou: [],
        },
        ends,
      );
    },
  },
  {
    id: 'store-announcement',
    name: 'Store Announcement',
    type: 'notification',
    create: () =>
      definition('store-announcement', 'notification', {
        style: defaultStyle({ width: vw(450), background: NOTICE.background }),
        subscribe: [
          art('megaphone', '#ffffff', 28, NOTICE.accent),
          eyebrow('IMPORTANT UPDATE', NOTICE.accent),
          title('Store Announcement', NOTICE.accent),
          sub('Festive Delivery Update', NOTICE.ink),
          text('Due to the festive season, orders may take an additional 2–3 days to reach you.', NOTICE.body),
          divider('#e5e7eb'),
          text('Thank you for your patience and continued support.', NOTICE.body),
          cta(NOTICE, 'Got It', 'close'),
        ],
        thankYou: [],
      }),
  },
];

// III. Spin to Win popups ----------------------------------------------------------------------------------------

/** The PDF's ten-slice wheel: seven prizes and three losing slices, 100% in all. */
const PRIZES: readonly WheelSlice[] = [
  { text: '5% OFF', coupon: 'SPIN5', chance: 25 },
  { text: '10% OFF', coupon: 'SPIN10', chance: 20 },
  { text: '15% OFF', coupon: 'SPIN15', chance: 10 },
  { text: '20% OFF', coupon: 'SPIN20', chance: 5 },
  { text: '25% OFF', coupon: 'SPIN25', chance: 3 },
  { text: '30% OFF', coupon: 'SPIN30', chance: 2 },
  { text: 'Free Shipping', coupon: 'FREESHIP', chance: 10 },
  { text: 'Try Again', coupon: '', chance: 10 },
  { text: 'Better Luck Next Time', coupon: '', chance: 10 },
  { text: 'Sorry, No Luck', coupon: '', chance: 5 },
];

interface WheelLook {
  /** Slice colors and the words on each, repeated round the wheel. */
  colors: string[];
  inks: string[];
  pointer: string;
  rim?: string;
  center?: PopupIcon;
}
const fill = (pattern: string[]): string[] => Array.from({ length: 10 }, (_, i) => pattern[i % pattern.length]);
const prizeWheel = (look: WheelLook): Block =>
  set(wheel(), {
    label: '',
    slices: PRIZES.map((s) => ({ ...s })),
    colors: fill(look.colors),
    textColor: look.inks[0],
    textColors: fill(look.inks),
    pointerColor: look.pointer,
    ...(look.rim ? { rimColor: look.rim } : {}),
    ...(look.center ? { centerIcon: look.center } : {}),
  });

/** The winning page: the reward and its code are filled in from the slice the wheel stopped on. */
const winning = (p: Palette): Block[] => [
  art('party', p.ink),
  title('Congratulations!', p.ink, 24),
  text('You have won', p.body),
  reward('20% OFF', p.ink, 44),
  text('Use your reward at checkout.', p.body),
  code('SPIN20', p.ink),
  shopLink(p, 'Shop Now'),
  note('Terms and conditions apply.', p.muted),
];
/** The losing page, for a slice without a coupon. */
const losing = (p: Palette): Block[] => [
  art('heart', p.ink),
  title('Better Luck Next Time!', p.ink, 24),
  text('Thank you for trying your luck. Explore our latest collections and discover more exciting offers.', p.body),
  shopLink(p, 'Continue Shopping'),
  later(p, 'Close'),
];
function spinDefinition(id: string, p: Palette, design: Pick<FormDesign, 'style' | 'subscribe'>, endAt: string | null = null): FormDefinition {
  const base = definition(id, 'newsletter', { ...design, thankYou: winning(p), losing: losing(p) }, endAt);
  // The prize is shown on the winning page.
  return { ...base, settings: { ...base.settings, afterSubmit: 'success' } };
}

const OCEAN: Palette = { background: '#ffffff', ink: '#00546f', body: '#4b5563', accent: '#00546f', accentInk: '#ffffff', muted: '#4b5563' };
const FESTIVE: Palette = {
  background: '#661c33', ink: '#fbe3b0', body: '#f6e7d8', accent: '#deb26a', accentInk: '#4a1023', muted: '#f6e7d8',
  field: { background: '#ffffff', borderColor: '#ffffff' },
};
const LUCKY: Palette = { background: '#f4ecfd', ink: '#4c2a85', body: '#5b4a72', accent: '#6f3fb3', accentInk: '#ffffff', muted: '#5b4a72' };
const MEGA: Palette = {
  background: '#1a1a1a', ink: '#ffffff', body: '#e5e5e5', accent: '#ffc23d', accentInk: '#1a1a1a', muted: '#d1d5db',
  field: { background: '#ffffff', borderColor: '#ffffff' },
};
const EMERALD: Palette = {
  background: '#173f35', ink: '#f5e6c4', body: '#e3ece7', accent: '#e0c48c', accentInk: '#173f35', muted: '#e3ece7',
  field: { background: '#ffffff', borderColor: '#ffffff' },
};

const SPINS: FormTemplate[] = [
  {
    id: 'classic-spin',
    name: 'Classic Spin to Win',
    type: 'newsletter',
    create: () => {
      const [start, next, end] = columns({ split: 50, background: '#e9f2f8', valign: 'middle', mobile: 'stack' });
      return spinDefinition('classic-spin', OCEAN, {
        style: defaultStyle({ width: vw(700), background: OCEAN.background }),
        subscribe: [
          start,
          prizeWheel({ colors: ['#00546f', '#f2f8fc'], inks: ['#ffffff', '#00546f'], pointer: '#ea7a12', center: 'star' }),
          next,
          eyebrow('TRY YOUR LUCK', OCEAN.ink),
          title('Spin to Win!', OCEAN.ink),
          text('Enter your email and spin the wheel to unlock exciting rewards.', OCEAN.body),
          field(OCEAN, 'firstName', 'Your name (optional)', false, 'Name'),
          field(OCEAN, 'email', 'Email address', true),
          cta(OCEAN, 'Spin the Wheel'),
          consent(CONSENT),
          later(OCEAN),
          end,
        ],
      });
    },
  },
  {
    id: 'festive-wheel',
    name: 'Festive Fortune Wheel',
    type: 'newsletter',
    create: () => {
      const [start, next, end] = columns({ split: 55, valign: 'middle', mobile: 'stack' });
      return spinDefinition('festive-wheel', FESTIVE, {
        style: defaultStyle({ width: vw(750), background: FESTIVE.background }),
        subscribe: [
          eyebrow('CELEBRATE & WIN', '#f2c26b'),
          title('Festive Fortune Wheel', FESTIVE.ink),
          start,
          sub('Your Festive Gift Awaits!', FESTIVE.ink),
          text('Celebrate the season with special discounts and surprise rewards.', FESTIVE.body),
          field(FESTIVE, 'firstName', 'Enter your name', false, 'Name'),
          field(FESTIVE, 'email', 'Enter your email', true, 'Email'),
          cta(FESTIVE, 'Try My Luck'),
          consent(CONSENT),
          later(FESTIVE, 'Maybe later'),
          next,
          prizeWheel({ colors: ['#8c2440', '#deb26a'], inks: ['#fff3d6', '#4a1023'], pointer: '#f2d08c', rim: '#b08840', center: 'sparkles' }),
          end,
          note('Exclusive festive rewards · Terms and conditions apply.', '#f2c26b'),
        ],
      });
    },
  },
  {
    id: 'lucky-rewards',
    name: 'Lucky Rewards',
    type: 'newsletter',
    create: () =>
      spinDefinition('lucky-rewards', LUCKY, {
        style: defaultStyle({ width: vw(450), background: LUCKY.background }),
        subscribe: [
          art('gift', LUCKY.accent),
          title('Feeling Lucky?', LUCKY.ink),
          text('Give the wheel a spin and discover your surprise reward!', LUCKY.body),
          prizeWheel({
            colors: ['#6f3fb3', '#ffd59e', '#dccbf3', '#f7a8c8', '#4c2a85'],
            inks: ['#ffffff', '#4c2a85', '#4c2a85', '#4c2a85', '#ffffff'],
            pointer: '#f5a54a',
            center: 'gift',
          }),
          field(LUCKY, 'email', 'Enter your email address', true, 'Email'),
          cta(LUCKY, 'Spin & Reveal'),
          consent(CONSENT),
          later(LUCKY),
        ],
      }),
  },
  {
    id: 'mega-spin',
    name: 'Mega Spin Challenge',
    type: 'newsletter',
    create: () => {
      // The campaign ends with the countdown, and so does the popup.
      const ends = new Date(Date.now() + 2 * DAY_MS).toISOString();
      const [start, next, end] = columns({ split: 45, valign: 'middle', mobile: 'stack' });
      return spinDefinition(
        'mega-spin',
        MEGA,
        {
          style: defaultStyle({ width: vw(750), background: MEGA.background }),
          subscribe: [
            start,
            prizeWheel({ colors: ['#ffc23d', '#2d2d2d', '#ffc23d', '#d62a1e'], inks: ['#1a1a1a', '#ffffff', '#1a1a1a', '#ffffff'], pointer: '#e03a26', rim: '#ffc23d', center: 'zap' }),
            next,
            eyebrow('LIMITED-TIME CHALLENGE', MEGA.accent),
            title('MEGA SPIN', MEGA.ink),
            big('WIN UP TO 30% OFF', MEGA.accent, 40),
            text('Spin the wheel before the offer ends!', MEGA.body),
            timer(ends, MEGA.accent, '#333333', '#e5e5e5'),
            field(MEGA, 'email', 'Enter your email', true, 'Email'),
            cta(MEGA, 'Spin Now'),
            consent(CONSENT),
            later(MEGA, 'Continue browsing'),
            end,
          ],
        },
        ends,
      );
    },
  },
  {
    id: 'vip-reward-wheel',
    name: 'VIP Reward Wheel',
    type: 'newsletter',
    create: () => {
      const [start, next, end] = columns({ split: 50, valign: 'middle', mobile: 'stack' });
      return spinDefinition('vip-reward-wheel', EMERALD, {
        style: defaultStyle({ width: vw(700), background: EMERALD.background, frame: '#c8a96a' }),
        subscribe: [
          art('crown', GOLD),
          eyebrow('EXCLUSIVELY FOR YOU', GOLD),
          title('The VIP Reward Wheel', EMERALD.ink),
          divider('#8a7a55'),
          start,
          prizeWheel({ colors: ['#e0c48c', '#24574a'], inks: ['#173f35', '#f5e6c4'], pointer: GOLD, rim: '#b89a5e', center: 'crown' }),
          next,
          sub('Unlock Your Exclusive Reward', EMERALD.ink),
          text('A little surprise to make your shopping experience more special.', EMERALD.body),
          field(EMERALD, 'firstName', 'Full name', false),
          field(EMERALD, 'email', 'Email address', true),
          cta(EMERALD, 'Reveal My Reward'),
          consent(CONSENT),
          later(EMERALD, 'Maybe later'),
          end,
        ],
      });
    },
  },
];

// IV. Multi-step popups ------------------------------------------------------------------------------------------

/** A form in steps: a back arrow on every step after the first, and the subscribe page named as in the PDF. */
function steps(id: string, p: Palette, last: string, subscribe: Block[], thankYou: Block[]): FormDefinition {
  return definition(id, 'newsletter', {
    style: defaultStyle({ width: vw(id === 'vip-steps' ? 480 : 450), background: p.background, backArrow: true }),
    subscribe,
    thankYou,
    subscribeName: last,
  });
}

const PEACH: Palette = { background: '#fcf1e3', ink: '#6e3f1f', body: '#6b4c35', accent: '#87502a', accentInk: '#ffffff', muted: '#6b4c35' };
const LILAC: Palette = { background: '#f4effb', ink: '#4c2a85', body: '#5b4a72', accent: '#6f4ea1', accentInk: '#ffffff', muted: '#5b4a72' };
const ROSE: Palette = { background: '#fce8ec', ink: '#8a3553', body: '#7a4a5a', accent: '#a8506b', accentInk: '#ffffff', muted: '#7a4a5a' };
const QUIZ: Palette = { background: '#e8f1f7', ink: '#00465d', body: '#3f5563', accent: '#00546f', accentInk: '#ffffff', muted: '#3f5563' };
const benefit = (value: string): Block => text(`✓  ${value}`, VIP.body, 14, 'left');

const MULTI_STEPS: FormTemplate[] = [
  {
    id: 'welcome-subscribe',
    name: 'Welcome & Subscribe',
    type: 'newsletter',
    create: () =>
      steps(
        'welcome-subscribe',
        PEACH,
        'Subscribe',
        [
          art('gift', PEACH.accent),
          eyebrow('A GIFT FOR YOUR FIRST ORDER', PEACH.accent),
          big('10% OFF', PEACH.ink),
          sub('Welcome to Our Store!', PEACH.ink),
          text('Enjoy a special discount on your first purchase.', PEACH.body),
          cta(PEACH, 'Yes, I Want 10% OFF', 'next'),
          later(PEACH),
          progress('dots', PEACH.accent),
          pageBreak('Welcome Offer'),
          art('mail', PEACH.accent),
          title('Unlock Your Offer', PEACH.ink, 24),
          text('Enter your email to receive your welcome discount.', PEACH.body),
          field(PEACH, 'email', 'Email address *', true),
          consent(CONSENT),
          cta(PEACH, 'Get My Discount'),
          progress('dots', PEACH.accent),
        ],
        [
          art('check', PEACH.accent),
          title('Your Discount Is Ready!', PEACH.ink, 24),
          text('Use this coupon at checkout.', PEACH.body),
          code('WELCOME10', PEACH.ink),
          shopLink(PEACH, 'Shop Now'),
        ],
      ),
  },
  {
    id: 'personalized-offers',
    name: 'Personalized Offers',
    type: 'newsletter',
    create: () =>
      steps(
        'personalized-offers',
        LILAC,
        'Contact Details',
        [
          art('heart', LILAC.accent),
          title('What Do You Love?', LILAC.ink, 24),
          text('Select your favourite collections.', LILAC.body),
          choice('checkbox', 'Favourite collections', ["Women's Fashion", "Men's Fashion", "Kids' Collection", 'Accessories']),
          cta(LILAC, 'Continue', 'next'),
          progress('numbers', LILAC.ink),
          pageBreak('Select Preferences'),
          art('user', LILAC.accent),
          title("Let's Get to Know You", LILAC.ink, 24),
          text('Tell us a little about yourself.', LILAC.body),
          field(LILAC, 'firstName', 'First name *', true),
          field(LILAC, 'lastName', 'Last name (optional)', false),
          cta(LILAC, 'Continue', 'next'),
          progress('numbers', LILAC.ink),
          pageBreak('Personal Details'),
          art('mail', LILAC.accent),
          title('Stay Connected', LILAC.ink, 24),
          text('Receive updates based on your interests.', LILAC.body),
          field(LILAC, 'email', 'Email address *', true),
          consent('I agree to receive personalized marketing emails.'),
          cta(LILAC, 'Join Now'),
          progress('numbers', LILAC.ink),
        ],
        [
          art('party', LILAC.accent),
          title("You're All Set!", LILAC.ink, 24),
          text('Look forward to offers and updates selected for your interests.', LILAC.body),
          shopLink(LILAC, 'Explore Collection'),
        ],
      ),
  },
  {
    id: 'birthday-rewards',
    name: 'Birthday Rewards',
    type: 'newsletter',
    create: () =>
      steps(
        'birthday-rewards',
        ROSE,
        'Email Collection',
        [
          art('cake', ROSE.accent, 56),
          title('Make Your Birthday Special!', ROSE.ink, 24),
          text('Join our birthday list and receive a special surprise.', ROSE.body),
          cta(ROSE, 'Count Me In', 'next'),
          later(ROSE, 'Maybe later'),
          progress('numbers', ROSE.ink),
          pageBreak('Birthday Invitation'),
          art('calendar', ROSE.accent),
          title('When Is Your Birthday?', ROSE.ink, 24),
          text("We'd love to celebrate with you.", ROSE.body),
          field(ROSE, 'firstName', 'Your name *', true),
          input('birthday', 'Birthday', true),
          note('Birth year is not required.', ROSE.body),
          cta(ROSE, 'Continue', 'next'),
          progress('numbers', ROSE.ink),
          pageBreak('Birthday Details'),
          art('gift', ROSE.accent),
          title('Where Should We Send Your Gift?', ROSE.ink, 24),
          text('Enter your email to receive your birthday offer.', ROSE.body),
          field(ROSE, 'email', 'Email address *', true),
          consent('I agree to receive birthday offers and marketing emails.'),
          cta(ROSE, 'Save My Birthday'),
          progress('numbers', ROSE.ink),
        ],
        [
          art('cake', ROSE.accent),
          title('Your Birthday Is on Our List!', ROSE.ink, 24),
          text('Keep an eye on your inbox for a special birthday surprise.', ROSE.body),
          cta(ROSE, 'Continue Shopping', 'close'),
        ],
      ),
  },
  {
    id: 'vip-steps',
    // The PDF names it as the newsletter; form names are unique in a store, so this one says what it is.
    name: 'VIP Early Access (Multi-step)',
    type: 'newsletter',
    create: () =>
      steps(
        'vip-steps',
        VIP,
        'Mobile Registration',
        [
          art('crown', GOLD),
          eyebrow("YOU'RE INVITED", GOLD),
          title('Become a VIP', VIP.ink, 24),
          benefit('Early access to new arrivals'),
          benefit('Exclusive promotional offers'),
          benefit('Special sale announcements'),
          cta(VIP, 'Join the VIP List', 'next'),
          later(VIP),
          progress('numbers', VIP.ink),
          pageBreak('VIP Invitation'),
          art('mail', GOLD),
          title('Join Our Community', VIP.ink, 24),
          text('Be the first to hear about our exclusive collections.', VIP.body),
          field(VIP, 'firstName', 'Full name *', true),
          field(VIP, 'email', 'Email address *', true),
          consent(CONSENT),
          cta(VIP, 'Continue', 'next'),
          progress('numbers', VIP.ink),
          pageBreak('Email Registration'),
          art('phone', GOLD),
          title('Never Miss an Update', VIP.ink, 24),
          text('Receive exclusive updates on your mobile.', VIP.body),
          field(VIP, 'phone', 'Mobile number', false),
          set(consent('I agree to receive SMS marketing messages.'), { channel: 'sms' }),
          cta(VIP, 'Complete Registration'),
          // Skipping the phone still completes the email registration.
          button('Skip this step', VIP.background, 'skip', '', VIP.ink),
          progress('numbers', VIP.ink),
        ],
        [
          art('crown', GOLD),
          title('Welcome to the VIP List!', VIP.ink, 24),
          text('Get ready for exclusive offers and early access to our latest collections.', VIP.body),
          shopLink(VIP, 'Explore Now'),
        ],
      ),
  },
  {
    id: 'shopping-quiz',
    name: 'Customer Shopping Quiz',
    type: 'newsletter',
    create: () =>
      steps(
        'shopping-quiz',
        QUIZ,
        'Contact Collection',
        [
          progress('bar', QUIZ.accent),
          art('bag', QUIZ.accent),
          title('What Are You Shopping For?', QUIZ.ink, 24),
          text('Choose the option that suits you.', QUIZ.body),
          choice('radio', 'Shopping interest', ['Everyday essentials', 'Festive collections', 'Special occasions', 'Gifts for someone'], true),
          cta(QUIZ, 'Next', 'next'),
          pageBreak('Shopping Interest'),
          progress('bar', QUIZ.accent),
          art('wallet', QUIZ.accent),
          title("What's Your Budget?", QUIZ.ink, 24),
          text('Find offers that match your preferences.', QUIZ.body),
          choice('radio', 'Budget', ['Below ₹1,000', '₹1,000 – ₹2,500', '₹2,500 – ₹5,000', 'Above ₹5,000'], true),
          cta(QUIZ, 'Next', 'next'),
          pageBreak('Budget Preference'),
          progress('bar', QUIZ.accent),
          art('sparkles', QUIZ.accent),
          title('Your Offer Is Almost Ready!', QUIZ.ink, 24),
          text('Enter your email to unlock your shopping reward.', QUIZ.body),
          field(QUIZ, 'email', 'Email address *', true),
          consent('I agree to receive promotional emails.'),
          cta(QUIZ, 'Reveal My Offer'),
        ],
        [
          art('gift', QUIZ.accent),
          title("Here's Your Reward!", QUIZ.ink, 24),
          big('15% OFF', QUIZ.ink, 44),
          text('Enjoy a special discount on eligible products.', QUIZ.body),
          code('SHOP15', QUIZ.accent),
          shopLink(QUIZ, 'Explore Products'),
        ],
      ),
  },
];

export const TEMPLATES: readonly FormTemplate[] = [...NEWSLETTERS, ...NOTIFICATIONS, ...SPINS, ...MULTI_STEPS];

/**
 * The least a form can be: what a new template starts from. Spin to Win and Multi-step are newsletters that start
 * with a wheel of fortune (and a winning and a losing page), or with a Step 1 page before the subscribe page.
 */
export function blankDefinition(kind: FormType | TemplateCategory): FormDefinition {
  if (kind === 'spin' || kind === 'multistep') {
    const base = blankDefinition('newsletter');
    const [first, ...rest] = base.design.subscribe;
    if (kind === 'spin') {
      const submit = rest.map((b) => (b.kind === 'button' ? { ...b, label: 'Spin the wheel' } : b));
      const ink = '#111827';
      return {
        ...base,
        design: {
          ...base.design,
          subscribe: [first, wheel(), ...submit],
          thankYou: [heading('Congratulations!'), text('You have won'), reward('20% OFF', ink), coupon('SPIN20'), button('Continue shopping', ink, 'close')],
          losing: [heading('Better luck next time!'), text('Thanks for playing.'), button('Continue shopping', ink, 'close')],
        },
        // The prize is shown on the winning page.
        settings: { ...base.settings, afterSubmit: 'success' },
      };
    }
    const step1: Block[] = [heading('Step 1'), button('Continue', '#111827', 'next'), { id: newId(), kind: 'step' }];
    return { ...base, design: { ...base.design, style: { ...base.design.style, backArrow: true }, subscribe: [...step1, first, ...rest] } };
  }
  const type = kind;
  const news = type === 'newsletter';
  return {
    type,
    templateId: 'blank',
    design: {
      style: defaultStyle(news ? {} : { layout: 'flyout', width: 25 }),
      subscribe: news
        ? [heading('Heading'), input('email', 'Email', true, 'you@example.com'), consent(CONSENT), button('Subscribe')]
        : [heading('Heading', '#111827', 20, 'left'), button('Close', '#111827', 'close')],
      thankYou: news ? [heading('Thank you!'), button('Continue shopping', '#111827', 'close')] : [],
      confetti: news,
    },
    trigger: defaultTrigger(),
    settings: news ? defaultSettings() : { ...defaultSettings(), afterSubmit: 'hide' },
  };
}

export const templateById = (id: string): FormTemplate | undefined => TEMPLATES.find((t) => t.id === id);

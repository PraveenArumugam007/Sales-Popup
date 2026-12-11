import { describe, expect, it } from 'vitest';
import { chanceTotal, paintColor, resultPage, thankYouLook, type Block, type FormDefinition } from '../models/form.models';
import { stepPages } from '../steps';
import { TEMPLATES, blankDefinition, templateById, templateCategory } from './templates';

// "Popups - Pre-defined Templates.pdf", in its order.
const NEWSLETTER = ['Classic Newsletter', 'Welcome Offer', 'Image with Newsletter', 'Limited-Time Offer', 'VIP Early Access'];
const NOTIFICATION = ['Promotional Poster', 'New Arrivals', 'Exclusive Discount', 'Flash Sale', 'Store Announcement'];
const SPIN = ['Classic Spin to Win', 'Festive Fortune Wheel', 'Lucky Rewards', 'Mega Spin Challenge', 'VIP Reward Wheel'];
const MULTI_STEP: Record<string, string[]> = {
  'Welcome & Subscribe': ['Welcome Offer', 'Subscribe'],
  'Personalized Offers': ['Select Preferences', 'Personal Details', 'Contact Details'],
  'Birthday Rewards': ['Birthday Invitation', 'Birthday Details', 'Email Collection'],
  'VIP Early Access (Multi-step)': ['VIP Invitation', 'Email Registration', 'Mobile Registration'],
  'Customer Shopping Quiz': ['Shopping Interest', 'Budget Preference', 'Contact Collection'],
};
const inCategory = (category: string) => TEMPLATES.filter((t) => templateCategory(t.create()) === category);
const named = (category: string) => inCategory(category).map((t) => t.name);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Each block with the color behind it: the page's, or a filled first column's. */
function onBackground(blocks: readonly Block[], page: string): [Block, string][] {
  let behind = page;
  return blocks.map((b) => {
    if (b.kind === 'column') behind = b.role === 'start' && b.background ? b.background : page;
    return [b, behind];
  });
}
function pagesOf(d: FormDefinition): [Block[], string][] {
  const { design } = d;
  return [
    [design.subscribe, paintColor(design.style.background, '#ffffff')],
    [design.thankYou, paintColor(thankYouLook(design.style, design.thankYouBackground).background, '#ffffff')],
    [design.losing ?? [], paintColor(thankYouLook(design.style, design.losingBackground).background, '#ffffff')],
  ];
}

describe('templates', () => {
  it('has the twenty templates of the requirement, five of each kind, in its order', () => {
    expect(named('newsletter')).toEqual(NEWSLETTER);
    expect(named('notification')).toEqual(NOTIFICATION);
    expect(named('spin')).toEqual(SPIN);
    expect(named('multistep')).toEqual(Object.keys(MULTI_STEP));
    expect(TEMPLATES).toHaveLength(20);
    // Each becomes a form of that name, and a store's form names are unique.
    expect(new Set(TEMPLATES.map((t) => t.name.toLowerCase())).size).toBe(TEMPLATES.length);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });

  it('gives a form in steps its steps, a progress indicator on each and a back arrow', () => {
    for (const [name, pages] of Object.entries(MULTI_STEP)) {
      const definition = TEMPLATES.find((t) => t.name === name)!.create();
      expect(stepPages(definition.design).map((p) => p.name)).toEqual(pages);
      expect(definition.design.style.backArrow).toBe(true);
      const steps = stepPages(definition.design).map((p) => definition.design.subscribe.slice(p.start, p.end));
      for (const step of steps) expect(step.some((b) => b.kind === 'progress')).toBe(true);
      expect(definition.design.thankYou.length).toBeGreaterThan(0);
    }
  });

  it('lets the VIP form be completed without the phone, with SMS consent asked on its own', () => {
    const vip = templateById('vip-steps')!.create();
    const last = stepPages(vip.design).at(-1)!;
    const step = vip.design.subscribe.slice(last.start, last.end);
    expect(step.some((b) => b.kind === 'button' && b.action === 'skip')).toBe(true);
    expect(step.some((b) => b.kind === 'input' && b.field === 'phone' && !b.required)).toBe(true);
    expect(step.some((b) => b.kind === 'consent' && b.channel === 'sms')).toBe(true);
  });

  it('gives every Spin to Win the ten-slice wheel, a winning and a losing page', () => {
    for (const template of inCategory('spin')) {
      const { design, settings } = template.create();
      const wheel = design.subscribe.find((b) => b.kind === 'wheel');
      expect(wheel?.kind === 'wheel' && wheel.slices).toHaveLength(10);
      if (wheel?.kind === 'wheel') expect(chanceTotal(wheel.slices)).toBe(100);
      expect(design.thankYou.some((b) => b.kind === 'reward')).toBe(true);
      expect(design.losing?.length).toBeGreaterThan(0);
      // The prize is shown on the winning page.
      expect(settings.afterSubmit).toBe('success');
      // A losing slice gets the losing page; a winning one its reward and code.
      expect(resultPage(design, { slice: 7, text: 'Try Again', coupon: '' }).blocks).toBe(design.losing);
      const won = resultPage(design, { slice: 1, text: '10% OFF', coupon: 'SPIN10' }).blocks;
      expect(won.find((b) => b.kind === 'reward')).toMatchObject({ text: '10% OFF' });
      expect(won.find((b) => b.kind === 'coupon')).toMatchObject({ code: 'SPIN10' });
    }
  });

  it('keeps notifications free of fields and thank-you pages', () => {
    for (const template of inCategory('notification')) {
      const { design, settings } = template.create();
      expect(design.subscribe.some((b) => b.kind === 'input' || b.kind === 'consent' || b.kind === 'choice')).toBe(false);
      expect(design.thankYou).toEqual([]);
      expect(settings.afterSubmit).toBe('hide');
    }
  });

  it('ends a time-limited popup with its countdown', () => {
    for (const id of ['limited-time-offer', 'flash-sale', 'mega-spin']) {
      const { design, trigger } = templateById(id)!.create();
      const timer = design.subscribe.find((b) => b.kind === 'countdown');
      expect(timer?.kind === 'countdown' && timer.endsAt).toBe(trigger.endAt);
    }
  });

  it('no two look the same', () => {
    const looks = TEMPLATES.map((t) => {
      const { style, subscribe } = t.create().design;
      return JSON.stringify([style, subscribe.map((b) => (b.kind === 'button' ? b.background : b.kind === 'wheel' ? b.colors.join() : b.kind))]);
    });
    expect(new Set(looks).size).toBe(looks.length);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))('%s is readable (WCAG AA)', (_name, template) => {
    for (const [blocks, page] of pagesOf(template.create())) {
      for (const [b, behind] of onBackground(blocks, page)) {
        if (b.kind === 'heading' || b.kind === 'text' || b.kind === 'reward' || b.kind === 'nothanks') {
          expect(contrast(b.color, behind)).toBeGreaterThanOrEqual(4.5);
        }
        if (b.kind === 'countdown') expect(contrast(b.color, paintColor(b.background, behind))).toBeGreaterThanOrEqual(4.5);
        if (b.kind === 'button') {
          const fill = paintColor(b.background, behind);
          expect(contrast(b.color, fill)).toBeGreaterThanOrEqual(4.5);
          // A button in the page's own color reads as a link: its words carry it.
          if (fill !== behind) expect(contrast(fill, behind)).toBeGreaterThanOrEqual(3);
        }
        if (b.kind === 'wheel') {
          b.colors.forEach((slice, i) => expect(contrast(b.textColors?.[i] ?? b.textColor, slice)).toBeGreaterThanOrEqual(4.5));
        }
        if (b.kind === 'icon' && b.background) expect(contrast(b.color, b.background)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('a blank template of each type is of that type', () => {
    for (const kind of ['newsletter', 'notification', 'spin', 'multistep'] as const) expect(templateCategory(blankDefinition(kind))).toBe(kind);
    const spin = blankDefinition('spin');
    expect(spin.settings.afterSubmit).toBe('success');
    expect(spin.design.thankYou.some((b) => b.kind === 'reward')).toBe(true);
    expect(spin.design.losing?.length).toBeGreaterThan(0);
    expect(stepPages(blankDefinition('multistep').design).map((p) => p.name)).toEqual(['Step 1', 'Subscribe page']);
  });

  it('gives a fresh copy every time', () => {
    const template = templateById('welcome-offer')!;
    template.create().design.subscribe.length = 0;
    expect(template.create().design.subscribe.length).toBeGreaterThan(0);
  });
});

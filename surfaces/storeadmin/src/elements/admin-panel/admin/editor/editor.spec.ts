import { describe, expect, it } from 'vitest';
import type { Block } from '@shared/forms/models/form.models';
import { columns, createBlock, createBlocks } from '@shared/forms/templates/blocks';
import { EditHistory, MERGE_MS } from './history';
import { BASIC_TILES, FORM_TILES, applyEdit, blockText, canDuplicate, nameOf, nextOption, sectionsOf, tileBlocked, tileField, valueOf, visibleSections, type Field } from './settings';

const field = (block: Block, key: string): Field => {
  const found = sectionsOf(block)
    .flatMap((s) => s.fields)
    .find((f) => f.key === key);
  if (!found) throw new Error(`no field ${key}`);
  return found;
};

describe('component settings', () => {
  it('has the sections of the PDF for each component', () => {
    const titles = (b: Block) => sectionsOf(b).map((s) => s.title);
    expect(titles(createBlock('heading'))).toEqual(['Heading', 'General']);
    expect(titles(createBlock('text'))).toEqual(['Text', 'General']);
    expect(titles(createBlock('button'))).toEqual(['Action', 'Button options', 'Spacing', 'Border', 'Rounded border', 'General']);
    expect(titles(createBlock('image'))).toEqual(['Image', 'Style']);
    expect(titles(createBlock('countdown'))).toEqual(['Time settings', 'Unit labels', 'Style', 'General']);
    expect(titles(createBlock('coupon'))).toEqual(['Coupon configuration', 'Background', 'Border', 'General']);
    expect(titles(createBlock('input', [], 'phone'))).toEqual(['Input', 'Text', 'Background', 'Border', 'General']);
    expect(titles(createBlock('nothanks'))).toEqual(['Text', 'General']);
  });
  it('Skip step is not offered beside a required field, and no field becomes required beside Skip step (MS-06)', () => {
    const context = { usedFields: [], canSubmit: true, inSteps: true };
    const actions = (b: Block, extra: object) =>
      visibleSections(b, { ...context, ...extra }).flatMap((s) => s.fields).find((f) => f.key === 'action')!.options!.map(([v]) => v);
    const button = createBlock('button') as Block;
    expect(actions(button, {})).toContain('skip');
    expect(actions(button, { stepRequired: true })).not.toContain('skip');
    // A Skip step button keeps its own action, so it can be changed to another.
    expect(actions({ ...button, action: 'skip' } as Block, { stepRequired: true })).toContain('skip');
    const required = (b: Block) => visibleSections(b, { ...context, stepSkips: true }).flatMap((s) => s.fields).find((f) => f.key === 'required')!;
    const phone = createBlock('input', [], 'phone') as Block;
    expect(required(phone).blocked).toMatch(/Skip step/);
    expect(required({ ...phone, required: true } as Block).blocked).toBeUndefined();
  });
  it('coupon code: picked from a store discount keeps its id; typed by hand drops it', () => {
    const coupon = createBlock('coupon') as Block;
    const code = field(coupon, 'code');
    expect(code.type).toBe('coupon');
    const picked = applyEdit(coupon, code, { code: 'WELCOME10', discountId: '101' });
    expect(picked).toMatchObject({ code: 'WELCOME10', discountId: '101' });
    expect(valueOf(picked, code)).toEqual({ code: 'WELCOME10', discountId: '101' });
    const typed = applyEdit(picked, code, { code: 'WELCOME1' });
    expect(typed).toMatchObject({ code: 'WELCOME1' });
    expect(typed).not.toHaveProperty('discountId');
    expect(valueOf(typed, code)).toEqual({ code: 'WELCOME1' });
    // Cleared, it stays a (blank) code, as a text field does.
    expect(applyEdit(typed, code, { code: '' })).toMatchObject({ code: '' });
  });
  it('required fields offer "<label> is required." until the merchant writes their own message', () => {
    const email = { ...createBlock('input', [], 'email'), required: true } as Block;
    expect(field(email, 'message').placeholder).toBe('Email is required.');
  });
  it('phone: default country code; birthday: day and month order', () => {
    const phone = createBlock('input', [], 'phone') as Block;
    expect(valueOf(phone, field(phone, 'country'))).toBe('IN');
    expect(applyEdit(phone, field(phone, 'country'), 'US')).toMatchObject({ country: 'US' });
    const birthday = createBlock('input', [], 'birthday') as Block;
    expect(valueOf(birthday, field(birthday, 'order'))).toBe('dm');
    expect(applyEdit(birthday, field(birthday, 'order'), 'md')).toMatchObject({ order: 'md' });
  });
  it('questions: options chosen at first, kept to real options, and a layout', () => {
    const q = { ...createBlock('choice'), options: ['A', 'B', 'C'] } as Block;
    const ticked = applyEdit(q, field(q, 'selected'), ['A', 'C']);
    expect(ticked).toMatchObject({ selected: ['A', 'C'] });
    expect(applyEdit(ticked, field(ticked, 'options'), ['A', 'B'])).toMatchObject({ selected: ['A'] });
    expect(applyEdit(ticked, field(ticked, 'selected'), [])).not.toHaveProperty('selected');
    const radio = applyEdit(ticked, field(ticked, 'control'), 'radio');
    expect(radio).toMatchObject({ selected: ['A'] });
    expect(valueOf(radio, field(radio, 'selectedOne'))).toBe('A');
    expect(applyEdit(radio, field(radio, 'selectedOne'), '')).not.toHaveProperty('selected');
    expect(applyEdit(q, field(q, 'layout'), 'grid')).toMatchObject({ layout: 'grid' });
  });
  it('a button border can have its own color and style on each side', () => {
    const b = { ...createBlock('button'), border: { color: '#ff0000', width: 2, style: 'dashed' } } as Block;
    const each = applyEdit(b, field(b, 'borderEach'), true);
    expect(valueOf(each, field(each, 'borderEach'))).toBe(true);
    expect(each).toMatchObject({ border: { each: { top: { color: '#ff0000', style: 'dashed' }, left: { color: '#ff0000', style: 'dashed' } } } });
    expect(applyEdit(each, field(each, 'border.each.left.style'), 'dotted')).toMatchObject({ border: { each: { left: { style: 'dotted' }, top: { style: 'dashed' } } } });
    expect((applyEdit(each, field(each, 'borderEach'), false) as { border: object }).border).not.toHaveProperty('each');
  });
  it('countdown number and label sizes; a No thanks background', () => {
    const c = createBlock('countdown') as Block;
    expect(valueOf(c, field(c, 'numberSize'))).toBe(24);
    expect(applyEdit(c, field(c, 'labelSize'), 14)).toMatchObject({ labelSize: 14 });
    const n = createBlock('nothanks') as Block;
    expect(applyEdit(n, field(n, 'background'), { paint: '#eeeeee', image: null })).toMatchObject({ background: '#eeeeee' });
  });
  it('a new option gets the first unused "Option N"', () => {
    expect(nextOption(['Option 1', 'Option 2'])).toBe('Option 3');
    expect(nextOption(['Shoes', 'Option 3'])).toBe('Option 4');
    expect(nextOption([])).toBe('Option 1');
  });
  it('a question has an option padding setting', () => {
    const q = createBlock('choice') as Block;
    expect(valueOf(q, field(q, 'optionPadding'))).toEqual([8, 12, 8, 12]);
    expect(applyEdit(q, field(q, 'optionPadding'), [4, 4, 4, 4])).toMatchObject({ optionPadding: [4, 4, 4, 4] });
  });
  it("an icon's background, border and rounded corners", () => {
    const icon = { ...createBlock('icon'), background: undefined } as Block;
    const keys = (b: Block) => visibleSections(b).flatMap((s) => s.fields.map((f) => f.key));
    // A bare icon: no circle controls, the border off, nothing to round.
    expect(sectionsOf(icon).flatMap((s) => s.fields).some((f) => f.type === 'clear')).toBe(false);
    expect(valueOf(icon, field(icon, 'border'))).toBe(false);
    expect(keys(icon)).toEqual(expect.arrayContaining(['background', 'border']));
    expect(keys(icon)).not.toEqual(expect.arrayContaining(['borderColor']));
    expect(keys(icon)).not.toContain('borderWidth');
    expect(keys(icon)).not.toContain('radius');
    // A border: its color (the icon's, until chosen) and width, and the rounding.
    const bordered = applyEdit(icon, field(icon, 'border'), true);
    expect(keys(bordered)).toEqual(expect.arrayContaining(['borderColor', 'borderWidth', 'radius']));
    expect(valueOf(bordered, field(bordered, 'borderColor'))).toBe((icon as { color: string }).color);
    expect(valueOf(bordered, field(bordered, 'radius'))).toBe(50);
    // A background alone also has rounded corners; a transparent one does not.
    const filled = applyEdit(icon, field(icon, 'background'), { paint: '#fde68a', image: null });
    expect(keys(filled)).toContain('radius');
    expect(keys({ ...icon, background: { type: 'transparent' } } as Block)).not.toContain('radius');
  });
  it("a question's border can be turned off, which hides its color and width", () => {
    const q = createBlock('choice') as Block;
    expect(valueOf(q, field(q, 'border'))).toBe(true);
    const keys = (b: Block) => visibleSections(b).flatMap((s) => s.fields.map((f) => f.key));
    expect(keys(q)).toEqual(expect.arrayContaining(['border', 'borderColor', 'borderWidth', 'radius']));
    const off = applyEdit(q, field(q, 'border'), false);
    expect(keys(off)).toEqual(expect.arrayContaining(['border', 'radius']));
    expect(keys(off)).not.toContain('borderColor');
    expect(keys(off)).not.toContain('borderWidth');
  });
  it('every component background is Solid, Gradient or Transparent; only the wheel adds Image', () => {
    const paintFields = (b: Block) =>
      sectionsOf(b)
        .flatMap((s) => s.fields)
        .filter((f) => f.key === 'background');
    for (const kind of ['button', 'countdown', 'coupon', 'choice', 'wheel', 'icon'] as const) expect(paintFields(createBlock(kind)).map((f) => f.type)).toContain('paint');
    expect(paintFields(createBlock('input', [], 'email')).map((f) => f.type)).toEqual(['paint']);
    expect(field(createBlock('wheel'), 'background').imageKey).toBe('image');
    expect(field(createBlock('button'), 'background').imageKey).toBeUndefined();
  });
  it('a background is a color, a gradient or nothing; a stored color stays a plain string', () => {
    const b = createBlock('button') as Block;
    const f = field(b, 'background');
    expect(valueOf(b, f)).toEqual({ paint: (b as { background: string }).background, image: null });
    const gradient = { type: 'gradient', from: '#ff0000', to: '#0000ff', angle: 45 } as const;
    expect(applyEdit(b, f, { paint: gradient, image: null })).toMatchObject({ background: gradient });
    expect(applyEdit(b, f, { paint: '#11223380', image: null })).toMatchObject({ background: '#11223380' });
    expect(applyEdit(b, f, { paint: { type: 'transparent' }, image: null })).toMatchObject({ background: { type: 'transparent' } });
  });
  it("the wheel's Image tile keeps its image; another tile removes it", () => {
    const w = { ...createBlock('wheel'), background: '#fef3c7' } as Block;
    const f = field(w, 'background');
    expect(valueOf(w, f)).toEqual({ paint: '#fef3c7', image: null });
    const chosen = applyEdit(w, f, { paint: '#fef3c7', image: '' });
    expect(valueOf(chosen, f)).toEqual({ paint: '#fef3c7', image: '' });
    const uploaded = applyEdit(chosen, f, { paint: '#fef3c7', image: 'asset:abc' });
    expect(uploaded).toMatchObject({ background: '#fef3c7', image: 'asset:abc' });
    const solid = applyEdit(uploaded, f, { paint: '#000000', image: null });
    expect(solid).toMatchObject({ background: '#000000' });
    expect('image' in solid).toBe(false);
    // A wheel without a background draws none: Transparent.
    const { background: _gone, ...bare } = w as Block & { background?: string };
    expect(valueOf(bare as Block, f)).toEqual({ paint: { type: 'transparent' }, image: null });
  });
  it('a heading level sets the size', () => {
    const h = createBlock('heading');
    const next = applyEdit(h, field(h, 'level'), 1);
    expect(next).toMatchObject({ level: 1, size: 32 });
  });
  it('writes inside objects, starting them complete', () => {
    const b = createBlock('button');
    const next = applyEdit(b, field(b, 'border.width'), [1, 2, 3, 4]);
    expect(next).toMatchObject({ border: { color: '#111827', width: [1, 2, 3, 4], style: 'solid' } });
    const c = createBlock('countdown');
    expect(applyEdit(c, field(c, 'labels.days'), 'DD')).toMatchObject({ labels: { days: 'DD' } });
  });
  it('the "not set" value is stored as nothing', () => {
    const img = { ...createBlock('image'), width: 50, height: 200 } as Block;
    const wide = applyEdit(img, field(img, 'width'), 100);
    expect('width' in wide).toBe(false);
    expect('height' in applyEdit(img, field(img, 'height'), 0)).toBe(false);
    // Below the smallest height, but not 0: raised to it.
    expect(applyEdit(img, field(img, 'height'), 10)).toMatchObject({ height: 40 });
  });
  it('button alignment: justify is the full width', () => {
    const b = createBlock('button');
    const f = field(b, 'buttonAlign');
    expect(valueOf(b, f)).toBe('justify');
    const left = applyEdit(b, f, 'left');
    expect(left).toMatchObject({ align: 'left', width: 50 });
    expect(valueOf(left, f)).toBe('left');
    const full = applyEdit(left, f, 'justify');
    expect(full).not.toHaveProperty('width');
    expect(full).not.toHaveProperty('align');
    expect(valueOf(full, f)).toBe('justify');
  });
  it('a dynamic timer gets a duration', () => {
    const c = createBlock('countdown');
    expect(applyEdit(c, field(c, 'mode'), 'dynamic')).toMatchObject({ mode: 'dynamic', duration: 86_400 });
  });
  it('shows a field only when it applies', () => {
    const input = createBlock('input', [], 'email');
    const shown = (b: Block) => visibleSections(b, { usedFields: [], canSubmit: true, inSteps: false }).flatMap((s) => s.fields.map((f) => f.key));
    expect(shown(input)).toContain('message');
    expect(shown({ ...input, required: false } as Block)).not.toContain('message');
    const button = createBlock('button');
    expect(shown(button)).not.toContain('url');
    expect(shown({ ...button, action: 'link' } as Block)).toContain('url');
  });
  it("a coupon's text and border colors start from the page's text color; the border follows its text color", () => {
    const coupon = createBlock('coupon');
    const fallbacks = (b: Block) =>
      visibleSections(b, { usedFields: [], canSubmit: true, inSteps: false, ink: '#ffffff' })
        .flatMap((s) => s.fields)
        .filter((f) => f.key === 'color' || f.key === 'borderColor')
        .map((f) => `${f.key}:${String(f.fallback)}`);
    expect(fallbacks(coupon)).toEqual(['color:#ffffff', 'borderColor:#ffffff']);
    expect(fallbacks({ ...coupon, color: '#ae8313' } as Block)).toEqual(['color:#ffffff', 'borderColor:#ae8313']);
    expect(applyEdit(coupon, field(coupon, 'color'), '#ae8313')).toMatchObject({ color: '#ae8313' });
  });
  it('offers each form field once, and no submit button where nothing is submitted', () => {
    const email = createBlock('input', [], 'email');
    const sections = visibleSections(email, { usedFields: ['email', 'phone'], canSubmit: false, inSteps: false });
    const asks = sections[0].fields.find((f) => f.key === 'field')!;
    expect(asks.options!.map(([v]) => v)).toEqual(['email', 'firstName', 'lastName', 'birthday']);
    const button = visibleSections(createBlock('button'), { usedFields: [], canSubmit: false, inSteps: false });
    const stepped = visibleSections(createBlock('button'), { usedFields: [], canSubmit: true, inSteps: true });
    expect(stepped[0].fields[0].options!.map(([v]) => v)).toEqual(['submit', 'close', 'link', 'next', 'prev', 'skip']);
    expect(button[0].fields[0].options!.map(([v]) => v)).toEqual(['close', 'link']);
  });
  it('names: the merchant’s own, else what it is', () => {
    expect(nameOf(createBlock('input', [], 'phone'))).toBe('Phone number');
    expect(nameOf({ ...createBlock('heading'), name: 'Main title' } as Block)).toBe('Main title');
  });
});

describe('Add component', () => {
  const tile = (label: string) => [...BASIC_TILES, ...FORM_TILES].find((t) => t.label === label)!;
  it('"Name" adds the first name, then the last name', () => {
    expect(tileField(tile('Name'), [])).toBe('firstName');
    expect(tileField(tile('Name'), ['firstName'])).toBe('lastName');
    expect(tileField(tile('Name'), ['firstName', 'lastName'])).toBeNull();
  });
  it('says why a tile cannot be added', () => {
    const subscribe = { type: 'newsletter' as const, page: 'subscribe' as const, blocks: [createBlock('input', [], 'email')] };
    expect(tileBlocked(tile('Email'), subscribe)).toBe('Already on this page.');
    expect(tileBlocked(tile('Phone number'), subscribe)).toBe('');
    expect(tileBlocked(tile('Coupon'), subscribe)).toBe('Only on the thank-you page.');
    expect(tileBlocked(tile('Email'), { ...subscribe, page: 'thankYou', blocks: [] })).toBe('Only on the subscribe page of a newsletter form.');
    expect(tileBlocked(tile('Heading'), { ...subscribe, blocks: Array.from({ length: 30 }, () => createBlock('text')) })).toMatch(/up to 30/);
  });
  it('one wheel of fortune, on the subscribe page of a newsletter', () => {
    const subscribe = { type: 'newsletter' as const, page: 'subscribe' as const, blocks: [createBlock('input', [], 'email')] };
    expect(tileBlocked(tile('Wheel of fortune'), subscribe)).toBe('');
    expect(tileBlocked(tile('Wheel of fortune'), { ...subscribe, blocks: [createBlock('wheel')] })).toBe('Already on this page.');
    expect(tileBlocked(tile('Wheel of fortune'), { ...subscribe, page: 'thankYou', blocks: [] })).toMatch(/subscribe page of a newsletter/);
    expect(tileBlocked(tile('Wheel of fortune'), { ...subscribe, type: 'notification' })).toMatch(/subscribe page of a newsletter/);
    const wheel = createBlock('wheel');
    expect(canDuplicate(wheel, [wheel])).toBe(false);
    expect(sectionsOf(wheel).map((s) => s.title)).toEqual(['Wheel configuration', 'Padding', 'Layout', 'Background', 'Content alignment']);
  });
  it('Two columns: up to three a step, on every page, not with a side-by-side Layout; copied whole', () => {
    const element = () => createBlocks('column');
    const subscribe = { type: 'newsletter' as const, page: 'subscribe' as const, blocks: [] as Block[] };
    expect(tileBlocked(tile('Two columns'), subscribe)).toBe('');
    expect(tileBlocked(tile('Two columns'), { ...subscribe, page: 'thankYou' })).toBe('');
    const three = [...element(), ...element(), ...element()];
    expect(tileBlocked(tile('Two columns'), { ...subscribe, blocks: three, stepBlocks: three })).toMatch(/at most 3/);
    const layout = columns();
    expect(tileBlocked(tile('Two columns'), { ...subscribe, blocks: layout, stepBlocks: layout })).toMatch(/Stacked first/);
    expect(canDuplicate(three[0], three)).toBe(false);
    const one = element();
    expect(canDuplicate(one[0], one)).toBe(true);
    expect(canDuplicate(one[1], one)).toBe(false);
    expect(canDuplicate(layout[0], layout)).toBe(false);
    expect(nameOf(one[0])).toBe('Two columns');
    expect(sectionsOf(one[0]).map((s) => s.title)).toContain('Columns');
  });
  it('form fields, consent and coupons are not copied', () => {
    const blocks = [createBlock('input', [], 'email'), createBlock('heading')];
    expect(canDuplicate(blocks[0], blocks)).toBe(false);
    expect(canDuplicate(blocks[1], blocks)).toBe(true);
  });
});

describe('undo and redo', () => {
  it('goes back and forward', () => {
    const h = new EditHistory<number>();
    h.record(1, 'a', 0);
    h.record(2, 'b', 5000);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.canUndo).toBe(false);
    expect(h.redo(1)).toBe(2);
    expect(h.redo(2)).toBe(3);
    expect(h.canRedo).toBe(false);
  });
  it('quick changes to one setting are one step', () => {
    const h = new EditHistory<number>();
    h.record(1, 'size', 0);
    h.record(2, 'size', MERGE_MS / 2);
    h.record(3, 'size', MERGE_MS);
    expect(h.undo(4)).toBe(1);
    expect(h.canUndo).toBe(false);
  });
  it('a new change after undo drops the redo steps', () => {
    const h = new EditHistory<number>();
    h.record(1, '', 0);
    h.undo(2);
    h.record(1, '', 10);
    expect(h.canRedo).toBe(false);
  });
});

describe('the text editor in the settings', () => {
  it('keeps the plain words and, only when formatted, the markup', () => {
    const block = createBlock('heading');
    const field = visibleSections(block, { usedFields: [], canSubmit: false, inSteps: false })[0].fields.find((f) => f.key === 'text')!;
    expect(field.type).toBe('rich');
    const bold = applyEdit(block, field, { text: 'Big sale', rich: '<b>Big</b> sale' });
    expect(bold).toMatchObject({ text: 'Big sale', rich: '<b>Big</b> sale' });
    expect(valueOf(bold, field)).toEqual({ text: 'Big sale', rich: '<b>Big</b> sale' });
    expect('rich' in applyEdit(bold, field, { text: 'Big sale' })).toBe(false);
  });
  it('allows no links in a button', () => {
    const sections = visibleSections(createBlock('button'), { usedFields: [], canSubmit: true, inSteps: false });
    const label = sections.flatMap((s) => s.fields).find((f) => f.key === 'label')!;
    expect([label.type, label.links]).toEqual(['rich', false]);
  });
});

describe('the font setting', () => {
  it('components with text have it, next to the weight; others do not', () => {
    const fieldsOf = (b: Block) => sectionsOf(b).flatMap((s) => s.fields.map((f) => f.key));
    const heading = fieldsOf(createBlock('heading'));
    expect(heading.indexOf('font')).toBe(heading.indexOf('weight') - 1);
    for (const kind of ['button', 'input', 'countdown', 'coupon', 'nothanks'] as const) expect(fieldsOf(createBlock(kind))).toContain('font');
    for (const kind of ['image', 'divider', 'spacer'] as const) expect(fieldsOf(createBlock(kind))).not.toContain('font');
  });

  it('checks the words the component shows, not its id or addresses', () => {
    const button = { ...createBlock('button'), id: 'zzz-id', label: 'Get ₹100 off', url: 'https://example.com' } as Block;
    const text = blockText(button);
    expect(text).toContain('Get ₹100 off');
    expect(text).not.toContain('zzz-id');
    expect(text).not.toContain('example.com');
    expect(blockText(createBlock('countdown'))).toContain('days');
  });

  it('a chosen font is stored on the component, and none removes it', () => {
    const font = sectionsOf(createBlock('text')).flatMap((s) => s.fields).find((f) => f.key === 'font')!;
    const spec = { src: 'asset:00000000-0000-4000-8000-000000000001', family: 'Brand Sans' };
    const withFont = applyEdit(createBlock('text'), font, spec);
    expect(withFont.font).toEqual(spec);
    expect('font' in applyEdit(withFont, font, undefined)).toBe(false);
  });
});

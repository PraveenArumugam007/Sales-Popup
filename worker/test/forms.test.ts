import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Block, FormDefinition, FormRecord } from '@shared/forms/models/form.models';
import { TEMPLATES, templateById } from '@shared/forms/templates/templates';
import { csvCell } from '../src/modules/forms/service';
import { ADMIN, SHOP, STORE_A, STORE_B, call, close, data, database, errorOf, reset, token } from './helpers';

beforeEach(reset);
afterAll(close);

const newsletter = (patch: (d: FormDefinition) => void = () => undefined): FormDefinition => {
  const definition = templateById('welcome-offer')!.create();
  patch(definition);
  return definition;
};

async function create(name = 'Welcome', definition = newsletter(), store = STORE_A): Promise<FormRecord> {
  const res = await call(`${ADMIN}/forms`, { method: 'POST', body: { name, definition }, store });
  expect(res.status).toBe(201);
  return data(res);
}
async function createLive(definition = newsletter(), name = 'Welcome'): Promise<FormRecord> {
  const form = await create(name, definition);
  await call(`${ADMIN}/forms/${form.id}/enabled`, { method: 'PATCH', body: { enabled: true } });
  return form;
}
const skipButton: Block = { id: 'k', kind: 'button', label: 'Skip', action: 'skip', url: '', background: '#000000', color: '#ffffff' };
const question = (id: string, control: 'checkbox' | 'radio' | 'dropdown', extra: object = {}): Block =>
  ({ id, kind: 'choice', control, label: 'Pick', options: ['A', 'B'], required: false, ...extra }) as Block;
const phoneInput = (extra: object = {}): Block => ({ id: 'ph', kind: 'input', field: 'phone', label: 'Phone', placeholder: '', required: false, ...extra }) as Block;
const countdown: Block = { id: 'cd', kind: 'countdown', endsAt: '2030-01-01T00:00:00.000Z', color: '#111827' };
const eachSide = { top: { color: '#000001', style: 'solid' }, right: { color: '#000002', style: 'dotted' }, bottom: { color: '#000003', style: 'dashed' }, left: { color: '#000004', style: 'solid' } } as const;

/** A Two columns component `x` (markers x, x2, x3) with what is in each column. */
const element = (x: string, first: Block[] = [], second: Block[] = []): Block[] => [
  { id: x, kind: 'column', role: 'start', element: true, split: 50, valign: 'top', gap: 16 },
  ...first,
  { id: `${x}2`, kind: 'column', role: 'next' },
  ...second,
  { id: `${x}3`, kind: 'column', role: 'end' },
];
/** The markers of a side-by-side Layout. */
const layoutPair = (): Block[] => [
  { id: 'l1', kind: 'column', role: 'start' },
  { id: 'l2', kind: 'column', role: 'next' },
  { id: 'l3', kind: 'column', role: 'end' },
];
const submission = (over: Record<string, unknown> = {}) => ({
  submissionId: crypto.randomUUID(),
  fields: { email: 'shopper@example.com' },
  consent: true,
  pagePath: '/home',
  device: 'desktop',
  ...over,
});
const submit = (id: string, body: unknown = submission(), store = STORE_A) =>
  call(`${SHOP}/${id}/submissions?storeId=${store}`, { method: 'POST', body, store: null });

describe('merchant authentication', () => {
  it('refuses no token, another plugin, an expired token and a forged one', async () => {
    const cases = [
      undefined,
      token(STORE_A, { pluginId: '99' }),
      token(STORE_A, { now: Date.now() - 7_200_000 }),
      token(STORE_A, { secret: 'another-secret-another-secret-another' }),
    ];
    for (const bearer of cases) {
      const res = await call(`${ADMIN}/forms`, bearer ? { bearer } : { store: null });
      expect(res.status).toBe(401);
    }
  });

  it('fails closed when the plugin secret is not configured', async () => {
    expect((await call(`${ADMIN}/forms`, { env: { ZB_PLUGIN_SECRET: '' } })).status).toBe(401);
  });

  it('only reflects allowed origins on merchant routes', async () => {
    const good = await call(`${ADMIN}/forms`, { origin: 'http://localhost:4200' });
    const bad = await call(`${ADMIN}/forms`, { origin: 'https://evil.example' });
    expect(good.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:4200');
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('forms', () => {
  it('accepts every shipped template', async () => {
    for (const t of TEMPLATES) await create(t.name, t.create());
    const listed: { name: string; category: string }[] = await data(await call(`${ADMIN}/forms`));
    expect(listed).toHaveLength(TEMPLATES.length);
    // Each form is listed with its kind of popup: five of each.
    for (const kind of ['newsletter', 'notification', 'spin', 'multistep']) expect(listed.filter((f) => f.category === kind)).toHaveLength(5);
  });

  it('creates disabled, edits with a version check, enables and lists', async () => {
    const form = await create();
    expect(form).toMatchObject({ enabled: false, version: 1 });
    const body = { name: 'Renamed', definition: form.definition, expectedVersion: 1 };
    const saved = await data(await call(`${ADMIN}/forms/${form.id}`, { method: 'PUT', body }));
    expect(saved).toMatchObject({ name: 'Renamed', version: 2 });
    expect((await call(`${ADMIN}/forms/${form.id}`, { method: 'PUT', body })).status).toBe(409);
    await call(`${ADMIN}/forms/${form.id}/enabled`, { method: 'PATCH', body: { enabled: true } });
    const [item] = await data(await call(`${ADMIN}/forms?enabled=true&search=RENAM&type=newsletter`));
    expect(item).toMatchObject({ name: 'Renamed', enabled: true, coupon: 'WELCOME10', views: 0, submissions: 0 });
    expect(await data(await call(`${ADMIN}/forms?type=notification`))).toEqual([]);
  });

  it('refuses a used name, and frees it on delete', async () => {
    const form = await create('Welcome');
    const again = await call(`${ADMIN}/forms`, { method: 'POST', body: { name: ' WELCOME ', definition: newsletter() } });
    expect(again.status).toBe(409);
    expect((await errorOf(again)).code).toBe('name_taken');
    expect((await call(`${ADMIN}/forms/${form.id}`, { method: 'DELETE' })).status).toBe(204);
    await create('Welcome');
  });

  it('duplicates as a disabled copy, again and again', async () => {
    const form = await createLive();
    const one = await data(await call(`${ADMIN}/forms/${form.id}/duplicate`, { method: 'POST' }));
    const two = await data(await call(`${ADMIN}/forms/${form.id}/duplicate`, { method: 'POST' }));
    expect(one).toMatchObject({ name: 'Welcome (copy)', enabled: false });
    expect(two.name).toBe('Welcome (copy 2)');
  });

  it('removes several at once', async () => {
    const a = await create('A');
    const b = await create('B');
    const res = await call(`${ADMIN}/forms/bulk-delete`, { method: 'POST', body: { ids: [a.id, b.id] } });
    expect(await data(res)).toEqual({ removed: 2 });
    expect((await call(`${ADMIN}/forms/bulk-delete`, { method: 'POST', body: { ids: [] } })).status).toBe(422);
  });

  it('never lets one store reach the forms of another', async () => {
    const form = await create();
    const body = { name: 'x', definition: form.definition, expectedVersion: 1 };
    const tries = [
      call(`${ADMIN}/forms/${form.id}`, { store: STORE_B }),
      call(`${ADMIN}/forms/${form.id}`, { store: STORE_B, method: 'PUT', body }),
      call(`${ADMIN}/forms/${form.id}`, { store: STORE_B, method: 'DELETE' }),
      call(`${ADMIN}/forms/${form.id}/submissions`, { store: STORE_B }),
      call(`${ADMIN}/forms/${form.id}/submissions.csv`, { store: STORE_B }),
      call(`${ADMIN}/forms/${form.id}/duplicate`, { store: STORE_B, method: 'POST' }),
    ];
    for (const res of await Promise.all(tries)) expect(res.status).toBe(404);
    expect(await data(await call(`${ADMIN}/forms`, { store: STORE_B }))).toEqual([]);
  });

  const invalid: [string, (d: FormDefinition) => void][] = [
    ['a script image url', (d) => (d.design.style.imageUrl = 'javascript:alert(1)')],
    ['an http image url', (d) => (d.design.style.imageUrl = 'http://example.com/a.png')],
    ['css in a color', (d) => (d.design.style.background = 'red;background:url(x)')],
    ['a redirect off the store', (d) => Object.assign(d.settings, { afterSubmit: 'redirect', redirectUrl: '//evil.example' })],
    ['a missing redirect', (d) => Object.assign(d.settings, { afterSubmit: 'redirect', redirectUrl: '' })],
    ['a coupon shown before submitting', (d) => d.design.subscribe.push({ id: 'c', kind: 'coupon', code: 'X' } as never)],
    ['no email field', (d) => (d.design.subscribe = d.design.subscribe.filter((b) => b.kind !== 'input'))],
    ['no device', (d) => (d.trigger.devices = [])],
    ['an end before the start', (d) => Object.assign(d.trigger, { startAt: '2026-12-05T00:00:00Z', endAt: '2026-12-01T00:00:00Z' })],
    ['a page both shown and hidden', (d) => Object.assign(d.trigger, { pagesShow: ['home'], pagesHide: ['home'] })],
    ['a delay that is not offered', (d) => (d.trigger.afterSeconds = 7)],
    ['an unknown frequency', (d) => Object.assign(d.trigger, { frequency: 'hourly' })],
    ['a block narrower than 20%', (d) => Object.assign(d.design.subscribe[0], { width: 10 })],
    ['a button taller than 120px', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { height: 121 })],
    ['a height on a heading', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'heading')!, { height: 50 })],
    ['a width on the consent checkbox', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'consent')!, { width: 50 })],
    ['a flyout in no corner of the screen', (d) => Object.assign(d.design.style, { layout: 'flyout', corner: 'top-center' })],
    ['a negative corner radius', (d) => (d.design.style.cornerRadii = [0, -1, 0, 0])],
    ['a corner radius over 1000', (d) => (d.design.style.cornerRadii = [0, 1001, 0, 0])],
    ['a radius over 1000', (d) => (d.design.style.radius = 1001)],
    ['three corners', (d) => Object.assign(d.design.style, { cornerRadii: [1, 2, 3] })],
    ['a zero limit', (d) => (d.settings.submissionLimit = 0)],
    ['an unknown property', (d) => Object.assign(d.design, { onload: 'x' })],
    ['css in a gradient color', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { background: { type: 'gradient', from: 'red;x:y', to: '#000000', angle: 90 } })],
    ['a gradient angle over 360', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { background: { type: 'gradient', from: '#ffffff', to: '#000000', angle: 400 } })],
    ['an unknown background type', (d) => (d.design.style.background = { type: 'pattern' } as never)],
    ['an icon border wider than 10px', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'icon')!, { border: true, borderWidth: 11 })],
    ['an icon rounder than a circle', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'icon')!, { radius: 51 })],
    ['css in an icon border color', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'icon')!, { border: true, borderColor: 'red;x:y' })],
    ['a fourth Two columns in a step', (d) => d.design.subscribe.push(...element('1'), ...element('2'), ...element('3'), ...element('4'))],
    ['Two columns inside Two columns', (d) => d.design.subscribe.push(...element('o', [], element('i')))],
    ['a progress inside Two columns', (d) => d.design.subscribe.push(...element('p', [{ id: 'dots', kind: 'progress', style: 'dots', color: '#111827' }]))],
    ['a side-by-side Layout on the thank-you page', (d) => d.design.thankYou!.push(...layoutPair())],
    ['a Two columns gap over 40', (d) => d.design.subscribe.push(...element('g').map((b, i) => (i === 0 ? { ...b, gap: 41 } : b)))],
    ['a Skip step button beside a required field', (d) => d.design.subscribe.push({ ...skipButton, id: 'skip' })],
    ['a question chosen at first with an option it does not have', (d) => d.design.subscribe.push(question('q', 'checkbox', { selected: ['Z'] }))],
    ['radio buttons with two options chosen at first', (d) => d.design.subscribe.push(question('q', 'radio', { selected: ['A', 'B'] }))],
    ['an unknown question layout', (d) => d.design.subscribe.push(question('q', 'radio', { layout: 'diagonal' }))],
    ['an unknown phone country', (d) => d.design.subscribe.push(phoneInput({ country: 'ZZ' }))],
    ['an unknown birthday order', (d) => d.design.subscribe.push({ id: 'bd', kind: 'input', field: 'birthday', label: 'Birthday', placeholder: '', required: false, order: 'ym' } as never)],
    ['a countdown number size over 64', (d) => d.design.subscribe.push({ ...countdown, numberSize: 65 })],
    ['css in a border side color', (d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { border: { color: '#000000', width: 1, style: 'solid', each: { ...eachSide, top: { color: 'red;x:y', style: 'solid' } } } })],
  ];
  it.each(invalid)('refuses %s', async (_name, patch) => {
    const res = await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'Bad', definition: newsletter(patch) } });
    expect(res.status).toBe(422);
  });

  it('saves the form field settings of the components PDF', async () => {
    const form = await create(
      'Field settings',
      newsletter((d) => {
        d.design.subscribe.push(
          phoneInput({ country: 'US' }),
          { id: 'bd', kind: 'input', field: 'birthday', label: 'Birthday', placeholder: '', required: false, order: 'md' },
          question('q', 'checkbox', { selected: ['B'], layout: 'grid' }),
          { ...countdown, numberSize: 40, labelSize: 14 },
          { id: 'no', kind: 'nothanks', text: 'No thanks', color: '#111827', size: 14, align: 'center', background: { type: 'solid', color: '#eeeeee' } },
        );
        Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { border: { color: '#000000', width: 1, style: 'solid', each: eachSide } });
      }),
    );
    const blocks = form.definition.design.subscribe;
    expect(blocks.find((b) => b.id === 'ph')).toMatchObject({ country: 'US' });
    expect(blocks.find((b) => b.id === 'bd')).toMatchObject({ order: 'md' });
    expect(blocks.find((b) => b.id === 'q')).toMatchObject({ selected: ['B'], layout: 'grid' });
    expect(blocks.find((b) => b.id === 'cd')).toMatchObject({ numberSize: 40, labelSize: 14 });
    expect(blocks.find((b) => b.id === 'no')).toMatchObject({ background: { type: 'solid', color: '#eeeeee' } });
    expect(blocks.find((b) => b.kind === 'button')).toMatchObject({ border: { each: eachSide } });
  });

  it('saves a Skip step button on a step whose fields are all optional', async () => {
    const form = await create(
      'Skip',
      newsletter((d) => d.design.subscribe.push({ id: 's1', kind: 'step' }, phoneInput(), skipButton)),
    );
    expect(form.definition.design.subscribe.some((b) => b.kind === 'button' && b.action === 'skip')).toBe(true);
  });

  it('saves gradient and transparent backgrounds, and see-through colors', async () => {
    const gradient = { type: 'gradient' as const, from: '#ff000080', to: '#0000ff', angle: 135 };
    const form = await create(
      'Backgrounds',
      newsletter((d) => {
        d.design.style.background = gradient;
        d.design.thankYouBackground = { background: { type: 'transparent' } };
        Object.assign(d.design.subscribe.find((b) => b.kind === 'button')!, { background: gradient });
        Object.assign(d.design.subscribe.find((b) => b.kind === 'input')!, { background: { type: 'transparent' } });
      }),
    );
    const { design } = form.definition;
    expect(design.style.background).toEqual(gradient);
    expect(design.thankYouBackground).toMatchObject({ background: { type: 'transparent' } });
    expect(design.subscribe.find((b) => b.kind === 'button')).toMatchObject({ background: gradient });
    expect(design.subscribe.find((b) => b.kind === 'input')).toMatchObject({ background: { type: 'transparent' } });
    // The forms list shows a gradient page as CSS.
    const [item] = await data(await call(`${ADMIN}/forms`));
    expect(item.background).toBe('linear-gradient(135deg, #ff000080, #0000ff)');
  });

  it('saves up to three Two columns a step, on the popup and thank-you pages', async () => {
    const form = await create(
      'Columns',
      newsletter((d) => {
        d.design.subscribe.push(...element('1'), ...element('2'), ...element('3'));
        d.design.thankYou!.push(...element('t'));
      }),
    );
    expect(form.definition.design.subscribe.filter((b) => b.kind === 'column' && b.element)).toHaveLength(3);
    expect(form.definition.design.thankYou!.at(-3)).toMatchObject({ kind: 'column', role: 'start', element: true, split: 50, gap: 16 });
  });

  it('saves block sizes', async () => {
    const form = await create(
      'Sizes',
      newsletter((d) => {
        const button = d.design.subscribe.find((b) => b.kind === 'button')!;
        Object.assign(button, { width: 50, align: 'right', height: 60 });
        d.design.subscribe.push({ id: 'img', kind: 'image', url: '', alt: '', width: 40, height: 120, fit: 'fit' });
      }),
    );
    expect(form.definition.design.subscribe.find((b) => b.kind === 'button')).toMatchObject({ width: 50, align: 'right', height: 60 });
    expect(form.definition.design.subscribe.at(-1)).toMatchObject({ width: 40, height: 120, fit: 'fit' });
  });

  it('keeps only the allowed formatting and safe links in formatted text', async () => {
    const form = await create(
      'Rich',
      newsletter((d) => {
        const heading = d.design.subscribe.find((b) => b.kind === 'heading')!;
        Object.assign(heading, { rich: '<b onclick="x()">Big</b> <script>alert(1)</script><a href="javascript:alert(1)">x</a> <a href="/sale">sale</a>' });
      }),
    );
    expect(form.definition.design.subscribe.find((b) => b.kind === 'heading')).toMatchObject({ rich: '<b>Big</b> alert(1)x <a href="/sale">sale</a>' });
  });

  it('saves the new component settings', async () => {
    const form = await create(
      'Settings',
      newsletter((d) => {
        d.design.subscribe.push(
          { id: 'n1', kind: 'nothanks', name: 'Decline', text: 'No, thanks', color: '#6b7280', size: 14, align: 'center', padding: [4, 0, 4, 0], lineHeight: 150 },
          { id: 'c1', kind: 'countdown', mode: 'dynamic', duration: 3600, endsAt: '2030-01-01T00:00:00.000Z', color: '#ffffff', theme: 'dark', labels: { days: 'DD' }, separator: { show: true, size: 32, color: '#111827' } },
          { id: 'i9', kind: 'input', field: 'birthday', label: 'Birthday', placeholder: '', required: true, message: 'When is your birthday?', borderWidth: [1, 1, 3, 1] },
        );
      }),
    );
    const blocks = form.definition.design.subscribe;
    expect(blocks.find((b) => b.id === 'n1')).toMatchObject({ name: 'Decline', padding: [4, 0, 4, 0] });
    expect(blocks.find((b) => b.id === 'c1')).toMatchObject({ mode: 'dynamic', duration: 3600, labels: { days: 'DD' } });
    expect(blocks.find((b) => b.id === 'i9')).toMatchObject({ field: 'birthday', message: 'When is your birthday?' });
  });

  it('saves a form in steps, and refuses steps where there are none', async () => {
    const stepped = newsletter((d) => {
      const at = d.design.subscribe.findIndex((b) => b.kind === 'button');
      d.design.subscribe.splice(at, 0, { id: 'nx', kind: 'button', label: 'Next', action: 'next', url: '', background: '#000000', color: '#ffffff' }, { id: 'st', kind: 'step' });
    });
    const form = await create('Steps', stepped);
    expect(form.definition.design.subscribe.some((b) => b.kind === 'step')).toBe(true);
    const tooMany = newsletter((d) => d.design.subscribe.push(...Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, kind: 'step' as const }))));
    expect((await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'x', definition: tooMany } })).status).toBe(422);
    const onThanks = newsletter((d) => d.design.thankYou.push({ id: 'pv', kind: 'button', label: 'Back', action: 'prev', url: '', background: '#000000', color: '#ffffff' }));
    expect((await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'x', definition: onThanks } })).status).toBe(422);
  });

  it('saves a flyout in each of the four corners of the screen', async () => {
    for (const corner of ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const) {
      const form = await create(`Flyout ${corner}`, newsletter((d) => Object.assign(d.design.style, { layout: 'flyout', corner })));
      expect(form.definition.design.style).toMatchObject({ layout: 'flyout', corner });
    }
  });

  it("saves an icon's background (a gradient too), border and rounded corners", async () => {
    const look = { background: { type: 'gradient', from: '#ffffff', to: '#000000', angle: 0 }, border: true, borderColor: '#123456', borderWidth: 3, radius: 20 };
    const form = await create('Icon', newsletter((d) => Object.assign(d.design.subscribe.find((b) => b.kind === 'icon')!, look)));
    expect(form.definition.design.subscribe.find((b) => b.kind === 'icon')).toMatchObject(look);
  });

  it('saves a radius per corner', async () => {
    const form = await create('Corners', newsletter((d) => (d.design.style.cornerRadii = [0, 240, 8, 1000])));
    expect(form.definition.design.style.cornerRadii).toEqual([0, 240, 8, 1000]);
  });

  it('saves the pixel width of an older form as vw', async () => {
    const form = await create('Old width', newsletter((d) => (d.design.style.width = 480)));
    expect(form.definition.design.style.width).toBe(35);
  });

  it.each([0, 19, 91.5, 901])('refuses a width of %s', async (width) => {
    const res = await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'Bad', definition: newsletter((d) => (d.design.style.width = width)) } });
    expect(res.status).toBe(422);
  });
});

describe('storefront', () => {
  it('lists only enabled forms, without design or coupon', async () => {
    const live = await createLive();
    await create('Disabled');
    const res = await call(`${SHOP}?storeId=${STORE_A}`, { store: null });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const rules = await data(res);
    expect(rules.forms.map((f: { id: string }) => f.id)).toEqual([live.id]);
    expect(JSON.stringify(rules)).not.toContain('WELCOME10');
    expect(Date.parse(rules.serverTime)).toBeGreaterThan(0);
  });

  it('is empty for another or unknown store, and refuses a bad store id', async () => {
    await createLive();
    expect((await data(await call(`${SHOP}?storeId=${STORE_B}`, { store: null }))).forms).toEqual([]);
    expect((await call(SHOP, { store: null })).status).toBe(422);
  });

  it('gives the design without the thank-you page', async () => {
    const form = await createLive();
    const body = JSON.stringify(await data(await call(`${SHOP}/${form.id}/design?storeId=${STORE_A}`, { store: null })));
    expect(body).toContain('Unlock My Discount');
    expect(body).not.toContain('WELCOME10');
    expect((await call(`${SHOP}/${form.id}/design?storeId=${STORE_B}`, { store: null })).status).toBe(404);
  });

  it('leaves out a form that is over, and hides one that has not started', async () => {
    const past = await createLive(newsletter((d) => (d.trigger.endAt = '2020-01-01T00:00:00Z')), 'Past');
    const future = await createLive(newsletter((d) => (d.trigger.startAt = '2099-01-01T00:00:00Z')), 'Future');
    const { forms } = await data(await call(`${SHOP}?storeId=${STORE_A}`, { store: null }));
    expect(forms.map((f: { id: string }) => f.id)).toEqual([future.id]);
    for (const form of [past, future]) expect((await submit(form.id)).status).toBe(404);
  });

  it('answers preflight', async () => {
    const res = await call(`${SHOP}/${crypto.randomUUID()}/submissions`, { method: 'OPTIONS', store: null });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
  });

  it('limits requests per client', async () => {
    const env = { STOREFRONT_RATE_LIMIT: '1', STOREFRONT_RATE_WINDOW_SECONDS: '3600' };
    const results: number[] = [];
    for (let i = 0; i < 400 && !results.includes(429); i++) {
      results.push((await call(`${SHOP}?storeId=${STORE_A}`, { store: null, env })).status);
    }
    expect(results).toContain(429);
  });
});

describe('submissions', () => {
  it('stores the lead with its consent and returns the thank-you page', async () => {
    const form = await createLive();
    const result = await data(await submit(form.id));
    expect(result.afterSubmit).toBe('success');
    expect(JSON.stringify(result.thankYou)).toContain('WELCOME10');
    const res = await call(`${ADMIN}/forms/${form.id}/submissions`);
    const [row] = await data(res);
    expect(row).toMatchObject({ email: 'shopper@example.com', consent: true, pagePath: '/home', device: 'desktop' });
    expect(row.consentText).toMatch(/marketing emails/);
  });

  it('collects the fields inside Two columns', async () => {
    const form = await createLive(
      newsletter((d) => {
        // The template's name and email fields, side by side.
        const blocks = d.design.subscribe;
        const name = blocks.find((b) => b.kind === 'input' && b.field === 'firstName')!;
        const email = blocks.find((b) => b.kind === 'input' && b.field === 'email')!;
        const at = blocks.indexOf(name);
        d.design.subscribe = blocks.filter((b) => b !== name && b !== email);
        d.design.subscribe.splice(at, 0, ...element('names', [{ ...name, required: true } as Block], [email]));
      }),
    );
    expect((await submit(form.id, submission({ fields: { email: 'shopper@example.com' } }))).status).toBe(422);
    expect((await submit(form.id, submission({ fields: { email: 'shopper@example.com', firstName: 'Ada' } }))).status).toBe(200);
    const [row] = await data(await call(`${ADMIN}/forms/${form.id}/submissions`));
    expect(row).toMatchObject({ email: 'shopper@example.com' });
    expect(JSON.stringify(row)).toContain('Ada');
  });

  it('records no consent when the box is not ticked, or the form has none', async () => {
    const form = await createLive();
    await submit(form.id, submission({ consent: false }));
    const bare = await createLive(newsletter((d) => (d.design.subscribe = d.design.subscribe.filter((b) => b.kind !== 'consent'))), 'Bare');
    await submit(bare.id);
    for (const f of [form, bare]) {
      const [row] = await data(await call(`${ADMIN}/forms/${f.id}/submissions`));
      expect(row).toMatchObject({ consent: false, consentText: '' });
    }
  });

  it('counts a retry once and gives it the same answer', async () => {
    const form = await createLive();
    const body = submission();
    expect((await submit(form.id, body)).status).toBe(200);
    expect(JSON.stringify(await data(await submit(form.id, body)))).toContain('WELCOME10');
    expect(await data(await call(`${ADMIN}/forms/${form.id}/submissions`))).toHaveLength(1);
  });

  it('never goes past the limit, even with simultaneous submissions', async () => {
    const form = await createLive(newsletter((d) => (d.settings.submissionLimit = 3)));
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => submit(form.id, submission({ fields: { email: `s${i}@example.com` } }))));
    expect(all.filter((r) => r.status === 200)).toHaveLength(3);
    const refused = all.find((r) => r.status === 409)!;
    expect((await errorOf(refused)).code).toBe('limit_reached');
    expect((await data(await call(`${SHOP}?storeId=${STORE_A}`, { store: null }))).forms).toEqual([]);
  });

  it('refuses a known email when asked to, whatever its case', async () => {
    const form = await createLive(newsletter((d) => Object.assign(d.settings, { blockExisting: true, existingMessage: 'Already joined.' })));
    await submit(form.id);
    const res = await submit(form.id, submission({ fields: { email: 'SHOPPER@example.com' } }));
    expect(res.status).toBe(409);
    expect((await errorOf(res)).message).toBe('Already joined.');
  });

  it('puts the shopper’s email in the re-engagement message', async () => {
    const existingMessage = '{{customer_email}} has already joined.';
    const form = await createLive(newsletter((d) => Object.assign(d.settings, { blockExisting: true, existingMessage })));
    await submit(form.id);
    const res = await submit(form.id, submission({ fields: { email: 'shopper@example.com' } }));
    expect((await errorOf(res)).message).toBe('shopper@example.com has already joined.');
  });

  it('a required field left empty is "<label> is required."', async () => {
    const form = await createLive(newsletter((d) => d.design.subscribe.push(phoneInput({ required: true }))));
    const res = await submit(form.id);
    expect(res.status).toBe(422);
    expect(JSON.stringify(await errorOf(res))).toContain('Phone is required.');
  });

  it.each([
    ['an invalid email', { fields: { email: 'nope' } }],
    ['a filled honeypot', { website: 'https://spam.example' }],
    ['an unknown field', { fields: { email: 'a@example.com', admin: 'x' } }],
    ['a bad submission id', { submissionId: '1' }],
  ])('refuses %s and stores nothing', async (_name, over) => {
    const form = await createLive();
    expect((await submit(form.id, submission(over))).status).toBe(422);
    expect(await data(await call(`${ADMIN}/forms/${form.id}/submissions`))).toEqual([]);
  });

  it('refuses a disabled form, another store and a notification', async () => {
    const off = await create('Off');
    const on = await createLive(newsletter(), 'On');
    const notice = await createLive(templateById('store-announcement')!.create(), 'Notice');
    expect((await submit(off.id)).status).toBe(404);
    expect((await submit(on.id, submission(), STORE_B)).status).toBe(404);
    expect((await submit(notice.id)).status).toBe(404);
  });

  describe('wheel of fortune', () => {
    const wheel = (over: Record<string, unknown> = {}) => ({
      id: 'wh',
      kind: 'wheel' as const,
      label: 'Spin to win!',
      colors: Array.from({ length: 10 }, () => '#2563eb'),
      textColor: '#ffffff',
      pointerColor: '#111827',
      slices: [
        { text: '20% OFF', coupon: 'SPIN20', chance: 100 },
        { text: 'No luck', coupon: '', chance: 0 },
      ],
      ...over,
    });
    const withWheel = (over: Record<string, unknown> = {}, patch: (d: FormDefinition) => void = () => undefined) =>
      newsletter((d) => {
        d.design.subscribe.unshift(wheel(over) as never);
        patch(d);
      });
    const refused = async (definition: FormDefinition) =>
      (await call(`${ADMIN}/forms`, { method: 'POST', body: { name: 'Wheel', definition } })).status;

    it('spins on the server: shoppers never see the coupons, the prize is on the thank-you page, the same on a retry', async () => {
      const form = await createLive(withWheel());
      const design = JSON.stringify(await data(await call(`${SHOP}/${form.id}/design?storeId=${STORE_A}`, { store: null })));
      expect(design).toContain('20% OFF');
      expect(design).not.toContain('SPIN20');

      const body = submission();
      const result = await data(await submit(form.id, body));
      expect(result.prize).toEqual({ slice: 0, text: '20% OFF', coupon: 'SPIN20' });
      // The page's own coupon component gets the code that was won.
      expect(result.thankYou.filter((b: { kind: string }) => b.kind === 'coupon')).toMatchObject([{ code: 'SPIN20' }]);
      expect(JSON.stringify(result.thankYou)).not.toContain('WELCOME10');
      expect((await data(await submit(form.id, body))).prize).toEqual(result.prize);
      const rows = await data(await call(`${ADMIN}/forms/${form.id}/submissions`));
      expect(rows).toHaveLength(1);
      expect(rows[0].fields).toMatchObject({ prize: '20% OFF', coupon: 'SPIN20' });
      expect(await (await call(`${ADMIN}/forms/${form.id}/submissions.csv`)).text()).toContain('20% OFF,SPIN20');
    });

    it('a losing slice has no coupon', async () => {
      const form = await createLive(withWheel({ slices: [{ text: 'Win', coupon: 'WIN', chance: 0 }, { text: 'No luck', coupon: '', chance: 100 }] }));
      const result = await data(await submit(form.id));
      expect(result.prize).toEqual({ slice: 1, text: 'No luck', coupon: '' });
      expect(result.thankYou.some((b: { id: string }) => b.id === 'prize-coupon')).toBe(false);
      expect(result.thankYou.some((b: { kind: string }) => b.kind === 'coupon')).toBe(false);
    });

    it('shows the winning page with its reward filled in, or the losing page', async () => {
      const pages = (d: FormDefinition) => {
        d.design.thankYou = [
          { id: 'rw', kind: 'reward', text: 'Sample', size: 40, color: '#111827', align: 'center' },
          { id: 'cp', kind: 'coupon', code: 'SAMPLE' },
        ];
        d.design.losing = [{ id: 'lh', kind: 'heading', text: 'Better luck next time', size: 24, color: '#111827', align: 'center' }];
      };
      const winner = await createLive(withWheel({}, pages), 'Winner');
      expect((await data(await submit(winner.id))).thankYou).toMatchObject([
        { kind: 'reward', text: '20% OFF' },
        { kind: 'coupon', code: 'SPIN20' },
      ]);
      const slices = [{ text: 'Win', coupon: 'WIN', chance: 0 }, { text: 'No luck', coupon: '', chance: 100 }];
      const loser = await createLive(withWheel({ slices }, pages), 'Loser');
      expect((await data(await submit(loser.id))).thankYou).toMatchObject([{ id: 'lh', text: 'Better luck next time' }]);
    });

    it('a winning page without a reward or coupon component gets the prize at the top', async () => {
      const form = await createLive(withWheel({}, (d) => (d.design.thankYou = d.design.thankYou.filter((b) => b.kind !== 'coupon'))), 'Old style');
      expect((await data(await submit(form.id))).thankYou.slice(0, 2)).toMatchObject([
        { kind: 'heading', text: '20% OFF' },
        { kind: 'coupon', code: 'SPIN20' },
      ]);
    });

    it('one spin per email: the same email (another browser, any case) gets its earlier prize, and nothing new is stored', async () => {
      const form = await createLive(withWheel());
      const first = await data(await submit(form.id));
      const again = await data(await submit(form.id, submission({ fields: { email: 'SHOPPER@example.com' } })));
      expect(again.prize).toEqual(first.prize);
      expect(again.thankYou.filter((b: { kind: string }) => b.kind === 'coupon')).toMatchObject([{ code: 'SPIN20' }]);
      expect(await data(await call(`${ADMIN}/forms/${form.id}/submissions`))).toHaveLength(1);
      // Switched off: every submission spins.
      const open = await createLive(withWheel({}, (d) => Object.assign(d.settings, { oneSpinPerEmail: false })), 'Open');
      await submit(open.id);
      await submit(open.id);
      expect(await data(await call(`${ADMIN}/forms/${open.id}/submissions`))).toHaveLength(2);
    });

    it('max winners: a used-up coupon is left out of spins, then the wheel pauses itself', async () => {
      const slices = [
        { text: '20% OFF', coupon: 'SPIN20', chance: 100, maxWins: 2 },
        { text: 'No luck', coupon: '', chance: 0 },
      ];
      const form = await createLive(withWheel({ slices }));
      const as = (email: string) => submit(form.id, submission({ fields: { email } }));
      expect((await data(await as('a@example.com'))).prize.coupon).toBe('SPIN20');
      expect((await data(await as('b@example.com'))).prize.coupon).toBe('SPIN20');
      const third = await as('c@example.com');
      expect(third.status).toBe(409);
      expect(((await third.json()) as { error: unknown }).error).toMatchObject({ code: 'prizes_gone', message: 'Sorry, all the prizes have been won.' });
      expect(await data(await call(`${ADMIN}/forms/${form.id}/coupon-wins`))).toEqual({ SPIN20: 2 });
      // Nothing left to win: shoppers no longer get the popup.
      const rules = await data(await call(`${SHOP}?storeId=${STORE_A}`, { store: null }));
      expect(rules.forms.map((f: { id: string }) => f.id)).not.toContain(form.id);
      // The codes and limits never reach shoppers.
      expect(JSON.stringify(await data(await call(`${SHOP}/${form.id}/design?storeId=${STORE_A}`, { store: null })))).not.toMatch(/SPIN20|maxWins/);
    });

    it('max winners: once a coupon is used up, its share goes to the other prizes', async () => {
      const slices = [
        { text: '20% OFF', coupon: 'SPIN20', chance: 90, maxWins: 1 },
        { text: 'Free shipping', coupon: 'FREESHIP', chance: 10 },
      ];
      const form = await createLive(withWheel({ slices }));
      const won: string[] = [];
      for (let i = 0; i < 6; i++) won.push((await data(await submit(form.id, submission({ fields: { email: `s${i}@example.com` } })))).prize.coupon);
      expect(won.filter((c) => c === 'SPIN20').length).toBeLessThanOrEqual(1);
      expect(won.every((c) => c === 'SPIN20' || c === 'FREESHIP')).toBe(true);
    });

    it('keeps the store discount a coupon was picked from, and never sends its id to shoppers', async () => {
      const definition = withWheel({ slices: [{ text: '20% OFF', coupon: 'SPIN20', chance: 100, discountId: '9001' }, { text: 'No luck', coupon: '', chance: 0 }] }, (d) => {
        d.design.thankYou = [{ id: 'cp', kind: 'coupon', code: 'SAMPLE', discountId: '9002' } as never];
      });
      const form = await createLive(definition);
      expect(JSON.stringify(form.definition)).toContain('9001');
      expect(JSON.stringify(form.definition)).toContain('9002');
      const design = JSON.stringify(await data(await call(`${SHOP}/${form.id}/design?storeId=${STORE_A}`, { store: null })));
      expect(design).not.toMatch(/9001|discountId/);
      const result = await data(await submit(form.id));
      expect(result.thankYou).toMatchObject([{ kind: 'coupon', code: 'SPIN20' }]);
      expect(JSON.stringify(result)).not.toMatch(/9001|9002|discountId/);
    });

    it('refuses a discount id that is not a ZenBasket id, or without its code', async () => {
      const slices = (discountId: string, coupon = 'A') => ({ slices: [{ text: 'A', coupon, chance: 100, discountId }, { text: 'B', coupon: '', chance: 0 }] });
      expect(await refused(withWheel(slices('abc')))).toBe(422);
      expect(await refused(withWheel(slices('0')))).toBe(422);
      expect(await refused(withWheel(slices('12', '')))).toBe(422);
      expect(await refused(withWheel({}, (d) => (d.design.thankYou = [{ id: 'cp', kind: 'coupon', code: ' ', discountId: '12' } as never])))).toBe(422);
      expect(await refused(withWheel({}, (d) => (d.design.thankYou = [{ id: 'cp', kind: 'coupon', code: 'X', discountId: '1e3' } as never])))).toBe(422);
    });

    it('refuses a winners limit without a coupon, or below 1', async () => {
      expect(await refused(withWheel({ slices: [{ text: 'A', coupon: '', chance: 100, maxWins: 5 }, { text: 'B', coupon: 'B', chance: 0 }] }))).toBe(422);
      expect(await refused(withWheel({ slices: [{ text: 'A', coupon: 'A', chance: 100, maxWins: 0 }, { text: 'B', coupon: '', chance: 0 }] }))).toBe(422);
      expect((await call(`${ADMIN}/forms/${crypto.randomUUID()}/coupon-wins`)).status).toBe(404);
    });

    it('refuses chances that do not add up to 100%, two wheels, a wheel elsewhere, or no thank-you page', async () => {
      expect(await refused(withWheel({ slices: [{ text: 'A', coupon: 'A', chance: 60 }, { text: 'B', coupon: '', chance: 30 }] }))).toBe(422);
      expect(await refused(withWheel({}, (d) => d.design.subscribe.push({ ...wheel(), id: 'w2' } as never)))).toBe(422);
      expect(await refused(withWheel({}, (d) => Object.assign(d.settings, { afterSubmit: 'redirect', redirectUrl: '/thanks' })))).toBe(422);
      expect(await refused(newsletter((d) => d.design.thankYou.push(wheel() as never)))).toBe(422);
      expect(await refused(withWheel({ slices: [{ text: 'A', coupon: 'TWO WORDS', chance: 100 }, { text: 'B', coupon: '', chance: 0 }] }))).toBe(422);
      expect(await refused(withWheel({ slices: [{ text: 'A', coupon: 'A', chance: 100 }] }))).toBe(422);
    });
  });

  it('the plugin-wide switch hides every form of the store from shoppers, and shows them again', async () => {
    const form = await createLive();
    const rules = async () => (await data(await call(`${SHOP}?storeId=${STORE_A}`, { store: null }))).forms;
    expect(await data(await call(`${ADMIN}/settings`))).toEqual({ showOnWebsite: true });
    expect(await rules()).toHaveLength(1);

    const off = await call(`${ADMIN}/settings`, { method: 'PUT', body: { showOnWebsite: false } });
    expect(await data(off)).toEqual({ showOnWebsite: false });
    expect(await data(await call(`${ADMIN}/settings`))).toEqual({ showOnWebsite: false });
    expect(await rules()).toEqual([]);
    expect((await call(`${SHOP}/${form.id}/design?storeId=${STORE_A}`, { store: null })).status).toBe(404);
    expect((await call(`${SHOP}/${form.id}/views?storeId=${STORE_A}`, { method: 'POST', store: null })).status).toBe(404);
    expect((await submit(form.id)).status).toBe(404);
    // Another store is not touched.
    expect(await data(await call(`${ADMIN}/settings`, { store: STORE_B }))).toEqual({ showOnWebsite: true });

    expect((await call(`${ADMIN}/settings`, { method: 'PUT', body: { showOnWebsite: 'no' } })).status).toBe(422);
    await call(`${ADMIN}/settings`, { method: 'PUT', body: { showOnWebsite: true } });
    expect(await rules()).toHaveLength(1);
    expect((await submit(form.id)).status).toBe(200);
  });

  it('keeps the answers to questions and the SMS consent', async () => {
    const definition = templateById('vip-steps')!.create();
    definition.design.subscribe.unshift({ id: 'q', kind: 'choice', control: 'radio', label: 'Budget', options: ['Low', 'High'], required: true, border: false, borderWidth: [1, 2, 1, 2], radius: 12, optionPadding: [4, 16, 4, 16] });
    const form = await createLive(definition, 'VIP');
    const fields = { email: 'a@example.com', firstName: 'Ann' };
    expect((await submit(form.id, submission({ fields }))).status).toBe(422); // the question is required
    expect((await submit(form.id, submission({ fields, answers: { q: ['Medium'] } }))).status).toBe(422); // not an option
    expect((await submit(form.id, submission({ fields, answers: { q: ['High'] }, smsConsent: true }))).status).toBe(200);
    const [row] = await data(await call(`${ADMIN}/forms/${form.id}/submissions`));
    expect(row.fields).toMatchObject({ answers: JSON.stringify([['Budget', 'High']]), smsConsent: 'yes' });
    const csv = await (await call(`${ADMIN}/forms/${form.id}/submissions.csv`)).text();
    expect(csv.slice(0, csv.indexOf('Budget: High'))).toContain('Answers');
    expect(csv).toContain('Budget: High');
  });

  it('exports CSV that a spreadsheet cannot run as a formula', async () => {
    // The Welcome Offer template asks for a first name.
    const form = await createLive(newsletter());
    await submit(form.id, submission({ fields: { email: 'a@example.com', firstName: '=HYPERLINK("x")' } }));
    const res = await call(`${ADMIN}/forms/${form.id}/submissions.csv`);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    expect(await res.text()).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});

describe('analytics', () => {
  it('counts views and submissions, and compares with another range', async () => {
    const form = await createLive();
    for (let i = 0; i < 36; i++) await call(`${SHOP}/${form.id}/views?storeId=${STORE_A}`, { method: 'POST', store: null });
    await submit(form.id, submission({ fields: { email: 'a@example.com' } }));
    await submit(form.id, submission({ fields: { email: 'b@example.com' } }));
    const today = new Date().toISOString().slice(0, 10);
    const result = await data(await call(`${ADMIN}/analytics?from=${today}&to=${today}&compareFrom=2020-01-01&compareTo=2020-01-31`));
    expect(result.current).toEqual({ views: 36, submissions: 2, conversionRate: 5.56 });
    expect(result.compare).toEqual({ views: 0, submissions: 0, conversionRate: 0 });
    expect((await call(`${ADMIN}/analytics?from=2026-02-02&to=2026-01-01`)).status).toBe(422);
  });

  it('does not count views of a disabled form', async () => {
    const form = await create();
    expect((await call(`${SHOP}/${form.id}/views?storeId=${STORE_A}`, { method: 'POST', store: null })).status).toBe(404);
    const rows = await (await database()).prepare('SELECT * FROM form_views_daily').all();
    expect(rows.results).toHaveLength(0);
  });
});

describe('contacts', () => {
  interface ContactRow {
    id: string;
    store_id: string;
    email: string;
    first_name: string | null;
    phone: string | null;
    email_consent: number;
    sms_consent: number;
    created_at: string;
    updated_at: string;
  }
  const contacts = async () => (await (await database()).prepare('SELECT * FROM contacts ORDER BY store_id, email_key').all<ContactRow>()).results;
  const withPhone = () => newsletter((d) => d.design.subscribe.push(phoneInput()));

  it('keeps one contact per shopper, with the latest details typed and the consent once given', async () => {
    const first = await createLive(withPhone(), 'First');
    const second = await createLive(withPhone(), 'Second');
    await submit(first.id, submission({ fields: { email: 'Shopper@example.com', firstName: 'Ada', phone: '111' } }));
    await submit(second.id, submission({ consent: false, fields: { email: 'shopper@EXAMPLE.com', firstName: 'Ada L' } }));
    const [contact] = await contacts();
    expect(await contacts()).toHaveLength(1);
    // The empty phone does not wipe the one typed before; consent given on the first form stays.
    expect(contact).toMatchObject({ store_id: STORE_A, email: 'Shopper@example.com', first_name: 'Ada L', phone: '111', email_consent: 1, sms_consent: 0 });
    const counts = await (await database())
      .prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT contact_id) AS people FROM submissions')
      .first<{ n: number; people: number }>();
    expect(counts).toEqual({ n: 2, people: 1 });
  });

  it('keeps the shopper’s details on the contact only, and lists them with each submission', async () => {
    const form = await createLive(withPhone());
    await submit(form.id, submission({ fields: { email: 'shopper@example.com', firstName: 'Ada', phone: '111' } }));
    const stored = await (await database()).prepare('SELECT fields FROM submissions').first<{ fields: string }>();
    expect(JSON.parse(stored!.fields)).toEqual({});
    const [row] = await data(await call(`${ADMIN}/forms/${form.id}/submissions`));
    expect(row).toMatchObject({ email: 'shopper@example.com', fields: { email: 'shopper@example.com', firstName: 'Ada', phone: '111' } });
  });

  it('only moves updated_at when a detail changes', async () => {
    const form = await createLive();
    await submit(form.id, submission({ fields: { email: 'shopper@example.com', firstName: 'Ada' } }));
    const [before] = await contacts();
    await new Promise((r) => setTimeout(r, 5));
    await submit(form.id, submission({ fields: { email: 'shopper@example.com', firstName: 'Ada' } }));
    expect((await contacts())[0].updated_at).toBe(before.updated_at);
    await submit(form.id, submission({ fields: { email: 'shopper@example.com', firstName: 'Grace' } }));
    expect((await contacts())[0].updated_at > before.updated_at).toBe(true);
    expect((await contacts())[0].created_at).toBe(before.created_at);
  });

  it('creates or changes no contact for a refused submission, and keeps stores apart', async () => {
    const form = await createLive(newsletter((d) => (d.settings.submissionLimit = 1)));
    await submit(form.id, submission({ fields: { email: 'one@example.com', firstName: 'One' } }));
    expect((await submit(form.id, submission({ fields: { email: 'two@example.com' } }))).status).toBe(409);
    expect((await submit(form.id, submission({ fields: { email: 'one@example.com', firstName: 'Changed' } }))).status).toBe(409);
    expect((await contacts()).map((c) => [c.email, c.first_name])).toEqual([['one@example.com', 'One']]);
    const other = await create('Other', newsletter(), STORE_B);
    await call(`${ADMIN}/forms/${other.id}/enabled`, { method: 'PATCH', body: { enabled: true }, store: STORE_B });
    await submit(other.id, submission({ fields: { email: 'one@example.com' } }), STORE_B);
    expect((await contacts()).map((c) => c.store_id)).toEqual([STORE_A, STORE_B]);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Block, ColumnBlock, FormTrigger, StorefrontDesign, StorefrontRule, WheelBlock } from '@shared/forms/models/form.models';
import { chanceTotal, openSlices, pickSlice, prizeBlocks, publicWheel, wheelRim } from '@shared/forms/models/form.models';
import { createBlock, defaultStyle, defaultTrigger } from '@shared/forms/templates/blocks';
import { deviceOf, isEligible } from './eligibility';
import { isPaymentPage, pageKeyOf } from './page-key';
import { PopupController } from './popup-controller';
import { watchTriggers } from './trigger-watcher';
import { VisitorStore } from './visitor-store';
import { imageSrc, rowsOf, popupWidthCss, radiusCss, popupWidthOn, stepsOf, thankYouLook, widthVw } from '@shared/forms/models/form.models';
import { FormViewElement, countdownLeft, defineFormView, resizedBlock, typographyCss } from '@common/storefront-view/form-view.element';
import { defineSalesPopup } from './popup.element';

const trigger = (patch: Partial<FormTrigger> = {}): FormTrigger => ({ ...defaultTrigger(), ...patch });
const rule = (id: string, patch: Partial<FormTrigger> = {}, createdAt = '2026-01-01T00:00:00Z'): StorefrontRule => ({
  id, version: 1, type: 'newsletter', createdAt, trigger: trigger(patch),
});
const design = (id: string): StorefrontDesign => ({ id, version: 1, type: 'newsletter', style: defaultStyle(), subscribe: [] });

const visitPage = (path: string) => {
  history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, '', '/home');
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('pageKeyOf', () => {
  it.each([
    ['/', 'home'],
    ['/home', 'home'],
    ['/en/home', 'home'],
    ['/in/my-store/en/products/shoes/4', 'product-list'],
    ['/productdetails/air-plant', 'product-details'],
    ['/contactus', 'contact'],
    ['/aboutus', 'about'],
    ['/checkout', null],
    ['/cart', 'cart'],
    ['/constructor', null],
  ])('%s is %s', (path, key) => expect(pageKeyOf(path)).toBe(key));
});

describe('isPaymentPage', () => {
  it.each([
    ['/checkout', true],
    ['/en/checkout', true],
    ['/giftcards/checkout', true],
    ['/urlcheckout/12', true],
    ['/cart', false],
    ['/productdetails/checkout', false],
  ])('%s is %s', (path, expected) => expect(isPaymentPage(path)).toBe(expected));
});

describe('isEligible', () => {
  const visitor = { mayShow: () => true, returning: false };
  const ctx = { page: 'home' as const, device: 'desktop' as const, now: Date.parse('2026-12-01T00:00:00Z') };
  it.each<[string, Partial<FormTrigger>, boolean]>([
    ['all pages', {}, true],
    ['the page', { pagesShow: ['home'] }, true],
    ['another page', { pagesShow: ['contact'] }, false],
    ['a hidden page', { pagesHide: ['home'] }, false],
    ['another device', { devices: ['mobile'] }, false],
    ['new visitors', { audience: 'new' }, true],
    ['returning visitors', { audience: 'returning' }, false],
    ['not started', { startAt: '2026-12-02T00:00:00Z' }, false],
    ['over', { endAt: '2026-12-01T00:00:00Z' }, false],
  ])('%s', (_name, patch, expected) => expect(isEligible(rule('a', patch), ctx, visitor)).toBe(expected));

  it('a page the merchant cannot pick only gets "all pages" forms', () => {
    expect(isEligible(rule('a'), { ...ctx, page: null }, visitor)).toBe(true);
    expect(isEligible(rule('a', { pagesShow: ['home'] }), { ...ctx, page: null }, visitor)).toBe(false);
  });
  it('tells phones from desktops', () => expect([deviceOf(400), deviceOf(768)]).toEqual(['mobile', 'desktop']));
});

describe('VisitorStore', () => {
  const hours = (cooldownHours: number) => ({ cooldownHours });
  it('applies the cooldown, and never shows a submitted form again', () => {
    const store = new VisitorStore('766');
    expect(store.mayShow('a', hours(24), 0)).toBe(true);
    store.closed('a', 0);
    expect(store.mayShow('a', hours(24), 23 * 3_600_000)).toBe(false);
    expect(new VisitorStore('766').mayShow('a', hours(24), 24 * 3_600_000)).toBe(true);
    store.submitted('a');
    for (const frequency of ['hours', 'always', 'session', 'visitor'] as const) {
      expect(new VisitorStore('766').mayShow('a', { frequency, cooldownHours: 0 }, 1e12)).toBe(false);
    }
  });
  it('once per session, once per visitor, or every visit', () => {
    const may = (frequency: 'session' | 'visitor' | 'always') => new VisitorStore('766').mayShow('a', { frequency, cooldownHours: 24 });
    expect([may('session'), may('visitor'), may('always')]).toEqual([true, true, true]);
    new VisitorStore('766').shown('a');
    expect([may('session'), may('visitor'), may('always')]).toEqual([false, false, true]);
    sessionStorage.clear(); // a new session
    expect([may('session'), may('visitor'), may('always')]).toEqual([true, false, true]);
  });
  it('a visitor is new for the whole first session, and returning after it', () => {
    expect(new VisitorStore('766').returning).toBe(false);
    expect(new VisitorStore('766').returning).toBe(false);
    sessionStorage.clear();
    expect(new VisitorStore('766').returning).toBe(true);
  });
  it('works without storage', () => {
    const store = new VisitorStore('766', null, null);
    store.closed('a');
    expect(store.mayShow('a', hours(1))).toBe(false);
    store.shown('b');
    expect(store.mayShow('b', { frequency: 'session', cooldownHours: 0 })).toBe(false);
  });
});

describe('watchTriggers', () => {
  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    window.dispatchEvent(new Event('scroll'));
  };
  beforeEach(() => {
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true });
  });

  it('with nothing set it is reached immediately', () => {
    const reached = vi.fn();
    watchTriggers(trigger(), reached);
    vi.advanceTimersByTime(0);
    expect(reached).toHaveBeenCalledOnce();
  });
  it('waits for the delay', () => {
    const reached = vi.fn();
    watchTriggers(trigger({ afterSeconds: 10 }), reached);
    vi.advanceTimersByTime(9999);
    expect(reached).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reached).toHaveBeenCalledOnce();
  });
  it('waits for the scroll depth', () => {
    const reached = vi.fn();
    watchTriggers(trigger({ scrollPercent: 25 }), reached);
    scrollTo(240);
    expect(reached).not.toHaveBeenCalled();
    scrollTo(250);
    expect(reached).toHaveBeenCalledOnce();
  });
  it('a page that cannot scroll never reaches a scroll depth', () => {
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 900, configurable: true });
    const reached = vi.fn();
    watchTriggers(trigger({ scrollPercent: 25 }), reached);
    scrollTo(0);
    expect(reached).not.toHaveBeenCalled();
  });
  it('sees the pointer leave through the top, and nowhere else', () => {
    const reached = vi.fn();
    watchTriggers(trigger({ exitIntent: true }), reached);
    document.dispatchEvent(new MouseEvent('mouseout', { clientY: 300 }));
    document.dispatchEvent(new MouseEvent('mouseout', { clientY: -1, relatedTarget: document.body }));
    expect(reached).not.toHaveBeenCalled();
    document.dispatchEvent(new MouseEvent('mouseout', { clientY: -1 }));
    expect(reached).toHaveBeenCalledOnce();
  });
  it('fires once for the first of several, and not after stop', () => {
    const reached = vi.fn();
    watchTriggers(trigger({ afterSeconds: 3, scrollPercent: 25 }), reached);
    scrollTo(900);
    vi.advanceTimersByTime(5000);
    expect(reached).toHaveBeenCalledOnce();
    const stopped = vi.fn();
    watchTriggers(trigger({ afterSeconds: 3 }), stopped)();
    vi.advanceTimersByTime(5000);
    expect(stopped).not.toHaveBeenCalled();
  });
});

describe('PopupController', () => {
  const setup = async (forms: StorefrontRule[], serverTime = new Date().toISOString()) => {
    const api = {
      rules: vi.fn(async () => ({ serverTime, forms })),
      design: vi.fn(async (id: string) => design(id)),
      view: vi.fn(),
    };
    const controller = new PopupController(api, new VisitorStore('766'));
    const shown: (string | null)[] = [];
    controller.subscribe((d) => shown.push(d?.id ?? null));
    await controller.start();
    return { api, controller, shown };
  };
  const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('opens the highest priority first, then the next after it is closed', async () => {
    const { api, controller, shown } = await setup([rule('b', { priority: 5 }), rule('a', { priority: 1 })]);
    await pass(100);
    expect(shown).toEqual([null, 'a']);
    controller.closeCurrent();
    await pass(3000);
    expect(shown).toEqual([null, 'a', null, 'b']);
    expect(api.view.mock.calls).toEqual([['a'], ['b']]);
  });
  it('with equal priority shows the one created first', async () => {
    const { shown } = await setup([rule('new', {}, '2026-02-01T00:00:00Z'), rule('old', {}, '2026-01-01T00:00:00Z')]);
    await pass(100);
    expect(shown).toEqual([null, 'old']);
  });
  it('never opens a second popup over an open one', async () => {
    const { shown } = await setup([rule('a'), rule('b', { afterSeconds: 3 })]);
    await pass(10_000);
    expect(shown).toEqual([null, 'a']);
  });
  it('does not repeat a closed popup on the next page during its cooldown', async () => {
    const { controller, shown } = await setup([rule('a', { cooldownHours: 24 })]);
    await pass(100);
    controller.closeCurrent();
    visitPage('/products');
    await pass(10_000);
    expect(shown).toEqual([null, 'a', null]);
  });
  it('starts over on a new page: the old timer is dropped, and page rules apply', async () => {
    const { shown } = await setup([rule('a', { afterSeconds: 10, pagesShow: ['home'] }), rule('c', { pagesShow: ['contact'] })]);
    await pass(9000);
    visitPage('/contactus');
    await pass(10_000);
    expect(shown).toEqual([null, 'c']);
  });
  it('drops a design that arrives after the shopper left the page', async () => {
    const { api, shown } = await setup([rule('a', { pagesShow: ['home'] })]);
    api.design.mockImplementationOnce(async (id) => {
      visitPage('/contactus');
      return design(id);
    });
    await pass(5000);
    expect(shown).toEqual([null]);
  });
  it('skips a form that was disabled meanwhile', async () => {
    const { api, shown } = await setup([rule('a', { priority: 1 }), rule('b', { priority: 2 })]);
    api.design.mockRejectedValueOnce(new Error('404'));
    await pass(100);
    expect(shown).toEqual([null, 'b']);
  });
  it('never opens on a payment page', async () => {
    history.replaceState(null, '', '/checkout');
    const { shown } = await setup([rule('a')]);
    await pass(1000);
    expect(shown).toEqual([null]);
  });
  it('once per session: not on the next page even when it was not closed', async () => {
    const { shown } = await setup([rule('a', { frequency: 'session' })]);
    await pass(100);
    const again = await setup([rule('a', { frequency: 'session' })]); // the page was loaded again
    await pass(1000);
    expect([shown, again.shown]).toEqual([[null, 'a'], [null]]);
  });
  it('uses the server clock for schedules', async () => {
    const { shown } = await setup([rule('a', { startAt: '2030-01-01T00:00:00Z' })], '2030-06-01T00:00:00Z');
    await pass(100);
    expect(shown).toEqual([null, 'a']);
  });
  it('tells a re-created element what is open', async () => {
    const { controller } = await setup([rule('a')]);
    await pass(100);
    const again = vi.fn();
    controller.subscribe(again);
    expect(again).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });
  it('stays quiet when the API is down', async () => {
    const api = { rules: vi.fn(async () => Promise.reject(new Error('down'))), design: vi.fn(), view: vi.fn() };
    await new PopupController(api as never, new VisitorStore('766')).start();
    await pass(1000);
    expect(api.design).not.toHaveBeenCalled();
  });
  it('a spin is remembered when the server accepts it: a refresh shows that prize again, not a new wheel, until closed', async () => {
    const won = { afterSubmit: 'success', redirectUrl: '', thankYou: [], thankYouBackground: null, confetti: false, prize: { slice: 2, text: '10% OFF', coupon: 'SPIN10' } } as const;
    const { controller } = await setup([rule('a')]);
    await pass(100);
    controller.markSubmitted({ ...won, thankYou: [...won.thankYou] });

    // The page is loaded again (during the spin, or before the prize was closed).
    const designs: (string | null)[] = [];
    const again = await setup([rule('a'), rule('b', { priority: 5 })]);
    again.controller.subscribe((d) => designs.push(d?.won?.prize?.coupon ?? null));
    expect(again.shown).toEqual([null, 'a']);
    expect(designs).toEqual(['SPIN10']);
    expect(again.api.view).not.toHaveBeenCalled(); // not counted as a new view
    await pass(10_000);
    expect(again.shown).toEqual([null, 'a']); // nothing opens over it

    again.controller.closeCurrent();
    const third = await setup([rule('a')]);
    await pass(1000);
    expect(third.shown).toEqual([null]); // closed: seen, and the form is submitted
  });
  it('a form without a prize is only marked submitted', async () => {
    const { controller } = await setup([rule('a')]);
    await pass(100);
    controller.markSubmitted({ afterSubmit: 'success', redirectUrl: '', thankYou: [], thankYouBackground: null, confetti: false });
    expect(new VisitorStore('766').unclosedPrizes()).toEqual([]);
    expect(new VisitorStore('766').mayShow('a', { frequency: 'always', cooldownHours: 0 })).toBe(false);
  });
});

describe('<sales-popup>', () => {
  it('reports ready when it connects, and again after the platform changes an attribute', async () => {
    defineSalesPopup();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: { serverTime: new Date().toISOString(), forms: [] } }))));
    const events: any[] = [];
    document.addEventListener('zb:event', (e) => events.push((e as CustomEvent).detail));
    const element = document.createElement('zb-sales-popup-storefront-widget');
    element.setAttribute('store-id', '766');
    element.setAttribute('api-base-url', 'https://api.example.com');
    document.body.append(element);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ contract: 1, type: 'ready', data: { available: true } });
    expect(events[0].instanceId).toBeTruthy();
    element.setAttribute('store-id', '767');
    expect(events).toHaveLength(1); // not yet: the platform resets its state in this same task
    await Promise.resolve();
    expect(events).toHaveLength(2);
    element.remove();
    vi.unstubAllGlobals();
  });
});

describe('<zb-sales-popup-view>', () => {
  const mount = async (editable: boolean) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = [
      { id: 'h1', kind: 'heading', text: '<img src=x onerror=alert(1)>', size: 20, color: '#000000', align: 'left' },
      { id: 'b1', kind: 'button', label: 'Close', action: 'close', url: '', background: '#000000', color: '#ffffff' },
    ];
    view.editable = editable;
    const events: string[] = [];
    view.addEventListener('block-select', (e) => events.push('select ' + (e as CustomEvent).detail));
    view.addEventListener('form-close', () => events.push('close'));
    document.body.append(view);
    await view.updateComplete;
    return { view, events, root: view.renderRoot as ShadowRoot };
  };

  it('shows merchant text as text, never as HTML', async () => {
    const { root } = await mount(false);
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('h2')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });
  it('uses its buttons on the storefront', async () => {
    const { root, events } = await mount(false);
    root.querySelector<HTMLElement>('.button')!.click();
    expect(events).toEqual(['close']);
  });
  it('picks components in the editor instead of using them', async () => {
    const { root, events } = await mount(true);
    root.querySelector<HTMLElement>('.button')!.click();
    root.querySelector<HTMLElement>('h2')!.click();
    root.querySelector<HTMLElement>('.close')!.click();
    expect(events).toEqual(['select b1', 'select h1']);
  });
});

describe('block sizes', () => {
  const draw = async (blocks: Block[], editable = false, selectedId: string | null = null) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    view.editable = editable;
    view.selectedId = selectedId;
    document.body.append(view);
    await view.updateComplete;
    const root = view.renderRoot as ShadowRoot;
    return { view, root, box: (id: string) => root.querySelector<HTMLElement>(`[data-id="${id}"]`)! };
  };
  const button: Block = { id: 'b', kind: 'button', label: 'Go', action: 'close', url: '', background: '#000000', color: '#ffffff' };
  const image: Block = { id: 'i', kind: 'image', url: 'https://cdn.example.com/a.png', alt: '' };

  it('draws full width when no size is set', async () => {
    const { box, root } = await draw([button, image]);
    expect(box('b').getAttribute('style')).toBe('');
    expect(root.querySelector('img')!.getAttribute('style')).toBe('');
  });
  it('places a narrower block and sizes images and buttons', async () => {
    const { box, root } = await draw([
      { ...button, width: 50, align: 'right', height: 60 },
      { ...image, width: 40, height: 120, fit: 'fit' },
      { id: 'h', kind: 'heading', text: 'Hi', size: 20, color: '#000000', align: 'left', width: 70 },
    ]);
    // 50 + 40 fit in one row; the heading (70) starts the next.
    expect(box('b').getAttribute('style')).toBe('flex:0 0 calc(50% - 6px)');
    expect(root.querySelector('.button')!.getAttribute('style')).toContain('min-height:60px');
    expect(box('i').getAttribute('style')).toBe('flex:0 0 calc(40% - 7.2px)');
    expect(root.querySelector('img')!.getAttribute('style')).toBe('width:100%;height:120px;object-fit:contain');
    expect(box('h').getAttribute('style')).toBe('flex:0 0 calc(70% - 3.6px)');
    const rows = [...root.querySelectorAll('.row')];
    expect(rows.map((r) => [r.className, r.getAttribute('style')])).toEqual([
      ['row shared', 'justify-content:space-between'],
      ['row', 'justify-content:flex-start'],
    ]);
  });
  it('shows resize handles only on the selected block in the editor', async () => {
    expect((await draw([button], false, 'b')).root.querySelector('.handle')).toBeNull();
    const { root } = await draw([{ ...button, align: 'right' }, image], true, 'b');
    expect([...root.querySelectorAll('.handle')].map((h) => h.className)).toEqual(['handle x start', 'handle y ', 'handle xy start']);
    const text = await draw([{ id: 't', kind: 'text', text: 'x', size: 14, color: '#000000', align: 'left' }], true, 't');
    expect(text.root.querySelectorAll('.handle').length).toBe(1);
  });
});

describe('an icon', () => {
  const shape = async (patch: object) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = [{ id: 'i', kind: 'icon', icon: 'gift', size: 40, color: '#111111', ...patch } as Block];
    document.body.append(view);
    await view.updateComplete;
    const style = (view.renderRoot as ShadowRoot).querySelector<HTMLElement>('.icon-shape')!.style;
    view.remove();
    return style;
  };

  it('is bare without a background or border', async () => {
    const s = await shape({});
    expect(s.padding).toBe('');
    expect(s.border).toBe('');
    expect((await shape({ background: { type: 'transparent' } })).padding).toBe('');
  });
  it('keeps the circle of a form saved with a plain color behind it', async () => {
    const s = await shape({ background: '#f3f4f6' });
    expect(s.background).toContain('rgb(243, 244, 246)');
    expect(s.padding).toBe('24px');
    expect(s.borderRadius).toBe('50%');
  });
  it('has a border, in its own color or the icon color, and rounded corners', async () => {
    const s = await shape({ border: true, radius: 20 });
    expect(s.border).toBe('2px solid rgb(17, 17, 17)');
    expect(s.padding).toBe('24px');
    expect(s.borderRadius).toBe('20%');
    expect((await shape({ border: true, borderColor: '#ff0000', borderWidth: 4 })).border).toBe('4px solid rgb(255, 0, 0)');
  });
  it('can have a gradient behind it', async () => {
    const s = await shape({ background: { type: 'gradient', from: '#ffffff', to: '#000000', angle: 90 } });
    expect(s.background).toContain('linear-gradient');
  });
});

describe('rowsOf', () => {
  const b = (id: string, width?: number): Block => ({ id, kind: 'text', text: '', size: 14, color: '#000000', align: 'left', width });
  const ids = (blocks: Block[]) => rowsOf(blocks).map((r) => r.map((x) => x.id).join('+'));
  it('puts blocks side by side while they fit in 100%', () => {
    expect(ids([b('a', 50), b('b', 50), b('c', 50)])).toEqual(['a+b', 'c']);
    expect(ids([b('a', 30), b('b', 30), b('c', 40), b('d')])).toEqual(['a+b+c', 'd']);
    expect(ids([b('a'), b('b', 60), b('c', 60)])).toEqual(['a', 'b', 'c']);
    expect(ids([])).toEqual([]);
  });
  it('lines a row with a field up at the bottom', async () => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = [
      { id: 'e', kind: 'input', field: 'email', label: 'Email', placeholder: '', required: true, width: 70 },
      { id: 's', kind: 'button', label: 'Join', action: 'submit', url: '', background: '#000000', color: '#ffffff', width: 30 },
    ];
    document.body.append(view);
    await view.updateComplete;
    expect(view.renderRoot.querySelector('.row')!.getAttribute('style')).toBe('justify-content:center;align-items:flex-end');
  });
});

describe('resizedBlock', () => {
  const start = { axis: 'xy', width: 200, height: 50, content: 400, gap: 0, align: 'left', heightRange: { min: 32, max: 120 } } as const;
  it('turns a drag into a percent and pixels', () => {
    expect(resizedBlock(start, 40, 10)).toEqual({ width: 60, height: 60 });
    expect(resizedBlock({ ...start, align: 'center' }, 40, 0)).toEqual({ width: 70, height: 50 });
    expect(resizedBlock({ ...start, align: 'right' }, -40, 0)).toEqual({ width: 60, height: 50 });
    // With the gap: a half-width block is 6px less than half the row.
    expect(resizedBlock({ ...start, gap: 12, width: 194, axis: 'x' }, 0, 0)).toEqual({ width: 50 });
  });
  it('stays inside the limits and moves only its own axis', () => {
    expect(resizedBlock(start, -500, -500)).toEqual({ width: 20, height: 32 });
    expect(resizedBlock(start, 500, 500)).toEqual({ width: 100, height: 120 });
    expect(resizedBlock({ ...start, axis: 'x' }, 40, 99)).toEqual({ width: 60 });
    expect(resizedBlock({ ...start, axis: 'y', heightRange: null }, 40, 99)).toEqual({});
  });
});

describe('imageSrc', () => {
  it('loads uploaded images from the API, and leaves other addresses alone', () => {
    expect(imageSrc('asset:abc', 'https://api.example.com/')).toBe('https://api.example.com/storefront/assets/abc');
    expect(imageSrc('https://cdn.example.com/a.png', 'https://api.example.com')).toBe('https://cdn.example.com/a.png');
  });
});

describe('the image of a page', () => {
  const draw = async (patch: object) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = { ...defaultStyle({ background: '#112233' }), imageUrl: 'asset:abc', ...patch };
    view.apiBaseUrl = 'https://api.example.com';
    document.body.append(view);
    await view.updateComplete;
    const card = view.renderRoot.querySelector('.card')!;
    return { card, style: card.getAttribute('style')!, art: card.querySelector('.art'), banner: card.querySelector('.banner') };
  };
  const SRC = 'https://api.example.com/storefront/assets/abc';

  it.each([
    ['left', undefined, '42%'],
    ['right', 55, '55%'],
  ] as const)('%s, width %s', async (imageSide, imageWidth, width) => {
    const { art, banner, style, card } = await draw({ imageSide, imageWidth });
    expect(art!.getAttribute('style')).toContain(SRC);
    expect(banner).toBeNull();
    expect(card.classList.contains(imageSide)).toBe(true);
    expect(style).toContain(`--image-width:${width}`);
  });
  it.each([
    ['top', undefined, '180px', true],
    ['bottom', 300, '300px', false],
  ] as const)('%s, height %s', async (imageSide, imageHeight, height, first) => {
    const { art, banner, style, card } = await draw({ imageSide, imageHeight });
    expect(banner!.getAttribute('src')).toBe(SRC);
    expect(art).toBeNull();
    expect(style).toContain(`--image-height:${height}`);
    const form = card.querySelector('form')!;
    expect(!!(banner!.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(first);
  });
  it('a background is over the color, and only there', async () => {
    const { art, banner, style } = await draw({ imageSide: 'background', backgroundFit: 'fit', backgroundPosition: 'top' });
    expect(style).toContain(`url("${SRC}") top / contain no-repeat, #112233`);
    expect([art, banner]).toEqual([null, null]);
    expect(style).toContain('background-blend-mode:normal;');
  });
  it('a background can blend with the color; other images never do', async () => {
    expect((await draw({ imageSide: 'background', backgroundBlend: 'multiply' })).style).toContain('background-blend-mode:multiply;');
    expect((await draw({ imageSide: 'left', backgroundBlend: 'multiply' })).style).not.toContain('blend');
  });
  it('without an image there is only the color', async () => {
    for (const patch of [{ imageUrl: '', imageSide: 'left' }, { imageSide: 'none' }]) {
      const { art, banner, style } = await draw(patch);
      expect(style).toContain('background:#112233;');
      expect([art, banner]).toEqual([null, null]);
    }
  });
  it('a page can have a gradient, under its background image too, or no background at all', async () => {
    const gradient = { type: 'gradient', from: '#ff0000', to: '#0000ff', angle: 45 };
    expect((await draw({ imageSide: 'none', background: gradient })).style).toContain('background:linear-gradient(45deg, #ff0000, #0000ff);');
    expect((await draw({ imageSide: 'background', background: gradient })).style).toContain(`url("${SRC}") center / cover no-repeat, linear-gradient(45deg, #ff0000, #0000ff)`);
    const clear = await draw({ imageSide: 'none', background: { type: 'transparent' } });
    expect(clear.style).toContain('background:transparent;');
    // Text not colored by the merchant is dark on a gradient that starts light, light on one that starts dark.
    expect((await draw({ imageSide: 'none', background: { ...gradient, from: '#ffffff' } })).style).toContain('--ink:#111827');
    expect((await draw({ imageSide: 'none', background: { ...gradient, from: '#000000' } })).style).toContain('--ink:#ffffff');
  });
  it('an address cannot break out of the style', async () => {
    const { style } = await draw({ imageSide: 'background', imageUrl: 'https://x.example/a.png");color:red;x:("' });
    expect(style).toContain('%22');
    expect(style.match(/"/g)).toHaveLength(2);
  });
});

describe('thankYouLook', () => {
  const style = { ...defaultStyle({ background: '#111111', width: 420, imageUrl: 'asset:a', imageSide: 'background' }), imageWidth: 30 };
  it('never shows the image of the subscribe page', () => {
    expect(thankYouLook(style)).toMatchObject({ background: '#111111', width: 420, imageUrl: '', imageSide: 'none', imageWidth: undefined });
  });
  it('uses its own image and color', () => {
    expect(thankYouLook(style, { imageUrl: 'asset:b', imageSide: 'top' })).toMatchObject({ background: '#111111', imageUrl: 'asset:b', imageSide: 'top' });
    expect(thankYouLook(style, { background: '#ffffff' })).toMatchObject({ background: '#ffffff', imageUrl: '' });
  });
});

describe('corner radius', () => {
  it('draws one radius, or one per corner', () => {
    expect(radiusCss({ radius: 12 })).toBe('12px');
    expect(radiusCss({ radius: 12, cornerRadii: [0, 24, 8, 40] })).toBe('0px 24px 8px 40px');
  });
  it('tells the content how round each corner is', async () => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = { ...defaultStyle(), cornerRadii: [0, 300, 8, 40] };
    view.blocks = [];
    document.body.append(view);
    await view.updateComplete;
    expect(view.renderRoot.querySelector('.card')!.getAttribute('style')).toContain('--tl:0px;--tr:300px;--br:8px;--bl:40px;');
  });
  it.each([
    [100, false],
    [101, true],
  ])('top right radius %s: close button outside the curve %s', async (tr, outside) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = { ...defaultStyle({ background: '#112233' }), cornerRadii: [0, tr, 0, 0] };
    view.blocks = [];
    document.body.append(view);
    await view.updateComplete;
    const close = view.renderRoot.querySelector<HTMLElement>('.close')!;
    expect(close.classList.contains('outside')).toBe(outside);
    expect(close.parentElement?.classList.contains('card') ?? false).toBe(!outside);
  });
});

describe('popup width', () => {
  it.each([
    // screen, vw, px: on a phone the popup fills the screen, on a big one it grows with it.
    [375, 35, 343],
    [768, 35, 360],
    [1366, 35, 478.1],
    [1920, 35, 672],
    [375, 90, 343],
    [1920, 90, 1728],
  ])('on %s px, %s vw', (screen, vw, px) => expect(popupWidthOn(screen, vw)).toBeCloseTo(px));

  it('reads the pixels of older forms as vw', () => {
    expect([340, 480, 900, 260, 35].map(widthVw)).toEqual([25, 35, 66, 20, 35]);
    expect(popupWidthCss(480)).toBe('min(100vw - 32px, max(360px, 35vw))');
  });
});

describe('component settings', () => {
  const draw = async (blocks: Block[], seenAt?: number) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    if (seenAt !== undefined) view.seenAt = seenAt;
    const events: string[] = [];
    view.addEventListener('form-close', () => events.push('close'));
    view.addEventListener('form-submit', () => events.push('submit'));
    document.body.append(view);
    await view.updateComplete;
    const root = view.renderRoot as ShadowRoot;
    return { view, root, events, box: (id: string) => root.querySelector<HTMLElement>(`[data-id="${id}"]`)! };
  };

  it('writes only the text settings that are set', () => {
    expect(typographyCss({})).toBe('');
    expect(typographyCss({ weight: 700, letterSpacing: 0, lineHeight: 150 })).toBe('font-weight:700;letter-spacing:0px;line-height:1.5');
  });
  it('draws heading levels, justified text and container padding', async () => {
    const { root, box } = await draw([
      { id: 'h', kind: 'heading', text: 'Hi', level: 1, size: 32, color: '#000000', align: 'justify', weight: 400, padding: [4, 8, 12, 16] },
      { id: 'h2', kind: 'heading', text: 'Old', size: 20, color: '#000000', align: 'left' },
    ]);
    expect(root.querySelector('h1')!.getAttribute('style')).toBe('font-size:32px;color:#000000;text-align:justify;font-weight:400');
    expect(root.querySelector('h2')!.textContent).toBe('Old');
    expect(box('h').getAttribute('style')).toBe('padding:4px 8px 12px 16px');
  });
  it('styles a button: size, inner space, border and corners', async () => {
    const { root } = await draw([
      {
        id: 'b', kind: 'button', label: 'Go', action: 'close', url: '', background: '#000000', color: '#ffffff',
        size: 18, inner: [10, 20, 10, 20], border: { color: '#ff0000', width: 2, style: 'dashed' }, radius: [0, 8, 0, 8],
      },
    ]);
    expect(root.querySelector('.button')!.getAttribute('style')).toBe(
      'background:#000000;color:#ffffff;font-size:18px;padding:10px 20px 10px 20px;border:dashed #ff0000;border-width:2px;border-radius:0px 8px 0px 8px',
    );
  });
  it('draws gradient and transparent component backgrounds; a plain color stays as it was', async () => {
    const gradient = { type: 'gradient', from: '#111111', to: '#333333', angle: 90 } as const;
    const { root } = await draw([
      { id: 'b', kind: 'button', label: 'Go', action: 'close', url: '', background: gradient, color: '#ffffff' },
      { id: 'e', kind: 'input', field: 'email', label: 'Email', placeholder: '', required: false, background: { type: 'transparent' } },
      { id: 'q', kind: 'choice', control: 'radio', label: 'Pick', options: ['A'], required: false, background: '#ffeeddaa' },
      { id: 'c', kind: 'countdown', endsAt: '2099-01-01T00:00:00Z', color: '#ffffff', background: gradient },
    ] as Block[]);
    expect(root.querySelector('.button')!.getAttribute('style')).toContain('background:linear-gradient(90deg, #111111, #333333);');
    expect(root.querySelector('input[name=email]')!.getAttribute('style')).toContain('background:transparent');
    expect(root.querySelector('.option')!.getAttribute('style')).toContain('background:#ffeeddaa');
    expect(root.querySelector('.countdown')!.getAttribute('style')).toContain('--box:linear-gradient(90deg, #111111, #333333)');
  });
  it('asks for a birthday as a day and a month (no year unless asked), with the merchant’s message when a required field is empty', async () => {
    const { root, events } = await draw([
      { id: 'd', kind: 'input', field: 'birthday', label: 'Birthday', placeholder: '', required: true, message: 'When is your birthday?' },
      { id: 's', kind: 'button', label: 'Send', action: 'submit', url: '', background: '#000000', color: '#ffffff' },
    ]);
    const day = root.querySelector<HTMLSelectElement>('select[name="birthday-day"]')!;
    const month = root.querySelector<HTMLSelectElement>('select[name="birthday-month"]')!;
    expect([day.getAttribute('autocomplete'), month.getAttribute('autocomplete')]).toEqual(['bday-day', 'bday-month']);
    expect(root.querySelector('input[name="birthday-year"]')).toBeNull();
    root.querySelector('form')!.requestSubmit();
    expect(day.validationMessage).toBe('When is your birthday?');
    expect(events).toEqual([]);
    day.value = '02';
    month.value = '04';
    root.querySelector('form')!.requestSubmit();
    expect(events).toEqual(['submit']);
  });
  it('“No, thanks” closes the popup', async () => {
    const { root, events } = await draw([{ id: 'n', kind: 'nothanks', text: 'No, thanks', color: '#6b7280', size: 14, align: 'center' }]);
    root.querySelector<HTMLElement>('.nothanks')!.click();
    expect(events).toEqual(['close']);
  });
  it('fills a coupon with a gradient', async () => {
    const { root } = await draw([
      { id: 'c', kind: 'coupon', code: 'SAVE10', background: { type: 'gradient', from: '#ff0000', to: '#0000ff', angle: 90 }, borderColor: '#000000', radius: 12 },
    ]);
    expect(root.querySelector('.coupon')!.getAttribute('style')).toBe('background:linear-gradient(90deg, #ff0000, #0000ff);border-color:#000000;border-radius:12px');
  });
  it("a coupon's text color colors its code and Copy button", async () => {
    const { root } = await draw([{ id: 'c', kind: 'coupon', code: 'SAVE10', color: '#ae8313' }]);
    expect(root.querySelector('.coupon')!.getAttribute('style')).toBe('color:#ae8313');
    expect(getComputedStyle(root.querySelector('.coupon button')!).color).toBe('rgb(174, 131, 19)');
  });
  it('a per-visitor countdown runs from when the shopper first saw the popup', async () => {
    const block = { id: 't', kind: 'countdown', mode: 'dynamic', endsAt: '2020-01-01T00:00:00Z', duration: 3600, color: '#000000' } as const;
    expect(countdownLeft(block, 1_000_000, 1_000_000)).toBe(3600);
    expect(countdownLeft(block, 1_000_000 + 3_000_000, 1_000_000)).toBe(600);
    expect(countdownLeft({ ...block, mode: 'fixed' }, Date.parse('2019-12-31T23:59:00Z'), 0)).toBe(60);
    const { root } = await draw(
      [{ ...block, labels: { days: 'd', seconds: 's' }, theme: 'dark', separator: { show: true, size: 20, color: '#ff0000' } }],
      Date.now(),
    );
    const timer = root.querySelector('.countdown')!;
    expect(timer.classList.contains('boxed')).toBe(true);
    expect([...timer.querySelectorAll('span:not(.sep)')].map((s) => s.textContent)).toEqual(['d', 'hours', 'min', 's']);
    expect([...timer.querySelectorAll('b')].map((s) => s.textContent)).toEqual(['00', '01', '00', '00']);
    expect(timer.querySelectorAll('.sep')).toHaveLength(3);
  });
  it('remembers when a visitor first saw a popup', () => {
    expect(new VisitorStore('766').shown('a', 1000)).toBe(1000);
    expect(new VisitorStore('766').shown('a', 5000)).toBe(1000);
  });
});

describe('form field settings', () => {
  const draw = async (blocks: Block[]) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    const sent: { fields: Record<string, string> }[] = [];
    view.addEventListener('form-submit', (e) => sent.push((e as CustomEvent).detail));
    document.body.append(view);
    await view.updateComplete;
    return { view, root: view.renderRoot as ShadowRoot, sent };
  };
  const input = (field: 'email' | 'phone' | 'birthday', extra: object = {}): Block =>
    ({ id: field, kind: 'input', field, label: field === 'email' ? 'Email' : field === 'phone' ? 'Phone' : 'Birthday', placeholder: '', required: false, ...extra }) as Block;

  it('a phone field has a country code: the merchant’s, or the shopper’s choice', async () => {
    const { view, root, sent } = await draw([input('phone', { country: 'US' })]);
    const select = root.querySelector<HTMLSelectElement>('select[name=phone-country]')!;
    expect(select.getAttribute('aria-label')).toBe('Country code');
    expect(root.querySelector('.cc > span')!.textContent).toBe('+1');
    root.querySelector<HTMLInputElement>('input[name=phone]')!.value = '555 0100';
    root.querySelector('form')!.requestSubmit();
    select.value = 'GB';
    select.dispatchEvent(new Event('change'));
    await view.updateComplete;
    expect(root.querySelector('.cc > span')!.textContent).toBe('+44');
    root.querySelector('form')!.requestSubmit();
    expect(sent.map((s) => s.fields['phone'])).toEqual(['+1 555 0100', '+44 555 0100']);
  });
  it('a required field says "<label> is required." unless the merchant wrote a message', async () => {
    const { root } = await draw([input('email', { required: true }), input('phone', { required: true, message: 'Your number, please' })]);
    expect(root.querySelector('input[name=email]')!.getAttribute('data-message')).toBe('Email is required.');
    expect(root.querySelector('input[name=phone]')!.getAttribute('data-message')).toBe('Your number, please');
  });
  it('a birthday can ask for the month first', async () => {
    const order = async (o?: 'md') => [...(await draw([input('birthday', o ? { order: o } : {})])).root.querySelectorAll('.dmy select')].map((s) => s.getAttribute('name'));
    expect(await order()).toEqual(['birthday-day', 'birthday-month']);
    expect(await order('md')).toEqual(['birthday-month', 'birthday-day']);
  });
  it('questions start with their chosen options, in their layout', async () => {
    const q = (id: string, control: 'checkbox' | 'radio' | 'dropdown', extra: object): Block =>
      ({ id, kind: 'choice', control, label: id, options: ['A', 'B', 'C'], required: false, ...extra }) as Block;
    const { root } = await draw([q('c', 'checkbox', { selected: ['A', 'C'], layout: 'grid' }), q('r', 'radio', { selected: ['B'], layout: 'horizontal' }), q('d', 'dropdown', { selected: ['C'] })]);
    const checked = (id: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="answer:${id}"]`)].filter((i) => i.checked).map((i) => i.value);
    expect(checked('c')).toEqual(['A', 'C']);
    expect(checked('r')).toEqual(['B']);
    expect(root.querySelector<HTMLSelectElement>('select[name="answer:d"]')!.value).toBe('C');
    expect([...root.querySelectorAll('fieldset.choice')].map((f) => f.className)).toEqual(['choice grid', 'choice horizontal']);
  });
  it('countdown sizes, a No thanks background and a border per side', async () => {
    const { root } = await draw([
      { id: 't', kind: 'countdown', endsAt: '2030-01-01T00:00:00Z', color: '#111111', numberSize: 40, labelSize: 14 },
      { id: 'n', kind: 'nothanks', text: 'No thanks', color: '#111111', size: 14, align: 'center', background: '#eeeeee' },
      {
        id: 'b', kind: 'button', label: 'Go', action: 'close', url: '', background: '#000000', color: '#ffffff',
        border: { color: '#111111', width: 1, style: 'solid', each: { top: { color: '#000001', style: 'solid' }, right: { color: '#000002', style: 'dotted' }, bottom: { color: '#000003', style: 'dashed' }, left: { color: '#000004', style: 'solid' } } },
      },
    ]);
    expect(root.querySelector('.countdown')!.getAttribute('style')).toContain('--number:40px;--label:14px');
    const no = root.querySelector('.nothanks')!;
    expect(no.classList.contains('filled')).toBe(true);
    expect(no.getAttribute('style')).toContain('background:#eeeeee');
    expect(root.querySelector('.button')!.getAttribute('style')).toContain('border-style:solid dotted dashed solid;border-color:#000001 #000002 #000003 #000004');
  });
});

describe('formatted text', () => {
  const draw = async (blocks: Block[], editable = false, selectedId: string | null = null) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    view.editable = editable;
    view.selectedId = selectedId;
    const typed: unknown[] = [];
    view.addEventListener('block-text', (e) => typed.push((e as CustomEvent).detail));
    document.body.append(view);
    await view.updateComplete;
    return { view, typed, root: view.renderRoot as ShadowRoot };
  };
  const heading = (rich?: string): Block => ({ id: 'h', kind: 'heading', text: 'Big sale here', ...(rich ? { rich } : {}), size: 20, color: '#000000', align: 'left' });

  it('draws the formatting as elements, and plain text as text', async () => {
    const { root } = await draw([
      heading('<b>Big</b> sale <a href="/sale">here</a>'),
      { id: 't', kind: 'text', text: '<b>not bold</b>', size: 14, color: '#000000', align: 'left' },
    ]);
    expect(root.querySelector('h2 b')!.textContent).toBe('Big');
    expect(root.querySelector('h2 a')!.getAttribute('href')).toBe('/sale');
    expect(root.querySelector('p')!.textContent).toBe('<b>not bold</b>');
  });
  it('opens other sites in a new tab, and puts no link inside a button', async () => {
    const { root } = await draw([
      heading('<a href="https://other.example.com">x</a>'),
      { id: 'b', kind: 'button', label: 'Go', rich: '<i>Go</i> <a href="/x">now</a>', action: 'close', url: '', background: '#000000', color: '#ffffff' },
    ]);
    expect(root.querySelector('h2 a')!.getAttribute('rel')).toBe('noopener noreferrer');
    expect(root.querySelector('.button i')!.textContent).toBe('Go');
    expect(root.querySelector('.button a')).toBeNull();
  });
  it('the selected text is typed on the popup, and sent back cleaned', async () => {
    const { root, typed } = await draw([heading('<b>Big</b> sale')], true, 'h');
    const box = root.querySelector<HTMLElement>('[data-rich="h"]')!;
    expect(box.getAttribute('contenteditable')).toBe('true');
    expect(box.innerHTML).toBe('<b>Big</b> sale');
    expect(root.querySelector('.format')).not.toBeNull();
    box.innerHTML = '<strong>Huge</strong> <span style="color:red">deal</span><img src="x" onerror="alert(1)">';
    box.dispatchEvent(new Event('input'));
    expect(typed).toEqual([{ id: 'h', text: 'Huge deal', rich: '<b>Huge</b> deal' }]);
    box.innerHTML = 'plain words';
    box.dispatchEvent(new Event('input'));
    expect(typed[1]).toEqual({ id: 'h', text: 'plain words' });
  });
});

describe('forms in steps', () => {
  const btn = (id: string, label: string, action: 'next' | 'prev' | 'submit'): Block => ({ id, kind: 'button', label, action, url: '', background: '#000000', color: '#ffffff' });
  const blocks: Block[] = [
    { id: 'e', kind: 'input', field: 'email', label: 'Email', placeholder: '', required: true },
    btn('n', 'Next', 'next'),
    { id: 's1', kind: 'step' },
    { id: 'p', kind: 'input', field: 'phone', label: 'Phone', placeholder: '', required: false },
    btn('b', 'Back', 'prev'),
    btn('go', 'Join', 'submit'),
  ];
  const draw = async () => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    const sent: unknown[] = [];
    view.addEventListener('form-submit', (e) => sent.push((e as CustomEvent).detail));
    document.body.append(view);
    await view.updateComplete;
    const root = view.renderRoot as ShadowRoot;
    const shown = () => [...root.querySelectorAll<HTMLElement>('[data-step]')].findIndex((s) => !s.hidden);
    const click = async (label: string) => {
      [...root.querySelectorAll<HTMLElement>('.button')].find((b) => b.textContent!.trim() === label)!.click();
      await view.updateComplete;
    };
    return { view, root, sent, shown, click };
  };

  it('splits the page at each step break', () => {
    expect(stepsOf(blocks).map((s) => s.map((b) => b.id))).toEqual([['e', 'n'], ['p', 'b', 'go']]);
    expect(stepsOf([])).toEqual([[]]);
  });
  it('Next checks this step first; Back goes back', async () => {
    const { root, shown, click } = await draw();
    expect(shown()).toBe(0);
    await click('Next');
    expect(shown()).toBe(0); // the email is required
    root.querySelector<HTMLInputElement>('input[name=email]')!.value = 'a@example.com';
    await click('Next');
    expect(shown()).toBe(1);
    await click('Back');
    expect(shown()).toBe(0);
  });
  it('sends the answers of every step', async () => {
    const { root, sent, click } = await draw();
    root.querySelector<HTMLInputElement>('input[name=email]')!.value = 'a@example.com';
    await click('Next');
    root.querySelector<HTMLInputElement>('input[name=phone]')!.value = '555 0100';
    root.querySelector('form')!.requestSubmit();
    // The phone gets the country code chosen beside it (India unless the merchant chose another).
    expect(sent).toEqual([{ fields: { email: 'a@example.com', phone: '+91 555 0100' }, consent: false, website: '' }]);
  });
  it('the bot trap has a name autofill does not fill, and is sent as website', async () => {
    const { root, sent } = await draw();
    expect(root.querySelector('input[name=website], input[name=url]')).toBeNull();
    root.querySelector<HTMLInputElement>('input[name=email]')!.value = 'a@example.com';
    root.querySelector<HTMLInputElement>('.trap input')!.value = 'spam';
    root.querySelector('form')!.requestSubmit();
    expect(sent[0]).toMatchObject({ website: 'spam' });
  });
  it('a wrong field on another step is shown on its step', async () => {
    const { view, root, shown } = await draw();
    view.step = 1;
    await view.updateComplete;
    root.querySelector('form')!.requestSubmit();
    await view.updateComplete;
    expect(shown()).toBe(0);
  });
});

describe('Two columns components', () => {
  const field = (id: string, f: 'firstName' | 'lastName' | 'email', label: string): Block => ({ id, kind: 'input', field: f, label, placeholder: '', required: false });
  const pair = (x: string, first: Block[], second: Block[], look: Partial<ColumnBlock> = { element: true, split: 33, gap: 8 }): Block[] => [
    { id: x, kind: 'column', role: 'start', ...look } as ColumnBlock,
    ...first,
    { id: `${x}2`, kind: 'column', role: 'next' },
    ...second,
    { id: `${x}3`, kind: 'column', role: 'end' },
  ];
  const blocks: Block[] = [
    ...pair('names', [field('f', 'firstName', 'First name')], [field('l', 'lastName', 'Last name')]),
    field('e', 'email', 'Email'),
    ...pair('empty', [], []),
  ];
  const draw = async (editable = false) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    view.editable = editable;
    const sent: unknown[] = [];
    view.addEventListener('form-submit', (e) => sent.push((e as CustomEvent).detail));
    document.body.append(view);
    await view.updateComplete;
    return { view, root: view.renderRoot as ShadowRoot, sent };
  };

  it('draw in order, each a block with two columns, their width and gap', async () => {
    const { root } = await draw();
    const els = [...root.querySelectorAll<HTMLElement>('.cols.element')];
    expect(els.map((el) => el.dataset['id'])).toEqual(['names', 'empty']);
    expect(els[0].style.getPropertyValue('--split')).toBe('33%');
    expect(els[0].style.getPropertyValue('--gap')).toBe('8px');
    expect([...els[0].querySelectorAll<HTMLElement>('[data-col]')].map((c) => c.dataset['col'])).toEqual(['names:first', 'names:second']);
    expect(els[0].querySelector('[data-col="names:first"] input[name=firstName]')).not.toBeNull();
    expect(root.querySelector('.col-empty')).toBeNull();
  });
  it('an empty column says where to drop, in the editor only', async () => {
    const { root } = await draw(true);
    expect(root.querySelectorAll('.col-empty')).toHaveLength(2);
  });
  it('sends the fields inside the columns', async () => {
    const { root, sent } = await draw();
    root.querySelector<HTMLInputElement>('input[name=firstName]')!.value = 'Ada';
    root.querySelector<HTMLInputElement>('input[name=lastName]')!.value = 'Lovelace';
    root.querySelector<HTMLInputElement>('input[name=email]')!.value = 'a@example.com';
    root.querySelector('form')!.requestSubmit();
    expect(sent[0]).toMatchObject({ fields: { firstName: 'Ada', lastName: 'Lovelace', email: 'a@example.com' } });
  });
});

describe('the PDF templates’ components', () => {
  const mount = async (blocks: Block[]) => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = blocks;
    const sent: unknown[] = [];
    view.addEventListener('form-submit', (e) => sent.push((e as CustomEvent).detail));
    document.body.append(view);
    await view.updateComplete;
    const root = view.renderRoot as ShadowRoot;
    const click = async (label: string) => {
      [...root.querySelectorAll<HTMLElement>('.button')].find((b) => b.textContent!.trim() === label)!.click();
      await view.updateComplete;
    };
    return { view, root, sent, click };
  };
  const btn = (id: string, label: string, action: 'next' | 'skip' | 'submit'): Block => ({ id, kind: 'button', label, action, url: '', background: '#000000', color: '#ffffff' });

  it('Skip on the last step sends the form without what was typed on it', async () => {
    const { root, sent, click } = await mount([
      { id: 'e', kind: 'input', field: 'email', label: 'Email', placeholder: '', required: true },
      btn('n', 'Next', 'next'),
      { id: 's1', kind: 'step' },
      { id: 'p', kind: 'input', field: 'phone', label: 'Phone', placeholder: '', required: false },
      { id: 'c', kind: 'consent', label: 'SMS please', required: false, channel: 'sms' },
      btn('go', 'Complete', 'submit'),
      btn('k', 'Skip this step', 'skip'),
    ]);
    root.querySelector<HTMLInputElement>('input[name=email]')!.value = 'a@example.com';
    await click('Next');
    root.querySelector<HTMLInputElement>('input[name=phone]')!.value = '555 0100';
    root.querySelector<HTMLInputElement>('input[name=smsConsent]')!.checked = true;
    await click('Skip this step');
    expect(sent).toEqual([{ fields: { email: 'a@example.com' }, consent: false, smsConsent: false, website: '' }]);
  });
  it("draws a question's border settings, or no border", async () => {
    const q = { kind: 'choice', control: 'radio', label: 'Pick one', options: ['A', 'B'], required: false } as const;
    const { root } = await mount([
      { ...q, id: 'q', borderColor: '#ff0000', borderWidth: [1, 2, 3, 4], radius: 12, optionPadding: [4, 20, 4, 20] },
      { ...q, id: 'r', border: false, borderColor: '#ff0000', borderWidth: 3 },
    ]);
    const [styled, plain] = [...root.querySelectorAll<HTMLElement>('fieldset.choice')].map((f) => f.querySelector<HTMLElement>('.option')!.style);
    expect([styled.borderColor, styled.borderWidth, styled.borderRadius]).toEqual(['rgb(255, 0, 0)', '1px 2px 3px 4px', '12px']);
    expect([styled.padding, styled.minHeight]).toEqual(['4px 20px', '24px']);
    expect([plain.borderStyle, plain.borderWidth, plain.padding]).toEqual(['none', '', '']);
    expect(root.querySelector('input[type=radio]')).not.toBeNull();
  });
  it('sends the chosen options of a question', async () => {
    const { root, sent } = await mount([
      { id: 'q', kind: 'choice', control: 'checkbox', label: 'Pick any', options: ['Shoes', 'Bags', 'Hats'], required: true },
      btn('go', 'Join', 'submit'),
    ]);
    root.querySelector('form')!.requestSubmit();
    expect(sent).toEqual([]); // one at least
    const boxes = root.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
    boxes[0].checked = true;
    boxes[2].checked = true;
    root.querySelector('form')!.requestSubmit();
    expect(sent).toEqual([{ fields: {}, consent: false, answers: { q: ['Shoes', 'Hats'] }, website: '' }]);
  });
  it('can hide a field’s label from sight (not from screen readers), and link an image', async () => {
    const { root } = await mount([
      { id: 'e', kind: 'input', field: 'email', label: 'Email', placeholder: 'Email address', required: true, hideLabel: true },
      { id: 'i', kind: 'image', url: 'https://cdn.example.com/a.png', alt: 'Sale', link: '/collections/sale' },
    ]);
    expect(root.querySelector('.field span')!.className).toBe('visually-hidden');
    expect(root.querySelector('input[name=email]')!.closest('label')!.textContent).toContain('Email');
    expect(root.querySelector('a.image-link')!.getAttribute('href')).toBe('/collections/sale');
  });
});

describe('wheel of fortune', () => {
  const slices = [
    { text: '10% OFF', coupon: 'SPIN10', chance: 50 },
    { text: 'No luck', coupon: '', chance: 0 },
    { text: 'Free shipping', coupon: 'FREESHIP', chance: 30 },
    { text: '20% OFF', coupon: 'SPIN20', chance: 20 },
  ];

  it('each slice takes its chance of the hundred; a slice with no chance is never picked', () => {
    expect(chanceTotal(slices)).toBe(100);
    expect(pickSlice(slices, 0)).toBe(0);
    expect(pickSlice(slices, 49.99)).toBe(0);
    expect(pickSlice(slices, 50)).toBe(2);
    expect(pickSlice(slices, 79.99)).toBe(2);
    expect(pickSlice(slices, 80)).toBe(3);
    expect(pickSlice(slices, 99.999)).toBe(3);
    const counts = [0, 0, 0, 0];
    for (let roll = 0; roll < 100; roll += 0.5) counts[pickSlice(slices, roll)]++;
    expect(counts).toEqual([100, 0, 60, 40]);
  });

  it('a coupon at its winners limit is left out, its chance going to the open slices; nothing left to win: null', () => {
    const limited = [
      { text: '10% OFF', coupon: 'SPIN10', chance: 50, maxWins: 2 },
      { text: 'No luck', coupon: '', chance: 20 },
      { text: 'Free shipping', coupon: 'FREESHIP', chance: 30 },
    ];
    expect(openSlices(limited, new Map([['SPIN10', 1]]))).toEqual(limited);
    const open = openSlices(limited, new Map([['SPIN10', 2]]))!;
    expect(open.map((s) => s.chance)).toEqual([0, 20, 30]);
    expect(chanceTotal(open)).toBe(50);
    const counts = [0, 0, 0];
    for (let roll = 0; roll < 100; roll += 0.5) counts[pickSlice(open, (roll * chanceTotal(open)) / 100)]++;
    expect(counts).toEqual([0, 80, 120]);
    // Only a losing slice left: the wheel can no longer give anything.
    const one = [{ text: 'Win', coupon: 'WIN', chance: 70, maxWins: 1 }, { text: 'No luck', coupon: '', chance: 30 }];
    expect(openSlices(one, new Map([['WIN', 1]]))).toBeNull();
    // A wheel that was never set to give a coupon is not "used up".
    const never = [{ text: 'Win', coupon: 'WIN', chance: 0 }, { text: 'No luck', coupon: '', chance: 100 }];
    expect(openSlices(never, new Map())).toEqual(never);
  });

  it('the ring: thin or wide with lights, in the rim color either way', () => {
    const base = { ...(createBlock('wheel') as WheelBlock), pointerColor: '#111111' };
    const { rimColor: _r, thinRim: _t, ...plain } = base;
    expect(wheelRim(plain)).toEqual({ thin: true, color: '#111111' }); // made before the switch
    expect(wheelRim({ ...plain, rimColor: '#ae8313' })).toEqual({ thin: false, color: '#ae8313' });
    expect(wheelRim({ ...plain, rimColor: '#ae8313', thinRim: true })).toEqual({ thin: true, color: '#ae8313' });
    expect(wheelRim({ ...plain, thinRim: false })).toEqual({ thin: false, color: '#111111' });
  });

  it('shoppers get the words only, never the coupons, the chances or the winners limits', () => {
    const wheel = { ...(createBlock('wheel') as WheelBlock), slices: slices.map((s) => ({ ...s, maxWins: 7 })) };
    const shown = publicWheel(wheel);
    expect(JSON.stringify(shown)).not.toMatch(/SPIN|FREESHIP|maxWins/);
    expect(shown.slices.map((s) => s.text)).toEqual(slices.map((s) => s.text));
  });

  it('the prize comes first on the thank-you page, with its coupon when it has one', () => {
    expect(prizeBlocks({ slice: 0, text: '10% OFF', coupon: 'SPIN10' }, '#111827').map((b) => b.kind)).toEqual(['heading', 'coupon']);
    expect(prizeBlocks({ slice: 1, text: 'No luck', coupon: '' }, '#ffffff')).toEqual([
      expect.objectContaining({ kind: 'heading', text: 'No luck', color: '#ffffff' }),
    ]);
  });

  it('draws a slice per prize and stops the chosen one under the pointer', async () => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    view.blocks = [publicWheel({ ...(createBlock('wheel') as WheelBlock), slices })];
    document.body.append(view);
    await view.updateComplete;
    const root = view.renderRoot as ShadowRoot;
    expect(root.querySelectorAll('.wheel path')).toHaveLength(4);
    expect(root.querySelector('.wheel svg')!.getAttribute('aria-label')).toBe('Prize wheel: 10% OFF, No luck, Free shipping, 20% OFF');
    expect(root.querySelector('.wheel-label')!.textContent).toBe('Spin to win!');

    vi.spyOn(Math, 'random').mockReturnValue(0.5); // the middle of the slice
    const done = view.spin(2);
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    const turn = Number(/rotate\((-?[\d.]+)deg\)/.exec(root.querySelector<SVGGElement>('.wheel .spin')!.getAttribute('style')!)![1]);
    // Slice 2 of 4 starts half a turn round: half a turn more puts it at the top, after whole turns.
    expect(turn % 360).toBe(180);
    expect(turn).toBeGreaterThanOrEqual(360 * 6);
    expect(root.querySelector('[role=status]')!.textContent).toContain('Free shipping');
    view.remove();
  });

  it('draws the thin ring in the rim color too', async () => {
    defineFormView();
    const view = document.createElement('zb-sales-popup-view') as FormViewElement;
    view.look = defaultStyle();
    const wheel = { ...(createBlock('wheel') as WheelBlock), slices, rimColor: '#ae8313' };
    const ring = () => [...(view.renderRoot as ShadowRoot).querySelectorAll('.wheel .spin circle')].map((c) => `${c.getAttribute('stroke-width')}:${c.getAttribute('stroke')}`);
    view.blocks = [publicWheel(wheel)];
    document.body.append(view);
    await view.updateComplete;
    expect(ring()[0]).toBe('9:#ae8313'); // wide, with lights
    view.blocks = [publicWheel({ ...wheel, thinRim: true })];
    await view.updateComplete;
    expect(ring()).toEqual(['3:#ae8313']);
    view.remove();
  });
});

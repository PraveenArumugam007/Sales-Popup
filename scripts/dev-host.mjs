/**
 * Local Store Admin and storefront host for `zenbasket dev`, with real merchant tokens.   npm run dev:host
 *
 *   http://localhost:4611/admin   the admin element, signed in to the demo store
 *   http://localhost:4611/        the storefront element on a demo page
 *
 * `zenbasket dev`'s own mock host (/_dev/storeadmin) hands the admin a fake token, which the Worker rightly refuses:
 * it accepts only tokens signed with ZB_PLUGIN_SECRET. This page signs them with the throw-away secret in
 * worker/.dev.vars (created here when missing). It listens on this machine only, and /dev-token has no CORS header,
 * so another site cannot read a token from it. Run it next to `npm run dev`, which serves the bundles on `devPort`
 * (passed through at /bundles/) and the Worker on 8787. Anyone who can open this port, for example through a tunnel,
 * gets a merchant token from /dev-token: keep a tunnel to it private.
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDevVars, signMerchantJwt } from '../worker/scripts/zb-dev-sign.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const plugin = JSON.parse(readFileSync(join(root, 'plugin.json'), 'utf8'));
const PORT = Number(process.env.ZB_DEV_HOST_PORT ?? 4611);
const STORE = 766;
// The pages load the bundles from this server's own /bundles/, passed through from `npm run dev`, so they come from
// whatever address the page was opened at (localhost or a tunnel to this port) and need no second tunnel.
const bundleServer = `http://localhost:${plugin.devPort}/${plugin.code}`;
const BUNDLES = '/bundles';

const varsFile = join(root, 'worker', '.dev.vars');
if (!existsSync(varsFile)) writeFileSync(varsFile, `ZB_PLUGIN_SECRET=${randomBytes(32).toString('hex')}\nZB_PLUGIN_ID=42\n`);
const vars = parseDevVars(readFileSync(varsFile, 'utf8'));

/**
 * Sample manual discounts for the admin's discount picker, one of each state (dates relative to now), like the host's
 * discounts SDK (v2). Read only, as in Store Admin.
 */
const DEV_DISCOUNTS = `function devDiscounts() {
    const day = 86400000, at = (days) => new Date(Date.now() + days * day).toISOString();
    const all = [
      { id: '101', code: 'WELCOME10', title: 'Welcome 10%', kind: 'percentage', value: 10, active: true, everyone: true, hidden: true, usageLimit: 100, perCustomerLimit: 1, usedCount: 40 },
      { id: '102', code: 'FLAT5', title: '5 off over 50', kind: 'fixed', value: 5, active: true, everyone: true, hidden: false, usageLimit: 500, usedCount: 120, minOrder: 50, endsAt: at(20) },
      { id: '103', code: 'SPRING15', title: 'Spring sale', kind: 'percentage', value: 15, active: true, everyone: true, hidden: false, startsAt: at(30) },
      { id: '104', code: 'SUMMER20', title: 'Last summer', kind: 'percentage', value: 20, active: true, everyone: true, hidden: false, startsAt: at(-200), endsAt: at(-100) },
      { id: '105', code: 'PAUSED', title: 'Switched off', kind: 'fixed', value: 10, active: false, everyone: true, hidden: false },
      { id: '106', code: 'VIP25', title: 'VIP customers only', kind: 'percentage', value: 25, active: true, everyone: false, hidden: true },
    ];
    const listed = ({ usageLimit, perCustomerLimit, usedCount, minOrder, maxAmount, everyone, hidden, description, ...d }) => d;
    return {
      async search({ query = '', limit = 25, offset = 0 } = {}) {
        const q = query.trim().toLowerCase();
        const hits = all.filter((d) => !q || d.code.toLowerCase().includes(q) || d.title.toLowerCase().includes(q));
        return { items: hits.slice(offset, offset + limit).map(listed), total: hits.length };
      },
      async get(id) {
        const d = all.find((x) => x.id === id);
        return d ? { ...d } : null;
      },
    };
  }`;

/** Like the ZenBasket host: load the script, wait for the tag, set zbService and the surface config, attach. */
function page(surface) {
  const declared = plugin.surfaces[surface];
  const tag = (declared.elements.find((e) => e.primary) ?? declared.elements[0]).tag;
  const file = surface === 'storeadmin' ? 'store-admin.js' : 'storefront.js';
  const config = JSON.stringify(declared.config).replace(/</g, '\\u003c');
  const intro = surface === 'storefront' ? '<main style="font:16px system-ui;padding:40px"><h1>Demo store</h1><p>The popup appears here as it would on a store page.</p></main>' : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${plugin.name} - ${surface} (dev host)</title><style>body{margin:0;background:#f5f6f8}</style></head>
<body>${intro}<div id="slot"></div>
<script type="module">
  ${DEV_DISCOUNTS}
  await import('${BUNDLES}/${file}');
  await customElements.whenDefined('${tag}');
  const element = document.createElement('${tag}');
  element.zbService = {
    version: 2,
    auth: { getAccessToken: async () => (await fetch('/dev-token')).json() },
    discounts: devDiscounts(),
    core: { store: { getStoreId: () => ${STORE}, getLocationId: () => 1, getLanguageCode: () => 'en' } },
  };
  Object.assign(element, ${config});
  document.getElementById('slot').append(element);
</script></body></html>`;
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (pathname === '/dev-token') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ token: signMerchantJwt({ secret: vars.ZB_PLUGIN_SECRET, pluginId: vars.ZB_PLUGIN_ID, storeId: STORE }) }));
  }
  if (pathname.startsWith(`${BUNDLES}/`)) {
    const file = pathname.slice(BUNDLES.length + 1);
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(file) || file.split('/').includes('..')) return res.writeHead(404).end('Not found');
    return get(`${bundleServer}/${file}`, (up) => {
      res.writeHead(up.statusCode ?? 502, { 'Content-Type': up.headers['content-type'] ?? 'text/javascript', 'Cache-Control': 'no-store' });
      up.pipe(res);
    }).on('error', () => res.writeHead(502).end(`The bundle server ${bundleServer} is not running: start \`npm run dev\`.`));
  }
  const surface = pathname === '/admin' ? 'storeadmin' : pathname === '/' ? 'storefront' : null;
  if (!surface) return res.writeHead(404).end('Not found');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(page(surface));
}).listen(PORT, '127.0.0.1', () => console.log(`
Open the admin at http://localhost:${PORT}/admin and a store page at http://localhost:${PORT}/ (store ${STORE}).
` +
    `(http://localhost:${plugin.devPort}/_dev/storeadmin gets a fake token from the CLI, so its admin calls answer 401.)
`));

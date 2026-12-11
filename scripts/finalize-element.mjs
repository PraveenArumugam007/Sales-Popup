/**
 * Runs after `zenbasket build` (`npm run build:element`). Turns the CLI's flat `dist/` into the deployable folder the
 * ZenBasket host loads, like the Product Personalization plugin's `dist/PRODUCT_PERSONALIZATION/`:
 *
 *   dist/SALES_POPUP/storefront.js, store-admin.js   stable entries (one per custom element)
 *   dist/SALES_POPUP/chunk-*.js                      content-hashed bundles the entries import
 *   dist/SALES_POPUP/manifest.json                   the host manifest, `local.script` pointing at
 *                                                    http://localhost:4610/SALES_POPUP/<entry> (`npm run serve:element`)
 *
 * The folder is the plugin code registered in ZenBasket (`SALES_POPUP`), which differs from `plugin.json`'s `code`
 * (the CLI only allows lowercase there). Override with ZB_PLUGIN_CODE / ZB_SERVE_PORT.
 *
 *   node scripts/finalize-element.mjs [distDir]
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(process.argv[2] ?? join(root, 'dist'));
const code = process.env.ZB_PLUGIN_CODE ?? 'SALES_POPUP';
const port = Number(process.env.ZB_SERVE_PORT ?? 4610);
if (!/^[A-Za-z0-9_-]+$/.test(code)) throw new Error(`ZB_PLUGIN_CODE "${code}" is not a folder name.`);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`ZB_SERVE_PORT "${process.env.ZB_SERVE_PORT}" is not a port.`);

const out = join(dist, code);
const manifestFile = join(dist, 'manifest.json');
if (!existsSync(manifestFile)) throw new Error(`${manifestFile} not found: run \`npm run build\` (zenbasket build) first.`);
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
const entries = ['storefront', 'storeadmin'].filter((s) => manifest[s]).map((s) => ({ surface: s, file: manifest[s].build.script }));
for (const { file } of entries) {
  if (!existsSync(join(dist, file))) throw new Error(`${file} is missing from ${dist}: run \`npm run build\` first.`);
}

// Move the CLI's files (not folders such as .ng) into dist/<code>/.
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = readdirSync(dist).filter((name) => statSync(join(dist, name)).isFile());
for (const name of files) {
  cpSync(join(dist, name), join(out, name));
  rmSync(join(dist, name));
}

for (const { surface, file } of entries) manifest[surface].local.script = `http://localhost:${port}/${code}/${file}`;
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`\n✔ dist/${code}/ (${files.length} files)`);
for (const { file } of entries) console.log(`  ${file.padEnd(16)} ${kb(statSync(join(out, file)).size).padStart(9)}  local: http://localhost:${port}/${code}/${file}`);
console.log(`  manifest.json    host manifest\n\nServe it with \`npm run serve:element\` (http://localhost:${port}/${code}/).`);

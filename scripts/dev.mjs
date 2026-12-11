/**
 * `npm run dev`: `zenbasket dev` (bundles on :4610, Worker on :8787) and the dev host (:4611) together.
 *
 * Open http://localhost:4611/admin and http://localhost:4611/. The CLI's own page, http://localhost:4610/_dev/storeadmin,
 * gives the admin a fake token, so every admin call there answers 401: the Worker accepts only signed tokens.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Before the Worker starts: it reads its secret from here, and the dev host signs tokens with the same one.
const vars = join(root, 'worker', '.dev.vars');
if (!existsSync(vars)) writeFileSync(vars, `ZB_PLUGIN_SECRET=${randomBytes(32).toString('hex')}\nZB_PLUGIN_ID=42\n`);

const cli = join(root, 'node_modules', '@zenbasket', 'zb-plugin', 'dist', 'index.js');
const children = [
  // The popup's CSS, compacted into form-view.styles.ts now and whenever it changes.
  spawn(process.execPath, [join(root, 'scripts', 'styles.mjs'), '--watch'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, [cli, 'dev', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, [join(root, 'scripts', 'dev-host.mjs')], { cwd: root, stdio: 'inherit' }),
];
for (const child of children) child.on('exit', (code) => process.exit(code ?? 0));
process.on('exit', () => children.forEach((child) => child.kill()));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));

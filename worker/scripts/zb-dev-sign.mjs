#!/usr/bin/env node
/**
 * Local-development stand-in for ZenBasket's token signer. The Worker has no development shortcut (no static
 * token, no bypass flag), so locally you authenticate the way ZenBasket does, with your local plugin secret:
 *
 *   npm run dev:token -- --store 766      # prints a merchant JWT
 *
 * Settings come from the environment, else from `.dev.vars` (the file `wrangler dev` reads):
 * ZB_PLUGIN_SECRET (>= 32 chars) and ZB_PLUGIN_ID. The secret is never printed.
 */

import { createHmac } from 'node:crypto';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const asId = (value) => (/^[1-9]\d{0,14}$/.test(String(value)) ? Number(value) : String(value));

/** HS256 over the plugin secret. Claims: storeId, pluginId, iat, exp. */
export function signMerchantJwt({ secret, pluginId, storeId, ttlSeconds = 3600, now = Date.now() }) {
  const iat = Math.floor(now / 1000);
  const head = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({ storeId: asId(storeId), pluginId: asId(pluginId), iat, exp: iat + ttlSeconds });
  return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}

/** KEY=VALUE lines of a dotenv-style file. */
export function parseDevVars(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) out[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

function main([command, flag, store]) {
  const file = existsSync('.dev.vars') ? parseDevVars(readFileSync('.dev.vars', 'utf8')) : {};
  const secret = (process.env.ZB_PLUGIN_SECRET ?? file.ZB_PLUGIN_SECRET ?? '').trim();
  const pluginId = (process.env.ZB_PLUGIN_ID ?? file.ZB_PLUGIN_ID ?? '').trim();
  if (command !== 'jwt' || flag !== '--store' || !store || secret.length < 32 || !pluginId) {
    console.error('Usage: npm run dev:token -- --store <storeId>   (needs ZB_PLUGIN_SECRET, 32+ characters, and ZB_PLUGIN_ID)');
    process.exit(1);
  }
  process.stdout.write(signMerchantJwt({ secret, pluginId, storeId: store }) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2));

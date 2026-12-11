import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const alias = { '@shared': at('./shared/src'), '@common': at('./common') };

/** `npm test` runs both: the elements and shared code in jsdom, the Worker against Miniflare (worker/vitest.config.ts). */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: { name: 'elements', environment: 'jsdom', include: ['shared/src/**/*.spec.ts', 'common/**/*.spec.ts', 'surfaces/**/*.spec.ts'] },
      },
      './worker/vitest.config.ts',
    ],
  },
});

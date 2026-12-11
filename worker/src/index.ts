import { loadConfig } from './config/environment';
import { createDatabase } from './database/connection';
import { app } from './shared/app-instance';
import type { Env } from './env';
import { cleanUp } from './modules/assets/cleanup';
import { Logger } from './shared/logger';
import { createObjectStorage } from './storage';
import { surfaceRoutes } from './surfaces.generated';

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/' || pathname === '/health') return app.fetch(request, env, ctx);
    for (const route of surfaceRoutes) {
      if (pathname === route.prefix || pathname.startsWith(`${route.prefix}/`)) return route.handle(request, env);
    }
    return Response.json({ error: 'not_found' }, { status: 404 });
  },

  /** Removes abandoned uploads and the files of deleted images (wrangler.jsonc `triggers`). */
  scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    const config = loadConfig(env);
    const logger = new Logger(config.logLevel, { requestId: `cron-${crypto.randomUUID()}` });
    ctx.waitUntil(
      cleanUp(createDatabase(env.DB), createObjectStorage(env, config), new Date(), {
        batch: config.limits.cleanupBatch,
        graceMinutes: config.limits.cleanupGraceMinutes,
      })
        .then((result) => logger.info('cleanup', result))
        .catch((error: unknown) => logger.error('cleanup failed', { error: String(error) })),
    );
  },
} satisfies ExportedHandler<Env>;

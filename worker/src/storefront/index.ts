import type { Env } from '../env';
import { app } from '../shared/app-instance';

/** Routes under `/storefront`: public, read-only for shoppers except views and submissions, rate limited. */
export async function handle(request: Request, env: Env): Promise<Response> {
  return app.fetch(request, env);
}

import type { Env } from '../env';
import { app } from '../shared/app-instance';

/** Routes under `/admin`: the merchant's API. Every handler runs after the token check (middleware/authentication). */
export async function handle(request: Request, env: Env): Promise<Response> {
  return app.fetch(request, env);
}

/**
 * Worker bindings and runtime configuration. `Env` is what Cloudflare injects (wrangler.jsonc); `AppConfig`
 * is the parsed view the app uses. Secrets come from `wrangler secret` / `.dev.vars`, never from the repo.
 */

import { normalizePluginSecret } from '../modules/zenbasket-auth/plugin-secret';

export interface Env {
  DB: D1Database;
  /** Images of forms. Required when STORAGE_DRIVER is `r2`. */
  SALES_POPUP_ASSETS?: R2Bucket;
  /** `r2` (default) or `s3`. */
  STORAGE_DRIVER?: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ENDPOINT?: string;
  /** With R2_BUCKET_NAME: where presigned uploads to R2 go. */
  R2_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  MAX_UPLOAD_BYTES?: string;
  /** `true` lets images be uploaded through the Worker when presigning is not configured. Default: development only. */
  ALLOW_PROXY_UPLOADS?: string;
  /** Secrets. R2 API token for presigning only, or the IAM user of the S3 bucket. */
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  AWS_ACCESS_KEY_ID?: string;
  AWS_SECRET_ACCESS_KEY?: string;
  AWS_SESSION_TOKEN?: string;
  ENVIRONMENT?: string;
  API_VERSION?: string;
  CORS_ALLOWED_ORIGINS?: string;
  LOG_LEVEL?: string;
  STOREFRONT_RATE_LIMIT?: string;
  STOREFRONT_WRITE_RATE_LIMIT?: string;
  STOREFRONT_RATE_WINDOW_SECONDS?: string;
  /** Server limits (`LIMITS` below): whole numbers; unset or invalid means the default. */
  MAX_TEMPLATES?: string;
  MAX_ASSETS?: string;
  MAX_OPEN_UPLOADS?: string;
  MAX_IMAGE_PIXELS?: string;
  UPLOAD_URL_TTL_SECONDS?: string;
  STOREFRONT_FORMS_LIMIT?: string;
  MAX_FORM_BYTES?: string;
  MAX_SUBMISSION_BYTES?: string;
  RULES_CACHE_SECONDS?: string;
  CLEANUP_GRACE_MINUTES?: string;
  CLEANUP_BATCH?: string;
  CSV_PAGE_SIZE?: string;
  /** The ZenBasket plugin id; a merchant token must carry it. Authentication fails closed while unset. */
  ZB_PLUGIN_ID?: string;
  /** Secret. The plugin-level shared secret (>= 32 chars) that signs merchant tokens. */
  ZB_PLUGIN_SECRET?: string;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LimitSetting {
  env: keyof Env;
  fallback: number;
  min: number;
  max: number;
}

/**
 * Server limits that can be set per environment (wrangler.jsonc `vars`). Unset or not a whole number: the default
 * (the value used before they were settings); outside the range: the nearest end of it. The ranges keep a typo
 * from switching a protection off.
 */
export const LIMITS = {
  /** Templates a store can make. */
  maxTemplates: { env: 'MAX_TEMPLATES', fallback: 100, min: 1, max: 500 },
  /** Images a store can keep; the image list returns this many. */
  maxAssets: { env: 'MAX_ASSETS', fallback: 500, min: 1, max: 2000 },
  /** Uploads of one store started and not finished. */
  maxOpenUploads: { env: 'MAX_OPEN_UPLOADS', fallback: 50, min: 1, max: 500 },
  /** Width times height of an uploaded image. */
  maxImagePixels: { env: 'MAX_IMAGE_PIXELS', fallback: 25_000_000, min: 1_000_000, max: 100_000_000 },
  /** How long a presigned upload URL works. At most an hour, the most S3 presigning here allows. */
  uploadUrlTtlSeconds: { env: 'UPLOAD_URL_TTL_SECONDS', fallback: 300, min: 60, max: 3600 },
  /** Turned-on forms a storefront considers. */
  storefrontFormsLimit: { env: 'STOREFRONT_FORMS_LIMIT', fallback: 100, min: 1, max: 500 },
  /** Body of a form or template the admin saves. */
  maxFormBytes: { env: 'MAX_FORM_BYTES', fallback: 128 * 1024, min: 16 * 1024, max: 1024 * 1024 },
  /** Body of a shopper's submission. */
  maxSubmissionBytes: { env: 'MAX_SUBMISSION_BYTES', fallback: 8 * 1024, min: 1024, max: 64 * 1024 },
  /** How long browsers may keep a store's popup rules and form designs. 0: not at all. */
  rulesCacheSeconds: { env: 'RULES_CACHE_SECONDS', fallback: 30, min: 0, max: 3600 },
  /** The hourly cleanup removes staged uploads this long after their upload URL expired. */
  cleanupGraceMinutes: { env: 'CLEANUP_GRACE_MINUTES', fallback: 30, min: 5, max: 7 * 24 * 60 },
  /** Uploads, and deleted images, the cleanup handles per run (each). */
  cleanupBatch: { env: 'CLEANUP_BATCH', fallback: 100, min: 1, max: 1000 },
  /** Submissions read at a time for a CSV export. */
  csvPageSize: { env: 'CSV_PAGE_SIZE', fallback: 1000, min: 100, max: 5000 },
} as const satisfies Record<string, LimitSetting>;

export type Limits = { [K in keyof typeof LIMITS]: number };

/** Every limit at its default, for code and tests that run without an environment. */
export const DEFAULT_LIMITS = Object.fromEntries(Object.entries(LIMITS).map(([key, s]) => [key, s.fallback])) as Limits;

function limitOf(raw: unknown, setting: LimitSetting): number {
  const text = typeof raw === 'string' ? raw.trim() : '';
  const n = Number(text);
  if (!text || !Number.isInteger(n)) return setting.fallback;
  return Math.min(setting.max, Math.max(setting.min, n));
}

export function loadLimits(env: Partial<Env>): Limits {
  return Object.fromEntries(Object.entries(LIMITS).map(([key, s]) => [key, limitOf(env[s.env], s)])) as Limits;
}

export interface AppConfig {
  environment: 'development' | 'staging' | 'production';
  apiVersion: string;
  corsAllowedOrigins: readonly string[];
  logLevel: LogLevel;
  zbPluginSecret: string | null;
  zbPluginId: string | null;
  storefrontRateLimit: number;
  storefrontWriteRateLimit: number;
  storefrontRateWindowSeconds: number;
  storageDriver: 'r2' | 's3';
  s3Bucket: string | null;
  s3Region: string | null;
  s3Endpoint: string | null;
  r2S3Endpoint: string | null;
  r2BucketName: string | null;
  maxUploadBytes: number;
  allowProxyUploads: boolean;
  limits: Limits;
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

let cached: { env: Env; config: AppConfig } | null = null;

export function loadConfig(env: Env): AppConfig {
  if (cached && cached.env === env) return cached.config;
  const level = env.LOG_LEVEL;
  const account = env.R2_ACCOUNT_ID?.trim();
  const deployed = env.ENVIRONMENT === 'staging' || env.ENVIRONMENT === 'production';
  const config: AppConfig = {
    environment: env.ENVIRONMENT === 'staging' || env.ENVIRONMENT === 'production' ? env.ENVIRONMENT : 'development',
    apiVersion: env.API_VERSION?.trim() || 'v1',
    corsAllowedOrigins: (env.CORS_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim().toLowerCase().replace(/\/+$/, ''))
      .filter(Boolean),
    logLevel: level === 'debug' || level === 'warn' || level === 'error' ? level : 'info',
    zbPluginSecret: normalizePluginSecret(env.ZB_PLUGIN_SECRET),
    zbPluginId: env.ZB_PLUGIN_ID?.trim() || null,
    storefrontRateLimit: positiveInt(env.STOREFRONT_RATE_LIMIT, 240),
    storefrontWriteRateLimit: positiveInt(env.STOREFRONT_WRITE_RATE_LIMIT, 30),
    storefrontRateWindowSeconds: positiveInt(env.STOREFRONT_RATE_WINDOW_SECONDS, 60),
    storageDriver: env.STORAGE_DRIVER === 's3' ? 's3' : 'r2',
    s3Bucket: env.S3_BUCKET?.trim() || null,
    s3Region: env.S3_REGION?.trim() || null,
    s3Endpoint: env.S3_ENDPOINT?.trim().replace(/\/+$/, '') || null,
    r2S3Endpoint: account && /^[A-Za-z0-9]{8,64}$/.test(account) ? `https://${account}.r2.cloudflarestorage.com` : null,
    r2BucketName: env.R2_BUCKET_NAME?.trim() || null,
    maxUploadBytes: positiveInt(env.MAX_UPLOAD_BYTES, 5 * 1024 * 1024),
    allowProxyUploads: env.ALLOW_PROXY_UPLOADS ? env.ALLOW_PROXY_UPLOADS === 'true' : !deployed,
    limits: loadLimits(env),
  };
  cached = { env, config };
  return config;
}

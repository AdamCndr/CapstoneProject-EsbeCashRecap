import 'dotenv/config';

const isProduction = process.env.NODE_ENV === 'production';
const useSsl = process.env.DB_SSL === 'true' || Boolean(process.env.DATABASE_URL?.includes('sslmode=require')) || isProduction;

const rawCorsOrigins = process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173';
const corsOrigins = rawCorsOrigins
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const parsedExpireMinutes = Number.parseInt(process.env.JWT_EXPIRE_MINUTES || '60', 10);
const jwtExpireMinutes = Number.isFinite(parsedExpireMinutes) && parsedExpireMinutes > 0 ? parsedExpireMinutes : 60;

const parsedRateWindowMs = Number.parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS || '60000', 10);
const parsedRateMax = Number.parseInt(process.env.LOGIN_RATE_LIMIT_MAX || '10', 10);
const parsedAiTimeoutMs = Number.parseInt(process.env.AI_SERVICE_TIMEOUT_MS || '30000', 10);

const jwtSecret = process.env.JWT_SECRET || process.env.ACCESS_TOKEN_KEY || '';
if (isProduction && !jwtSecret) {
  throw new Error('JWT_SECRET wajib diisi pada environment production.');
}

const defaultFrontendUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : 'http://localhost:5173';

/**
 * Konfigurasi aplikasi terpusat dari environment variable.
 * Tidak menyimpan nilai rahasia di dalam kode sumber.
 */
const config = {
  server: {
    port: Number.parseInt(process.env.PORT || '5000', 10),
    host: process.env.HOST || (isProduction ? '0.0.0.0' : 'localhost'),
    env: process.env.NODE_ENV || 'development',
    frontendUrl: process.env.FRONTEND_URL || defaultFrontendUrl,
    corsOrigins,
  },
  db: {
    connectionString: process.env.DATABASE_URL || undefined,
    host: process.env.DB_HOST || 'localhost',
    port: Number.parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'capstone_project',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  },
  jwt: {
    secret: jwtSecret || 'dev_jwt_secret_change_in_env',
    expireMinutes: jwtExpireMinutes,
  },
  rateLimit: {
    loginWindowMs: Number.isFinite(parsedRateWindowMs) && parsedRateWindowMs > 0 ? parsedRateWindowMs : 60000,
    loginMaxAttempts: Number.isFinite(parsedRateMax) && parsedRateMax > 0 ? parsedRateMax : 10,
  },
  aiService: {
    url: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
    timeoutMs: Number.isFinite(parsedAiTimeoutMs) && parsedAiTimeoutMs > 0 ? parsedAiTimeoutMs : 30000,
    apiKey: process.env.AI_SERVICE_API_KEY || '',
    maxRetries: 1,
    retryOnStatuses: [503, 504],
  },
  supabase: {
    url: process.env.SUPABASE_URL || '',
    serviceKey: process.env.SUPABASE_SERVICE_KEY || '',
    bucket: process.env.SUPABASE_BUCKET || 'payment-proofs',
  },
  owner: {
    email: process.env.OWNER_EMAIL || 'hamidizzudinalfitroh04@gmail.com',
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number.parseInt(process.env.SMTP_PORT || '465', 10),
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : true,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || process.env.SMTP_USER || '',
  },
};

export default config;

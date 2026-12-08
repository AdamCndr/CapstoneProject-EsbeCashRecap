import TooManyRequestsError from '../exceptions/TooManyRequestsError.js';
import { query as defaultQuery } from './database.js';
import asyncHandler from './asyncHandler.js';

/**
 * Mengambil alamat IP klien dari header proxy atau socket.
 */
function resolveClientIp(req) {
  const forwardedFor = req.headers?.['x-forwarded-for'];
  return (
    (typeof forwardedFor === 'string' && forwardedFor.split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

/**
 * Membuat Express middleware rate limiter sederhana berbasis memori per alamat IP.
 *
 * CATATAN: Di Vercel Serverless setiap instance memori terpisah, sehingga counter
 * tidak konsisten antar concurrent invocation. Untuk produksi ketat gunakan
 * store eksternal (misalnya Upstash Redis). Untuk tahap Capstone ini sudah cukup.
 *
 * @param {{ windowMs?: number, maxAttempts?: number }} [options]
 * @returns {import('express').RequestHandler}
 */
export function createLoginRateLimiter({ windowMs = 60000, maxAttempts = 10 } = {}) {
  /** @type {Map<string, { count: number, resetAt: number }>} */
  const attemptsByIp = new Map();

  /**
   * Express middleware — dipanggil sebelum handler login.
   */
  const middleware = (req, res, next) => {
    const forwardedFor = req.headers?.['x-forwarded-for'];
    const clientIp =
      (typeof forwardedFor === 'string' && forwardedFor.split(',')[0].trim()) ||
      req.socket?.remoteAddress ||
      'unknown';

    const now = Date.now();
    const record = attemptsByIp.get(clientIp);

    if (!record || now >= record.resetAt) {
      attemptsByIp.set(clientIp, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;

    if (record.count > maxAttempts) {
      const retryAfterSeconds = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      return next(
        new TooManyRequestsError(
          'Terlalu banyak percobaan login. Silakan coba beberapa saat lagi.',
          'RATE_LIMIT_EXCEEDED',
          { retryAfterSeconds },
        ),
      );
    }

    return next();
  };

  /** Reset semua counter (berguna untuk testing). */
  middleware.reset = () => attemptsByIp.clear();

  return middleware;
}

/**
 * Membuat Express middleware rate limiter berbasis PostgreSQL (tabel `rate_limits`).
 * Cocok untuk lingkungan multi-instance / serverless seperti endpoint publik `POST /pairing/claim`.
 *
 * @param {{
 *   windowMs?: number,
 *   maxAttempts?: number,
 *   keyPrefix?: string,
 *   query?: Function,
 *   message?: string,
 * }} [options]
 */
export function createDbRateLimiter({
  windowMs = 60000,
  maxAttempts = 20,
  keyPrefix = 'pairing_claim',
  query = defaultQuery,
  message = 'Terlalu banyak percobaan. Silakan coba beberapa saat lagi.',
} = {}) {
  return asyncHandler(async (req, res, next) => {
    const clientIp = resolveClientIp(req);
    const rateKey = `${keyPrefix}:${clientIp}`;

    const result = await query(
      `INSERT INTO rate_limits (rate_key, attempts, window_start, expires_at)
       VALUES ($1, 1, NOW(), NOW() + ($2 || ' milliseconds')::interval)
       ON CONFLICT (rate_key) DO UPDATE SET
         attempts = CASE
           WHEN rate_limits.expires_at <= NOW() THEN 1
           ELSE rate_limits.attempts + 1
         END,
         window_start = CASE
           WHEN rate_limits.expires_at <= NOW() THEN NOW()
           ELSE rate_limits.window_start
         END,
         expires_at = CASE
           WHEN rate_limits.expires_at <= NOW() THEN NOW() + ($2 || ' milliseconds')::interval
           ELSE rate_limits.expires_at
         END
       RETURNING attempts, expires_at`,
      [rateKey, String(windowMs)],
    );

    const row = result.rows?.[0];
    if (row && Number(row.attempts) > maxAttempts) {
      const expiresMs = new Date(row.expires_at).getTime();
      const retryAfterSeconds = Math.max(1, Math.ceil((expiresMs - Date.now()) / 1000));
      throw new TooManyRequestsError(message, 'RATE_LIMIT_EXCEEDED', { retryAfterSeconds });
    }

    return next();
  });
}

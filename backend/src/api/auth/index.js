import { Router } from 'express';
import AuthHandler from './handler.js';
import { authenticate } from '../../core/authenticate.js';
import { requireRole } from '../../core/authorize.js';
import AuthService from '../../services/AuthService.js';
import TokenManager from '../../tokenize/TokenManager.js';
import AuthValidator from '../../validator/auth/index.js';
import { createDbRateLimiter } from '../../core/rateLimiter.js';
import config from '../../core/config.js';

/**
 * Express Router untuk modul autentikasi (/auth/*).
 * Semua dependensi di-inject agar tetap mudah diuji.
 */
export function createAuthRouter({
  service = new AuthService(),
  tokenManager = TokenManager,
  validator = AuthValidator,
  loginRateLimiter = createDbRateLimiter({
    windowMs: config.rateLimit.loginWindowMs,
    maxAttempts: config.rateLimit.loginMaxAttempts,
    keyPrefix: 'login',
    message: 'Terlalu banyak percobaan login. Silakan coba beberapa saat lagi.',
  }),
} = {}) {
  const router = Router();
  const handler = new AuthHandler({ service, tokenManager, validator });

  // POST /auth/login — rate-limited, tidak butuh auth
  router.post('/login', loginRateLimiter, handler.postLoginHandler);

  // GET /auth/me — butuh JWT
  router.get('/me', authenticate, handler.getMeHandler);

  // PUT & PATCH /auth/me — butuh JWT, update profil akun sendiri
  router.put('/me', authenticate, handler.putMeHandler);
  router.patch('/me', authenticate, handler.putMeHandler);

  // GET /auth/owner-only — butuh JWT + role owner
  router.get('/owner-only', authenticate, requireRole('owner'), handler.getOwnerOnlyHandler);

  return router;
}

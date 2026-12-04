import { Router } from 'express';
import Joi from 'joi';
import { requireAuth } from '../../core/authenticate.js';
import { requireRole } from '../../core/authorize.js';
import { createDbRateLimiter } from '../../core/rateLimiter.js';
import asyncHandler from '../../core/asyncHandler.js';
import PairingService from '../../services/PairingService.js';
import AuthenticationError from '../../exceptions/AuthenticationError.js';

const ClaimSchema = Joi.object({
  token: Joi.string().trim().min(1).required(),
});

/**
 * Express Router untuk modul QR Pairing (/pairing/*).
 */
export function createPairingRouter({
  service = new PairingService(),
  claimRateLimiter = createDbRateLimiter({
    windowMs: 60000,
    maxAttempts: 20,
    keyPrefix: 'pairing_claim',
  }),
} = {}) {
  const router = Router();

  // POST /pairing/codes (employee)
  router.post(
    '/codes',
    requireAuth,
    requireRole('employee'),
    asyncHandler(async (req, res) => {
      const data = await service.createPairingCode(req.user.id);
      return res.status(201).json({
        status: 'success',
        message: 'Kode QR pairing berhasil dibuat',
        data,
      });
    }),
  );

  // GET /pairing/status (employee)
  router.get(
    '/status',
    requireAuth,
    requireRole('employee'),
    asyncHandler(async (req, res) => {
      const device = await service.getPairingStatus(req.user.id);
      return res.status(200).json({
        status: 'success',
        data: { device },
      });
    }),
  );

  // DELETE /pairing/device (employee)
  router.delete(
    '/device',
    requireAuth,
    requireRole('employee'),
    asyncHandler(async (req, res) => {
      const disconnected = await service.disconnectActiveDevice(req.user.id);
      return res.status(200).json({
        status: 'success',
        message: disconnected
          ? 'Perangkat kamera berhasil diputus'
          : 'Tidak ada perangkat kamera aktif pada shift ini',
        data: { device: disconnected },
      });
    }),
  );

  // POST /pairing/claim (publik + rate limit berbasis DB, pesan error generik)
  router.post(
    '/claim',
    claimRateLimiter,
    asyncHandler(async (req, res) => {
      const { error, value } = ClaimSchema.validate(req.body || {});
      if (error) {
        throw new AuthenticationError(
          'Kode QR tidak valid atau sudah kedaluwarsa.',
          'INVALID_PAIRING_CODE',
        );
      }

      const data = await service.claimPairingCode({
        token: value.token,
        userAgent: req.headers['user-agent'] || '',
      });

      return res.status(200).json({
        status: 'success',
        message: 'Perangkat kamera berhasil terhubung',
        data,
      });
    }),
  );

  return router;
}

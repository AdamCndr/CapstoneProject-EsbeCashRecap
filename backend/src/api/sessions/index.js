import { Router } from 'express';
import Joi from 'joi';
import { authenticate } from '../../core/authenticate.js';
import { requireRole } from '../../core/authorize.js';
import asyncHandler from '../../core/asyncHandler.js';
import SessionService from '../../services/SessionService.js';
import InvariantError from '../../exceptions/InvariantError.js';

const StartSessionSchema = Joi.object({
  shift: Joi.string().valid('pagi', 'siang').optional(),
  force_new: Joi.boolean().optional(),
});

/**
 * Express Router untuk modul sesi shift (/sessions/*).
 */
export function createSessionsRouter({ service = new SessionService() } = {}) {
  const router = Router();

  // GET /sessions/active (owner & employee)
  router.get(
    '/active',
    authenticate,
    asyncHandler(async (req, res) => {
      const session = await service.getActiveSession(req.user);
      return res.status(200).json({
        status: 'success',
        data: { session },
      });
    }),
  );

  // POST /sessions/start (employee)
  router.post(
    '/start',
    authenticate,
    requireRole('employee'),
    asyncHandler(async (req, res) => {
      const { error, value } = StartSessionSchema.validate(req.body || {});
      if (error) {
        throw new InvariantError(error.message, 'VALIDATION_ERROR');
      }

      const session = await service.startOrSelectSession(req.user.id, {
        shift: value.shift,
        forceNew: Boolean(value.force_new),
      });

      return res.status(200).json({
        status: 'success',
        message: 'Sesi shift berhasil dimulai',
        data: { session },
      });
    }),
  );

  // POST /sessions/close (employee)
  router.post(
    '/close',
    authenticate,
    requireRole('employee'),
    asyncHandler(async (req, res) => {
      const session = await service.closeActiveSession(req.user.id);
      return res.status(200).json({
        status: 'success',
        message: 'Sesi shift berhasil ditutup',
        data: { session },
      });
    }),
  );

  // GET /sessions/notifications (owner)
  router.get(
    '/notifications',
    authenticate,
    requireRole('owner'),
    asyncHandler(async (req, res) => {
      const data = await service.getOwnerNotifications();
      return res.status(200).json({
        status: 'success',
        data,
      });
    }),
  );

  // POST /sessions/notifications/read (owner)
  router.post(
    '/notifications/read',
    authenticate,
    requireRole('owner'),
    asyncHandler(async (req, res) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      await service.markNotificationsRead(ids);
      return res.status(200).json({
        status: 'success',
        message: 'Notifikasi ditandai sudah dibaca',
      });
    }),
  );

  return router;
}


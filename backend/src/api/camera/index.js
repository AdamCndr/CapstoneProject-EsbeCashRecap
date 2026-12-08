import { Router } from 'express';
import { requireCamera as defaultRequireCamera } from '../../core/authenticate.js';
import asyncHandler from '../../core/asyncHandler.js';
import CaptureService from '../../services/CaptureService.js';

/**
 * Express Router untuk modul kamera terpairing (/camera/*).
 */
export function createCameraRouter({
  service = new CaptureService(),
  requireCamera = defaultRequireCamera,
} = {}) {
  const router = Router();

  // GET /camera/me (requireCamera)
  router.get(
    '/me',
    requireCamera,
    asyncHandler(async (req, res) => {
      const profile = await service.touchAndGetProfile(req.camera);
      return res.status(200).json({
        status: 'success',
        data: profile,
      });
    }),
  );

  return router;
}

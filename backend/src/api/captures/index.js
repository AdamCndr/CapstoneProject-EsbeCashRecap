import { Router } from 'express';
import multer from 'multer';
import { requireCamera as defaultRequireCamera } from '../../core/authenticate.js';
import asyncHandler from '../../core/asyncHandler.js';
import CaptureService from '../../services/CaptureService.js';
import TransactionsValidator, { MAX_PROOF_FILE_BYTES } from '../../validator/transactions/index.js';
import InvariantError from '../../exceptions/InvariantError.js';
import PayloadTooLargeError from '../../exceptions/PayloadTooLargeError.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROOF_FILE_BYTES },
});

/**
 * Express Router untuk unggahan foto dari HP kamera (/captures).
 */
export function createCapturesRouter({
  service = new CaptureService(),
  requireCamera = defaultRequireCamera,
  validator = TransactionsValidator,
} = {}) {
  const router = Router();

  // POST /captures (requireCamera)
  router.post(
    '/',
    requireCamera,
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const { filename, mimeType, buffer } = validator.validateProofFile(req.file);

      if (buffer.length === 0) {
        throw new InvariantError('File gambar bukti kosong atau tidak valid', 'INVALID_IMAGE', {
          fields: [{ field: 'file', message: 'File tidak boleh kosong (0 byte)' }],
        });
      }

      if (buffer.length > MAX_PROOF_FILE_BYTES) {
        throw new PayloadTooLargeError(
          'Ukuran file bukti melebihi batas maksimal 5 MB',
          'FILE_TOO_LARGE',
          { maxBytes: MAX_PROOF_FILE_BYTES },
        );
      }

      const result = await service.createCapture({
        file: { filename, mimeType, buffer },
        camera: req.camera,
      });

      return res.status(201).json({
        status: 'success',
        message: result.message,
        data: result.data,
      });
    }),
  );

  return router;
}

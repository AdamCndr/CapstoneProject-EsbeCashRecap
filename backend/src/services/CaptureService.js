import { query as defaultQuery } from '../core/database.js';
import ConflictError from '../exceptions/ConflictError.js';
import ProofExtractionService from './ProofExtractionService.js';

const PC_ACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 menit

/**
 * Service unggah foto bukti dari HP kamera terpairing (POST /captures).
 */
class CaptureService {
  /**
   * @param {{
   *   query?: Function,
   *   extractionService?: ProofExtractionService,
   *   pcTimeoutMs?: number,
   * }} [deps]
   */
  constructor({
    query = defaultQuery,
    extractionService = new ProofExtractionService(),
    pcTimeoutMs = PC_ACTIVITY_TIMEOUT_MS,
  } = {}) {
    this._query = query;
    this._extractionService = extractionService;
    this._pcTimeoutMs = pcTimeoutMs;
  }

  /**
   * Memperbarui `last_seen_at` kamera dan mengembalikan info sesi untuk `GET /camera/me`.
   *
   * @param {Object} camera - Payload `req.camera` dari middleware `requireCamera`.
   */
  async touchAndGetProfile(camera) {
    await this._query(
      `UPDATE camera_devices
       SET last_seen_at = NOW()
       WHERE id = $1`,
      [camera.deviceId],
    );

    return {
      device_id: camera.deviceId,
      label: camera.label,
      shift_session_id: camera.shiftSessionId,
      employee: {
        id: camera.employeeId,
        name: camera.employeeName,
        username: camera.employeeUsername,
      },
      shift: camera.shift,
      trx_date: camera.trxDate,
    };
  }

  /**
   * Memproses unggahan gambar dari HP kamera:
   * - Memastikan shift_session memiliki `last_seen_at` dalam 10 menit terakhir (409 PC_NOT_ACTIVE)
   * - Mengambil employee_id, shift_session_id, camera_device_id murni dari `req.camera`
   * - Menyimpan bukti + ekstraksi AI OCR + baris di tabel `captures`
   *
   * @param {{
   *   file: { filename: string, mimeType: string, buffer: Buffer },
   *   camera: {
   *     deviceId: string,
   *     shiftSessionId: string,
   *     employeeId: number,
   *     shift: string,
   *     sessionLastSeenAt: string | Date | null,
   *   },
   * }} params
   */
  async createCapture({ file, camera }) {
    const lastSeenMs = camera.sessionLastSeenAt ? new Date(camera.sessionLastSeenAt).getTime() : NaN;
    if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > this._pcTimeoutMs) {
      throw new ConflictError(
        'Sesi kasir di PC tidak aktif dalam 10 menit terakhir. Pastikan kasir membuka aplikasi di PC.',
        'PC_NOT_ACTIVE',
      );
    }

    await this._query(
      `UPDATE camera_devices
       SET last_seen_at = NOW()
       WHERE id = $1`,
      [camera.deviceId],
    );

    const extractResult = await this._extractionService.extractAndPrepareDraft({
      file,
      metadata: { shift: camera.shift },
      user: { id: camera.employeeId, role: 'employee' },
    });

    const proof = extractResult.data.proof;
    const captureStatus = extractResult.data.manual_input_required ? 'manual_required' : 'extracted';

    const insertRes = await this._query(
      `INSERT INTO captures
         (shift_session_id, employee_id, camera_device_id, payment_proof_id,
          storage_key, original_filename, mime_type, file_size, sha256_hash,
          ocr_result, capture_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id, shift_session_id, employee_id, camera_device_id, payment_proof_id, capture_status, created_at`,
      [
        camera.shiftSessionId,
        camera.employeeId,
        camera.deviceId,
        proof.proof_id,
        proof.storage_key,
        proof.original_filename,
        proof.mime_type,
        proof.file_size,
        proof.sha256_hash,
        JSON.stringify(extractResult.data),
        captureStatus,
      ],
    );

    return {
      message: extractResult.message,
      data: {
        capture: insertRes.rows[0],
        ...extractResult.data,
      },
    };
  }
}

export default CaptureService;

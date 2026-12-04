import axios from 'axios';
import config from '../core/config.js';
import InvariantError from '../exceptions/InvariantError.js';
import PayloadTooLargeError from '../exceptions/PayloadTooLargeError.js';
import UnsupportedMediaTypeError from '../exceptions/UnsupportedMediaTypeError.js';

const RETRY_DELAY_MS = 500;
const NETWORK_ERROR_CODES = new Set([
  'ECONNABORTED',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ERR_NETWORK',
]);

/**
 * Menunda eksekusi selama ms milidetik.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Mengecek apakah error HTTP / jaringan dari layanan AI layak di-retry 1x.
 * Retry hanya untuk 503, 504, atau error jaringan/timeout.
 */
function isRetryableAiFailure({ status, error, retryOnStatuses }) {
  if (status && retryOnStatuses.includes(status)) {
    return true;
  }
  if (!error) return false;
  return NETWORK_ERROR_CODES.has(error.code) || Boolean(error.message?.toLowerCase().includes('timeout'));
}

/**
 * Service klien untuk berkomunikasi dengan Layanan AI Ekstraksi Bukti (FastAPI).
 * Mengimplementasikan kontrak Antarmuka A di docs/API_CONTRACT.md:
 * - Header X-API-Key
 * - Timeout 30 detik (AI_SERVICE_TIMEOUT_MS)
 * - Maksimal 1x retry pada 503/504/network/timeout error (jeda 500ms)
 * - Tidak retry pada 400/401/403/413/415/422
 * - Fallback non-blocking (manual_input_required: true) saat AI gagal/timeout/unreadable
 */
class AiOcrService {
  /**
   * @param {{
   *   baseUrl?: string,
   *   timeoutMs?: number,
   *   apiKey?: string,
   *   maxRetries?: number,
   *   retryDelayMs?: number,
   *   retryOnStatuses?: number[],
   *   httpClient?: import('axios').AxiosInstance | Function,
   * }} [deps]
   */
  constructor({
    baseUrl = config.aiService.url,
    timeoutMs = config.aiService.timeoutMs,
    apiKey = config.aiService.apiKey,
    maxRetries = config.aiService.maxRetries ?? 1,
    retryDelayMs = RETRY_DELAY_MS,
    retryOnStatuses = config.aiService.retryOnStatuses ?? [503, 504],
    httpClient = axios,
  } = {}) {
    this._baseUrl = String(baseUrl || '').replace(/\/+$/, '');
    this._timeoutMs = timeoutMs;
    this._apiKey = apiKey || '';
    this._maxRetries = maxRetries;
    this._retryDelayMs = retryDelayMs;
    this._retryOnStatuses = retryOnStatuses;
    this._httpClient = httpClient;
  }

  /**
   * Mengecek kesehatan layanan AI (GET /health).
   */
  async checkHealth() {
    const headers = this._apiKey ? { 'X-API-Key': this._apiKey } : {};
    const response = await this._httpClient.get(`${this._baseUrl}/health`, {
      headers,
      timeout: Math.min(this._timeoutMs, 10000),
      validateStatus: () => true,
    });
    return {
      statusCode: response.status,
      data: response.data,
    };
  }

  /**
   * Mengirim gambar bukti ke POST /extract milik layanan AI FastAPI.
   *
   * @param {{ buffer: Buffer, filename: string, mimeType: string }} file
   * @returns {Promise<{
   *   manual_input_required: boolean,
   *   ai_status: 'success' | 'partial' | 'timeout' | 'unavailable' | 'unreadable',
   *   fallback_reason: { code: string, message: string } | null,
   *   extraction: {
   *     amount: number | null,
   *     transaction_time: string | null,
   *     transaction_id: string | null,
   *     source: string | null,
   *     confidence: { amount: number, transaction_time: number, transaction_id: number, source: number },
   *     method_used: string,
   *     warnings: string[],
   *   } | null,
   *   image_phash: string | null,
   *   image_sha256: string | null,
   * }>}
   */
  async extractProof({ buffer, filename, mimeType }) {
    if (!this._baseUrl) {
      return this._buildFallbackResult({
        aiStatus: 'unavailable',
        code: 'AI_UNAVAILABLE',
        message: 'URL layanan AI belum dikonfigurasi. Silakan isi data transaksi secara manual.',
      });
    }

    let lastFailure = null;
    const totalAttempts = 1 + Math.max(0, this._maxRetries);

    for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
      try {
        const formData = new FormData();
        const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
        formData.append('file', blob, filename || 'proof.jpg');

        const headers = {};
        if (this._apiKey) {
          headers['X-API-Key'] = this._apiKey;
        }

        const response = await this._httpClient.post(`${this._baseUrl}/extract`, formData, {
          headers,
          timeout: this._timeoutMs,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          validateStatus: () => true,
        });

        const status = response.status;
        const body = response.data || {};

        if (status >= 200 && status < 300 && body.success !== false && body.data) {
          return this._normalizeSuccessResponse(body.data);
        }

        // Error 400 / 413 / 415 dari AI menunjukkan payload file tidak valid — tidak di-retry
        const errorCode = body?.error?.code;
        const errorMessage = body?.error?.message;

        if (status === 400) {
          throw new InvariantError(
            errorMessage || 'File gambar bukti tidak valid atau rusak.',
            errorCode || 'INVALID_IMAGE',
            { fields: [{ field: 'file', message: errorMessage || 'File gambar tidak valid' }] },
          );
        }
        if (status === 413) {
          throw new PayloadTooLargeError(
            errorMessage || 'Ukuran file bukti melebihi batas maksimal 5 MB.',
            errorCode || 'FILE_TOO_LARGE',
          );
        }
        if (status === 415) {
          throw new UnsupportedMediaTypeError(
            errorMessage || 'Format file tidak didukung. Gunakan JPG, PNG, atau WEBP.',
            errorCode || 'UNSUPPORTED_MEDIA_TYPE',
          );
        }

        // 422 UNREADABLE_PROOF: tidak di-retry, langsung fallback input manual
        if (status === 422) {
          return this._buildFallbackResult({
            aiStatus: 'unreadable',
            code: errorCode || 'UNREADABLE_PROOF',
            message:
              errorMessage ||
              'Bukti pembayaran tidak dapat dibaca. Silakan foto ulang atau isi manual.',
            imagePhash: body?.data?.image_phash || null,
            imageSha256: body?.data?.image_sha256 || null,
          });
        }

        lastFailure = { status, code: errorCode, message: errorMessage };

        if (
          attempt < totalAttempts &&
          isRetryableAiFailure({ status, retryOnStatuses: this._retryOnStatuses })
        ) {
          await sleep(this._retryDelayMs);
          continue;
        }

        return this._mapFailureToFallback(lastFailure, attempt > 1);
      } catch (err) {
        // Error validasi client (400/413/415) langsung diteruskan ke error handler
        if (
          err instanceof InvariantError ||
          err instanceof PayloadTooLargeError ||
          err instanceof UnsupportedMediaTypeError
        ) {
          throw err;
        }

        lastFailure = { error: err };

        if (
          attempt < totalAttempts &&
          isRetryableAiFailure({ error: err, retryOnStatuses: this._retryOnStatuses })
        ) {
          await sleep(this._retryDelayMs);
          continue;
        }

        return this._mapFailureToFallback(lastFailure, attempt > 1);
      }
    }

    return this._mapFailureToFallback(lastFailure, totalAttempts > 1);
  }

  /**
   * Menormalisasi response 200 OK dari layanan AI sesuai kontrak.
   */
  _normalizeSuccessResponse(raw) {
    const rawAmount = raw.amount;
    const parsedAmount =
      rawAmount === null || rawAmount === undefined || Number.isNaN(Number(rawAmount))
        ? null
        : Math.round(Number(rawAmount));

    const extraction = {
      amount: parsedAmount,
      transaction_time: raw.transaction_time || null,
      transaction_id: raw.transaction_id ? String(raw.transaction_id).trim() : null,
      source: raw.source ? String(raw.source).trim() : null,
      confidence: {
        amount: Number(raw.confidence?.amount ?? 0),
        transaction_time: Number(raw.confidence?.transaction_time ?? 0),
        transaction_id: Number(raw.confidence?.transaction_id ?? 0),
        source: Number(raw.confidence?.source ?? 0),
      },
      method_used: raw.method_used || 'ocr',
      warnings: Array.isArray(raw.warnings) ? [...raw.warnings] : [],
    };

    const hasMissingFields =
      extraction.amount === null ||
      extraction.transaction_time === null ||
      extraction.transaction_id === null ||
      extraction.warnings.length > 0;

    if (extraction.amount === null) {
      return {
        manual_input_required: true,
        ai_status: 'partial',
        fallback_reason: {
          code: 'UNREADABLE_AMOUNT',
          message: 'Nominal transaksi tidak terbaca jelas oleh AI. Silakan isi data transaksi secara manual.',
        },
        extraction,
        image_phash: raw.image_phash || null,
        image_sha256: raw.image_sha256 || null,
      };
    }

    return {
      manual_input_required: false,
      ai_status: hasMissingFields ? 'partial' : 'success',
      fallback_reason: null,
      extraction,
      image_phash: raw.image_phash || null,
      image_sha256: raw.image_sha256 || null,
    };
  }

  /**
   * Memetakan kegagalan HTTP/jaringan ke fallback payload (non-blocking).
   */
  _mapFailureToFallback(failure, retried) {
    const retryNote = retried ? ' (sudah dicoba ulang 1x)' : '';
    const status = failure?.status;
    const error = failure?.error;

    const isTimeout =
      status === 504 ||
      failure?.code === 'AI_TIMEOUT' ||
      error?.code === 'ECONNABORTED' ||
      error?.code === 'ETIMEDOUT' ||
      Boolean(error?.message?.toLowerCase().includes('timeout'));

    if (isTimeout) {
      const timeoutSeconds = Math.round(this._timeoutMs / 1000);
      return this._buildFallbackResult({
        aiStatus: 'timeout',
        code: 'AI_TIMEOUT',
        message: `Ekstraksi otomatis melebihi batas waktu ${timeoutSeconds} detik${retryNote}.`,
      });
    }

    if (status === 401 || status === 403) {
      return this._buildFallbackResult({
        aiStatus: 'unavailable',
        code: 'AI_AUTH_ERROR',
        message: 'Konfigurasi otentikasi layanan AI tidak valid. Silakan isi data transaksi secara manual.',
      });
    }

    return this._buildFallbackResult({
      aiStatus: 'unavailable',
      code: failure?.code || 'AI_UNAVAILABLE',
      message:
        failure?.message ||
        `Layanan AI sedang tidak tersedia${retryNote}. Silakan isi data transaksi secara manual.`,
    });
  }

  _buildFallbackResult({ aiStatus, code, message, imagePhash = null, imageSha256 = null }) {
    return {
      manual_input_required: true,
      ai_status: aiStatus,
      fallback_reason: { code, message },
      extraction: null,
      image_phash: imagePhash,
      image_sha256: imageSha256,
    };
  }
}

export default AiOcrService;

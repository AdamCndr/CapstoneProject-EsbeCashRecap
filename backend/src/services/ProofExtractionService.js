import crypto from 'node:crypto';
import path from 'node:path';
import axios from 'axios';
import config from '../core/config.js';
import { query as defaultQuery } from '../core/database.js';
import AiOcrService from './AiOcrService.js';
import DuplicateCheckService from './DuplicateCheckService.js';

/**
 * Mengambil tanggal hari ini di zona waktu WIB (YYYY-MM-DD).
 */
function getTodayWibDate() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Menentukan shift default berdasarkan jam lokal WIB.
 */
export function inferCurrentShift() {
  const wibHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false,
    }).format(new Date()),
  );
  return wibHour >= 6 && wibHour < 14 ? 'pagi' : 'siang';
}

/**
 * Memisahkan ISO 8601 timestamp menjadi { date: 'YYYY-MM-DD', time: 'HH:mm:ss' } dalam zona waktu WIB (+07:00).
 */
export function parseIsoToWibDateAndTime(isoString) {
  if (!isoString) return { date: null, time: null };

  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return { date: null, time: null };
  }

  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);

  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(parsed);

  return { date, time };
}

/**
 * Memetakan `source` hasil ekstraksi AI ke `payment_method` sistem ('qris' | 'transfer').
 */
function resolvePaymentMethod({ hintMethod, aiSource }) {
  if (hintMethod) return hintMethod;
  const src = String(aiSource || '').trim().toLowerCase();
  if (!src) return 'qris';
  if (src.includes('qris')) return 'qris';
  if (src.includes('transfer') || src.includes('bank')) return 'transfer';
  return 'qris';
}

/**
 * Membangun judul default draf transaksi dari metode pembayaran & sumber AI.
 */
function buildDraftTitle({ paymentMethod, aiSource, manualRequired }) {
  if (manualRequired && !aiSource) {
    return 'Pembayaran non-tunai';
  }
  if (paymentMethod === 'transfer') {
    return 'Pembayaran Transfer Bank';
  }
  if (paymentMethod === 'qris') {
    return 'Pembayaran QRIS';
  }
  return 'Pembayaran non-tunai';
}

/**
 * Membangun pesan ringkas hasil ekstraksi sesuai status AI & duplikat.
 */
function buildResponseMessage({ aiResult, isDuplicate }) {
  if (aiResult.manual_input_required) {
    if (aiResult.ai_status === 'timeout') {
      return 'Layanan AI tidak merespons tepat waktu. Silakan isi data transaksi secara manual.';
    }
    if (aiResult.ai_status === 'unreadable') {
      return 'Bukti pembayaran tidak dapat dibaca oleh AI. Silakan isi data transaksi secara manual.';
    }
    if (aiResult.ai_status === 'partial') {
      return 'Nominal transaksi tidak terbaca oleh AI. Silakan lengkapi data transaksi secara manual.';
    }
    return 'Layanan AI sedang tidak tersedia. Silakan isi data transaksi secara manual.';
  }

  if (isDuplicate) {
    return 'Bukti diproses dengan peringatan duplikat';
  }

  if (aiResult.ai_status === 'partial') {
    return 'Bukti diproses dengan beberapa field tidak terbaca';
  }

  return 'Bukti pembayaran berhasil diproses';
}

/**
 * Service orkestrasi ekstraksi bukti pembayaran (POST /transactions/extract):
 * 1. Hitung SHA-256 & storage_key (+ upload opsional ke Supabase Storage)
 * 2. Simpan metadata bukti ke tabel `payment_proofs`
 * 3. Panggil layanan AI FastAPI (timeout 30s, retry 1x untuk 503/504, fallback manual)
 * 4. Simpan hasil ekstraksi ke tabel `ocr_extractions`
 * 5. Jalankan deteksi duplikat (sha256_exact, reference_exact, phash_similar, amount_time_window)
 * 6. Susun draf transaksi untuk dikonfirmasi kasir lewat POST /transactions
 */
class ProofExtractionService {
  /**
   * @param {{
   *   query?: Function,
   *   aiOcrService?: AiOcrService,
   *   duplicateCheckService?: DuplicateCheckService,
   *   storageConfig?: { url: string, serviceKey: string, bucket: string },
   *   httpClient?: import('axios').AxiosInstance | Function,
   * }} [deps]
   */
  constructor({
    query = defaultQuery,
    aiOcrService = new AiOcrService(),
    duplicateCheckService,
    storageConfig = config.supabase,
    httpClient = axios,
  } = {}) {
    this._query = query;
    this._aiOcrService = aiOcrService;
    this._duplicateCheckService =
      duplicateCheckService || new DuplicateCheckService({ query: this._query });
    this._storageConfig = storageConfig;
    this._httpClient = httpClient;
  }

  /**
   * Mengunggah buffer gambar ke Supabase Storage jika environment Supabase terkonfigurasi valid.
   * Bersifat best-effort: kegagalan storage tidak memblokir kasir mencatat transaksi.
   */
  async _uploadToSupabaseIfConfigured({ storageKey, buffer, mimeType }) {
    const { url, serviceKey, bucket } = this._storageConfig || {};
    const isConfigured =
      Boolean(url) &&
      Boolean(serviceKey) &&
      Boolean(bucket) &&
      !url.includes('xxxxxxxxxxxx') &&
      !serviceKey.startsWith('your_');

    if (!isConfigured) {
      return { uploaded: false };
    }

    try {
      const cleanUrl = url.replace(/\/+$/, '');
      const uploadUrl = `${cleanUrl}/storage/v1/object/${bucket}/${storageKey}`;
      const res = await this._httpClient.post(uploadUrl, buffer, {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          'Content-Type': mimeType,
          'x-upsert': 'true',
        },
        timeout: 10000,
        maxBodyLength: Infinity,
        validateStatus: () => true,
      });

      if (res.status >= 200 && res.status < 300) {
        return { uploaded: true };
      }
      console.warn(`Supabase upload warning (${res.status}): gagal mengunggah ${storageKey}`);
      return { uploaded: false };
    } catch (err) {
      console.warn(`Supabase upload warning: ${err.message}`);
      return { uploaded: false };
    }
  }

  /**
   * Menyimpan metadata bukti ke `payment_proofs`.
   */
  async _insertPaymentProof({ userId, storageKey, filename, mimeType, fileSize, sha256Hash }) {
    const result = await this._query(
      `INSERT INTO payment_proofs
         (submitted_by, source_type, storage_key, original_filename, mime_type, file_size, sha256_hash, proof_status)
       VALUES ($1, 'upload', $2, $3, $4, $5, $6, 'uploaded')
       RETURNING proof_id, storage_key`,
      [userId || null, storageKey, filename, mimeType, fileSize, sha256Hash],
    );

    const row = result.rows?.[0];
    return row ? { proof_id: Number(row.proof_id), storage_key: row.storage_key } : null;
  }

  /**
   * Memperbarui status bukti & `image_phash` (jika kolom ada di DB).
   */
  async _updatePaymentProofAfterAi({ proofId, proofStatus, imagePhash }) {
    if (!proofId) return;

    await this._query(
      `UPDATE payment_proofs
       SET proof_status = $1
       WHERE proof_id = $2`,
      [proofStatus, proofId],
    );

    if (imagePhash && (await this._duplicateCheckService._hasImagePhashColumn(this._query))) {
      await this._query(
        `UPDATE payment_proofs
         SET image_phash = $1
         WHERE proof_id = $2`,
        [imagePhash, proofId],
      );
    }
  }

  /**
   * Menyimpan hasil ekstraksi AI ke tabel `ocr_extractions`.
   */
  async _insertOcrExtraction({ proofId, aiResult }) {
    if (!proofId) return;

    const ext = aiResult.extraction;
    const provider = ext?.method_used || aiResult.ai_status || 'ocr';

    await this._query(
      `INSERT INTO ocr_extractions
         (proof_id, provider, extracted_amount, transaction_reference, confidence_amount, confidence_time, extraction_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        proofId,
        provider,
        ext?.amount ?? null,
        ext?.transaction_id ?? null,
        ext?.confidence?.amount ?? null,
        ext?.confidence?.transaction_time ?? null,
        aiResult.ai_status,
      ],
    );
  }

  /**
   * Menjalankan seluruh pipeline ekstraksi AI OCR & pengecekan duplikat.
   *
   * @param {{
   *   file: { filename: string, mimeType: string, buffer: Buffer },
   *   metadata: { shift?: string, payment_method?: string },
   *   user: { id: number, role: string },
   * }} params
   */
  async extractAndPrepareDraft({ file, metadata = {}, user }) {
    const { filename, mimeType, buffer } = file;
    const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');

    const todayWib = getTodayWibDate();
    const dateFolder = todayWib.replace(/-/g, '/');
    const ext = path.extname(filename) || '.jpg';
    const uniqueSuffix = `${Date.now()}-${sha256Hash.slice(0, 8)}`;
    const storageKey = `proofs/${dateFolder}/proof-${uniqueSuffix}${ext}`;

    // 1. Upload opsional ke Supabase Storage & simpan baris `payment_proofs`
    await this._uploadToSupabaseIfConfigured({ storageKey, buffer, mimeType });
    const insertedProof = await this._insertPaymentProof({
      userId: user?.id,
      storageKey,
      filename,
      mimeType,
      fileSize: buffer.length,
      sha256Hash,
    });
    const proofId = insertedProof?.proof_id ?? null;

    // 2. Panggil layanan AI FastAPI (dengan retry 1x & fallback non-blocking)
    const aiResult = await this._aiOcrService.extractProof({ buffer, filename, mimeType });

    const proofStatus = aiResult.manual_input_required ? 'manual_required' : 'extracted';
    await this._updatePaymentProofAfterAi({
      proofId,
      proofStatus,
      imagePhash: aiResult.image_phash,
    });
    await this._insertOcrExtraction({ proofId, aiResult });

    // 3. Parse waktu & metode pembayaran untuk draf dan deteksi duplikat
    const extraction = aiResult.extraction;
    const { date: extractedDate, time: extractedTime } = parseIsoToWibDateAndTime(
      extraction?.transaction_time,
    );
    const resolvedMethod = resolvePaymentMethod({
      hintMethod: metadata.payment_method,
      aiSource: extraction?.source,
    });
    const resolvedShift = metadata.shift || inferCurrentShift();
    const resolvedDate = extractedDate || todayWib;
    const resolvedTime = extractedTime || null;

    // 4. Jalankan 4 lapis deteksi duplikat (tetap jalan via SHA-256 walau AI gagal)
    const matches = await this._duplicateCheckService.findDuplicates({
      sha256Hash,
      imagePhash: aiResult.image_phash,
      transactionReference: extraction?.transaction_id || null,
      amount: extraction?.amount ?? null,
      paymentMethod: resolvedMethod,
      transactionDate: resolvedDate,
      transactionTime: resolvedTime,
      excludeProofId: proofId,
    });

    const duplicateCheck = this._duplicateCheckService.buildDuplicateCheckPayload(matches, {
      amount: extraction?.amount ?? null,
      transactionReference: extraction?.transaction_id || null,
    });

    const draft = {
      payment_proof_id: proofId,
      title: buildDraftTitle({
        paymentMethod: resolvedMethod,
        aiSource: extraction?.source,
        manualRequired: aiResult.manual_input_required,
      }),
      transaction_type: 'pemasukan',
      payment_method: resolvedMethod,
      shift: resolvedShift,
      amount: extraction?.amount ?? null,
      transaction_date: resolvedDate,
      transaction_time: resolvedTime,
      transaction_reference: extraction?.transaction_id ?? null,
      is_duplicate: duplicateCheck.is_duplicate,
    };

    return {
      message: buildResponseMessage({
        aiResult,
        isDuplicate: duplicateCheck.is_duplicate,
      }),
      data: {
        is_mock: false,
        manual_input_required: aiResult.manual_input_required,
        ai_status: aiResult.ai_status,
        fallback_reason: aiResult.fallback_reason,
        proof: {
          proof_id: proofId,
          storage_key: storageKey,
          original_filename: filename,
          mime_type: mimeType,
          file_size: buffer.length,
          sha256_hash: sha256Hash,
          image_phash: aiResult.image_phash,
        },
        extraction,
        duplicate_check: duplicateCheck,
        draft,
      },
    };
  }
}

export default ProofExtractionService;

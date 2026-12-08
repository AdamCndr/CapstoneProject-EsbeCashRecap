import { query as defaultQuery } from '../core/database.js';

/**
 * Menghitung jarak Hamming antara dua string hex (mis. perceptual hash 16-char / 64-bit).
 * Mengembalikan Infinity jika panjang tidak sama atau bukan hex valid.
 *
 * @param {string} hexA
 * @param {string} hexB
 * @returns {number}
 */
export function computeHexHammingDistance(hexA, hexB) {
  if (!hexA || !hexB) return Number.POSITIVE_INFINITY;
  const a = String(hexA).trim().toLowerCase();
  const b = String(hexB).trim().toLowerCase();
  if (a.length !== b.length || !/^[0-9a-f]+$/.test(a) || !/^[0-9a-f]+$/.test(b)) {
    return Number.POSITIVE_INFINITY;
  }

  let distance = 0;
  for (let i = 0; i < a.length; i += 1) {
    let xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

/**
 * Format nominal ke Rupiah singkat untuk pesan peringatan.
 */
function formatRupiah(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '-';
  }
  return `Rp ${Number(amount).toLocaleString('id-ID')}`;
}

/**
 * Service deteksi duplikat bukti/transaksi sesuai docs/API_CONTRACT.md Bagian 5.
 * Prioritas pencocokan:
 * 1. sha256_exact (100.00, high)
 * 2. reference_exact (98.00, high)
 * 3. phash_similar (Hamming <= 5 bit: 90.00-99.00, high/medium)
 * 4. amount_time_window (amount + payment_method + tanggal sama + selisih <= 5 menit: 80.00, medium)
 */
class DuplicateCheckService {
  /**
   * @param {{
   *   query?: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult>,
   *   supportsImagePhash?: boolean,
   * }} [deps]
   */
  constructor({ query = defaultQuery, supportsImagePhash } = {}) {
    this._query = query;
    this._supportsImagePhash = supportsImagePhash;
  }

  /**
   * Mengecek apakah kolom `image_phash` tersedia di tabel `payment_proofs` tanpa memicu error SQL.
   */
  async _hasImagePhashColumn(exec) {
    if (typeof this._supportsImagePhash === 'boolean') {
      return this._supportsImagePhash;
    }
    const res = await exec(
      `SELECT 1 AS exists_flag
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'payment_proofs'
         AND column_name = 'image_phash'
       LIMIT 1`,
    );
    this._supportsImagePhash = (res.rowCount || 0) > 0;
    return this._supportsImagePhash;
  }

  /**
   * Menjalankan 4 lapis pengecekan duplikat terhadap transaksi aktif di database.
   *
   * @param {{
   *   sha256Hash?: string | null,
   *   imagePhash?: string | null,
   *   transactionReference?: string | null,
   *   amount?: number | null,
   *   paymentMethod?: string | null,
   *   transactionDate?: string | null,
   *   transactionTime?: string | null,
   *   excludeProofId?: number | null,
   *   excludeTransactionId?: number | null,
   *   queryFn?: Function,
   * }} params
   */
  async findDuplicates({
    sha256Hash = null,
    imagePhash = null,
    transactionReference = null,
    amount = null,
    paymentMethod = null,
    transactionDate = null,
    transactionTime = null,
    excludeProofId = null,
    excludeTransactionId = null,
    queryFn = null,
  }) {
    const exec = queryFn || this._query;
    const matchMap = new Map();

    const addMatch = (row, { matchMethod, similarityScore, severity }) => {
      const trxId = Number(row.transaction_id);
      if (!Number.isFinite(trxId)) return;
      if (excludeTransactionId && trxId === Number(excludeTransactionId)) return;

      const existing = matchMap.get(trxId);
      if (existing && existing.similarity_score >= similarityScore) {
        return;
      }

      const rawDate = row.transaction_date;
      const formattedDate =
        rawDate instanceof Date
          ? rawDate.toISOString().slice(0, 10)
          : rawDate
            ? String(rawDate).slice(0, 10)
            : null;

      matchMap.set(trxId, {
        matched_transaction_id: trxId,
        match_method: matchMethod,
        similarity_score: Number(similarityScore.toFixed(2)),
        severity,
        matched_amount: row.amount !== null && row.amount !== undefined ? Number(row.amount) : null,
        matched_date: formattedDate,
        matched_time: row.transaction_time ? String(row.transaction_time).slice(0, 8) : null,
        matched_reference: row.external_trx_id || null,
      });
    };

    // 1. Prioritas 1: sha256_exact
    if (sha256Hash) {
      const res = await exec(
        `SELECT t.transaction_id, t.amount, t.transaction_date, t.transaction_time, t.external_trx_id
         FROM transaction t
         INNER JOIN payment_proofs pp ON t.payment_proof_id = pp.proof_id
         WHERE pp.sha256_hash = $1
           AND ($2::int IS NULL OR pp.proof_id <> $2)
           AND t.transaction_status NOT IN ('ditolak', 'cancelled')
         ORDER BY t.transaction_id DESC
         LIMIT 5`,
        [sha256Hash, excludeProofId],
      );
      for (const row of res.rows || []) {
        addMatch(row, {
          matchMethod: 'sha256_exact',
          similarityScore: 100.0,
          severity: 'high',
        });
      }
    }

    // 2. Prioritas 2: reference_exact
    const cleanRef = transactionReference ? String(transactionReference).trim() : '';
    if (cleanRef) {
      const res = await exec(
        `SELECT t.transaction_id, t.amount, t.transaction_date, t.transaction_time, t.external_trx_id
         FROM transaction t
         WHERE LOWER(TRIM(t.external_trx_id)) = LOWER($1)
           AND t.transaction_status NOT IN ('ditolak', 'cancelled')
         ORDER BY t.transaction_id DESC
         LIMIT 5`,
        [cleanRef],
      );
      for (const row of res.rows || []) {
        addMatch(row, {
          matchMethod: 'reference_exact',
          similarityScore: 98.0,
          severity: 'high',
        });
      }
    }

    // 3. Prioritas 3: phash_similar (Hamming <= 5 bit)
    if (imagePhash && (await this._hasImagePhashColumn(exec))) {
      const res = await exec(
        `SELECT t.transaction_id, t.amount, t.transaction_date, t.transaction_time, t.external_trx_id, pp.image_phash
         FROM transaction t
         INNER JOIN payment_proofs pp ON t.payment_proof_id = pp.proof_id
         WHERE pp.image_phash IS NOT NULL
           AND ($1::int IS NULL OR pp.proof_id <> $1)
           AND t.transaction_status NOT IN ('ditolak', 'cancelled')
         ORDER BY t.transaction_id DESC
         LIMIT 100`,
        [excludeProofId],
      );
      for (const row of res.rows || []) {
        const distance = computeHexHammingDistance(imagePhash, row.image_phash);
        if (distance <= 5) {
          const similarityScore = distance === 0 ? 99.0 : Math.max(90.0, 99.0 - distance * 1.8);
          const severity = distance <= 2 ? 'high' : 'medium';
          addMatch(row, {
            matchMethod: 'phash_similar',
            similarityScore,
            severity,
          });
        }
      }
    }

    // 4. Prioritas 4: amount_time_window (amount + payment_method + tanggal sama + selisih <= 5 menit)
    if (amount && paymentMethod && transactionDate && transactionTime) {
      const res = await exec(
        `SELECT t.transaction_id, t.amount, t.transaction_date, t.transaction_time, t.external_trx_id
         FROM transaction t
         INNER JOIN payment_methods pm ON t.payment_method_id = pm.payment_method_id
         WHERE t.amount = $1
           AND LOWER(pm.method_code) = LOWER($2)
           AND t.transaction_date = $3::date
           AND ABS(EXTRACT(EPOCH FROM (t.transaction_time - $4::time))) <= 300
           AND t.transaction_status NOT IN ('ditolak', 'cancelled')
         ORDER BY t.transaction_id DESC
         LIMIT 5`,
        [amount, paymentMethod, transactionDate, transactionTime],
      );
      for (const row of res.rows || []) {
        addMatch(row, {
          matchMethod: 'amount_time_window',
          similarityScore: 80.0,
          severity: 'medium',
        });
      }
    }

    return Array.from(matchMap.values()).sort((a, b) => b.similarity_score - a.similarity_score);
  }

  /**
   * Membangun objek `duplicate_check` sesuai kontrak POST /transactions/extract.
   */
  buildDuplicateCheckPayload(matches, { amount = null, transactionReference = null } = {}) {
    if (!matches || matches.length === 0) {
      return {
        is_duplicate: false,
        severity: 'none',
        warning_title: null,
        warning_message: null,
        matches: [],
      };
    }

    const topMatch = matches[0];
    const hasHigh = matches.some((m) => m.severity === 'high');
    const severity = hasHigh ? 'high' : 'medium';

    const refPart =
      topMatch.matched_reference || transactionReference
        ? `ID transaksi ${topMatch.matched_reference || transactionReference} `
        : '';
    const amountVal = topMatch.matched_amount ?? amount;
    const amountPart = amountVal ? `dengan nominal ${formatRupiah(amountVal)} ` : '';

    return {
      is_duplicate: true,
      severity,
      warning_title: 'Bukti terindikasi duplikat',
      warning_message: `${refPart}${amountPart}cocok dengan transaksi #${topMatch.matched_transaction_id}. Anda tetap dapat menyimpan transaksi dengan status Perlu ditinjau.`.trim(),
      matches: matches.map(({ severity: _sev, ...rest }) => rest),
    };
  }
}

export default DuplicateCheckService;

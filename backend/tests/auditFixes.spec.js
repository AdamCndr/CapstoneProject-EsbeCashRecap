import { describe, it, expect, vi } from 'vitest';
import TransactionService from '../src/services/TransactionService.js';
import { createDbRateLimiter } from '../src/core/rateLimiter.js';

function createPatchPool(oldRow) {
  let capturedUpdateSql = '';
  let capturedUpdateParams = [];
  let dupCheckInsertCount = 0;

  const client = {
    query: vi.fn(async (sql, params) => {
      const trimmed = sql.trimStart();
      if (trimmed.startsWith('BEGIN') || trimmed.startsWith('COMMIT') || trimmed.startsWith('ROLLBACK')) {
        return { rowCount: 0, rows: [] };
      }

      
      if (trimmed.includes('FOR UPDATE OF t')) {
        return { rowCount: 1, rows: [oldRow] };
      }
      if (trimmed.startsWith('UPDATE transaction')) {
        capturedUpdateSql = trimmed;
        capturedUpdateParams = params || [];
        return {
          rowCount: 1,
          rows: [{
            ...oldRow,
            amount: oldRow.amount,
            is_duplicate: trimmed.includes('is_duplicate ='),
            transaction_status: trimmed.includes('transaction_status =')
              ? 'perlu_ditinjau'
              : oldRow.transaction_status,
          }],
        };
      }
      if (trimmed.startsWith('INSERT INTO duplicate_checks')) {
        dupCheckInsertCount += 1;
        return { rowCount: 1, rows: [] };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };

  return {
    pool: { connect: vi.fn(async () => client) },
    client,
    getCaptured: () => ({ capturedUpdateSql, capturedUpdateParams, dupCheckInsertCount }),
  };
}

describe('Audit fixes - duplicate recheck on PATCH', () => {
  const trxB = {
    transaction_id: 22,
    created_by: 2,
    title: 'Bayar QRIS B',
    amount: 75000,
    transaction_type: 'pemasukan',
    transaction_date: '2026-12-20',
    transaction_time: '10:00:00',
    transaction_status: 'terkonfirmasi',
    is_duplicate: false,
    payment_proof_id: 55,
    external_trx_id: 'REF-B',
    shift_name: 'pagi',
    payment_method: 'nontunai',
    category_id: 1,
    notes: '',
  };

  it('edit nominal transaksi B agar sama dengan A → ditandai perlu_ditinjau dan is_duplicate=true', async () => {
    const { pool, getCaptured } = createPatchPool(trxB);
    const duplicateCheckService = {
      findDuplicates: vi.fn(async () => [
        { matched_transaction_id: 11, match_method: 'amount_time_window', similarity_score: 80 },
      ]),
    };

    const service = new TransactionService({ pool, duplicateCheckService });
    const updated = await service.updateTransaction(22, { amount: 50000 }, { id: 2, role: 'employee' });

    expect(duplicateCheckService.findDuplicates).toHaveBeenCalledTimes(1);
    expect(duplicateCheckService.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 50000,
        excludeTransactionId: 22,
      }),
    );
    expect(updated.transaction_status).toBe('perlu_ditinjau');
    expect(updated.is_duplicate).toBe(true);
    expect(getCaptured().dupCheckInsertCount).toBe(1);
  });

  it('edit catatan saja → tidak menjalankan cek duplikat dan tidak masuk tinjauan', async () => {
    const { pool, getCaptured } = createPatchPool(trxB);
    const duplicateCheckService = {
      findDuplicates: vi.fn(async () => []),
    };

    const service = new TransactionService({ pool, duplicateCheckService });
    const updated = await service.updateTransaction(22, { notes: 'Hanya catatan' }, { id: 2, role: 'employee' });

    expect(duplicateCheckService.findDuplicates).not.toHaveBeenCalled();
    expect(updated.transaction_status).toBe('terkonfirmasi');
    expect(updated.is_duplicate).toBe(false);
    expect(getCaptured().dupCheckInsertCount).toBe(0);
  });
});

describe('Audit fixes - login rate limiter (DB-backed)', () => {
  it('mengizinkan request sampai maxAttempts lalu memblokir dengan 429 RATE_LIMIT_EXCEEDED', async () => {
    const store = new Map();
    const query = vi.fn(async (_sql, [rateKey]) => {
      const next = (store.get(rateKey) || 0) + 1;
      store.set(rateKey, next);
      return {
        rowCount: 1,
        rows: [{ attempts: next, expires_at: new Date(Date.now() + 60000).toISOString() }],
      };
    });

    const limiter = createDbRateLimiter({
      windowMs: 60000,
      maxAttempts: 3,
      keyPrefix: 'login',
      query,
      message: 'Terlalu banyak percobaan login. Silakan coba beberapa saat lagi.',
    });

    const callLimiter = (ip) =>
      new Promise((resolve) => {
        const req = { headers: { 'x-forwarded-for': ip }, socket: {} };
        limiter(req, {}, (err) => resolve(err || null));
      });

    expect(await callLimiter('10.0.0.1')).toBeNull();
    expect(await callLimiter('10.0.0.1')).toBeNull();
    expect(await callLimiter('10.0.0.1')).toBeNull();

    const blockedErr = await callLimiter('10.0.0.1');
    expect(blockedErr).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMIT_EXCEEDED',
    });

    // IP lain (login normal) tetap bisa lewat
    expect(await callLimiter('10.0.0.2')).toBeNull();
  });
});


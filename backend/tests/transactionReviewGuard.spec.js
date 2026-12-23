import { describe, it, expect, vi } from 'vitest';
import TransactionService from '../src/services/TransactionService.js';

function createMockPool(oldRow) {
  const client = {
    query: vi.fn(async (sql) => {
      const trimmed = sql.trimStart();
      if (trimmed.startsWith('BEGIN') || trimmed.startsWith('COMMIT') || trimmed.startsWith('ROLLBACK')) {
        return { rowCount: 0, rows: [] };
      }
      if (trimmed.includes('FOR UPDATE OF t')) {
        return { rowCount: 1, rows: [oldRow] };
      }
      if (trimmed.startsWith('UPDATE transaction')) {
        return {
          rowCount: 1,
          rows: [{
            ...oldRow,
            transaction_status: 'terkonfirmasi',
            is_duplicate: false,
          }],
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };

  return {
    pool: { connect: vi.fn(async () => client) },
    client,
  };
}

describe('TransactionService.updateTransaction review guard', () => {
  const baseRow = {
    transaction_id: 11,
    created_by: 2,
    title: 'Bayar QRIS',
    amount: 50000,
    transaction_type: 'pemasukan',
    transaction_date: '2026-12-20',
    transaction_time: '10:00:00',
    transaction_status: 'perlu_ditinjau',
    is_duplicate: true,
    payment_proof_id: 99,
    shift_name: 'pagi',
    payment_method: 'nontunai',
    category_id: 1,
    notes: '',
  };

  it('menolak employee mengubah transaction_status miliknya sendiri', async () => {
    const { pool, client } = createMockPool(baseRow);
    const service = new TransactionService({ pool });

    await expect(
      service.updateTransaction(11, { transaction_status: 'terkonfirmasi' }, { id: 2, role: 'employee' }),
    ).rejects.toMatchObject({
      name: 'AuthorizationError',
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
  });

  it('menolak employee mengubah is_duplicate miliknya sendiri', async () => {
    const { pool, client } = createMockPool(baseRow);
    const service = new TransactionService({ pool });

    await expect(
      service.updateTransaction(11, { is_duplicate: false }, { id: 2, role: 'employee' }),
    ).rejects.toMatchObject({
      name: 'AuthorizationError',
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
  });

  it('mengizinkan employee mengubah field biasa seperti notes', async () => {
    const { pool, client } = createMockPool(baseRow);
    const service = new TransactionService({ pool });

    const updated = await service.updateTransaction(11, { notes: 'Catatan baru' }, { id: 2, role: 'employee' });

    expect(updated.transaction_id).toBe(11);
    expect(client.query).toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });

  it('mengizinkan owner mengubah transaction_status dan is_duplicate', async () => {
    const { pool, client } = createMockPool(baseRow);
    const service = new TransactionService({ pool });

    const updated = await service.updateTransaction(
      11,
      { transaction_status: 'terkonfirmasi', is_duplicate: false },
      { id: 1, role: 'owner' },
    );

    expect(updated.transaction_status).toBe('terkonfirmasi');
    expect(updated.is_duplicate).toBe(false);
    expect(client.query).toHaveBeenCalledWith('COMMIT');
    expect(client.release).toHaveBeenCalled();
  });
});


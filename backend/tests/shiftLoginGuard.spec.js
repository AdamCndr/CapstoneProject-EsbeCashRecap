import { describe, it, expect, vi, afterEach } from 'vitest';
import AuthService from '../src/services/AuthService.js';
import SessionService from '../src/services/SessionService.js';
import ConflictError from '../src/exceptions/ConflictError.js';

describe('Shift login & session guard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('menolak karyawan kedua saat karyawan pertama belum tutup shift di jam yang sama', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T04:00:00Z')); // 11:00 WIB (pagi)

    const query = vi.fn().mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 'sess-1', shift: 'pagi', employee_name: 'Hamid', employee_username: 'hamid' }],
    });
    const service = new AuthService({ query });

    await expect(service.ensureActiveShiftSession(2)).rejects.toMatchObject({
      name: 'ConflictError',
      statusCode: 409,
      code: 'ACTIVE_SHIFT_EXISTS',
    });
  });

  it('menolak karyawan kedua saat sudah jam 14:00 WIB namun shift pagi belum tutup shift', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T07:05:00Z')); // 14:05 WIB (siang)

    const query = vi.fn().mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 'sess-1', shift: 'pagi', employee_name: 'Hamid', employee_username: 'hamid' }],
    });
    const service = new AuthService({ query });

    let caught;
    try {
      await service.ensureActiveShiftSession(2);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConflictError);
    expect(caught.code).toBe('ACTIVE_SHIFT_EXISTS');
    expect(caught.message).toMatch(/belum tutup shift/i);
    expect(caught.message).toMatch(/tunggu shift pertama tutup shift/i);
  });

  it('mengizinkan karyawan yang sama login ulang saat sesinya sendiri masih aktif', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // tidak ada sesi milik karyawan lain
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'sess-1' }] }) // sesi sendiri masih aktif
      .mockResolvedValueOnce({ rowCount: 1, rows: [] }); // UPDATE last_seen_at

    const service = new AuthService({ query });
    const sessionId = await service.ensureActiveShiftSession(1);

    expect(sessionId).toBe('sess-1');
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('SessionService.startOrSelectSession menolak karyawan kedua jika ada shift aktif milik karyawan lain', async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [{ id: 'sess-1', shift: 'pagi', employee_name: 'Hamid', employee_username: 'hamid' }],
        })
        .mockResolvedValueOnce({}), // ROLLBACK
      release: vi.fn(),
    };
    const pool = { connect: vi.fn().mockResolvedValue(client) };
    const service = new SessionService({ pool, query: vi.fn() });

    await expect(service.startOrSelectSession(2, { shift: 'siang' })).rejects.toMatchObject({
      name: 'ConflictError',
      statusCode: 409,
      code: 'ACTIVE_SHIFT_EXISTS',
    });
    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});

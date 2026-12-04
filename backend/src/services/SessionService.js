import { pool as defaultPool, query as defaultQuery } from '../core/database.js';
import ConflictError from '../exceptions/ConflictError.js';
import InvariantError from '../exceptions/InvariantError.js';

const VALID_SHIFTS = new Set(['pagi', 'siang']);

function getTodayWibDateString() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getCurrentShiftWib() {
  const wibHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false,
    }).format(new Date()),
  );
  return wibHour < 14 ? 'pagi' : 'siang';
}

function normalizeSessionRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    employee_id: Number(row.employee_id),
    employee_name: row.employee_name || null,
    employee_username: row.employee_username || null,
    shift: row.shift,
    trx_date:
      row.trx_date instanceof Date
        ? row.trx_date.toISOString().slice(0, 10)
        : String(row.trx_date || '').slice(0, 10),
    started_at: row.started_at instanceof Date ? row.started_at.toISOString() : row.started_at,
    ended_at: row.ended_at instanceof Date ? row.ended_at.toISOString() : row.ended_at || null,
    last_seen_at: row.last_seen_at instanceof Date ? row.last_seen_at.toISOString() : row.last_seen_at,
  };
}

/**
 * Service manajemen sesi shift kasir (`shift_sessions`).
 */
class SessionService {
  /**
   * @param {{ pool?: import('pg').Pool, query?: Function }} [deps]
   */
  constructor({ pool = defaultPool, query = defaultQuery } = {}) {
    this._pool = pool;
    this._query = query;
  }

  /**
   * Mengambil sesi shift yang sedang aktif.
   * - Untuk employee: sesi aktif milik karyawan tersebut.
   * - Untuk owner: sesi aktif terbaru di toko (yang sedang berlangsung).
   *
   * @param {{ id: number, role: string }} user
   */
  async getActiveSession(user) {
    const isOwner = String(user?.role || '').toLowerCase() === 'owner';

    const result = isOwner
      ? await this._query(
          `SELECT ss.id, ss.employee_id, ss.shift,
                  TO_CHAR(ss.trx_date, 'YYYY-MM-DD') AS trx_date,
                  ss.started_at, ss.ended_at, ss.last_seen_at,
                  u.fullname AS employee_name, u.username AS employee_username
           FROM shift_sessions ss
           INNER JOIN users u ON u.user_id = ss.employee_id
           WHERE ss.ended_at IS NULL
           ORDER BY ss.started_at DESC
           LIMIT 1`,
        )
      : await this._query(
          `SELECT ss.id, ss.employee_id, ss.shift,
                  TO_CHAR(ss.trx_date, 'YYYY-MM-DD') AS trx_date,
                  ss.started_at, ss.ended_at, ss.last_seen_at,
                  u.fullname AS employee_name, u.username AS employee_username
           FROM shift_sessions ss
           INNER JOIN users u ON u.user_id = ss.employee_id
           WHERE ss.employee_id = $1 AND ss.ended_at IS NULL
           ORDER BY ss.started_at DESC
           LIMIT 1`,
          [user.id],
        );

    if (result.rowCount === 0) {
      return null;
    }

    return normalizeSessionRow(result.rows[0]);
  }

  /**
   * Memulai atau memperbarui shift sesi aktif milik karyawan.
   *
   * @param {number} employeeId
   * @param {{ shift?: string, forceNew?: boolean }} [options]
   */
  async startOrSelectSession(employeeId, { shift, forceNew = false } = {}) {
    const targetShift = shift ? String(shift).trim().toLowerCase() : getCurrentShiftWib();
    if (!VALID_SHIFTS.has(targetShift)) {
      throw new InvariantError('Shift harus bernilai "pagi" atau "siang"', 'INVALID_SHIFT');
    }

    const client = await this._pool.connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query(
        `SELECT id, shift
         FROM shift_sessions
         WHERE employee_id = $1 AND ended_at IS NULL
         ORDER BY started_at DESC
         LIMIT 1
         FOR UPDATE`,
        [employeeId],
      );

      let sessionId;
      if (existingRes.rowCount > 0 && !forceNew) {
        sessionId = existingRes.rows[0].id;
        await client.query(
          `UPDATE shift_sessions
           SET shift = $1, last_seen_at = NOW()
           WHERE id = $2`,
          [targetShift, sessionId],
        );
      } else {
        if (existingRes.rowCount > 0) {
          const oldId = existingRes.rows[0].id;
          await this._revokeSessionDevices(client, oldId);
          await client.query(
            `UPDATE shift_sessions SET ended_at = NOW(), last_seen_at = NOW() WHERE id = $1`,
            [oldId],
          );
        }

        const todayWib = getTodayWibDateString();
        const insertRes = await client.query(
          `INSERT INTO shift_sessions (employee_id, shift, trx_date)
           VALUES ($1, $2, $3::date)
           RETURNING id`,
          [employeeId, targetShift, todayWib],
        );
        sessionId = insertRes.rows[0].id;
      }

      const fullRes = await client.query(
        `SELECT ss.id, ss.employee_id, ss.shift,
                TO_CHAR(ss.trx_date, 'YYYY-MM-DD') AS trx_date,
                ss.started_at, ss.ended_at, ss.last_seen_at,
                u.fullname AS employee_name, u.username AS employee_username
         FROM shift_sessions ss
         INNER JOIN users u ON u.user_id = ss.employee_id
         WHERE ss.id = $1
         LIMIT 1`,
        [sessionId],
      );

      await client.query('COMMIT');
      return normalizeSessionRow(fullRes.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Menutup sesi shift aktif milik karyawan dan memutus perangkat kamera terkait.
   *
   * @param {number} employeeId
   */
  async closeActiveSession(employeeId) {
    const client = await this._pool.connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query(
        `SELECT id
         FROM shift_sessions
         WHERE employee_id = $1 AND ended_at IS NULL
         ORDER BY started_at DESC
         LIMIT 1
         FOR UPDATE`,
        [employeeId],
      );

      if (existingRes.rowCount === 0) {
        throw new ConflictError(
          'Tidak ada sesi shift aktif untuk ditutup.',
          'NO_ACTIVE_SESSION',
        );
      }

      const sessionId = existingRes.rows[0].id;

      await this._revokeSessionDevices(client, sessionId);

      await client.query(
        `UPDATE shift_sessions
         SET ended_at = NOW(), last_seen_at = NOW()
         WHERE id = $1`,
        [sessionId],
      );

      const fullRes = await client.query(
        `SELECT ss.id, ss.employee_id, ss.shift,
                TO_CHAR(ss.trx_date, 'YYYY-MM-DD') AS trx_date,
                ss.started_at, ss.ended_at, ss.last_seen_at,
                u.fullname AS employee_name, u.username AS employee_username
         FROM shift_sessions ss
         INNER JOIN users u ON u.user_id = ss.employee_id
         WHERE ss.id = $1
         LIMIT 1`,
        [sessionId],
      );

      await client.query('COMMIT');
      return normalizeSessionRow(fullRes.rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async _revokeSessionDevices(client, sessionId) {
    await client.query(
      `UPDATE camera_devices
       SET revoked_at = NOW(), revoked_reason = 'shift_berakhir'
       WHERE shift_session_id = $1 AND revoked_at IS NULL`,
      [sessionId],
    );
    await client.query(
      `UPDATE pairing_codes
       SET used_at = NOW()
       WHERE shift_session_id = $1 AND used_at IS NULL`,
      [sessionId],
    );
  }
}

export default SessionService;


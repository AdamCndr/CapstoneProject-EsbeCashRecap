import { pool as defaultPool, query as defaultQuery } from '../core/database.js';
import config from '../core/config.js';
import ConflictError from '../exceptions/ConflictError.js';
import InvariantError from '../exceptions/InvariantError.js';
import EmailService from './EmailService.js';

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
      hourCycle: 'h23',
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
  constructor({ pool = defaultPool, query = defaultQuery, emailService = new EmailService() } = {}) {
    this._pool = pool;
    this._query = query;
    this._emailService = emailService;
    this._notifTableReady = false;
  }

  async _ensureNotificationsTable(executor = this._query) {
    if (this._notifTableReady) return;
    await executor(`
      CREATE TABLE IF NOT EXISTS owner_notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        shift_session_id UUID REFERENCES shift_sessions(id) ON DELETE CASCADE,
        shift VARCHAR(20) NOT NULL,
        trx_date DATE NOT NULL,
        employee_name VARCHAR(150),
        total_income NUMERIC(15, 2) NOT NULL DEFAULT 0,
        total_expense NUMERIC(15, 2) NOT NULL DEFAULT 0,
        net_cash NUMERIC(15, 2) NOT NULL DEFAULT 0,
        transaction_count INT NOT NULL DEFAULT 0,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    this._notifTableReady = true;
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

      const activeOtherRes = await client.query(
        `SELECT ss.id, ss.shift, u.fullname AS employee_name, u.username AS employee_username
         FROM shift_sessions ss
         INNER JOIN users u ON u.user_id = ss.employee_id
         WHERE ss.employee_id <> $1 AND ss.ended_at IS NULL
         ORDER BY ss.started_at DESC
         LIMIT 1`,
        [employeeId],
      );

      if (activeOtherRes.rowCount > 0) {
        const other = activeOtherRes.rows[0];
        const holderName = other.employee_name || other.employee_username || 'karyawan sebelumnya';
        const activeShiftLabel = other.shift === 'siang' ? 'Shift Siang' : 'Shift Pagi';
        const currentShift = getCurrentShiftWib();

        const message =
          other.shift !== currentShift
            ? `${activeShiftLabel} (${holderName}) masih berlangsung dan belum tutup shift. Harap tunggu shift pertama tutup shift terlebih dahulu sebelum login untuk shift selanjutnya.`
            : `${activeShiftLabel} sudah login oleh ${holderName} dan masih berlangsung. Harap menunggu shift ${other.shift === 'pagi' ? 'siang' : 'berikutnya'} atau tunggu ${holderName} tutup shift terlebih dahulu.`;

        throw new ConflictError(message, 'ACTIVE_SHIFT_EXISTS', {
          activeShift: other.shift,
          activeEmployeeName: holderName,
        });
      }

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

      const normalized = normalizeSessionRow(fullRes.rows[0]);

      const recapRes = await client.query(
        `SELECT
           COALESCE(SUM(CASE WHEN t.transaction_type = 'pemasukan' THEN t.amount ELSE 0 END), 0) AS total_income,
           COALESCE(SUM(CASE WHEN t.transaction_type = 'pengeluaran' THEN t.amount ELSE 0 END), 0) AS total_expense,
           COUNT(*)::int AS transaction_count
         FROM transaction t
         LEFT JOIN shift_types st ON st.shift_type_id = t.shift_type_id
         WHERE LOWER(COALESCE(st.shift_name, '')) = $1
           AND (t.created_at AT TIME ZONE 'UTC') >= $2
           AND (t.created_at AT TIME ZONE 'UTC') <= COALESCE($3::timestamptz, NOW())
           AND t.transaction_status = 'terkonfirmasi'`,
        [normalized.shift, normalized.started_at, normalized.ended_at],
      );

      const recapRow = recapRes.rows[0] || {};
      const totalIncome = Number(recapRow.total_income || 0);
      const totalExpense = Number(recapRow.total_expense || 0);
      const netCash = totalIncome - totalExpense;
      const transactionCount = Number(recapRow.transaction_count || 0);

      if (transactionCount > 0) {
        await this._ensureNotificationsTable((sql, params) => client.query(sql, params));
        await client.query(
          `DELETE FROM owner_notifications WHERE shift = $1 AND trx_date = $2::date`,
          [normalized.shift, normalized.trx_date],
        );
        await client.query(
          `INSERT INTO owner_notifications
             (shift_session_id, shift, trx_date, employee_name, total_income, total_expense, net_cash, transaction_count)
           VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)`,
          [
            normalized.id,
            normalized.shift,
            normalized.trx_date,
            normalized.employee_name || normalized.employee_username || 'Karyawan',
            totalIncome,
            totalExpense,
            netCash,
            transactionCount,
          ],
        );
      }

      await client.query('COMMIT');

      if (transactionCount > 0) {
        try {
          await this._emailService.sendShiftClosedNotification({
            to: config.owner.email,
            shift: normalized.shift,
            trxDate: normalized.trx_date,
            employeeName: normalized.employee_name || normalized.employee_username || 'Karyawan',
            totalIncome,
            totalExpense,
            netCash,
            transactionCount,
            appUrl: config.server.frontendUrl,
          });
        } catch (err) {
          console.error('[SessionService] Gagal mengirim email notifikasi tutup sesi:', err.message);
        }
      }

      return {
        ...normalized,
        recap: {
          total_income: totalIncome,
          total_expense: totalExpense,
          net_cash: netCash,
          transaction_count: transactionCount,
        },
      };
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

      const activeOtherRes = await client.query(
        `SELECT ss.id, ss.shift, u.fullname AS employee_name, u.username AS employee_username
         FROM shift_sessions ss
         INNER JOIN users u ON u.user_id = ss.employee_id
         WHERE ss.employee_id <> $1 AND ss.ended_at IS NULL
         ORDER BY ss.started_at DESC
         LIMIT 1`,
        [employeeId],
      );

      if (activeOtherRes.rowCount > 0) {
        const other = activeOtherRes.rows[0];
        const holderName = other.employee_name || other.employee_username || 'karyawan sebelumnya';
        const activeShiftLabel = other.shift === 'siang' ? 'Shift Siang' : 'Shift Pagi';
        const currentShift = getCurrentShiftWib();

        const message =
          other.shift !== currentShift
            ? `${activeShiftLabel} (${holderName}) masih berlangsung dan belum tutup shift. Harap tunggu shift pertama tutup shift terlebih dahulu sebelum login untuk shift selanjutnya.`
            : `${activeShiftLabel} sudah login oleh ${holderName} dan masih berlangsung. Harap menunggu shift ${other.shift === 'pagi' ? 'siang' : 'berikutnya'} atau tunggu ${holderName} tutup shift terlebih dahulu.`;

        throw new ConflictError(message, 'ACTIVE_SHIFT_EXISTS', {
          activeShift: other.shift,
          activeEmployeeName: holderName,
        });
      }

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

      const normalized = normalizeSessionRow(fullRes.rows[0]);

      const recapRes = await client.query(
        `SELECT
           COALESCE(SUM(CASE WHEN t.transaction_type = 'pemasukan' THEN t.amount ELSE 0 END), 0) AS total_income,
           COALESCE(SUM(CASE WHEN t.transaction_type = 'pengeluaran' THEN t.amount ELSE 0 END), 0) AS total_expense,
           COUNT(*)::int AS transaction_count
         FROM transaction t
         LEFT JOIN shift_types st ON st.shift_type_id = t.shift_type_id
         WHERE LOWER(COALESCE(st.shift_name, '')) = $1
           AND (t.created_at AT TIME ZONE 'UTC') >= $2
           AND (t.created_at AT TIME ZONE 'UTC') <= COALESCE($3::timestamptz, NOW())
           AND t.transaction_status = 'terkonfirmasi'`,
        [normalized.shift, normalized.started_at, normalized.ended_at],
      );

      const recapRow = recapRes.rows[0] || {};
      const totalIncome = Number(recapRow.total_income || 0);
      const totalExpense = Number(recapRow.total_expense || 0);
      const netCash = totalIncome - totalExpense;
      const transactionCount = Number(recapRow.transaction_count || 0);

      if (transactionCount > 0) {
        await this._ensureNotificationsTable((sql, params) => client.query(sql, params));
        await client.query(
          `DELETE FROM owner_notifications WHERE shift = $1 AND trx_date = $2::date`,
          [normalized.shift, normalized.trx_date],
        );
        await client.query(
          `INSERT INTO owner_notifications
             (shift_session_id, shift, trx_date, employee_name, total_income, total_expense, net_cash, transaction_count)
           VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)`,
          [
            normalized.id,
            normalized.shift,
            normalized.trx_date,
            normalized.employee_name || normalized.employee_username || 'Karyawan',
            totalIncome,
            totalExpense,
            netCash,
            transactionCount,
          ],
        );
      }

      await client.query('COMMIT');

      if (transactionCount > 0) {
        try {
          await this._emailService.sendShiftClosedNotification({
            to: config.owner.email,
            shift: normalized.shift,
            trxDate: normalized.trx_date,
            employeeName: normalized.employee_name || normalized.employee_username || 'Karyawan',
            totalIncome,
            totalExpense,
            netCash,
            transactionCount,
            appUrl: config.server.frontendUrl,
          });
        } catch (err) {
          console.error('[SessionService] Gagal mengirim email notifikasi tutup sesi:', err.message);
        }
      }

      return {
        ...normalized,
        recap: {
          total_income: totalIncome,
          total_expense: totalExpense,
          net_cash: netCash,
          transaction_count: transactionCount,
        },
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getOwnerNotifications({ limit = 20 } = {}) {
    await this._ensureNotificationsTable();
    const res = await this._query(
      `SELECT id, shift_session_id, shift, trx_date,
              employee_name, total_income, total_expense, net_cash,
              transaction_count, is_read, created_at
       FROM (
         SELECT DISTINCT ON (shift, trx_date)
                id, shift_session_id, shift,
                TO_CHAR(trx_date, 'YYYY-MM-DD') AS trx_date,
                employee_name, total_income, total_expense, net_cash,
                transaction_count, is_read, created_at
         FROM owner_notifications
         WHERE transaction_count > 0
         ORDER BY shift, trx_date, created_at DESC
       ) latest_per_shift
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit],
    );
    const notifications = res.rows.map((row) => ({
      id: row.id,
      shift_session_id: row.shift_session_id,
      shift: row.shift,
      trx_date: row.trx_date,
      employee_name: row.employee_name,
      total_income: Number(row.total_income || 0),
      total_expense: Number(row.total_expense || 0),
      net_cash: Number(row.net_cash || 0),
      transaction_count: Number(row.transaction_count || 0),
      is_read: Boolean(row.is_read),
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    }));
    const unreadCount = notifications.filter((n) => !n.is_read).length;
    return { notifications, unread_count: unreadCount };
  }

  async markNotificationsRead(ids = []) {
    await this._ensureNotificationsTable();
    if (Array.isArray(ids) && ids.length > 0) {
      await this._query(
        `UPDATE owner_notifications SET is_read = TRUE WHERE id = ANY($1::uuid[])`,
        [ids],
      );
    } else {
      await this._query(`UPDATE owner_notifications SET is_read = TRUE WHERE is_read = FALSE`);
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


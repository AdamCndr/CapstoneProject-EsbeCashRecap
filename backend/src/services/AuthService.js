import bcrypt from 'bcrypt';
import { query as defaultQuery } from '../core/database.js';
import AuthenticationError from '../exceptions/AuthenticationError.js';
import AuthorizationError from '../exceptions/AuthorizationError.js';
import ConflictError from '../exceptions/ConflictError.js';
import InvariantError from '../exceptions/InvariantError.js';
import NotFoundError from '../exceptions/NotFoundError.js';

/**
 * Menentukan nama shift ('pagi' | 'siang') berdasarkan jam WIB saat ini.
 */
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

/**
 * Service autentikasi pengguna berbasis PostgreSQL dan bcrypt.
 */
class AuthService {
  /**
   * @param {{ query?: (text: string, params?: Array<unknown>) => Promise<import('pg').QueryResult> }} [deps]
   */
  constructor({ query = defaultQuery } = {}) {
    this._query = query;
  }

  /**
   * Memverifikasi kredensial login (nama, nama lengkap, atau username dan password).
   * Urutan pencocokan:
   * 1. Username persis (case-insensitive)
   * 2. Nama lengkap persis (case-insensitive) — jika lebih dari 1, minta pakai username
   * 3. Nama sebagian / tidak lengkap (ILIKE) — jika lebih dari 1, minta pakai nama lengkap/username
   *
   * @param {string} identifier
   * @param {string} password
   * @returns {Promise<{ id: number, username: string, full_name: string | null, role: string }>}
   */
  async verifyUserCredential(identifier, password) {
    const cleanIdentifier = String(identifier || '').trim();
    const baseSelect = `
      SELECT u.user_id, u.username, u.fullname AS full_name, u.password, u.is_active, r.role_name
      FROM users u
      INNER JOIN roles r ON u.role_id = r.role_id
    `;

    // 1. Cek kecocokan persis dengan username
    let result = await this._query(
      `${baseSelect} WHERE LOWER(u.username) = LOWER($1) LIMIT 1`,
      [cleanIdentifier],
    );

    // 2. Jika tidak ketemu, cek kecocokan persis dengan nama lengkap
    if (result.rowCount === 0) {
      result = await this._query(
        `${baseSelect} WHERE LOWER(TRIM(COALESCE(u.fullname, ''))) = LOWER($1) LIMIT 2`,
        [cleanIdentifier],
      );

      if (result.rowCount > 1) {
        throw new AuthenticationError(
          'Nama lengkap tersebut digunakan oleh lebih dari satu akun. Silakan login menggunakan username.',
          'AMBIGUOUS_FULLNAME',
        );
      }
    }

    // 3. Jika masih tidak ketemu, cek kecocokan sebagian pada nama lengkap
    if (result.rowCount === 0) {
      result = await this._query(
        `${baseSelect} WHERE COALESCE(u.fullname, '') ILIKE $1 LIMIT 2`,
        [`%${cleanIdentifier}%`],
      );

      if (result.rowCount > 1) {
        throw new AuthenticationError(
          'Ditemukan lebih dari satu akun dengan nama tersebut. Silakan gunakan nama lengkap atau username.',
          'AMBIGUOUS_NAME',
        );
      }
    }

    if (result.rowCount === 0) {
      throw new AuthenticationError('Username/nama atau password salah', 'INVALID_CREDENTIALS');
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new AuthenticationError('Username/nama atau password salah', 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      throw new AuthorizationError(
        'Akun Anda sedang non-aktif. Silakan hubungi pemilik toko.',
        'ACCOUNT_INACTIVE',
      );
    }

    return {
      id: user.user_id,
      username: user.username,
      full_name: user.full_name || null,
      role: user.role_name,
    };
  }

  /**
   * Memastikan karyawan memiliki shift_session aktif saat login agar QR pairing langsung tersedia.
   *
   * @param {number} employeeId
   * @returns {Promise<string | null>}
   */
  async ensureActiveShiftSession(employeeId) {
    const activeOther = await this._query(
      `SELECT ss.id, ss.shift, u.fullname AS employee_name, u.username AS employee_username
       FROM shift_sessions ss
       INNER JOIN users u ON u.user_id = ss.employee_id
       WHERE ss.employee_id <> $1 AND ss.ended_at IS NULL
       ORDER BY ss.started_at DESC
       LIMIT 1`,
      [employeeId],
    );

    if (activeOther.rowCount > 0) {
      const other = activeOther.rows[0];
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

    const existing = await this._query(
      `SELECT id
       FROM shift_sessions
       WHERE employee_id = $1 AND ended_at IS NULL
       ORDER BY started_at DESC
       LIMIT 1`,
      [employeeId],
    );

    if (existing.rowCount > 0) {
      await this._query(
        'UPDATE shift_sessions SET last_seen_at = NOW() WHERE id = $1',
        [existing.rows[0].id],
      );
      return existing.rows[0].id;
    }

    const shift = getCurrentShiftWib();
    const inserted = await this._query(
      `INSERT INTO shift_sessions (employee_id, shift)
       VALUES ($1, $2)
       RETURNING id`,
      [employeeId, shift],
    );
    return inserted.rows[0]?.id || null;
  }

  /**
   * Memperbarui profil akun milik pengguna yang sedang login (nama lengkap, username, password).
   * Akun Backup Owner ('owner') terkunci permanen dan tidak dapat diedit sama sekali.
   */
  async updateMyAccount(userId, payload) {
    const existingRes = await this._query(
      `SELECT u.user_id, u.username, u.fullname AS full_name, r.role_name
       FROM users u
       INNER JOIN roles r ON u.role_id = r.role_id
       WHERE u.user_id = $1
       LIMIT 1`,
      [userId],
    );

    if (existingRes.rowCount === 0) {
      throw new NotFoundError('Akun pengguna tidak ditemukan', 'USER_NOT_FOUND');
    }

    const current = existingRes.rows[0];
    if (current.username === 'owner') {
      throw new InvariantError(
        'Akun Backup Owner tidak dapat diedit sama sekali',
        'ABSOLUTE_OWNER_PROTECTED',
      );
    }

    const updates = [];
    const values = [];

    const nextFullname = payload.fullname ?? payload.name;
    if (nextFullname !== undefined) {
      values.push(String(nextFullname).trim());
      updates.push(`fullname = $${values.length}`);
    }

    if (payload.username !== undefined) {
      const nextUsername = String(payload.username).trim().toLowerCase();
      if (nextUsername !== current.username) {
        const dupRes = await this._query(
          'SELECT user_id FROM users WHERE LOWER(username) = $1 AND user_id <> $2 LIMIT 1',
          [nextUsername, userId],
        );
        if (dupRes.rowCount > 0) {
          throw new ConflictError(`Username '${nextUsername}' sudah digunakan`, 'USERNAME_TAKEN');
        }
      }
      values.push(nextUsername);
      updates.push(`username = $${values.length}`);
    }

    if (payload.password !== undefined) {
      const hashedPassword = await bcrypt.hash(payload.password, 10);
      values.push(hashedPassword);
      updates.push(`password = $${values.length}`);
    }

    values.push(new Date());
    updates.push(`update_at = $${values.length}`);

    values.push(userId);
    await this._query(
      `UPDATE users SET ${updates.join(', ')} WHERE user_id = $${values.length}`,
      values,
    );

    const refreshed = await this._query(
      `SELECT u.user_id AS id, u.username, u.fullname AS full_name, r.role_name AS role
       FROM users u
       INNER JOIN roles r ON u.role_id = r.role_id
       WHERE u.user_id = $1
       LIMIT 1`,
      [userId],
    );

    return refreshed.rows[0];
  }
}

export default AuthService;

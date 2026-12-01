import bcrypt from 'bcrypt';
import { query as defaultQuery } from '../core/database.js';
import AuthenticationError from '../exceptions/AuthenticationError.js';
import AuthorizationError from '../exceptions/AuthorizationError.js';

/**
 * Menentukan nama shift ('pagi' | 'siang') berdasarkan jam WIB saat ini.
 */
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
   * Memverifikasi kredensial login (username dan password).
   * Menggunakan pesan error generik 401 untuk username/password salah agar tidak membocorkan informasi akun,
   * dan 403 apabila akun valid namun berstatus non-aktif.
   *
   * @param {string} username
   * @param {string} password
   * @returns {Promise<{ id: number, username: string, role: string }>}
   */
  async verifyUserCredential(username, password) {
    const result = await this._query(
      `SELECT u.user_id, u.username, u.fullname AS full_name, u.password, u.is_active, r.role_name
       FROM users u
       INNER JOIN roles r ON u.role_id = r.role_id
       WHERE u.username = $1
       LIMIT 1`,
      [username],
    );

    if (result.rowCount === 0) {
      throw new AuthenticationError('Username atau password salah', 'INVALID_CREDENTIALS');
    }

    const user = result.rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new AuthenticationError('Username atau password salah', 'INVALID_CREDENTIALS');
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
}

export default AuthService;

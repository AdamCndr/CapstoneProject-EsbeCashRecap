import crypto from 'node:crypto';
import { pool as defaultPool, query as defaultQuery } from '../core/database.js';
import config from '../core/config.js';
import TokenManager from '../tokenize/TokenManager.js';
import AuthenticationError from '../exceptions/AuthenticationError.js';
import ConflictError from '../exceptions/ConflictError.js';

const PAIRING_TTL_SECONDS = 30;

/**
 * Membentuk label perangkat yang mudah dibaca dari header User-Agent.
 */
export function parseDeviceLabel(userAgent = '') {
  const ua = String(userAgent || '');
  let os = 'Perangkat Kamera';
  if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/macintosh|mac os/i.test(ua)) os = 'Mac';

  let browser = '';
  if (/crios|chrome/i.test(ua) && !/edg/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/edg/i.test(ua)) browser = 'Edge';

  return browser ? `${os} (${browser})` : os;
}

/**
 * Service pairing QR kamera ke shift_session karyawan jaga.
 */
class PairingService {
  /**
   * @param {{ pool?: import('pg').Pool, query?: Function, frontendUrl?: string }} [deps]
   */
  constructor({ pool = defaultPool, query = defaultQuery, frontendUrl = config.server.frontendUrl } = {}) {
    this._pool = pool;
    this._query = query;
    this._frontendUrl = String(frontendUrl || 'http://localhost:5173').replace(/\/+$/, '');
  }

  /**
   * Membuat kode pairing QR baru untuk shift_session aktif milik karyawan.
   * Membatalkan kode pairing lama yang belum dipakai pada sesi tersebut.
   *
   * @param {number} employeeId
   */
  async createPairingCode(employeeId) {
    const client = await this._pool.connect();

    try {
      await client.query('BEGIN');

      const sessionRes = await client.query(
        `SELECT id, shift, trx_date
         FROM shift_sessions
         WHERE employee_id = $1 AND ended_at IS NULL
         ORDER BY started_at DESC
         LIMIT 1
         FOR UPDATE`,
        [employeeId],
      );

      if (sessionRes.rowCount === 0) {
        throw new ConflictError(
          'Shift belum dimulai. Silakan mulai sesi shift terlebih dahulu.',
          'SHIFT_NOT_STARTED',
        );
      }

      const session = sessionRes.rows[0];

      // Batalkan QR lama yang belum dipakai pada sesi ini
      await client.query(
        `UPDATE pairing_codes
         SET used_at = NOW()
         WHERE shift_session_id = $1 AND used_at IS NULL`,
        [session.id],
      );

      const rawToken = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

      const insertRes = await client.query(
        `INSERT INTO pairing_codes (shift_session_id, employee_id, token_hash, expires_at)
         VALUES ($1, $2, $3, NOW() + ($4 || ' seconds')::interval)
         RETURNING id, expires_at`,
        [session.id, employeeId, tokenHash, String(PAIRING_TTL_SECONDS)],
      );

      await client.query('COMMIT');

      const expiresAt = insertRes.rows[0].expires_at;
      return {
        pair_url: `${this._frontendUrl}/pair#${rawToken}`,
        expires_at: expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
        ttl_seconds: PAIRING_TTL_SECONDS,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Mengambil HP aktif yang terhubung pada shift aktif milik karyawan, atau null.
   *
   * @param {number} employeeId
   */
  async getPairingStatus(employeeId) {
    await this._query(
      `UPDATE shift_sessions
       SET last_seen_at = NOW()
       WHERE employee_id = $1 AND ended_at IS NULL`,
      [employeeId],
    );

    const result = await this._query(
      `SELECT
         cd.id,
         cd.shift_session_id,
         cd.label,
         cd.user_agent,
         cd.paired_at,
         cd.last_seen_at
       FROM camera_devices cd
       INNER JOIN shift_sessions ss ON cd.shift_session_id = ss.id
       WHERE cd.employee_id = $1
         AND ss.employee_id = $1
         AND ss.ended_at IS NULL
         AND cd.revoked_at IS NULL
       ORDER BY cd.paired_at DESC
       LIMIT 1`,
      [employeeId],
    );

    if (result.rowCount === 0) {
      return null;
    }

    return result.rows[0];
  }

  /**
   * Memutuskan HP aktif pada shift aktif milik karyawan (revoked_reason = 'diputus_karyawan').
   *
   * @param {number} employeeId
   */
  async disconnectActiveDevice(employeeId) {
    const result = await this._query(
      `UPDATE camera_devices cd
       SET revoked_at = NOW(),
           revoked_reason = 'diputus_karyawan'
       FROM shift_sessions ss
       WHERE cd.shift_session_id = ss.id
         AND cd.employee_id = $1
         AND ss.employee_id = $1
         AND ss.ended_at IS NULL
         AND cd.revoked_at IS NULL
       RETURNING cd.id, cd.revoked_at, cd.revoked_reason`,
      [employeeId],
    );

    return result.rowCount > 0 ? result.rows[0] : null;
  }

  /**
   * Mengklaim token pairing secara atomik (sekali pakai) dan menerbitkan JWT kamera 12 jam.
   * Pesan error dibuat generik agar tidak membocorkan detail status token.
   *
   * @param {{ token: string, userAgent?: string }} params
   */
  async claimPairingCode({ token, userAgent = '' }) {
    const genericError = () =>
      new AuthenticationError(
        'Kode QR tidak valid atau sudah kedaluwarsa.',
        'INVALID_PAIRING_CODE',
      );

    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      throw genericError();
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const client = await this._pool.connect();

    try {
      await client.query('BEGIN');

      // Klaim atomik sekali pakai
      const claimRes = await client.query(
        `UPDATE pairing_codes
         SET used_at = NOW()
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         RETURNING id, shift_session_id, employee_id`,
        [tokenHash],
      );

      if (claimRes.rowCount === 0) {
        await client.query('ROLLBACK');
        throw genericError();
      }

      const claimed = claimRes.rows[0];

      // Pastikan shift_session masih aktif
      const sessionRes = await client.query(
        `SELECT ss.id, ss.employee_id, ss.shift, ss.trx_date, u.fullname AS employee_name
         FROM shift_sessions ss
         INNER JOIN users u ON ss.employee_id = u.user_id
         WHERE ss.id = $1
           AND ss.ended_at IS NULL
         FOR UPDATE OF ss`,
        [claimed.shift_session_id],
      );

      if (sessionRes.rowCount === 0) {
        await client.query('ROLLBACK');
        throw genericError();
      }

      const session = sessionRes.rows[0];

      // Putus HP lama yang masih aktif di shift ini
      await client.query(
        `UPDATE camera_devices
         SET revoked_at = NOW(),
             revoked_reason = 'diganti_perangkat_baru'
         WHERE shift_session_id = $1
           AND revoked_at IS NULL`,
        [session.id],
      );

      const label = parseDeviceLabel(userAgent);
      const deviceRes = await client.query(
        `INSERT INTO camera_devices (shift_session_id, employee_id, label, user_agent)
         VALUES ($1, $2, $3, $4)
         RETURNING id, shift_session_id, employee_id, label, paired_at`,
        [session.id, session.employee_id, label, userAgent || null],
      );

      await client.query('COMMIT');

      const device = deviceRes.rows[0];
      const cameraToken = TokenManager.generateCameraToken({
        sub: String(device.id),
        sid: String(device.shift_session_id),
        eid: Number(device.employee_id),
      });

      const trxDate =
        session.trx_date instanceof Date
          ? session.trx_date.toISOString().slice(0, 10)
          : String(session.trx_date).slice(0, 10);

      return {
        camera_token: cameraToken,
        employee: { name: session.employee_name },
        shift: session.shift,
        trx_date: trxDate,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

export default PairingService;

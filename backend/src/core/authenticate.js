import TokenManager from '../tokenize/TokenManager.js';
import { query as defaultQuery } from './database.js';
import AuthenticationError from '../exceptions/AuthenticationError.js';
import asyncHandler from './asyncHandler.js';

/**
 * Mengambil token Bearer dari header Authorization.
 */
function extractBearerToken(req, errorCode = 'UNAUTHORIZED', errorMessage = 'Token autentikasi tidak ditemukan. Silakan login terlebih dahulu.') {
  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError(errorMessage, errorCode);
  }
  return authHeader.slice(7).trim();
}

/**
 * Express middleware: memverifikasi JWT pengguna (owner/employee).
 * Menolak token ber-kind 'camera' agar HP kamera tidak bisa mengakses endpoint karyawan/owner.
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
export function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req);
    const decoded = TokenManager.verifyAccessToken(token);

    if (decoded?.kind === 'camera') {
      throw new AuthenticationError(
        'Token kamera tidak dapat digunakan untuk mengakses endpoint pengguna.',
        'INVALID_TOKEN',
      );
    }

    req.user = decoded; // { id, username, role, full_name, iat, exp }
    return next();
  } catch (err) {
    return next(err);
  }
}

export const requireAuth = authenticate;

/**
 * Factory middleware requireCamera:
 * - Memverifikasi JWT dengan kind = 'camera'
 * - Mengecek ke DB bahwa camera_device belum revoked dan shift_session masih aktif (ended_at IS NULL)
 * - Gagal -> 401 dengan kode CAMERA_SESSION_ENDED
 *
 * @param {{ query?: Function }} [deps]
 */
export function createRequireCamera({ query = defaultQuery } = {}) {
  return asyncHandler(async (req, res, next) => {
    const token = extractBearerToken(
      req,
      'CAMERA_SESSION_ENDED',
      'Token kamera tidak ditemukan atau sesi kamera telah berakhir.',
    );
    const decoded = TokenManager.verifyCameraToken(token);

    const result = await query(
      `SELECT
         cd.id AS device_id,
         cd.shift_session_id,
         cd.employee_id,
         cd.label,
         cd.revoked_at,
         ss.shift,
         ss.trx_date,
         ss.ended_at,
         ss.last_seen_at AS session_last_seen_at,
         u.fullname AS employee_name,
         u.username AS employee_username
       FROM camera_devices cd
       INNER JOIN shift_sessions ss ON cd.shift_session_id = ss.id
       INNER JOIN users u ON cd.employee_id = u.user_id
       WHERE cd.id = $1
         AND cd.shift_session_id = $2
         AND cd.employee_id = $3
         AND cd.revoked_at IS NULL
         AND ss.ended_at IS NULL
       LIMIT 1`,
      [decoded.sub, decoded.sid, decoded.eid],
    );

    if (result.rowCount === 0) {
      throw new AuthenticationError(
        'Sesi kamera telah berakhir atau perangkat telah diputus.',
        'CAMERA_SESSION_ENDED',
      );
    }

    const row = result.rows[0];
    req.camera = {
      deviceId: row.device_id,
      shiftSessionId: row.shift_session_id,
      employeeId: Number(row.employee_id),
      employeeName: row.employee_name,
      employeeUsername: row.employee_username,
      label: row.label,
      shift: row.shift,
      trxDate:
        row.trx_date instanceof Date
          ? row.trx_date.toISOString().slice(0, 10)
          : String(row.trx_date).slice(0, 10),
      sessionLastSeenAt: row.session_last_seen_at,
    };

    return next();
  });
}

export const requireCamera = createRequireCamera();

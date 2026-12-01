import jwt from 'jsonwebtoken';
import config from '../core/config.js';
import AuthenticationError from '../exceptions/AuthenticationError.js';

/**
 * Mengelola pembuatan dan verifikasi access token JWT (user & camera device).
 */
const TokenManager = {
  /**
   * Menghasilkan JWT access token pengguna dengan masa berlaku JWT_EXPIRE_MINUTES.
   *
   * @param {{ id: number, username: string, role: string, full_name?: string }} payload
   * @returns {string} Signed JWT access token.
   */
  generateAccessToken(payload) {
    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expireMinutes * 60, // detik
    });
  },

  /**
   * Menghasilkan JWT kamera terbatas (berlaku 12 jam) untuk HP yang terpairing ke shift_session.
   *
   * @param {{ sub: string, sid: string, eid: number }} payload
   * @returns {string}
   */
  generateCameraToken({ sub, sid, eid }) {
    return jwt.sign(
      {
        kind: 'camera',
        sub,
        sid,
        eid,
      },
      config.jwt.secret,
      { expiresIn: '12h' },
    );
  },

  /**
   * Mendekode dan memverifikasi signature serta masa berlaku access token.
   *
   * @param {string} accessToken - Token JWT mentah (tanpa prefix "Bearer ").
   * @returns {Record<string, unknown>} Payload token yang telah terverifikasi.
   */
  verifyAccessToken(accessToken) {
    try {
      return jwt.verify(accessToken, config.jwt.secret);
    } catch {
      throw new AuthenticationError(
        'Access token tidak valid atau sudah kedaluwarsa',
        'INVALID_TOKEN',
      );
    }
  },

  /**
   * Memverifikasi token kamera (wajib kind === 'camera').
   *
   * @param {string} cameraToken
   * @returns {{ kind: 'camera', sub: string, sid: string, eid: number }}
   */
  verifyCameraToken(cameraToken) {
    let decoded;
    try {
      decoded = jwt.verify(cameraToken, config.jwt.secret);
    } catch {
      throw new AuthenticationError(
        'Sesi kamera tidak valid atau sudah berakhir',
        'CAMERA_SESSION_ENDED',
      );
    }

    if (!decoded || decoded.kind !== 'camera' || !decoded.sub || !decoded.sid || !decoded.eid) {
      throw new AuthenticationError(
        'Sesi kamera tidak valid atau sudah berakhir',
        'CAMERA_SESSION_ENDED',
      );
    }

    return decoded;
  },
};

export default TokenManager;

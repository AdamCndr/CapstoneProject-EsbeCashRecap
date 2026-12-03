import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/server.js';
import TokenManager from '../src/tokenize/TokenManager.js';
import { createRequireCamera } from '../src/core/authenticate.js';
import { createDbRateLimiter } from '../src/core/rateLimiter.js';
import PairingService from '../src/services/PairingService.js';
import CaptureService from '../src/services/CaptureService.js';

/**
 * Simulasi PostgreSQL in-memory untuk shift_sessions, pairing_codes,
 * camera_devices (+ partial unique index), captures, dan rate_limits.
 */
function createInMemoryPairingDb({
  shiftSessions = [],
  users = [{ user_id: 2, username: 'employee', fullname: 'Karyawan Kasir' }],
} = {}) {
  const state = {
    shiftSessions: shiftSessions.map((s) => ({ ...s })),
    pairingCodes: [],
    cameraDevices: [],
    captures: [],
    rateLimits: new Map(),
  };

  let txLock = Promise.resolve();

  async function runQuery(sql, params = []) {
    const q = sql.trim().replace(/\s+/g, ' ');

    if (q === 'BEGIN' || q === 'COMMIT' || q === 'ROLLBACK') {
      return { rowCount: 0, rows: [] };
    }

    // 1. Cek shift aktif saat createPairingCode
    if (q.startsWith('SELECT id, shift, trx_date FROM shift_sessions WHERE employee_id = $1 AND ended_at IS NULL')) {
      const found = state.shiftSessions.find(
        (s) => Number(s.employee_id) === Number(params[0]) && s.ended_at === null,
      );
      return { rowCount: found ? 1 : 0, rows: found ? [found] : [] };
    }

    // 2. Batalkan QR lama belum dipakai
    if (q.startsWith('UPDATE pairing_codes SET used_at = NOW() WHERE shift_session_id = $1 AND used_at IS NULL')) {
      let count = 0;
      for (const pc of state.pairingCodes) {
        if (pc.shift_session_id === params[0] && pc.used_at === null) {
          pc.used_at = new Date();
          count += 1;
        }
      }
      return { rowCount: count, rows: [] };
    }

    // 3. Insert pairing_code baru
    if (q.startsWith('INSERT INTO pairing_codes')) {
      const ttlSeconds = Number(params[3]);
      const row = {
        id: crypto.randomUUID(),
        shift_session_id: params[0],
        employee_id: Number(params[1]),
        token_hash: params[2],
        expires_at: new Date(Date.now() + ttlSeconds * 1000),
        used_at: null,
        created_at: new Date(),
      };
      state.pairingCodes.push(row);
      return { rowCount: 1, rows: [row] };
    }

    // 4. Klaim atomik pairing_code (sekali pakai, belum expired)
    if (q.startsWith('UPDATE pairing_codes SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()')) {
      const now = Date.now();
      const target = state.pairingCodes.find(
        (pc) =>
          pc.token_hash === params[0] &&
          pc.used_at === null &&
          new Date(pc.expires_at).getTime() > now,
      );
      if (!target) {
        return { rowCount: 0, rows: [] };
      }
      target.used_at = new Date();
      return {
        rowCount: 1,
        rows: [
          {
            id: target.id,
            shift_session_id: target.shift_session_id,
            employee_id: target.employee_id,
          },
        ],
      };
    }

    // 5. Cek shift masih aktif saat claim
    if (q.startsWith('SELECT ss.id, ss.employee_id, ss.shift, ss.trx_date, u.fullname AS employee_name FROM shift_sessions ss')) {
      const session = state.shiftSessions.find((s) => s.id === params[0] && s.ended_at === null);
      if (!session) return { rowCount: 0, rows: [] };
      const user = users.find((u) => Number(u.user_id) === Number(session.employee_id));
      return {
        rowCount: 1,
        rows: [{ ...session, employee_name: user?.fullname || 'Karyawan' }],
      };
    }

    // 6. Putus HP lama di shift ini saat claim
    if (q.startsWith("UPDATE camera_devices SET revoked_at = NOW(), revoked_reason = 'diganti_perangkat_baru'")) {
      let count = 0;
      for (const cd of state.cameraDevices) {
        if (cd.shift_session_id === params[0] && cd.revoked_at === null) {
          cd.revoked_at = new Date();
          cd.revoked_reason = 'diganti_perangkat_baru';
          count += 1;
        }
      }
      return { rowCount: count, rows: [] };
    }

    // 7. Insert camera_device baru (enforce partial unique index uq_camera_devices_active_session)
    if (q.startsWith('INSERT INTO camera_devices')) {
      const conflict = state.cameraDevices.find(
        (cd) => cd.shift_session_id === params[0] && cd.revoked_at === null,
      );
      if (conflict) {
        const err = new Error('duplicate key value violates unique constraint "uq_camera_devices_active_session"');
        err.code = '23505';
        throw err;
      }
      const row = {
        id: crypto.randomUUID(),
        shift_session_id: params[0],
        employee_id: Number(params[1]),
        label: params[2],
        user_agent: params[3],
        paired_at: new Date(),
        last_seen_at: new Date(),
        revoked_at: null,
        revoked_reason: null,
      };
      state.cameraDevices.push(row);
      return { rowCount: 1, rows: [row] };
    }

    // 8. GET /pairing/status
    if (q.startsWith('SELECT cd.id, cd.shift_session_id, cd.label, cd.user_agent, cd.paired_at, cd.last_seen_at FROM camera_devices cd')) {
      const activeDevice = state.cameraDevices.find((cd) => {
        if (Number(cd.employee_id) !== Number(params[0]) || cd.revoked_at !== null) return false;
        const ss = state.shiftSessions.find(
          (s) => s.id === cd.shift_session_id && Number(s.employee_id) === Number(params[0]) && s.ended_at === null,
        );
        return Boolean(ss);
      });
      return { rowCount: activeDevice ? 1 : 0, rows: activeDevice ? [activeDevice] : [] };
    }

    // 9. DELETE /pairing/device
    if (q.startsWith("UPDATE camera_devices cd SET revoked_at = NOW(), revoked_reason = 'diputus_karyawan'")) {
      const target = state.cameraDevices.find((cd) => {
        if (Number(cd.employee_id) !== Number(params[0]) || cd.revoked_at !== null) return false;
        const ss = state.shiftSessions.find(
          (s) => s.id === cd.shift_session_id && Number(s.employee_id) === Number(params[0]) && s.ended_at === null,
        );
        return Boolean(ss);
      });
      if (!target) return { rowCount: 0, rows: [] };
      target.revoked_at = new Date();
      target.revoked_reason = 'diputus_karyawan';
      return { rowCount: 1, rows: [{ id: target.id, revoked_at: target.revoked_at, revoked_reason: target.revoked_reason }] };
    }

    // 10. requireCamera middleware check
    if (q.startsWith('SELECT cd.id AS device_id, cd.shift_session_id, cd.employee_id, cd.label')) {
      const cd = state.cameraDevices.find(
        (d) =>
          d.id === params[0] &&
          d.shift_session_id === params[1] &&
          Number(d.employee_id) === Number(params[2]) &&
          d.revoked_at === null,
      );
      if (!cd) return { rowCount: 0, rows: [] };
      const ss = state.shiftSessions.find((s) => s.id === cd.shift_session_id && s.ended_at === null);
      if (!ss) return { rowCount: 0, rows: [] };
      const user = users.find((u) => Number(u.user_id) === Number(cd.employee_id));
      return {
        rowCount: 1,
        rows: [
          {
            device_id: cd.id,
            shift_session_id: cd.shift_session_id,
            employee_id: cd.employee_id,
            label: cd.label,
            revoked_at: cd.revoked_at,
            shift: ss.shift,
            trx_date: ss.trx_date,
            ended_at: ss.ended_at,
            session_last_seen_at: ss.last_seen_at,
            employee_name: user?.fullname || 'Karyawan',
            employee_username: user?.username || 'employee',
          },
        ],
      };
    }

    // 11. Touch last_seen_at kamera
    if (q.startsWith('UPDATE camera_devices SET last_seen_at = NOW() WHERE id = $1')) {
      const cd = state.cameraDevices.find((d) => d.id === params[0]);
      if (cd) cd.last_seen_at = new Date();
      return { rowCount: cd ? 1 : 0, rows: [] };
    }

    // 12. Insert capture
    if (q.startsWith('INSERT INTO captures')) {
      const row = {
        id: crypto.randomUUID(),
        shift_session_id: params[0],
        employee_id: Number(params[1]),
        camera_device_id: params[2],
        payment_proof_id: params[3],
        storage_key: params[4],
        original_filename: params[5],
        mime_type: params[6],
        file_size: params[7],
        sha256_hash: params[8],
        ocr_result: JSON.parse(params[9]),
        capture_status: params[10],
        created_at: new Date(),
      };
      state.captures.push(row);
      return { rowCount: 1, rows: [row] };
    }

    // 13. DB rate limiter
    if (q.startsWith('INSERT INTO rate_limits')) {
      const key = params[0];
      const windowMs = Number(params[1]);
      const now = Date.now();
      const existing = state.rateLimits.get(key);
      if (!existing || existing.expires_at.getTime() <= now) {
        const rec = { attempts: 1, expires_at: new Date(now + windowMs) };
        state.rateLimits.set(key, rec);
        return { rowCount: 1, rows: [rec] };
      }
      existing.attempts += 1;
      return { rowCount: 1, rows: [existing] };
    }

    return { rowCount: 0, rows: [] };
  }

  return {
    state,
    query: runQuery,
    pool: {
      connect: async () => {
        // Simulasikan serialisasi transaksi untuk uji concurrency (race condition klaim bersamaan)
        let releaseLock;
        const prev = txLock;
        txLock = new Promise((resolve) => {
          releaseLock = resolve;
        });
        await prev;
        return {
          query: runQuery,
          release: () => releaseLock(),
        };
      },
    },
  };
}

function buildTestApp(db, { claimMaxAttempts = 20 } = {}) {
  const pairingService = new PairingService({
    pool: db.pool,
    query: db.query,
    frontendUrl: 'https://esbe-cashrecap.pages.dev',
  });

  const mockExtractionService = {
    async extractAndPrepareDraft({ file, metadata }) {
      return {
        message: 'Bukti pembayaran berhasil diproses',
        data: {
          is_mock: false,
          manual_input_required: false,
          ai_status: 'success',
          fallback_reason: null,
          proof: {
            proof_id: 777,
            storage_key: 'proofs/2026/12/01/capture-test.jpg',
            original_filename: file.filename,
            mime_type: file.mimeType,
            file_size: file.buffer.length,
            sha256_hash: crypto.createHash('sha256').update(file.buffer).digest('hex'),
            image_phash: 'a4d3c2b1e0f98765',
          },
          extraction: {
            amount: 55000,
            transaction_time: '2026-12-01T10:15:00+07:00',
            transaction_id: 'NMID-555000',
            source: 'QRIS',
            confidence: { amount: 0.98, transaction_time: 0.95, transaction_id: 0.92, source: 0.99 },
            method_used: 'ocr',
            warnings: [],
          },
          duplicate_check: {
            is_duplicate: false,
            severity: 'none',
            warning_title: null,
            warning_message: null,
            matches: [],
          },
          draft: {
            payment_proof_id: 777,
            title: 'Pembayaran QRIS',
            transaction_type: 'pemasukan',
            payment_method: 'nontunai',
            shift: metadata.shift || 'pagi',
            amount: 55000,
            transaction_date: '2026-12-01',
            transaction_time: '10:15:00',
            transaction_reference: 'NMID-555000',
            is_duplicate: false,
          },
        },
      };
    },
  };

  const captureService = new CaptureService({
    query: db.query,
    extractionService: mockExtractionService,
  });

  const requireCameraMiddleware = createRequireCamera({ query: db.query });
  const claimRateLimiter = createDbRateLimiter({
    windowMs: 60000,
    maxAttempts: claimMaxAttempts,
    query: db.query,
  });

  return createApp({
    pairingService,
    captureService,
    requireCameraMiddleware,
    claimRateLimiter,
  });
}

describe('QR Pairing & Camera Auth Flow', () => {
  const employeeToken = TokenManager.generateAccessToken({
    id: 2,
    username: 'employee',
    role: 'employee',
  });
  const sampleJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  function makeActiveSession(overrides = {}) {
    return {
      id: crypto.randomUUID(),
      employee_id: 2,
      shift: 'pagi',
      trx_date: '2026-12-01',
      started_at: new Date(),
      ended_at: null,
      last_seen_at: new Date(),
      ...overrides,
    };
  }

  function extractTokenFromPairUrl(pairUrl) {
    return pairUrl.split('#')[1];
  }

  it('menolak POST /pairing/codes (409 SHIFT_NOT_STARTED) jika karyawan belum memiliki shift_session aktif', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [] });
    const app = buildTestApp(db);

    const res = await request(app)
      .post('/pairing/codes')
      .set('Authorization', `Bearer ${employeeToken}`);

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'SHIFT_NOT_STARTED');
  });

  it('klaim sukses: membuat QR, klaim token, cek GET /camera/me, GET /pairing/status, dan unggah POST /captures', async () => {
    const session = makeActiveSession();
    const db = createInMemoryPairingDb({ shiftSessions: [session] });
    const app = buildTestApp(db);

    const codeRes = await request(app)
      .post('/pairing/codes')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(codeRes.status, 201);
    assert.match(codeRes.body.data.pair_url, /^https:\/\/esbe-cashrecap\.pages\.dev\/pair#[A-Za-z0-9_-]+$/);
    assert.equal(codeRes.body.data.ttl_seconds, 30);

    const rawToken = extractTokenFromPairUrl(codeRes.body.data.pair_url);
    // Pastikan hanya hash yang tersimpan di DB, bukan token mentah
    assert.equal(db.state.pairingCodes[0].token_hash.length, 64);
    assert.notEqual(db.state.pairingCodes[0].token_hash, rawToken);

    const claimRes = await request(app)
      .post('/pairing/claim')
      .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')
      .send({ token: rawToken });
    assert.equal(claimRes.status, 200);
    assert.ok(claimRes.body.data.camera_token);
    assert.equal(claimRes.body.data.employee.name, 'Karyawan Kasir');
    assert.equal(claimRes.body.data.shift, 'pagi');
    assert.equal(claimRes.body.data.trx_date, '2026-12-01');

    const cameraToken = claimRes.body.data.camera_token;

    const statusRes = await request(app)
      .get('/pairing/status')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.device.label, 'iPhone (Safari)');

    const meRes = await request(app)
      .get('/camera/me')
      .set('Authorization', `Bearer ${cameraToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.data.employee.id, 2);
    assert.equal(meRes.body.data.shift, 'pagi');

    const capRes = await request(app)
      .post('/captures')
      .set('Authorization', `Bearer ${cameraToken}`)
      // Kirim field palsu di body untuk memastikan diabaikan dan tetap diambil dari req.camera
      .field('employee_id', '999')
      .attach('file', sampleJpg, { filename: 'struk.jpg', contentType: 'image/jpeg' });
    assert.equal(capRes.status, 201);
    assert.equal(db.state.captures.length, 1);
    assert.equal(db.state.captures[0].employee_id, 2);
    assert.equal(db.state.captures[0].shift_session_id, session.id);
    assert.equal(db.state.captures[0].camera_device_id, db.state.cameraDevices[0].id);
  });

  it('klaim dua kali dengan token yang sama ditolak 401 dengan pesan generik', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const codeRes = await request(app)
      .post('/pairing/codes')
      .set('Authorization', `Bearer ${employeeToken}`);
    const rawToken = extractTokenFromPairUrl(codeRes.body.data.pair_url);

    const first = await request(app).post('/pairing/claim').send({ token: rawToken });
    assert.equal(first.status, 200);

    const second = await request(app).post('/pairing/claim').send({ token: rawToken });
    assert.equal(second.status, 401);
    assert.equal(second.body.error.code, 'INVALID_PAIRING_CODE');
    assert.equal(second.body.error.message, 'Kode QR tidak valid atau sudah kedaluwarsa.');
  });

  it('token kedaluwarsa dan token acak salah ditolak 401 dengan pesan generik yang sama', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const codeRes = await request(app)
      .post('/pairing/codes')
      .set('Authorization', `Bearer ${employeeToken}`);
    const rawToken = extractTokenFromPairUrl(codeRes.body.data.pair_url);

    // Paksa kedaluwarsa
    db.state.pairingCodes[0].expires_at = new Date(Date.now() - 5000);

    const expiredRes = await request(app).post('/pairing/claim').send({ token: rawToken });
    const wrongRes = await request(app).post('/pairing/claim').send({ token: 'token-acak-yang-salah-123' });

    assert.equal(expiredRes.status, 401);
    assert.equal(wrongRes.status, 401);
    assert.equal(expiredRes.body.error.code, 'INVALID_PAIRING_CODE');
    assert.equal(wrongRes.body.error.code, 'INVALID_PAIRING_CODE');
    assert.equal(expiredRes.body.error.message, wrongRes.body.error.message);
  });

  it('dua HP memindai token yang sama secara bersamaan: hanya satu menang', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const codeRes = await request(app)
      .post('/pairing/codes')
      .set('Authorization', `Bearer ${employeeToken}`);
    const rawToken = extractTokenFromPairUrl(codeRes.body.data.pair_url);

    const [resA, resB] = await Promise.all([
      request(app).post('/pairing/claim').set('User-Agent', 'Android Chrome').send({ token: rawToken }),
      request(app).post('/pairing/claim').set('User-Agent', 'iPhone Safari').send({ token: rawToken }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 401]);
    assert.equal(db.state.cameraDevices.filter((d) => d.revoked_at === null).length, 1);
  });

  it('QR baru membatalkan QR lama yang belum dipakai', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const qr1 = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const token1 = extractTokenFromPairUrl(qr1.body.data.pair_url);

    const qr2 = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const token2 = extractTokenFromPairUrl(qr2.body.data.pair_url);

    const claim1 = await request(app).post('/pairing/claim').send({ token: token1 });
    assert.equal(claim1.status, 401);

    const claim2 = await request(app).post('/pairing/claim').send({ token: token2 });
    assert.equal(claim2.status, 200);
  });

  it('shift berakhir -> GET /camera/me & POST /captures ditolak 401 CAMERA_SESSION_ENDED', async () => {
    const session = makeActiveSession();
    const db = createInMemoryPairingDb({ shiftSessions: [session] });
    const app = buildTestApp(db);

    const qr = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const claim = await request(app).post('/pairing/claim').send({ token: extractTokenFromPairUrl(qr.body.data.pair_url) });
    const cameraToken = claim.body.data.camera_token;

    // Akhiri shift
    db.state.shiftSessions[0].ended_at = new Date();

    const meRes = await request(app).get('/camera/me').set('Authorization', `Bearer ${cameraToken}`);
    assert.equal(meRes.status, 401);
    assert.equal(meRes.body.error.code, 'CAMERA_SESSION_ENDED');

    const capRes = await request(app)
      .post('/captures')
      .set('Authorization', `Bearer ${cameraToken}`)
      .attach('file', sampleJpg, { filename: 'struk.jpg', contentType: 'image/jpeg' });
    assert.equal(capRes.status, 401);
    assert.equal(capRes.body.error.code, 'CAMERA_SESSION_ENDED');
  });

  it('HP diputus (DELETE /pairing/device) lalu unggah -> ditolak 401 CAMERA_SESSION_ENDED', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const qr = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const claim = await request(app).post('/pairing/claim').send({ token: extractTokenFromPairUrl(qr.body.data.pair_url) });
    const cameraToken = claim.body.data.camera_token;

    const delRes = await request(app)
      .delete('/pairing/device')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.device.revoked_reason, 'diputus_karyawan');

    const statusRes = await request(app)
      .get('/pairing/status')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.device, null);

    const capRes = await request(app)
      .post('/captures')
      .set('Authorization', `Bearer ${cameraToken}`)
      .attach('file', sampleJpg, { filename: 'struk.jpg', contentType: 'image/jpeg' });
    assert.equal(capRes.status, 401);
    assert.equal(capRes.body.error.code, 'CAMERA_SESSION_ENDED');
  });

  it('token kamera ditolak di endpoint karyawan, dan token karyawan ditolak di /camera/me', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db);

    const qr = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const claim = await request(app).post('/pairing/claim').send({ token: extractTokenFromPairUrl(qr.body.data.pair_url) });
    const cameraToken = claim.body.data.camera_token;

    // Token kamera dipakai di endpoint karyawan -> 401
    const empEndpointRes = await request(app)
      .get('/pairing/status')
      .set('Authorization', `Bearer ${cameraToken}`);
    assert.equal(empEndpointRes.status, 401);
    assert.equal(empEndpointRes.body.error.code, 'INVALID_TOKEN');

    const trxEndpointRes = await request(app)
      .get('/transactions')
      .set('Authorization', `Bearer ${cameraToken}`);
    assert.equal(trxEndpointRes.status, 401);
    assert.equal(trxEndpointRes.body.error.code, 'INVALID_TOKEN');

    // Token karyawan dipakai di /camera/me -> 401 CAMERA_SESSION_ENDED
    const camEndpointRes = await request(app)
      .get('/camera/me')
      .set('Authorization', `Bearer ${employeeToken}`);
    assert.equal(camEndpointRes.status, 401);
    assert.equal(camEndpointRes.body.error.code, 'CAMERA_SESSION_ENDED');
  });

  it('POST /captures mengembalikan 409 PC_NOT_ACTIVE bila last_seen_at shift_session > 10 menit', async () => {
    const staleSession = makeActiveSession({
      last_seen_at: new Date(Date.now() - 11 * 60 * 1000),
    });
    const db = createInMemoryPairingDb({ shiftSessions: [staleSession] });
    const app = buildTestApp(db);

    const qr = await request(app).post('/pairing/codes').set('Authorization', `Bearer ${employeeToken}`);
    const claim = await request(app).post('/pairing/claim').send({ token: extractTokenFromPairUrl(qr.body.data.pair_url) });
    const cameraToken = claim.body.data.camera_token;

    const capRes = await request(app)
      .post('/captures')
      .set('Authorization', `Bearer ${cameraToken}`)
      .attach('file', sampleJpg, { filename: 'struk.jpg', contentType: 'image/jpeg' });

    assert.equal(capRes.status, 409);
    assert.equal(capRes.body.error.code, 'PC_NOT_ACTIVE');
  });

  it('POST /pairing/claim menerapkan rate limit berbasis database (429 RATE_LIMIT_EXCEEDED)', async () => {
    const db = createInMemoryPairingDb({ shiftSessions: [makeActiveSession()] });
    const app = buildTestApp(db, { claimMaxAttempts: 3 });

    for (let i = 0; i < 3; i += 1) {
      const res = await request(app).post('/pairing/claim').send({ token: 'salah' });
      assert.equal(res.status, 401);
    }

    const blocked = await request(app).post('/pairing/claim').send({ token: 'salah' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMIT_EXCEEDED');
  });
});

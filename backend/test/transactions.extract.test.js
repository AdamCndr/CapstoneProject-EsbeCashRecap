import http from 'node:http';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/server.js';
import TokenManager from '../src/tokenize/TokenManager.js';
import AiOcrService from '../src/services/AiOcrService.js';
import DuplicateCheckService from '../src/services/DuplicateCheckService.js';
import ProofExtractionService from '../src/services/ProofExtractionService.js';

/**
 * Helper: membuat server HTTP sementara untuk mensimulasikan layanan FastAPI AI.
 */
async function withMockAiServer(handlerFn, testFn) {
  const server = http.createServer(handlerFn);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await testFn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

/**
 * Membuat mock DB query untuk ProofExtractionService + DuplicateCheckService.
 */
function createInMemoryExtractionDb({ existingTransactions = [], existingProofs = [] } = {}) {
  const state = {
    nextProofId: 100,
    nextExtractionId: 1,
    proofs: [...existingProofs],
    extractions: [],
    transactions: [...existingTransactions],
  };

  async function query(sql, params = []) {
    const q = sql.trim().replace(/\s+/g, ' ');

    if (q.includes('FROM information_schema.columns')) {
      return { rowCount: 1, rows: [{ exists_flag: 1 }] };
    }

    if (q.startsWith('INSERT INTO payment_proofs')) {
      const row = {
        proof_id: String(state.nextProofId++),
        submitted_by: params[0],
        storage_key: params[1],
        original_filename: params[2],
        mime_type: params[3],
        file_size: params[4],
        sha256_hash: params[5],
        image_phash: null,
        proof_status: 'uploaded',
      };
      state.proofs.push(row);
      return { rowCount: 1, rows: [row] };
    }

    if (q.startsWith('UPDATE payment_proofs SET proof_status')) {
      const target = state.proofs.find((p) => Number(p.proof_id) === Number(params[1]));
      if (target) target.proof_status = params[0];
      return { rowCount: target ? 1 : 0, rows: [] };
    }

    if (q.startsWith('UPDATE payment_proofs SET image_phash')) {
      const target = state.proofs.find((p) => Number(p.proof_id) === Number(params[1]));
      if (target) target.image_phash = params[0];
      return { rowCount: target ? 1 : 0, rows: [] };
    }

    if (q.startsWith('INSERT INTO ocr_extractions')) {
      state.extractions.push({
        extraction_id: String(state.nextExtractionId++),
        proof_id: params[0],
        provider: params[1],
        extracted_amount: params[2],
        transaction_reference: params[3],
        confidence_amount: params[4],
        confidence_time: params[5],
        extraction_status: params[6],
      });
      return { rowCount: 1, rows: [] };
    }

    // Duplicate check: sha256_exact
    if (q.includes('WHERE pp.sha256_hash = $1')) {
      const matches = state.transactions
        .filter((t) => !['ditolak', 'cancelled'].includes(t.transaction_status))
        .filter((t) => {
          const proof = state.proofs.find((p) => Number(p.proof_id) === Number(t.payment_proof_id));
          return proof && proof.sha256_hash === params[0] && Number(proof.proof_id) !== Number(params[1]);
        });
      return { rowCount: matches.length, rows: matches };
    }

    // Duplicate check: reference_exact
    if (q.includes('WHERE LOWER(TRIM(t.external_trx_id)) = LOWER($1)')) {
      const matches = state.transactions
        .filter((t) => !['ditolak', 'cancelled'].includes(t.transaction_status))
        .filter((t) => t.external_trx_id && t.external_trx_id.trim().toLowerCase() === String(params[0]).trim().toLowerCase());
      return { rowCount: matches.length, rows: matches };
    }

    // Duplicate check: phash_similar
    if (q.includes('WHERE pp.image_phash IS NOT NULL')) {
      const matches = state.transactions
        .filter((t) => !['ditolak', 'cancelled'].includes(t.transaction_status))
        .map((t) => {
          const proof = state.proofs.find((p) => Number(p.proof_id) === Number(t.payment_proof_id));
          return proof && proof.image_phash && Number(proof.proof_id) !== Number(params[0])
            ? { ...t, image_phash: proof.image_phash }
            : null;
        })
        .filter(Boolean);
      return { rowCount: matches.length, rows: matches };
    }

    // Duplicate check: amount_time_window
    if (q.includes('WHERE t.amount = $1 AND LOWER(pm.method_code) = LOWER($2)')) {
      const targetAmount = Number(params[0]);
      const targetMethod = String(params[1]).toLowerCase();
      const targetDate = String(params[2]);
      const [h, m, s] = String(params[3]).split(':').map(Number);
      const targetSec = h * 3600 + m * 60 + (s || 0);

      const matches = state.transactions
        .filter((t) => !['ditolak', 'cancelled'].includes(t.transaction_status))
        .filter((t) => {
          if (Number(t.amount) !== targetAmount) return false;
          if (String(t.payment_method).toLowerCase() !== targetMethod) return false;
          if (String(t.transaction_date) !== targetDate) return false;
          const [th, tm, ts] = String(t.transaction_time).split(':').map(Number);
          const trxSec = th * 3600 + tm * 60 + (ts || 0);
          return Math.abs(trxSec - targetSec) <= 300;
        });
      return { rowCount: matches.length, rows: matches };
    }

    return { rowCount: 0, rows: [] };
  }

  return { state, query };
}

describe('Mock POST /transactions/extract (eksplisit mock_scenario)', () => {
  const employeeToken = TokenManager.generateAccessToken({
    id: 2,
    username: 'employee',
    role: 'employee',
  });

  const sampleImageBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  it('mengembalikan 401 jika request tanpa token JWT', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .attach('file', sampleImageBuffer, { filename: 'struk.jpg', contentType: 'image/jpeg' });

    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'UNAUTHORIZED');
  });

  it('mengembalikan data ekstraksi dummy sesuai kontrak saat mock_scenario=success', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .field('shift', 'pagi')
      .field('payment_method', 'nontunai')
      .field('mock_scenario', 'success')
      .attach('file', sampleImageBuffer, { filename: 'struk-qris.jpg', contentType: 'image/jpeg' });

    assert.equal(response.status, 200);
    const { status, data } = response.body;
    assert.equal(status, 'success');
    assert.equal(data.is_mock, true);
    assert.equal(data.manual_input_required, false);
    assert.equal(data.ai_status, 'success');
    assert.equal(data.proof.original_filename, 'struk-qris.jpg');
    assert.equal(data.proof.mime_type, 'image/jpeg');
    assert.equal(data.proof.file_size, sampleImageBuffer.length);
    assert.equal(data.proof.sha256_hash.length, 64);
    assert.equal(data.extraction.amount, 145000);
    assert.match(data.extraction.transaction_time, /\+07:00$/);
    assert.equal(data.extraction.source, 'QRIS');
    assert.equal(data.extraction.method_used, 'ocr');
    assert.equal(data.duplicate_check.is_duplicate, false);
    assert.equal(data.draft.payment_proof_id, data.proof.proof_id);
  });

  it('mengembalikan peringatan duplikat saat mock_scenario=duplicate', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .field('mock_scenario', 'duplicate')
      .attach('file', sampleImageBuffer, { filename: 'struk-ulang.png', contentType: 'image/png' });

    assert.equal(response.status, 200);
    const { data } = response.body;
    assert.equal(data.duplicate_check.is_duplicate, true);
    assert.equal(data.duplicate_check.severity, 'high');
    assert.ok(data.duplicate_check.warning_message);
    assert.equal(data.duplicate_check.matches.length, 1);
    assert.equal(data.draft.is_duplicate, true);
  });

  it('mengembalikan field null (tanpa tebakan) saat mock_scenario=partial', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .field('mock_scenario', 'partial')
      .attach('file', sampleImageBuffer, { filename: 'struk-sebagian.webp', contentType: 'image/webp' });

    assert.equal(response.status, 200);
    const { data } = response.body;
    assert.equal(data.extraction.method_used, 'llm_fallback');
    assert.equal(data.extraction.amount, 75000);
    assert.equal(data.extraction.transaction_time, null);
    assert.equal(data.extraction.transaction_id, null);
    assert.equal(data.extraction.confidence.transaction_time, 0);
    assert.ok(data.extraction.warnings.includes('UNREADABLE_TIME'));
  });

  it('mengembalikan manual_input_required=true saat mock_scenario=ai_fallback', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .field('mock_scenario', 'ai_fallback')
      .attach('file', sampleImageBuffer, { filename: 'struk-buram.jpg', contentType: 'image/jpeg' });

    assert.equal(response.status, 200);
    const { data } = response.body;
    assert.equal(data.manual_input_required, true);
    assert.equal(data.ai_status, 'timeout');
    assert.equal(data.fallback_reason.code, 'AI_TIMEOUT');
    assert.equal(data.extraction, null);
    assert.equal(data.draft.amount, null);
    assert.ok(data.proof.proof_id);
  });

  it('mengembalikan 415 UNSUPPORTED_MEDIA_TYPE jika file bukan jpg/png/webp', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .attach('file', Buffer.from('%PDF-1.4 mock'), {
        filename: 'dokumen.pdf',
        contentType: 'application/pdf',
      });

    assert.equal(response.status, 415);
    assert.equal(response.body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  });

  it('mengembalikan 400 VALIDATION_ERROR jika field file tidak dikirim', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .field('shift', 'pagi');

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  });

  it('mengembalikan 413 FILE_TOO_LARGE jika ukuran file melebihi 5 MB', async () => {
    const app = createApp();
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x61);

    const response = await request(app)
      .post('/transactions/extract')
      .set('Authorization', `Bearer ${employeeToken}`)
      .attach('file', oversizedBuffer, { filename: 'besar.jpg', contentType: 'image/jpeg' });

    assert.equal(response.status, 413);
    assert.equal(response.body.error.code, 'FILE_TOO_LARGE');
  });
});

describe('Real AI OCR Pipeline (AiOcrService + ProofExtractionService + POST /transactions/extract)', () => {
  const employeeToken = TokenManager.generateAccessToken({
    id: 2,
    username: 'employee',
    role: 'employee',
  });

  const sampleImageBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  it('mengirim file & X-API-Key ke FastAPI AI, menyimpan payment_proofs & ocr_extractions, dan mengembalikan draft (is_mock=false)', async () => {
    let receivedApiKey = null;
    let receivedMultipart = '';

    await withMockAiServer(
      (req, res) => {
        receivedApiKey = req.headers['x-api-key'];
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          receivedMultipart = Buffer.concat(chunks).toString('utf8');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: true,
              data: {
                amount: 42000,
                transaction_time: '2026-10-14T15:20:00+07:00',
                transaction_id: '0117001BXE8W',
                source: 'QRIS',
                confidence: { amount: 0.97, transaction_time: 0.92, transaction_id: 0.9, source: 0.99 },
                method_used: 'ocr',
                image_sha256: 'abc',
                image_phash: 'a4d3c2b1e0f98765',
                warnings: [],
              },
            }),
          );
        });
      },
      async (baseUrl) => {
        const db = createInMemoryExtractionDb();
        const aiOcrService = new AiOcrService({
          baseUrl,
          apiKey: 'secret-ai-key',
          timeoutMs: 5000,
          retryDelayMs: 10,
        });
        const duplicateCheckService = new DuplicateCheckService({
          query: db.query,
          supportsImagePhash: true,
        });
        const extractionService = new ProofExtractionService({
          query: db.query,
          aiOcrService,
          duplicateCheckService,
          storageConfig: { url: '', serviceKey: '', bucket: '' },
        });
        const app = createApp({ extractionService });

        const response = await request(app)
          .post('/transactions/extract')
          .set('Authorization', `Bearer ${employeeToken}`)
          .field('shift', 'siang')
          .attach('file', sampleImageBuffer, { filename: 'qris-seabank.jpg', contentType: 'image/jpeg' });

        assert.equal(response.status, 200);
        assert.equal(receivedApiKey, 'secret-ai-key');
        assert.ok(receivedMultipart.includes('qris-seabank.jpg'));

        const { data } = response.body;
        assert.equal(data.is_mock, false);
        assert.equal(data.manual_input_required, false);
        assert.equal(data.ai_status, 'success');
        assert.equal(data.proof.proof_id, 100);
        assert.equal(data.proof.image_phash, 'a4d3c2b1e0f98765');
        assert.equal(data.extraction.amount, 42000);
        assert.equal(data.extraction.transaction_id, '0117001BXE8W');
        assert.equal(data.draft.payment_proof_id, 100);
        assert.equal(data.draft.payment_method, 'nontunai');
        assert.equal(data.draft.shift, 'siang');
        assert.equal(data.draft.transaction_date, '2026-10-14');
        assert.equal(data.draft.transaction_time, '15:20:00');
        assert.equal(data.draft.transaction_reference, '0117001BXE8W');

        assert.equal(db.state.proofs.length, 1);
        assert.equal(db.state.proofs[0].proof_status, 'extracted');
        assert.equal(db.state.extractions.length, 1);
        assert.equal(db.state.extractions[0].extracted_amount, 42000);
        assert.equal(db.state.extractions[0].transaction_reference, '0117001BXE8W');
      },
    );
  });

  it('melakukan retry 1x saat AI mengembalikan 503 lalu berhasil pada percobaan ke-2', async () => {
    let attempts = 0;

    await withMockAiServer(
      (req, res) => {
        attempts += 1;
        req.resume();
        req.on('end', () => {
          if (attempts === 1) {
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                success: false,
                error: { code: 'AI_UNAVAILABLE', message: 'Sedang cold start' },
              }),
            );
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: true,
              data: {
                amount: 30000,
                transaction_time: '2026-10-10T10:00:00+07:00',
                transaction_id: '229370455740',
                source: 'QRIS',
                confidence: { amount: 0.95, transaction_time: 0.9, transaction_id: 0.91, source: 0.98 },
                method_used: 'ocr',
                warnings: [],
              },
            }),
          );
        });
      },
      async (baseUrl) => {
        const aiOcrService = new AiOcrService({
          baseUrl,
          timeoutMs: 5000,
          retryDelayMs: 10,
        });

        const result = await aiOcrService.extractProof({
          buffer: sampleImageBuffer,
          filename: 'struk.jpg',
          mimeType: 'image/jpeg',
        });

        assert.equal(attempts, 2);
        assert.equal(result.manual_input_required, false);
        assert.equal(result.ai_status, 'success');
        assert.equal(result.extraction.amount, 30000);
      },
    );
  });

  it('fallback manual_input_required=true tanpa retry saat 422 UNREADABLE_PROOF dan saat 504 AI_TIMEOUT setelah 1x retry', async () => {
    let unreadableAttempts = 0;
    await withMockAiServer(
      (req, res) => {
        unreadableAttempts += 1;
        req.resume();
        req.on('end', () => {
          res.writeHead(422, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: false,
              error: { code: 'UNREADABLE_PROOF', message: 'Struk terlalu buram' },
            }),
          );
        });
      },
      async (baseUrl) => {
        const aiOcrService = new AiOcrService({ baseUrl, timeoutMs: 5000, retryDelayMs: 10 });
        const result = await aiOcrService.extractProof({
          buffer: sampleImageBuffer,
          filename: 'buram.jpg',
          mimeType: 'image/jpeg',
        });
        assert.equal(unreadableAttempts, 1);
        assert.equal(result.manual_input_required, true);
        assert.equal(result.ai_status, 'unreadable');
        assert.equal(result.fallback_reason.code, 'UNREADABLE_PROOF');
      },
    );

    let timeoutAttempts = 0;
    await withMockAiServer(
      (req, res) => {
        timeoutAttempts += 1;
        req.resume();
        req.on('end', () => {
          res.writeHead(504, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: false,
              error: { code: 'AI_TIMEOUT', message: 'Timeout' },
            }),
          );
        });
      },
      async (baseUrl) => {
        const db = createInMemoryExtractionDb();
        const aiOcrService = new AiOcrService({ baseUrl, timeoutMs: 5000, retryDelayMs: 10 });
        const extractionService = new ProofExtractionService({
          query: db.query,
          aiOcrService,
          storageConfig: { url: '', serviceKey: '', bucket: '' },
        });
        const app = createApp({ extractionService });

        const response = await request(app)
          .post('/transactions/extract')
          .set('Authorization', `Bearer ${employeeToken}`)
          .attach('file', sampleImageBuffer, { filename: 'timeout.jpg', contentType: 'image/jpeg' });

        assert.equal(timeoutAttempts, 2);
        assert.equal(response.status, 200);
        assert.equal(response.body.data.is_mock, false);
        assert.equal(response.body.data.manual_input_required, true);
        assert.equal(response.body.data.ai_status, 'timeout');
        assert.equal(response.body.data.fallback_reason.code, 'AI_TIMEOUT');
        assert.equal(response.body.data.proof.proof_id, 100);
        assert.equal(db.state.proofs[0].proof_status, 'manual_required');
      },
    );
  });

  it('mendeteksi duplikat (sha256_exact, reference_exact, phash_similar, amount_time_window) di POST /transactions/extract', async () => {
    const db = createInMemoryExtractionDb({
      existingProofs: [
        { proof_id: 50, sha256_hash: 'same-sha256-hash', image_phash: '1111111111111111' },
        { proof_id: 51, sha256_hash: 'other-sha256', image_phash: 'a4d3c2b1e0f98765' },
      ],
      existingTransactions: [
        {
          transaction_id: 41,
          payment_proof_id: 50,
          amount: 10000,
          payment_method: 'nontunai',
          transaction_date: '2026-10-12',
          transaction_time: '09:00:00',
          external_trx_id: 'REF-41',
          transaction_status: 'terkonfirmasi',
        },
        {
          transaction_id: 42,
          payment_proof_id: 51,
          amount: 36500,
          payment_method: 'nontunai',
          transaction_date: '2026-10-12',
          transaction_time: '10:00:00',
          external_trx_id: '128716487',
          transaction_status: 'terkonfirmasi',
        },
      ],
    });

    const dupService = new DuplicateCheckService({ query: db.query, supportsImagePhash: true });

    const shaMatches = await dupService.findDuplicates({ sha256Hash: 'same-sha256-hash' });
    assert.equal(shaMatches[0].matched_transaction_id, 41);
    assert.equal(shaMatches[0].match_method, 'sha256_exact');
    assert.equal(shaMatches[0].similarity_score, 100);

    const refMatches = await dupService.findDuplicates({ transactionReference: '128716487' });
    assert.equal(refMatches[0].matched_transaction_id, 42);
    assert.equal(refMatches[0].match_method, 'reference_exact');
    assert.equal(refMatches[0].similarity_score, 98);

    const timeMatches = await dupService.findDuplicates({
      amount: 36500,
      paymentMethod: 'nontunai',
      transactionDate: '2026-10-12',
      transactionTime: '10:03:00',
    });
    assert.equal(timeMatches[0].matched_transaction_id, 42);
    assert.equal(timeMatches[0].match_method, 'amount_time_window');
    assert.equal(timeMatches[0].similarity_score, 80);

    // Uji integrasi endpoint untuk phash_similar (screenshot ulang tanpa transaction_id)
    await withMockAiServer(
      (req, res) => {
        req.resume();
        req.on('end', () => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: true,
              data: {
                amount: 36500,
                transaction_time: '2026-10-12T11:30:00+07:00',
                transaction_id: null,
                source: 'QRIS',
                confidence: { amount: 0.99, transaction_time: 0.95, transaction_id: 0, source: 0.99 },
                method_used: 'ocr',
                image_phash: 'a4d3c2b1e0f98764', // Hamming distance 1 bit dari a4d3c2b1e0f98765
                warnings: ['UNREADABLE_TRANSACTION_ID'],
              },
            }),
          );
        });
      },
      async (baseUrl) => {
        const aiOcrService = new AiOcrService({ baseUrl, timeoutMs: 5000, retryDelayMs: 10 });
        const extractionService = new ProofExtractionService({
          query: db.query,
          aiOcrService,
          duplicateCheckService: dupService,
          storageConfig: { url: '', serviceKey: '', bucket: '' },
        });
        const app = createApp({ extractionService });

        const response = await request(app)
          .post('/transactions/extract')
          .set('Authorization', `Bearer ${employeeToken}`)
          .attach('file', sampleImageBuffer, { filename: 'dup.jpg', contentType: 'image/jpeg' });

        assert.equal(response.status, 200);
        const { data } = response.body;
        assert.equal(data.duplicate_check.is_duplicate, true);
        assert.equal(data.duplicate_check.severity, 'high');
        assert.equal(data.duplicate_check.matches.length, 1);
        assert.equal(data.duplicate_check.matches[0].matched_transaction_id, 42);
        assert.equal(data.duplicate_check.matches[0].match_method, 'phash_similar');
        assert.equal(data.draft.is_duplicate, true);
      },
    );
  });
});

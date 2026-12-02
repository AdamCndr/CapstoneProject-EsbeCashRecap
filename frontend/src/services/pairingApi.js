import { TOKEN_STORAGE_KEY } from './api';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const isMockMode = () => import.meta.env.VITE_USE_MOCK === 'true';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let mockPairedDevice = null;

// Key localStorage khusus sesi kamera HP agar terpisah dari sesi login PC
export const CAMERA_TOKEN_KEY = 'esbe_camera_token';
export const CAMERA_SESSION_KEY = 'esbe_camera_session';

/**
 * Class error terstruktur untuk respons HTTP non-2xx dari backend Express.
 * Memudahkan komponen mengecek status HTTP (401, 409) dan kode error (CAMERA_SESSION_ENDED, PC_NOT_ACTIVE).
 */
export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN_ERROR', details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// ── Helper penyimpanan token kamera di localStorage ──────────────────────────
export function getCameraToken() {
  try {
    return localStorage.getItem(CAMERA_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setCameraToken(token) {
  try {
    if (token) {
      localStorage.setItem(CAMERA_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(CAMERA_TOKEN_KEY);
    }
  } catch {
    /* abaikan jika storage diblokir */
  }
}

export function getCameraSession() {
  try {
    const raw = localStorage.getItem(CAMERA_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCameraSession(session) {
  try {
    if (session) {
      localStorage.setItem(CAMERA_SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(CAMERA_SESSION_KEY);
    }
  } catch {
    /* abaikan */
  }
}

export function clearCameraAuth() {
  setCameraToken(null);
  setCameraSession(null);
}

function getEmployeeToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Fetch wrapper serbaguna untuk memanggil endpoint backend.
 *
 * @param {string} path - Path endpoint, mis. '/pairing/codes'
 * @param {object} [options]
 * @param {'employee' | 'camera' | 'none'} [options.auth='employee'] - Jenis token Authorization
 * @param {string} [options.method='GET']
 * @param {any} [options.body] - Objek JSON atau FormData
 * @param {Record<string, string>} [options.headers]
 * @param {AbortSignal} [options.signal]
 */
export async function apiFetch(path, options = {}) {
  const { auth = 'employee', method = 'GET', body, headers = {}, signal } = options;

  const finalHeaders = { ...headers };
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  // Jangan set Content-Type manual untuk FormData karena browser perlu menambahkan boundary
  if (!isFormData && body !== undefined && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  // Sisipkan Bearer token sesuai konteks pemanggil (PC karyawan vs HP kamera)
  if (auth === 'employee') {
    const token = getEmployeeToken();
    if (token) {
      finalHeaders.Authorization = `Bearer ${token}`;
    }
  } else if (auth === 'camera') {
    const token = getCameraToken();
    if (token) {
      finalHeaders.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: finalHeaders,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
      signal,
    });
  } catch (networkErr) {
    throw new ApiError('Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.', {
      status: 0,
      code: 'NETWORK_ERROR',
      details: networkErr?.message,
    });
  }

  // Parse JSON dengan aman (beberapa endpoint seperti 204 No Content tidak punya body)
  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    // Mendukung format { error: { code, message } } maupun { code, message }
    const errObj = payload?.error && typeof payload.error === 'object' ? payload.error : payload;
    const code = errObj?.code || payload?.code || `HTTP_${response.status}`;
    const message =
      errObj?.message ||
      payload?.message ||
      `Permintaan gagal dengan status ${response.status}.`;
    throw new ApiError(message, {
      status: response.status,
      code,
      details: errObj?.details ?? null,
    });
  }

  return payload;
}

// ── Endpoint Pairing (Sisi PC Karyawan - Bearer token karyawan) ───────────────

/** Membuat kode pairing QR baru untuk shift yang sedang aktif */
export async function createPairingCode() {
  if (isMockMode()) {
    await delay(250);
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
    return {
      pair_url: `${origin}/pair#mock-qr-${Date.now()}`,
      expires_at: new Date(Date.now() + 120_000).toISOString(),
    };
  }
  return apiFetch('/pairing/codes', { method: 'POST', auth: 'employee' });
}

/** Mengecek status pairing saat ini (apakah ada HP yang sudah terhubung) */
export async function getPairingStatus() {
  if (isMockMode()) {
    return { device: mockPairedDevice };
  }
  return apiFetch('/pairing/status', { method: 'GET', auth: 'employee' });
}

/** Memutuskan sambungan HP yang sedang terpasang */
export async function disconnectPairedDevice() {
  if (isMockMode()) {
    await delay(200);
    mockPairedDevice = null;
    return { ok: true };
  }
  return apiFetch('/pairing/device', { method: 'DELETE', auth: 'employee' });
}

/** Mengambil foto terbaru yang diunggah oleh HP kamera terpairing */
export function getRecentCaptures(limit = 1) {
  return apiFetch(`/captures?limit=${limit}`, { method: 'GET', auth: 'employee' });
}

// ── Endpoint Pairing Claim (Sisi HP - Publik, tanpa token) ───────────────────

/** Menukar token sekali pakai dari hash QR menjadi camera_token */
export async function claimPairingCode(token) {
  if (isMockMode()) {
    await delay(350);
    mockPairedDevice = { label: 'HP Karyawan (Mockup)' };
    return {
      camera_token: `mock-camera-token-${token || 'demo'}`,
      employee_name: 'Karyawan Demo',
      shift: 'pagi',
    };
  }
  return apiFetch('/pairing/claim', {
    method: 'POST',
    auth: 'none',
    body: { token },
  });
}

// ── Endpoint Kamera (Sisi HP - Bearer camera_token) ──────────────────────────

/** Mengambil info karyawan & shift yang terhubung dengan camera_token ini */
export async function getCameraMe() {
  if (isMockMode()) {
    const session = getCameraSession();
    return {
      employee_name: session?.employeeName || 'Karyawan Demo',
      shift: session?.shift || 'pagi',
    };
  }
  return apiFetch('/camera/me', { method: 'GET', auth: 'camera' });
}

/** Mengunggah foto bukti transaksi yang sudah dikompres */
export async function uploadCapture(file, fieldName = 'file') {
  if (isMockMode()) {
    await delay(450);
    return { ok: true, id: `mock-capture-${Date.now()}`, filename: file?.name || 'bukti.jpg' };
  }
  const formData = new FormData();
  formData.append(fieldName, file);
  return apiFetch('/captures', {
    method: 'POST',
    auth: 'camera',
    body: formData,
  });
}


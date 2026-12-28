import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'esbe_access_token';
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    /* abaikan jika storage tidak tersedia */
  }
  return config;
});

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    /* abaikan */
  }
}

const OWNER_ROLE_NAMES = new Set(['owner', 'pemilik', 'admin']);

export function isOwnerRole(role) {
  return OWNER_ROLE_NAMES.has(String(role || '').trim().toLowerCase());
}

export function mapRoleToUi(role) {
  return isOwnerRole(role) ? 'Pemilik' : 'Karyawan';
}

function getMockAccountsList() {
  try {
    const raw = localStorage.getItem('esbe_registered_accounts');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    /* abaikan jika storage tidak tersedia */
  }
  return [
    { id: 'usr-owner-root', username: 'owner', name: 'Umar Syafie', role: 'Pemilik', isAbsolute: true },
    { id: 'usr-002', username: 'employee', name: 'Karyawan Kasir', role: 'Karyawan', isAbsolute: false },
  ];
}

function getAccountDisplayName(account) {
  return String(account?.full_name || account?.fullname || account?.fullName || account?.name || '').trim();
}

function findMockAccount(identifier) {
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return null;
  const users = getMockAccountsList();

  const byUsername = users.find((u) => String(u?.username || '').trim().toLowerCase() === clean);
  if (byUsername) return byUsername;

  const exactByName = users.filter((u) => getAccountDisplayName(u).toLowerCase() === clean);
  if (exactByName.length === 1) return exactByName[0];

  const partialByName = users.filter((u) => getAccountDisplayName(u).toLowerCase().includes(clean));
  if (partialByName.length === 1) return partialByName[0];

  return null;
}

export async function loginRequest(username, password) {
  if (USE_MOCK) {
    await delay(400);
    const cleanUsername = (username || '').trim();
    const matchedUser = findMockAccount(cleanUsername);

    const isOwner = matchedUser
      ? isOwnerRole(matchedUser.role)
      : /^(owner|pemilik|admin)$/i.test(cleanUsername);

    return {
      data: {
        accessToken: 'mock-token',
        user: {
          id: matchedUser?.id || (isOwner ? 'mock-owner-1' : 'mock-staff-1'),
          username: matchedUser?.username || cleanUsername || (isOwner ? 'owner' : 'kasir'),
          full_name: matchedUser ? getAccountDisplayName(matchedUser) || null : null,
          role: isOwner ? 'owner' : 'staff',
        },
      },
    };
  }
  const { data } = await api.post('/auth/login', { username, password });
  return data;
}

export async function getMeRequest() {
  if (USE_MOCK) {
    try {
      const raw = localStorage.getItem('esbe_current_user');
      const saved = raw ? JSON.parse(raw) : null;
      if (!saved) return { data: { user: null } };
      const matched =
        getMockAccountsList().find(
          (u) =>
            (saved.id && u.id === saved.id) ||
            (saved.username && String(u.username || '').toLowerCase() === String(saved.username).toLowerCase())
        ) || findMockAccount(saved.username || saved.name);
      const resolvedName = getAccountDisplayName(matched) || getAccountDisplayName(saved) || null;
      const resolvedRole = matched ? (isOwnerRole(matched.role) ? 'owner' : 'staff') : saved.role;
      return {
        data: {
          user: {
            id: matched?.id ?? saved.id,
            username: matched?.username ?? saved.username,
            full_name: resolvedName,
            role: resolvedRole,
          },
        },
      };
    } catch {
      return { data: { user: null } };
    }
  }
  const { data } = await api.get('/auth/me');
  return data;
}

export async function checkOwnerOnlyRequest() {
  const { data } = await api.get('/auth/owner-only');
  return data;
}

export async function extractTransactionProofRequest(file, { shift, paymentMethod } = {}) {
  if (USE_MOCK) {
    await delay(500);
    return {
      title: file?.name ? `Nota ${file.name}` : 'Transaksi Nota (Mode Offline)',
      amount: 50000,
      category: 'Penjualan',
      shift: shift || 'pagi',
      payment_method: paymentMethod || 'Tunai',
      type: 'masuk',
    };
  }
  const formData = new FormData();
  formData.append('file', file);
  if (shift) formData.append('shift', shift);
  if (paymentMethod) formData.append('payment_method', paymentMethod);

  const { data } = await api.post('/transactions/extract', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return data;
}

// Mapping kategori default sesuai seed backend (backend/database/seed.sql)
export const CATEGORY_ID_BY_NAME = {
  'Jasa Fotokopi': 1,
  'Fotocopy ( print hitam putih)': 1,
  'Print Warna': 1,
  Jilid: 1,
  'Percetakan & ATK': 2,
  ATK: 2,
  Materai: 2,
  Perlengkapan: 3,
  Maintenance: 4,
  'Lain-lain': 5,
  'Lain - lain': 5,
};

function normalizeDateString(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return String(value).slice(0, 10);
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
}

function normalizeTimeString(value) {
  if (!value) return '';
  const str = String(value).trim();
  const match = /^(\d{2}:\d{2})/.exec(str);
  return match ? match[1] : str.slice(0, 5);
}

export function formatTransactionCode(rawId) {
  const num = Number(rawId);
  if (Number.isFinite(num) && num > 0) {
    return `TRX-${String(num).padStart(3, '0')}`;
  }
  return String(rawId || '');
}

export function mapBackendTransactionToUi(row, cachedProofUrl = '') {
  if (!row) return null;
  const rawNumericId = row.transaction_id ?? (Number.isFinite(Number(row.id)) ? Number(row.id) : null);
  const uiId = rawNumericId !== null ? formatTransactionCode(rawNumericId) : String(row.id || '');
  const proofUrl = row.proof_url || row.proofUrl || cachedProofUrl || '';
  const paymentProofId = row.payment_proof_id ?? row.paymentProofId ?? null;
  const status = row.transaction_status || row.status || 'terkonfirmasi';

  const type = row.transaction_type || row.type || 'pemasukan';
  return {
    id: uiId,
    transactionId: rawNumericId,
    title: row.title || '',
    type,
    category: type === 'pengeluaran' ? '' : (row.category_name || row.category || 'Lain-lain'),
    categoryId: row.category_id ?? null,
    paymentMethod: String(row.payment_method || row.paymentMethod || 'tunai').toLowerCase(),
    shift: String(row.shift_name || row.shift || 'pagi').toLowerCase(),
    amount: Number(row.amount || 0),
    date: normalizeDateString(row.transaction_date || row.date),
    time: normalizeTimeString(row.transaction_time || row.time),
    referenceId: row.external_trx_id || row.transaction_reference || row.referenceId || '',
    notes: row.notes || '',
    paymentProofId,
    proofUrl,
    hasProof: Boolean(proofUrl || paymentProofId),
    status,
    sessionClosed: Boolean(row.session_closed ?? row.sessionClosed),
    isDuplicate: Boolean(row.is_duplicate ?? row.isDuplicate) || status === 'perlu_ditinjau',
    createdByName: row.created_by_name || null,
    createdAt: row.created_at || row.createdAt || null,
  };
}

export function extractBackendErrorMessage(err, fallback = 'Terjadi kesalahan pada server.') {
  const fields = err?.response?.data?.error?.details?.fields;
  if (Array.isArray(fields) && fields.length > 0 && fields[0]?.message) {
    return fields[0].message;
  }
  return (
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

export async function getTransactionsRequest(params = {}) {
  const { data } = await api.get('/transactions', { params });
  return data;
}

export async function getAllTransactionsRequest(params = {}) {
  const firstPage = await getTransactionsRequest({ page: 1, limit: 100, ...params });
  const payload = firstPage?.data || firstPage || {};
  const list = Array.isArray(payload.transactions) ? [...payload.transactions] : [];
  const totalPages = Number(payload.pagination?.total_pages || 1);

  if (totalPages > 1) {
    const pages = [];
    for (let p = 2; p <= totalPages; p += 1) {
      pages.push(getTransactionsRequest({ page: p, limit: 100, ...params }));
    }
    const rest = await Promise.all(pages);
    for (const res of rest) {
      const pData = res?.data || res || {};
      if (Array.isArray(pData.transactions)) {
        list.push(...pData.transactions);
      }
    }
  }
  return list;
}

export async function getTransactionByIdRequest(id) {
  const { data } = await api.get(`/transactions/${id}`);
  return data;
}

export async function createCashTransactionRequest(payload) {
  const { data } = await api.post('/transactions/cash', payload);
  return data;
}

export async function createTransactionRequest(payload) {
  const { data } = await api.post('/transactions', payload);
  return data;
}

export async function updateTransactionRequest(id, payload) {
  const { data } = await api.patch(`/transactions/${id}`, payload);
  return data;
}

export async function deleteTransactionRequest(id) {
  const { data } = await api.delete(`/transactions/${id}`);
  return data;
}

export async function getDashboardSummaryRequest(date) {
  const { data } = await api.get('/dashboard/summary', {
    params: date ? { date } : undefined,
  });
  return data;
}

export async function getRecapRequest({ dateFrom, dateTo, groupBy } = {}) {
  const params = {};
  if (dateFrom) params.date_from = dateFrom;
  if (dateTo) params.date_to = dateTo;
  if (groupBy) params.group_by = Array.isArray(groupBy) ? groupBy.join(',') : groupBy;
  const { data } = await api.get('/recap', { params });
  return data;
}

const MOCK_SESSION_KEY = 'esbe_mock_active_session';

export async function getActiveSessionRequest() {
  if (USE_MOCK) {
    try {
      const saved = localStorage.getItem(MOCK_SESSION_KEY);
      return { status: 'success', data: { session: saved ? JSON.parse(saved) : null } };
    } catch {
      return { status: 'success', data: { session: null } };
    }
  }
  const { data } = await api.get('/sessions/active');
  return data;
}

export async function startSessionRequest({ shift, forceNew = false } = {}) {
  if (USE_MOCK) {
    const today = new Date().toLocaleDateString('sv-SE');
    const session = {
      id: `mock-session-${Date.now()}`,
      shift: shift || 'pagi',
      trx_date: today,
      started_at: new Date().toISOString(),
      ended_at: null,
    };
    try {
      localStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(session));
    } catch {
      /* abaikan */
    }
    return { status: 'success', data: { session } };
  }
  const { data } = await api.post('/sessions/start', {
    ...(shift ? { shift } : {}),
    ...(forceNew ? { force_new: true } : {}),
  });
  return data;
}

export async function closeSessionRequest() {
  if (USE_MOCK) {
    let prev = null;
    try {
      const saved = localStorage.getItem(MOCK_SESSION_KEY);
      prev = saved ? JSON.parse(saved) : null;
      localStorage.removeItem(MOCK_SESSION_KEY);
    } catch {
      /* abaikan */
    }
    return {
      status: 'success',
      data: { session: prev ? { ...prev, ended_at: new Date().toISOString() } : null },
    };
  }
  const { data } = await api.post('/sessions/close');
  return data;
}

export async function fetchOwnerNotificationsRequest() {
  if (USE_MOCK) {
    return { status: 'success', data: { notifications: [], unread_count: 0 } };
  }
  const { data } = await api.get('/sessions/notifications');
  return data;
}

export async function markOwnerNotificationsReadRequest(ids = []) {
  if (USE_MOCK) {
    return { status: 'success' };
  }
  const { data } = await api.post('/sessions/notifications/read', { ids });
  return data;
}

export default api;

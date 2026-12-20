import { useState, useMemo, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Bell, CheckCircle2, X } from 'lucide-react';
import './App.css';
import './components/Scrollbar.css';
import { INITIAL_MOCK_TRANSACTIONS, INITIAL_MOCK_CLOSED_SESSIONS } from './data/mockData';
import Header from './components/Header';
import AnimatedModal from './components/ui/AnimatedModal';
import Navbar from './components/Navbar';
import Scrollbar from './components/Scrollbar';
import TopLoadingBar from './components/TopLoadingBar';
import LoginPage from './pages/LoginPage';
import RelogPage from './pages/RelogPage';
import { ExportModal } from './pages/HistoryPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const TransactionFormPage = lazy(() => import('./pages/TransactionFormPage'));
const OcrConfirmationPage = lazy(() => import('./pages/OcrConfirmationPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const UserManagementPage = lazy(() => import('./pages/UserManagementPage'));
const AccountSettingsPage = lazy(() => import('./pages/AccountSettingsPage'));
const CloseSessionPage = lazy(() => import('./pages/CloseSessionPage'));
const PairPage = lazy(() => import('./pages/PairPage'));
const CameraPage = lazy(() => import('./pages/CameraPage'));
const PairInfoPage = lazy(() => import('./pages/PairInfoPage'));
import { btnPrimary, card } from './lib/ui';
import { usePolling } from './hooks/usePolling';
import {
  USE_MOCK,
  CATEGORY_ID_BY_NAME,
  mapBackendTransactionToUi,
  extractBackendErrorMessage,
  getMeRequest,
  mapRoleToUi,
  getStoredToken,
  setStoredToken,
  getAllTransactionsRequest,
  createCashTransactionRequest,
  createTransactionRequest,
  updateTransactionRequest,
  deleteTransactionRequest,
  getDashboardSummaryRequest,
  getRecapRequest,
  extractTransactionProofRequest,
  getActiveSessionRequest,
  startSessionRequest,
  closeSessionRequest,
  fetchOwnerNotificationsRequest,
  markOwnerNotificationsReadRequest,
} from './services/api';
import { getCameraToken, getRecentCaptures } from './services/pairingApi';

const PROOF_CACHE_KEY = 'esbe_proof_cache';

function readProofCache() {
  try {
    const raw = localStorage.getItem(PROOF_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveProofToCache(key, proofUrl) {
  if (!key || !proofUrl || typeof proofUrl !== 'string' || proofUrl.startsWith('/')) return;
  try {
    const cache = readProofCache();
    cache[String(key)] = proofUrl;
    const keys = Object.keys(cache);
    if (keys.length > 25) {
      delete cache[keys[0]];
    }
    localStorage.setItem(PROOF_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* abaikan jika kuota storage penuh */
  }
}

// ── Transisi halaman ──────────────────────────────────────────────────────────
const PAGE_EXIT_MS = 240; // samakan dengan durasi .page-leaving di App.css
// Halaman yang sudah punya animasi masuk sendiri tidak diberi .page-entering
const PAGES_WITH_OWN_ENTER = new Set(['dashboard']);
const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const VALID_PAGES = new Set([
  'dashboard',
  'form',
  'ocr',
  'upload',
  'history',
  'close-session',
  'users',
  'settings',
]);

const PAGE_PATHS = {
  dashboard: '/dashboard',
  form: '/catat-tunai',
  ocr: '/catat-non-tunai',
  upload: '/upload',
  history: '/riwayat',
  'close-session': '/tutup-sesi',
  users: '/manajemen-akun',
  settings: '/pengaturan',
};

const PATH_TO_PAGE = Object.fromEntries(
  Object.entries(PAGE_PATHS).map(([page, path]) => [path, page])
);

const getSavedPage = () => {
  try {
    const saved = localStorage.getItem('esbe_current_page');
    return saved && VALID_PAGES.has(saved) ? saved : 'dashboard';
  } catch {
    return 'dashboard';
  }
};

const SESSION_ACTIVE_KEY = 'esbe_session_active';
const CLEAN_RELOAD_KEY = 'esbe_clean_reload';

function getInitialAuthState() {
  try {
    const saved = localStorage.getItem('esbe_current_user');
    if (!saved) return { user: null, relogUser: null };
    const parsed = JSON.parse(saved);
    if (!parsed) return { user: null, relogUser: null };

    const isTabSessionActive = sessionStorage.getItem(SESSION_ACTIVE_KEY) === 'true';
    const isCleanReload = sessionStorage.getItem(CLEAN_RELOAD_KEY) === '1';
    sessionStorage.removeItem(CLEAN_RELOAD_KEY);
    if (isTabSessionActive && isCleanReload) {
      if (!USE_MOCK && !getStoredToken()) {
        return { user: null, relogUser: null };
      }
      return { user: parsed, relogUser: null };
    }

    // Browser/tab tertutup tiba-tiba tanpa logout: paksa relog dan hapus token lama
    if (!USE_MOCK) {
      setStoredToken(null);
    }
    return { user: null, relogUser: parsed };
  } catch {
    return { user: null, relogUser: null };
  }
}

function MainApp() {
  const location = useLocation();
  const navigate = useNavigate();

  // 1. Autentikasi Pengguna (Pulihkan sesi hanya jika tab masih aktif; jika tidak, arahkan ke Relog Akun)
  const [initialAuth] = useState(getInitialAuthState);
  const [currentUser, setCurrentUser] = useState(initialAuth.user);
  const [relogUser, setRelogUser] = useState(initialAuth.relogUser);

  // Tandai reload normal saat user masih login
  useEffect(() => {
    if (!currentUser) return;
    const handlePageHide = () => {
      try {
        sessionStorage.setItem(CLEAN_RELOAD_KEY, '1');
      } catch {
        /* abaikan */
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [currentUser]);

  // 2. Navigasi Halaman Aktif diturunkan dari URL saat sudah login
  const currentPage = currentUser
    ? (PATH_TO_PAGE[location.pathname] || getSavedPage())
    : 'dashboard';

  const navigatePage = useCallback((page, options = {}) => {
    const targetPage = VALID_PAGES.has(page) ? page : 'dashboard';
    const targetPath = PAGE_PATHS[targetPage] || '/dashboard';
    if (location.pathname !== targetPath || location.hash) {
      navigate(targetPath, { replace: Boolean(options.replace) });
    }
  }, [location.hash, location.pathname, navigate]);

  // Sinkronkan URL dengan halaman aktif (termasuk /login & /relog saat belum login)
  useEffect(() => {
    if (!currentUser) {
      const authPath = relogUser ? '/relog' : '/login';
      if (location.pathname !== authPath) {
        navigate(authPath, { replace: true });
      }
      return;
    }
    const pageFromPath = PATH_TO_PAGE[location.pathname];
    if (pageFromPath) {
      if (location.hash) {
        navigate(pageFromPath, { replace: true });
      }
      return;
    }
    navigate(PAGE_PATHS[currentPage] || '/dashboard', { replace: true });
  }, [currentUser, relogUser, currentPage, location.pathname, location.hash, navigate]);

  // Simpan session pengguna ke localStorage & penanda tab aktif ke sessionStorage
  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem('esbe_current_user', JSON.stringify(currentUser));
        sessionStorage.setItem(SESSION_ACTIVE_KEY, 'true');
      } else if (!relogUser) {
        localStorage.removeItem('esbe_current_user');
        sessionStorage.removeItem(SESSION_ACTIVE_KEY);
      }
    } catch {
      /* abaikan jika storage non-aktif */
    }
  }, [currentUser, relogUser]);

  // Konfirmasi saat menutup tab/browser hanya ketika user sedang login (bukan di halaman login/relog)
  useEffect(() => {
    if (!currentUser || relogUser) return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [currentUser, relogUser]);

  // Simpan halaman aktif terakhir ke localStorage
  useEffect(() => {
    try {
      localStorage.setItem('esbe_current_page', currentPage);
    } catch {
      /* abaikan */
    }
  }, [currentPage]);

  // 3. Overlay login+sambutan tetap tampil selama transisi (hanya sesi baru, bukan reload)
  const [showAuth, setShowAuth] = useState(false);
  const [appRevealed, setAppRevealed] = useState(true);

  // 4. State Pencarian Global & Tanggal Aktif Dashboard
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState(() =>
    USE_MOCK ? '2026-11-20' : new Date().toLocaleDateString('sv-SE')
  );
  const [uploadInitialTrxId, setUploadInitialTrxId] = useState('');
  const [incomingCapture, setIncomingCapture] = useState(null);
  const captureInitRef = useRef(false);
  const lastCaptureIdRef = useRef(null);

  // Polling foto terbaru dari HP untuk membuka halaman Catat Pendapatan Non-Tunai.
  const pollGlobalCaptures = useCallback(async () => {
    if (USE_MOCK || !currentUser || !getStoredToken()) return;
    const res = await getRecentCaptures(1);
    const data = res?.data ?? res;
    const latest = Array.isArray(data?.captures) ? data.captures[0] : null;

    if (!captureInitRef.current) {
      captureInitRef.current = true;
      lastCaptureIdRef.current = latest?.id || null;
      return;
    }

    if (latest?.id && latest.id !== lastCaptureIdRef.current) {
      lastCaptureIdRef.current = latest.id;
      setIncomingCapture(latest);
      navigatePage('ocr');
    }
  }, [currentUser, navigatePage]);

  usePolling(pollGlobalCaptures, 2000, {
    enabled: Boolean(!USE_MOCK && currentUser && getStoredToken()),
    immediate: true,
  });

  // 4b. Transisi halaman: currentPage = tujuan (dipakai Navbar/localStorage),
  //     displayPage = halaman yang benar-benar dirender (berganti setelah animasi keluar)
  const [displayPage, setDisplayPage] = useState(currentPage);
  const [pageLeaving, setPageLeaving] = useState(false);
  const [pageEnter, setPageEnter] = useState(false);
  const hasUser = !!currentUser;

  useEffect(() => {
    if (currentPage === displayPage) {
      setPageLeaving(false);
      return undefined;
    }
    // Tanpa animasi saat login/logout (overlay masih tampil) atau reduced motion
    if (!hasUser || !appRevealed || prefersReducedMotion()) {
      setDisplayPage(currentPage);
      setPageLeaving(false);
      setPageEnter(false);
      return undefined;
    }
    setPageLeaving(true);
    const t = setTimeout(() => {
      setDisplayPage(currentPage);
      setPageLeaving(false);
      setPageEnter(true);
    }, PAGE_EXIT_MS);
    return () => clearTimeout(t);
  }, [currentPage, displayPage, hasUser, appRevealed]);

  const pageClass = pageLeaving
    ? 'page-leaving'
    : pageEnter && !PAGES_WITH_OWN_ENTER.has(displayPage)
      ? 'page-entering'
      : '';

  const handleAuthReveal = useCallback(() => setAppRevealed(true), []);
  const handleAuthDone = useCallback(() => setShowAuth(false), []);

  // 5. State Data Transaksi & Ringkasan Backend
  const [transactions, setTransactions] = useState(() => {
    if (!USE_MOCK) return [];
    try {
      const saved = localStorage.getItem('esbe_mock_transactions');
      return saved ? JSON.parse(saved) : INITIAL_MOCK_TRANSACTIONS;
    } catch {
      return INITIAL_MOCK_TRANSACTIONS;
    }
  });
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [recapSummary, setRecapSummary] = useState(null);
  const [activeSession, setActiveSession] = useState(null);
  const [closedSessionFolders, setClosedSessionFolders] = useState(() => {
    try {
      const saved = localStorage.getItem('esbe_closed_session_recaps');
      const parsed = saved ? JSON.parse(saved) : null;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      return USE_MOCK ? INITIAL_MOCK_CLOSED_SESSIONS : [];
    } catch {
      return USE_MOCK ? INITIAL_MOCK_CLOSED_SESSIONS : [];
    }
  });
  const [ownerNotifications, setOwnerNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const autoOpenedNotifRef = useRef(false);
  const [headerExportOpen, setHeaderExportOpen] = useState(false);

  const isOwner = currentUser?.role === 'Pemilik';

  const loadTransactions = useCallback(async () => {
    if (USE_MOCK || !currentUser || !getStoredToken()) return;
    try {
      const rows = await getAllTransactionsRequest();
      const cache = readProofCache();
      setTransactions(
        rows.map((row) => {
          const cached =
            cache[String(row.transaction_id)] ||
            cache[String(row.payment_proof_id)] ||
            '';
          const mapped = mapBackendTransactionToUi(row, cached);
          const cachedCat = getCategoryFromCache(row.transaction_id);
          if (cachedCat) mapped.category = cachedCat;
          return mapped;
        })
      );
    } catch (err) {
      if (err?.response?.status === 401) {
        setStoredToken(null);
        setCurrentUser(null);
      } else {
        console.error('Gagal memuat transaksi dari backend:', err);
      }
    }
  }, [currentUser]);

  const loadDashboardSummary = useCallback(async () => {
    if (USE_MOCK || !isOwner || !getStoredToken()) return;
    try {
      if (selectedDate) {
        const res = await getDashboardSummaryRequest(selectedDate);
        setDashboardSummary(res?.data || null);
        setRecapSummary(null);
      } else {
        const res = await getRecapRequest({ groupBy: 'date' });
        setRecapSummary(res?.data || null);
        setDashboardSummary(null);
      }
    } catch (err) {
      console.error('Gagal memuat ringkasan dashboard:', err);
    }
  }, [isOwner, selectedDate]);

  const loadActiveSession = useCallback(async () => {
    if (!currentUser) return;
    if (!USE_MOCK && !getStoredToken()) return;
    try {
      const res = await getActiveSessionRequest();
      const session = res?.data?.session ?? res?.session ?? null;
      setActiveSession(session);
    } catch (err) {
      if (err?.response?.status !== 401) {
        console.error('Gagal memuat sesi shift aktif:', err);
      }
    }
  }, [currentUser]);

  const loadOwnerNotifications = useCallback(async () => {
    if (!isOwner || !currentUser) return;
    if (USE_MOCK || !getStoredToken()) return;
    try {
      const res = await fetchOwnerNotificationsRequest();
      const list = res?.data?.notifications ?? [];
      setOwnerNotifications(list);
    } catch {
      // Abaikan error sementara saat polling notifikasi
    }
  }, [isOwner, currentUser]);

  const handleMarkNotificationsRead = useCallback(async (ids = []) => {
    setOwnerNotifications((prev) =>
      prev.map((n) => (ids.length === 0 || ids.includes(n.id) ? { ...n, is_read: true } : n)),
    );
    if (!USE_MOCK && getStoredToken()) {
      try {
        await markOwnerNotificationsReadRequest(ids);
      } catch {
        // Abaikan jika gagal sinkronisasi sementara
      }
    }
  }, []);

  const unreadNotifications = useMemo(
    () => ownerNotifications.filter((n) => !n.is_read),
    [ownerNotifications],
  );

  // Buka panel notifikasi otomatis selama 5 detik saat owner pertama kali membuka aplikasi
  useEffect(() => {
    if (!isOwner || !appRevealed || autoOpenedNotifRef.current) return undefined;
    if (unreadNotifications.length === 0) return undefined;

    autoOpenedNotifRef.current = true;
    const openTimer = setTimeout(() => setNotifOpen(true), 0);
    const closeTimer = setTimeout(() => setNotifOpen(false), 5000);
    return () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
    };
  }, [isOwner, appRevealed, unreadNotifications.length]);

  // Polling realtime untuk transaksi, ringkasan dashboard, dan sesi shift aktif
  const pollRealtimeDashboard = useCallback(async () => {
    await Promise.all([
      loadTransactions(),
      loadDashboardSummary(),
      loadActiveSession(),
      loadOwnerNotifications(),
    ]);
  }, [loadTransactions, loadDashboardSummary, loadActiveSession, loadOwnerNotifications]);

  usePolling(pollRealtimeDashboard, 3000, {
    enabled: Boolean(currentUser && (USE_MOCK || getStoredToken())),
    immediate: true,
  });

  // Handler Login: Pemilik dan Karyawan diarahkan langsung ke dashboard
  const handleLoginSuccess = (userData) => {
    setRelogUser(null);
    setCurrentUser(userData);
    const targetPage = 'dashboard';
    navigatePage(targetPage, { replace: true });
    // Aplikasi menunggu di belakang overlay sampai cross-fade
    setAppRevealed(false);
    setShowAuth(true);
    try {
      sessionStorage.setItem(SESSION_ACTIVE_KEY, 'true');
      localStorage.setItem('esbe_current_user', JSON.stringify(userData));
      localStorage.setItem('esbe_current_page', targetPage);
    } catch {
      /* abaikan */
    }
  };

  // Verifikasi sesi JWT saat aplikasi dimuat jika token tersimpan
  useEffect(() => {
    const token = getStoredToken();
    if (!token || !currentUser) return;
    let cancelled = false;
    getMeRequest()
      .then((res) => {
        if (cancelled || !res?.data?.user) return;
        const { id, username, role, full_name, fullname, fullName, name } = res.data.user;
        const mappedRole = mapRoleToUi(role);
        const displayName = full_name || fullname || fullName || name;
        setCurrentUser((prev) => (prev ? { ...prev, id, username, role: mappedRole, ...(displayName ? { name: displayName } : {}) } : prev));
      })
      .catch((err) => {
        if (!cancelled && err?.response?.status === 401) {
          setStoredToken(null);
          setCurrentUser(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Handler Logout
  const handleLogout = () => {
    setStoredToken(null);
    setRelogUser(null);
    setCurrentUser(null);
    setRelogUser(null);
    navigate('/', { replace: true });
    setSearchQuery('');
    setDashboardSummary(null);
    setRecapSummary(null);
    setActiveSession(null);
    captureInitRef.current = false;
    lastCaptureIdRef.current = null;
    autoOpenedNotifRef.current = false;
    if (!USE_MOCK) {
      setTransactions([]);
    }
    try {
      sessionStorage.removeItem(SESSION_ACTIVE_KEY);
      localStorage.removeItem('esbe_current_user');
      localStorage.removeItem('esbe_current_page');
    } catch {
      /* abaikan */
    }
  };

  const handleRelogSuccess = (userData) => {
    setRelogUser(null);
    setCurrentUser(userData);
    setAppRevealed(true);
    setShowAuth(false);
    try {
      sessionStorage.setItem(SESSION_ACTIVE_KEY, 'true');
      localStorage.setItem('esbe_current_user', JSON.stringify(userData));
    } catch {
      /* abaikan */
    }
  };

  const handleCancelRelog = () => {
    setStoredToken(null);
    setRelogUser(null);
    try {
      sessionStorage.removeItem(SESSION_ACTIVE_KEY);
      localStorage.removeItem('esbe_current_user');
      localStorage.removeItem('esbe_current_page');
    } catch {
      /* abaikan */
    }
  };

  // Handler Simpan Transaksi Baru (tunai ke /transactions/cash, non-tunai ke /transactions)
  const handleSaveTransaction = async (newTrxData) => {
    if (USE_MOCK) {
      const newTrx = {
        id: `TRX-${String(transactions.length + 1).padStart(3, '0')}`,
        shift: currentUser?.shift || newTrxData.shift || 'pagi',
        ...newTrxData
      };
      const updated = [newTrx, ...transactions];
      setTransactions(updated);
      localStorage.setItem('esbe_mock_transactions', JSON.stringify(updated));
      return newTrx;
    }

    const paymentMethod = String(newTrxData.paymentMethod || 'tunai').toLowerCase();
    const shift = String(newTrxData.shift || currentUser?.shift || 'pagi').toLowerCase();
    const primaryCategory = String(newTrxData.category || '').split(',')[0].trim();
    const categoryId = CATEGORY_ID_BY_NAME[primaryCategory] ?? CATEGORY_ID_BY_NAME[newTrxData.category];
    const trxTime = newTrxData.time ? String(newTrxData.time).slice(0, 5) : undefined;
    const idempotencyKey =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `esbe-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    try {
      let res;
      if (paymentMethod === 'tunai' && !newTrxData.paymentProofId) {
        const cashPayload = {
          title: newTrxData.title,
          transaction_type: newTrxData.type || 'pemasukan',
          amount: Math.round(Number(newTrxData.amount)),
          shift,
          ...(categoryId ? { category_id: categoryId } : {}),
          ...(newTrxData.date ? { transaction_date: newTrxData.date } : {}),
          ...(trxTime ? { transaction_time: trxTime } : {}),
          ...(newTrxData.notes ? { notes: newTrxData.notes } : {}),
          idempotency_key: idempotencyKey,
        };
        res = await createCashTransactionRequest(cashPayload);
      } else {
        let paymentProofId = newTrxData.paymentProofId ?? null;
        if (!paymentProofId && newTrxData.proofFile) {
          const extractRes = await extractTransactionProofRequest(newTrxData.proofFile, {
            shift,
            paymentMethod,
          });
          paymentProofId =
            extractRes?.data?.proof?.proof_id ??
            extractRes?.data?.draft?.payment_proof_id ??
            null;
        }

        const confirmPayload = {
          title: newTrxData.title,
          transaction_type: newTrxData.type || 'pemasukan',
          amount: Math.round(Number(newTrxData.amount)),
          shift,
          payment_method: paymentMethod,
          ...(categoryId ? { category_id: categoryId } : {}),
          ...(newTrxData.date ? { transaction_date: newTrxData.date } : {}),
          ...(trxTime ? { transaction_time: trxTime } : {}),
          ...(newTrxData.notes ? { notes: newTrxData.notes } : {}),
          ...(newTrxData.referenceId ? { external_trx_id: String(newTrxData.referenceId).trim() } : {}),
          ...(paymentProofId ? { payment_proof_id: Number(paymentProofId) } : {}),
          is_manual_input: !paymentProofId || Boolean(newTrxData.isManualInput),
          is_duplicate: Boolean(newTrxData.isDuplicate),
          ...(Array.isArray(newTrxData.duplicateMatches) && newTrxData.duplicateMatches.length > 0
            ? { duplicate_matches: newTrxData.duplicateMatches }
            : {}),
          idempotency_key: idempotencyKey,
        };
        res = await createTransactionRequest(confirmPayload);
      }

      const savedRow = res?.data?.transaction || res?.transaction;
      if (savedRow) {
        if (newTrxData.proofUrl) {
          saveProofToCache(savedRow.transaction_id, newTrxData.proofUrl);
          if (savedRow.payment_proof_id) {
            saveProofToCache(savedRow.payment_proof_id, newTrxData.proofUrl);
          }
        }
        const mapped = mapBackendTransactionToUi(savedRow, newTrxData.proofUrl || '');
        if (newTrxData.category) {
          saveCategoryToCache(savedRow.transaction_id, newTrxData.category);
          mapped.category = newTrxData.category;
        }
        setTransactions((prev) => {
          const withoutDup = prev.filter((t) => t.id !== mapped.id);
          return [mapped, ...withoutDup];
        });
        loadDashboardSummary();
        return mapped;
      }

      await loadTransactions();
      loadDashboardSummary();
      return null;
    } catch (err) {
      throw new Error(extractBackendErrorMessage(err, 'Gagal menyimpan transaksi ke server.'), {
        cause: err,
      });
    }
  };

  // Handler Update / Lampirkan Bukti
  const handleUpdateProof = (trxId, proofUrl) => {
    const target = transactions.find((t) => t.id === trxId);
    if (!USE_MOCK && target) {
      saveProofToCache(target.transactionId || trxId, proofUrl);
    }
    const updated = transactions.map((t) =>
      t.id === trxId ? { ...t, proofUrl, hasProof: Boolean(proofUrl || t.paymentProofId) } : t
    );
    setTransactions(updated);
    if (USE_MOCK) {
      localStorage.setItem('esbe_mock_transactions', JSON.stringify(updated));
    }
  };

  // Handler Setujui Transaksi Perlu Ditinjau (Hanya Pemilik -> PATCH /transactions/:id)
  const handleApproveTransaction = async (trx) => {
    if (USE_MOCK) {
      const updated = transactions.map((t) =>
        t.id === trx.id ? { ...t, isDuplicate: false, status: 'terkonfirmasi' } : t
      );
      setTransactions(updated);
      localStorage.setItem('esbe_mock_transactions', JSON.stringify(updated));
      return;
    }

    const numericId = trx?.transactionId ?? trx?.id;
    try {
      await updateTransactionRequest(numericId, {
        transaction_status: 'terkonfirmasi',
        is_duplicate: false,
      });
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === trx.id ? { ...t, isDuplicate: false, status: 'terkonfirmasi' } : t
        )
      );
      loadDashboardSummary();
    } catch (err) {
      alert(extractBackendErrorMessage(err, 'Gagal menyetujui transaksi.'));
    }
  };

  const handleUpdateTransaction = async (id, updatedData) => {
    if (USE_MOCK) {
      const updated = transactions.map((t) => (t.id === id ? { ...t, ...updatedData } : t));
      setTransactions(updated);
      localStorage.setItem('esbe_mock_transactions', JSON.stringify(updated));
      return updated.find((t) => t.id === id);
    }

    const target = transactions.find((t) => t.id === id);
    const rawId = target?.transactionId ?? id;
    const numericId = Number(String(rawId).replace(/^TRX-/i, '')) || rawId;
    const primaryCategory = String(updatedData.category || '').split(',')[0].trim();
    const categoryId = CATEGORY_ID_BY_NAME[primaryCategory] ?? CATEGORY_ID_BY_NAME[updatedData.category];
    const trxTime = updatedData.time ? String(updatedData.time).slice(0, 5) : undefined;

    const patchPayload = {
      title: updatedData.title,
      transaction_type: updatedData.type || 'pemasukan',
      amount: Math.round(Number(updatedData.amount)),
      ...(categoryId ? { category_id: categoryId } : {}),
      ...(updatedData.date ? { transaction_date: updatedData.date } : {}),
      ...(trxTime ? { transaction_time: trxTime } : {}),
      notes: updatedData.notes ?? '',
    };

    const res = await updateTransactionRequest(numericId, patchPayload);
    const savedRow = res?.data?.transaction || res?.transaction;
    if (updatedData.category) {
      saveCategoryToCache(savedRow?.transaction_id ?? numericId, updatedData.category);
    }
    setTransactions((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        if (savedRow) {
          const mapped = mapBackendTransactionToUi(savedRow, t.proofUrl || '');
          if (updatedData.category) mapped.category = updatedData.category;
          return mapped;
        }
        return { ...t, ...updatedData };
      }),
    );
    loadDashboardSummary();
    return savedRow;
  };

  // Handler Hapus Transaksi (DELETE /transactions/:id)
  const handleDeleteTransaction = async (id) => {
    if (USE_MOCK) {
      if (confirm('Yakin ingin menghapus transaksi ini dari riwayat?')) {
        const updated = transactions.filter((t) => t.id !== id);
        setTransactions(updated);
        localStorage.setItem('esbe_mock_transactions', JSON.stringify(updated));
      }
      return;
    }

    const target = transactions.find((t) => t.id === id);
    const rawId = target?.transactionId ?? id;
    const numericId = Number(String(rawId).replace(/^TRX-/i, '')) || rawId;
    try {
      await deleteTransactionRequest(numericId);
      setTransactions((prev) => prev.filter((t) => t.id !== id));
      loadDashboardSummary();
    } catch (err) {
      alert(extractBackendErrorMessage(err, 'Gagal menghapus transaksi dari server.'));
    }
  };

  const handleCloseSession = useCallback(async (recapPayload) => {
    try {
      await closeSessionRequest();
    } catch {
      // Abaikan bila sesi backend sudah tertutup sebelumnya
    }
    setActiveSession(null);
    if (recapPayload) {
      const closedIds = new Set((recapPayload.transactions || []).map((t) => t.id).filter(Boolean));
      if (closedIds.size > 0) {
        setTransactions((prev) => prev.filter((t) => !closedIds.has(t.id)));
      }
      setClosedSessionFolders((prev) => {
        const next = [recapPayload, ...prev];
        try {
          localStorage.setItem('esbe_closed_session_recaps', JSON.stringify(next));
        } catch {
          // Abaikan bila storage penuh
        }
        return next;
      });
    }
  }, []);

  const handleStartNewSession = useCallback(async (shift) => {
    const res = await startSessionRequest({ shift, forceNew: true });
    const session = res?.data?.session ?? res?.session ?? null;
    setActiveSession(session);
    if (session?.shift) {
      setCurrentUser((prev) => (prev ? { ...prev, shift: session.shift } : prev));
    }
    return session;
  }, []);

  // Handler Reset Data Contoh (Hanya aktif di mode mock)
  const handleResetMockData = () => {
    if (confirm('Kembalikan data ke riwayat contoh awal?')) {
      setTransactions(INITIAL_MOCK_TRANSACTIONS);
      setClosedSessionFolders(INITIAL_MOCK_CLOSED_SESSIONS);
      localStorage.setItem('esbe_mock_transactions', JSON.stringify(INITIAL_MOCK_TRANSACTIONS));
      localStorage.setItem('esbe_closed_session_recaps', JSON.stringify(INITIAL_MOCK_CLOSED_SESSIONS));
    }
  };

  const closedTxIds = useMemo(() => {
    const ids = new Set();
    for (const folder of closedSessionFolders) {
      for (const trx of folder.transactions || []) {
        if (trx?.id != null) ids.add(trx.id);
      }
    }
    return ids;
  }, [closedSessionFolders]);

  const activeTransactions = useMemo(
    () => transactions.filter((t) => !closedTxIds.has(t.id)),
    [transactions, closedTxIds],
  );

  // Kalkulasi statistik kas untuk sayap Header Owner (selaras dengan tanggal aktif Dashboard)
  const ownerStats = useMemo(() => {
    const today = new Date().toLocaleDateString('sv-SE');
    let dateLabel = 'hari ini';
    if (!selectedDate) {
      dateLabel = 'semua tanggal';
    } else if (selectedDate !== today) {
      try {
        dateLabel = new Date(selectedDate + 'T00:00:00').toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        });
      } catch {
        dateLabel = selectedDate;
      }
    }

    if (!USE_MOCK && selectedDate && dashboardSummary?.date === selectedDate) {
      const s = dashboardSummary.total_hari_ini || {};
      return {
        totalBersih: Number(s.total || 0),
        trxCount: Number(s.transaction_count || 0),
        dateLabel,
        masuk: Number(s.pemasukan || 0),
        keluar: Number(s.pengeluaran || 0),
      };
    }

    if (!USE_MOCK && !selectedDate && recapSummary?.summary) {
      const s = recapSummary.summary;
      return {
        totalBersih: Number(s.grand_total || 0),
        trxCount: Number(s.transaction_count || 0),
        dateLabel,
        masuk: Number(s.total_pemasukan || 0),
        keluar: Number(s.total_pengeluaran || 0),
      };
    }

    const activeList = selectedDate
      ? transactions.filter((t) => t.date === selectedDate)
      : transactions;
    const masuk = activeList.filter((t) => t.type === 'pemasukan').reduce((s, x) => s + Number(x.amount || 0), 0);
    const keluar = activeList.filter((t) => t.type === 'pengeluaran').reduce((s, x) => s + Number(x.amount || 0), 0);
    return {
      totalBersih: masuk - keluar,
      trxCount: activeList.length,
      dateLabel,
      masuk,
      keluar
    };
  }, [transactions, selectedDate, dashboardSummary, recapSummary]);

  // Handler Ekspor Rekap Kas CSV untuk Owner
  const handleExportCSV = async () => {
    let exportList = transactions;
    if (!USE_MOCK && getStoredToken()) {
      try {
        const rows = await getAllTransactionsRequest();
        if (Array.isArray(rows) && rows.length > 0) {
          exportList = rows.map((row) => mapBackendTransactionToUi(row));
        }
      } catch {
        /* gunakan state transactions yang sudah ter-load bila gagal refresh */
      }
    }

    if (!exportList.length) {
      alert('Belum ada transaksi untuk diekspor.');
      return;
    }
    const today = new Date().toLocaleDateString('sv-SE');
    const headers = [
      'ID Transaksi',
      'Tanggal',
      'Waktu',
      'Keterangan',
      'Kategori',
      'Shift',
      'Metode Pembayaran',
      'Jenis Kas',
      'Nominal (Rp)',
      'Catatan',
      'Bukti Nota'
    ];
    const rows = exportList.map((t) => [
      t.id,
      t.date,
      t.time || '-',
      `"${(t.title || '').replace(/"/g, '""')}"`,
      `"${(t.category || '').replace(/"/g, '""')}"`,
      t.shift,
      t.paymentMethod,
      t.type,
      t.amount,
      `"${(t.notes || '').replace(/"/g, '""')}"`,
      (t.proofUrl || t.hasProof || t.paymentProofId) ? 'Ada Bukti' : 'Tanpa Nota'
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `rekap_kas_esbe_${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const navigateToPage = useCallback((page, opts) => {
    if (page === 'upload' && opts?.transactionId) {
      setUploadInitialTrxId(opts.transactionId);
    }
    navigatePage(page);
  }, [navigatePage]);

  return (
    <>
      <TopLoadingBar trigger={currentPage} />
      {currentUser && (
        <div
          className={`app-shell min-h-screen bg-[var(--surface-app)] text-[var(--text-main)] flex flex-col lg:flex-row gap-4 lg:gap-6 p-3 pb-24 lg:p-6 font-sans ${appRevealed ? 'is-revealed' : ''}`}
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-[var(--royal-900)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[var(--text-inverse)] focus:shadow-[var(--shadow-popover-md)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--amber-400)]"
          >
            Lewati ke konten utama
          </a>

          {/* Auto-hide scrollbar: pasang listener scroll sekali untuk seluruh halaman */}
          <Scrollbar />

          {/* SIDEBAR NAVIGASI (Sticky full vertical on desktop) */}
          <Navbar
            currentPage={currentPage}
            onPageChange={navigatePage}
            role={currentUser.role}
            onLogout={handleLogout}
          />

          {/* KOLOM KANAN: TOPBAR & MAIN CONTENT */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* TOPBAR FLOATING DENGAN SEARCH & USER INFO */}
            <Header
              currentUser={currentUser}
              onLogout={handleLogout}
              onOpenAccountSettings={() => navigatePage('settings')}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              onAddTransaction={() => navigatePage('form')}
              ownerStats={ownerStats}
              onExportCSV={() => setHeaderExportOpen(true)}
              unreadCount={isOwner ? unreadNotifications.length : 0}
              onNotificationsClick={() => {
                if (isOwner) setNotifOpen((prev) => !prev);
              }}
              className="-mt-3 mb-4 lg:-mt-6 lg:mb-6"
            />

            {/* NOTIFIKASI TUTUP SESI UNTUK OWNER */}
            {isOwner && unreadNotifications.length > 0 && (
              <div
                role="status"
                aria-live="polite"
                className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--royal-200)] bg-[var(--royal-50)] px-4 py-3 text-sm text-[var(--text-main)] shadow-sm"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--royal-600)] text-[var(--text-inverse)]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text-main)]">
                      {unreadNotifications[0].shift === 'siang' ? 'Shift Siang' : 'Shift Pagi'} ({unreadNotifications[0].trx_date}) telah usai
                    </p>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      Ditutup oleh {unreadNotifications[0].employee_name || 'Karyawan'} · Pendapatan bersih{' '}
                      <strong className="font-semibold text-[var(--royal-700)]">
                        Rp {Number(unreadNotifications[0].net_cash || 0).toLocaleString('id-ID')}
                      </strong>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleMarkNotificationsRead([unreadNotifications[0].id]);
                      navigateToPage('history');
                    }}
                    className="cursor-pointer rounded-xl bg-[var(--royal-600)] px-3 py-1.5 text-xs font-semibold text-[var(--text-inverse)] transition hover:bg-[var(--royal-700)]"
                  >
                    Lihat Rekap
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMarkNotificationsRead([unreadNotifications[0].id])}
                    aria-label="Tutup notifikasi"
                    className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-main)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* MAIN CONTENT AREA */}
            <main
              id="main-content"
              tabIndex={-1}
              style={{ '--page-exit-ms': `${PAGE_EXIT_MS}ms` }}
              className={`flex-1 space-y-5 outline-none ${pageClass}`}
            >

              {/* RENDER HALAMAN SESUAI TAB AKTIF */}
              {displayPage === 'dashboard' && (
                <DashboardPage
                  transactions={activeTransactions}
                  dashboardSummary={isOwner ? dashboardSummary : null}
                  activeSession={activeSession}
                  currentUser={currentUser}
                  searchQuery={searchQuery}
                  selectedDate={selectedDate}
                  onDateChange={setSelectedDate}
                  onNavigate={navigateToPage}
                />
              )}

              {displayPage === 'form' && !isOwner && (
                <TransactionFormPage
                  currentShift={currentUser?.shift}
                  transactions={activeTransactions}
                  onSaveTransaction={handleSaveTransaction}
                  onUpdateTransaction={handleUpdateTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                  onNavigateToHistory={() => navigatePage('history')}
                />
              )}

              {displayPage === 'ocr' && !isOwner && (
                <OcrConfirmationPage
                  key={incomingCapture?.id ?? 'new'}
                  initialCapture={incomingCapture}
                  transactions={activeTransactions}
                  currentShift={activeSession?.shift || currentUser.shift}
                  isShiftActive={Boolean(activeSession)}
                  onConfirmTransaction={async (data) => {
                    await handleSaveTransaction(data);
                    setIncomingCapture(null);
                  }}
                  onUpdateTransaction={handleUpdateTransaction}
                  onDeleteTransaction={handleDeleteTransaction}
                  onCancel={() => {
                    setIncomingCapture(null);
                    navigatePage('form');
                  }}
                />
              )}

              {displayPage === 'history' && (
                <HistoryPage
                  transactions={transactions}
                  userRole={currentUser.role}
                  closedSessionFolders={closedSessionFolders}
                  onDeleteTransaction={handleDeleteTransaction}
                  onApproveTransaction={handleApproveTransaction}
                  onResetMockData={USE_MOCK ? handleResetMockData : undefined}
                  onNavigateToForm={isOwner ? undefined : () => navigatePage('form')}
                />
              )}

              {displayPage === 'close-session' && !isOwner && (
                <CloseSessionPage
                  currentUser={currentUser}
                  activeSession={activeSession}
                  transactions={activeTransactions}
                  onCloseSession={handleCloseSession}
                  onStartNewSession={handleStartNewSession}
                  onLogout={handleLogout}
                  onNavigateToForm={isOwner ? undefined : () => navigatePage('form')}
                  onNavigateToHistory={() => navigatePage('history')}
                />
              )}

              {/* HALAMAN MANAJEMEN PENGGUNA (HANYA UNTUK PEMILIK) */}
              {displayPage === 'users' && isOwner && (
                <UserManagementPage currentUser={currentUser} />
              )}

              {/* HALAMAN SETTING AKUN (SEMUA AKUN KECUALI BACKUP OWNER YANG TERKUNCI) */}
              {displayPage === 'settings' && (
                <AccountSettingsPage
                  currentUser={currentUser}
                  onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
                />
              )}

              {/* Proteksi bila owner mencoba mengakses halaman khusus karyawan via URL/state */}
              {(displayPage === 'form' || displayPage === 'ocr') && isOwner && (
                <div className={`${card} space-y-3 px-6 py-16 text-center`}>
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--cash-out-light)] text-[var(--cash-out)]">
                    <span aria-hidden="true" className="text-lg font-bold">!</span>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-main)]">Akses Ditolak</h2>
                  <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
                    Halaman ini hanya dapat diakses oleh Karyawan / Kasir.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigatePage('dashboard')}
                    className={`${btnPrimary} mx-auto`}
                  >
                    Kembali ke Dashboard
                  </button>
                </div>
              )}

              {/* Proteksi bila non-owner mencoba mengakses via URL/state */}
              {displayPage === 'users' && !isOwner && (
                <div className={`${card} space-y-3 px-6 py-16 text-center`}>
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--cash-out-light)] text-[var(--cash-out)]">
                    <span aria-hidden="true" className="text-lg font-bold">!</span>
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--text-main)]">Akses Ditolak</h2>
                  <p className="mx-auto max-w-md text-sm text-[var(--text-muted)]">
                    Halaman manajemen akun dan pengguna hanya dapat diakses oleh Pemilik Toko (Owner).
                  </p>
                  <button
                    type="button"
                    onClick={() => navigatePage('form')}
                    className={`${btnPrimary} mx-auto`}
                  >
                    Kembali ke Pencatatan
                  </button>
                </div>
              )}
            </main>
          </div>
        </div>
      )}

      {/* MODAL EKSPOR DATA DARI HEADER */}
      <ExportModal
        open={headerExportOpen}
        onClose={() => setHeaderExportOpen(false)}
        transactions={transactions}
        viewRows={activeTransactions}
        viewDetail="Transaksi aktif"
        viewSlug="rekap-kas-esbe"
        defaultDay={selectedDate || new Date().toLocaleDateString('sv-SE')}
      />

      {/* MODAL NOTIFIKASI OWNER */}
      {isOwner && (
        <AnimatedModal
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          backdropClassName="fixed inset-0 z-50 flex items-start justify-end bg-transparent p-4 pt-20"
          backdropAnimClass="modal-backdrop-clear"
          panelAnimClass="modal-panel-drop"
          panelClassName="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)]"
          ariaLabel="Notifikasi owner"
        >
            <div className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[var(--royal-600)]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[var(--text-main)]">Notifikasi Tutup Sesi</h2>
              </div>
              <div className="flex items-center gap-2">
                {ownerNotifications.length > 0 && (
                  <button
                    type="button"
                    disabled={unreadNotifications.length === 0}
                    onClick={() => handleMarkNotificationsRead([])}
                    className="cursor-pointer text-xs font-medium text-[var(--royal-600)] hover:underline disabled:cursor-default disabled:text-[var(--text-muted)] disabled:no-underline"
                  >
                    Lihat semua
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Tutup panel notifikasi"
                  className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="max-h-96 divide-y divide-[var(--border-default)] overflow-y-auto">
              {ownerNotifications.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  Belum ada notifikasi untuk saat ini.
                </p>
              ) : (
                <>
                  {ownerNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-start justify-between gap-3 px-4 py-3 text-xs ${
                      n.is_read ? 'bg-[var(--surface-card)]' : 'bg-[var(--royal-50)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="font-semibold text-[var(--text-main)]">
                        {n.shift === 'siang' ? 'Shift Siang' : 'Shift Pagi'} ({n.trx_date}) telah usai
                      </p>
                      <p className="text-[var(--text-muted)]">
                        Kasir: {n.employee_name || 'Karyawan'} · {n.transaction_count} transaksi
                      </p>
                      <p className="font-semibold text-[var(--royal-700)] tabular-nums">
                        Pendapatan bersih: Rp {Number(n.net_cash || 0).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!n.is_read) handleMarkNotificationsRead([n.id]);
                        setNotifOpen(false);
                        navigateToPage('history');
                      }}
                      className="shrink-0 cursor-pointer rounded-lg border border-[color:var(--royal-200)] bg-[var(--surface-card)] px-2.5 py-1 font-medium text-[var(--royal-600)] hover:bg-[var(--royal-50)]"
                    >
                      Lihat
                    </button>
                  </div>
                ))}
                </>
              )}
            </div>
        </AnimatedModal>
      )}

      {/* RELOG: tampil saat sesi sebelumnya tertutup mendadak tanpa logout */}
      {!currentUser && relogUser && (
        <RelogPage
          relogUser={relogUser}
          onRelogSuccess={handleRelogSuccess}
          onSwitchAccount={handleCancelRelog}
        />
      )}

      {/* LOGIN + SAMBUTAN: satu komponen, tetap mounted sampai cross-fade selesai.
          Jangan pindahkan posisinya di JSX agar tidak ter-remount. */}
      {((!currentUser && !relogUser) || showAuth) && (
        <LoginPage
          onLoginSuccess={handleLoginSuccess}
          onReveal={handleAuthReveal}
          onDone={handleAuthDone}
        />
      )}
    </>
  );
}

// Penjaga route /kamera: jika camera_token belum ada, arahkan ke /pair-info
function RequireCameraToken({ children }) {
  if (!getCameraToken()) {
    return <Navigate to="/pair-info" replace />;
  }
  return children;
}

const CATEGORY_CACHE_KEY = 'esbe_category_cache';

function saveCategoryToCache(id, category) {
  if (!id || !category) return;
  try {
    const raw = localStorage.getItem(CATEGORY_CACHE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[String(id)] = category;
    localStorage.setItem(CATEGORY_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Abaikan bila storage penuh
  }
}

function getCategoryFromCache(id) {
  if (!id) return '';
  try {
    const raw = localStorage.getItem(CATEGORY_CACHE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return map[String(id)] || '';
  } catch {
    return '';
  }
}

export default function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/pair" element={<PairPage />} />
        <Route
          path="/kamera"
          element={
            <RequireCameraToken>
              <CameraPage />
            </RequireCameraToken>
          }
        />
        <Route path="/pair-info" element={<PairInfoPage />} />
        <Route path="/preview-kamera" element={<CameraPage previewMode />} />
        <Route path="*" element={<MainApp />} />
      </Routes>
    </Suspense>
  );
}

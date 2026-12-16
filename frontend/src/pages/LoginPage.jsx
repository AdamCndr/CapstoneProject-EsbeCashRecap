import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Eye,
  EyeOff,
  ShieldCheck,
  Store,
  User,
  WifiOff,
} from 'lucide-react';
import { motion, Notice } from '../lib/ui';
import { usePageReveal } from '../lib/motion';
import ShiftSwitch from '../components/ui/ShiftSwitch';
import { loginRequest, setStoredToken, startSessionRequest } from '../services/api';
import GridSpinner from '../components/GridSpinner';

const EXIT_MS = 450; // login memudar keluar
const PAUSE_MS = 250; // jeda kosong sebelum greeting
const HOLD_MS = 1900; // lama greeting tampil
const FADE_MS = 700; // cross-fade ke aplikasi (sinkron dengan CSS)
const AFTERNOON_HOUR = 14; // batas default shift pagi/siang
const SHIFTS = [
  { id: 'pagi', label: 'Shift pagi', hours: 'Sebelum 14.00' },
  { id: 'siang', label: 'Shift siang', hours: 'Mulai 14.00' },
];
const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';

const GREETING_CSS = `
.welcome-title {
  margin: 0;
  color: var(--text-inverse);
  font-size: clamp(2.5rem, 8vw, 4.5rem);
  font-weight: 600;
  line-height: 1.15;
  letter-spacing: -0.02em;
  animation: welcome-rise 700ms var(--ease-out) 100ms both;
}
.welcome-name {
  margin: 14px 0 0;
  color: var(--royal-100);
  font-size: clamp(1.15rem, 3.6vw, 1.6rem);
  font-weight: 500;
  line-height: 1.4;
  animation: welcome-rise 700ms var(--ease-out) 220ms both;
}
@keyframes welcome-rise {
  from { opacity: 0; transform: translateY(14px); }
}
@media (prefers-reduced-motion: reduce) {
  .welcome-title, .welcome-name {
    animation-delay: 0s !important;
    animation-duration: 0.01ms !important;
  }
}
`;

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';

// Input & tombol mengikuti gaya LoginPage.tsx (tinggi 44/48px, radius 8/12px)
const inputBase =
  'w-full min-h-12 rounded-lg border border-[var(--border-default)] bg-white px-3.5 py-2.5 text-base sm:text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] transition-all focus:border-[var(--royal-500)] focus:ring-1 focus:ring-[var(--royal-500)] focus:outline-none';

const labelClass = 'text-[13px] font-medium text-[var(--text-main)]';

const primaryBtn = `relative flex w-full min-h-12 items-center justify-center gap-2 rounded-lg bg-[var(--royal-500)] px-4 py-3 text-[15px] font-semibold text-[var(--text-inverse)] shadow-sm transition-all hover:bg-[var(--royal-700)] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const secondaryBtn = `flex w-full min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border-default)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-main)] transition-all hover:bg-[var(--surface-hover)] ${focusRing}`;

const subscribeOnlineStatus = (callback) => {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};

export default function LoginPage({ onLoginSuccess, onReveal, onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [detectedUser, setDetectedUser] = useState(null);

  const [selectedShift, setSelectedShift] = useState(() =>
    new Date().getHours() >= AFTERNOON_HOUR ? 'siang' : 'pagi'
  );
  const { reveal } = usePageReveal();

  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true
  );

  // Fase: login -> exit -> greet -> out
  const [phase, setPhase] = useState('login');
  const [pending, setPending] = useState(null);
  const cb = useRef({ onLoginSuccess, onReveal, onDone });
  cb.current = { onLoginSuccess, onReveal, onDone };

  const startTransition = (user) => {
    if (phase !== 'login') return;
    setPending(user);
    setPhase('exit');
  };

  useEffect(() => {
    if (phase === 'login') return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const k = reduced ? 0.15 : 1;
    const timers = [];

    if (phase === 'exit') {
      timers.push(setTimeout(() => setPhase('greet'), (EXIT_MS + PAUSE_MS) * k));
    } else if (phase === 'greet') {
      timers.push(
        setTimeout(() => {
          cb.current.onLoginSuccess(pending); // set session + aplikasi siap di belakang
          setPhase('out');
        }, HOLD_MS * k)
      );
    } else if (phase === 'out') {
      timers.push(setTimeout(() => cb.current.onReveal?.(), 30));
      timers.push(setTimeout(() => cb.current.onDone?.(), FADE_MS * k));
    }
    return () => timers.forEach(clearTimeout);
  }, [phase, pending]);

  // Kunci scroll body selama greeting
  useEffect(() => {
    if (phase === 'login') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [phase]);

  // Shift aktif saat ini berdasarkan jam lokal
  const activeShift = new Date().getHours() >= AFTERNOON_HOUR ? 'siang' : 'pagi';

  // Submit: validasi kredensial ke backend /auth/login
  const handleCheckCredentials = async (e) => {
    e.preventDefault();
    if (phase !== 'login' || isSubmitting) return;
    setError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password.trim()) {
      setError('Masukkan nama/username dan password');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginRequest(cleanUser, password);
      const { accessToken, user } = res.data;
      setStoredToken(accessToken);

      const userRole = user.role === 'owner' ? 'Pemilik' : 'Karyawan';
      const displayName = user.full_name || user.fullName || user.name || user.username;
      const userData = { id: user.id, username: user.username, name: displayName, role: userRole };

      if (userRole === 'Pemilik') {
        startTransition({ ...userData, shift: null });
      } else {
        setDetectedUser(userData); // kartu shift menggantikan form
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        'Gagal login. Periksa koneksi backend atau kredensial Anda.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmShift = (e) => {
    e.preventDefault();
    if (!detectedUser) return;
    startSessionRequest({ shift: selectedShift }).catch(() => { });
    startTransition({ ...detectedUser, shift: selectedShift });
  };

  const handleQuickFill = (u, p) => {
    setUsername(u);
    setPassword(p);
    setShowPassword(false);
    setError('');
    setDetectedUser(null);
  };

  const chipClass = `inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] ${motion} ${focusRing}`;

  return (
    <main
      className={`fixed inset-0 z-[100] overflow-hidden text-[var(--text-inverse)] transition-[opacity,transform,filter] duration-700 ${EASE} ${phase === 'out' ? 'pointer-events-none scale-105 opacity-0 blur-[8px]' : ''
        }`}
      style={{ background: 'var(--grad-hero) center / cover no-repeat' }}
    >
      <style>{GREETING_CSS}</style>

      <div className="absolute inset-0 overflow-y-auto">
        {(phase === 'login' || phase === 'exit') && (
          <div
            className={`grid min-h-full w-full grid-cols-1 transition-[opacity,transform,filter] duration-[450ms] lg:grid-cols-2 ${EASE} ${phase === 'exit' ? 'pointer-events-none -translate-y-3 scale-[0.98] opacity-0 blur-[3px]' : ''
              }`}
          >
            {/* KIRI: panel brand */}
            <div
              className="relative flex min-h-0 flex-col justify-between overflow-hidden p-5 pt-[max(1.25rem,env(safe-area-inset-top,0px))] sm:min-h-[360px] sm:p-8 lg:p-14"
              style={reveal(0)}
            >
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="inline-flex min-h-11 items-center gap-3">
                  <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--glass-border)] bg-[var(--glass-strong)]">
                    <Store size={22} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-lg font-extrabold leading-none tracking-tight sm:text-xl">
                      Esbe Cash Recap
                    </span>
                    <span className="mt-1 truncate text-[11px] font-medium text-[var(--royal-100)]">
                      Fotocopy Esbe Lampu Merah
                    </span>
                  </div>
                </div>
                <span
                  role="status"
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${isOnline
                      ? 'border-[var(--glass-border)] bg-[var(--glass-strong)] text-white'
                      : 'border-[var(--amber-300)] bg-[var(--amber-50)] text-[var(--amber-700)]'
                    }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${isOnline ? 'bg-emerald-400' : 'bg-[var(--amber-600)]'}`}
                    aria-hidden="true"
                  />
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>

              <div className="relative z-10 my-auto w-full max-w-md py-5 sm:py-10">
                <h2 className="text-lg font-semibold leading-tight sm:text-2xl">Catat kas tiap shift</h2>
                <p className="mt-2 text-[14px] leading-relaxed text-[var(--royal-100)] sm:text-[15px]">
                  Rekap kas harian dan verifikasi struk shift lebih cepat dengan OCR.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-strong)] p-3">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
                      <ShieldCheck size={15} aria-hidden="true" />
                      Owner
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-[var(--royal-100)]">
                      Pantau rekap kas, riwayat transaksi, dan kelola akun toko.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-strong)] p-3">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
                      <User size={15} aria-hidden="true" />
                      Karyawan
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-[var(--royal-100)]">
                      Buka shift, catat kas harian, scan struk OCR, dan tutup kas.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-6" role="group" aria-label="Pilih shift">
                  {SHIFTS.map((shift) => {
                    const active = shift.id === selectedShift;
                    return (
                      <button
                        key={shift.id}
                        type="button"
                        onClick={() => setSelectedShift(shift.id)}
                        aria-pressed={active}
                        className={`rounded-lg border px-3 py-2.5 text-left transition-all ${focusRing} ${active
                          ? 'border-white bg-white text-[var(--royal-700)] shadow-sm'
                          : 'border-[var(--glass-border)] text-[var(--royal-100)] hover:bg-[var(--glass-strong)]'
                          }`}
                      >
                        <span className="block text-sm font-semibold">{shift.label}</span>
                        <span className="block text-xs">{shift.hours}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* KANAN: panel autentikasi */}
            <div className="flex flex-col items-center justify-center bg-white px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom,0px))] text-[var(--text-main)] sm:p-10 lg:p-14">
              <div className="w-full max-w-[440px] py-2 sm:py-6" style={reveal(1)}>
                <div className="mb-6">
                  <h1 className="text-[28px] font-semibold text-[var(--text-main)]">
                    {detectedUser ? 'Pilih shift' : 'Masuk'}
                  </h1>
                  <p className="mt-1 text-[14px] leading-[22px] text-[var(--text-muted-alt)]">
                    {detectedUser
                      ? 'Pencatatan kas dimulai setelah shift dipilih.'
                      : 'Gunakan akun dari pemilik toko.'}
                  </p>
                </div>

                {detectedUser ? (
                  /* Kartu shift (menggantikan form, seperti kartu "sudah masuk" di TSX) */
                  <div className="space-y-4 rounded-lg border border-[var(--border-default)] bg-[var(--surface-muted)] p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--amber-50)] text-[var(--amber-700)]">
                        <User size={20} strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs text-[var(--text-muted)]">Karyawan terdeteksi</p>
                        <h2 className="truncate text-base font-semibold text-[var(--text-main)]">
                          {detectedUser.name}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--royal-100)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--royal-700)]">
                          <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
                          Peran: {detectedUser.role}
                        </span>
                      </div>
                    </div>

                    <form onSubmit={handleConfirmShift} className="space-y-4">
                      <ShiftSwitch name="login-shift" value={selectedShift} onChange={setSelectedShift} />

                      <div className="space-y-2.5 pt-1">
                        <button type="submit" className={primaryBtn}>
                          Mulai shift {selectedShift === 'pagi' ? 'pagi' : 'siang'}
                          <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDetectedUser(null);
                            setPassword('');
                            setShowPassword(false);
                          }}
                          className={secondaryBtn}
                        >
                          <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
                          Ganti akun
                        </button>
                      </div>
                    </form>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleCheckCredentials} noValidate className="flex flex-col gap-3.5">
                      {!isOnline && (
                        <p role="status" className="flex items-center gap-2 rounded-lg bg-[var(--amber-50)] px-3 py-2.5 text-[13px] font-medium text-[var(--amber-700)]">
                          <WifiOff size={16} aria-hidden="true" />
                          Tidak ada koneksi. Periksa jaringan sebelum masuk.
                        </p>
                      )}
                      {error && <Notice kind="error">{error}</Notice>}

                      <div className="flex flex-col gap-1">
                        <label htmlFor="username" className={labelClass}>
                          Nama atau username
                        </label>
                        <input
                          id="username"
                          type="text"
                          required
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value);
                            setDetectedUser(null);
                          }}
                          placeholder="Nama, nama lengkap, atau username"
                          className={inputBase}
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor="password" className={labelClass}>
                          Password
                        </label>
                        <div className="relative flex items-center">
                          <input
                            id="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyUp={(e) => setCapsLock(e.getModifierState?.('CapsLock') ?? false)}
                            onBlur={() => setCapsLock(false)}
                            placeholder="Masukkan password"
                            className={`${inputBase} pr-12`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                            aria-pressed={showPassword}
                            className={`absolute right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] ${focusRing}`}
                          >
                            {showPassword ? (
                              <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
                            ) : (
                              <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {capsLock && (
                        <p role="status" className="text-xs font-medium text-[var(--amber-700)]">Caps Lock aktif</p>
                      )}

                      <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className={`${primaryBtn} mt-1`}>
                        {isSubmitting ? (
                          <GridSpinner size="sm" label="Memproses" />
                        ) : (
                          <>
                            Masuk
                            <ArrowRight size={18} strokeWidth={2} aria-hidden="true" />
                          </>
                        )}
                      </button>

                      <div className="flex flex-col items-center gap-1 text-center">
                        <a
                          href="/preview-kamera"
                          className={`inline-flex min-h-11 items-center justify-center gap-1.5 text-[13px] font-semibold text-[var(--royal-700)] hover:underline ${focusRing}`}
                        >
                          <Camera size={15} aria-hidden="true" />
                          Preview kamera
                        </a>
                        <p className="text-[12px] text-[var(--text-muted)]">
                          Cek posisi kamera sebelum mulai shift.
                        </p>
                      </div>

                      <p className="text-center text-[12px] text-[var(--text-muted)]">
                        Lupa password atau kendala akun? Hubungi Owner / Admin toko.
                      </p>

                      {import.meta.env.DEV && (
                        <>
                          <div className="relative flex items-center py-1">
                            <div className="flex-grow border-t border-[var(--border-default)]" />
                            <span className="mx-3 shrink text-[12px] text-[var(--text-muted)]">atau coba akun contoh</span>
                            <div className="flex-grow border-t border-[var(--border-default)]" />
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickFill('owner', 'owner123')}
                              aria-label="Isi cepat akun Pemilik: owner / owner123"
                              className={chipClass}
                            >
                              <ShieldCheck size={13} className="text-[var(--royal-700)]" aria-hidden="true" />
                              owner
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickFill('employee', 'employee123')}
                              aria-label="Isi cepat akun Karyawan: employee / employee123"
                              className={chipClass}
                            >
                              <User size={13} className="text-[var(--amber-600)]" aria-hidden="true" />
                              employee
                            </button>
                          </div>
                        </>
                      )}
                    </form>

                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {(phase === 'greet' || phase === 'out') && (
          <div className="flex min-h-full p-4 sm:p-8">
            <div className="relative m-auto w-full max-w-[90vw] text-center">
              <h1 className="welcome-title">Selamat datang</h1>
              <p className="welcome-name">{pending?.name || pending?.username}</p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
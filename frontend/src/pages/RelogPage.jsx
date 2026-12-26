import { useState } from 'react';
import { Input } from '../components/ui';
import { AlertTriangle, ArrowLeft, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';
import { Notice } from '../lib/ui';
import { loginRequest, mapRoleToUi, setStoredToken, startSessionRequest } from '../services/api';
import GridSpinner from '../components/GridSpinner';

const AFTERNOON_HOUR = 14;

function getCurrentShiftWib() {
  const wibHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  return wibHour >= AFTERNOON_HOUR ? 'siang' : 'pagi';
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';

const inputBase =
  'w-full min-h-12 rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] py-2.5 pr-12 pl-11 text-base sm:text-[14px] text-[var(--text-main)] placeholder:text-[var(--text-muted)] transition-all hover:border-[var(--border-strong)] focus:border-[var(--royal-500)] focus:bg-white focus:ring-4 focus:ring-[var(--royal-100)] focus:outline-none';

const primaryBtn = `relative flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--royal-700)] px-4 py-3 text-[15px] font-semibold text-[var(--text-inverse)] shadow-[0_12px_24px_-12px_var(--royal-700)] transition-all duration-200 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_16px_28px_-12px_var(--royal-700)] enabled:hover:brightness-110 enabled:active:translate-y-0 enabled:active:scale-[0.99] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const secondaryBtn = `flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-main)] transition-all hover:bg-[var(--surface-hover)] ${focusRing}`;

export default function RelogPage({ relogUser, onRelogSuccess, onSwitchAccount }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const lastUsername = relogUser?.username || relogUser?.name || '';
  const displayName = relogUser?.name || relogUser?.username || 'Pengguna';
  const displayRole = relogUser?.role || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');

    if (!lastUsername) {
      setError('Data akun sebelumnya tidak ditemukan. Silakan login ulang.');
      return;
    }

    if (!password.trim()) {
      setError('Masukkan password untuk melanjutkan sesi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginRequest(lastUsername, password);
      const { accessToken, user } = res.data;
      setStoredToken(accessToken);

      const userRole = mapRoleToUi(user.role);
      const resolvedName = user.full_name || user.fullName || user.name || user.username;
      const userData = {
        id: user.id,
        username: user.username,
        name: resolvedName,
        role: userRole,
      };

      if (userRole === 'Pemilik') {
        onRelogSuccess({ ...userData, shift: null });
      } else {
        const currentShift = relogUser?.shift || getCurrentShiftWib();
        await startSessionRequest({ shift: currentShift });
        onRelogSuccess({ ...userData, shift: currentShift });
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        'Gagal verifikasi password. Periksa kembali password atau koneksi backend Anda.';
      setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4 sm:p-6"
      style={{ background: 'var(--grad-hero)' }}
    >
      <div className="w-full max-w-[440px] rounded-3xl bg-white p-6 text-[var(--text-main)] shadow-2xl sm:p-8">
        <div className="mb-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-[var(--amber-50)] px-3 py-1 text-xs font-semibold text-[var(--amber-700)]">
            <AlertTriangle size={14} aria-hidden="true" />
            Sesi Terputus
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-main)] sm:text-3xl">
            Relog Akun
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted-alt)]">
            Sesi sebelumnya tidak ditutup dengan benar (misalnya browser tertutup tiba-tiba, mati listrik, atau tab ditutup tanpa logout).
          </p>
        </div>

        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[var(--royal-700)] shadow-xs">
            <User size={20} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs text-[var(--text-muted)]">Akun terakhir login</p>
            <h2 className="truncate text-base font-semibold text-[var(--text-main)]">
              {displayName}
            </h2>
            {relogUser?.username && (
              <p className="truncate text-xs font-medium text-[var(--text-muted-alt)]">
                @{relogUser.username}
              </p>
            )}
            {displayRole && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--royal-100)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--royal-700)]">
                <ShieldCheck size={13} strokeWidth={2} aria-hidden="true" />
                Peran: {displayRole}
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {error && <Notice kind="error">{error}</Notice>}

          <div className="flex flex-col gap-1">
            <label htmlFor="relog-password" className="mb-1 text-sm font-medium">
              Password
            </label>
            <div className="group relative flex items-center">
              <Lock
                size={18}
                strokeWidth={1.75}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 text-[var(--text-muted)] transition-colors group-focus-within:text-[var(--royal-700)]"
              />
              <Input
                id="relog-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={(e) => setCapsLock(e.getModifierState?.('CapsLock') ?? false)}
                onBlur={() => setCapsLock(false)}
                placeholder="Masukkan password untuk melanjutkan sesi"
                className={inputBase}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                aria-pressed={showPassword}
                className={`absolute right-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)] ${focusRing}`}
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
            <p role="status" className="text-xs font-medium text-[var(--amber-700)]">
              Caps Lock aktif
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
            className={`${primaryBtn} mt-1`}
          >
            {isSubmitting ? <GridSpinner size="sm" label="Memverifikasi" /> : 'Lanjutkan Sesi'}
          </button>

          <button
            type="button"
            onClick={onSwitchAccount}
            className={secondaryBtn}
          >
            <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
            Ganti akun / Kembali ke halaman login
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[var(--text-muted)]">
          © {new Date().getFullYear()} Fotocopy Esbe Lampu Merah
        </p>
      </div>
    </main>
  );
}

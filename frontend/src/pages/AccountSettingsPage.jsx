import { useEffect, useState } from 'react';
import { Input } from '../components/ui';
import {
  AtSign,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lightbulb,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
  X
} from 'lucide-react';
import { ABSOLUTE_OWNER, userService } from '../services/userService';
import { useTimedMessage } from '../hooks/useTimedMessage';
import { useTiltSurface } from '../hooks/useTiltSurface';
import { useMouseGlow } from '../hooks/useMouseGlow';
import { usePageReveal } from '../lib/motion';
import { field, iconBtn, Notice } from '../lib/ui';
import { ico } from '../lib/uiData';
import OrbField, { OrbStyle } from '../components/ui/HeroOrbs';
import { useOrbParallax } from '../hooks/useOrbEffects';

const ACCOUNT_ORBS = [
  { className: '-bottom-36 -left-36 h-[24rem] w-[24rem]', fillClass: 'bg-white/10', depth: 0.5, drift: 'a', dur: 30, phase: 4, delay: 0 },
  { className: '-top-28 -right-24 h-80 w-80', fillClass: 'bg-white/[0.07]', depth: 0.7, drift: 'b', dur: 34, phase: 10, delay: 120 },
  { className: 'top-1/3 left-1/3 h-52 w-52', fillClass: 'bg-[rgba(147,197,253,0.10)]', depth: 0.85, drift: 'c', dur: 28, phase: 7, delay: 220 },
];

// ── Token gaya: disalin dari TransactionFormPage / DashboardPage agar tampilan identik ──
const ICON_HOVER =
  'transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transition-none';
const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';
// Kartu kaca di hero: sama persis dengan metrik Dashboard.
const glassCard =
  'rounded-2xl bg-[var(--glass-subtle)] border border-[var(--glass-border)] backdrop-blur-xl shadow-[var(--shadow-glass-card)] p-3 sm:p-4';

// ── Glow field (sama dengan form transaksi) ─────────────────────────────────────────
const GLOW_CSS = `
.glow-pill{position:relative;isolation:isolate;border-radius:var(--pr,.75rem)}
@property --gr{syntax:'<length>';inherits:false;initial-value:150px}
.glow-pill::before,.glow-pill::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity 220ms ease}
.glow-pill::before{z-index:-1;background:radial-gradient(90px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%);filter:blur(7px)}
.glow-pill::after{--gr:150px;z-index:2;padding:1px;transition:opacity 220ms ease,padding 300ms ease,--gr 1200ms cubic-bezier(.3,.7,.3,1);background:radial-gradient(var(--gr) circle at var(--gx,50%) var(--gy,50%),var(--royal-500) calc(var(--gr)*.4),color-mix(in srgb,var(--royal-400) 45%,transparent) calc(var(--gr)*.62),transparent calc(var(--gr)*.8));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
.glow-pill:hover::before{opacity:.55}
.glow-pill:hover::after{opacity:1}
.glow-field:focus-within::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6);padding:2px}
.glow-field :is(input,textarea,select):not([type=hidden]):focus{border:1px solid transparent!important;box-shadow:none!important;outline:none!important}
.glow-pill :is(input,textarea,select):not([type=hidden]){display:block}
@media (max-width:639px){.glow-pill :is(input,textarea):not([type=hidden]){font-size:13px}}
@supports (-webkit-touch-callout:none){@media (max-width:639px){.glow-pill :is(input,textarea):not([type=hidden]){font-size:16px}}}
.glow-pill :is(input,textarea,select):not([type=hidden]){background-color:var(--surface-card)!important;border-radius:var(--pr,.75rem)!important}
.glow-pill :is(input,textarea,select):not([type=hidden]):not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
@media (hover:none){.glow-pill::before,.glow-pill:not(.glow-field:focus-within)::after{display:none}}
@media (prefers-reduced-motion:reduce){.glow-pill::before,.glow-pill::after{transition:none}}
`;

function trackGlow(e) {
  const el = e.currentTarget;
  if (el.matches('.glow-field:focus-within')) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--gx', `${e.clientX - r.left}px`);
  el.style.setProperty('--gy', `${e.clientY - r.top}px`);
}

function pressGlow(e) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  el.style.setProperty('--gx', `${x}px`);
  el.style.setProperty('--gy', `${y}px`);
  el.style.setProperty(
    '--gd',
    `${Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))}px`
  );
}

// Pembungkus field: label ikut berwarna saat field fokus; error muncul dengan transisi tinggi halus.
function Field({ htmlFor, text, hint, error, errorText, errorId, children, className = '' }) {
  return (
    <div className={`group/field ${className}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className="mb-0 text-xs sm:text-sm font-medium text-[var(--text-main)] transition-colors duration-200 group-focus-within/field:text-[var(--royal-600)] motion-reduce:transition-none"
        >
          {text}
        </label>
      </div>
      <div
        style={{ '--pr': '0.75rem' }}
        onMouseMove={trackGlow}
        onPointerDown={pressGlow}
        className={`glow-pill glow-field transition-shadow duration-300 motion-reduce:transition-none ${error ? 'ring-2 ring-[color:var(--cash-out)]' : 'ring-0 ring-transparent'
          }`}
      >
        {children}
      </div>
      {hint && <p className="mt-1.5 text-xs text-[var(--text-muted)]">{hint}</p>}
      {errorText && (
        <div
          className={`grid transition-[grid-template-rows,opacity] duration-300 ${EASE} motion-reduce:transition-none ${error ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            }`}
        >
          <div className="overflow-hidden">
            <p id={errorId} role="alert" className="pt-1.5 text-xs font-medium text-[var(--cash-out)]">
              {errorText}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// Header kartu: sama dengan CardHeader di Dashboard & form transaksi.
function CardHeader({ title, hint, right }) {
  return (
    <div className="mb-4 sm:mb-5 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-[11rem] flex-1">
        <h2 className="text-base sm:text-lg leading-snug font-semibold text-[var(--text-main)]">{title}</h2>
        {hint && <p className="mt-1 text-xs sm:text-sm leading-snug text-[var(--text-muted)]">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

// Judul kelompok di dalam formulir: ikon dalam tile + garis tipis (tanpa dot).
function SectionLabel({ icon: Icon, children }) {
  return (
    <div className="mb-3 flex items-center gap-2.5 sm:mb-4">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--royal-50)] text-[var(--royal-600)]">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
      <h3 className="text-sm font-semibold text-[var(--text-main)]">{children}</h3>
      <span aria-hidden="true" className="h-px flex-1 bg-[var(--border-default)]" />
    </div>
  );
}

// Daftar tips: tiap butir memakai ikon sendiri, bukan bullet bulat.
const strong = 'font-medium text-[var(--text-main)]';
const TIPS = [
  {
    icon: User,
    body: (
      <>
        Gunakan <strong className={strong}>nama lengkap</strong> yang jelas agar mudah dikenali di riwayat transaksi.
      </>
    )
  },
  {
    icon: AtSign,
    body: (
      <>
        Pilih <strong className={strong}>username</strong> unik (huruf kecil, angka, titik, <code className="font-mono">_</code>, atau{' '}
        <code className="font-mono">-</code>) minimal 3 karakter.
      </>
    )
  },
  {
    icon: KeyRound,
    body: (
      <>
        Buat <strong className={strong}>password baru</strong> minimal 6 karakter dengan kombinasi huruf dan angka, dan kosongkan jika
        tidak ingin menggantinya.
      </>
    )
  },
  {
    icon: ShieldAlert,
    warn: true,
    body: (
      <>
        Akun <strong className={strong}>Backup Owner</strong> (<code className="font-mono">owner</code>) terkunci permanen demi
        keamanan sistem.
      </>
    )
  }
];

// ── Tombol simpan dengan efek bintang (sama dengan form transaksi) ──────────────────
const SPARKLE_CSS = `
.sparkle-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px 22px;
  background: var(--royal-600);
  color: var(--text-inverse);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  border: 2px solid var(--royal-600);
  border-radius: 12px;
  box-shadow: 0 0 0 transparent;
  cursor: pointer;
  outline: none;
  transition: all 0.3s ease-in-out;
}
.sparkle-btn:hover {
  background: transparent;
  color: var(--royal-600);
  box-shadow: 0 0 25px color-mix(in srgb, var(--royal-600) 45%, transparent);
}
.sparkle-btn:active { transform: scale(0.97); }
.sparkle-btn:disabled,
.sparkle-btn:disabled:hover {
  background: var(--surface-muted);
  border-color: var(--border-default);
  color: var(--text-muted);
  box-shadow: none;
  cursor: not-allowed;
}
.sparkle-btn:disabled:active { transform: none; }
.sparkle-btn:disabled .sp { display: none; }
.sparkle-btn:focus-visible { box-shadow: 0 0 0 3px var(--royal-300); }
.sparkle-btn .sp {
  position: absolute;
  height: auto;
  opacity: 0;
  filter: drop-shadow(0 0 0 var(--royal-400));
  z-index: -5;
  pointer-events: none;
}
.sparkle-btn .sp svg { display: block; width: 100%; height: auto; }
.sparkle-btn .sp path { fill: var(--royal-400); }
.sparkle-btn:hover .sp { opacity: 1; z-index: 2; filter: drop-shadow(0 0 10px var(--royal-400)); }

.sparkle-btn .sp-1 { top: 20%; left: 20%; width: 25px; transition: all 1s cubic-bezier(0.05, 0.83, 0.43, 0.96); }
.sparkle-btn .sp-2 { top: 45%; left: 45%; width: 15px; transition: all 1s cubic-bezier(0, 0.4, 0, 1.01); }
.sparkle-btn .sp-3 { top: 40%; left: 40%; width: 5px;  transition: all 1s cubic-bezier(0, 0.4, 0, 1.01); }
.sparkle-btn .sp-4 { top: 20%; left: 40%; width: 8px;  transition: all 0.8s cubic-bezier(0, 0.4, 0, 1.01); }
.sparkle-btn .sp-5 { top: 25%; left: 45%; width: 15px; transition: all 0.6s cubic-bezier(0, 0.4, 0, 1.01); }
.sparkle-btn .sp-6 { top: 5%;  left: 50%; width: 5px;  transition: all 0.8s ease; }

.sparkle-btn:hover .sp-1 { top: -80%; left: -30%; }
.sparkle-btn:hover .sp-2 { top: -25%; left: 10%; }
.sparkle-btn:hover .sp-3 { top: 55%;  left: 25%; }
.sparkle-btn:hover .sp-4 { top: 30%;  left: 80%; }
.sparkle-btn:hover .sp-5 { top: 25%;  left: 115%; }
.sparkle-btn:hover .sp-6 { top: 5%;   left: 60%; }

@media (prefers-reduced-motion: reduce) {
  .sparkle-btn, .sparkle-btn .sp { transition: none; }
  .sparkle-btn .sp { display: none; }
}
`;

const STAR_PATH =
  'M392.05 0c-20.9,210.08 -184.06,378.41 -392.05,407.78 207.96,29.37 371.12,197.68 392.05,407.74 20.93,-210.06 184.09,-378.37 392.05,-407.74 -207.98,-29.38 -371.16,-197.69 -392.06,-407.78z';

function SparkleSaveButton({ saved, saving = false, locked = false, block = false }) {
  return (
    <>
      <style>{SPARKLE_CSS}</style>
      <button
        type="submit"
        form="account-form"
        disabled={saving || locked}
        className={`group sparkle-btn shrink-0${block ? ' w-full' : ''}${saving ? ' opacity-70 cursor-wait' : ''}`}
      >
        <span className="grid place-items-center">
          <span
            className={`col-start-1 row-start-1 inline-flex items-center gap-2 transition-all duration-300 ${EASE} motion-reduce:transition-none ${saved ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
              }`}
          >
            {locked ? (
              <Lock {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
            ) : (
              <Check {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
            )}
            {locked ? 'Akun terkunci' : saving ? 'Menyimpan...' : 'Simpan perubahan'}
          </span>
          <span
            aria-hidden={!saved}
            className={`col-start-1 row-start-1 inline-flex items-center gap-2 transition-all duration-300 ${EASE} motion-reduce:transition-none ${saved ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
              }`}
          >
            <CheckCircle2 {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
            Tersimpan
          </span>
        </span>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <span key={n} aria-hidden="true" className={`sp sp-${n}`}>
            <svg viewBox="0 0 784.11 815.53">
              <path d={STAR_PATH} />
            </svg>
          </span>
        ))}
      </button>
    </>
  );
}

export default function AccountSettingsPage({ currentUser, onUserUpdated }) {
  const isBackupOwner = Boolean(
    currentUser?.isAbsolute || currentUser?.username === ABSOLUTE_OWNER.username
  );

  const [name, setName] = useState(currentUser?.name || '');
  const [username, setUsername] = useState(currentUser?.username || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState({}); // { name, username, password } → pesan error per kolom
  const formUserKey = `${currentUser?.id}|${currentUser?.name}|${currentUser?.username}`;
  const [prevUserKey, setPrevUserKey] = useState(formUserKey);
  if (formUserKey !== prevUserKey) {
    setPrevUserKey(formUserKey);
    setName(currentUser?.name || '');
    setUsername(currentUser?.username || '');
    setPassword('');
    setErrors({});
  }
  const orbParallax = useOrbParallax();

  const {
    message: feedback,
    showMessage: showFeedback,
    clearMessage: clearFeedback
  } = useTimedMessage({ type: '', message: '' }, 5000);
  const { reveal } = usePageReveal();

  // Efek hero yang sama dengan Dashboard: glow mengikuti mouse + aksen tilt pada kartu kaca.
  const {
    ref: heroGlowRef,
    onMouseMove: heroGlowMove,
    onMouseLeave: heroGlowLeave,
  } = useMouseGlow({ size: 420, opacity: 0.12 });
  const {
    ref: tiltNameRef,
    onMouseMove: tiltNameMove,
    onMouseLeave: tiltNameLeave,
  } = useTiltSurface({ enabled: true });
  const {
    ref: tiltRoleRef,
    onMouseMove: tiltRoleMove,
    onMouseLeave: tiltRoleLeave,
  } = useTiltSurface({ enabled: true });
  const {
    ref: tiltStatusRef,
    onMouseMove: tiltStatusMove,
    onMouseLeave: tiltStatusLeave,
  } = useTiltSurface({ enabled: true });

  // Status "Tersimpan" pada tombol hilang sendiri setelah sebentar
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(false), 2200);
    return () => clearTimeout(t);
  }, [saved]);

  const bind = (key, setter) => (e) => {
    setter(e.target.value);
    setErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    if (isBackupOwner) {
      showFeedback({ type: 'error', message: 'Akun Backup Owner tidak dapat diedit sama sekali.' });
      return;
    }

    const trimmedName = name.trim();
    const normalizedUsername = username.trim().toLowerCase();

    const nextErrors = {};
    if (!trimmedName) {
      nextErrors.name = 'Nama lengkap wajib diisi.';
    }
    if (!normalizedUsername || normalizedUsername.length < 3) {
      nextErrors.username = 'Username minimal 3 karakter.';
    } else if (!/^[a-z0-9._-]+$/.test(normalizedUsername)) {
      nextErrors.username =
        'Username hanya boleh berisi huruf kecil, angka, titik, garis bawah (_), atau strip (-).';
    }
    if (password && password.length < 6) {
      nextErrors.password = 'Password baru minimal 6 karakter.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showFeedback({ type: 'error', message: 'Lengkapi data akun dengan benar' });
      return;
    }

    const payload = {
      name: trimmedName,
      username: normalizedUsername
    };
    if (password) {
      payload.password = password;
    }

    setSubmitting(true);
    try {
      const updated = await userService.updateMyAccount(currentUser, payload);
      setPassword('');
      setErrors({});
      setSaved(true);
      showFeedback({ type: 'success', message: 'Pengaturan akun berhasil diperbarui.' });
      onUserUpdated?.(updated);
    } catch (err) {
      showFeedback({
        type: 'error',
        message: err?.message || 'Gagal memperbarui pengaturan akun.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const roleLabel = currentUser?.role || 'Karyawan';
  const displayName = currentUser?.name || currentUser?.username || '-';
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?';

  return (
    <div className="space-y-3 sm:space-y-5">
      <style>{GLOW_CSS}</style>
      <OrbStyle />

      {/* HERO SECTION */}
      <section
        ref={heroGlowRef}
        onMouseMove={(e) => {
          heroGlowMove(e);
          orbParallax.onMouseMove(e);
        }}
        onMouseLeave={(e) => {
          heroGlowLeave(e);
          orbParallax.onMouseLeave(e);
        }}
        className="relative overflow-hidden rounded-[22px] p-4 sm:p-5 text-[var(--text-inverse)] shadow-[var(--shadow-royal-hero)] lg:p-6"
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        aria-label="Setting akun"
      >
        <OrbField orbs={ACCOUNT_ORBS} register={orbParallax.register} />
        {/* Aksen: cincin konsentris (garis tipis) di pojok kanan atas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-44 -right-36 h-[32rem] w-[32rem] rounded-full border border-[var(--glass-line)]"
        >
          <div className="absolute inset-12 rounded-full border border-[var(--glass-line)]" />
          <div className="absolute inset-24 rounded-full border border-[var(--glass-line)]" />
          <div className="absolute inset-36 rounded-full border border-[var(--glass-line)]" />
        </div>
        <div aria-hidden="true" className="hero-glow pointer-events-none absolute inset-0 rounded-[22px]" />

        <div className="relative grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_42rem] xl:items-stretch">
          {/* Kiri: judul halaman */}
          <div className="relative z-10 flex min-w-0 flex-col gap-4 sm:gap-6">
            <div className="flex flex-1 flex-col justify-center gap-3 sm:gap-4">
              <span
                aria-hidden="true"
                className="grid h-12 w-12 place-items-center rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] text-lg font-semibold tracking-tight shadow-[var(--shadow-glass-card)] backdrop-blur-xl sm:h-14 sm:w-14 sm:text-xl"
              >
                {initials}
              </span>
              <div>
                <h1 className="text-2xl leading-[1.15] font-semibold tracking-tight sm:text-4xl lg:text-5xl xl:text-6xl">
                  Setting Akun
                </h1>
                <p className="mt-2 max-w-md text-xs leading-snug text-[color:var(--glass-text-soft)] sm:text-sm lg:text-base">
                  Kelola identitas dan keamanan akun Anda.
                </p>
              </div>
            </div>
          </div>

          {/* Kanan: tiga kartu kaca dalam satu baris */}
          <div className="relative grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
            {/* Pemilik akun */}
            <div
              ref={tiltNameRef}
              onMouseMove={tiltNameMove}
              onMouseLeave={tiltNameLeave}
              className={`group ${glassCard} col-span-2 flex flex-col sm:col-span-1`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <User className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Pemilik akun
              </p>
              <p className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight break-words">
                {displayName}
              </p>
              <p className="mt-auto pt-3 text-xs text-[color:var(--glass-text-soft)] break-all">
                @{currentUser?.username || '-'}
              </p>
            </div>

            {/* Peran */}
            <div
              ref={tiltRoleRef}
              onMouseMove={tiltRoleMove}
              onMouseLeave={tiltRoleLeave}
              className={`group ${glassCard} flex flex-col`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <ShieldCheck className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Peran
              </p>
              <p className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight break-words">{roleLabel}</p>
              <p className="mt-auto pt-3 text-xs text-[color:var(--glass-text-soft)]">Hak akses akun</p>
            </div>

            {/* Status */}
            <div
              ref={tiltStatusRef}
              onMouseMove={tiltStatusMove}
              onMouseLeave={tiltStatusLeave}
              className={`group ${glassCard} flex flex-col`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Lock className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Status
              </p>
              <p className="mt-2 text-xl sm:text-2xl font-semibold tracking-tight">
                {isBackupOwner ? 'Terkunci' : 'Aktif'}
              </p>
              <p
                className={`mt-auto flex items-center gap-1.5 pt-3 text-xs ${isBackupOwner ? 'font-medium text-[var(--text-inverse)]' : 'text-[color:var(--glass-text-soft)]'
                  }`}
              >
                {isBackupOwner ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                {isBackupOwner ? 'Tidak dapat diedit' : 'Dapat diperbarui'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FEEDBACK NOTIFICATION */}
      {feedback.message && (
        <Notice kind={feedback.type === 'success' ? 'success' : 'error'}>
          <span className="min-w-0 flex-1 font-medium">{feedback.message}</span>
          <button
            type="button"
            onClick={clearFeedback}
            className={`group ${iconBtn}`}
            aria-label="Tutup notifikasi"
          >
            <X {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
          </button>
        </Notice>
      )}

      {/* BACKUP OWNER LOCKED BANNER */}
      {isBackupOwner && (
        <section
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--cash-out-light)] p-4 text-[var(--amber-700)]"
          style={reveal(1)}
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--surface-card)] shadow-sm">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 self-center">
            <p className="text-sm font-semibold">Akun Backup Owner terkunci permanen</p>
            <p className="mt-0.5 text-xs sm:text-sm">
              Akun Backup Owner (<code className="font-mono">owner</code>) tidak dapat diedit sama
              sekali demi keamanan sistem.
            </p>
          </div>
        </section>
      )}

      {/* FORMULIR AKUN + TIPS KANAN */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-start">
        <section className="card lg:col-span-2" style={reveal(2)}>
          <CardHeader
            title="Data akun"
            hint="Ubah nama lengkap, username, atau password akun Anda."
            right={
              <div className="hidden sm:block">
                <SparkleSaveButton saved={saved} saving={submitting} locked={isBackupOwner} />
              </div>
            }
          />

          <form id="account-form" onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-5">
            <div>
              <SectionLabel icon={User}>Profil</SectionLabel>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  htmlFor="account-fullname"
                  text="Nama lengkap"
                  error={!!errors.name}
                  errorText={errors.name}
                  errorId="account-fullname-error"
                >
                  <Input
                    id="account-fullname"
                    type="text"
                    value={name}
                    onChange={bind('name', setName)}
                    disabled={isBackupOwner || submitting}
                    placeholder="Masukkan nama lengkap"
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? 'account-fullname-error' : undefined}
                    className={`${field} disabled:cursor-not-allowed disabled:opacity-60`}
                  />
                </Field>

                <Field
                  htmlFor="account-username"
                  text="Username"
                  hint="Minimal 3 karakter. Huruf kecil, angka, titik (.), garis bawah (_), atau strip (-)."
                  error={!!errors.username}
                  errorText={errors.username}
                  errorId="account-username-error"
                >
                  <Input
                    id="account-username"
                    type="text"
                    value={username}
                    onChange={bind('username', setUsername)}
                    disabled={isBackupOwner || submitting}
                    placeholder="contoh: kasir.pagi"
                    autoComplete="username"
                    aria-invalid={!!errors.username}
                    aria-describedby={errors.username ? 'account-username-error' : undefined}
                    className={`${field} disabled:cursor-not-allowed disabled:opacity-60`}
                  />
                </Field>
              </div>
            </div>

            {(isBackupOwner || currentUser?.role === 'Pemilik') && (
              <div>
                <SectionLabel icon={Mail}>Notifikasi</SectionLabel>
                <Field
                  htmlFor="account-owner-email"
                  text="Email notifikasi owner"
                  hint="Notifikasi otomatis dikirim ke email ini setiap kali karyawan menutup sesi shift."
                >
                  <Input
                    id="account-owner-email"
                    type="email"
                    value="hamidizzudinalfitroh04@gmail.com"
                    readOnly
                    disabled
                    className={`${field} disabled:cursor-not-allowed disabled:opacity-75`}
                  />
                </Field>
              </div>
            )}

            <div>
              <SectionLabel icon={KeyRound}>Keamanan</SectionLabel>
              <Field
                htmlFor="account-password"
                text="Password baru"
                hint={isBackupOwner ? undefined : 'Minimal 6 karakter jika diisi.'}
                error={!!errors.password}
                errorText={errors.password}
                errorId="account-password-error"
              >
                <div className="relative">
                  <Input
                    id="account-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={bind('password', setPassword)}
                    disabled={isBackupOwner || submitting}
                    placeholder={
                      isBackupOwner ? 'Terkunci' : 'Kosongkan jika tidak ingin mengubah password'
                    }
                    autoComplete="new-password"
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'account-password-error' : undefined}
                    style={{ paddingRight: '2.75rem' }}
                    className={`${field} disabled:cursor-not-allowed disabled:opacity-60`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isBackupOwner || submitting}
                    className={`group absolute right-2.5 top-1/2 z-10 -translate-y-1/2 cursor-pointer rounded-md p-1 text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] disabled:cursor-not-allowed disabled:opacity-45 ${focusRing}`}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? (
                      <EyeOff className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                    ) : (
                      <Eye className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </Field>
            </div>

            {/* Tombol simpan untuk layar kecil */}
            <div className="sm:hidden">
              <SparkleSaveButton saved={saved} saving={submitting} locked={isBackupOwner} block />
            </div>
          </form>
        </section>

        {/* CARD KANAN: TIPS AKUN */}
        <aside className="card lg:col-span-1 lg:sticky lg:top-4" style={reveal(3)}>
          <CardHeader
            title="Tips akun"
            hint="Panduan menjaga keamanan dan kenyamanan akun Anda."
            right={
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-[var(--accent-soft,rgba(37,99,235,0.1))] text-[var(--accent,var(--royal-700))]">
                <Lightbulb className="h-4 w-4" aria-hidden="true" />
              </span>
            }
          />
          <ul className="space-y-2.5 text-xs leading-relaxed text-[var(--text-muted)] sm:text-sm">
            {TIPS.map(({ icon: Icon, body, warn }, idx) => (
              <li
                key={idx}
                className="group flex items-start gap-3 rounded-xl bg-[var(--surface-muted)] p-3 transition-colors duration-200 motion-reduce:transition-none"
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg shadow-sm ${warn
                    ? 'bg-[var(--cash-out-light)] text-[var(--amber-700)]'
                    : 'bg-[var(--surface-card)] text-[var(--royal-600)]'
                    }`}
                >
                  <Icon className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                </span>
                <span className="min-w-0 pt-0.5">{body}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
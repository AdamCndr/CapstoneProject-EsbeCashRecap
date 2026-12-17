/* eslint-disable react-hooks/refs -- Interaction hooks intentionally attach refs and handlers to their DOM surfaces. */
import { useState, useEffect, useId, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  Hash,
  ImageOff,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import PairPhonePanel from '../components/PairPhonePanel';
import { formatRupiah } from '../data/mockData';
import { useTiltSurface } from '../hooks/useTiltSurface';
import { useMouseGlow } from '../hooks/useMouseGlow';
import OrbField, { OrbStyle, useOrbParallax, useOrbPulse } from '../components/ui/HeroOrbs';
import { useSmoothResize } from '../hooks/useSmoothResize';
import { extractBackendErrorMessage, extractTransactionProofRequest, USE_MOCK } from '../services/api';
import {
  field,
  hint,
  ico,
  iconBtn,
  label,
  Notice,
  shiftHours,
  todayISO
} from '../lib/ui';

// ── Animasi masuk halaman (sama dengan DashboardPage) ────────────────────────
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const BASE_DELAY = 150;
const STAGGER = 70;
const ENTER_MS = 700;
const SETTLE_MS = BASE_DELAY + 7 * STAGGER + ENTER_MS + 300; // setelah ini style animasi dilepas
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const PAGE_BG = 'var(--surface-app)';

// Notice yang muncul/ganti (error, sukses, duplikat) masuk dengan fade + naik halus
const OCR_CSS = `
@keyframes ocr-pop{from{opacity:0;transform:translateY(-6px) scale(.985)}to{opacity:1;transform:none}}
.ocr-pop{animation:ocr-pop 280ms var(--ease-out)}
@media (prefers-reduced-motion:reduce){.ocr-pop{animation:none}}
`;

// ── Field putih + glow aksen mengikuti kursor saat hover (sama dengan halaman Transaksi) ──
// Glow digambar di wrapper (.glow-pill): ::after = cincin 1px di tepi, ::before = halo tipis di luar.
const GLOW_CSS = `
.glow-pill{position:relative;isolation:isolate;border-radius:var(--pr,.75rem)}
@property --gr{syntax:'<length>';inherits:false;initial-value:150px}
.glow-pill::before,.glow-pill::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity 220ms ease}
.glow-pill::before{z-index:-1;background:radial-gradient(90px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%);filter:blur(7px)}
.glow-pill::after{--gr:150px;z-index:2;padding:1px;transition:opacity 220ms ease,padding 300ms ease,--gr 1200ms cubic-bezier(.3,.7,.3,1);background:radial-gradient(var(--gr) circle at var(--gx,50%) var(--gy,50%),var(--royal-500) calc(var(--gr)*.4),color-mix(in srgb,var(--royal-400) 45%,transparent) calc(var(--gr)*.62),transparent calc(var(--gr)*.8));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
.glow-pill:hover::before{opacity:.55}
.glow-pill:hover::after{opacity:1}
.glow-pill.glow-press:active::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6)}
.glow-field:focus-within::after,.glow-field:has(button[aria-haspopup][aria-expanded="true"])::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6);padding:2px}
.glow-pill:has(:is(input,textarea,select,button[aria-haspopup]):disabled)::before,.glow-pill:has(:is(input,textarea,select,button[aria-haspopup]):disabled)::after{display:none}
.glow-pill :is(input,textarea,select):not([type=hidden]){display:block;background-color:var(--surface-card)!important;border-radius:var(--pr,.75rem)!important}
.glow-pill :is(input,textarea,select):not([type=hidden]):not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
.glow-pill button[aria-haspopup]{background-color:var(--surface-card)!important;border-radius:var(--pr,.75rem)!important}
.glow-pill button[aria-haspopup]:not([aria-expanded="true"]):not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
.glow-field :is(input,textarea,select):not([type=hidden]):focus,.glow-field button[aria-haspopup][aria-expanded="true"],.glow-field button[aria-haspopup]:focus{border:1px solid transparent!important;box-shadow:none!important;outline:none!important}
@media (hover:none){.glow-pill::before,.glow-pill:not(.glow-press:active):not(.glow-field:focus-within)::after{display:none}}
@media (prefers-reduced-motion:reduce){.glow-pill::before,.glow-pill::after{transition:none}}
`;

function trackGlow(e) {
  const el = e.currentTarget;
  // Saat sudah fokus, titik pusat dikunci di titik klik supaya stroke penuh tidak bergeser mengikuti kursor.
  if (el.matches('.glow-field:focus-within')) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--gx', `${e.clientX - r.left}px`);
  el.style.setProperty('--gy', `${e.clientY - r.top}px`);
}

// Klik: simpan titik klik + jarak ke sudut terjauh, supaya glow mengembang sampai menutup SELURUH keliling (full stroke).
function pressGlow(e) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  el.style.setProperty('--gx', `${x}px`);
  el.style.setProperty('--gy', `${y}px`);
  el.style.setProperty('--gd', `${Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))}px`);
}

// Field (input/dropdown): stroke penuh selama fokus. press: tombol aksi, stroke penuh hanya selama ditekan.
function GlowField({ radius = '0.75rem', className = '', press = false, children }) {
  return (
    <div
      className={`glow-pill ${press ? 'glow-press' : 'glow-field'} ${className}`}
      style={{ '--pr': radius }}
      onMouseMove={trackGlow}
      onPointerDown={pressGlow}
    >
      {children}
    </div>
  );
}

const DEFAULT_CATEGORY_OPTIONS = [
  'Fotocopy ( print hitam putih)',
  'Print Warna',
  'jilid',
  'ATK',
  'Materai',
];

const PROOF_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const SHIFT_OPTIONS = [
  { value: 'pagi', label: 'Pagi', hint: shiftHours.pagi },
  { value: 'siang', label: 'Siang', hint: shiftHours.siang }
];

// Skala tipografi kartu sama dengan Dashboard
function CardHeader({ title, hint: sub, right }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:mb-5">
      <div className="min-w-[11rem] flex-1">
        <h2 className="text-base font-semibold leading-snug text-[var(--text-main)] sm:text-lg">{title}</h2>
        {sub && <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] sm:text-sm">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

// Switch geser dengan indikator memantul (diadaptasi dari ShiftSwitch Dashboard)
function SegmentedSwitch({ value, onChange, options, ariaLabel, fullWidth = false, mobileFull = false, disabled = false, minH = 'min-h-12 sm:min-h-14' }) {
  const wrapRef = useRef(null);
  const btnRefs = useRef({});
  const [ind, setInd] = useState(null);
  const [ready, setReady] = useState(false);

  const measure = useCallback(() => {
    const el = btnRefs.current[value];
    if (!el) return;
    const x = el.offsetLeft;
    const w = el.offsetWidth;
    setInd((prev) => {
      // Overshoot dibatasi ~4px agar bounce tidak keluar frame (padding frame = 6px)
      let y1 = prev?.y1 ?? 1.35;
      if (prev && prev.x !== x) {
        const idx = options.findIndex((o) => o.value === value);
        const edge = idx === 0 || idx === options.length - 1;
        const allowed = edge ? Math.min(0.04, 4 / Math.abs(x - prev.x)) : 0.04;
        y1 = Math.min(1.35, 1.2 + (allowed - 0.005) / 0.22);
      }
      return prev && prev.x === x && prev.w === w && prev.y1 === y1 ? prev : { x, w, y1 };
    });
  }, [value, options]);

  useLayoutEffect(() => {
    measure();
    const r = requestAnimationFrame(() => setReady(true)); // render pertama tanpa animasi
    return () => cancelAnimationFrame(r);
  }, [measure]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !wrapRef.current) return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [measure]);

  const curve = `cubic-bezier(0.34, ${(ind?.y1 ?? 1.35).toFixed(3)}, 0.64, 1)`;

  return (
    <div
      ref={wrapRef}
      role="group"
      aria-label={ariaLabel}
      style={{ background: PAGE_BG }}
      className={`relative items-stretch gap-1 rounded-2xl p-1.5 shadow-[var(--shadow-inset-hero)] ${minH} ${fullWidth ? 'flex w-full' : mobileFull ? 'flex w-full sm:inline-flex sm:w-auto' : 'inline-flex'
        }`}
    >
      <span
        aria-hidden="true"
        className="absolute bottom-1.5 left-0 top-1.5 rounded-xl bg-[var(--royal-600)] shadow-[var(--shadow-indicator)]"
        style={{
          width: ind?.w ?? 0,
          transform: `translateX(${ind?.x ?? 0}px)`,
          opacity: ind ? 1 : 0,
          transition:
            ready && !prefersReducedMotion() ? `transform 420ms ${curve}, width 420ms ${curve}` : 'none'
        }}
      />
      {options.map((o) => {
        const active = value === o.value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            ref={(el) => {
              btnRefs.current[o.value] = el;
            }}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`group relative z-10 flex flex-col items-center justify-center rounded-xl min-w-0 px-2 py-1.5 leading-tight outline-none transition-[color,background-color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:px-5 ${fullWidth ? 'flex-1' : mobileFull ? 'flex-1 sm:flex-none' : ''
              } ${active ? 'text-[var(--text-inverse)]' : 'text-[var(--text-main)]'}`}
          >
            <span
              className={`flex items-center gap-1.5 whitespace-nowrap font-semibold sm:text-sm ${o.hint ? 'text-xs' : 'text-[13px]'}`}
            >
              {Icon && <Icon className={`h-4 w-4 shrink-0 ${ICON_HOVER}`} aria-hidden="true" />}
              {o.shortLabel ? (
                <>
                  <span className="sm:hidden">{o.shortLabel}</span>
                  <span className="hidden sm:inline">{o.label}</span>
                </>
              ) : (
                o.label
              )}
            </span>
            {o.hint && (
              <span
                className={`whitespace-nowrap text-[10px] tabular-nums transition-colors sm:text-[11px] duration-200 ${active ? 'text-[color:var(--glass-text-soft)]' : 'text-[var(--text-muted-alt)]'
                  }`}
              >
                {o.hint}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// Pill teks di header kartu: style sama dengan tag di halaman Transaksi ("Opsional", "Live preview")
const tagClass =
  'h-fit rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]';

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
.sparkle-btn:disabled { cursor: default; }
.sparkle-btn:disabled:active { transform: none; }
.sparkle-btn:disabled .sp { display: none; }
.sparkle-btn[data-locked="true"],
.sparkle-btn[data-locked="true"]:hover {
  background: var(--surface-muted);
  border-color: var(--border-default);
  color: var(--text-muted);
  box-shadow: none;
  cursor: not-allowed;
}
.sparkle-btn[data-saved="true"],
.sparkle-btn[data-saved="true"]:hover {
  background: var(--royal-600);
  color: var(--text-inverse);
  box-shadow: none;
}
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

@media (max-width: 639px) {
  .sparkle-btn { white-space: normal; text-align: center; min-height: 44px; padding: 10px 16px; }
}
@media (hover: none) {
  .sparkle-btn .sp { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .sparkle-btn, .sparkle-btn .sp { transition: none; }
  .sparkle-btn .sp { display: none; }
}
`;

const STAR_PATH =
  'M392.05 0c-20.9,210.08 -184.06,378.41 -392.05,407.78 207.96,29.37 371.12,197.68 392.05,407.74 20.93,-210.06 184.09,-378.37 392.05,-407.74 -207.98,-29.38 -371.16,-197.69 -392.06,-407.78z';

const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';

// Tombol simpan dengan efek bintang (sama dengan halaman Transaksi); terkunci sampai nominal valid.
function SparkleSaveButton({ saved, saving = false, locked, label, lockHint = 'Isi nominal dulu' }) {
  const isLocked = (locked || saving) && !saved;
  return (
    <button
      type="submit"
      disabled={isLocked || saved}
      data-locked={isLocked}
      data-saved={saved}
      title={locked ? lockHint : undefined}
      className="group sparkle-btn flex-1"
    >
      <span className="grid place-items-center">
        <span
          className={`col-start-1 row-start-1 inline-flex items-center gap-2 transition-all duration-300 ${EASE} motion-reduce:transition-none ${saved ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
            }`}
        >
          {isLocked && !saving ? <Lock className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" /> : <Check className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />}
          {saving ? 'Menyimpan...' : label}
        </span>
        <span
          aria-hidden={!saved}
          className={`col-start-1 row-start-1 inline-flex items-center gap-2 transition-all duration-300 ${EASE} motion-reduce:transition-none ${saved ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
            }`}
        >
          <CheckCircle2 className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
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
  );
}

// Animasi hover icon: sama dengan tombol "Simulasi OCR AI" di hero halaman Transaksi.
// Dipasang di icon; elemen induknya harus punya class `group`.
const ICON_HOVER = 'transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transition-none';
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';
const heroControl = `group relative flex min-h-12 sm:min-h-14 max-sm:w-full cursor-pointer items-center gap-3 rounded-2xl bg-[var(--surface-app)] px-3.5 sm:px-4 py-1.5 text-sm sm:text-base font-semibold text-[var(--text-main)] shadow-[var(--shadow-inset-hero)] outline-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-inset-hero-hover)] active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--ring-on-dark)] motion-reduce:transition-none`;
const nowHHMM = () =>
  new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// ── Popover kustom (portal) dipakai dropdown kategori & pemilih jam ──────────────
// Dirender lewat portal + posisi fixed supaya tidak terpotong overflow kartu dan
// tidak ikut ter-transform oleh animasi reveal. Animasi masuk/keluar: fade + scale dari arah trigger.
const POP_CSS = `
.pop{animation:pop-in 220ms cubic-bezier(.22,1,.36,1) both}
.pop[data-state=closed]{animation:pop-out 150ms ease-in both;pointer-events:none}
@keyframes pop-in{from{opacity:0;transform:translateY(var(--pop-shift,-6px)) scale(.96)}to{opacity:1;transform:none}}
@keyframes pop-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(var(--pop-shift,-6px)) scale(.97)}}
.tick{display:inline-block;animation:tick 240ms cubic-bezier(.22,1,.36,1) both}
@keyframes tick{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.pop,.pop[data-state=closed],.tick{animation:none}}
`;

// ── Modal (portal): dipakai "Bukti transaksi" & "Pairing kamera" ───────────────
// Di mobile tampil sebagai bottom sheet, di layar lebar sebagai dialog di tengah.
const MODAL_CSS = `
.modal-backdrop{animation:modal-fade-in 200ms ease both}
.modal-backdrop[data-state=closed]{animation:modal-fade-out 170ms ease-in both;pointer-events:none}
.modal-panel{animation:modal-in 300ms cubic-bezier(.22,1,.36,1) both}
.modal-backdrop[data-state=closed] .modal-panel{animation:modal-out 170ms ease-in both}
@keyframes modal-fade-in{from{opacity:0}to{opacity:1}}
@keyframes modal-fade-out{from{opacity:1}to{opacity:0}}
@keyframes modal-in{from{opacity:0;transform:translateY(18px) scale(.97)}to{opacity:1;transform:none}}
@keyframes modal-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(12px) scale(.98)}}
@media (prefers-reduced-motion:reduce){.modal-backdrop,.modal-backdrop[data-state=closed],.modal-panel,.modal-backdrop[data-state=closed] .modal-panel{animation:none}}
`;

const POP_GAP = 6;
const popSurface =
  'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[0_20px_44px_-14px_rgba(15,23,42,0.35)]';
const triggerBase = `group flex h-10 w-full cursor-pointer items-center gap-2.5 border border-[var(--border-default)] px-3 text-left font-medium text-[var(--text-main)] outline-none transition-[border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none text-[15px]`;
const triggerOpen = 'border-[color:var(--royal-400)] ring-2 ring-[color:var(--royal-300)]';

const pad2 = (n) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, i) => pad2(i));
const MINUTES = Array.from({ length: 60 }, (_, i) => pad2(i));

// Tetap ter-mount sebentar setelah ditutup supaya animasi keluar sempat diputar.
function usePresence(open, ms = 160) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      // Reopening must keep the portal mounted for its next exit animation.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
      return undefined;
    }
    const t = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return open || mounted;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

// Dialog modal: backdrop blur, Esc / klik di luar untuk menutup, kunci scroll halaman,
// fokus dipindah ke dialog lalu dikembalikan ke tombol pemicu saat ditutup.
// keepMounted: isi tetap hidup (hanya disembunyikan) saat ditutup, dipakai supaya state
// panel di dalamnya (mis. sesi pairing) tidak hilang ketika modal ditutup.
function Modal({ open, onClose, title, hint, Icon, maxWidth = 'sm:max-w-lg', keepMounted = false, footer, children }) {
  const present = usePresence(open, 180);
  const panelRef = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const nodes = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      );
      if (!nodes.length) {
        e.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const cur = document.activeElement;
      if (e.shiftKey && (cur === first || cur === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && cur === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (opener && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (typeof document === 'undefined') return null;
  if (!present && !keepMounted) return null;

  return createPortal(
    <div
      data-state={open ? 'open' : 'closed'}
      className="modal-backdrop-smooth modal-backdrop fixed inset-0 z-[90] flex items-end justify-center bg-transparent backdrop-blur-[2px] sm:items-center sm:p-4"
      style={!present ? { display: 'none' } : undefined}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) closeRef.current();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`modal-panel flex max-h-[92dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-3xl border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[0_30px_80px_-20px_rgba(15,23,42,0.5)] outline-none sm:rounded-3xl`}
      >
        <div className="flex items-start gap-3 border-b border-[var(--border-default)] px-4 py-3.5 sm:px-5 sm:py-4">
          {Icon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--royal-50)] text-[var(--royal-600)]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base sm:text-lg leading-snug font-semibold text-[var(--text-main)]">
              {title}
            </h2>
            {hint && <p className="mt-0.5 text-xs sm:text-sm leading-snug text-[var(--text-muted)]">{hint}</p>}
          </div>
          <button
            type="button"
            onClick={() => closeRef.current()}
            className={`group ${iconBtn}`}
            aria-label="Tutup"
          >
            <X {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">{children}</div>

        {footer && (
          <div className="border-t border-[var(--border-default)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

function Popover({ open, anchorRef, onClose, width, matchWidth = false, role = 'dialog', id, ariaLabel, className = '', children }) {
  const popRef = useRef(null);
  const present = usePresence(open);
  const [pos, setPos] = useState(null);

  const place = useCallback(() => {
    const a = anchorRef.current;
    const p = popRef.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const w = Math.min(matchWidth ? Math.max(r.width, width || 0) : width || r.width, window.innerWidth - 16);
    const h = p.offsetHeight;
    const below = window.innerHeight - r.bottom - POP_GAP - 8;
    const above = r.top - POP_GAP - 8;
    const flip = h > below && above > below;
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - w - 8));
    const top = flip ? Math.max(8, r.top - POP_GAP - h) : r.bottom + POP_GAP;
    const originX = Math.min(Math.max(r.left + r.width / 2 - left, 16), Math.max(16, w - 16));
    const origin = `${originX}px ${flip ? 'bottom' : 'top'}`;
    setPos((prev) =>
      prev && prev.top === top && prev.left === left && prev.width === w && prev.flip === flip && prev.origin === origin
        ? prev
        : { top, left, width: w, flip, origin }
    );
  }, [anchorRef, matchWidth, width]);

  useLayoutEffect(() => {
    if (present && open) place();
  }, [present, open, place]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || anchorRef.current?.contains(e.target)) return;
      onClose(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onClose(true);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, onClose, place, anchorRef]);

  if (!present || typeof document === 'undefined') return null;

  const hiddenWidth = width;
  return createPortal(
    <div
      ref={popRef}
      id={id}
      role={role}
      aria-label={ariaLabel}
      data-state={open ? 'open' : 'closed'}
      className={`fixed z-[100] ${pos ? 'pop' : ''} ${className}`}
      style={
        pos
          ? { top: pos.top, left: pos.left, width: pos.width, transformOrigin: pos.origin, '--pop-shift': pos.flip ? '6px' : '-6px' }
          : { top: 0, left: 0, width: hiddenWidth, visibility: 'hidden' }
      }
    >
      {children}
    </div>,
    document.body
  );
}

// ── Pemilih jam ──
function centerItem(list, v, behavior) {
  const el = list?.querySelector(`[data-v="${v}"]`);
  if (!el) return;
  list.scrollTo({ top: el.offsetTop - (list.clientHeight - el.offsetHeight) / 2, behavior });
}

function TimeColumn({ label, values, value, onPick, listRef }) {
  const onKeyDown = (e) => {
    const i = values.indexOf(value);
    let n;
    if (e.key === 'ArrowDown') n = Math.min(values.length - 1, i + 1);
    else if (e.key === 'ArrowUp') n = Math.max(0, i - 1);
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = values.length - 1;
    else return;
    e.preventDefault();
    onPick(values[n]);
    requestAnimationFrame(() =>
      listRef.current?.querySelector(`[data-v="${values[n]}"]`)?.focus({ preventScroll: true })
    );
  };

  return (
    <div className="min-w-0 flex-1">
      <p className="mb-1 text-center text-sm text-[var(--text-muted)]">{label}</p>
      <div
        ref={listRef}
        role="listbox"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="relative h-52 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_bottom,transparent,#000_22%,#000_78%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="space-y-0.5 px-1" style={{ paddingBlock: 84 }}>
          {values.map((v) => {
            const sel = v === value;
            return (
              <button
                key={v}
                type="button"
                role="option"
                aria-selected={sel}
                data-v={v}
                tabIndex={sel ? 0 : -1}
                onClick={() => onPick(v)}
                className={`flex h-10 w-full items-center justify-center rounded-xl text-[15px] tabular-nums outline-none transition-[background-color,color,transform] duration-200 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 motion-reduce:transition-none ${sel
                  ? 'bg-[var(--royal-600)] font-semibold text-[var(--text-inverse)]'
                  : 'text-[var(--text-main)] hover:bg-[var(--surface-muted)]'
                  }`}
              >
                {v}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TimePanel({ value, onChange, onDone }) {
  const [hh, mm] = /^\d{2}:\d{2}$/.test(value || '') ? value.split(':') : ['00', '00'];
  const hourRef = useRef(null);
  const minRef = useRef(null);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    const behavior = mounted.current && !prefersReducedMotion() ? 'smooth' : 'auto';
    centerItem(hourRef.current, hh, behavior);
    centerItem(minRef.current, mm, behavior);
    mounted.current = true;
  }, [hh, mm]);

  // Fokus ke jam terpilih setelah popover terlihat (supaya keyboard langsung bisa dipakai)
  useEffect(() => {
    const r = requestAnimationFrame(() =>
      hourRef.current?.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true })
    );
    return () => cancelAnimationFrame(r);
  }, []);

  return (
    <div className="p-4">
      <div className="flex items-baseline justify-center gap-1 pb-3 text-4xl font-semibold tracking-tight text-[var(--text-main)] tabular-nums">
        <span key={`h${hh}`} className="tick">{hh}</span>
        <span className="text-[var(--text-muted-alt)]">:</span>
        <span key={`m${mm}`} className="tick">{mm}</span>
        <span className="ml-2 text-sm font-medium tracking-normal text-[var(--text-muted)]">WIB</span>
      </div>

      <div className="flex gap-2">
        <TimeColumn label="Jam" values={HOURS} value={hh} onPick={(v) => onChange(`${v}:${mm}`)} listRef={hourRef} />
        <TimeColumn label="Menit" values={MINUTES} value={mm} onPick={(v) => onChange(`${hh}:${v}`)} listRef={minRef} />
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-default)] pt-3">
        <button
          type="button"
          onClick={() => onChange(nowHHMM())}
          className={`group inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[var(--royal-600)] transition-all duration-200 hover:bg-[var(--royal-50)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
        >
          <Clock className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
          Sekarang
        </button>
        <button
          type="button"
          onClick={onDone}
          className={`rounded-xl bg-[var(--royal-600)] px-5 py-2 text-sm font-semibold text-[var(--text-inverse)] transition-all duration-200 hover:bg-[var(--royal-700)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
        >
          Selesai
        </button>
      </div>
    </div>
  );
}

function TimeField({ id, value, onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const trigRef = useRef(null);
  const close = useCallback((refocus) => {
    setOpen(false);
    if (refocus) trigRef.current?.focus();
  }, []);

  return (
    <>
      <button
        ref={trigRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-label="Jam di struk"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`${triggerBase} ${open ? triggerOpen : ''}`}
      >
        <Clock className={`h-4 w-4 shrink-0 text-[var(--royal-600)] ${ICON_HOVER}`} aria-hidden="true" />
        <span className="flex-1 tabular-nums">{value || '--:--'}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-300 ${EASE} motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <Popover
        open={open}
        anchorRef={trigRef}
        onClose={close}
        width={288}
        role="dialog"
        id={`${id}-panel`}
        ariaLabel="Pilih jam"
        className={popSurface}
      >
        <TimePanel value={value} onChange={onChange} onDone={() => close(true)} />
      </Popover>
    </>
  );
}

const glassCard =
  'rounded-2xl bg-[var(--glass-subtle)] border border-[var(--glass-border)] backdrop-blur-xl shadow-[var(--shadow-glass-card)]';

function buildFormFromProof(proof) {
  const draft = proof?.draft || {};
  const extraction = proof?.extraction || {};
  const rawTime = draft.transaction_time || draft.trx_time || '';
  const rawDate = draft.transaction_date || draft.trx_date || todayISO();
  const rawTitle = String(draft.title || '').trim();
  const isGenericTitle = ['pembayaran non-tunai', 'pembayaran transfer bank', 'pembayaran qris'].includes(
    rawTitle.toLowerCase(),
  );
  return {
    title: isGenericTitle ? '' : rawTitle,
    amount: draft.amount ?? extraction.amount ?? '',
    time: rawTime ? String(rawTime).slice(0, 5) : '',
    referenceId: String(draft.transaction_reference || draft.reference_id || extraction.transaction_id || ''),
    date: rawDate ? String(rawDate).slice(0, 10) : todayISO(),
    notes: '',
  };
}

function getPaymentProofId(proof) {
  return proof?.draft?.payment_proof_id ?? proof?.proof?.proof_id ?? proof?.payment_proof_id ?? null;
}

function readProofPreview(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Foto bukti tidak dapat dibaca.'));
    reader.readAsDataURL(file);
  });
}

const HERO_ORBS = [
  { className: 'left-[30%] -top-36 h-80 w-80', fillClass: 'bg-[var(--glass-soft)]', depth: 0.5, alpha: 0.55, drift: 'c', dur: 30, phase: 7, delay: 200 },
  { className: '-right-24 -bottom-40 h-72 w-72', fillClass: 'bg-[var(--glass-line)]', depth: 0.6, alpha: 0.5, drift: 'b', dur: 26, phase: 13, delay: 300 },
  { className: '-left-6 top-[30%] h-16 w-16', fillClass: 'bg-[var(--glass-soft)]', depth: 1.0, alpha: 0.8, drift: 'a', dur: 20, phase: 5, delay: 420 },
  { className: 'left-[52%] -bottom-8 h-20 w-20', fillClass: 'bg-[var(--glass-line)]', depth: 1.2, alpha: 0.6, drift: 'c', dur: 18, phase: 9, delay: 520 },
  { className: 'hidden sm:block left-[10%] top-[12%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.6, drift: 'twinkle', dur: 4.5, phase: 1, delay: 900 },
  { className: 'hidden sm:block left-[24%] top-[40%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.2, drift: 'twinkle', dur: 6.5, phase: 3, delay: 1000 },
  { className: 'hidden sm:block left-[42%] top-[14%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.8, drift: 'twinkle', dur: 5.5, phase: 5, delay: 1100 },
  { className: 'hidden sm:block right-[22%] top-[22%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.4, drift: 'twinkle', dur: 7, phase: 2, delay: 1200 },
  { className: 'hidden sm:block right-[8%] top-[48%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'twinkle', dur: 8, phase: 6, delay: 1300 },
  { className: 'hidden sm:block left-[64%] top-[8%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'twinkle', dur: 9, phase: 4, delay: 1400 },
  { className: 'hidden sm:block right-[14%] top-[58%] h-3 w-3', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'float', dur: 13, phase: 7, delay: 1050 },
  { className: 'hidden sm:block left-[16%] bottom-[16%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.6, drift: 'float', dur: 15, phase: 10, delay: 1150 },
  { className: 'hidden sm:block left-[36%] bottom-[8%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'rise', dur: 14, phase: 3, delay: 1000 },
];

const HERO_CARD_ORBS = [
  { className: '-bottom-24 -right-10 h-60 w-60', fillClass: 'bg-[var(--glass-line)]', depth: 1, drift: 'c', dur: 25, phase: 4, delay: 340, pulse: true },
  { className: '-top-14 left-10 h-44 w-44', fillClass: 'bg-[var(--glass-soft)]', depth: 1.4, drift: 'a', dur: 19, phase: 8, delay: 440 },
  { className: 'top-[10%] left-[48%] h-14 w-14', fillClass: 'bg-[var(--glass-soft)]', depth: 1.1, alpha: 0.6, drift: 'b', dur: 23, phase: 12, delay: 560 },
  { className: '-bottom-6 left-[34%] h-20 w-20', fillClass: 'bg-[var(--glass-line)]', depth: 1.3, alpha: 0.5, drift: 'b', dur: 17, phase: 2, delay: 640 },
];

export default function OcrConfirmationPage({
  initialCapture = null,
  transactions = [],
  currentShift = 'pagi',
  isShiftActive = false,
  onConfirmTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onCancel,
}) {
  const [formData, setFormData] = useState(() => buildFormFromProof(initialCapture?.ocr_result));
  const [proofData, setProofData] = useState(() =>
    initialCapture
      ? { ...initialCapture.ocr_result, payment_proof_id: initialCapture.payment_proof_id }
      : null,
  );
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [imgState, setImgState] = useState('loading'); // 'loading' | 'ok' | 'error'
  const [zoomOpen, setZoomOpen] = useState(false);
  const [historyProofUrl, setHistoryProofUrl] = useState('');
  const [extraCategories, setExtraCategories] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleStartEdit = (t) => {
    const parts = String(t.category || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const primaryCat = parts[0] || DEFAULT_CATEGORY_OPTIONS[0];
    setExtraCategories(parts.slice(1));
    setFormData({
      title: t.title || '',
      category: primaryCat,
      amount: t.amount != null ? String(t.amount) : '',
      time: t.time ? String(t.time).slice(0, 5) : '',
      referenceId: t.referenceId || '',
      paymentMethod: t.paymentMethod || 'nontunai',
      shift: t.shift || currentShift,
      date: t.date || todayISO(),
      notes: t.notes || '',
    });
    if (t.proofUrl) {
      setProofData({
        preview_data_url: t.proofUrl,
        draft: { payment_proof_id: t.paymentProofId ?? null },
      });
      setImgState('ok');
    } else {
      setProofData(null);
    }
    setEditingId(t.id);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onDeleteTransaction?.(deleteTarget.id);
      if (editingId === deleteTarget.id) {
        setEditingId(null);
        setProofData(null);
        setExtraCategories([]);
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err?.message || 'Gagal menghapus transaksi.');
    } finally {
      setDeleting(false);
    }
  };

  const handleAddCategoryRow = () => {
    setExtraCategories((prev) => [...prev, DEFAULT_CATEGORY_OPTIONS[0]]);
  };
  const [proofOpen, setProofOpen] = useState(false);
  const [pairDialog, setPairDialog] = useState('idle');
  const [pairConnected, setPairConnected] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanPreviewUrl, setScanPreviewUrl] = useState('');
  const [proofError, setProofError] = useState('');
  const proofInputId = useId();
  const pairOpen = pairDialog === 'open';

  const handleProofChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || uploading) return;

    if (!PROOF_IMAGE_TYPES.includes(file.type)) {
      setProofError('Pilih foto dalam format JPG, PNG, atau WebP.');
      return;
    }

    setUploading(true);
    setProofError('');
    try {
      const previewUrl = await readProofPreview(file);
      setScanPreviewUrl(previewUrl);
      const response = await extractTransactionProofRequest(file, {
        shift: currentShift,
        paymentMethod: 'nontunai',
      });
      const result = response?.data || {};
      const nextProof = {
        ...result,
        draft: result.draft ?? response,
        message: response?.message,
        preview_data_url: previewUrl,
      };
      if (!USE_MOCK && !getPaymentProofId(nextProof)) {
        throw new Error('Bukti tidak berhasil disimpan oleh server. Silakan coba unggah ulang.');
      }

      const extracted = buildFormFromProof(nextProof);
      setProofData(nextProof);
      setImgState('loading');
      setError('');
      setFormData((prev) => ({
        ...extracted,
        title: prev.title || extracted.title,
        amount: extracted.amount === '' ? prev.amount : extracted.amount,
        time: extracted.time || prev.time,
        referenceId: extracted.referenceId || prev.referenceId,
        notes: prev.notes,
      }));
    } catch (err) {
      setProofError(extractBackendErrorMessage(err, 'Gagal mengunggah bukti transaksi.'));
    } finally {
      setUploading(false);
      setScanPreviewUrl('');
    }
  };

  const handleRemoveProof = () => {
    setProofData(null);
    setProofError('');
    setError('');
    setFormData((prev) => ({
      ...prev,
      title: '',
      amount: '',
      time: '',
      referenceId: '',
      notes: '',
    }));
  };

  // Animasi masuk: dua frame agar keadaan tersembunyi sempat ter-paint sebelum transisi
  const [ready, setReady] = useState(prefersReducedMotion);
  const [settled, setSettled] = useState(prefersReducedMotion);

  // Aksen hover pada kartu metrik hero (mulai setelah animasi masuk selesai)
  const tiltAmount = useTiltSurface({ enabled: settled });
  const tiltStatus = useTiltSurface({ enabled: settled });
  const tiltFill = useTiltSurface({ enabled: settled });
  const heroGlow = useMouseGlow({ size: 420, opacity: 0.12 });
  // Lingkaran dekoratif hero: parallax mouse + riak tipis saat data/filter berubah.
  const orbs = useOrbParallax();
  const orbPulse = useOrbPulse(`${pairConnected}|${uploading}`);
  useSmoothResize(tiltStatus.ref);
  useSmoothResize(tiltFill.ref);

  useEffect(() => {
    if (settled) return undefined;
    let id2;
    const id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => setReady(true));
    });
    const t = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fade + naik halus. Setelah selesai, style dilepas agar transisi/hover CSS asli kembali berlaku.
  const reveal = (i, y = 18) => {
    if (settled) return undefined;
    const d = BASE_DELAY + i * STAGGER;
    return {
      opacity: ready ? 1 : 0,
      transform: ready ? 'none' : `translateY(${y}px)`,
      transition: `opacity 650ms ease-out ${d}ms, transform ${ENTER_MS}ms ${EASE_OUT} ${d}ms`,
      willChange: 'opacity, transform'
    };
  };
  // Bar tumbuh dari 0 (transisi tetap aktif agar perubahan nilai juga mulus)
  const grow = (pct, i) => ({
    width: `${ready ? pct : 0}%`,
    transition: `width 900ms ${EASE_OUT} ${settled ? 0 : BASE_DELAY + i * STAGGER + 350}ms`
  });

  const duplicateCheck = proofData?.duplicate_check;
  const isDuplicate = Boolean(duplicateCheck?.is_duplicate);
  const proofStatus = isDuplicate ? 'Duplikat' : duplicateCheck ? 'Sudah dicek' : 'Belum dicek';
  const isManualMode = !proofData || Boolean(proofData.manual_input_required);
  const proofImageSrc = proofData?.preview_data_url || '';

  const set = (key) => (e) => setFormData((prev) => ({ ...prev, [key]: e.target.value }));
  const setDirect = (key) => (value) => setFormData((prev) => ({ ...prev, [key]: value }));

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (saving || saved || uploading) return;

    if (!formData.amount || Number(formData.amount) <= 0) {
      setError('Nominal harus diisi dengan benar');
      return;
    }
    setError('');
    setSaving(true);

    const paymentProofId = getPaymentProofId(proofData);
    const duplicateMatches = Array.isArray(duplicateCheck?.matches)
      ? duplicateCheck.matches.map((m) => ({
        matched_transaction_id: m.matched_transaction_id,
        match_method: m.match_method,
        ...(m.similarity_score !== undefined ? { similarity_score: m.similarity_score } : {}),
      }))
      : undefined;

    try {
      const allCategories = [formData.category || 'Fotocopy ( print hitam putih)', ...extraCategories].filter(Boolean);
      const txPayload = {
        title: formData.title,
        type: 'pemasukan',
        category: allCategories.join(', '),
        amount: Number(formData.amount),
        date: formData.date,
        time: formData.time,
        referenceId: formData.referenceId,
        paymentMethod: proofData?.draft?.payment_method || 'nontunai',
        shift: proofData?.draft?.shift || currentShift,
        notes: formData.notes,
        proofUrl: proofImageSrc,
        paymentProofId,
        isManualInput: !paymentProofId || isManualMode,
        duplicateMatches,
        // Tanda duplikat tetap ikut tersimpan agar pemilik bisa meninjau
        isDuplicate
      };
      if (editingId && onUpdateTransaction) {
        await onUpdateTransaction(editingId, txPayload);
        setEditingId(null);
      } else {
        await onConfirmTransaction(txPayload);
      }
      setProofData(null);
      setFormData({
        title: '',
        category: 'Fotocopy ( print hitam putih)',
        amount: '',
        time: '',
        referenceId: '',
        paymentMethod: 'nontunai',
        shift: currentShift,
        date: todayISO(),
        notes: '',
      });
      setExtraCategories([]);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err?.message || 'Gagal menyimpan transaksi ke server');
    } finally {
      setSaving(false);
    }
  };

  const amountNumber = Number(formData.amount);
  const hasAmount = amountNumber > 0;

  // Kelengkapan kolom utama (ikut berubah saat karyawan mengetik)
  const filled = [hasAmount, !!formData.referenceId.trim(), !!formData.time, !!formData.title.trim()];
  const filledCount = filled.filter(Boolean).length;
  const pctFilled = Math.round((filledCount / filled.length) * 100);
  const missing = filled.length - filledCount;

  return (
    <div className="space-y-3 sm:space-y-5">
      <style>{OCR_CSS + GLOW_CSS + SPARKLE_CSS + POP_CSS + MODAL_CSS}</style>

      {/* HERO */}
      <section
        ref={heroGlow.ref}
        onMouseMove={(e) => { heroGlow.onMouseMove(e); orbs.onMouseMove(e); }}
        onMouseLeave={(e) => { heroGlow.onMouseLeave(e); orbs.onMouseLeave(e); }}
        className="relative overflow-hidden rounded-[22px] p-4 text-[var(--text-inverse)] shadow-[var(--shadow-royal-hero)] sm:p-5 lg:p-6"
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        aria-label="Ringkasan hasil baca bukti pembayaran"
      >
        <OrbStyle />
        <OrbField layerRef={orbs.register} orbs={HERO_ORBS} />
        <div aria-hidden="true" className="hero-glow pointer-events-none absolute inset-0 rounded-[22px]" />

        <div className="relative flex flex-col gap-4 sm:gap-5">
          {/* Atas: judul + tombol aksi */}
          <div className="relative z-10 flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4" style={reveal(1, 10)}>
            <h1 className="min-w-0 text-2xl leading-[1.15] font-semibold tracking-tight sm:text-3xl lg:text-4xl">
              Catat Pendapatan Non-Tunai
            </h1>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:shrink-0 lg:flex-nowrap">
              <button
                type="button"
                onClick={() => setPairDialog('open')}
                aria-haspopup="dialog"
                aria-expanded={pairOpen}
                className={heroControl}
              >
                {pairConnected ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--cash-in)] sm:h-5 sm:w-5" aria-hidden="true" />
                    Kamera HP terhubung
                  </>
                ) : (
                  <>
                    <QrCode className={`h-4 w-4 shrink-0 text-[var(--royal-600)] sm:h-5 sm:w-5 ${ICON_HOVER}`} aria-hidden="true" />
                    Generate pairing kamera
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Tengah: ringkasan (3 kartu kaca sejajar) */}
          <div className="relative min-w-0">
            <OrbField layerRef={orbs.register} orbs={HERO_CARD_ORBS} pulse={orbPulse} />
            <div className="relative grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
              {/* Nominal dominan */}
              <div
                ref={tiltAmount.ref}
                onMouseMove={tiltAmount.onMouseMove}
                onMouseLeave={tiltAmount.onMouseLeave}
                className={`group col-span-2 lg:col-span-1 flex flex-col p-3.5 sm:p-4 ${glassCard}`}
                style={reveal(2, 12)}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                    <Wallet className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                    {isManualMode ? 'Nominal' : 'Nominal terbaca'}
                  </p>
                </div>
                <p className="mt-2 break-words text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tabular-nums tracking-tight">
                  {hasAmount ? formatRupiah(amountNumber) : 'Rp —'}
                </p>
                <div className="mt-auto pt-3 flex justify-between gap-3 text-xs tabular-nums text-[color:var(--glass-text-soft)]">
                  <span className="flex min-w-0 items-center gap-1">
                    <Hash className={`h-3.5 w-3.5 shrink-0 ${ICON_HOVER}`} aria-hidden="true" />
                    <span className="truncate font-mono">{formData.referenceId || 'Belum ada ID'}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className={`h-3.5 w-3.5 ${ICON_HOVER}`} aria-hidden="true" />
                    {formData.time ? `${formData.time} WIB` : '--:--'}
                  </span>
                </div>
              </div>

              {/* Status duplikat */}
              <div
                ref={tiltStatus.ref}
                onMouseMove={tiltStatus.onMouseMove}
                onMouseLeave={tiltStatus.onMouseLeave}
                className={`group flex min-w-0 flex-col p-3 sm:p-4 ${glassCard}`}
                style={reveal(3, 12)}
              >
                <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                  {isDuplicate ? (
                    <ShieldAlert className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  ) : (
                    <ShieldCheck className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  )}
                  Status bukti
                </p>
                <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tracking-tight">{proofStatus}</p>
                <div className="mt-auto pt-3">
                  <p
                    className={`flex items-center gap-1.5 text-xs ${isDuplicate ? 'font-medium text-[var(--text-inverse)]' : 'text-[color:var(--glass-text-soft)]'
                      }`}
                  >
                    {isDuplicate && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--amber-400)]" aria-hidden="true" />
                    )}
                    {isDuplicate ? 'Ditandai Perlu ditinjau' : duplicateCheck ? 'Tidak terindikasi duplikat' : 'Unggah bukti untuk diperiksa'}
                  </p>
                </div>
              </div>

              {/* Kelengkapan kolom */}
              <div
                ref={tiltFill.ref}
                onMouseMove={tiltFill.onMouseMove}
                onMouseLeave={tiltFill.onMouseLeave}
                className={`group flex min-w-0 flex-col p-3 sm:p-4 ${glassCard}`}
                style={reveal(4, 12)}
              >
                <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                  <ListChecks className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  Kolom terisi
                </p>
                <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tabular-nums tracking-tight">
                  {filledCount}
                  <span className="text-sm text-[color:var(--glass-text-soft)] sm:text-base">/{filled.length}</span>
                </p>
                <div className="mt-auto pt-3">
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-line)]"
                    role="progressbar"
                    aria-valuenow={pctFilled}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Kelengkapan kolom ${pctFilled} persen`}
                  >
                    <div className="h-full rounded-full bg-[var(--text-inverse)]" style={grow(pctFilled, 4)} />
                  </div>
                  <p
                    className={`mt-1.5 flex items-center gap-1.5 text-xs ${missing ? 'font-medium text-[var(--text-inverse)]' : 'text-[color:var(--glass-text-soft)]'
                      }`}
                  >
                    {missing > 0 && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--amber-400)]" aria-hidden="true" />
                    )}
                    {missing ? `${missing} kolom belum diisi` : 'Semua kolom terisi'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* NOTICE */}
      {(saved || isDuplicate) && (
        <div className="space-y-3" style={reveal(5)}>
          {saved && (
            <div className="ocr-pop">
              <Notice kind="success">Transaksi dikonfirmasi dan masuk ke riwayat</Notice>
            </div>
          )}
          {isDuplicate && (
            <div key={`dup-${isManualMode}`} className="ocr-pop">
              <Notice kind="warning">
                <p className="font-medium">Bukti terindikasi duplikat</p>
                <p className="mt-1">
                  ID transaksi <span className="break-all font-mono">{formData.referenceId}</span> dengan nominal{' '}
                  {formatRupiah(formData.amount)} sudah pernah diunggah. Transaksi tetap bisa disimpan dan akan
                  ditandai Perlu ditinjau untuk pemilik
                </p>
              </Notice>
            </div>
          )}
        </div>
      )}

      {/* BUKTI + FORM */}
      <section className="grid grid-cols-1 gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {/* Bukti yang diunggah */}
        <div className="card flex min-w-0 flex-col max-sm:!p-3" style={reveal(6)}>
          <CardHeader
            title="Bukti yang diunggah"
            hint="Hasil baca otomatis bisa keliru, cocokkan dengan gambar"
            right={<span className={tagClass}>{isManualMode ? 'Isi manual' : 'Hasil OCR'}</span>}
          />
          <div className="relative flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-2">
            {!proofData ? (
              <div className="group grid place-items-center gap-3 py-10 text-center sm:py-16">
                <ImageOff className={`h-6 w-6 text-[var(--text-muted)] ${ICON_HOVER}`} aria-hidden="true" />
                <p className="text-[13px] font-medium text-[var(--text-main)] sm:text-sm">
                  {uploading ? 'Sedang membaca bukti dengan OCR…' : 'Belum ada foto bukti'}
                </p>
                {!uploading && (
                  <button
                    type="button"
                    onClick={() => setProofOpen(true)}
                    disabled={saving || saved}
                    aria-haspopup="dialog"
                    aria-expanded={proofOpen}
                    className={`mt-1 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-4 text-xs font-semibold text-[var(--text-main)] shadow-sm transition hover:bg-[var(--surface-hover)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-60 sm:text-sm ${focusRing}`}
                  >
                    <Camera className="h-4 w-4 text-[var(--royal-600)]" aria-hidden="true" />
                    Unggah bukti transaksi
                  </button>
                )}
              </div>
            ) : !proofImageSrc || imgState === 'error' ? (
              <div className="group grid place-items-center gap-2 py-10 text-center sm:py-16">
                <ImageOff className={`h-6 w-6 text-[var(--text-muted)] ${ICON_HOVER}`} aria-hidden="true" />
                <p className="text-[13px] font-medium text-[var(--text-main)] sm:text-sm">Gambar bukti tidak bisa dimuat</p>
                <p className="text-xs text-[var(--text-muted)]">Nominal tetap bisa diisi dari struk asli</p>
              </div>
            ) : (
              <>
                {imgState === 'loading' && (
                  <div aria-hidden="true" className="absolute inset-2 animate-pulse rounded-lg bg-[var(--border-default)] opacity-50" />
                )}
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Perbesar gambar bukti"
                  title="Klik untuk memperbesar"
                  className={`cursor-zoom-in rounded-lg outline-none ${focusRing}`}
                >
                  <img
                    src={proofImageSrc}
                    alt="Bukti pembayaran"
                    onLoad={() => setImgState('ok')}
                    onError={() => setImgState('error')}
                    className={`max-h-64 max-w-full rounded-lg bg-[var(--surface-card)] object-contain sm:max-h-80 transition-[opacity,transform] duration-500 hover:scale-[1.03] motion-reduce:transition-none ${imgState === 'ok' ? 'opacity-100' : 'opacity-0'
                      }`}
                  />
                </button>
              </>
            )}
          </div>
          {proofData && (
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={handleRemoveProof}
                disabled={saving || saved}
                className={`group flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--cash-out)] hover:underline ${focusRing}`}
              >
                <Trash2 className={`h-3.5 w-3.5 ${ICON_HOVER}`} aria-hidden="true" />
                Hapus foto
              </button>
            </div>
          )}
        </div>

        {/* Form hasil ekstraksi */}
        <div className="card min-w-0 max-sm:!p-3" style={reveal(7)}>
          <CardHeader
            title="Detail transaksi"
            hint="Koreksi bila ada yang tidak cocok dengan bukti"
            right={
              <span className={`${tagClass} tabular-nums`}>
                {filledCount}/{filled.length} terisi
              </span>
            }
          />

          <form onSubmit={handleConfirm} className="space-y-4">
            {error && (
              <div className="ocr-pop">
                <Notice kind="error">{error}</Notice>
              </div>
            )}

            <div>
              <label htmlFor="ocr-title" className={label}>
                Nama pelanggan
              </label>
              <GlowField>
                <input
                  id="ocr-title"
                  type="text"
                  value={formData.title}
                  onChange={set('title')}
                  disabled={saved}
                  placeholder="Contoh: Budi Santoso"
                  className={`${field} max-sm:text-base`}
                />
              </GlowField>
            </div>

            <div>
              <label htmlFor="ocr-amount" className={label}>
                {isManualMode ? 'Nominal (Rp)' : 'Nominal terbaca (Rp)'}
              </label>
              <GlowField>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3.5 text-base font-semibold text-[var(--text-muted)] select-none"
                  >
                    Rp
                  </span>
                  <input
                    id="ocr-amount"
                    type="text"
                    inputMode="numeric"
                    required
                    value={
                      formData.amount !== '' && formData.amount != null && String(formData.amount).replace(/\D/g, '') !== ''
                        ? Number(String(formData.amount).replace(/\D/g, '')).toLocaleString('id-ID')
                        : ''
                    }
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setFormData((prev) => ({ ...prev, amount: digits }));
                    }}
                    disabled={saved}
                    className={`${field} h-12 pl-11 text-lg font-medium tabular-nums`}
                  />
                </div>
              </GlowField>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ocr-category" className={label}>
                  Kategori
                </label>
                <div className="flex items-center gap-2">
                  <GlowField className="min-w-0 flex-1">
                    <select
                      id="ocr-category"
                      value={formData.category || 'Fotocopy ( print hitam putih)'}
                      onChange={set('category')}
                      disabled={saved}
                      className={field}
                    >
                      {DEFAULT_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </GlowField>
                  <button
                    type="button"
                    onClick={handleAddCategoryRow}
                    disabled={saved}
                    title="Tambah kolom kategori"
                    aria-label="Tambah kolom kategori"
                    className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--royal-600)] transition-colors hover:border-[color:var(--royal-500)] hover:bg-[var(--royal-50)] ${focusRing}`}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {extraCategories.map((catVal, idx) => (
                  <div key={idx} className="mt-2 flex items-center gap-2">
                    <GlowField className="min-w-0 flex-1">
                      <select
                        aria-label={`Kategori tambahan ${idx + 1}`}
                        value={catVal}
                        onChange={(e) =>
                          setExtraCategories((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        disabled={saved}
                        className={field}
                      >
                        {DEFAULT_CATEGORY_OPTIONS.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </GlowField>
                    <button
                      type="button"
                      onClick={() => setExtraCategories((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={saved}
                      title="Hapus kategori"
                      aria-label="Hapus kategori"
                      className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--cash-out)] transition-colors hover:bg-[var(--cash-out-light)] ${focusRing}`}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label htmlFor="ocr-time" className={label}>
                  Jam di struk
                </label>
                <GlowField>
                  <TimeField id="ocr-time" value={formData.time} onChange={setDirect('time')} disabled={saved} />
                </GlowField>
              </div>
            </div>

            <div>
              <label htmlFor="ocr-notes" className={label}>
                Keterangan
              </label>
              <GlowField>
                <input
                  id="ocr-notes"
                  type="text"
                  value={formData.notes}
                  onChange={set('notes')}
                  disabled={saved}
                  className={`${field} max-sm:text-base`}
                />
              </GlowField>
            </div>

            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <SparkleSaveButton
                saved={saved}
                saving={saving}
                locked={!hasAmount || uploading}
                lockHint={uploading ? 'Tunggu hingga bukti selesai diproses' : undefined}
                label={isDuplicate ? 'Simpan dengan tanda Perlu ditinjau' : 'Konfirmasi dan simpan'}
              />
              {onCancel && (
                <GlowField press className="sm:shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (editingId) {
                        setEditingId(null);
                        setFormData(buildFormFromProof(initialCapture?.ocr_result));
                        setProofData(
                          initialCapture
                            ? { ...initialCapture.ocr_result, payment_proof_id: initialCapture.payment_proof_id }
                            : null,
                        );
                        setExtraCategories([]);
                        setError('');
                        return;
                      }
                      onCancel?.();
                    }}
                    className="group inline-flex h-full min-h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 border-[var(--border-default)] bg-[var(--surface-card)] px-[22px] py-2.5 text-sm font-semibold text-[var(--text-main)] outline-none transition-[color,transform] duration-200 hover:text-[var(--royal-600)] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 motion-reduce:transition-none"
                  >
                    {saved ? (
                      <>
                        Selesai
                        <ArrowRight className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <X className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                        Batal
                      </>
                    )}
                  </button>
                </GlowField>
              )}
            </div>
          </form>
        </div>
      </section>

      {/* RIWAYAT TRANSAKSI HARI INI */}
      {(() => {
        const today = todayISO();
        const todayList = (transactions || [])
          .filter((t) => t.date === today && (t.paymentMethod || 'tunai').toLowerCase() !== 'tunai')
          .sort((a, b) => {
            const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            if (tb !== ta) return tb - ta;
            return String(b.id || '').localeCompare(String(a.id || ''), undefined, { numeric: true });
          });
        return (
          <section className="card min-w-0 max-sm:!p-3" style={reveal(8)}>
            <CardHeader
              title="Riwayat transaksi hari ini"
              hint={`Daftar transaksi yang sudah tersimpan pada ${today}`}
              right={
                <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]">
                  {todayList.length} transaksi
                </span>
              }
            />
            {todayList.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                Belum ada transaksi hari ini.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-default)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Nama</th>
                      <th className="px-3 py-2 font-medium">Kategori</th>
                      <th className="px-3 py-2 font-medium">Metode</th>
                      <th className="px-3 py-2 font-medium">Waktu</th>
                      <th className="px-3 py-2 text-right font-medium">Nominal</th>
                      <th className="px-3 py-2 text-center font-medium">Bukti</th>
                      <th className="px-3 py-2 font-medium">Keterangan</th>
                      <th className="px-3 py-2 text-center font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {todayList.map((t, i) => {
                      const out = t.type === 'pengeluaran';
                      return (
                        <tr key={t.id ?? `${t.date}-${t.time}-${i}`}>
                          <td className="px-3 py-2 font-medium text-[var(--text-main)]">
                            {t.title || '-'}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {t.category || '-'}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {(t.paymentMethod || 'tunai') === 'tunai' ? 'Tunai' : 'Non-Tunai'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 tabular-nums text-[var(--text-muted)]">
                            {t.time || '-'}
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${out ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'
                              }`}
                          >
                            {out ? '- ' : '+ '}
                            {formatRupiah(t.amount)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-center">
                            {t.proofUrl ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setHistoryProofUrl(t.proofUrl);
                                  setZoomOpen(true);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--royal-600)] hover:bg-[var(--royal-50)]"
                              >
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                Lihat
                              </button>
                            ) : (t.hasProof || t.paymentProofId) ? (
                              <span className="text-[11px] font-medium text-[var(--cash-in)]">Terlampir</span>
                            ) : (
                              <span className="text-[11px] text-[var(--text-muted)]">Tanpa nota</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {t.notes || '-'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-center">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(t)}
                                title="Edit transaksi"
                                aria-label="Edit transaksi"
                                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--royal-600)] hover:bg-[var(--royal-50)] ${focusRing}`}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                title="Hapus transaksi"
                                aria-label="Hapus transaksi"
                                className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--cash-out)] hover:bg-[var(--cash-out-light)] ${focusRing}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })()}

      <Modal
        open={proofOpen}
        onClose={() => setProofOpen(false)}
        Icon={Camera}
        title="Bukti transaksi"
        hint="Foto nota fisik atau tangkapan layar pembayaran QRIS atau transfer"
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setProofOpen(false)}
              className={`rounded-xl bg-[var(--royal-600)] px-5 py-2 text-sm font-semibold text-[var(--text-inverse)] transition-all duration-200 hover:bg-[var(--royal-700)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
            >
              Selesai
            </button>
          </div>
        }
      >
        {uploading ? (
          <div className="space-y-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3">
            {scanPreviewUrl && (
              <div className="relative flex max-h-72 justify-center overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)]">
                <img
                  src={scanPreviewUrl}
                  alt="Sedang memindai bukti"
                  className="max-h-72 w-auto object-contain opacity-90"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[var(--royal-600)]/10"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-[var(--royal-500)] to-transparent shadow-[0_0_14px_3px_var(--royal-400)] animate-[ocrScan_1.8s_ease-in-out_infinite]"
                />
                <style>{`
                  @keyframes ocrScan {
                    0%, 100% { top: 4%; }
                    50% { top: 94%; }
                  }
                `}</style>
              </div>
            )}
            <p role="status" className="flex items-center justify-center gap-2 py-1 text-center text-xs font-medium text-[var(--royal-600)]">
              <ScanText className="h-4 w-4 animate-pulse" aria-hidden="true" />
              Sedang membaca bukti dengan OCR…
            </p>
          </div>
        ) : proofData ? (
          <div className="space-y-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3">
            {proofImageSrc && imgState !== 'error' && (
              <div className="flex max-h-72 justify-center overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)]">
                <img src={proofImageSrc} alt="Pratinjau bukti" className="max-h-72 w-auto object-contain" />
              </div>
            )}
            <div className="flex items-center justify-between gap-3 text-xs">
              <p className="text-[var(--text-muted)]">
                {proofData.message || (isManualMode ? 'Lengkapi detail transaksi secara manual.' : 'Data OCR sudah disalin ke formulir.')}
              </p>
              <button
                type="button"
                onClick={handleRemoveProof}
                className={`group inline-flex shrink-0 cursor-pointer items-center gap-1 font-medium text-[var(--cash-out)] hover:underline ${focusRing}`}
              >
                <Trash2 className={`h-3.5 w-3.5 ${ICON_HOVER}`} aria-hidden="true" />
                Hapus
              </button>
            </div>
          </div>
        ) : (
          <div>
            <input
              type="file"
              id={proofInputId}
              accept={PROOF_IMAGE_TYPES.join(',')}
              onChange={handleProofChange}
              className="peer sr-only"
            />
            <label
              htmlFor={proofInputId}
              className="group flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] p-5 text-center transition-colors hover:border-[color:var(--royal-500)] peer-focus-visible:border-[color:var(--royal-400)] peer-focus-visible:ring-2 peer-focus-visible:ring-[color:var(--royal-300)] motion-reduce:transition-none sm:p-6"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--royal-600)] shadow-[var(--shadow-royal-card)]">
                <Camera className={`h-6 w-6 ${ICON_HOVER}`} aria-hidden="true" />
              </span>
              <span>
                <span className="block text-[13px] font-semibold text-[var(--text-main)] sm:text-sm">Pilih foto bukti</span>
                <span className="mt-0.5 block text-xs text-[var(--text-muted)]">JPG, PNG, atau WebP</span>
              </span>
            </label>
          </div>
        )}
        {proofError && (
          <p role="alert" className="mt-3 text-xs font-medium text-[var(--cash-out)]">
            {proofError}
          </p>
        )}
      </Modal>

      {pairDialog !== 'idle' && (

        <Modal
          open={pairOpen}
          onClose={() => setPairDialog('closed')}
          Icon={QrCode}
          title="Pairing kamera HP"
          hint="Hubungkan HP sebagai kamera untuk memotret nota langsung"
          maxWidth="sm:max-w-xl"
          keepMounted
        >
          <PairPhonePanel isShiftActive={isShiftActive} onStatusChange={setPairConnected} />
        </Modal>
      )}
      {deleteTarget &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Konfirmasi hapus transaksi"
            onClick={() => !deleting && setDeleteTarget(null)}
            className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-5 shadow-xl space-y-4"
            >
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-[var(--text-main)]">Hapus transaksi ini?</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Transaksi <span className="font-semibold text-[var(--text-main)]">{deleteTarget.title || deleteTarget.category}</span> sebesar{' '}
                  <span className="font-semibold text-[var(--text-main)]">{formatRupiah(deleteTarget.amount)}</span> akan dihapus permanen dari database.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className={`h-9 cursor-pointer rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--surface-muted)] ${focusRing}`}
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className={`h-9 cursor-pointer rounded-xl bg-[var(--cash-out)] px-3.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 ${focusRing}`}
                >
                  {deleting ? 'Menghapus...' : 'Hapus'}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {zoomOpen && (historyProofUrl || proofImageSrc) &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Pratinjau bukti pembayaran"
            onClick={() => {
              setZoomOpen(false);
              setHistoryProofUrl('');
            }}
            className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
          >
            <button
              type="button"
              onClick={() => {
                setZoomOpen(false);
                setHistoryProofUrl('');
              }}
              aria-label="Tutup pratinjau"
              className={`absolute top-4 right-4 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25 ${focusRing}`}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <img
              src={historyProofUrl || proofImageSrc}
              alt="Bukti pembayaran diperbesar"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-[92vw] rounded-2xl bg-[var(--surface-card)] object-contain shadow-2xl"
            />
          </div>,
          document.body,
        )}
    </div>
  );
}
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  ImageOff,
  Paperclip,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sunset,
  Trash2,
  Wallet,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { formatRupiah } from '../data/mockData';
import { useTiltSurface } from '../hooks/useTiltSurface';
import { useMouseGlow } from '../hooks/useMouseGlow';
import OrbField, { OrbStyle, useOrbParallax, useOrbPulse } from '../components/ui/HeroOrbs';
import { useSmoothResize } from '../hooks/useSmoothResize';
import ColumnFilterSelect from '../components/ui/ColumnFilterSelect';
import EmptyNote from '../components/ui/EmptyNote';
import TxSearch from '../components/ui/TxSearch';
import {
  btnSecondary,
  card,
  ico,
  iconBtn,
  methodIcon,
  methodLabel,
  motion,
  ShiftTag
} from '../lib/ui';
import { printPdf } from '../lib/ExportPDF';
import ExportMenu from '../components/ui/ExportMenu';

// â”€â”€ Animasi masuk halaman (sama dengan Dashboard: EASE_OUT + stagger) â”€â”€â”€â”€â”€â”€â”€â”€â”€
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const BASE_DELAY = 150;
const STAGGER = 70;
const ENTER_MS = 700;
const SETTLE_MS = BASE_DELAY + 6 * STAGGER + ENTER_MS + 300; // setelah ini style animasi dilepas
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Subjudul satu baris: Rabu, 16 Desember 2026 · 17:16 WIB
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const date = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const dateShort = now.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const tz =
    new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short' }).formatToParts(now).find((x) => x.type === 'timeZoneName')?.value || '';
  return (
    <p className="flex min-w-0 flex-nowrap items-center gap-x-2 overflow-hidden whitespace-nowrap text-xs sm:text-sm xl:text-base text-[color:var(--glass-text-soft)] tabular-nums">
      <Sunset className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 text-[var(--text-inverse)]" aria-hidden="true" />
      <span className="hidden sm:inline">{date}</span>
      <span className="sm:hidden">{dateShort}</span>
      <span aria-hidden="true" className="text-[color:var(--glass-text-dim)]">
        ·
      </span>
      <time dateTime={now.toISOString()}>
        {time} {tz}
      </time>
    </p>
  );
}

// Tombol di atas latar hero (sama dengan kontrol hero di Dashboard)
const heroBtn =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[var(--surface-app)] px-3.5 text-sm max-sm:w-full sm:min-h-11 sm:justify-start sm:px-4 font-semibold text-[var(--text-main)] shadow-[var(--shadow-inset-hero)] outline-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-inset-hero-hover)] active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--ring-on-dark)] motion-reduce:transition-none';
const heroBtnGhost =
  'inline-flex min-h-10 items-center gap-2 rounded-2xl px-3 text-sm font-medium sm:min-h-11 text-[var(--text-inverse)] outline-none transition-all duration-200 hover:bg-[var(--glass-line)] active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--ring-on-dark)] motion-reduce:transition-none';

// Animasi hover icon: sama dengan halaman Transaksi/OCR. Dipasang di icon; elemen induknya harus punya class `group`.
const ICON_HOVER = 'transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transition-none';
const iconCls = (extra = '') => `${ico?.className ?? 'h-4 w-4'} ${extra} ${ICON_HOVER}`;

// â”€â”€ Pill: glow aksen mengikuti kursor saat hover; saat diklik glow mengembang jadi stroke penuh â”€â”€
// Glow digambar di wrapper (.glow-pill): ::after = cincin di tepi (stroke), ::before = halo tipis di luar.
//   field  : stroke penuh selama fokus / dropdown terbuka
//   active : stroke penuh selama state terpilih (menggantikan ring lama)
//   press  : stroke penuh hanya selama ditekan
const GLOW_CSS = `
@property --gr{syntax:'<length>';inherits:false;initial-value:150px}
.glow-pill{position:relative;isolation:isolate;border-radius:var(--pr,.75rem)}
.glow-pill::before,.glow-pill::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity 220ms ease}
.glow-pill::before{z-index:-1;background:radial-gradient(90px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%);filter:blur(7px)}
.glow-pill::after{--gr:150px;z-index:2;padding:1px;transition:opacity 220ms ease,padding 300ms ease,--gr 1200ms cubic-bezier(.3,.7,.3,1);background:radial-gradient(var(--gr) circle at var(--gx,50%) var(--gy,50%),var(--royal-500) calc(var(--gr)*.4),color-mix(in srgb,var(--royal-400) 45%,transparent) calc(var(--gr)*.62),transparent calc(var(--gr)*.8));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
.glow-pill:hover::before{opacity:.55}
.glow-pill:hover::after{opacity:1}
.glow-pill.glow-press:active::after,.glow-pill.is-active::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6)}
.glow-pill.is-active::after{padding:2px}
.glow-field:focus-within::after,.glow-field:has(:is(button[aria-haspopup],button[aria-expanded],[role="combobox"])[aria-expanded="true"])::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6);padding:2px}
.glow-pill :is(button[aria-haspopup],button[aria-expanded],[role="combobox"]){background-color:var(--surface-card)!important;border-radius:var(--pr,.75rem)!important}
.glow-pill :is(button[aria-haspopup],button[aria-expanded],[role="combobox"]):not([aria-expanded="true"]):not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
.glow-field :is(button[aria-haspopup],button[aria-expanded],[role="combobox"])[aria-expanded="true"],.glow-field :is(button[aria-haspopup],button[aria-expanded],[role="combobox"]):focus{border:1px solid transparent!important;box-shadow:none!important;outline:none!important}
@media (hover:none){.glow-pill::before,.glow-pill:not(.is-active):not(.glow-press:active):not(.glow-field:focus-within)::after{display:none}}
@media (prefers-reduced-motion:reduce){.glow-pill::before,.glow-pill::after{transition:none}}
`;

// ── Animasi arsip rekap tutup sesi: folder, panel detail, baris tabel ─────────
const ARC_BASE = BASE_DELAY + 4 * STAGGER + 260; // mulai setelah kartu arsip selesai muncul
const COLLAPSE_IN = 520;
const COLLAPSE_OUT = 420;
const ARCHIVE_CSS = `
@keyframes arc-rise{from{opacity:0;transform:translate3d(0,14px,0)}to{opacity:1;transform:none}}
@keyframes arc-row-in{from{opacity:0;transform:translate3d(0,8px,0)}to{opacity:1;transform:none}}
@keyframes arc-pop{0%{opacity:0;transform:scale(.8)}65%{opacity:1;transform:scale(1.07)}100%{opacity:1;transform:scale(1)}}
.arc-item{animation:arc-rise 700ms cubic-bezier(.22,1,.36,1) var(--d,0ms) backwards}
.arc-rise{animation:arc-rise 560ms cubic-bezier(.22,1,.36,1) var(--d,0ms) backwards}
.arc-pop{animation:arc-pop 520ms cubic-bezier(.22,1,.36,1) var(--d,0ms) backwards}
.arc-row{animation:arc-row-in 520ms cubic-bezier(.22,1,.36,1) var(--d,0ms) backwards;transition:background-color 220ms ease}
.arc-row:hover{background-color:color-mix(in srgb,var(--royal-50) 70%,transparent)}
.arc-folder{transition:border-color 260ms ease,background-color 260ms ease,box-shadow 400ms ease,transform 400ms cubic-bezier(.22,1,.36,1)}
.arc-folder:hover{transform:translateY(-1px);box-shadow:0 12px 26px -18px color-mix(in srgb,var(--royal-600) 55%,transparent)}
.arc-folder:active{transform:translateY(0) scale(.995);transition-duration:140ms}
.arc-tile{transition:background-color 300ms ease,color 300ms ease,transform 420ms cubic-bezier(.22,1,.36,1)}
.arc-folder:hover .arc-tile{transform:scale(1.06)}
.arc-ico{position:absolute;inset:0;margin:auto;transition:opacity 300ms ease,transform 480ms cubic-bezier(.22,1,.36,1)}
.arc-ico-open{opacity:0;transform:scale(.55) rotate(8deg)}
.arc-folder[data-open="true"] .arc-ico-closed{opacity:0;transform:scale(.55) rotate(-8deg)}
.arc-folder[data-open="true"] .arc-ico-open{opacity:1;transform:none}
.arc-chev{transition:transform 480ms cubic-bezier(.22,1,.36,1),color 250ms ease}
.arc-folder[data-open="true"] .arc-chev{transform:rotate(180deg);color:var(--royal-600)}
@keyframes arc-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}
.arc-skel{background:linear-gradient(100deg,var(--border-subtle) 30%,color-mix(in srgb,var(--surface-card) 75%,transparent) 50%,var(--border-subtle) 70%);background-size:200% 100%;animation:arc-shimmer 1.6s linear infinite}
.seg{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);width:fit-content;max-width:100%;padding:3px;border:1px solid var(--border-default);border-radius:10px;background:var(--surface-muted);box-shadow:inset 0 1px 4px rgba(15,23,42,.06)}
.seg-full{width:100%}
.seg-thumb{position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px)/var(--n));border-radius:7px;background:var(--royal-600);box-shadow:0 6px 14px -8px color-mix(in srgb,var(--royal-600) 70%,transparent);transform:translateX(calc(var(--i)*100%));transition:transform 420ms cubic-bezier(.22,1,.36,1)}
.seg-btn{position:relative;z-index:1;display:inline-flex;align-items:center;justify-content:center;min-height:2rem;padding:0 .875rem;border-radius:7px;font-size:13px;font-weight:500;white-space:nowrap;color:var(--text-muted);cursor:pointer;outline:none;transition:color 260ms ease}
.seg-btn:hover{color:var(--text-main)}
.seg-btn[aria-pressed="true"],.seg-btn[aria-pressed="true"]:hover{color:var(--text-inverse)}
.seg-btn:focus-visible{box-shadow:0 0 0 2px var(--royal-300)}
.sw{position:relative;flex:none;width:2.25rem;height:1.25rem;border-radius:999px;background:var(--border-default);transition:background-color 280ms ease}
.sw::after{content:'';position:absolute;top:2px;left:2px;width:1rem;height:1rem;border-radius:50%;background:var(--surface-card);box-shadow:0 1px 3px rgba(15,23,42,.25);transition:transform 320ms cubic-bezier(.22,1,.36,1)}
.sw[data-on="true"]{background:var(--royal-600)}
.sw[data-on="true"]::after{transform:translateX(1rem)}
.radio-dot{position:relative;flex:none;width:1.125rem;height:1.125rem;border-radius:50%;border:1.5px solid var(--border-default);background:var(--surface-card);transition:border-color 240ms ease,background-color 240ms ease,box-shadow 240ms ease}
.radio-dot::after{content:'';position:absolute;inset:3px;border-radius:50%;background:var(--text-inverse);transform:scale(0);transition:transform 320ms cubic-bezier(.22,1,.36,1)}
.radio-dot[data-on="true"]{border-color:var(--royal-600);background:var(--royal-600)}
.radio-dot[data-on="true"]::after{transform:scale(1)}
.rad:focus-visible + .radio-dot{box-shadow:0 0 0 3px color-mix(in srgb,var(--royal-500) 35%,transparent)}
.col-chip{display:inline-flex;align-items:center;height:2rem;padding:0 .75rem;border:1px solid var(--border-default);border-radius:8px;background:var(--surface-card);font-size:13px;font-weight:500;color:var(--text-muted);cursor:pointer;outline:none;transition:border-color 220ms ease,background-color 220ms ease,color 220ms ease,transform 160ms ease}
.col-chip:hover{border-color:var(--royal-300);color:var(--text-main)}
.col-chip:active{transform:scale(.97)}
.col-chip:focus-visible{box-shadow:0 0 0 2px var(--royal-300)}
.col-chip[aria-pressed="true"]{border-color:var(--royal-300);background:var(--royal-50);color:var(--royal-700)}
.col-chip .ck{width:.875rem;height:.875rem;margin-right:.375rem;flex:none;transition:width 260ms cubic-bezier(.22,1,.36,1),margin 260ms cubic-bezier(.22,1,.36,1),opacity 200ms ease}
.col-chip[aria-pressed="false"] .ck{width:0;margin-right:0;opacity:0}
.th-sort{display:inline-flex;align-items:center;gap:.375rem;padding:.25rem .5rem;margin:-.25rem -.5rem;border-radius:6px;font-weight:500;color:inherit;cursor:pointer;outline:none;transition:color 200ms ease,background-color 200ms ease}
.th-sort:hover{color:var(--text-main);background:color-mix(in srgb,var(--royal-50) 85%,transparent)}
.th-sort:focus-visible{box-shadow:0 0 0 2px var(--royal-300)}
.th-sort[data-dir]{color:var(--text-main)}
.th-sort .sicon{position:relative;flex:none;width:.875rem;height:.875rem}
.th-sort .sicon svg{position:absolute;inset:0;width:100%;height:100%;transition:opacity 220ms ease,transform 400ms cubic-bezier(.22,1,.36,1)}
.th-sort .si-none{opacity:.4}
.th-sort:hover .si-none{opacity:.85}
.th-sort .si-dir{opacity:0;transform:rotate(-90deg) scale(.6);color:var(--royal-600)}
.th-sort[data-dir] .si-none{opacity:0;transform:scale(.6)}
.th-sort[data-dir="asc"] .si-dir{opacity:1;transform:none}
.th-sort[data-dir="desc"] .si-dir{opacity:1;transform:rotate(180deg)}
.arc-trigger{display:inline-flex;align-items:center;gap:.5rem;height:2rem;padding:0 .75rem;border:1px solid var(--border-default);border-radius:8px;background:var(--surface-card);font-size:13px;cursor:pointer;outline:none;transition:border-color 220ms ease,box-shadow 220ms ease}
.arc-trigger:hover{border-color:var(--royal-300)}
.arc-trigger[aria-expanded="true"]{border-color:var(--royal-500);box-shadow:0 0 0 3px color-mix(in srgb,var(--royal-500) 18%,transparent)}
.arc-trigger:focus-visible{box-shadow:0 0 0 2px var(--royal-300)}
.arc-opt{display:flex;width:100%;align-items:center;justify-content:space-between;gap:.75rem;padding:.5rem .625rem;border-radius:6px;font-size:13px;color:var(--text-main);text-align:left;cursor:pointer;outline:none;transition:background-color 160ms ease}
.arc-opt:hover,.arc-opt:focus-visible{background:var(--surface-muted)}
.arc-opt[aria-selected="true"]{font-weight:600;color:var(--royal-700)}
.arc-opt .ck{width:.875rem;height:.875rem;flex:none;opacity:0;transform:scale(.4);transition:opacity 200ms ease,transform 320ms cubic-bezier(.22,1,.36,1)}
.arc-opt[aria-selected="true"] .ck{opacity:1;transform:none;color:var(--royal-600)}
@media (prefers-reduced-motion:reduce){
.arc-item,.arc-rise,.arc-pop,.arc-row{animation:none!important}
.arc-skel{animation:none!important}
.arc-folder,.arc-tile,.arc-ico,.arc-chev,.arc-row,.seg-thumb,.seg-btn,.sw,.sw::after,.radio-dot,.radio-dot::after,.col-chip,.col-chip .ck,.th-sort,.th-sort svg,.arc-trigger,.arc-opt,.arc-opt .ck{transition:none!important}
.arc-folder:hover,.arc-folder:hover .arc-tile{transform:none}
}
`;

// Buka/tutup mulus: tinggi dianimasikan lewat grid-template-rows (tanpa mengukur tinggi),
// konten tetap ter-render sampai animasi tutup selesai. Overflow dilepas saat terbuka penuh
// supaya dropdown (mis. menu Ekspor) tidak terpotong.
function Collapsible({ open, children }) {
  const [phase, setPhase] = useState(open ? 'open' : 'closed'); // closed | enter | opening | open | closing
  useEffect(() => {
    let id1;
    let id2;
    let timer;
    if (open) {
      if (prefersReducedMotion()) {
        setPhase('open');
        return undefined;
      }
      setPhase((p) => (p === 'closed' ? 'enter' : p));
      id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => setPhase('opening'));
      });
      timer = setTimeout(() => setPhase('open'), COLLAPSE_IN + 60);
    } else {
      if (prefersReducedMotion()) {
        setPhase('closed');
        return undefined;
      }
      setPhase((p) => (p === 'closed' ? p : 'closing'));
      timer = setTimeout(() => setPhase('closed'), COLLAPSE_OUT + 40);
    }
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
      clearTimeout(timer);
    };
  }, [open]);

  if (phase === 'closed') return null;
  const expanded = phase === 'opening' || phase === 'open';
  const instant = prefersReducedMotion();
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: expanded ? '1fr' : '0fr',
        opacity: expanded ? 1 : 0,
        transform: expanded ? 'none' : 'translateY(-6px)',
        transition: instant
          ? 'none'
          : expanded
            ? `grid-template-rows ${COLLAPSE_IN}ms ${EASE_OUT}, opacity 360ms ease 60ms, transform ${COLLAPSE_IN}ms ${EASE_OUT}`
            : `grid-template-rows ${COLLAPSE_OUT}ms cubic-bezier(.4,0,.2,1), opacity 240ms ease, transform ${COLLAPSE_OUT}ms cubic-bezier(.4,0,.2,1)`
      }}
    >
      <div style={{ minHeight: 0, minWidth: 0, overflow: phase === 'open' ? 'visible' : 'hidden' }}>
        <div className="pt-2">{children()}</div>
      </div>
    </div>
  );
}

// Angka menghitung naik dari 0 (ease-out) saat pertama tampil, dan bergeser mulus bila nilainya berubah.
function CountUp({ value, delay = 0, duration = 1100, format, className }) {
  const target = Number(value);
  const valid = Number.isFinite(target);
  const [shown, setShown] = useState(() => (valid && !prefersReducedMotion() ? 0 : target));
  const fromRef = useRef(shown);
  const firstRef = useRef(true);
  useEffect(() => {
    if (!valid) return undefined;
    if (prefersReducedMotion()) {
      fromRef.current = target;
      setShown(target);
      return undefined;
    }
    const from = fromRef.current;
    if (from === target) return undefined;
    let raf;
    let t0 = null;
    const tick = (now) => {
      if (t0 === null) t0 = now;
      const p = Math.min(1, (now - t0) / duration);
      const v = p === 1 ? target : from + (target - from) * (1 - (1 - p) ** 4);
      fromRef.current = v;
      setShown(v);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    const timer = setTimeout(
      () => {
        firstRef.current = false;
        raf = requestAnimationFrame(tick);
      },
      firstRef.current ? delay : 0
    );
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, valid, delay, duration]);
  const out = valid ? Math.round(shown) : value;
  return <span className={className}>{format ? format(out) : out}</span>;
}

// ── Komponen kontrol: segmen bergeser, saklar, panel lipat, menu urutan ────────
function Segmented({ label, value, options, onChange, full = false }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="group" aria-label={label} className={`seg ${full ? 'seg-full' : ''}`} style={{ '--n': options.length, '--i': idx }}>
      <span aria-hidden="true" className="seg-thumb" />
      {options.map((opt) => (
        <button key={opt.value} type="button" aria-pressed={value === opt.value} onClick={() => onChange(opt.value)} className="seg-btn">
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label, hint }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-center justify-between gap-4 px-3.5 py-3 text-left outline-none transition-colors duration-200 hover:bg-[var(--surface-muted)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--royal-300)] motion-reduce:transition-none"
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-[var(--text-main)]">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">{hint}</span> : null}
      </span>
      <span aria-hidden="true" className="sw" data-on={checked} />
    </button>
  );
}

// Panel lipat yang selalu ter-mount: tinggi dianimasikan, isi yang tertutup tidak bisa difokus.
function Expand({ open, children }) {
  const instant = prefersReducedMotion();
  const [clip, setClip] = useState(!open);
  useEffect(() => {
    if (!open) {
      setClip(true);
      return undefined;
    }
    const t = setTimeout(() => setClip(false), instant ? 0 : 480);
    return () => clearTimeout(t);
  }, [open, instant]);
  return (
    <div
      aria-hidden={!open}
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        transition: instant ? 'none' : `grid-template-rows 460ms ${EASE_OUT}, opacity ${open ? 320 : 200}ms ease`
      }}
    >
      <div
        style={{
          minHeight: 0,
          minWidth: 0,
          overflow: clip ? 'hidden' : 'visible',
          visibility: open ? 'visible' : 'hidden',
          transition: instant ? 'none' : `visibility 0s linear ${open ? 0 : 460}ms`
        }}
      >
        {children}
      </div>
    </div>
  );
}

function SortMenu({ label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const rootRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    let id1;
    let id2;
    let timer;
    if (open) {
      setMounted(true);
      id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => setShown(true));
      });
    } else {
      setShown(false);
      timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : 220);
    }
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
      clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        rootRef.current?.querySelector('.arc-trigger')?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="arc-trigger"
      >
        <ArrowUpDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
        <span className="text-[var(--text-muted)]">{label}</span>
        <span className="font-medium text-[var(--text-main)]">{current.label}</span>
        <ChevronDown
          className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: open ? 'rotate(180deg)' : 'none' }}
          aria-hidden="true"
        />
      </button>
      {mounted && (
        <div
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute right-0 z-30 mt-2 min-w-[13.5rem] rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] p-1 shadow-[0_16px_36px_-14px_rgba(15,23,42,0.22),0_4px_10px_-4px_rgba(15,23,42,0.08)]"
          style={{
            transformOrigin: 'top right',
            opacity: shown ? 1 : 0,
            transform: shown ? 'none' : 'translateY(-6px) scale(0.97)',
            transition: prefersReducedMotion() ? 'none' : `opacity 180ms ease, transform 280ms ${EASE_OUT}`
          }}
        >
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className="arc-opt"
            >
              {o.label}
              <Check className="ck" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FormatCard({ active, onSelect, icon: Icon, title, desc }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={`group flex items-start gap-3 rounded-lg border p-3.5 text-left outline-none transition-[border-color,background-color,box-shadow,transform] duration-300 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-[0.99] motion-reduce:transition-none ${active
        ? 'border-[color:var(--royal-500)] bg-[var(--royal-50)] shadow-[0_10px_22px_-18px_var(--royal-600)]'
        : 'border-[var(--border-default)] bg-[var(--surface-card)] hover:border-[color:var(--royal-300)]'
        }`}
    >
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors duration-300 motion-reduce:transition-none ${active
          ? 'bg-[var(--royal-600)] text-[var(--text-inverse)]'
          : 'bg-[var(--surface-muted)] text-[var(--text-muted)] group-hover:text-[var(--royal-600)]'
          }`}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold text-[var(--text-main)]">{title}</span>
        <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">{desc}</span>
      </span>
    </button>
  );
}

function trackGlow(e) {
  const el = e.currentTarget;
  // Saat sudah aktif/fokus, titik pusat dikunci di titik klik supaya stroke penuh tidak bergeser mengikuti kursor.
  if (el.matches('.glow-field:focus-within, .is-active')) return;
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

function GlowPill({ radius = '0.75rem', className = '', field = false, active = false, press = false, children }) {
  return (
    <div
      className={`glow-pill ${field ? 'glow-field' : ''} ${active ? 'is-active' : ''} ${press ? 'glow-press' : ''} ${className}`}
      style={{ '--pr': radius }}
      onMouseMove={trackGlow}
      onPointerDown={pressGlow}
    >
      {children}
    </div>
  );
}

// Skala tipografi kartu (seragam dengan Dashboard):
//   judul 18px semibold · subjudul 14px muted
function CardHeader({ title, hint, right }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2 sm:mb-5">
      <div className="min-w-[11rem] flex-1">
        <h2 className="text-base font-semibold leading-snug text-[var(--text-main)] sm:text-lg">{title}</h2>
        {hint && <p className="mt-1 text-xs leading-snug text-[var(--text-muted)] sm:text-sm">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';
const linkBtn = `cursor-pointer rounded-md px-1 py-0.5 max-sm:min-h-8 max-sm:px-2 text-[13px] font-medium underline underline-offset-2 ${motion} ${focusRing}`;

const SHIFT_OPTIONS = [
  { value: 'pagi', label: 'Pagi' },
  { value: 'siang', label: 'Siang' }
];
const SHIFT_TABS = [{ value: 'semua', label: 'Semua' }, ...SHIFT_OPTIONS];
const RANGE_PILLS = ['7-hari', 'bulan-ini', 'semua'];
const RANGE_LABEL = { '7-hari': '7 hari terakhir', 'bulan-ini': 'Bulan ini', semua: 'Semua tanggal' };
const STEP_BTN =
  'grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl text-[var(--text-muted)] outline-none transition-colors hover:text-[var(--text-main)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[color:var(--royal-300)] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none';
const PAGE_SIZES = [10, 15, 20]; // jumlah transaksi per halaman daftar

// Tanggal transaksi berformat ISO (YYYY-MM-DD), jadi bisa dibandingkan langsung sebagai teks.
const toKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const shiftDay = (key, n) => {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
};
const fmtDay = (key) =>
  fromKey(key).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
function dateRangeOf(preset) {
  const now = new Date();
  const day = (offset) => toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  switch (preset) {
    case 'hari-ini':
      return [day(0), day(0)];
    case 'kemarin':
      return [day(-1), day(-1)];
    case '7-hari':
      return [day(-6), day(0)];
    case 'bulan-ini':
      return [toKey(new Date(now.getFullYear(), now.getMonth(), 1)), toKey(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
    default:
      return null; // semua tanggal
  }
}

const METHOD_OPTIONS = [
  { value: 'tunai', label: 'Tunai' },
  { value: 'qris', label: 'QRIS' },
  { value: 'transfer', label: 'Transfer' }
];
const TYPE_OPTIONS = [
  { value: 'pemasukan', label: 'Pemasukan' },
  { value: 'pengeluaran', label: 'Pengeluaran' }
];

// Metadata kolom: teks untuk filter, fungsi sort, dan tampilan (sama seperti Dashboard).
const COLUMNS = [
  {
    key: 'waktu',
    label: 'Waktu dan shift',
    noFilter: true, // difilter lewat pilihan tanggal dan shift di atas daftar
    text: (t) => t.date || '',
    sort: (t) => `${t.date || ''} ${t.time || ''}`
  },
  { key: 'keterangan', label: 'Keterangan', noSort: true, noFilter: true },
  {
    key: 'metode',
    label: 'Metode',
    noFilter: true, // difilter lewat "Filter lain"
    text: (t) => methodLabel[t.paymentMethod || 'tunai'] || t.paymentMethod || '',
    sort: (t) => methodLabel[t.paymentMethod || 'tunai'] || t.paymentMethod || ''
  },
  {
    key: 'nominal',
    label: 'Nominal',
    noFilter: true,
    align: 'right',
    sort: (t) => Number(t.amount || 0) * (t.type === 'pengeluaran' ? -1 : 1)
  },
  {
    key: 'bukti',
    label: 'Bukti',
    align: 'center',
    text: (t) => ((t.proofUrl || t.hasProof || t.paymentProofId) ? 'Terlampir' : 'Tanpa nota'),
    sort: (t) => ((t.proofUrl || t.hasProof || t.paymentProofId) ? 'Terlampir' : 'Tanpa nota')
  },
  { key: 'aksi', label: 'Aksi', noSort: true, noFilter: true, align: 'center', ownerOnly: true }
];

const alignClass = (col) =>
  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : '';
// Kolom rata kiri hanya diberi jarak kanan (seperti tabel Dashboard); kolom rata kanan/tengah diberi jarak dua sisi.
const padClass = (col) => (col.align ? 'px-3' : 'pr-3');

// â”€â”€ Ekspor CSV â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const dayOf = (t) => String(t.date || '').slice(0, 10);
const hasProofOf = (t) => !!(t.proofUrl || t.hasProof || t.paymentProofId);

const EXPORT_COLUMNS = [
  { key: 'tanggal', label: 'Tanggal', get: (t) => dayOf(t) },
  { key: 'jam', label: 'Jam', get: (t) => t.time || '' },
  { key: 'shift', label: 'Shift', get: (t) => (t.shift ? t.shift.charAt(0).toUpperCase() + t.shift.slice(1) : '') },
  { key: 'id', label: 'ID transaksi', get: (t) => t.id },
  { key: 'keterangan', label: 'Keterangan', get: (t) => t.title },
  { key: 'kategori', label: 'Kategori', get: (t) => t.category },
  { key: 'referensi', label: 'Referensi', get: (t) => t.referenceId },
  { key: 'metode', label: 'Metode', get: (t) => methodLabel[t.paymentMethod || 'tunai'] || t.paymentMethod || '' },
  { key: 'jenis', label: 'Jenis', get: (t) => (t.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan') },
  {
    key: 'nominal',
    label: 'Nominal',
    get: (t, o) => Number(t.amount || 0) * (o.minus && t.type === 'pengeluaran' ? -1 : 1)
  },
  { key: 'bukti', label: 'Bukti', get: (t) => (hasProofOf(t) ? 'Terlampir' : 'Tanpa nota') },
  { key: 'tinjau', label: 'Perlu ditinjau', get: (t) => (t.isDuplicate ? 'Ya' : '') }
];
const COMPACT_COLUMNS = ['tanggal', 'jam', 'keterangan', 'metode', 'jenis', 'nominal'];

const ARCHIVE_SHIFT_OPTIONS = [
  { value: 'all', label: 'Semua' },
  { value: 'pagi', label: 'Pagi' },
  { value: 'siang', label: 'Siang' }
];
const ARCHIVE_SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'oldest', label: 'Terlama' },
  { value: 'highest', label: 'Kas bersih tertinggi' },
  { value: 'lowest', label: 'Kas bersih terendah' }
];

// Kolom tabel detail rekap: nilai yang dipakai untuk mengurutkan tiap kolom.
const proofRank = (t) =>
  String(t.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && t.proofUrl
    ? 2
    : String(t.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && (t.hasProof || t.paymentProofId)
      ? 1
      : 0;
const DETAIL_COLS = [
  { key: 'nama', label: 'Nama', get: (t) => t.title || '' },
  { key: 'kategori', label: 'Kategori', get: (t) => t.category || '' },
  {
    key: 'metode',
    label: 'Metode',
    get: (t) => methodLabel[String(t.paymentMethod || 'tunai').toLowerCase()] || t.paymentMethod || 'Tunai'
  },
  { key: 'waktu', label: 'Waktu', get: (t) => t.time || '' },
  { key: 'keterangan', label: 'Keterangan', get: (t) => t.notes || '' },
  { key: 'nominal', label: 'Nominal', align: 'right', get: (t) => Number(t.amount || 0) * (t.type === 'pengeluaran' ? -1 : 1) },
  { key: 'bukti', label: 'Bukti', align: 'center', get: proofRank }
];
const DEFAULT_DETAIL_SORT = { key: null, dir: 'asc', n: 0 };
function sortDetailRows(list, sort) {
  if (!sort.key) return list;
  const col = DETAIL_COLS.find((c) => c.key === sort.key);
  if (!col) return list;
  const dir = sort.dir === 'desc' ? -1 : 1;
  return list.toSorted((a, b) => {
    const av = col.get(a);
    const bv = col.get(b);
    const cmp =
      typeof av === 'number' && typeof bv === 'number'
        ? av - bv
        : String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' });
    return cmp * dir;
  });
}

function buildCsv(rows, cols, { sep, minus, totals }) {
  const cell = (v) => {
    if (typeof v === 'number') return sep === ';' ? String(v).replace('.', ',') : String(v);
    let str = String(v ?? '');
    if (/^[=+\-@]/.test(str)) str = `'${str}`; // cegah teks terbaca sebagai rumus di Excel
    return str.includes(sep) || /["\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = [cols.map((c) => cell(c.label)).join(sep)];
  rows.forEach((t) => lines.push(cols.map((c) => cell(c.get(t, { minus }))).join(sep)));
  if (totals) {
    let masuk = 0;
    let keluar = 0;
    rows.forEach((t) => {
      if (t.type === 'pengeluaran') keluar += Number(t.amount || 0);
      else masuk += Number(t.amount || 0);
    });
    lines.push('');
    lines.push([cell('Jumlah transaksi'), cell(rows.length)].join(sep));
    lines.push([cell('Total pemasukan'), cell(masuk)].join(sep));
    lines.push([cell('Total pengeluaran'), cell(keluar)].join(sep));
    lines.push([cell('Kas bersih'), cell(masuk - keluar)].join(sep));
  }
  return lines.join('\r\n');
}

function saveCsv(csv, filename) {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }); // BOM agar Excel membaca UTF-8
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const exportSelectCls =
  'h-10 w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-[13px] text-[var(--text-main)] outline-none transition-[border-color,box-shadow] duration-200 hover:border-[color:var(--royal-300)] focus-visible:border-[color:var(--royal-500)] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] motion-reduce:transition-none';
const btnPrimaryCls =
  'group relative inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--royal-600)] px-5 text-sm font-semibold text-[var(--text-inverse)] shadow-[0_10px_20px_-12px_var(--royal-600)] outline-none transition-all duration-200 hover:-translate-y-px hover:shadow-[0_14px_24px_-12px_var(--royal-600)] active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:translate-y-0 motion-reduce:transition-none';

function ScopeOption({ checked, onSelect, title, meta, children }) {
  return (
    <div
      className={`rounded-lg border transition-[border-color,background-color,box-shadow] duration-300 motion-reduce:transition-none ${checked
        ? 'border-[color:var(--royal-500)] bg-[var(--royal-50)] shadow-[0_10px_22px_-18px_var(--royal-600)]'
        : 'border-[var(--border-default)] bg-[var(--surface-card)] hover:border-[color:var(--royal-300)]'
        }`}
    >
      <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3">
        <input type="radio" name="export-scope" checked={checked} onChange={onSelect} className="rad sr-only" />
        <span aria-hidden="true" className="radio-dot" data-on={checked} />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[13px] font-medium text-[var(--text-main)]">{title}</span>
          {meta ? <span className="text-xs tabular-nums text-[var(--text-muted)]">{meta}</span> : null}
        </span>
      </label>
      {children ? (
        <Expand open={checked}>
          <div className="px-3.5 pb-3.5 pl-[2.75rem] text-xs leading-relaxed text-[var(--text-muted)]">{children}</div>
        </Expand>
      ) : null}
    </div>
  );
}

export function ExportModal({ open, onClose, transactions, viewRows, viewDetail, viewSlug, defaultDay }) {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const titleId = useId();

  const [scope, setScope] = useState('tampilan'); // tampilan | rentang | semua
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [xShift, setXShift] = useState('semua');
  const [xType, setXType] = useState('semua');
  const [xMethod, setXMethod] = useState('semua');
  const [xProof, setXProof] = useState('semua');
  const [cols, setCols] = useState(() => Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, true])));
  const [format, setFormat] = useState('csv'); // csv | pdf
  const [sep, setSep] = useState(';');
  const [order, setOrder] = useState('desc');
  const [minus, setMinus] = useState(false);
  const [totals, setTotals] = useState(false);
  const [fileName, setFileName] = useState('');

  // Fade + naik halus; tetap ter-mount selama animasi keluar.
  useEffect(() => {
    if (open) {
      setMounted(true);
      let id2;
      const id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(id1);
        cancelAnimationFrame(id2);
      };
    }
    setShown(false);
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : 240);
    return () => clearTimeout(timer);
  }, [open]);

  // Setiap dibuka: mulai dari "sesuai tampilan" (atau "semua" bila tampilan kosong). Pilihan kolom & format diingat.
  useEffect(() => {
    if (!open) return;
    setScope(viewRows.length ? 'tampilan' : 'semua');
    setFrom(defaultDay);
    setTo(defaultDay);
    setXShift('semua');
    setXType('semua');
    setXMethod('semua');
    setXProof('semua');
    setFileName('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape, fokus terjebak di dialog, scroll halaman dikunci, fokus dikembalikan setelah tutup.
  useEffect(() => {
    if (!open || !mounted) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open, mounted, onClose]);

  const [lo, hi] = from && to && from > to ? [to, from] : [from, to];

  const rows = useMemo(() => {
    let list = viewRows;
    if (scope !== 'tampilan') {
      list = transactions.filter((t) => {
        if (scope === 'rentang') {
          const day = dayOf(t);
          if (!day || (lo && day < lo) || (hi && day > hi)) return false;
        }
        if (xShift !== 'semua' && t.shift !== xShift) return false;
        if (xType !== 'semua' && t.type !== xType) return false;
        if (xMethod !== 'semua' && (t.paymentMethod || 'tunai') !== xMethod) return false;
        if (xProof === 'ada' && !hasProofOf(t)) return false;
        if (xProof === 'tanpa' && hasProofOf(t)) return false;
        return true;
      });
    }
    const key = (t) => `${dayOf(t)} ${t.time || ''}`;
    const sorted = list.toSorted((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
    return order === 'desc' ? sorted.reverse() : sorted;
  }, [scope, viewRows, transactions, lo, hi, xShift, xType, xMethod, xProof, order]);

  const selectedCols = EXPORT_COLUMNS.filter((c) => cols[c.key]);
  const preview = useMemo(
    () => (selectedCols.length ? buildCsv(rows.slice(0, 2), selectedCols, { sep, minus, totals: false }) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, cols, sep, minus]
  );

  if (!mounted) return null;

  const autoName =
    scope === 'tampilan'
      ? `riwayat-transaksi-${viewSlug}`
      : scope === 'rentang'
        ? `riwayat-transaksi-${[lo, hi].filter(Boolean).join('_') || 'rentang'}`
        : 'riwayat-transaksi-semua';
  const cleanName = fileName.replace(/[\\/:*?"<>|]+/g, '-').replace(/\.(csv|pdf)$/i, '').trim();
  const canDownload = rows.length > 0 && selectedCols.length > 0;
  const blockedHint = !rows.length ? 'Tidak ada transaksi pada pilihan ini.' : !selectedCols.length ? 'Pilih minimal satu kolom.' : '';

  const download = () => {
    if (!canDownload) return;
    if (format === 'pdf') {
      printPdf(rows, selectedCols, {
        minus,
        totals,
        title: cleanName || autoName,
        scopeLabel: scope === 'tampilan' ? 'Sesuai tampilan' : scope === 'rentang' ? `${lo || '…'} – ${hi || '…'}` : 'Semua transaksi'
      });
    } else {
      saveCsv(buildCsv(rows, selectedCols, { sep, minus, totals }), `${cleanName || autoName}.csv`);
    }
    onClose();
  };

  const noMotion = prefersReducedMotion();
  const fieldLabel = 'mb-1.5 block text-xs text-[var(--text-muted)]';
  const sectionTitle = 'text-sm font-semibold text-[var(--text-main)]';
  const sectionHint = 'mt-0.5 text-xs text-[var(--text-muted)]';
  const section = 'arc-rise border-t border-[var(--border-subtle)] py-5 first:border-t-0 first:pt-4';
  const chipStat =
    'inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1 text-xs tabular-nums text-[var(--text-muted)]';

  return createPortal(
    <div
      className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
      style={{ opacity: shown ? 1 : 0, transition: noMotion ? 'none' : 'opacity 220ms ease' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${card} flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden !p-0 shadow-[0_24px_56px_-20px_rgba(15,23,42,0.28),0_8px_20px_-8px_rgba(15,23,42,0.12)]`}
        style={{
          opacity: shown ? 1 : 0,
          transform: shown ? 'none' : 'translateY(14px) scale(0.96)',
          transition: noMotion ? 'none' : `transform 380ms ${EASE_OUT}, opacity 240ms ease`
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--royal-50)] text-[var(--royal-600)]">
              <Download className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id={titleId} className="text-base font-semibold leading-6 text-[var(--text-main)]">
                Ekspor Data
              </h3>
              <p className="text-xs leading-4 text-[var(--text-muted)]">Pilih data, kolom, dan format file sebelum mengunduh.</p>
            </div>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className={`${iconBtn} group shrink-0`} aria-label="Tutup">
            <X {...ico} className={iconCls()} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6">
          <section className={section} style={{ '--d': '60ms' }}>
            <h4 className={sectionTitle}>Data yang diekspor</h4>
            <p className={`${sectionHint} mb-3`}>Tentukan transaksi yang dimasukkan ke dalam file.</p>
            <div className="space-y-2" role="radiogroup" aria-label="Data yang diekspor">
              <ScopeOption
                checked={scope === 'tampilan'}
                onSelect={() => setScope('tampilan')}
                title="Sesuai tampilan saat ini"
                meta={`${viewRows.length} transaksi`}
              >
                {viewDetail}. Termasuk pencarian dan filter lain yang sedang aktif.
              </ScopeOption>
              <ScopeOption
                checked={scope === 'rentang'}
                onSelect={() => setScope('rentang')}
                title="Rentang tanggal"
                meta={scope === 'rentang' ? `${rows.length} transaksi` : ''}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label className="flex items-center gap-2">
                    Dari
                    <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={`${exportSelectCls} w-auto`} />
                  </label>
                  <label className="flex items-center gap-2">
                    Sampai
                    <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={`${exportSelectCls} w-auto`} />
                  </label>
                </div>
              </ScopeOption>
              <ScopeOption
                checked={scope === 'semua'}
                onSelect={() => setScope('semua')}
                title="Semua transaksi"
                meta={`${transactions.length} transaksi`}
              >
                Seluruh riwayat, tanpa batas tanggal.
              </ScopeOption>
            </div>
          </section>

          <Expand open={scope !== 'tampilan'}>
            <section className="border-t border-[var(--border-subtle)] py-5">
              <h4 className={sectionTitle}>Saring data</h4>
              <p className={`${sectionHint} mb-3`}>Persempit transaksi yang akan diekspor.</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label>
                  <span className={fieldLabel}>Shift</span>
                  <select value={xShift} onChange={(e) => setXShift(e.target.value)} className={exportSelectCls}>
                    <option value="semua">Semua shift</option>
                    {SHIFT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={fieldLabel}>Jenis kas</span>
                  <select value={xType} onChange={(e) => setXType(e.target.value)} className={exportSelectCls}>
                    <option value="semua">Semua jenis</option>
                    {TYPE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={fieldLabel}>Metode</span>
                  <select value={xMethod} onChange={(e) => setXMethod(e.target.value)} className={exportSelectCls}>
                    <option value="semua">Semua metode</option>
                    {METHOD_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className={fieldLabel}>Bukti</span>
                  <select value={xProof} onChange={(e) => setXProof(e.target.value)} className={exportSelectCls}>
                    <option value="semua">Semua bukti</option>
                    <option value="ada">Terlampir</option>
                    <option value="tanpa">Tanpa nota</option>
                  </select>
                </label>
              </div>
            </section>
          </Expand>

          <section className={section} style={{ '--d': '120ms' }}>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className={sectionTitle}>Kolom</h4>
                <p className={sectionHint}>
                  <span className="tabular-nums">{selectedCols.length}</span> dari {EXPORT_COLUMNS.length} kolom dipilih.
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCols(Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, true])))}
                  className={`${linkBtn} text-[var(--royal-600)]`}
                >
                  Pilih semua
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCols(Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, COMPACT_COLUMNS.includes(c.key)])))
                  }
                  className={`${linkBtn} text-[var(--royal-600)]`}
                >
                  Ringkas
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {EXPORT_COLUMNS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={!!cols[c.key]}
                  onClick={() => setCols((prev) => ({ ...prev, [c.key]: !prev[c.key] }))}
                  className="col-chip"
                >
                  <Check className="ck" aria-hidden="true" />
                  {c.label}
                </button>
              ))}
            </div>
          </section>

          <section className={section} style={{ '--d': '180ms' }}>
            <h4 className={sectionTitle}>Format file</h4>
            <p className={`${sectionHint} mb-3`}>CSV untuk diolah di spreadsheet, PDF untuk dicetak atau diarsipkan.</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Jenis file">
              <FormatCard
                active={format === 'csv'}
                onSelect={() => setFormat('csv')}
                icon={FileSpreadsheet}
                title="CSV (.csv)"
                desc="Dibuka di Excel atau Google Sheets."
              />
              <FormatCard
                active={format === 'pdf'}
                onSelect={() => setFormat('pdf')}
                icon={FileText}
                title="PDF (.pdf)"
                desc="Dokumen siap cetak lewat jendela cetak browser."
              />
            </div>

            <Expand open={format === 'csv'}>
              <div className="pt-4">
                <span className={fieldLabel}>Pemisah kolom</span>
                <Segmented
                  label="Pemisah kolom"
                  value={sep}
                  onChange={setSep}
                  options={[
                    { value: ';', label: 'Titik koma ( ; )' },
                    { value: ',', label: 'Koma ( , )' }
                  ]}
                />
                <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                  Excel berbahasa Indonesia biasanya membaca titik koma. Google Sheets membaca keduanya.
                </p>
              </div>
            </Expand>

            <div className="pt-4">
              <span className={fieldLabel}>Urutan transaksi</span>
              <Segmented
                label="Urutan transaksi"
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'desc', label: 'Terbaru dulu' },
                  { value: 'asc', label: 'Terlama dulu' }
                ]}
              />
            </div>

            <div className="mt-4 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-lg border border-[var(--border-default)]">
              <Switch
                checked={minus}
                onChange={setMinus}
                label="Pengeluaran sebagai angka minus"
                hint="Nominal pengeluaran ditulis dengan tanda minus di file."
              />
              <Switch
                checked={totals}
                onChange={setTotals}
                label="Ringkasan total"
                hint="Menambahkan total pemasukan, pengeluaran, dan kas bersih di bagian bawah."
              />
            </div>

            <label className="mt-4 block">
              <span className={fieldLabel}>Nama file</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder={autoName}
                  className={exportSelectCls}
                />
                <span className="shrink-0 text-[13px] text-[var(--text-muted)]">.{format}</span>
              </div>
            </label>
          </section>

          <section className={`${section} !pb-6`} style={{ '--d': '240ms' }}>
            <Expand open={format === 'csv'}>
              <div>
                <h4 className={`${sectionTitle} mb-2`}>Pratinjau isi file</h4>
                <pre className="max-h-28 overflow-auto rounded-lg border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 font-mono text-[11px] leading-5 text-[var(--text-main)] shadow-[inset_0_2px_6px_rgba(15,23,42,0.06)]">
                  {selectedCols.length ? preview || 'Belum ada transaksi.' : 'Pilih minimal satu kolom.'}
                </pre>
              </div>
            </Expand>
            <Expand open={format === 'pdf'}>
              <p className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-muted)] px-3.5 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
                Dokumen PDF dibuka pada jendela cetak browser. Pilih <strong className="font-semibold text-[var(--text-main)]">Simpan sebagai PDF</strong> pada tujuan cetak.
              </p>
            </Expand>
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span key={`r${rows.length}`} className={`${chipStat} arc-pop`} style={{ '--d': '0ms' }}>
              {rows.length} transaksi
            </span>
            <span key={`c${selectedCols.length}`} className={`${chipStat} arc-pop`} style={{ '--d': '0ms' }}>
              {selectedCols.length} kolom
            </span>
            {blockedHint ? (
              <span key={blockedHint} className="arc-pop text-xs text-[var(--amber-600,#b45309)]" style={{ '--d': '0ms' }}>
                {blockedHint}
              </span>
            ) : null}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className={`${btnSecondary} h-10 px-4`}>
              Batal
            </button>
            <button type="button" onClick={download} disabled={!canDownload} className={btnPrimaryCls}>
              <Download
                className="h-4 w-4 transition-transform duration-300 group-hover:translate-y-0.5 motion-reduce:transition-none"
                aria-hidden="true"
              />
              {format === 'pdf' ? 'Simpan PDF' : 'Unduh CSV'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

const HERO_ORBS = [
  { className: '-left-28 -bottom-44 h-72 w-72', fillClass: 'bg-[var(--glass-soft)]', depth: 0.5, drift: 'b', dur: 28, phase: 9, delay: 200 },
  { className: 'right-[34%] -bottom-32 h-64 w-64', fillClass: 'bg-[var(--glass-line)]', depth: 0.4, alpha: 0.3, drift: 'c', dur: 35, phase: 17, delay: 300 },
  { className: 'left-[22%] -top-6 h-20 w-20', fillClass: 'bg-[var(--glass-soft)]', depth: 0.9, alpha: 0.7, drift: 'a', dur: 21, phase: 4, delay: 400 },
  { className: 'left-[44%] -bottom-6 h-14 w-14', fillClass: 'bg-[var(--glass-line)]', depth: 1.2, alpha: 0.6, drift: 'c', dur: 16, phase: 12, delay: 520 },
  { className: 'hidden sm:block left-[14%] top-[10%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.6, drift: 'twinkle', dur: 5, phase: 1, delay: 1000 },
  { className: 'hidden sm:block left-[38%] top-[30%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.2, drift: 'twinkle', dur: 7, phase: 4, delay: 1100 },
  { className: 'hidden sm:block left-[8%] bottom-[10%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'rise', dur: 12, phase: 2, delay: 900 },
  { className: 'hidden sm:block left-[20%] bottom-[6%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'rise', dur: 16, phase: 9, delay: 1000 },
  { className: 'hidden sm:block left-[34%] bottom-[18%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.4, drift: 'rise', dur: 14, phase: 6, delay: 1100 },
  { className: 'hidden sm:block left-[48%] bottom-[8%] h-3 w-3', fillClass: 'bg-[var(--glass-line)]', depth: 1.6, drift: 'rise', dur: 20, phase: 13, delay: 1200 },
  { className: 'hidden sm:block left-[60%] bottom-[14%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'rise', dur: 17, phase: 4, delay: 1300 },
];

const HERO_CARD_ORBS = [
  { className: '-top-16 -right-14 h-56 w-56', fillClass: 'bg-[var(--glass-line)]', depth: 1, drift: 'a', dur: 22, phase: 6, delay: 340, pulse: true },
  { className: '-bottom-20 left-6 h-52 w-52', fillClass: 'bg-[var(--glass-soft)]', depth: 1.5, drift: 'c', dur: 19, phase: 3, delay: 440 },
  { className: '-top-6 left-[45%] h-16 w-16', fillClass: 'bg-[var(--glass-soft)]', depth: 1.1, alpha: 0.7, drift: 'b', dur: 24, phase: 10, delay: 560 },
  { className: '-bottom-6 right-[12%] h-20 w-20', fillClass: 'bg-[var(--glass-line)]', depth: 1.3, alpha: 0.6, drift: 'a', dur: 20, phase: 14, delay: 640 },
  { className: 'hidden sm:block top-[44%] -right-2 h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'float', dur: 13, phase: 5, delay: 900 },
];

export default function HistoryPage({
  transactions,
  userRole = 'Pemilik',
  closedSessionFolders = [],
  onDeleteTransaction,
  onApproveTransaction,
  onResetMockData,
  onNavigateToForm
}) {
  const [openFolderId, setOpenFolderId] = useState(null);
  const [initialFolderIds] = useState(() => new Set(closedSessionFolders.map((f) => f.id)));
  const [arcIntro, setArcIntro] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setArcIntro(false), ARC_BASE + 8 * 60 + 1000);
    return () => clearTimeout(t);
  }, []);
  // Urutan kolom tabel detail disimpan per folder: klik pertama naik, kedua turun, ketiga kembali ke urutan asli.
  const [detailSorts, setDetailSorts] = useState({});
  const cycleDetailSort = (folderId, key) =>
    setDetailSorts((prev) => {
      const cur = prev[folderId] ?? DEFAULT_DETAIL_SORT;
      const next =
        cur.key !== key ? { key, dir: 'asc' } : cur.dir === 'asc' ? { key, dir: 'desc' } : { key: null, dir: 'asc' };
      return { ...prev, [folderId]: { ...next, n: cur.n + 1 } };
    });
  const [filterType, setFilterType] = useState('semua');
  const [filterMethod, setFilterMethod] = useState('semua');
  const [filterShift, setFilterShift] = useState('semua');
  // Tampil per hari. Awalnya hari ini; kalau belum ada transaksi hari ini, buka hari terakhir yang ada datanya.
  const todayKey = toKey(new Date());
  const [dateMode, setDateMode] = useState('hari'); // hari | 7-hari | bulan-ini | semua
  const [selectedDay, setSelectedDay] = useState(() => {
    const today = toKey(new Date());
    const latest = transactions.reduce((max, t) => {
      const d = String(t.date || '').slice(0, 10);
      return d > max ? d : max;
    }, '');
    return transactions.some((t) => String(t.date || '').slice(0, 10) === today) ? today : latest || today;
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const listTopRef = useRef(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProofModal, setSelectedProofModal] = useState(null);
  const [modalShown, setModalShown] = useState(false);
  const [proofStatus, setProofStatus] = useState('loading'); // loading | ok | error
  const [proofZoom, setProofZoom] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [onlyDuplicates, setOnlyDuplicates] = useState(false);
  const [sort, setSort] = useState({ key: null, dir: 'asc' });
  const [columnFilters, setColumnFilters] = useState({});
  const [panelOpen, setPanelOpen] = useState(false);
  const panelId = useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const closeTimer = useRef(null);
  const dialogTitleId = useId();

  // Animasi masuk: dua frame agar keadaan tersembunyi sempat ter-paint sebelum transisi
  const [ready, setReady] = useState(prefersReducedMotion);
  const [settled, setSettled] = useState(prefersReducedMotion);

  // Tilt kartu kaca baru aktif setelah animasi masuk selesai (agar tidak bentrok dengan reveal)
  const tiltNet = useTiltSurface({ enabled: settled });
  const tiltTrx = useTiltSurface({ enabled: settled });
  const tiltNota = useTiltSurface({ enabled: settled });
  const heroGlow = useMouseGlow({ size: 420, opacity: 0.12 });
  // Lingkaran dekoratif hero: parallax mouse + riak tipis saat data/filter berubah.
  const orbs = useOrbParallax();
  const orbPulse = useOrbPulse(`${dateMode}|${selectedDay}|${filterShift}|${filterType}|${filterMethod}|${onlyDuplicates}`);
  useSmoothResize(tiltNet.ref);
  useSmoothResize(tiltTrx.ref);
  useSmoothResize(tiltNota.ref);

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
  // Bar tumbuh dari 0 (transisi lebar tetap aktif agar perubahan filter juga mulus)
  const grow = (pct, i, nonZero = pct > 0) => ({
    width: `${ready ? Math.max(pct, nonZero ? 2 : 0) : 0}%`,
    transition: `width 900ms ${EASE_OUT} ${settled ? 0 : BASE_DELAY + i * STAGGER + 350}ms`
  });

  const q = searchQuery.trim().toLowerCase();
  const dateRange = useMemo(
    () => (dateMode === 'hari' ? [selectedDay, selectedDay] : dateRangeOf(dateMode === 'semua' ? '' : dateMode)),
    [dateMode, selectedDay]
  );
  const latestDay = useMemo(
    () =>
      transactions.reduce((max, t) => {
        const d = String(t.date || '').slice(0, 10);
        return d > max ? d : max;
      }, ''),
    [transactions]
  );
  const baseFiltered = useMemo(
    () =>
      transactions.filter((trx) => {
        // Saat mencari, tanggal diabaikan supaya ID/nama tetap ketemu walau lupa harinya.
        const day = String(trx.date || '').slice(0, 10);
        const matchDate = !dateRange || !!q || (day >= dateRange[0] && day <= dateRange[1]);
        const matchType = filterType === 'semua' || trx.type === filterType;
        const matchMethod = filterMethod === 'semua' || (trx.paymentMethod || 'tunai') === filterMethod;
        const matchShift = filterShift === 'semua' || trx.shift === filterShift;
        const haystack = [trx.title, trx.category, trx.id, trx.referenceId]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return matchDate && matchType && matchMethod && matchShift && (!q || haystack.includes(q));
      }),
    [transactions, filterType, filterMethod, filterShift, q, dateRange]
  );

  const visibleColumns = useMemo(
    () => COLUMNS.filter((col) => !col.ownerOnly || userRole === 'Pemilik'),
    [userRole]
  );

  // Opsi tiap kolom diambil dari data setelah filter cepat, sebelum filter kolom diterapkan.
  const columnOptions = useMemo(() => {
    const options = {};
    visibleColumns.forEach((col) => {
      if (col.noFilter || typeof col.text !== 'function') return;
      options[col.key] = [
        ...new Set(baseFiltered.map((t) => String(col.text(t) ?? '').trim()).filter(Boolean))
      ].sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
    });
    return options;
  }, [baseFiltered, visibleColumns]);

  const duplicateCount = useMemo(() => transactions.filter((t) => t.isDuplicate).length, [transactions]);

  const [archiveShiftFilter, setArchiveShiftFilter] = useState('all');
  const [archiveOnlyDuplicate, setArchiveOnlyDuplicate] = useState(false);
  const [archiveSort, setArchiveSort] = useState('newest');

  const filteredArchiveFolders = useMemo(() => {
    let list = [...closedSessionFolders];
    if (archiveShiftFilter !== 'all') {
      list = list.filter((f) => f.shift === archiveShiftFilter);
    }
    if (archiveOnlyDuplicate) {
      list = list.filter((f) => (f.transactions || []).some((t) => t.isDuplicate));
    }
    list.sort((a, b) => {
      if (archiveSort === 'oldest') {
        return String(a.closedAt || a.date || '').localeCompare(String(b.closedAt || b.date || ''));
      }
      if (archiveSort === 'highest') {
        return (Number(b.totalAmount ?? b.netCash ?? 0) - Number(a.totalAmount ?? a.netCash ?? 0));
      }
      if (archiveSort === 'lowest') {
        return (Number(a.totalAmount ?? a.netCash ?? 0) - Number(b.totalAmount ?? b.netCash ?? 0));
      }
      return String(b.closedAt || b.date || '').localeCompare(String(a.closedAt || a.date || ''));
    });
    return list;
  }, [closedSessionFolders, archiveShiftFilter, archiveOnlyDuplicate, archiveSort]);
  const duplicateFolderCount = useMemo(
    () => closedSessionFolders.filter((f) => (f.transactions || []).some((t) => t.isDuplicate)).length,
    [closedSessionFolders]
  );
  const archiveFiltersActive = archiveShiftFilter !== 'all' || archiveOnlyDuplicate || archiveSort !== 'newest';
  const resetArchiveFilters = () => {
    setArchiveShiftFilter('all');
    setArchiveOnlyDuplicate(false);
    setArchiveSort('newest');
  };

  const filteredTransactions = useMemo(() => {
    const queries = Object.entries(columnFilters)
      .map(([key, value]) => [key, String(value || '').trim()])
      .filter(([, value]) => value);

    let rows = queries.length
      ? baseFiltered.filter((t) =>
        queries.every(([key, value]) => visibleColumns.find((col) => col.key === key)?.text(t) === value)
      )
      : baseFiltered;

    if (onlyDuplicates) {
      rows = rows.filter((t) => t.isDuplicate);
    }

    if (!sort.key) return rows;
    const col = visibleColumns.find((c) => c.key === sort.key);
    if (!col || col.noSort || typeof col.sort !== 'function') return rows;

    return rows.toSorted((a, b) => {
      const av = col.sort(a);
      const bv = col.sort(b);
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'id', { sensitivity: 'base' });
      return sort.dir === 'asc' ? cmp : -cmp;
    });
  }, [baseFiltered, columnFilters, sort, visibleColumns, onlyDuplicates]);

  // Daftar dibagi per halaman (10/15/20 transaksi). Ganti filter, urutan, atau jumlah per halaman ←’ kembali ke halaman 1.
  useEffect(() => {
    setPage(1);
  }, [dateMode, selectedDay, filterShift, filterType, filterMethod, q, columnFilters, sort, pageSize, onlyDuplicates]);
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const shownTransactions = useMemo(
    () => filteredTransactions.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredTransactions, currentPage, pageSize]
  );

  // Ringkasan hero mengikuti hasil filter, jadi angka dan bar ikut bergerak saat filter diubah.
  const stats = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    let masukCount = 0;
    let withProof = 0;
    filteredTransactions.forEach((t) => {
      const amt = Number(t.amount || 0);
      if (t.type === 'pengeluaran') keluar += amt;
      else {
        masuk += amt;
        masukCount += 1;
      }
      if (t.proofUrl || t.hasProof || t.paymentProofId) withProof += 1;
    });
    const count = filteredTransactions.length;
    return {
      masuk,
      keluar,
      net: masuk - keluar,
      count,
      masukCount,
      keluarCount: count - masukCount,
      withProof,
      missing: count - withProof,
      pctKeluar: masuk > 0 ? Math.min(100, Math.round((keluar / masuk) * 100)) : 0,
      pctShown: transactions.length ? Math.round((count / transactions.length) * 100) : 0,
      pctNota: count ? Math.round((withProof / count) * 100) : 0
    };
  }, [filteredTransactions, transactions.length]);

  const toggleSort = (key) => {
    const col = COLUMNS.find((c) => c.key === key);
    if (!col || col.noSort || typeof col.sort !== 'function') return;
    setSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
    );
  };

  const clearColumnFilter = (key) =>
    setColumnFilters((prev) => ({ ...prev, [key]: '' }));

  // Modal bukti: buka/tutup dengan fade + scale (tetap ter-mount selama animasi keluar).
  const openProof = (trx) => {
    clearTimeout(closeTimer.current);
    setProofStatus('loading');
    setProofZoom(false);
    setSelectedProofModal(trx);
  };

  const closeProof = useCallback(() => {
    setModalShown(false);
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setSelectedProofModal(null), prefersReducedMotion() ? 0 : 200);
  }, []);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!selectedProofModal) {
      setModalShown(false);
      return undefined;
    }
    let id2;
    const id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => setModalShown(true));
    });
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
    };
  }, [selectedProofModal]);

  // Modal bukti: Escape, fokus terjebak di dialog, dan fokus dikembalikan setelah tutup.
  useEffect(() => {
    if (!selectedProofModal) return undefined;
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeProof();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables?.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [selectedProofModal, closeProof]);

  const activeChips = Object.entries(columnFilters).filter(([, value]) => value);

  // Tombol "Filter lain": jumlah pengaturan di dalam panel yang sedang aktif
  const activeFilterCount =
    activeChips.length +
    (dateMode !== 'hari' ? 1 : 0) +
    [filterType, filterMethod].filter((v) => v !== 'semua').length +
    (sort.key ? 1 : 0);
  const sortOptions = visibleColumns
    .filter((col) => !col.noSort && typeof col.sort === 'function')
    .map((col) => ({ value: col.key, label: col.label }));
  const filterColumns = visibleColumns.filter((col) => !col.noFilter);

  const filterText = (key) => COLUMNS.find((col) => col.key === key)?.label || key;

  const noMotion = prefersReducedMotion();

  const goToPage = (n) => {
    setPage(Math.min(Math.max(1, n), totalPages));
    listTopRef.current?.scrollIntoView({ behavior: noMotion ? 'auto' : 'smooth', block: 'start' });
  };

  // Nomor halaman yang ditampilkan: awal, akhir, dan sekitar halaman aktif (â€¦ untuk bagian yang dilewati)
  const pageNumbers = (() => {
    const nums = [...new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])]
      .filter((n) => n >= 1 && n <= totalPages)
      .sort((a, b) => a - b);
    const out = [];
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) out.push(`gap-${n}`);
      out.push(n);
    });
    return out;
  })();

  // Keterangan tampilan saat ini, dipakai pilihan "Sesuai tampilan" di modal ekspor
  const shiftName =
    filterShift === 'semua'
      ? 'Semua shift'
      : `Shift ${SHIFT_OPTIONS.find((o) => o.value === filterShift)?.label ?? filterShift}`;
  const viewDetail = `${q ? 'Hasil pencarian (semua tanggal)' : dateMode === 'hari' ? fmtDay(selectedDay) : RANGE_LABEL[dateMode]} · ${shiftName}`;
  const viewSlug = q ? 'pencarian' : dateMode === 'hari' ? selectedDay : dateMode;

  const emptyAction = q
    ? null
    : dateMode === 'hari' && latestDay && latestDay !== selectedDay
      ? { label: `Buka tanggal terakhir (${fmtDay(latestDay)})`, run: () => setSelectedDay(latestDay) }
      : dateMode !== 'semua' && transactions.length > 0
        ? { label: 'Lihat semua tanggal', run: () => setDateMode('semua') }
        : null;

  return (
    <div className="space-y-3 sm:space-y-5">
      <style>{GLOW_CSS + ARCHIVE_CSS}</style>
      {/* HERO */}
      <section
        ref={heroGlow.ref}
        onMouseMove={(e) => { heroGlow.onMouseMove(e); orbs.onMouseMove(e); }}
        onMouseLeave={(e) => { heroGlow.onMouseLeave(e); orbs.onMouseLeave(e); }}
        className="relative overflow-hidden rounded-[22px] p-4 text-[var(--text-inverse)] shadow-[var(--shadow-royal-hero)] sm:p-5 lg:p-6"
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        aria-label="Riwayat transaksi"
      >
        <OrbStyle />
        <OrbField layerRef={orbs.register} orbs={HERO_ORBS} />
        {/* Glow latar mengikuti mouse; CSS variable diwariskan dari <section>. */}
        <div aria-hidden="true" className="hero-glow pointer-events-none absolute inset-0 rounded-[22px]" />

        <div className="relative grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-stretch">
          <div className="relative z-10 flex min-w-0 flex-col gap-4 sm:gap-6">
            <div className="space-y-1.5" style={reveal(1, 10)}>
              <h1 className="break-words text-2xl leading-[1.15] font-semibold tracking-tight sm:text-3xl lg:text-4xl">
                Riwayat transaksi
              </h1>
              <LiveClock />
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-3" style={reveal(1, 10)}>
              <button type="button" onClick={() => setExportOpen(true)} className={heroBtn}>
                <Download {...ico} />
                Ekspor Data
              </button>
            </div>
          </div>

          <div className="relative">
            <OrbField layerRef={orbs.register} orbs={HERO_CARD_ORBS} pulse={orbPulse} />
            <div className="relative grid grid-cols-2 gap-3 sm:grid-cols-3 lg:w-[34rem] xl:w-[40rem]">
              {/* Ringkasan mengikuti hasil filter, jadi angka dan bar ikut bergerak saat filter diubah */}
              <div
                ref={tiltNet.ref}
                onMouseMove={tiltNet.onMouseMove}
                onMouseLeave={tiltNet.onMouseLeave}
                className="group col-span-2 flex min-h-[7.75rem] min-w-0 flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] p-3.5 shadow-[var(--shadow-glass-card)] backdrop-blur-xl sm:col-span-1 sm:min-h-[8.5rem] sm:p-4"
                style={reveal(2, 12)}
              >
                <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                  <Wallet className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  Kas bersih
                </p>
                <p className="mt-2 whitespace-nowrap text-[clamp(1rem,1.5vw,1.375rem)] font-semibold tracking-tight tabular-nums">
                  {stats.net < 0 ? '−' : ''}
                  {formatRupiah(Math.abs(stats.net))}
                </p>
                <div className="mt-auto pt-3">
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-line)]"
                    role="progressbar"
                    aria-valuenow={stats.pctKeluar}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Pengeluaran ${stats.pctKeluar} persen dari pemasukan`}
                  >
                    <div className="h-full rounded-full bg-[var(--text-inverse)]" style={grow(stats.pctKeluar, 2)} />
                  </div>
                  <p className="mt-1.5 text-xs text-[color:var(--glass-text-soft)]">
                    {stats.masuk > 0 ? `Keluar ${stats.pctKeluar}% dari pemasukan` : 'Belum ada pemasukan'}
                  </p>
                </div>
              </div>

              <div
                ref={tiltTrx.ref}
                onMouseMove={tiltTrx.onMouseMove}
                onMouseLeave={tiltTrx.onMouseLeave}
                className="group flex min-h-[7.75rem] min-w-0 flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] p-3 shadow-[var(--shadow-glass-card)] backdrop-blur-xl sm:min-h-[8.5rem] sm:p-4"
                style={reveal(3, 12)}
              >
                <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                  <ArrowLeftRight className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  Transaksi
                </p>
                <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                  {stats.count}
                  <span className="text-sm text-[color:var(--glass-text-soft)] sm:text-base">/{transactions.length}</span>
                </p>
                <div className="mt-auto pt-3">
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-line)]"
                    role="progressbar"
                    aria-valuenow={stats.pctShown}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Menampilkan ${stats.pctShown} persen dari seluruh transaksi`}
                  >
                    <div className="h-full rounded-full bg-[var(--text-inverse)]" style={grow(stats.pctShown, 3)} />
                  </div>
                  <p className="mt-1.5 text-xs text-[color:var(--glass-text-soft)]">
                    {stats.masukCount} masuk · {stats.keluarCount} keluar
                  </p>
                </div>
              </div>

              <div
                ref={tiltNota.ref}
                onMouseMove={tiltNota.onMouseMove}
                onMouseLeave={tiltNota.onMouseLeave}
                className="group flex min-h-[7.75rem] min-w-0 flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] p-3 shadow-[var(--shadow-glass-card)] backdrop-blur-xl sm:min-h-[8.5rem] sm:p-4"
                style={reveal(4, 12)}
              >
                <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                  <Paperclip className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                  Bukti nota
                </p>
                <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
                  {stats.withProof}
                  <span className="text-sm text-[color:var(--glass-text-soft)] sm:text-base">/{stats.count}</span>
                </p>
                <div className="mt-auto pt-3">
                  <div
                    className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-line)]"
                    role="progressbar"
                    aria-valuenow={stats.pctNota}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Kelengkapan bukti nota ${stats.pctNota}%`}
                  >
                    <div className="h-full rounded-full bg-[var(--text-inverse)]" style={grow(stats.pctNota, 4)} />
                  </div>
                  <p
                    className={`mt-1.5 flex items-center gap-1.5 text-xs ${stats.missing ? 'font-medium text-[var(--text-inverse)]' : 'text-[color:var(--glass-text-soft)]'
                      }`}
                  >
                    {stats.missing > 0 && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--amber-400)]" aria-hidden="true" />
                    )}
                    {stats.missing ? `${stats.missing} transaksi belum ada nota` : 'Semua nota lengkap'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="card min-w-0 max-sm:!p-3" style={reveal(4)}>
        <CardHeader
          title="Arsip rekap tutup sesi"
          hint={
            userRole === 'Pemilik'
              ? 'Rekap shift muncul di sini setelah karyawan melakukan Tutup sesi. Klik folder untuk melihat rincian dan mengunduh hasil rekap.'
              : 'Transaksi baru muncul di sini setelah Anda melakukan Tutup sesi. Klik folder untuk melihat rincian transaksinya.'
          }
          right={
            <span
              key={filteredArchiveFolders.length}
              className="arc-pop rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium tabular-nums text-[var(--text-muted)]"
              style={{ '--d': `${settled ? 0 : ARC_BASE - 100}ms` }}
            >
              {filteredArchiveFolders.length} folder
            </span>
          }
        />
        <div
          className="arc-rise mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 sm:mb-5"
          style={{ '--d': `${settled ? 0 : ARC_BASE - 160}ms` }}
        >
          <Segmented label="Filter shift arsip" value={archiveShiftFilter} onChange={setArchiveShiftFilter} options={ARCHIVE_SHIFT_OPTIONS} />
          <button
            type="button"
            aria-pressed={archiveOnlyDuplicate}
            onClick={() => setArchiveOnlyDuplicate((v) => !v)}
            className="col-chip"
          >
            <Check className="ck" aria-hidden="true" />
            Hanya duplikat
            {duplicateFolderCount > 0 ? (
              <span className="ml-2 rounded-full bg-[var(--surface-muted)] px-1.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                {duplicateFolderCount}
              </span>
            ) : null}
          </button>
          {archiveFiltersActive ? (
            <button
              type="button"
              onClick={resetArchiveFilters}
              className={`arc-pop group inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-[var(--text-muted)] transition-colors duration-200 hover:text-[var(--text-main)] motion-reduce:transition-none ${focusRing}`}
              style={{ '--d': '0ms' }}
            >
              <RotateCcw
                className="h-3.5 w-3.5 transition-transform duration-500 group-hover:-rotate-180 motion-reduce:transition-none"
                aria-hidden="true"
              />
              Atur ulang
            </button>
          ) : null}
          <div className="sm:ml-auto">
            <SortMenu label="Urutkan" value={archiveSort} onChange={setArchiveSort} options={ARCHIVE_SORT_OPTIONS} />
          </div>
        </div>
        {filteredArchiveFolders.length === 0 ? (
          <div className="arc-rise rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] py-10 text-center" style={{ '--d': `${settled ? 0 : ARC_BASE - 100}ms` }}>
            <Folder className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[var(--text-main)]">
              {closedSessionFolders.length === 0 ? 'Belum ada riwayat tutup sesi' : 'Tidak ada folder yang cocok dengan filter'}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {closedSessionFolders.length === 0
                ? 'Transaksi shift aktif masih berada di menu Tutup sesi dan akan menjadi 1 folder di sini setelah sesi ditutup.'
                : 'Coba ubah filter shift atau nonaktifkan filter duplikat.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredArchiveFolders
              .map((folder, folderIdx) => {
                const isOpen = openFolderId === folder.id;
                const itemDelay = arcIntro && initialFolderIds.has(folder.id) ? ARC_BASE + Math.min(folderIdx, 8) * 60 : 0;
                const shiftLabel = folder.shift === 'siang' ? 'Shift Siang' : 'Shift Pagi';
                return (
                  <div key={folder.id} className="arc-item" style={{ '--d': `${itemDelay}ms` }}>
                    <button
                      type="button"
                      onClick={() => setOpenFolderId(isOpen ? null : folder.id)}
                      aria-expanded={isOpen}
                      data-open={isOpen}
                      className={`arc-folder group flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 text-left ${isOpen
                        ? 'border-[color:var(--royal-500)] bg-[var(--royal-50)] shadow-sm'
                        : 'border-[var(--border-default)] bg-[var(--surface-card)] hover:border-[color:var(--royal-300)] hover:bg-[var(--surface-muted)]'
                        } ${focusRing}`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={`arc-tile relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${isOpen
                            ? 'bg-[var(--royal-600)] text-[var(--text-inverse)]'
                            : 'bg-[var(--royal-50)] text-[var(--royal-600)] group-hover:bg-[var(--royal-600)] group-hover:text-[var(--text-inverse)]'
                            }`}
                        >
                          <Folder className="arc-ico arc-ico-closed h-5 w-5" aria-hidden="true" />
                          <FolderOpen className="arc-ico arc-ico-open h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--text-main)]">
                              Rekap {folder.date}
                            </span>
                            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--royal-700)]">
                              {shiftLabel}
                            </span>
                            {folder.closedBy && (
                              <span className="text-xs text-[var(--text-muted)]">
                                · {folder.closedBy}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                            {folder.transactionCount} transaksi · Masuk {formatRupiah(folder.totalIncome)} · Keluar {formatRupiah(folder.totalExpense)}
                            {folder.materaiCash > 0 ? ` · Materai ${formatRupiah(folder.materaiCash)} (${folder.materaiSold} pcs)` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <span className="block text-[11px] text-[var(--text-muted)]">Kas bersih</span>
                          <CountUp
                            value={folder.netCash}
                            delay={itemDelay + 220}
                            format={formatRupiah}
                            className="text-sm font-bold tabular-nums text-[var(--text-main)]"
                          />
                        </div>
                        <ChevronDown
                          className="arc-chev h-4 w-4 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    <Collapsible open={isOpen}>
                      {() => {
                        const list = folder.transactions || [];
                        const sort = detailSorts[folder.id] ?? DEFAULT_DETAIL_SORT;
                        const rows = sortDetailRows(list, sort);
                        const statChip =
                          'inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1 text-xs tabular-nums text-[var(--text-muted)]';
                        return (
                          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 sm:p-4">
                            <div className="arc-rise mb-3.5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2" style={{ '--d': '140ms' }}>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--text-main)]">
                                  Detail transaksi — {folder.date} ({shiftLabel})
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                  <span className={statChip}>
                                    Masuk
                                    <b className="font-semibold text-[var(--text-main)]">{formatRupiah(folder.totalIncome)}</b>
                                  </span>
                                  <span className={statChip}>
                                    Keluar
                                    <b className="font-semibold text-[var(--text-main)]">{formatRupiah(folder.totalExpense)}</b>
                                  </span>
                                  <span className={statChip}>
                                    Kas bersih
                                    <b className="font-semibold text-[var(--text-main)]">{formatRupiah(folder.netCash)}</b>
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {list.length > 0 && (
                                  <ExportMenu
                                    ariaLabel={`Unduh rekap ${folder.date} ${shiftLabel}`}
                                    onCsv={() => {
                                      const csv = buildCsv(list, EXPORT_COLUMNS, { sep: ',', minus: '-', totals: true });
                                      const shiftSlug = folder.shift === 'siang' ? 'siang' : 'pagi';
                                      saveCsv(csv, `rekap-${folder.date}-${shiftSlug}.csv`);
                                    }}
                                    onPdf={() => {
                                      const shiftSlug = folder.shift === 'siang' ? 'siang' : 'pagi';
                                      printPdf(list, EXPORT_COLUMNS, {
                                        totals: true,
                                        title: `rekap-${folder.date}-${shiftSlug}`,
                                        heading: 'Rekap tutup sesi',
                                        scopeLabel: `${folder.date} · ${shiftLabel}`
                                      });
                                    }}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setOpenFolderId(null)}
                                  className={`group inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] transition-all duration-200 hover:bg-[var(--surface-card)] hover:text-[var(--text-main)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
                                >
                                  <X className="h-3.5 w-3.5 transition-transform duration-300 group-hover:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                                  Tutup
                                </button>
                              </div>
                            </div>
                            {list.length === 0 ? (
                              <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                                Tidak ada transaksi pada sesi ini.
                              </p>
                            ) : (
                              <div
                                className="arc-rise overflow-x-auto overflow-y-hidden rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)]"
                                style={{ '--d': '200ms' }}
                              >
                                <table className="w-full min-w-[42rem] text-left text-xs">
                                  <thead className="border-b border-[var(--border-default)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
                                    <tr>
                                      {DETAIL_COLS.map((col) => {
                                        const active = sort.key === col.key;
                                        return (
                                          <th
                                            key={col.key}
                                            scope="col"
                                            aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                                            className={`px-3 py-2.5 font-medium ${alignClass(col)}`}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => cycleDetailSort(folder.id, col.key)}
                                              data-dir={active ? sort.dir : undefined}
                                              title={`Urutkan berdasarkan ${col.label.toLowerCase()}`}
                                              className="th-sort"
                                            >
                                              {col.label}
                                              <span className="sicon" aria-hidden="true">
                                                <ArrowUpDown className="si-none" />
                                                <ArrowUp className="si-dir" />
                                              </span>
                                            </button>
                                          </th>
                                        );
                                      })}
                                    </tr>
                                  </thead>
                                  <tbody key={sort.n} className="divide-y divide-[var(--border-default)]">
                                    {rows.map((trx, idx) => {
                                      const out = trx.type === 'pengeluaran';
                                      const method = String(trx.paymentMethod || 'tunai').toLowerCase();
                                      return (
                                        <tr
                                          key={trx.id ?? idx}
                                          className="arc-row"
                                          style={{ '--d': `${(sort.n ? 0 : 300) + Math.min(idx, 12) * (sort.n ? 28 : 45)}ms` }}
                                        >
                                          <td className="px-3 py-2.5 font-medium text-[var(--text-main)]">
                                            {trx.title || '-'}
                                          </td>
                                          <td className="px-3 py-2.5 text-[var(--text-muted)]">{trx.category || '-'}</td>
                                          <td className="px-3 py-2.5">
                                            <span className="inline-flex items-center rounded-md border border-[var(--border-default)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                                              {methodLabel[method] || trx.paymentMethod || 'Tunai'}
                                            </span>
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[var(--text-muted)]">
                                            {trx.time || '-'}
                                          </td>
                                          <td className="px-3 py-2.5 text-[var(--text-muted)]">{trx.notes || '-'}</td>
                                          <td
                                            className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${out ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'}`}
                                          >
                                            {out ? '- ' : '+ '}
                                            {formatRupiah(trx.amount)}
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2.5 text-center">
                                            {method !== 'tunai' && trx.proofUrl ? (
                                              <button
                                                type="button"
                                                onClick={() => openProof(trx)}
                                                className="group inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--royal-600)] transition-all duration-200 hover:-translate-y-px hover:border-[color:var(--royal-300)] hover:bg-[var(--royal-50)] hover:shadow-sm active:translate-y-0 active:scale-95 motion-reduce:transition-none"
                                              >
                                                <Eye className="h-3.5 w-3.5 transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none" aria-hidden="true" />
                                                Lihat
                                              </button>
                                            ) : method !== 'tunai' && (trx.hasProof || trx.paymentProofId) ? (
                                              <span className="text-[11px] font-medium text-[var(--cash-in)]">Terlampir</span>
                                            ) : (
                                              <span className="text-[11px] text-[var(--text-muted)]">Tanpa nota</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        );
                      }}
                    </Collapsible>
                  </div>
                );
              })}
          </div>
        )}
      </section>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        transactions={transactions}
        viewRows={filteredTransactions}
        viewDetail={viewDetail}
        viewSlug={viewSlug}
        defaultDay={dateMode === 'hari' ? selectedDay : latestDay || todayKey}
      />

      {/* Modal bukti ukuran penuh */}
      {selectedProofModal &&
        createPortal(
          <div
            className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
            style={{
              opacity: modalShown ? 1 : 0,
              transition: noMotion ? 'none' : 'opacity 220ms ease'
            }}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) closeProof();
            }}
          >
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={dialogTitleId}
              className={`${card} flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden !p-0 shadow-[0_24px_56px_-20px_rgba(15,23,42,0.28),0_8px_20px_-8px_rgba(15,23,42,0.12)]`}
              style={{
                opacity: modalShown ? 1 : 0,
                transform: modalShown ? 'none' : 'translateY(14px) scale(0.96)',
                transition: noMotion ? 'none' : `transform 380ms ${EASE_OUT}, opacity 240ms ease`
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] px-5 py-4 sm:px-6">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--royal-50)] text-[var(--royal-600)]">
                    <Paperclip className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 id={dialogTitleId} className="truncate text-base font-semibold leading-6 text-[var(--text-main)]">
                      {selectedProofModal.title || 'Bukti transaksi'}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
                      <span className="rounded-md border border-[var(--border-default)] px-1.5 py-0.5 font-mono">
                        {selectedProofModal.id}
                      </span>
                      {selectedProofModal.date || selectedProofModal.time ? (
                        <span className="tabular-nums">
                          {[selectedProofModal.date, selectedProofModal.time].filter(Boolean).join(' pukul ')}
                        </span>
                      ) : null}
                      <span className="rounded-md border border-[var(--border-default)] px-1.5 py-0.5">
                        {methodLabel[String(selectedProofModal.paymentMethod || 'tunai').toLowerCase()] ||
                          selectedProofModal.paymentMethod ||
                          'Tunai'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span
                    className={`text-sm font-semibold tabular-nums sm:text-base ${selectedProofModal.type === 'pengeluaran' ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'
                      }`}
                  >
                    {selectedProofModal.type === 'pengeluaran' ? '−' : '+'} {formatRupiah(selectedProofModal.amount)}
                  </span>
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={closeProof}
                    className={`${iconBtn} group`}
                    aria-label="Tutup"
                  >
                    <X {...ico} className={iconCls()} />
                  </button>
                </div>
              </div>

              <div className="relative min-h-[14rem] flex-1 overflow-auto bg-[var(--surface-muted)] p-4 sm:p-5">
                {proofStatus === 'loading' && (
                  <div className="arc-skel absolute inset-4 rounded-lg sm:inset-5" aria-hidden="true" />
                )}
                {proofStatus === 'error' ? (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                    <ImageOff {...ico} className="h-6 w-6" />
                    Gambar bukti gagal dimuat.
                  </div>
                ) : (
                  <div
                    className="mx-auto"
                    style={{
                      width: `${proofZoom ? 200 : 100}%`,
                      transition: noMotion ? 'none' : `width 460ms ${EASE_OUT}`
                    }}
                  >
                    <img
                      src={selectedProofModal.proofUrl}
                      alt={`Bukti transaksi ${selectedProofModal.id}`}
                      onLoad={() => setProofStatus('ok')}
                      onError={() => setProofStatus('error')}
                      onClick={() => setProofZoom((z) => !z)}
                      className={`mx-auto block rounded-md bg-[var(--surface-card)] shadow-sm ${proofZoom ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
                      style={{
                        width: '100%',
                        height: 'auto',
                        maxHeight: proofZoom ? '400vh' : '60vh',
                        objectFit: 'contain',
                        opacity: proofStatus === 'ok' ? 1 : 0,
                        transform: proofStatus === 'ok' ? 'none' : 'scale(0.98)',
                        transition: noMotion
                          ? 'none'
                          : `opacity 320ms ease, transform 480ms ${EASE_OUT}, max-height 460ms ${EASE_OUT}`
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-5 py-3 sm:px-6">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Perkecil gambar"
                    disabled={!proofZoom || proofStatus !== 'ok'}
                    onClick={() => setProofZoom(false)}
                    className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-muted)] outline-none transition-all duration-200 hover:border-[color:var(--royal-300)] hover:text-[var(--text-main)] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-default)] motion-reduce:transition-none"
                  >
                    <ZoomOut className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Perbesar gambar"
                    disabled={proofZoom || proofStatus !== 'ok'}
                    onClick={() => setProofZoom(true)}
                    className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-muted)] outline-none transition-all duration-200 hover:border-[color:var(--royal-300)] hover:text-[var(--text-main)] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-default)] motion-reduce:transition-none"
                  >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <span className="ml-1 hidden w-10 text-xs tabular-nums text-[var(--text-muted)] sm:inline">
                    {proofZoom ? '200%' : '100%'}
                  </span>
                </div>
                <div className="flex items-center gap-2 max-sm:justify-end">
                  <a
                    href={selectedProofModal.proofUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${btnSecondary} group h-9 px-3`}
                  >
                    <ExternalLink {...ico} className={iconCls()} />
                    Buka asli
                  </a>
                  <button type="button" onClick={closeProof} className={`${btnSecondary} h-9 px-4`}>
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
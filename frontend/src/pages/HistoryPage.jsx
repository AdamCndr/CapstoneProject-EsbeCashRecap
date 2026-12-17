import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Folder,
  FolderOpen,
  ImageOff,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Sunset,
  Trash2,
  Wallet,
  X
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

function savePdf(rows, cols, { minus, totals, title }) {
  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const headerHtml = cols.map((c) => `<th>${esc(c.label)}</th>`).join('');
  const bodyHtml = rows
    .map(
      (t) =>
        `<tr>${cols
          .map((c) => {
            const val = c.get(t, { minus });
            const cls = c.key === 'nominal' ? ' class="num"' : '';
            const display = c.key === 'nominal' ? `Rp ${Number(val).toLocaleString('id-ID')}` : val;
            return `<td${cls}>${esc(display)}</td>`;
          })
          .join('')}</tr>`
    )
    .join('');

  let summaryHtml = '';
  if (totals) {
    let masuk = 0;
    let keluar = 0;
    rows.forEach((t) => {
      if (t.type === 'pengeluaran') keluar += Number(t.amount || 0);
      else masuk += Number(t.amount || 0);
    });
    summaryHtml = `
      <div class="summary">
        <div><span>Jumlah transaksi</span><strong>${rows.length}</strong></div>
        <div><span>Total pemasukan</span><strong>Rp ${masuk.toLocaleString('id-ID')}</strong></div>
        <div><span>Total pengeluaran</span><strong>Rp ${keluar.toLocaleString('id-ID')}</strong></div>
        <div><span>Kas bersih</span><strong>Rp ${(masuk - keluar).toLocaleString('id-ID')}</strong></div>
      </div>`;
  }

  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) return;
  win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: landscape; margin: 12mm; }
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; font-size: 11px; margin: 0; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    .meta { color: #64748b; font-size: 11px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-weight: 600; }
    td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .summary { margin-top: 14px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
    .summary div { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .summary span { display: block; color: #64748b; font-size: 10px; }
    .summary strong { font-size: 13px; }
  </style>
</head>
<body>
  <h1>${esc(title)}</h1>
  <div class="meta">Dicetak pada ${esc(new Date().toLocaleString('id-ID'))} · ${rows.length} transaksi</div>
  <table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>
  ${summaryHtml}
</body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}

const exportSelectCls =
  'h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-[13px] text-[var(--text-main)] outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)]';
const btnPrimaryCls =
  'inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--royal-600)] px-4 text-sm font-semibold text-[var(--text-inverse)] outline-none transition-colors hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none';

function OptSeg({ label, value, options, onChange }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-full gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-1 shadow-[inset_0_2px_6px_rgba(15,23,42,0.07)] sm:w-auto"
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`h-8 flex-1 cursor-pointer rounded-lg px-3 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] motion-reduce:transition-none sm:flex-none ${active
              ? 'bg-[var(--royal-600)] text-[var(--text-inverse)] shadow-sm'
              : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function ScopeOption({ checked, onSelect, title, meta, children }) {
  return (
    <div
      className={`rounded-xl border p-3 transition-colors motion-reduce:transition-none ${checked
        ? 'border-[color:var(--royal-300)] bg-[var(--surface-muted)]'
        : 'border-[var(--border-default)] bg-[var(--surface-card)]'
        }`}
    >
      <label className="flex cursor-pointer items-center gap-3">
        <input
          type="radio"
          name="export-scope"
          checked={checked}
          onChange={onSelect}
          className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--royal-600)]"
        />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-[13px] font-medium text-[var(--text-main)]">{title}</span>
          {meta ? <span className="text-xs tabular-nums text-[var(--text-muted)]">{meta}</span> : null}
        </span>
      </label>
      {checked && children ? <div className="mt-2 pl-7 text-xs text-[var(--text-muted)]">{children}</div> : null}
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

  // Fade + scale seperti modal bukti; tetap ter-mount selama animasi keluar.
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
    const timer = setTimeout(() => setMounted(false), prefersReducedMotion() ? 0 : 200);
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

  const download = () => {
    if (!canDownload) return;
    if (format === 'pdf') {
      savePdf(rows, selectedCols, { minus, totals, title: cleanName || autoName });
    } else {
      saveCsv(buildCsv(rows, selectedCols, { sep, minus, totals }), `${cleanName || autoName}.csv`);
    }
    onClose();
  };

  const noMotion = prefersReducedMotion();
  const fieldLabel = 'mb-1 block text-xs text-[var(--text-muted)]';
  const sectionTitle = 'mb-2 text-[13px] font-semibold text-[var(--text-main)]';

  return createPortal(
    <div
      className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
      style={{ opacity: shown ? 1 : 0, transition: noMotion ? 'none' : 'opacity 180ms ease' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${card} flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden !p-0 shadow-[0_16px_40px_-12px_rgba(15,23,42,0.18),0_6px_16px_-6px_rgba(15,23,42,0.10)]`}
        style={{
          transform: shown ? 'none' : 'translateY(8px) scale(0.95)',
          transition: noMotion ? 'none' : `transform 260ms ${EASE_OUT}`
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-semibold leading-6 text-[var(--text-main)]">
              Ekspor Data
            </h3>
            <p className="mt-0.5 text-xs leading-4 text-[var(--text-muted)]">Atur isi dan format file sebelum diunduh</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className={`${iconBtn} group shrink-0`} aria-label="Tutup">
            <X {...ico} className={iconCls()} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5">
          <section>
            <h4 className={sectionTitle}>Data yang diekspor</h4>
            <div className="space-y-2">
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
                title="Pilih rentang tanggal"
                meta={scope === 'rentang' ? `${rows.length} transaksi` : ''}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <label className="flex items-center gap-2">
                    Dari
                    <input
                      type="date"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                      className={`${exportSelectCls} w-auto`}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    Sampai
                    <input
                      type="date"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                      className={`${exportSelectCls} w-auto`}
                    />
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

          {scope !== 'tampilan' && (
            <section>
              <h4 className={sectionTitle}>Saring lagi</h4>
              <div className="grid grid-cols-2 gap-3">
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
          )}

          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[13px] font-semibold text-[var(--text-main)]">Kolom yang disertakan</h4>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCols(Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.key, true])))}
                  className={`${linkBtn} text-[var(--royal-600)]`}
                >
                  Semua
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
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              {EXPORT_COLUMNS.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text-main)]">
                  <input
                    type="checkbox"
                    checked={!!cols[c.key]}
                    onChange={(e) => setCols((prev) => ({ ...prev, [c.key]: e.target.checked }))}
                    className="h-4 w-4 cursor-pointer accent-[var(--royal-600)]"
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </section>

          <section>
            <h4 className={sectionTitle}>Format file</h4>
            <div className="space-y-3">
              <div>
                <span className={fieldLabel}>Jenis file</span>
                <OptSeg
                  label="Jenis file"
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: 'csv', label: 'CSV (.csv)' },
                    { value: 'pdf', label: 'PDF (.pdf)' }
                  ]}
                />
              </div>
              {format === 'csv' && (
                <div>
                  <span className={fieldLabel}>Pemisah kolom</span>
                  <OptSeg
                    label="Pemisah kolom"
                    value={sep}
                    onChange={setSep}
                    options={[
                      { value: ';', label: 'Titik koma ( ; )' },
                      { value: ',', label: 'Koma ( , )' }
                    ]}
                  />
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Excel berbahasa Indonesia biasanya membaca titik koma. Google Sheets membaca keduanya.
                  </p>
                </div>
              )}
              <div>
                <span className={fieldLabel}>Urutan</span>
                <OptSeg
                  label="Urutan transaksi"
                  value={order}
                  onChange={setOrder}
                  options={[
                    { value: 'desc', label: 'Terbaru dulu' },
                    { value: 'asc', label: 'Terlama dulu' }
                  ]}
                />
              </div>
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text-main)]">
                  <input
                    type="checkbox"
                    checked={minus}
                    onChange={(e) => setMinus(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-[var(--royal-600)]"
                  />
                  Tulis pengeluaran sebagai angka minus
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text-main)]">
                  <input
                    type="checkbox"
                    checked={totals}
                    onChange={(e) => setTotals(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-[var(--royal-600)]"
                  />
                  Tambahkan ringkasan total di bagian bawah
                </label>
              </div>
              <label className="block">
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
            </div>
          </section>

          {format === 'csv' ? (
            <section>
              <h4 className={sectionTitle}>Contoh isi file</h4>
              <pre className="max-h-28 overflow-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 font-mono text-[11px] leading-5 text-[var(--text-main)] shadow-[inset_0_2px_6px_rgba(15,23,42,0.07)]">
                {selectedCols.length ? preview : 'Pilih minimal satu kolom.'}
              </pre>
            </section>
          ) : (
            <p className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
              Dokumen PDF akan dibuka pada jendela cetak browser. Pilih <strong>Simpan sebagai PDF</strong> pada tujuan cetak.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-xs tabular-nums text-[var(--text-muted)]">
            {rows.length} transaksi · {selectedCols.length} kolom
          </p>
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className={`${btnSecondary} h-10 px-4`}>
              Batal
            </button>
            <button type="button" onClick={download} disabled={!canDownload} className={`${btnPrimaryCls} group`}>
              <Download {...ico} className={iconCls()} />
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
      <style>{GLOW_CSS}</style>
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
                  {stats.net < 0 ? 'âˆ’' : ''}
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
            <span className="rounded-full bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)]">
              {closedSessionFolders.length} folder
            </span>
          }
        />
        {closedSessionFolders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] py-10 text-center">
            <Folder className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[var(--text-main)]">Belum ada riwayat tutup sesi</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Transaksi shift aktif masih berada di menu Tutup sesi dan akan menjadi 1 folder di sini setelah sesi ditutup.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {closedSessionFolders
              .toSorted((a, b) => String(b.closedAt || b.date || '').localeCompare(String(a.closedAt || a.date || '')))
              .map((folder) => {
                const isOpen = openFolderId === folder.id;
                const FolderIcon = isOpen ? FolderOpen : Folder;
                const shiftLabel = folder.shift === 'siang' ? 'Shift Siang' : 'Shift Pagi';
                return (
                  <div key={folder.id} className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setOpenFolderId(isOpen ? null : folder.id)}
                      className={`group flex w-full cursor-pointer flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-all duration-200 ${isOpen
                        ? 'border-[color:var(--royal-500)] bg-[var(--royal-50)] shadow-sm'
                        : 'border-[var(--border-default)] bg-[var(--surface-card)] hover:border-[color:var(--royal-300)] hover:bg-[var(--surface-muted)]'
                        } ${focusRing}`}
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${isOpen
                            ? 'bg-[var(--royal-600)] text-[var(--text-inverse)]'
                            : 'bg-[var(--royal-50)] text-[var(--royal-600)] group-hover:bg-[var(--royal-600)] group-hover:text-[var(--text-inverse)]'
                            }`}
                        >
                          <FolderIcon className="h-5 w-5" aria-hidden="true" />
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
                          <span className="text-sm font-bold tabular-nums text-[var(--text-main)]">
                            {formatRupiah(folder.netCash)}
                          </span>
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 text-[var(--text-muted)] transition-transform duration-200 ${isOpen ? 'rotate-180 text-[var(--royal-600)]' : ''}`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {isOpen && (() => {
                      const list = folder.transactions || [];
                      return (
                        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 sm:p-4">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[var(--text-main)]">
                                Detail transaksi — {folder.date} ({shiftLabel})
                              </p>
                              <p className="text-xs text-[var(--text-muted)] tabular-nums">
                                Masuk {formatRupiah(folder.totalIncome)} · Keluar {formatRupiah(folder.totalExpense)} · Kas bersih {formatRupiah(folder.netCash)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {userRole === 'Pemilik' && list.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const csv = buildCsv(list, EXPORT_COLUMNS, { sep: ',', minus: '-', totals: true });
                                    const shiftSlug = folder.shift === 'siang' ? 'siang' : 'pagi';
                                    saveCsv(csv, `rekap-${folder.date}-${shiftSlug}.csv`);
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[color:var(--royal-200)] bg-[var(--surface-card)] px-2.5 py-1 text-xs font-medium text-[var(--royal-600)] hover:bg-[var(--royal-50)] ${focusRing}`}
                                >
                                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                  Unduh CSV
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setOpenFolderId(null)}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-card)] hover:text-[var(--text-main)] ${focusRing}`}
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Tutup
                              </button>
                            </div>
                          </div>
                          {list.length === 0 ? (
                            <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                              Tidak ada transaksi pada sesi ini.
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
                                    <th className="px-3 py-2 font-medium">Keterangan</th>
                                    <th className="px-3 py-2 text-right font-medium">Nominal</th>
                                    <th className="px-3 py-2 text-center font-medium">Bukti</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-default)]">
                                  {list.map((trx, idx) => {
                                    const out = trx.type === 'pengeluaran';
                                    return (
                                      <tr key={trx.id ?? idx}>
                                        <td className="px-3 py-2 font-medium text-[var(--text-main)]">
                                          {trx.title || '-'}
                                        </td>
                                        <td className="px-3 py-2 text-[var(--text-muted)]">
                                          {trx.category || '-'}
                                        </td>
                                        <td className="px-3 py-2 text-[var(--text-muted)]">
                                          {methodLabel[String(trx.paymentMethod || 'tunai').toLowerCase()] || trx.paymentMethod || 'Tunai'}
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-[var(--text-muted)]">
                                          {trx.time || '-'}
                                        </td>
                                        <td className="px-3 py-2 text-[var(--text-muted)]">
                                          {trx.notes || '-'}
                                        </td>
                                        <td className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${out ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'}`}>
                                          {out ? '- ' : '+ '}{formatRupiah(trx.amount)}
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-2 text-center">
                                          {String(trx.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && trx.proofUrl ? (
                                            <button
                                              type="button"
                                              onClick={() => openProof(trx)}
                                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1 text-[11px] font-medium text-[var(--royal-600)] hover:bg-[var(--royal-50)]"
                                            >
                                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                              Lihat
                                            </button>
                                          ) : String(trx.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && (trx.hasProof || trx.paymentProofId) ? (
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
                    })()}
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
              transition: noMotion ? 'none' : 'opacity 180ms ease'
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
              className={`${card} flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden !p-0 shadow-[0_16px_40px_-12px_rgba(15,23,42,0.18),0_6px_16px_-6px_rgba(15,23,42,0.10)]`}
              style={{
                transform: modalShown ? 'none' : 'translateY(8px) scale(0.95)',
                transition: noMotion ? 'none' : `transform 260ms ${EASE_OUT}`
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:gap-4 sm:px-5 sm:py-4">
                <div className="min-w-0">
                  <h3 id={dialogTitleId} className="truncate text-base font-semibold leading-6 text-[var(--text-main)]">
                    {selectedProofModal.title || 'Bukti transaksi'}
                  </h3>
                  <p className="mt-0.5 truncate text-xs leading-4 text-[var(--text-muted)]">
                    <span className="font-mono">{selectedProofModal.id}</span>
                    {selectedProofModal.date ? ` · ${selectedProofModal.date}` : ''}
                    {selectedProofModal.time ? ` ${selectedProofModal.time}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                  <span
                    className={`text-sm font-semibold tabular-nums sm:text-base ${selectedProofModal.type === 'pengeluaran' ? 'text-[var(--cash-out)]' : 'text-[var(--text-main)]'
                      }`}
                  >
                    {selectedProofModal.type === 'pengeluaran' ? 'âˆ’' : '+'} {formatRupiah(selectedProofModal.amount)}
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

              <div className="relative min-h-[12rem] flex-1 overflow-auto bg-[var(--surface-muted)] p-3 sm:p-4">
                {proofStatus === 'loading' && (
                  <div className="absolute inset-3 animate-pulse sm:inset-4 rounded-xl bg-[var(--border-subtle)] motion-reduce:animate-none" aria-hidden="true" />
                )}
                {proofStatus === 'error' ? (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                    <ImageOff {...ico} className="h-6 w-6" />
                    Gambar bukti gagal dimuat.
                  </div>
                ) : (
                  <img
                    src={selectedProofModal.proofUrl}
                    alt={`Bukti transaksi ${selectedProofModal.id}`}
                    onLoad={() => setProofStatus('ok')}
                    onError={() => setProofStatus('error')}
                    onClick={() => setProofZoom((z) => !z)}
                    className={`mx-auto rounded-lg bg-[var(--surface-card)] ${proofZoom ? 'max-w-none cursor-zoom-out' : 'max-h-[60vh] max-w-full cursor-zoom-in object-contain'
                      } ${proofStatus === 'ok' ? 'opacity-100' : 'opacity-0'}`}
                    style={{ transition: noMotion ? 'none' : 'opacity 200ms ease' }}
                  />
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 sm:px-5">
                <p className="hidden text-xs text-[var(--text-muted)] sm:block">
                  {proofStatus === 'ok' ? (proofZoom ? 'Klik gambar untuk memperkecil' : 'Klik gambar untuk memperbesar') : '\u00A0'}
                </p>
                <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-end">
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
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  Sun,
  Sunset,
  Wallet,
  X,
} from 'lucide-react';
import { formatRupiah } from '../data/mockData';
import { reveal as makeReveal, usePageReveal } from '../lib/motion';
import TxSearch from '../components/ui/TxSearch';
import { AnimatedModal, Input } from '../components/ui';
import EmptyNote from '../components/ui/EmptyNote';
import OrbField, { OrbStyle } from '../components/ui/HeroOrbs';
import { useOrbParallax, useOrbPulse } from '../hooks/useOrbEffects';
import {
  card,
  Notice,
  ShiftTag,
} from '../lib/ui';
import { ico, methodIcon, methodLabel, todayISO } from '../lib/uiData';
import { filterTransactionsForSession } from '../lib/sessionFilters';

// ── Textbox dengan kursor kustom & glow (dipakai di modal stok materai) ──
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const CARET_DELAY_MS = 150; // jeda kursor setelah klik
const CARET_FADE_MS = 200; // lama kursor memudar masuk

const COPY_STYLES = [
  'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'fontKerning',
  'fontFeatureSettings', 'fontVariantNumeric', 'textTransform',
];
// Tambahan untuk textarea agar pembungkusan barisnya sama persis.
const BOX_STYLES = [
  'boxSizing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderStyle',
  'textIndent', 'wordSpacing', 'tabSize',
];

// Kursor kustom: meluncur halus, memanjang & berpendar tiap ketikan, berkedip saat diam.
// Harus diletakkan tepat setelah <input>/<textarea>, di dalam pembungkus "relative" yang sama.
function TypingCaret({ value, type = 'text' }) {
  const ref = useRef(null);
  const previous = useRef(value);
  const refresh = useRef(null);

  useEffect(() => {
    const caret = ref.current;
    const input = caret?.previousElementSibling;
    if (!input || !caret.animate || prefersReducedMotion()) return;
    const isArea = input.tagName === 'TEXTAREA';
    const isPassword = type === 'password';

    // Elemen bayangan untuk mengukur posisi teks sebelum kursor.
    const probe = document.createElement(isPassword ? 'input' : isArea ? 'div' : 'span');
    const marker = document.createElement('span');
    if (isPassword) {
      probe.type = 'password';
      probe.tabIndex = -1;
      probe.autocomplete = 'off';
      Object.assign(probe.style, { width: '0', minWidth: '0', padding: '0', border: '0' });
    }
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, {
      position: 'absolute', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none',
      whiteSpace: isArea ? 'pre-wrap' : 'pre', overflowWrap: isArea ? 'break-word' : 'normal',
    });
    input.parentElement.appendChild(probe);

    let frame;
    let blink;
    let entrance;

    const place = () => {
      const { selectionStart: start, selectionEnd: end } = input;
      const visible = document.activeElement === input && start !== null && start === end;
      caret.style.display = visible ? 'block' : 'none';
      if (!visible) return;

      const style = getComputedStyle(input);
      COPY_STYLES.forEach((key) => { probe.style[key] = style[key]; });
      const border = parseFloat(style.borderLeftWidth);
      const height = parseFloat(style.fontSize) * 1.2;
      const before = input.value.slice(0, start);
      let x;
      let y;

      if (isArea) {
        BOX_STYLES.forEach((key) => { probe.style[key] = style[key]; });
        // lebar isi mengikuti textarea (scrollbar ikut dikurangi)
        probe.style.width = `${input.offsetWidth - (input.offsetWidth - input.clientWidth - border - parseFloat(style.borderRightWidth))}px`;
        probe.textContent = before;
        marker.textContent = '\u200b';
        probe.appendChild(marker);
        const lineHeight = parseFloat(style.lineHeight) || height;
        x = border + marker.offsetLeft;
        y = parseFloat(style.borderTopWidth) + marker.offsetTop - input.scrollTop
          + (marker.offsetHeight - height) / 2;
        // sembunyikan jika barisnya tergulung keluar area
        if (y < 0 || y + height > input.offsetHeight + lineHeight / 4) caret.style.display = 'none';
      } else {
        if (isPassword) probe.value = before;
        else probe.textContent = before;
        const textWidth = !before ? 0 : isPassword ? probe.scrollWidth : probe.offsetWidth;
        const min = parseFloat(style.paddingLeft);
        // jangan pakai clientLeft/clientWidth: pada <input>, Chromium ikut memasukkan padding
        const max = input.offsetWidth - border - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
        // rata kanan: teks mulai dari (tepi kanan - lebar seluruh teks)
        let shift = 0;
        if (style.textAlign === 'right' || style.textAlign === 'end') {
          probe.textContent = input.value;
          shift = Math.max(max - min - probe.offsetWidth, 0);
        }
        x = border + Math.min(Math.max(min + shift + textWidth - input.scrollLeft, min), max);
        y = (input.offsetHeight - height) / 2;
      }

      caret.style.height = `${height}px`;
      caret.style.transform = `translate(${input.offsetLeft + x}px, ${input.offsetTop + y}px)`;
    };

    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        place();
        blink?.cancel();
        blink = caret.firstElementChild.animate(
          [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0.1, offset: 0.75 }, { opacity: 1 }],
          { duration: 1100, iterations: Infinity, easing: 'ease-in-out' }
        );
      });
    };
    refresh.current = update;

    // Saat baru difokus, kursor menunggu animasi klik sebentar lalu memudar masuk.
    const fadeIn = () => {
      entrance?.cancel();
      entrance = caret.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: CARET_FADE_MS, delay: CARET_DELAY_MS, easing: 'ease-out', fill: 'backwards',
      });
    };
    // Kalau pengguna langsung mengetik, kursor tampil tanpa menunggu.
    const showNow = () => entrance?.cancel();

    const events = ['input', 'keyup', 'click', 'select', 'focus', 'blur', 'scroll'];
    input.style.caretColor = 'transparent';
    input.addEventListener('focus', fadeIn);
    input.addEventListener('input', showNow);
    events.forEach((name) => input.addEventListener(name, update));
    document.addEventListener('selectionchange', update);
    window.addEventListener('resize', update);
    document.fonts?.ready.then(update);
    update();

    return () => {
      refresh.current = null;
      cancelAnimationFrame(frame);
      blink?.cancel();
      entrance?.cancel();
      probe.remove();
      input.style.caretColor = '';
      caret.style.display = 'none';
      input.removeEventListener('focus', fadeIn);
      input.removeEventListener('input', showNow);
      events.forEach((name) => input.removeEventListener(name, update));
      document.removeEventListener('selectionchange', update);
      window.removeEventListener('resize', update);
    };
  }, [type]);

  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    if (prefersReducedMotion()) return;
    refresh.current?.(); // nilai bisa berubah dari luar (format angka, tombol nominal cepat)
    ref.current?.firstElementChild?.animate?.(
      [
        { transform: 'scaleY(1)' },
        { transform: 'scaleY(1.3)', offset: 0.35 },
        { transform: 'scaleY(1)' },
      ],
      { duration: 240, easing: 'ease-out' }
    );
  }, [value]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 hidden w-px transition-transform duration-100 ease-out"
    >
      <span className="block h-full w-full rounded-full bg-[var(--royal-500)]" />
    </span>
  );
}

const GLOW_CSS = `
.glow-pill{position:relative;isolation:isolate;border-radius:var(--pr,.75rem)}
@property --gr{syntax:'<length>';inherits:false;initial-value:150px}
.glow-pill::before,.glow-pill::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity 220ms ease}
.glow-pill::before{z-index:-1;background:radial-gradient(90px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%);filter:blur(7px)}
.glow-pill::after{--gr:150px;z-index:2;padding:1px;transition:opacity 220ms ease,padding 300ms ease,--gr 1200ms cubic-bezier(.3,.7,.3,1);background:radial-gradient(var(--gr) circle at var(--gx,50%) var(--gy,50%),var(--royal-500) calc(var(--gr)*.4),color-mix(in srgb,var(--royal-400) 45%,transparent) calc(var(--gr)*.62),transparent calc(var(--gr)*.8));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
.glow-pill:hover::before{opacity:.55}
.glow-pill:hover::after{opacity:1}
.glow-pill.glow-press:active::after,.glow-pill.is-active::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6)}
.glow-pill.is-active::after{padding:2px}
.glow-field:focus-within::after,.glow-field:has(button[aria-haspopup][aria-expanded="true"])::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6);padding:2px}
.glow-field :is(input,textarea,select):not([type=hidden]):focus,.glow-field button[aria-haspopup][aria-expanded="true"],.glow-field button[aria-haspopup]:focus{border:1px solid transparent!important;box-shadow:none!important;outline:none!important}
.glow-pill :is(input,textarea,select):not([type=hidden]){display:block}
@media (max-width:639px){.glow-pill :is(input,textarea):not([type=hidden]):not(#amount){font-size:13px}}
@supports (-webkit-touch-callout:none){@media (max-width:639px){.glow-pill :is(input,textarea):not([type=hidden]):not(#amount){font-size:16px}}}
.glow-pill :is(input,textarea,select):not([type=hidden]),.glow-pill button[aria-haspopup]{background-color:var(--surface-card)!important;border-radius:var(--pr,.75rem)!important}
.glow-pill :is(input,textarea,select):not([type=hidden]):not(:focus),.glow-pill button[aria-haspopup]:not([aria-expanded="true"]):not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
.glow-pill button[aria-haspopup]:hover:not(:active){transform:none!important;translate:none!important}
@media (hover:none){.glow-pill::before,.glow-pill:not(.is-active):not(.glow-press:active):not(.glow-field:focus-within)::after{display:none}}
@media (prefers-reduced-motion:reduce){.glow-pill::before,.glow-pill::after{transition:none}}
.glow-pill.glow-sm::before{background:radial-gradient(36px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%)}
.glow-pill.glow-sm::after{--gr:60px}
.glow-pill.glow-sm.glow-field:focus-within::after{--gr:calc(var(--gd,300px)*2.6)}
`;

function trackGlow(e) {
  const el = e.currentTarget;
  // Saat sudah aktif/fokus, titik pusat dikunci di titik klik supaya stroke penuh tidak bergeser mengikuti kursor.
  if (el.matches('.glow-field:focus-within, .is-active')) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--gx', `${e.clientX - r.left}px`);
  el.style.setProperty('--gy', `${e.clientY - r.top}px`);
}

// Klik: simpan titik klik + jarak ke sudut terjauh, supaya glow mengembang sampai menutup SELURUH keliling pill (full stroke).
function pressGlow(e) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = e.clientX - r.left;
  const y = e.clientY - r.top;
  el.style.setProperty('--gx', `${x}px`);
  el.style.setProperty('--gy', `${y}px`);
  el.style.setProperty('--gd', `${Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y))}px`);
}

// Pembungkus pill mandiri (dipakai chip). Field memakai mekanisme yang sama.
function GlowField({ radius = '0.75rem', className = '', children }) {
  return (
    <div
      className={`glow-pill glow-field ${className}`}
      style={{ '--pr': radius }}
      onMouseMove={trackGlow}
      onPointerDown={pressGlow}
    >
      <style>{GLOW_CSS}</style>
      {children}
    </div>
  );
}

const glassCard =
  'rounded-2xl bg-[var(--glass-subtle)] border border-[var(--glass-border)] backdrop-blur-xl shadow-[var(--shadow-glass-card)] p-3 sm:p-4';
// Subjudul satu baris: [ikon shift] Rabu, 16 Desember 2026 · 17:16 WIB
function LiveClock({ Icon = Clock }) {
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
      <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 text-[var(--text-inverse)]" aria-hidden="true" />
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

const heroBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[var(--surface-app)] px-4 text-sm font-semibold text-[var(--text-main)] shadow-[var(--shadow-inset-hero)] outline-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-inset-hero-hover)] active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--ring-on-dark)] disabled:opacity-50 disabled:pointer-events-none motion-reduce:transition-none';

const HERO_ORBS = [
  { className: '-top-24 -right-16 h-64 w-64', fillClass: 'bg-[var(--glass-line)]', depth: 0.7, alpha: 0.9, drift: 'a', dur: 24, phase: 6, delay: 260, pulse: true },
  { className: '-left-28 -bottom-44 h-80 w-80', fillClass: 'bg-[var(--glass-soft)]', depth: 0.5, drift: 'b', dur: 28, phase: 12, delay: 200 },
  { className: 'left-[40%] -top-8 h-20 w-20', fillClass: 'bg-[var(--glass-soft)]', depth: 0.9, alpha: 0.7, drift: 'c', dur: 19, phase: 3, delay: 380 },
  { className: 'right-[30%] -bottom-10 h-24 w-24', fillClass: 'bg-[var(--glass-line)]', depth: 1.2, alpha: 0.55, drift: 'b', dur: 22, phase: 9, delay: 480 },
  { className: '-left-4 top-[42%] h-14 w-14', fillClass: 'bg-[var(--glass-soft)]', depth: 1.0, alpha: 0.8, drift: 'a', dur: 17, phase: 5, delay: 540 },
  { className: 'hidden sm:block left-[12%] top-[14%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.6, drift: 'twinkle', dur: 5.5, phase: 1, delay: 1000 },
  { className: 'hidden sm:block left-[34%] top-[44%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.2, drift: 'twinkle', dur: 7, phase: 4, delay: 1100 },
  { className: 'hidden sm:block left-[48%] top-[18%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.8, drift: 'twinkle', dur: 6, phase: 2, delay: 1200 },
  { className: 'hidden sm:block right-[12%] top-[16%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.4, drift: 'twinkle', dur: 8, phase: 5, delay: 1300 },
  { className: 'hidden sm:block right-[40%] bottom-[18%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'twinkle', dur: 9, phase: 3, delay: 1400 },
  { className: 'hidden sm:block right-[6%] top-[52%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'float', dur: 13, phase: 7, delay: 1050 },
  { className: 'hidden sm:block left-[8%] bottom-[22%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.6, drift: 'float', dur: 12, phase: 9, delay: 1150 },
  { className: 'hidden sm:block left-[26%] bottom-[8%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'rise', dur: 15, phase: 3, delay: 1000 },
  { className: 'hidden sm:block right-[22%] bottom-[10%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.6, drift: 'rise', dur: 18, phase: 11, delay: 1100 },
];

export default function CloseSessionPage({
  currentUser,
  activeSession,
  transactions = [],
  onCloseSession,
  onNavigateToForm,
  onNavigateToHistory,
}) {
  const { ready, settled } = usePageReveal();
  const reveal = makeReveal(ready, settled);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewProofUrl, setPreviewProofUrl] = useState('');
  const [materaiStock, setMateraiStock] = useState('50');

  const MATERAI_FULL_STOCK = 50;
  const MATERAI_PRICE = 12000;
  const stepMaterai = (step) =>
    setMateraiStock((v) => String(Math.max(0, Math.min(MATERAI_FULL_STOCK, (Number(v) || 0) + step))));
  const hasMateraiInput = String(materaiStock).trim() !== '';
  const remainingMaterai = hasMateraiInput
    ? Math.max(0, Math.min(MATERAI_FULL_STOCK, Number(String(materaiStock).replace(/\D/g, '') || 0)))
    : MATERAI_FULL_STOCK;
  const soldMaterai = hasMateraiInput ? Math.max(0, MATERAI_FULL_STOCK - remainingMaterai) : 0;
  const materaiCash = soldMaterai * MATERAI_PRICE;
  const [, setNextShift] = useState(() =>
    (activeSession?.shift || currentUser?.shift) === 'pagi' ? 'siang' : 'pagi',
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const effectiveShift = activeSession?.shift || currentUser?.shift || 'pagi';

  const sessionTransactions = useMemo(() => {
    return filterTransactionsForSession(transactions, activeSession, currentUser?.shift);
  }, [transactions, activeSession, currentUser?.shift]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? sessionTransactions
      : sessionTransactions.filter((t) =>
        `${t.id} ${t.title} ${t.category} ${t.paymentMethod} ${t.notes || ''}`.toLowerCase().includes(q),
      );
    return list.toSorted((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return String(b.id || '').localeCompare(String(a.id || ''), undefined, { numeric: true });
    });
  }, [sessionTransactions, searchQuery]);

  const stats = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    let tunai = 0;
    let nonTunai = 0;
    for (const t of sessionTransactions) {
      const amt = Number(t.amount || 0);
      if (t.type === 'pengeluaran') {
        keluar += amt;
      } else {
        masuk += amt;
        if (String(t.paymentMethod || '').toLowerCase() === 'tunai') {
          tunai += amt;
        } else {
          nonTunai += amt;
        }
      }
    }
    return {
      masuk,
      keluar,
      bersih: masuk - keluar,
      tunai,
      nonTunai,
      count: sessionTransactions.length,
    };
  }, [sessionTransactions]);

  const handleCloseAndGoHistory = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback({ type: '', message: '' });
    try {
      const recapSnapshot = {
        id: `recap-${Date.now()}`,
        date: todayISO(),
        shift: activeSession?.shift || currentUser?.shift || 'pagi',
        closedAt: new Date().toISOString(),
        closedBy: currentUser?.name || currentUser?.username || 'Karyawan',
        totalIncome: stats.masuk,
        totalExpense: stats.keluar,
        netCash: stats.bersih,
        transactionCount: stats.count,
        materaiRemaining: remainingMaterai,
        materaiSold: soldMaterai,
        materaiCash,
        transactions: sessionTransactions,
      };
      await onCloseSession?.(recapSnapshot);
      setConfirmOpen(false);
      onNavigateToHistory?.();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal menutup sesi shift.',
      });
      setSubmitting(false);
    }
  };

  // Lingkaran dekoratif hero: parallax mouse + riak tipis saat shift/konfirmasi/jumlah transaksi berubah.
  const orbs = useOrbParallax();
  const orbPulse = useOrbPulse(`${effectiveShift}|${confirmOpen}|${stats.count}`);

  const ShiftIcon = effectiveShift === 'siang' ? Sunset : Sun;

  return (
    <div className="space-y-5">
      {/* HERO TUTUP SESI */}
      <section
        onMouseMove={orbs.onMouseMove}
        onMouseLeave={orbs.onMouseLeave}
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        className="relative overflow-hidden rounded-[22px] p-4 sm:p-5 lg:p-6 text-[var(--text-inverse)] shadow-[var(--shadow-royal-hero)]"
      >
        <OrbStyle />
        <OrbField layerRef={orbs.register} orbs={HERO_ORBS} pulse={orbPulse} />
        <div className="relative grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-center lg:gap-6">
          {/* Kiri: judul, info sesi, lalu tombol aksi */}
          <div className="relative z-10 flex min-w-0 flex-col gap-4 sm:gap-5">
            <div className="min-w-0 space-y-1.5">
              <h1 className="text-2xl leading-[1.15] font-semibold tracking-tight sm:text-3xl lg:text-4xl">
                Tutup Sesi Shift
              </h1>
              <LiveClock Icon={ShiftIcon} />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setNextShift(effectiveShift === 'pagi' ? 'siang' : 'pagi');
                  setConfirmOpen(true);
                }}
                className={`${heroBtn} max-sm:w-full`}
              >
                <Lock {...ico} className="h-4 w-4 text-[var(--royal-600)]" />
                Tutup sesi shift
              </button>

              {onNavigateToForm && (
                <button
                  type="button"
                  onClick={onNavigateToForm}
                  className="inline-flex min-h-11 max-sm:w-full items-center justify-center gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] px-4 text-sm font-medium text-[var(--text-inverse)] transition hover:bg-white/15 active:scale-[0.98]"
                >
                  Catat transaksi
                </button>
              )}
            </div>
          </div>

          {/* Kanan: kartu ringkas */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={`${glassCard} flex flex-col`}>
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Wallet className="h-4 w-4 text-[var(--text-inverse)]" aria-hidden="true" />
                Kas bersih sesi
              </p>
              <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tracking-tight tabular-nums">
                {formatRupiah(stats.bersih)}
              </p>
              <p className="mt-auto pt-3 text-xs text-[color:var(--glass-text-soft)]">
                {stats.count} transaksi tercatat
              </p>
            </div>

            <div className={`${glassCard} flex flex-col`}>
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Clock className="h-4 w-4 text-[var(--text-inverse)]" aria-hidden="true" />
                Arus kas sesi
              </p>
              <div className="mt-2 space-y-1 text-xs">
                <p className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[color:var(--glass-text-soft)]">
                    <ArrowDownLeft className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                    Masuk
                  </span>
                  <span className="font-semibold">{formatRupiah(stats.masuk)}</span>
                </p>
                <p className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="inline-flex items-center gap-1 text-[color:var(--glass-text-soft)]">
                    <ArrowUpRight className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    Keluar
                  </span>
                  <span className="font-semibold">{formatRupiah(stats.keluar)}</span>
                </p>
                <p className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[color:var(--glass-text-soft)] tabular-nums">
                  <span>Tunai / Non-tunai</span>
                  <span>
                    {formatRupiah(stats.tunai)} / {formatRupiah(stats.nonTunai)}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {feedback.message && (
        <Notice kind={feedback.type === 'success' ? 'success' : 'error'}>
          <span className="font-medium">{feedback.message}</span>
        </Notice>
      )}


      {/* DAFTAR TRANSAKSI SELAMA SHIFT AKTIF */}
      <section style={reveal(2)} className={`${card} p-5 space-y-4`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-main)]">
              Transaksi Selama Shift Aktif
            </h2>
          </div>

          <TxSearch
            value={searchQuery}
            onChange={setSearchQuery}
            label="Cari transaksi sesi"
            placeholder="Cari transaksi di sesi ini..."
          />
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] py-12 text-center">
            <EmptyNote
              title="Belum ada transaksi pada shift aktif ini"
              hint="Setiap transaksi yang Anda catat selama sesi berlangsung akan muncul di sini."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <th className="py-2.5 pr-3 font-medium">Nama</th>
                  <th className="py-2.5 pr-3 font-medium">Waktu</th>
                  <th className="py-2.5 pr-3 font-medium">Kategori</th>
                  <th className="py-2.5 pr-3 font-medium">Shift</th>
                  <th className="py-2.5 pr-3 font-medium">Metode</th>
                  <th className="py-2.5 pr-3 font-medium">Keterangan</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Nominal</th>
                  <th className="py-2.5 px-3 text-center font-medium">Bukti</th>
                  <th className="py-2.5 pl-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((trx) => {
                  const isExp = trx.type === 'pengeluaran';
                  const MethodIcon = methodIcon[String(trx.paymentMethod || 'tunai').toLowerCase()] || methodIcon.tunai;
                  const needsReview = trx.status === 'perlu_ditinjau' || trx.isDuplicate;
                  return (
                    <tr
                      key={trx.id}
                      className="border-b border-[var(--border-default)] last:border-b-0 hover:bg-[var(--surface-muted)]"
                    >
                      <td className="py-3 pr-3 font-medium text-[var(--text-main)]">
                        {isExp ? '-' : (trx.title || '-')}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-medium text-[var(--text-main)]">{trx.time || '-'} WIB</div>
                        <div className="text-xs text-[var(--text-muted)]">{trx.id}</div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className="rounded-lg bg-[var(--surface-muted)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
                          {trx.category || 'Lain-lain'}
                        </span>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <ShiftTag shift={trx.shift} />
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-xs text-[var(--text-main)]">
                        <span className="inline-flex items-center gap-1.5">
                          <MethodIcon className="h-3.5 w-3.5 text-[var(--royal-600)]" aria-hidden="true" />
                          {methodLabel[String(trx.paymentMethod || '').toLowerCase()] || trx.paymentMethod}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-xs text-[var(--text-muted)]">
                        {trx.notes || '-'}
                      </td>
                      <td
                        className={`py-3 pr-3 text-right font-semibold whitespace-nowrap tabular-nums ${isExp ? 'text-[var(--cash-out)]' : 'text-[var(--text-main)]'
                          }`}
                      >
                        {isExp ? '−' : '+'} {formatRupiah(trx.amount)}
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {String(trx.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && trx.proofUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewProofUrl(trx.proofUrl)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1 text-xs font-medium text-[var(--royal-600)] hover:bg-[var(--royal-50)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Lihat
                          </button>
                        ) : String(trx.paymentMethod || 'tunai').toLowerCase() !== 'tunai' && (trx.hasProof || trx.paymentProofId) ? (
                          <span className="text-xs font-medium text-[var(--cash-in)]">Terlampir</span>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">Tanpa nota</span>
                        )}
                      </td>
                      <td className="py-3 pl-2 whitespace-nowrap text-xs">
                        {needsReview ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-50)] px-2 py-0.5 font-medium text-[var(--amber-700)]">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Perlu ditinjau
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cash-in-light)] px-2 py-0.5 font-medium text-[var(--cash-in)]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Terkonfirmasi
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL KONFIRMASI TUTUP SESI */}
      <AnimatedModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        ariaLabelledBy="close-session-modal-title"
        panelClassName={`${card} flex w-full max-w-2xl max-h-[90vh] flex-col overflow-hidden !p-0`}
      >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--royal-50)] text-[var(--royal-600)]">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="close-session-modal-title" className="text-base font-semibold leading-6 text-[var(--text-main)]">
                    Konfirmasi Tutup Sesi
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Periksa ringkasan transaksi dan stok materai sebelum menutup sesi.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)]"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
              {/* Info Shift & Operator */}
              <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3 text-xs">
                <div>
                  <span className="block text-[var(--text-muted)]">Shift</span>
                  <span className="mt-0.5 block font-semibold capitalize text-[var(--text-main)]">
                    Shift {effectiveShift === 'siang' ? 'Siang' : 'Pagi'}
                  </span>
                </div>
                <div>
                  <span className="block text-[var(--text-muted)]">Nama Operator</span>
                  <span className="mt-0.5 block truncate font-semibold text-[var(--text-main)]">
                    {currentUser?.name || currentUser?.full_name || currentUser?.username || 'Karyawan'}
                  </span>
                </div>
              </div>

              {/* Ringkasan Pemasukan, Pengeluaran, Kas Bersih */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {[
                  ['Total Pemasukan', stats.masuk, ArrowDownLeft, 'bg-[var(--cash-in-light)] text-[var(--cash-in)]'],
                  ['Total Pengeluaran', stats.keluar, ArrowUpRight, 'bg-[var(--cash-out-light)] text-[var(--cash-out)]'],
                  ['Kas Bersih', stats.bersih, Wallet, 'bg-[var(--royal-50)] text-[var(--royal-700)]'],
                ].map(([name, amount, Icon, tone]) => (
                  <div key={name} className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-3 shadow-[var(--shadow-royal-card)]">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${tone}`}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">{name}</span>
                    </div>
                    <span className="mt-2 block text-base font-bold tabular-nums text-[var(--text-main)]">{formatRupiah(amount)}</span>
                  </div>
                ))}
              </div>

              {/* Daftar Semua Transaksi Hari Ini */}
              <div className="space-y-2 border-t border-[var(--border-default)] pt-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-sm font-semibold text-[var(--text-main)]">Semua Transaksi Sesi Ini</span>
                  <span className="text-[var(--text-muted)]">{stats.count} transaksi</span>
                </div>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] divide-y divide-[var(--border-default)] text-xs">
                  {sessionTransactions.length === 0 ? (
                    <p className="py-4 text-center text-[var(--text-muted)]">Belum ada transaksi.</p>
                  ) : (
                    sessionTransactions.map((trx) => {
                      const isExp = trx.type === 'pengeluaran';
                      return (
                        <div key={trx.id} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <p className="truncate font-medium text-[var(--text-main)]">
                              {isExp ? (trx.notes || 'Pengeluaran') : (trx.title || trx.category || '-')}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {trx.time || '-'} · {methodLabel[String(trx.paymentMethod || 'tunai').toLowerCase()] || 'Tunai'}
                            </p>
                          </div>
                          <span className={`shrink-0 font-semibold tabular-nums ${isExp ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'}`}>
                            {isExp ? '−' : '+'} {formatRupiah(trx.amount)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Stok Materai */}
              <div className="space-y-3 border-t border-[var(--border-default)] pt-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label htmlFor="materai-stock-input" className="block text-xs font-semibold text-[var(--text-main)]">
                      Stok Materai Tersisa (pcs)
                    </label>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Stok utuh {MATERAI_FULL_STOCK} pcs · Harga {formatRupiah(MATERAI_PRICE)}/pcs
                    </p>
                  </div>
                  <GlowField className="glow-sm w-24 shrink-0">
                    <Input
                      id="materai-stock-input"
                      type="text"
                      spellCheck={false}
                      autoComplete="off"
                      inputMode="numeric"
                      value={materaiStock}
                      onChange={(e) => setMateraiStock(e.target.value.replace(/\D/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                        e.preventDefault();
                        stepMaterai(e.key === 'ArrowUp' ? 1 : -1);
                      }}
                      className="h-10 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] pr-8 pl-3 text-right text-sm font-semibold tabular-nums text-[var(--text-main)] outline-none focus:border-[color:var(--royal-500)]"
                    />
                    <TypingCaret value={materaiStock} />
                    <div className="absolute inset-y-1 right-1 z-[3] flex w-6 flex-col">
                      {[[1, ChevronUp, 'Tambah stok'], [-1, ChevronDown, 'Kurangi stok']].map(([step, Arrow, name]) => {
                        // di batas (50 atau 0) tombol mengecil & memudar, posisinya tetap
                        const hidden = step > 0 ? Number(materaiStock) >= MATERAI_FULL_STOCK : materaiStock !== '' && Number(materaiStock) <= 0;
                        return (
                          <button
                            key={step}
                            type="button"
                            aria-label={name}
                            disabled={hidden}
                            onClick={() => stepMaterai(step)}
                            className={`flex min-h-0 flex-1 cursor-pointer items-center justify-center rounded-md text-[var(--text-muted)] transition-all duration-300 hover:bg-[var(--royal-50)] hover:text-[var(--royal-600)] active:scale-90 motion-reduce:transition-none ${hidden ? 'pointer-events-none scale-50 opacity-0' : 'scale-100 opacity-100'}`}
                          >
                            <Arrow className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  </GlowField>
                </div>
                <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-2 text-xs">
                  <span className="text-[var(--text-muted)]">
                    Terjual <b className="text-[var(--text-main)]">{soldMaterai} pcs</b> × {formatRupiah(MATERAI_PRICE)}
                  </span>
                  <span className="text-sm font-bold tabular-nums text-[var(--royal-700)]">
                    Uang Materai: {formatRupiah(materaiCash)}
                  </span>
                </div>
              </div>

            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--border-default)] bg-[var(--surface-muted)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1">{stats.count} transaksi</span>
                <span className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1">{soldMaterai} materai terjual</span>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="h-10 cursor-pointer rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-4 text-sm font-medium text-[var(--text-main)] transition-colors hover:bg-[var(--surface-muted)]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCloseAndGoHistory}
                  disabled={submitting}
                  className="group relative inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[var(--royal-600)] px-5 text-sm font-semibold text-[var(--text-inverse)] shadow-[0_10px_20px_-12px_var(--royal-600)] outline-none transition-all duration-200 hover:-translate-y-px hover:shadow-[0_14px_24px_-12px_var(--royal-600)] active:translate-y-0 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none disabled:hover:translate-y-0 motion-reduce:transition-none max-sm:flex-1"
                >
                  <Lock
                    className="h-4 w-4 transition-transform duration-300 group-hover:translate-y-0.5 motion-reduce:transition-none"
                    aria-hidden="true"
                  />
                  {submitting ? 'Menutup sesi...' : 'Tutup sesi'}
                </button>
              </div>
            </div>
      </AnimatedModal>
      <AnimatedModal
        open={Boolean(previewProofUrl)}
        onClose={() => setPreviewProofUrl('')}
        ariaLabel="Pratinjau bukti transaksi"
        panelClassName="relative flex items-center justify-center bg-transparent !shadow-none"
      >
        <button
          type="button"
          onClick={() => setPreviewProofUrl('')}
          aria-label="Tutup pratinjau"
          className="fixed top-4 right-4 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        {previewProofUrl && (
          <img
            src={previewProofUrl}
            alt="Bukti transaksi"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl bg-[var(--surface-card)] object-contain shadow-2xl"
          />
        )}
      </AnimatedModal>
    </div>
  );
}
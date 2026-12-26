/* eslint-disable react-hooks/refs -- Interaction hooks intentionally attach refs and handlers to their DOM surfaces. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Pencil,
  Plus,
  Sun,
  Sunset,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import { useTimedMessage } from '../hooks/useTimedMessage';
import { useTiltSurface } from '../hooks/useTiltSurface';
import { useMouseGlow } from '../hooks/useMouseGlow';
import OrbField, { OrbStyle } from '../components/ui/HeroOrbs';
import { useOrbParallax, useOrbPulse } from '../hooks/useOrbEffects';
import { useSmoothResize } from '../hooks/useSmoothResize';
import { usePageReveal } from '../lib/motion';
import { AnimatedModal, Input, SegmentedControl, TimeField } from '../components/ui';
import DateField from '../components/ui/DateField';
import {
  field,
  iconBtn,
  label,
  motion,
  Notice
} from '../lib/ui';
import { ico, methodIcon } from '../lib/uiData';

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
        x = border + Math.min(Math.max(min + textWidth - input.scrollLeft, min), max);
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

const rp = (n) => 'Rp ' + Math.abs(n || 0).toLocaleString('id-ID');

const todayISO = () => new Date().toLocaleDateString('sv-SE');
const nowHHMM = () =>
  new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

const emptyForm = () => ({
  title: '',
  type: 'pemasukan',
  category: 'Fotocopy ( print hitam putih)',
  paymentMethod: 'tunai',
  shift: 'pagi',
  amount: '',
  date: todayISO(),
  time: nowHHMM(),
  notes: ''
});

const METHOD_OPTIONS = [
  { id: 'tunai', label: 'Tunai', Icon: methodIcon.tunai },
  { id: 'nontunai', label: 'Non-Tunai', Icon: methodIcon.nontunai }
];

const DEFAULT_CATEGORY_OPTIONS = [
  { value: 'Fotocopy ( print hitam putih)', label: 'Fotocopy ( print hitam putih)' },
  { value: 'Print Warna', label: 'Print Warna' },
  { value: 'jilid', label: 'jilid' },
  { value: 'ATK', label: 'ATK' },
  { value: 'Materai', label: 'Materai' }
];

const TYPE_OPTIONS = [
  { value: 'pemasukan', label: 'Pemasukan', hint: 'Uang masuk' },
  { value: 'pengeluaran', label: 'Pengeluaran', hint: 'Uang keluar' }
];

const QUICK_AMOUNTS = [5000, 10000, 20000, 50000, 100000];
// Tambah cepat: label "+nominal" naik di dalam kolom nominal, angkanya ikut berdenyut biru.
const BOOST_CSS = `
.boost-tag{animation:boost-tag 850ms cubic-bezier(.22,1,.36,1) both}
@keyframes boost-tag{0%{opacity:0;transform:translateY(12px) scale(.9)}30%{opacity:1;transform:translateY(0) scale(1.06)}45%{transform:scale(1)}75%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-8px)}}
@media (prefers-reduced-motion:reduce){.boost-tag{display:none}}
`;

function pulseAmount() {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  document.getElementById('amount')?.animate?.(
    [{ color: '#2563eb' }, { color: '#2563eb', offset: 0.4 }, { color: getComputedStyle(document.getElementById('amount')).color }],
    { duration: 600, easing: 'ease-out' }
  );
}


function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const date = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const tz =
    new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short' }).formatToParts(now).find((x) => x.type === 'timeZoneName')?.value || '';
  const h = now.getHours();
  const Icon = h >= 15 || h < 6 ? Sunset : Sun;
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-base text-[color:var(--glass-text-soft)] tabular-nums">
      <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-[var(--text-inverse)]" aria-hidden="true" />
      <span>{date}</span>
      <span aria-hidden="true" className="hidden sm:inline text-[color:var(--glass-text-dim)]">Â·</span>
      <time dateTime={now.toISOString()} className="whitespace-nowrap">
        {time} {tz}
      </time>
    </p>
  );
}

// Animasi hover icon (sama dengan tombol di hero); elemen induk icon harus punya class `group`.
const ICON_HOVER = 'transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transition-none';
const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';
const tagClass =
  'rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]';
// Kartu kaca di hero: sama persis dengan metrik Dashboard.
const glassCard =
  'rounded-2xl bg-[var(--glass-subtle)] border border-[var(--glass-border)] backdrop-blur-xl shadow-[var(--shadow-glass-card)] p-3 sm:p-4';
const textareaField = `w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 py-2.5 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[color:var(--royal-400)] focus:bg-[var(--surface-card)] focus:outline-none focus:ring-2 focus:ring-[color:var(--royal-300)] motion-reduce:transition-none ${motion}`;

const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';
const amountField = `h-12 sm:h-14 w-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] pr-4 pl-14 text-xl sm:text-2xl font-semibold tabular-nums text-[var(--text-main)] placeholder:text-[var(--text-muted-alt)] focus:border-[color:var(--royal-400)] focus:bg-[var(--surface-card)] focus:outline-none focus:ring-2 focus:ring-[color:var(--royal-300)] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none transition-[border-color,background-color,box-shadow] duration-200 motion-reduce:transition-none`;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// â”€â”€ Pill: putih + stroke tipis abu-abu saat diam; glow aksen mengikuti kursor saat hover â”€â”€
// Glow digambar di wrapper (.glow-pill): ::after = cincin 1px di tepi (stroke), ::before = halo tipis di luar.
// Kontrol di dalamnya (input/textarea/trigger DateField & select) disamakan lewat override CSS,
// jadi komponen UI bersama tidak perlu diubah.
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
// active  : state terpilih â†’ glow dari titik klik mengembang jadi stroke penuh (menggantikan border/ring lama).
// press   : tanpa state tetap (chip aksi) â†’ stroke penuh hanya selama ditekan.
function GlowPill({ radius = '0.75rem', className = '', active = false, press = false, children }) {
  return (
    <div
      className={`glow-pill ${active ? 'is-active' : ''} ${press ? 'glow-press' : ''} ${className}`}
      style={{ '--pr': radius }}
      onMouseMove={trackGlow}
      onPointerDown={pressGlow}
    >
      {children}

    </div>
  );
}

// Pembungkus field: label ikut berwarna saat field fokus; error muncul dengan transisi tinggi halus.
function Field({ htmlFor, text, required, optional, right, error, errorText, errorId, children, className = '', radius = '0.75rem', bare = false }) {
  return (
    <div className={`group/field ${className}`}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className={`${label} mb-0 transition-colors duration-200 group-focus-within/field:text-[var(--royal-600)] motion-reduce:transition-none`}
        >
          {text}
          {required && <span className="text-[var(--cash-out)]"> *</span>}
          {optional && <span className="font-normal text-[var(--text-muted)]"> (opsional)</span>}
        </label>
        {right}
      </div>
      <div
        style={{ '--pr': radius }}
        onMouseMove={trackGlow}
        onPointerDown={pressGlow}
        className={bare ? undefined : `glow-pill glow-field transition-shadow duration-300 motion-reduce:transition-none ${error ? 'ring-2 ring-[color:var(--cash-out)]' : 'ring-0 ring-transparent'
          }`}
      >
        {children}
      </div>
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

// â”€â”€ Popover kustom (portal) dipakai dropdown kategori & pemilih jam â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Dirender lewat portal + posisi fixed supaya tidak terpotong overflow kartu dan
// tidak ikut ter-transform oleh animasi reveal. Animasi masuk/keluar: fade + scale dari arah trigger.
const POP_CSS = `
.pop{animation:pop-in 220ms cubic-bezier(.22,1,.36,1) both}
.pop[data-state=closed]{animation:pop-out 150ms ease-in both;pointer-events:none}
@keyframes pop-in{from{opacity:0;transform:translateY(var(--pop-shift,-6px)) scale(.96)}to{opacity:1;transform:none}}
@keyframes pop-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(var(--pop-shift,-6px)) scale(.97)}}
.tick{display:inline-block;animation:tick 240ms cubic-bezier(.22,1,.36,1) both}
@keyframes tick{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.cat-row{animation:cat-in 260ms cubic-bezier(.22,1,.36,1) backwards}
@keyframes cat-in{from{opacity:0;max-height:0;margin-top:0;transform:translateY(-6px)}to{opacity:1;max-height:3rem;transform:none}}
@media (prefers-reduced-motion:reduce){.pop,.pop[data-state=closed],.tick,.cat-row{animation:none}}
`;

const POP_GAP = 6;
const popSurface =
  'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[0_20px_44px_-14px_rgba(15,23,42,0.35)]';
// Ukuran teks dropdown & opsi â€” ubah di satu tempat ini
const SELECT_TEXT = 'text-[13px] sm:text-[15px]';
const triggerBase = `group flex h-10 w-full cursor-pointer items-center gap-2.5 border border-[var(--border-default)] px-3 text-left font-medium text-[var(--text-main)] outline-none transition-[border-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-[color:var(--royal-300)] motion-reduce:transition-none ${SELECT_TEXT}`;
const triggerOpen = 'border-[color:var(--royal-400)] ring-2 ring-[color:var(--royal-300)]';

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

function Popover({ open, anchorRef, onClose, width, matchWidth = false, role = 'dialog', id, ariaLabel, className = '', children }) {
  const popRef = useRef(null);
  const present = usePresence(open);
  const [pos, setPos] = useState(null);

  const place = useCallback(() => {
    const a = anchorRef.current;
    const p = popRef.current;
    if (!a || !p) return;
    const r = a.getBoundingClientRect();
    const w = matchWidth ? Math.max(r.width, width || 0) : width || r.width;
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

// â”€â”€ Dropdown kategori â”€â”€
function CategorySelect({ id, value, options, onChange, ariaLabel }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const trigRef = useRef(null);
  const selIdx = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options[selIdx];

  const close = useCallback((refocus) => {
    setOpen(false);
    if (refocus) trigRef.current?.focus();
  }, []);
  const openMenu = () => {
    setActive(selIdx);
    setOpen(true);
  };
  const choose = (opt) => {
    onChange(opt.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, id]);

  const onKeyDown = (e) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === 'ArrowDown') setActive((i) => Math.min(options.length - 1, i + 1));
    else if (e.key === 'ArrowUp') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(options.length - 1);
    else if (e.key === 'Enter' || e.key === ' ') choose(options[active]);
    else if (e.key === 'Tab') {
      close(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <>
      <button
        ref={trigRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-opt-${active}` : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={onKeyDown}
        className={`${triggerBase} ${open ? triggerOpen : ''}`}
      >
        <span className="min-w-0 flex-1 truncate">{current?.label}</span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-300 ${EASE} motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <Popover
        open={open}
        anchorRef={trigRef}
        onClose={close}
        width={240}
        matchWidth
        role="listbox"
        id={`${id}-list`}
        ariaLabel={ariaLabel}
        className={`${popSurface} p-1.5`}
      >
        {options.map((opt, i) => {
          const sel = opt.value === value;
          return (
            <div
              key={opt.value}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={sel}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(opt)}
              className={`group flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors duration-150 motion-reduce:transition-none ${SELECT_TEXT} ${sel
                ? 'bg-[var(--royal-50)] font-semibold text-[var(--royal-700)]'
                : i === active
                  ? 'bg-[var(--surface-muted)] text-[var(--text-main)]'
                  : 'text-[var(--text-main)]'
                }`}
            >
              <span className="min-w-0 truncate">{opt.label}</span>
              {sel && <Check className={`h-4 w-4 shrink-0 text-[var(--royal-600)] ${ICON_HOVER}`} strokeWidth={2.5} aria-hidden="true" />}
            </div>
          );
        })}
      </Popover>
    </>
  );
}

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

// Tombol simpan dengan efek bintang: bintang meledak keluar saat hover.
function SparkleSaveButton({ saved, saving = false, block = false, label = 'Simpan transaksi' }) {
  return (
    <>
      <style>{SPARKLE_CSS}</style>
      <button
        type="submit"
        form="transaction-form"
        disabled={saving}
        className={`group sparkle-btn shrink-0${block ? ' w-full' : ''}${saving ? ' opacity-70 cursor-wait' : ''}`}
      >
        <span className="grid place-items-center">
          <span
            className={`col-start-1 row-start-1 inline-flex items-center gap-2 transition-all duration-300 ${EASE} motion-reduce:transition-none ${saved ? '-translate-y-2 opacity-0' : 'translate-y-0 opacity-100'
              }`}
          >
            <Check {...ico} className={`${ico?.className ?? 'h-4 w-4'} ${ICON_HOVER}`} />
            {saving ? 'Menyimpan...' : label}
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

// Header kartu: sama dengan CardHeader di Dashboard (judul 18px semibold, subjudul 14px muted).
function CardHeader({ title, hint: hintText, right }) {
  return (
    <div className="mb-4 sm:mb-5 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-[11rem] flex-1">
        <h2 className="text-base sm:text-lg leading-snug font-semibold text-[var(--text-main)]">{title}</h2>
        {hintText && <p className="mt-1 text-xs sm:text-sm leading-snug text-[var(--text-muted)]">{hintText}</p>}
      </div>
      {right}

    </div>
  );
}

const HERO_ORBS = [
  { className: '-top-24 -right-16 h-64 w-64', fillClass: 'bg-[var(--glass-line)]', depth: 0.7, alpha: 0.85, drift: 'c', dur: 31, phase: 5, delay: 260 },
  { className: '-left-24 -bottom-40 h-72 w-72', fillClass: 'bg-[var(--glass-soft)]', depth: 0.5, drift: 'b', dur: 27, phase: 10, delay: 200, pulse: true },
  { className: 'left-[38%] -top-10 h-24 w-24', fillClass: 'bg-[var(--glass-soft)]', depth: 0.9, alpha: 0.7, drift: 'a', dur: 20, phase: 6, delay: 380 },
  { className: 'right-[26%] -bottom-8 h-20 w-20', fillClass: 'bg-[var(--glass-line)]', depth: 1.2, alpha: 0.55, drift: 'c', dur: 18, phase: 12, delay: 520 },
  { className: 'hidden sm:block left-[20%] top-[16%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.6, drift: 'twinkle', dur: 6, phase: 2, delay: 1000 },
  { className: 'hidden sm:block right-[34%] top-[30%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 2.2, drift: 'twinkle', dur: 8, phase: 5, delay: 1100 },
  { className: 'hidden sm:block left-[60%] top-[12%] h-1.5 w-1.5', fillClass: 'bg-[var(--glass-line)]', depth: 2.4, drift: 'twinkle', dur: 7, phase: 1, delay: 1200 },
  { className: 'hidden sm:block left-[8%] top-[46%] h-2.5 w-2.5', fillClass: 'bg-[var(--glass-line)]', depth: 2, drift: 'float', dur: 13, phase: 4, delay: 1050 },
  { className: 'hidden sm:block right-[8%] bottom-[16%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'float', dur: 11, phase: 9, delay: 1150 },
  { className: 'hidden sm:block left-[30%] bottom-[10%] h-2 w-2', fillClass: 'bg-[var(--glass-line)]', depth: 1.8, drift: 'rise', dur: 15, phase: 3, delay: 1000 },
  { className: 'hidden sm:block left-[54%] bottom-[6%] h-3 w-3', fillClass: 'bg-[var(--glass-line)]', depth: 1.6, drift: 'rise', dur: 18, phase: 11, delay: 1100 },
];

export default function TransactionFormPage({
  currentShift = 'pagi',
  transactions = [],
  onSaveTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onNavigateToHistory
}) {
  const [form, setForm] = useState(() => ({
    ...emptyForm(),
    shift: currentShift
  }));
  const [errors, setErrors] = useState({});
  const [boost, setBoost] = useState(null); // animasi tambah cepat
  const [extraCategories, setExtraCategories] = useState([]);
  // baris menciut dulu, baru dibuang dari state
  const removeCategoryRow = (row, idx) => {
    if (row.dataset.leaving) return;
    const remove = () => setExtraCategories((prev) => prev.filter((_, i) => i !== idx));
    if (!row.animate || prefersReducedMotion()) return remove();
    row.dataset.leaving = 'true';
    const exit = row.animate(
      [
        { opacity: 1, height: `${row.offsetHeight}px`, marginTop: getComputedStyle(row).marginTop },
        { opacity: 0, height: '0px', marginTop: '0px', transform: 'translateX(12px)' },
      ],
      { duration: 200, easing: 'ease-in', fill: 'forwards' }
    );
    exit.onfinish = () => {
      flushSync(remove);
      // node bisa dipakai ulang React (key = indeks), jadi dibersihkan lagi
      delete row.dataset.leaving;
      exit.cancel();
    };
  };
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const {
    message: feedback,
    showMessage: showFeedback,
    clearMessage: clearFeedback
  } = useTimedMessage({ type: '', message: '' }, 5000);
  const { reveal } = usePageReveal();

  // Efek hero yang sama dengan Dashboard: glow mengikuti mouse + aksen tilt pada kartu kaca.
  // Kartu kaca tidak punya transform reveal sendiri (hero yang di-reveal), jadi tilt aman aktif langsung.
  const heroGlow = useMouseGlow({ size: 420, opacity: 0.12 });
  // Lingkaran dekoratif hero: parallax mouse + riak tipis saat data/filter berubah.
  const orbs = useOrbParallax();
  const orbPulse = useOrbPulse(`${form.type}|${form.shift}|${saved}`);
  const tiltAmount = useTiltSurface({ enabled: true });
  const tiltShift = useTiltSurface({ enabled: true });
  useSmoothResize(tiltShift.ref);
  const tiltCount = useTiltSurface({ enabled: true });
  useSmoothResize(tiltCount.ref);

  const set = (key) => (e) => {
    const { value } = e.target;
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
  };

  // Status "Tersimpan" pada tombol hilang sendiri setelah sebentar
  useEffect(() => {
    if (!saved) return undefined;
    const t = setTimeout(() => setSaved(false), 2200);
    return () => clearTimeout(t);
  }, [saved]);
  const setValue = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const handleAddQuickAmount = (val) => {
    const current = Number(form.amount) || 0;
    setForm((prev) => ({ ...prev, amount: String(current + val) }));
    setErrors((prev) => (prev.amount ? { ...prev, amount: false } : prev));
  };

  const handleAddCategoryRow = () => {
    setExtraCategories((prev) => [...prev, DEFAULT_CATEGORY_OPTIONS[0].value]);
  };

  const handleStartEdit = (t) => {
    const parts = String(t.category || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const primaryCat = parts[0] || DEFAULT_CATEGORY_OPTIONS[0].value;
    setExtraCategories(parts.slice(1));
    setForm({
      title: t.type === 'pengeluaran' ? '' : (t.title || ''),
      type: t.type || 'pemasukan',
      category: primaryCat,
      paymentMethod: 'tunai',
      shift: t.shift || currentShift,
      amount: t.amount != null ? String(t.amount) : '',
      date: t.date || todayISO(),
      time: t.time ? String(t.time).slice(0, 5) : nowHHMM(),
      notes: t.notes || '',
    });
    setEditingId(t.id);
    setErrors({});
    clearFeedback();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setExtraCategories([]);
    setForm({ ...emptyForm(), shift: currentShift });
    setErrors({});
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await onDeleteTransaction?.(deleteTarget.id);
      if (editingId === deleteTarget.id) {
        handleCancelEdit();
      }
      setDeleteTarget(null);
      showFeedback({ type: 'success', message: 'Transaksi berhasil dihapus.' });
    } catch (err) {
      showFeedback({ type: 'error', message: err?.message || 'Gagal menghapus transaksi.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const amountBad = !form.amount || Number(form.amount) <= 0;
    const notesBad = isExpense && !form.notes.trim();
    if (amountBad || notesBad) {
      setErrors({ amount: amountBad, notes: notesBad });
      showFeedback({
        type: 'error',
        message: notesBad ? 'Lengkapi nominal dan catatan pengeluaran' : 'Masukkan nominal transaksi dengan benar',
      });
      return;
    }

    const allCategories = [form.category, ...extraCategories].filter(Boolean);
    const newTrx = {
      title: isExpense ? form.notes.trim() || 'Pengeluaran kas' : form.title.trim() || allCategories.join(', ') || 'Transaksi Tunai',
      type: form.type,
      category: isExpense ? 'Pengeluaran' : allCategories.join(', ') || form.category,
      paymentMethod: form.paymentMethod,
      shift: form.shift,
      amount: Number(form.amount),
      date: form.date,
      time: form.time,
      notes: form.notes,
    };

    setSaving(true);
    try {
      if (editingId && onUpdateTransaction) {
        await onUpdateTransaction(editingId, newTrx);
        setEditingId(null);
      } else {
        await onSaveTransaction(newTrx);
      }

      setExtraCategories([]);
      setForm({
        ...emptyForm(),
        shift: form.shift
      });
      setErrors({});
      setSaved(true);
      showFeedback({
        type: 'success',
        message: editingId
          ? `Perubahan transaksi "${newTrx.title}" (${rp(newTrx.amount)}) berhasil disimpan!`
          : `Transaksi "${newTrx.title}" (${rp(newTrx.amount)}) berhasil disimpan ke rekap!`
      });
    } catch (err) {
      showFeedback({
        type: 'error',
        message: err?.message || 'Gagal menyimpan transaksi ke server'
      });
    } finally {
      setSaving(false);
    }
  };

  const isExpense = form.type === 'pengeluaran';
  const TypeIcon = isExpense ? ArrowUpRight : ArrowDownLeft;

  // Kelengkapan kolom wajib (keterangan + nominal) â€” progress bar seperti metrik Dashboard
  const requiredTotal = isExpense ? 2 : 1;
  const requiredDone = (Number(form.amount) > 0 ? 1 : 0) + (isExpense && form.notes.trim() ? 1 : 0);
  const requiredPct = (requiredDone / requiredTotal) * 100;

  // Rekap shift berjalan (hari ini + shift aktif) dan transaksi terakhir.
  // Sengaja tidak mengulang info hero (nominal input, nama/jam shift, status nota).
  const recap = useMemo(() => {
    const today = todayISO();
    const list = (transactions || []).filter(
      (t) =>
        t.shift === currentShift &&
        t.date === today &&
        (t.paymentMethod || 'tunai').toLowerCase() === 'tunai',
    );
    const byMethod = { tunai: 0, nontunai: 0 };
    let income = 0;
    let expense = 0;
    list.forEach((t) => {
      const amt = Number(t.amount) || 0;
      if (t.type === 'pengeluaran') {
        expense += amt;
      } else {
        income += amt;
        const key = (t.paymentMethod || 'tunai') === 'tunai' ? 'tunai' : 'nontunai';
        byMethod[key] += amt;
      }
    });
    const latest = list
      .toSorted((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
      .slice(0, 6);
    return { income, expense, byMethod, latest, count: list.length };
  }, [transactions, currentShift]);

  return (
    <div className="space-y-3 sm:space-y-5">
      <style>{GLOW_CSS + POP_CSS + BOOST_CSS}</style>

      {/* HERO SECTION */}
      <section
        ref={heroGlow.ref}
        onMouseMove={(e) => { heroGlow.onMouseMove(e); orbs.onMouseMove(e); }}
        onMouseLeave={(e) => { heroGlow.onMouseLeave(e); orbs.onMouseLeave(e); }}
        className="relative overflow-hidden rounded-[22px] p-4 sm:p-5 text-[var(--text-inverse)] shadow-[var(--shadow-royal-hero)] lg:p-6"
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        aria-label="Catat transaksi baru"
      >
        <OrbStyle />
        <OrbField layerRef={orbs.register} orbs={HERO_ORBS} pulse={orbPulse} />
        <div aria-hidden="true" className="hero-glow pointer-events-none absolute inset-0 rounded-[22px]" />

        <div className="relative flex flex-col gap-4 sm:gap-5">
          {/* Atas: judul halaman + info sesi aktif & jam */}
          <div className="relative z-10 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h1 className="order-2 sm:order-1 text-2xl leading-[1.15] font-semibold tracking-tight sm:text-3xl lg:text-4xl">
              Catat Pendapatan Tunai
            </h1>
            <div className="order-1 sm:order-2 flex flex-col items-start sm:items-end gap-1.5">
              <LiveClock />
            </div>
          </div>

          {/* Bawah: tiga kartu kaca dalam satu baris */}
          <div className="relative grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-3">
            {/* Nominal */}
            <div
              ref={tiltAmount.ref}
              onMouseMove={tiltAmount.onMouseMove}
              onMouseLeave={tiltAmount.onMouseLeave}
              className={`group ${glassCard} col-span-2 lg:col-span-1 flex flex-col`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Wallet className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Nominal input
              </p>
              <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tracking-tight break-words tabular-nums">
                {form.amount ? rp(form.amount) : 'Rp 0'}
              </p>
              <div className="mt-auto pt-3">
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-[var(--glass-line)]"
                  role="progressbar"
                  aria-valuenow={requiredPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Kolom wajib terisi ${requiredDone} dari ${requiredTotal}`}
                >
                  <div
                    className="h-full rounded-full bg-[var(--text-inverse)] transition-[width] duration-500 motion-reduce:transition-none"
                    style={{ width: `${requiredPct}%` }}
                  />
                </div>
                <p className="mt-1.5 flex items-center gap-1 text-xs text-[color:var(--glass-text-soft)]">
                  <TypeIcon className={`h-3.5 w-3.5 ${ICON_HOVER}`} aria-hidden="true" />
                  {isExpense ? 'Pengeluaran kas' : 'Pemasukan kas'} Â· {requiredDone}/{requiredTotal} wajib
                </p>
              </div>
            </div>

            {/* Transaksi terakhir */}
            <div
              ref={tiltShift.ref}
              onMouseMove={tiltShift.onMouseMove}
              onMouseLeave={tiltShift.onMouseLeave}
              className={`group ${glassCard} flex flex-col`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Clock className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Transaksi terakhir
              </p>
              <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tracking-tight tabular-nums">
                {recap.latest[0] ? rp(recap.latest[0].amount) : 'Belum ada'}
              </p>
              <p className="mt-auto pt-3 text-xs text-[color:var(--glass-text-soft)] tabular-nums">
                {recap.latest[0]
                  ? `${recap.latest[0].type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'} Â· ${recap.latest[0].time || '--:--'} WIB`
                  : 'Belum ada transaksi di shift ini'}
              </p>
            </div>

            {/* Transaksi shift ini */}
            <div
              ref={tiltCount.ref}
              onMouseMove={tiltCount.onMouseMove}
              onMouseLeave={tiltCount.onMouseLeave}
              className={`group ${glassCard} flex flex-col`}
            >
              <p className="flex items-center gap-2 text-xs text-[color:var(--glass-text-soft)]">
                <Wallet className={`h-4 w-4 text-[var(--text-inverse)] ${ICON_HOVER}`} aria-hidden="true" />
                Transaksi shift ini
              </p>
              <p className="mt-2 text-[clamp(1.125rem,1.8vw,1.75rem)] font-semibold tracking-tight tabular-nums">
                {recap.count}
              </p>
              <p className="mt-auto pt-3 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-[color:var(--glass-text-soft)] tabular-nums">
                <span>Masuk {rp(recap.income)}</span>
                <span>Â·</span>
                <span>Keluar {rp(recap.expense)}</span>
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

      {/* MAIN TWO-COLUMN LAYOUT */}
      <div className="grid grid-cols-1 gap-3 sm:gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* KOLOM KIRI: FORMULIR INPUT TRANSAKSI */}
        <section className="card" style={reveal(1)}>
          <CardHeader
            title="Formulir transaksi"
            hint="Pastikan nominal dan metode pembayaran sesuai bukti transaksi fisik atau digital."
          />

          <form id="transaction-form" onSubmit={handleSubmit} noValidate className="space-y-4 sm:space-y-5">
            {/* JENIS KAS */}
            <div>
              <p className={label}>Jenis kas</p>
              <SegmentedControl
                ariaLabel="Jenis kas"
                value={form.type}
                options={TYPE_OPTIONS}
                onChange={(value) => {
                  setValue('type', value);
                  if (value === 'pemasukan') {
                    setValue('paymentMethod', 'tunai');
                  }
                }}
              />
            </div>


            {/* DETAIL TRANSAKSI */}
            <div className="space-y-4 border-t border-[var(--border-default)] pt-4 sm:pt-5">
              {!isExpense && (
                <>
                  <Field htmlFor="customer-name" text="Nama pelanggan">
                    <Input
                      spellCheck={false}
                      id="customer-name"
                      type="text"
                      placeholder="Contoh: Budi Santoso"
                      value={form.title}
                      onChange={set('title')}
                      className={field}
                    />
                    <TypingCaret value={form.title} />
                  </Field>

                  <div>
                    <Field htmlFor="category" text="Kategori" bare>
                      <div className="flex items-center gap-2">
                        <GlowPill className="glow-field min-w-0 flex-1">
                          <CategorySelect
                            id="category"
                            ariaLabel="Kategori transaksi"
                            value={form.category}
                            options={DEFAULT_CATEGORY_OPTIONS}
                            onChange={(value) => setValue('category', value)}
                          />
                        </GlowPill>
                        <button
                          type="button"
                          onClick={handleAddCategoryRow}
                          title="Tambah kolom kategori"
                          aria-label="Tambah kolom kategori"
                          className={`group/cat flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--royal-600)] transition-[color,background-color,border-color,transform] active:scale-90 motion-reduce:transition-none hover:border-[color:var(--royal-500)] hover:bg-[var(--royal-50)] ${focusRing}`}
                        >
                          <Plus className="h-4 w-4 transition-transform duration-300 group-hover/cat:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                        </button>
                      </div>
                    </Field>
                    {extraCategories.map((catVal, idx) => (
                      <div key={idx} className="cat-row mt-2 flex items-center gap-2">
                        <GlowPill className="glow-field min-w-0 flex-1">
                          <CategorySelect
                            id={`category-extra-${idx}`}
                            ariaLabel={`Kategori tambahan ${idx + 1}`}
                            value={catVal}
                            options={DEFAULT_CATEGORY_OPTIONS}
                            onChange={(value) =>
                              setExtraCategories((prev) => prev.map((v, i) => (i === idx ? value : v)))
                            }
                          />
                        </GlowPill>
                        <button
                          type="button"
                          onClick={(e) => removeCategoryRow(e.currentTarget.parentElement, idx)}
                          title="Hapus kategori"
                          aria-label="Hapus kategori"
                          className={`group/cat flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--cash-out)] transition-[color,background-color,border-color,transform] active:scale-90 motion-reduce:transition-none hover:bg-[var(--cash-out-light)] ${focusRing}`}
                        >
                          <X className="h-4 w-4 transition-transform duration-300 group-hover/cat:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <Field
                htmlFor="amount"
                text="Nominal transaksi"
                radius="1rem"
                required
                error={errors.amount}
                errorText="Masukkan nominal lebih dari Rp 0"
                errorId="amount-error"
              >
                <div className="relative">
                  <span className="absolute top-1/2 left-3 -translate-y-1/2 rounded-lg bg-[var(--surface-card)] px-2 py-1 text-sm font-semibold text-[var(--text-muted)] shadow-[var(--shadow-royal-card)]">
                    Rp
                  </span>
                  <Input
                    spellCheck={false}
                    id="amount"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={
                      form.amount !== '' && form.amount != null && String(form.amount).replace(/\D/g, '') !== ''
                        ? Number(String(form.amount).replace(/\D/g, '')).toLocaleString('id-ID')
                        : ''
                    }
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setValue('amount', digits);
                    }}
                    aria-invalid={!!errors.amount}
                    aria-describedby={errors.amount ? 'amount-error' : undefined}
                    className={amountField}
                  />
                  <TypingCaret value={form.amount} />
                  {boost && (
                    <span
                      key={boost.id}
                      aria-hidden="true"
                      onAnimationEnd={() => setBoost(null)}
                      className="boost-tag pointer-events-none absolute top-1/2 right-3 -mt-3 flex h-6 items-center rounded-full bg-[var(--royal-600)] px-2.5 text-xs font-semibold tabular-nums text-white"
                    >
                      +{boost.amt.toLocaleString('id-ID')}
                    </span>
                  )}
                </div>
              </Field>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[var(--text-muted)]">Tambah cepat:</span>
                {QUICK_AMOUNTS.map((amt) => (
                  <GlowPill
                    key={amt}
                    radius="0.5rem"
                    press
                    className="inline-flex transition-transform duration-200 active:scale-90 motion-reduce:transition-none"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        handleAddQuickAmount(amt);
                        setBoost((prev) => ({ amt, id: (prev?.id ?? 0) + 1 }));
                        pulseAmount();
                      }}
                      className={`rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[var(--text-main)] ${focusRing}`}
                    >
                      +{amt >= 1000 ? `${amt / 1000}k` : amt}
                    </button>
                  </GlowPill>
                ))}
                <GlowPill
                  radius="0.5rem"
                  press
                  className={`ml-auto inline-flex transition-all duration-300 ${EASE} active:scale-90 motion-reduce:transition-none ${Number(form.amount) > 0 ? 'scale-100 opacity-100' : 'pointer-events-none scale-90 opacity-0'
                    }`}
                >
                  <button
                    type="button"
                    onClick={() => setValue('amount', '')}
                    tabIndex={Number(form.amount) > 0 ? 0 : -1}
                    aria-hidden={!(Number(form.amount) > 0)}
                    className={`rounded-lg border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1.5 sm:py-1 text-xs font-medium text-[var(--cash-out)] ${focusRing}`}
                  >
                    Reset
                  </button>
                </GlowPill>
              </div>
            </div>

            {/* WAKTU & CATATAN */}
            <div className="space-y-4 border-t border-[var(--border-default)] pt-4 sm:pt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field htmlFor="date" text="Tanggal">
                  <DateField
                    id="date"
                    ariaLabel="Tanggal transaksi"
                    value={form.date}
                    onChange={(value) => setValue('date', value)}
                    allowClear={false}
                  />
                </Field>

                <Field
                  htmlFor="time"
                  text="Jam (WIB)"
                  right={
                    <button
                      type="button"
                      onClick={() => setValue('time', nowHHMM())}
                      className={`group -my-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-[var(--royal-600)] transition-all duration-200 hover:bg-[var(--royal-50)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
                    >
                      <Clock className={`h-3 w-3 ${ICON_HOVER}`} aria-hidden="true" />
                      Sekarang
                    </button>
                  }
                >
                  <TimeField id="time" value={form.time} onChange={(value) => setValue('time', value)} />
                </Field>
              </div>

              <Field
                htmlFor="notes"
                text="Catatan"
                optional={!isExpense}
                required={isExpense}
                error={isExpense && errors.notes}
                errorText="Isi keterangan pengeluaran"
                errorId="notes-error"
              >
                <textarea
                  spellCheck={false}
                  id="notes"
                  rows="2"
                  placeholder="Nama pemesan, no referensi transaksi QRIS, atau rincian tambahan..."
                  value={form.notes}
                  onChange={set('notes')}
                  className={textareaField}
                />
                <TypingCaret value={form.notes} />
              </Field>
            </div>
            {/* Tombol simpan di akhir form */}
            <div className="flex gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className={`h-11 cursor-pointer rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3.5 text-xs font-medium text-[var(--text-muted)] ${focusRing}`}
                >
                  Batal
                </button>
              )}
              <div className="flex-1">
                <SparkleSaveButton
                  saved={saved}
                  saving={saving}
                  block
                  label={editingId ? 'Simpan perubahan' : 'Simpan transaksi'}
                />
              </div>
            </div>
          </form>
        </section>

        {/* KOLOM KANAN: REKAP SHIFT & TRANSAKSI TERAKHIR */}
        <div className="flex min-w-0 flex-col">
          <section className="card flex flex-1 flex-col" style={reveal(2)}>
            <CardHeader
              title="Rekap & transaksi terakhir"
              hint="Dari transaksi yang sudah tersimpan di shift ini"
              right={<span className={tagClass}>{recap.count} transaksi</span>}
            />

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="rounded-2xl bg-[var(--cash-in-light)] p-3 sm:p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--cash-in)]">
                  <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Pemasukan
                </p>
                <p className="mt-1.5 break-words text-lg font-semibold tabular-nums text-[var(--text-main)] sm:text-xl">
                  {rp(recap.income)}
                </p>
              </div>
              <div className="rounded-2xl bg-[var(--cash-out-light)] p-3 sm:p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--cash-out)]">
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  Pengeluaran
                </p>
                <p className="mt-1.5 break-words text-lg font-semibold tabular-nums text-[var(--text-main)] sm:text-xl">
                  {rp(recap.expense)}
                </p>
              </div>
            </div>


            <div className="mt-4 flex flex-1 flex-col border-t border-[var(--border-default)] pt-4">
              <p className={`${label} mb-1`}>Transaksi terakhir</p>
              {recap.latest.length ? (
                <ul className="divide-y divide-[var(--border-default)]">
                  {recap.latest.map((t, i) => {
                    const out = t.type === 'pengeluaran';
                    const Dir = out ? ArrowUpRight : ArrowDownLeft;
                    const method = METHOD_OPTIONS.find(
                      (m) => m.id === ((t.paymentMethod || 'tunai') === 'tunai' ? 'tunai' : 'nontunai'),
                    );
                    return (
                      <li key={t.id ?? `${t.date}-${t.time}-${i}`} className="flex items-start gap-3 py-2.5">
                        <span
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${out
                            ? 'bg-[var(--cash-out-light)] text-[var(--cash-out)]'
                            : 'bg-[var(--cash-in-light)] text-[var(--cash-in)]'
                            }`}
                        >
                          <Dir className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-[var(--text-main)] sm:text-sm">
                            {out ? 'Pengeluaran' : (t.title || '-')}
                          </span>
                          <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                            {t.category || 'Lain-lain'}
                          </span>
                          {t.notes && (
                            <span className="mt-0.5 block text-xs text-[var(--text-muted)]">
                              {t.notes}
                            </span>
                          )}
                          <span className="mt-0.5 block text-[11px] tabular-nums text-[var(--text-muted)]">
                            {t.time}
                            {method ? ` Â· ${method.label}` : ''}
                          </span>
                        </span>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <span
                            className={`text-[13px] font-semibold tabular-nums sm:text-sm ${out ? 'text-[var(--cash-out)]' : 'text-[var(--cash-in)]'
                              }`}
                          >
                            {out ? 'âˆ’' : '+'}
                            {rp(t.amount)}
                          </span>
                          <div className="flex items-center gap-1">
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
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-muted)] px-4 py-8 text-center">
                  <p className="text-[13px] font-semibold text-[var(--text-main)] sm:text-sm">Belum ada transaksi</p>
                  <p className="text-xs text-[var(--text-muted)]">Transaksi yang kamu simpan akan muncul di sini.</p>
                </div>
              )}

              {onNavigateToHistory && (
                <div className="mt-auto pt-3">
                  <button
                    type="button"
                    onClick={onNavigateToHistory}
                    className={`group inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-[var(--royal-600)] transition-all duration-200 hover:bg-[var(--royal-50)] active:scale-95 motion-reduce:transition-none ${focusRing}`}
                  >
                    Lihat semua riwayat
                    <ArrowRight className={`h-4 w-4 ${ICON_HOVER}`} aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <AnimatedModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        ariaLabel="Konfirmasi hapus transaksi"
        panelClassName="w-full max-w-sm rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-5 shadow-xl space-y-4"
      >
        {deleteTarget && (
          <>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[var(--text-main)]">Hapus transaksi ini?</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Transaksi <span className="font-semibold text-[var(--text-main)]">{deleteTarget.title || deleteTarget.category}</span> sebesar{' '}
                <span className="font-semibold text-[var(--text-main)]">{rp(deleteTarget.amount)}</span> akan dihapus permanen dari database.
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
          </>
        )}
      </AnimatedModal>

    </div>
  );
}

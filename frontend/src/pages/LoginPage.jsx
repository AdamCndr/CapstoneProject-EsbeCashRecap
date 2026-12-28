import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Input } from '../components/ui';
import { ArrowLeft, ChevronDown, Clock, Eye, EyeOff, Lock, ShieldCheck, User, WifiOff } from 'lucide-react';
import { Notice } from '../lib/ui';
import { shiftHours } from '../lib/uiData';
import { loginRequest, mapRoleToUi, setStoredToken, startSessionRequest } from '../services/api';
import GridSpinner from '../components/GridSpinner';
import OrbField, { OrbStyle } from '../components/ui/HeroOrbs';
import { useOrbParallax, useOrbPulse } from '../hooks/useOrbEffects';

// Dekorasi latar panel kiri. Latar login lebih gelap (navy), jadi lingkaran memakai tint biru
// transparan (bukan token glass putih milik hero). Efek & animasi sama dengan halaman lain.
const LOGIN_ORBS = [
  { className: '-top-32 -left-32 h-96 w-96', fillClass: 'bg-[rgba(59,130,246,0.14)]', depth: 0.5, drift: 'a', dur: 30, phase: 6, delay: 0 },
  { className: '-bottom-40 left-1/3 h-[28rem] w-[28rem]', fillClass: 'bg-[rgba(37,99,235,0.12)]', depth: 0.6, drift: 'c', dur: 34, phase: 9, delay: 200 },
  { className: 'top-1/4 -right-24 h-72 w-72', fillClass: 'bg-[rgba(147,197,253,0.08)]', depth: 0.8, drift: 'b', dur: 32, phase: 14, delay: 320, pulse: true },
];

const EXIT_MS = 450; // login memudar keluar
const PAUSE_MS = 250; // jeda kosong sebelum greeting
const HOLD_MS = 1900; // lama greeting tampil
const FADE_MS = 700; // cross-fade ke aplikasi (sinkron dengan CSS)
const AFTERNOON_HOUR = 14; // batas default shift pagi/siang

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
const EASE = 'ease-[cubic-bezier(0.22,1,0.36,1)]';

const HERO_TITLE = 'Kelola kas toko Anda lebih cepat dan rapi.'.split(' ');

const PROBLEMS = [
  ['Kendala umum', 'Struk belanja mudah hilang, salah hitung uang laci saat tutup shift, dan rekap harian memakan waktu lama.'],
  ['Solusi aplikasi', 'Semua transaksi, foto struk OCR, dan laporan tutup shift tersimpan otomatis dan bisa dipantau kapan saja.'],
];

const FEATURES = [
  ['Manajemen shift', 'Pemisahan pencatatan shift Pagi dan Siang agar tanggung jawab kasir tercatat jelas.'],
  ['Scan struk OCR', 'Ekstrak nominal dan detail transaksi langsung dari foto struk tanpa ketik ulang.'],
  ['Tutup shift & selisih', 'Bandingkan uang fisik laci dengan saldo sistem secara otomatis di akhir shift.'],
  ['Dashboard pemilik', 'Ringkasan arus kas harian dan riwayat laporan shift yang siap ditinjau pemilik toko.'],
];

const GUIDE_STEPS = [
  ['Masuk & pilih shift', 'Login menggunakan akun toko Anda. Karyawan memilih shift Pagi atau Siang sebelum mulai mencatat kas.'],
  ['Catat kas & scan struk', 'Input transaksi harian secara manual atau unggah foto struk untuk membaca nominal otomatis dengan OCR.'],
  ['Verifikasi data', 'Periksa kembali detail dan nominal hasil scan struk agar pencatatan kas tetap akurat sebelum disimpan.'],
  ['Tutup shift & rekap', 'Hitung uang fisik laci kasir di akhir shift dan kirim laporan rekap untuk dipantau pemilik toko.'],
];

const ROLES = [
  ['Karyawan', 'Memilih shift Pagi/Siang, mencatat pemasukan & pengeluaran kas, memindai struk OCR, dan melakukan tutup shift.'],
  ['Pemilik toko', 'Memantau ringkasan dashboard, memeriksa riwayat transaksi, dan meninjau laporan rekap kas tiap shift.'],
];

const SECTION = 'flex flex-col justify-center border-t border-white/10 py-10 sm:py-12 lg:min-h-full lg:snap-start lg:border-t-0 lg:pb-16 lg:pt-28';

const NAV_SECTIONS = [
  ['hero', 'Kelola kas'],
  ['peran-pengguna', 'Mulai shift'],
  ['masalah-solusi', 'Rekap akurat'],
  ['fitur-utama', 'Kebutuhan kasir'],
  ['panduan-pengguna', 'Alur harian'],
];

// Pengganti scrollbar: satu strip per section, nama muncul saat dihover / difokus keyboard.
function SectionRail({ active, onSelect }) {
  return (
    <nav
      aria-label="Navigasi section"
      className="group absolute right-2 top-1/2 z-10 hidden -translate-y-1/2 flex-col rounded-xl py-2 lg:flex"
    >
      {/* Indikator aktif: satu strip yang meluncur. 54px = tinggi strip (48) + py tombol (6). */}
      <span
        aria-hidden="true"
        className="in-fade pointer-events-none absolute right-3 top-[11px] h-12 w-1 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.6)] transition-transform duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] motion-reduce:transition-none"
        style={{ transform: `translateY(${active * 54}px)`, '--i': 9 }}
      />
      {NAV_SECTIONS.map(([id, label], i) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-current={active === i ? 'true' : undefined}
          onClick={(e) => {
            onSelect(id);
            if (e.detail > 0) e.currentTarget.blur(); // klik mouse: rail boleh menutup lagi
          }}
          className={`group/item relative flex items-center justify-end px-3 py-[3px] transition-colors duration-300 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${active === i ? 'text-white' : 'text-white/60 hover:text-white'}`}
        >
          {/* Label absolute agar area hover tidak melebar saat tersembunyi. */}
          <span className="pointer-events-none absolute right-full translate-x-3 whitespace-nowrap text-xs font-medium opacity-0 transition-all duration-300 ease-out group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100 motion-reduce:transition-none">
            <span className={`block transition-transform duration-200 group-hover/item:-translate-x-1 motion-reduce:transition-none ${active === i ? '-translate-x-1' : ''}`}>
              {label}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="rail-strip h-12 w-1 shrink-0 origin-right rounded-full bg-white/25 transition-all duration-200 group-hover/item:scale-x-150 group-hover/item:bg-white/60 motion-reduce:transition-none"
          />
        </button>
      ))}
    </nav>
  );
}

// Daftar bergaris seperti buku kas, pengganti kartu-kartu kecil.
function Ledger({ rows, numbered = false }) {
  const List = numbered ? 'ol' : 'dl';
  const Row = numbered ? 'li' : 'div';
  return (
    <List className="border-b border-white/15">
      {rows.map(([title, desc], i) => (
        <Row
          key={title}
          data-reveal
          style={{ '--i': i + 2 }}
          className="rv grid gap-1 border-t border-white/15 py-4 sm:grid-cols-[13rem_1fr] sm:gap-6"
        >
          {numbered ? (
            <p className="text-sm font-semibold text-white">
              <span className="mr-3 tabular-nums text-white/50">{i + 1}</span>
              {title}
            </p>
          ) : (
            <dt className="text-sm font-semibold text-white">{title}</dt>
          )}
          {numbered ? (
            <p className="text-sm leading-relaxed text-white/70">{desc}</p>
          ) : (
            <dd className="text-sm leading-relaxed text-white/70">{desc}</dd>
          )}
        </Row>
      ))}
    </List>
  );
}

// Pesan status/error: tinggi membuka perlahan sehingga elemen di bawahnya bergeser halus.
function Collapse({ children }) {
  return (
    <div className="in-collapse">
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function Section({ id, title, intro, children }) {
  return (
    <section id={id} className={SECTION}>
      <h3 data-reveal style={{ '--i': 0 }} className="rv text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h3>
      {intro && (
        <p data-reveal style={{ '--i': 1 }} className="rv mt-3 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base">{intro}</p>
      )}
      <div className="mt-8">{children}</div>
    </section>
  );
}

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

const LOGIN_CSS = `
/* Reveal saat scroll (panel kiri): diatur oleh IntersectionObserver lewat atribut data-in. */
.rv {
  opacity: 0;
  transform: translateY(14px);
  transition: opacity 700ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    transform 700ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1));
}
.rv[data-in='true'] {
  opacity: 1;
  transform: none;
  transition-delay: calc(var(--i, 0) * 80ms);
}
/* Judul hero: kata naik satu per satu dari balik masker. */
.rv-mask {
  display: inline-block;
  vertical-align: top;
  overflow: hidden;
  padding-block: 0.1em;
  margin-block: -0.1em;
}
.rv-word {
  display: inline-block;
  opacity: 0;
  transform: translateY(36%);
  transition:
    transform 750ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
    opacity 600ms ease-out;
}
.rv-words[data-in='true'] .rv-word {
  opacity: 1;
  transform: none;
  transition-delay: calc(var(--i, 0) * 35ms + 40ms);
}

/* Entrance panel kanan & elemen lain. fill-mode "backwards" supaya hover/transform asli tidak tertimpa. */
.in-up { animation: in-up 750ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) calc(var(--i, 0) * 65ms + 80ms) backwards; }
.in-fade { animation: in-fade 900ms ease calc(var(--i, 0) * 65ms + 80ms) backwards; }
.in-pop { animation: in-pop 380ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards; }
.in-swap { animation: in-swap 320ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards; }
.in-line-l, .in-line-r { animation: in-line 800ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) calc(var(--i, 0) * 65ms + 80ms) backwards; }
.in-line-l { transform-origin: right center; }
.in-line-r { transform-origin: left center; }
.in-collapse {
  display: grid;
  grid-template-rows: 1fr;
  animation: in-collapse 420ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) backwards;
}
.rail-strip { animation: rail-in 700ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) calc(650ms + var(--delay, 0ms)) backwards; }
.logo-in { animation: logo-in 900ms var(--ease-out, cubic-bezier(0.22, 1, 0.36, 1)) 60ms backwards; }
.orbs-in { animation: in-fade 1400ms ease 100ms backwards; }

@keyframes in-up { from { opacity: 0; transform: translateY(12px); } }
@keyframes in-fade { from { opacity: 0; } }
@keyframes in-pop { from { opacity: 0; transform: scale(0.6) rotate(-12deg); } }
@keyframes in-swap { from { opacity: 0; transform: translateY(6px); } }
@keyframes in-line { from { transform: scaleX(0); } }
@keyframes in-collapse { from { grid-template-rows: 0fr; margin-bottom: -1rem; opacity: 0; } }
@keyframes rail-in { from { opacity: 0; transform: translateX(12px) scaleY(0.5); } }
@keyframes logo-in { from { opacity: 0; transform: translateX(-10px); } }

/* Textbox idle: ikon "bernapas" pelan selama field tidak difokus. */
.field:not(:focus-within) > svg { animation: field-idle 3.6s ease-in-out infinite; }
@keyframes field-idle { 50% { opacity: 0.45; } }

@media (prefers-reduced-motion: reduce) {
  .field > svg { animation: none !important; }
  .rv, .rv-word { opacity: 1 !important; transform: none !important; transition: none !important; }
  .in-up, .in-fade, .in-pop, .in-swap, .in-line-l, .in-line-r, .in-collapse,
  .rail-strip, .logo-in, .orbs-in { animation: none !important; }
}
`;

// Efek hover & klik textbox, sama dengan form transaksi.
const GLOW_CSS = `
.glow-pill{position:relative;isolation:isolate;border-radius:var(--pr,.75rem)}
@property --gr{syntax:'<length>';inherits:false;initial-value:150px}
.glow-pill::before,.glow-pill::after{content:'';position:absolute;inset:0;pointer-events:none;border-radius:inherit;opacity:0;transition:opacity 220ms ease}
.glow-pill::before{z-index:-1;background:radial-gradient(90px circle at var(--gx,50%) var(--gy,50%),color-mix(in srgb,var(--royal-500) 55%,transparent),transparent 70%);filter:blur(7px)}
.glow-pill::after{--gr:150px;z-index:2;padding:1px;transition:opacity 220ms ease,padding 300ms ease,--gr 1200ms cubic-bezier(.3,.7,.3,1);background:radial-gradient(var(--gr) circle at var(--gx,50%) var(--gy,50%),var(--royal-500) calc(var(--gr)*.4),color-mix(in srgb,var(--royal-400) 45%,transparent) calc(var(--gr)*.62),transparent calc(var(--gr)*.8));-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
.glow-pill:hover::before{opacity:.55}
.glow-pill:hover::after{opacity:1}
.glow-field:focus-within::after{opacity:1;--gr:calc(var(--gd,3000px)*2.6);padding:2px}
.glow-field input:focus{border:1px solid transparent!important;box-shadow:none!important;outline:none!important}
.glow-pill input{display:block}
.glow-pill input{background-color:#fff!important;border-radius:var(--pr,.75rem)!important}
.glow-pill input:not(:focus){border:1px solid var(--border-default)!important;box-shadow:none!important}
@media (hover:none){.glow-pill::before,.glow-pill:not(.glow-field:focus-within)::after{display:none}}
@media (prefers-reduced-motion:reduce){.glow-pill::before,.glow-pill::after{transition:none}}
`;

function trackGlow(e) {
  const el = e.currentTarget;
  // Saat fokus, titik pusat dikunci di titik klik supaya stroke penuh tidak bergeser mengikuti kursor.
  if (el.matches('.glow-field:focus-within')) return;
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

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--royal-500)]';

// Input & tombol mengikuti gaya LoginPage.tsx (tinggi 44/48px, radius 8/12px)
const inputBase =
  'w-full min-h-12 rounded-xl border border-[var(--border-default)] bg-[var(--surface-muted)] py-2.5 pr-4 pl-11 text-base sm:text-[14px] text-[var(--text-main)] caret-[#1d4ed8] placeholder:text-[var(--text-muted)] focus:outline-none';

const primaryBtn = `relative flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--royal-700)] px-4 py-3 text-[15px] font-semibold text-[var(--text-inverse)] shadow-[0_12px_24px_-12px_var(--royal-700)] transition-all duration-200 enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_16px_28px_-12px_var(--royal-700)] enabled:hover:brightness-110 enabled:active:translate-y-0 enabled:active:scale-[0.99] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;

const secondaryBtn = `flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] px-4 py-2.5 text-[14px] font-semibold text-[var(--text-main)] transition-all hover:bg-[var(--surface-hover)] ${focusRing}`;

const subscribeOnlineStatus = (callback) => {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Klik link: garis tegas melebar dari tengah lalu memudar, teks sedikit menekan.
function animateLinkClick(link) {
  if (prefersReducedMotion()) return;
  link.querySelector('[data-click-line]')?.animate?.(
    [
      { transform: 'scaleX(0)', opacity: 1 },
      { transform: 'scaleX(1)', opacity: 1, offset: 0.6 },
      { transform: 'scaleX(1)', opacity: 0 },
    ],
    { duration: 600, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
  );
  link.firstElementChild?.animate?.(
    [{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }],
    { duration: 300, easing: 'ease-out' }
  );
}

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

export default function LoginPage({ onLoginSuccess, onReveal, onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [detectedUser, setDetectedUser] = useState(null);

  const [activeShift, setActiveShift] = useState(() => getCurrentShiftWib());
  const scrollRef = useRef(null);
  const [activeSection, setActiveSection] = useState(0);

  // Section aktif = section terakhir yang sudah melewati tengah panel.
  const handleSectionScroll = (e) => {
    const box = e.currentTarget;
    const middle = box.getBoundingClientRect().top + box.clientHeight / 2;
    const passed = NAV_SECTIONS.filter(
      ([id]) => box.querySelector(`#${id}`)?.getBoundingClientRect().top <= middle
    ).length;
    setActiveSection(Math.max(0, passed - 1));
  };

  const scrollToSection = (id) => {
    const box = scrollRef.current;
    const target = box?.querySelector(`#${id}`);
    if (!target) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({
      top: box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top,
      behavior: reduced ? 'auto' : 'smooth',
    });
  };

  const orbParallax = useOrbParallax();
  const formRef = useRef(null);
  const [shakeTick, setShakeTick] = useState(0);
  // Riak tipis saat login diproses, muncul error, atau shift diganti.
  const orbPulse = useOrbPulse(`${isSubmitting}|${error ? 'err' : 'ok'}|${activeShift}`);

  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => navigator.onLine,
    () => true
  );

  // Reveal saat scroll: elemen [data-reveal] diberi data-in="true" ketika terlihat dan dilepas saat
  // keluar layar, jadi animasinya diputar ulang tiap section dikunjungi. Root = viewport supaya
  // bekerja di desktop (panel kiri scroll sendiri) maupun mobile (halaman yang scroll).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const items = root.querySelectorAll('[data-reveal]');
    if (typeof IntersectionObserver === 'undefined') {
      items.forEach((el) => { el.dataset.in = 'true'; });
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((en) => { en.target.dataset.in = en.isIntersecting ? 'true' : 'false'; }),
      { threshold: 0.25, rootMargin: '0px 0px -8% 0px' }
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Goyang halus pada form saat validasi/login gagal.
  useEffect(() => {
    if (!shakeTick) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    formRef.current?.animate?.(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-7px)' },
        { transform: 'translateX(6px)' },
        { transform: 'translateX(-4px)' },
        { transform: 'translateX(2px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 460, easing: 'cubic-bezier(0.36, 0.07, 0.19, 0.97)' }
    );
  }, [shakeTick]);

  const fail = (msg) => {
    setError(msg);
    setShakeTick((t) => t + 1);
  };

  // Fase: login -> exit -> greet -> out
  const [phase, setPhase] = useState('login');
  const [pending, setPending] = useState(null);
  const cb = useRef({ onLoginSuccess, onReveal, onDone });
  useEffect(() => {
    cb.current = { onLoginSuccess, onReveal, onDone };
  }, [onLoginSuccess, onReveal, onDone]);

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

  // Submit: validasi kredensial ke backend /auth/login
  const handleCheckCredentials = async (e) => {
    e.preventDefault();
    if (phase !== 'login' || isSubmitting) return;
    setError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password.trim()) {
      fail('Masukkan nama/username dan password');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await loginRequest(cleanUser, password);
      const { accessToken, user } = res.data;
      setStoredToken(accessToken);

      const userRole = mapRoleToUi(user.role);
      const displayName = user.full_name || user.fullname || user.fullName || user.name || user.username;
      const userData = { id: user.id, username: user.username, name: displayName, role: userRole };

      if (userRole === 'Pemilik') {
        startTransition({ ...userData, shift: null });
      } else {
        setActiveShift(getCurrentShiftWib());
        setDetectedUser(userData); // kartu shift menggantikan form
      }
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        'Gagal login. Periksa koneksi backend atau kredensial Anda.';
      fail(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmShift = async (e) => {
    e.preventDefault();
    if (!detectedUser || isSubmitting) return;
    const currentShift = getCurrentShiftWib();
    setActiveShift(currentShift);
    setError('');
    setIsSubmitting(true);
    try {
      await startSessionRequest({ shift: currentShift });
      startTransition({ ...detectedUser, shift: currentShift });
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        'Gagal memulai sesi shift. Silakan coba lagi.';
      fail(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickFill = (u, p) => {
    setUsername(u);
    setPassword(p);
    setShowPassword(false);
    setError('');
    setDetectedUser(null);
  };

  const chipClass = `in-up group/chip inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-main)] transition-all duration-200 ease-out hover:-translate-y-px hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] active:translate-y-0 active:scale-95 motion-reduce:transition-none motion-reduce:transform-none ${focusRing}`;

  return (
    <main
      className={`fixed inset-0 z-[100] overflow-hidden text-[var(--text-inverse)] transition-[opacity,transform,filter] duration-700 ${EASE} ${phase === 'out' ? 'pointer-events-none scale-105 opacity-0 blur-[8px]' : ''
        }`}
      style={{ background: 'var(--grad-hero)' }}
    >
      <style>{GREETING_CSS + LOGIN_CSS + GLOW_CSS}</style>
      <OrbStyle />

      <div className="absolute inset-0 overflow-y-auto">
        {(phase === 'login' || phase === 'exit') && (
          <div
            className={`grid min-h-full w-full grid-cols-1 transition-[opacity,transform,filter] duration-[450ms] lg:h-full lg:grid-cols-[3fr_2fr] lg:overflow-hidden ${EASE} ${phase === 'exit' ? 'pointer-events-none -translate-y-3 scale-[0.98] opacity-0 blur-[3px]' : ''
              }`}
          >
            {/* KIRI: landing page & panduan aplikasi (scrollable + snap per section di desktop) */}
            <div className="relative min-w-0 lg:h-full lg:min-h-0">
              {/* Di luar area scroll, jadi tetap terlihat saat ganti section */}
              {/* Orbs ada di luar area scroll & tanpa transform di leluhurnya. Sebelumnya orbs berada di dalam
                  container ber-transform (reveal) dengan position:fixed, sehingga saat animasi reveal berjalan
                  "fixed" mengacu ke container itu (lebar 3/5 dari panel, ter-clip), lalu melompat ke viewport
                  begitu transform dilepas. Itu penyebab orbs tampak rusak sesaat di awal. */}
              <div aria-hidden="true" className="orbs-in pointer-events-none absolute inset-0 overflow-hidden">
                <OrbField
                  orbs={LOGIN_ORBS}
                  layerRef={orbParallax.register}
                  pulse={orbPulse}
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                />
              </div>
              <div className="logo-in pointer-events-none absolute left-6 top-4 z-10 flex items-end gap-1 sm:left-10">
                <span
                  role="img"
                  aria-label="Logo Fotocopy Esbe Lampu Merah"
                  className="block h-16 w-16 shrink-0 bg-white"
                  style={{
                    WebkitMaskImage: 'url(/logo-esbe.png)',
                    maskImage: 'url(/logo-esbe.png)',
                    WebkitMaskSize: 'contain',
                    maskSize: 'contain',
                    WebkitMaskRepeat: 'no-repeat',
                    maskRepeat: 'no-repeat',
                    WebkitMaskPosition: 'left center',
                    maskPosition: 'left center',
                  }}
                />
                <span className="mb-[20px] text-base font-semibold leading-none tracking-tight text-white">Cash Recap</span>
              </div>
              <div
                ref={scrollRef}
                onScroll={handleSectionScroll}
                className="relative overflow-x-hidden scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-6 pb-[env(safe-area-inset-bottom,0px)] sm:px-10 lg:h-full lg:snap-y lg:snap-mandatory lg:overflow-y-auto lg:px-14 lg:pb-0"
                onMouseMove={orbParallax.onMouseMove}
                onMouseLeave={orbParallax.onMouseLeave}
              >
                <div className="relative mx-auto flex w-full max-w-2xl flex-col lg:h-full">
                  <section id="hero" className="flex flex-col justify-center pb-10 pt-24 sm:pt-28 lg:min-h-full lg:snap-start lg:pb-16">
                    <h2
                      data-reveal
                      className="rv-words text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl"
                    >
                      {HERO_TITLE.map((word, i) => (
                        <Fragment key={i}>
                          <span className="rv-mask">
                            <span className="rv-word" style={{ '--i': i }}>{word}</span>
                          </span>{' '}
                        </Fragment>
                      ))}
                    </h2>
                    <p data-reveal style={{ '--i': 3 }} className="rv mt-6 max-w-xl text-base leading-relaxed text-white/75">
                      Aplikasi pencatatan kas harian, verifikasi struk otomatis dengan OCR, dan rekap tutup shift untuk operasional toko yang lebih akurat.
                    </p>
                    <a
                      href="#peran-pengguna"
                      data-reveal
                      style={{ '--i': 4 }}
                      onClick={(e) => {
                        e.preventDefault();
                        animateLinkClick(e.currentTarget);
                        scrollToSection('peran-pengguna');
                      }}
                      className={`rv group/link mt-8 w-fit py-2 text-sm font-semibold text-white ${focusRing}`}
                    >
                      <span className="relative block pb-1.5">
                        Kenali Esbe Cash Recap
                        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-white/70 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/link:scale-x-100 group-focus-visible/link:scale-x-100 motion-reduce:transition-none" />
                        <span aria-hidden="true" data-click-line className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-white opacity-0" />
                      </span>
                    </a>
                  </section>

                  <Section
                    id="peran-pengguna"
                    title="Siap mulai shift Anda?"
                    intro="Setiap akun memiliki akses sesuai perannya. Silakan masuk melalui panel login untuk memulai."
                  >
                    <Ledger rows={ROLES} />
                  </Section>

                  <Section
                    id="masalah-solusi"
                    title="Dari catatan manual ke rekap yang akurat"
                    intro="Pencatatan kas harian di kertas sering membuat selisih hitungan saat pergantian shift dan menyulitkan pemilik toko memeriksa bukti transaksi."
                  >
                    <Ledger rows={PROBLEMS} />
                  </Section>

                  <Section id="fitur-utama" title="Semua kebutuhan kasir dalam satu tempat">
                    <Ledger rows={FEATURES} />
                  </Section>

                  <Section id="panduan-pengguna" title="Alur kerja harian dalam 4 langkah">
                    <Ledger rows={GUIDE_STEPS} numbered />
                  </Section>
                </div>
              </div>

              <SectionRail active={activeSection} onSelect={scrollToSection} />
            </div>

            {/* KANAN: panel autentikasi */}
            <div className="relative order-first flex min-h-[100dvh] flex-col rounded-b-3xl bg-white px-6 py-6 pt-[max(1.5rem,env(safe-area-inset-top,0px))] pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] text-[var(--text-main)] shadow-2xl sm:px-10 lg:order-none lg:min-h-0 lg:overflow-y-auto lg:rounded-none lg:rounded-l-[2rem]">
              <div key={detectedUser ? 'shift' : 'login'} className="mx-auto my-auto w-full max-w-[360px] py-4 sm:max-w-[420px] sm:py-10 lg:max-w-[360px]">
                <div className="mb-6 sm:mb-9">
                  <h1 className="in-up text-3xl font-semibold sm:text-4xl tracking-tight text-[var(--text-main)]" style={{ '--i': 0 }}>
                    {detectedUser ? 'Shift berlangsung' : 'Masuk'}
                  </h1>
                  <p className="in-up mt-2 text-[15px] leading-[22px] text-[var(--text-muted-alt)]" style={{ '--i': 1 }}>
                    {detectedUser
                      ? 'Shift ditentukan otomatis sesuai jam operasional saat ini.'
                      : 'Silakan masuk dengan akun Anda.'}
                  </p>
                </div>

                {detectedUser ? (
                  /* Kartu shift (menggantikan form, seperti kartu "sudah masuk" di TSX) */
                  <div className="space-y-6">
                    <div className="in-up flex items-start gap-3 border-y border-[var(--border-default)] py-4" style={{ '--i': 2 }}>
                      <div
                        className="in-pop flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-muted)] text-[var(--royal-700)]"
                        style={{ animationDelay: '300ms' }}
                      >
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
                      <div
                        data-testid="active-shift-card"
                        className={`in-up flex items-center justify-between rounded-xl border p-3.5 text-left ${activeShift === 'pagi'
                          ? 'border-[var(--amber-500)] bg-[var(--amber-50)] ring-2 ring-[var(--amber-100)]'
                          : 'border-[var(--royal-700)] bg-[var(--royal-50)] ring-2 ring-[var(--royal-100)]'
                          }`}
                        style={{ '--i': 3 }}
                      >
                        <span className="flex items-center gap-3">
                          <span
                            className={`h-3 w-3 rounded-full ${activeShift === 'pagi' ? 'bg-[var(--shift-pagi)]' : 'bg-[var(--shift-siang)]'
                              }`}
                            aria-hidden="true"
                          />
                          <span>
                            <span
                              className={`block text-sm font-semibold ${activeShift === 'pagi' ? 'text-[var(--amber-700)]' : 'text-[var(--royal-800)]'
                                }`}
                            >
                              {activeShift === 'pagi' ? 'Shift Pagi' : 'Shift Siang / Sore'}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1 text-xs text-[var(--text-muted)] tabular-nums">
                              <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
                              {shiftHours[activeShift]} WIB
                            </span>
                          </span>
                        </span>
                        <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          Aktif sekarang
                        </span>
                      </div>

                      <div className="in-up space-y-2.5 pt-1" style={{ '--i': 4 }}>
                        <button type="submit" className={primaryBtn}>
                          <span>
                            Mulai shift{' '}
                            <span key={activeShift} className="in-swap inline-block">
                              {activeShift === 'pagi' ? 'pagi' : 'siang'}
                            </span>
                          </span>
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
                    <form ref={formRef} onSubmit={handleCheckCredentials} noValidate className="flex flex-col gap-4">
                      {!isOnline && (
                        <Collapse>
                          <p role="status" className="flex items-center gap-2 rounded-lg bg-[var(--amber-50)] px-3 py-2.5 text-[13px] font-medium text-[var(--amber-700)]">
                            <WifiOff size={16} aria-hidden="true" />
                            Tidak ada koneksi. Periksa jaringan sebelum masuk.
                          </p>
                        </Collapse>
                      )}
                      {error && (
                        <Collapse>
                          <Notice kind="error">{error}</Notice>
                        </Collapse>
                      )}

                      <div className="in-up flex flex-col gap-1" style={{ '--i': 2 }}>
                        <label htmlFor="username" className="mb-1 text-sm font-medium">
                          Nama atau username
                        </label>
                        <div className="field group glow-pill glow-field flex items-center" onMouseMove={trackGlow} onPointerDown={pressGlow}>
                          <User size={18} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-3.5 text-[var(--text-muted)] transition-all duration-200 group-focus-within:scale-110 group-focus-within:text-[var(--royal-700)] motion-reduce:transition-none" />
                          <Input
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
                            placeholder="Masukkan nama atau username"
                            aria-describedby="username-hint"
                            className={inputBase}
                          />
                          <TypingCaret value={username} type="text" />
                        </div>
                        <p id="username-hint" className="mt-1 text-xs text-[var(--text-muted)]">
                          Bisa username, nama lengkap, atau sebagian nama.
                        </p>
                      </div>

                      <div className="in-up flex flex-col gap-1" style={{ '--i': 3 }}>
                        <label htmlFor="password" className="mb-1 text-sm font-medium">
                          Password
                        </label>
                        <div className="field group glow-pill glow-field flex items-center" onMouseMove={trackGlow} onPointerDown={pressGlow}>
                          <Lock size={18} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-3.5 text-[var(--text-muted)] transition-all duration-200 group-focus-within:scale-110 group-focus-within:text-[var(--royal-700)] motion-reduce:transition-none" />
                          <Input
                            spellCheck={false}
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
                          <TypingCaret value={password} type={showPassword ? 'text' : 'password'} />
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                            aria-pressed={showPassword}
                            className={`absolute right-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--text-muted)] transition-all duration-200 hover:bg-[var(--surface-hover)] hover:text-[var(--text-main)] active:scale-90 motion-reduce:transition-none ${focusRing}`}
                          >
                            <span key={showPassword ? 'hide' : 'show'} className="in-pop inline-flex">
                              {showPassword ? (
                                <EyeOff size={18} strokeWidth={1.75} aria-hidden="true" />
                              ) : (
                                <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
                              )}
                            </span>
                          </button>
                        </div>
                      </div>

                      {capsLock && (
                        <Collapse>
                          <p role="status" className="text-xs font-medium text-[var(--amber-700)]">Caps Lock aktif</p>
                        </Collapse>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        aria-busy={isSubmitting}
                        className={`in-up ${primaryBtn} mt-1`}
                        style={{ '--i': 4 }}
                      >
                        <span key={isSubmitting ? 'busy' : 'idle'} className="in-swap inline-flex items-center justify-center">
                          {isSubmitting ? <GridSpinner size="sm" label="Memproses" /> : 'Masuk'}
                        </span>
                      </button>

                      <p className="in-up text-balance text-center text-xs text-[var(--text-muted)]" style={{ '--i': 5 }}>
                        Lupa password atau kendala akun? Hubungi Owner / Admin toko.
                      </p>

                      {import.meta.env.DEV && (
                        <>
                          <div className="relative flex items-center py-1">
                            <div className="in-line-l flex-grow border-t border-[var(--border-default)]" style={{ '--i': 6 }} />
                            <span className="in-fade mx-3 shrink text-[12px] text-[var(--text-muted)]" style={{ '--i': 6 }}>atau coba akun contoh</span>
                            <div className="in-line-r flex-grow border-t border-[var(--border-default)]" style={{ '--i': 6 }} />
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickFill('owner', 'owner123')}
                              aria-label="Isi cepat akun Pemilik: owner / owner123"
                              className={chipClass}
                              style={{ '--i': 7 }}
                            >
                              <ShieldCheck size={13} className="text-[var(--royal-700)] transition-transform duration-200 group-hover/chip:scale-110 motion-reduce:transition-none" aria-hidden="true" />
                              owner
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickFill('employee', 'employee123')}
                              aria-label="Isi cepat akun Karyawan: employee / employee123"
                              className={chipClass}
                              style={{ '--i': 8 }}
                            >
                              <User size={13} className="text-[var(--amber-600)] transition-transform duration-200 group-hover/chip:scale-110 motion-reduce:transition-none" aria-hidden="true" />
                              employee
                            </button>
                          </div>
                        </>
                      )}
                    </form>

                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('hero')?.scrollIntoView({
                    behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                    block: 'start',
                  })
                }
                className={`in-fade mx-auto mb-1 flex min-h-11 flex-col items-center justify-center text-xs text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)] lg:hidden ${focusRing}`}
                style={{ '--i': 11 }}
              >
                Geser untuk mengenal aplikasi
                <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <p className="in-fade text-center text-xs text-[var(--text-muted)]" style={{ '--i': 12 }}>© {new Date().getFullYear()} Fotocopy Esbe Lampu Merah</p>
            </div>
          </div>
        )}

        {(phase === 'greet' || phase === 'out') && (
          <div
            className="relative flex min-h-full overflow-hidden p-4 sm:p-8"
            onMouseMove={orbParallax.onMouseMove}
            onMouseLeave={orbParallax.onMouseLeave}
          >
            <OrbField orbs={LOGIN_ORBS} register={orbParallax.register} />
            <div className="relative z-10 m-auto w-full max-w-[90vw] text-center">
              <h1 className="welcome-title">Selamat datang</h1>
              <p className="welcome-name">{pending?.name || pending?.username}</p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
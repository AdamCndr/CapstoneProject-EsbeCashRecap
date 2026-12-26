import logoUrl from '../assets/Logo.png';

// Ekspor PDF riwayat transaksi.
// - buildPdfHtml : fungsi murni, mengembalikan string HTML dokumen cetak (mudah dites / dipreview).
// - printPdf     : mencetak dokumen itu lewat iframe tersembunyi (tanpa pop-up).
//
// `cols` memakai bentuk yang sama dengan EXPORT_COLUMNS di HistoryPage:
//   { key, label, get: (transaksi, { minus }) => nilai }

const esc = (v) =>
    String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

// Nilai negatif ditulis "-Rp 5.000" (bukan "Rp -5.000").
export const formatRp = (n) => {
    const num = Number(n) || 0;
    return `${num < 0 ? '-' : ''}Rp ${Math.abs(num).toLocaleString('id-ID')}`;
};

// ── Token desain ─────────────────────────────────────────────────────────────
// Dokumen cetak berdiri sendiri (tidak bisa membaca CSS aplikasi), jadi token disalin
// di sini dengan NAMA YANG SAMA dari theme/palette.css dan theme/tokens.css.
// Nilai "glass" dihitung dari color-mix(--text-inverse N%, transparent) = putih N%.
// Kalau palet berubah, perbarui blok ini.
const TOKENS = `
  /* palette.css */
  --royal-50:#EFF6FF; --royal-100:#DBEAFE; --royal-200:#BFDBFE; --royal-300:#93C5FD; --royal-400:#60A5FA;
  --royal-500:#3B82F6; --royal-600:#2563EB; --royal-700:#1D4ED8; --royal-800:#1E40AF; --royal-900:#1E3A8A;
  --amber-50:#FFFBEB; --amber-100:#FEF3C7; --amber-500:#F59E0B; --amber-600:#D97706; --amber-700:#B45309;
  --surface-card:#FFFFFF; --surface-muted:#F1F5F9;
  --border-subtle:#F1F5F9; --border-default:#E2E8F0; --border-strong:#CBD5E1;
  --text-main:#0F172A; --text-muted:#64748B; --text-inverse:#FFFFFF;
  --cash-in:#047857; --cash-in-light:#ECFDF5; --cash-out:#DC2626; --cash-out-light:#FEF2F2;
  --shift-pagi:#F59E0B; --shift-siang:#2563EB;
  --grad-hero:linear-gradient(125deg,#1E3A8A 0%,#1D4ED8 60%,#2563EB 100%);
  /* tokens.css */
  --glass-decor:rgba(255,255,255,.10); --glass-subtle:rgba(255,255,255,.12); --glass-border:rgba(255,255,255,.22);
  --glass-line:rgba(255,255,255,.15); --glass-text-soft:rgba(255,255,255,.85);
`;

const PDF_CSS = `
    :root { ${TOKENS} }
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Inter, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; color: var(--text-main); font-size: 10.5px; line-height: 1.4; margin: 0; background: var(--surface-card); }
    svg { width: 13px; height: 13px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    /* Header: baris 1 = logo + judul, baris 2 = tanggal & petugas (kiri) + ringkasan (kanan) */
    .hero { position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 16px; row-gap: 12px; align-items: end;
            border-radius: 12px; padding: 12px 16px 14px; margin-bottom: 10px; color: var(--text-inverse); background: var(--grad-hero); break-inside: avoid; }
    .orb { position: absolute; border-radius: 50%; background: var(--glass-decor); pointer-events: none; }
    .hero-top { position: relative; z-index: 1; grid-column: 1 / -1; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--glass-line); }
    /* Area di atas garis: efek kaca buram (pakai gradient, karena backdrop-filter tidak andal saat dicetak) */
    .hero-top { overflow: hidden; margin: -12px -16px 0; padding: 12px 16px 10px; background: linear-gradient(var(--glass-decor), var(--glass-decor)), var(--grad-hero); }
    .hero-top > :not(.orb) { position: relative; z-index: 1; }
    .hero-top .orb { background: radial-gradient(closest-side, var(--glass-decor) 30%, transparent); transform: scale(1.35); }
    .hero-logo { height: 32px; width: auto; justify-self: start; object-fit: contain; filter: brightness(0) invert(1); }
    .hero-title { grid-column: 2; text-align: center; font-size: 18px; line-height: 1.2; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }
    .hero-main { position: relative; z-index: 1; min-width: 0; }
    .hero h1 { margin: 0; font-size: 16px; line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; }
    .hero-sub { margin: 4px 0 0; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; }
    .hero-sub span { color: var(--glass-text-soft); font-weight: 500; }

    /* Kartu ringkasan di header: lebar dan tinggi seragam */
    .stats { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(3, 128px); gap: 6px; }
    .stat { min-width: 0; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--glass-border); background: var(--glass-subtle); }
    .stat-label { display: flex; align-items: center; gap: 5px; color: var(--glass-text-soft); font-size: 9px; white-space: nowrap; }
    .stat-value { margin-top: 2px; font-size: 13px; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .stat-value small { font-size: 10px; font-weight: 500; color: var(--glass-text-soft); }
    .stat-bar, .stat-note { display: none; }

    /* Tabel (meniru tabel detail transaksi di halaman) */
    table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 10.5px; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; }
    th { padding: 8px 10px; text-align: left; font-weight: 500; font-size: 10px; color: var(--text-muted); background: var(--surface-muted);
         border-top: 1px solid var(--border-default); border-bottom: 1px solid var(--border-default); }
    td { padding: 7px 10px; vertical-align: top; color: var(--text-muted); border-bottom: 1px solid var(--border-default); }
    th:first-child, td:first-child { border-left: 1px solid var(--border-default); }
    th:last-child, td:last-child { border-right: 1px solid var(--border-default); }
    th:first-child { border-top-left-radius: 12px; }
    th:last-child { border-top-right-radius: 12px; }
    tbody tr:last-child td { border-bottom: 1px solid var(--border-default); }
    tbody tr:last-child td:first-child { border-bottom-left-radius: 12px; }
    tbody tr:last-child td:last-child { border-bottom-right-radius: 12px; }
    .r { text-align: right; }
    .nw { white-space: nowrap; font-variant-numeric: tabular-nums; }
    .strong { color: var(--text-main); font-weight: 500; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9.5px; }
    .num { text-align: right; white-space: nowrap; font-weight: 600; font-variant-numeric: tabular-nums; }
    .in { color: var(--cash-in); }
    .out { color: var(--cash-out); }
    .tag { display: inline-block; border-radius: 999px; padding: 1px 8px; font-size: 9.5px; font-weight: 500; white-space: nowrap; }
    .tag.in { background: var(--cash-in-light); }
    .tag.out { background: var(--cash-out-light); }
    .tag.muted { background: var(--surface-muted); color: var(--text-muted); border: 1px solid var(--border-default); }
    .tag.shift { display: inline-flex; align-items: center; gap: 5px; background: var(--surface-muted); color: var(--text-main); border: 1px solid var(--border-default); }
    .tag.shift::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--text-muted); }
    .tag.shift.pagi::before { background: var(--shift-pagi); }
    .tag.shift.siang::before { background: var(--shift-siang); }
    .tag.warn { background: var(--amber-100); color: var(--amber-700); }
    .ok { color: var(--cash-in); font-weight: 500; }
    .proof-link { display: inline-block; text-decoration: none; border-radius: 6px; border: 1px solid var(--border-strong); overflow: hidden; background: var(--surface-muted); }
    .proof-thumb { display: block; width: 66px; height: 44px; object-fit: cover; }

    /* Total di bawah tabel */
    .totals { margin-top: 14px; display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--border-default); border-radius: 14px; background: var(--surface-muted); break-inside: avoid; }
    .totals > div { padding: 11px 16px; }
    .totals > div + div { border-left: 1px solid var(--border-default); }
    .totals span { display: block; color: var(--text-muted); font-size: 10px; }
    .totals strong { display: block; margin-top: 2px; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }

    /* Lampiran bukti transaksi (halaman baru setelah tabel) */
    .attachments { margin-top: 18px; break-before: page; }
    .attach-head { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 8px; border-bottom: 1px solid var(--border-default); }
    .attach-head h2 { margin: 0; font-size: 15px; font-weight: 600; color: var(--text-main); }
    .attach-head p { margin: 2px 0 0; font-size: 10px; color: var(--text-muted); }
    .attach-scope { font-size: 10px; color: var(--text-muted); }
    .attach-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .attach-card { border: 1px solid var(--border-default); border-radius: 12px; overflow: hidden; background: var(--surface-card); break-inside: avoid; }
    .attach-img-wrap { height: 210px; padding: 10px; background: var(--surface-muted); border-bottom: 1px solid var(--border-default); display: flex; align-items: center; justify-content: center; }
    .attach-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; }
    .attach-meta { padding: 9px 12px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .attach-title { font-size: 11px; font-weight: 600; color: var(--text-main); }
    .attach-sub { font-size: 9.5px; color: var(--text-muted); margin-top: 1px; }
    .attach-amount { font-size: 11.5px; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
    table { font-size: 9.5px; } th, td { padding-left: 5px; padding-right: 5px; }
    .proof-thumb { width: 44px; height: 56px; }
    .totals { grid-template-columns: repeat(4, 1fr); }
    .attachments { margin-top: 0; }
    .attach-grid { display: block; }
    .attach-card { break-inside: avoid; }
    .attach-card + .attach-card { break-before: page; }
    .attach-img-wrap { height: 225mm; }
    .attach-img { width: 100%; height: 100%; }
    .attach-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .attach-card + .attach-card { break-before: auto; }
    .attach-img-wrap { height: 108mm; }
    .proof-thumb { width: 26px; height: 26px; }
    .proof-link { border-radius: 4px; vertical-align: top; }
    /* Kolom bukti: kotak persegi panjang, tinggi semua baris sama */
    tbody td { height: 40px; vertical-align: middle; }
    .proof-link, .proof-empty { display: inline-flex; align-items: center; justify-content: center; width: 68px; height: 28px; border-radius: 4px; vertical-align: middle; }
    .proof-thumb { width: 100%; height: 100%; object-fit: cover; }
    .proof-empty { border: 1px dashed var(--border-strong); font-size: 7.5px; white-space: nowrap; }
    /* Garis luar tabel digambar pembungkusnya supaya sisi kanan tidak terpotong */
    .table-box { border: 1px solid var(--border-default); border-radius: 12px; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
    th:first-child, td:first-child { border-left: 0; }
    th:last-child, td:last-child { border-right: 0; }
    th { border-top: 0; }
    th:first-child { border-top-left-radius: 11px; }
    th:last-child { border-top-right-radius: 11px; }
    tbody tr:last-child td { border-bottom: 0; }
    .proof-link { color: var(--royal-700); background: var(--royal-50); border: 1px solid var(--royal-200); }
    .proof-empty { color: var(--text-muted); }
    .proof-link svg, .proof-empty svg { width: 16px; height: 16px; }
    /* Jarak 2px agar garis 1px tidak menempel di tepi cetak */
    @media print { body { padding: 0 2px; } }
    .proof-link { gap: 5px; }
    .proof-no { font-size: 10px; font-weight: 700; }
    /* Nomor urut lampiran di pojok kiri atas kartu (gambar diberi ruang supaya tidak tertutup) */
    .attach-card { position: relative; }
    .attach-no { position: absolute; top: 10px; left: 14px; z-index: 1; color: var(--royal-800); font-size: 24px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
    .attach-img-wrap { padding-top: 48px; }
`;

const ICON = {
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    clip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.55"/>',
    sunset: '<path d="M12 10V2"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/>'
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

const hasProofOf = (t) => !!(t.proofUrl || t.hasProof || t.paymentProofId);
const proofAnchorId = (t, idx) => `bukti-${String(t.id || idx).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);

// Format subjudul sama dengan LiveClock di halaman: Rabu, 16 Desember 2026 · 17.16 WIB
function formatStamp(d) {
    const date = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const tz = new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value || '';
    return { date, time: `${time} ${tz}`.trim() };
}

// Periode data yang benar-benar diekspor (bukan tanggal cetak).
function formatPeriod(rows) {
    const days = rows.map((t) => String(t.date || '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    if (!days.length) return '';
    const fmt = (key, opts) => new Date(`${key}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', ...opts });
    const first = days[0];
    const last = days[days.length - 1];
    return first === last ? fmt(first, { weekday: 'long' }) : `${fmt(first)} – ${fmt(last)}`;
}

function cellHtml(c, t, minus, idx, proofNo) {
    const val = c.get(t, { minus });
    switch (c.key) {
        case 'nominal': {
            const out = t.type === 'pengeluaran';
            return `<td class="num ${out ? 'out' : 'in'}">${out ? '-' : '+'} ${formatRp(Math.abs(Number(val) || 0))}</td>`;
        }
        case 'jenis': {
            const out = t.type === 'pengeluaran';
            return `<td><span class="tag ${out ? 'out' : 'in'}">${esc(val)}</span></td>`;
        }
        case 'shift':
            return `<td>${val ? `<span class="tag shift ${esc(String(val).toLowerCase())}">${esc(val)}</span>` : ''}</td>`;
        case 'bukti':
            // Ikon mata = ada nota; tanpa nota = tulisan "Tidak ada bukti".
            if (t.proofUrl) {
                return `<td><a class="proof-link" href="#${esc(proofAnchorId(t, idx))}" title="Lihat lampiran ${proofNo}" aria-label="Lihat lampiran ${proofNo}">${svg('eye')}<b class="proof-no">${proofNo}</b></a></td>`;
            }
            if (hasProofOf(t)) return `<td><span class="proof-link" role="img" aria-label="${esc(val)}" title="${esc(val)}">${svg('eye')}</span></td>`;
            return `<td><span class="proof-empty">Tidak ada bukti</span></td>`;
        case 'tinjau':
            return `<td>${val ? `<span class="tag warn">${esc(val)}</span>` : ''}</td>`;
        case 'id':
            return `<td class="mono nw">${esc(val)}</td>`;
        case 'tanggal':
        case 'jam':
            return `<td class="nw">${esc(val)}</td>`;
        case 'keterangan':
            return `<td class="strong">${esc(val)}</td>`;
        default:
            return `<td>${esc(val)}</td>`;
    }
}

// Orb acak: jumlah 2-5, ukuran dan posisi berbeda. Seed yang sama = hasil yang sama.
function orbsHtml(seed) {
    let a = seed >>> 0;
    const rand = (min, max) => {
        a = (a + 0x6d2b79f5) >>> 0;
        let x = Math.imul(a ^ (a >>> 15), a | 1);
        x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
        return min + Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * (max - min + 1));
    };
    return Array.from({ length: rand(2, 5) }, () => {
        const size = rand(36, 150);
        return `<i class="orb" style="width:${size}px;height:${size}px;left:calc(${rand(0, 100)}% - ${size / 2}px);top:${rand(-Math.round(size * 0.65), 30)}px"></i>`;
    }).join('');
}

const newSeed = () => Math.floor(Math.random() * 4294967296);

export function buildPdfHtml(
    rows,
    cols,
    { minus = false, totals = false, title = 'Riwayat transaksi', scopeLabel = '', printedAt = new Date(), shiftLabel = '', employee = '', materaiCash = 0, materaiSold = 0, orbSeed = newSeed() } = {}
) {
    cols = cols.filter((c) => c.key !== 'shift');
    let masuk = 0;
    let keluar = 0;
    let masukCount = 0;
    let keluarCount = 0;
    rows.forEach((t) => {
        if (t.type === 'pengeluaran') {
            keluar += Number(t.amount || 0);
            keluarCount += 1;
        } else {
            masuk += Number(t.amount || 0);
            masukCount += 1;
        }
    });
    const net = masuk - keluar;
    const withProof = rows.filter(hasProofOf).length;
    const missing = rows.length - withProof;
    const stamp = formatStamp(printedAt);
    const period = formatPeriod(rows) || stamp.date;
    // Keterangan cakupan: petugas & shift (rekap sesi), atau jenis ekspor.
    const scopeText = !scopeLabel ? '' : scopeLabel === 'Semua transaksi' ? scopeLabel : 'Rentang tanggal';
    const info = [employee, shiftLabel].filter(Boolean).join(' · ') || scopeText;

    const headerHtml = cols.map((c) => `<th${c.key === 'nominal' ? ' class="r"' : ''}>${esc(c.label)}</th>`).join('');
    const proofNo = new Map(rows.filter((t) => t.proofUrl).map((t, i) => [t, i + 1]));
    const bodyHtml = rows.map((t, idx) => `<tr>${cols.map((c) => cellHtml(c, t, minus, idx, proofNo.get(t))).join('')}</tr>`).join('');

    const statsHtml = totals
        ? `
    <div class="stats">
      <div class="stat">
        <div class="stat-label">${svg('wallet')}Kas bersih</div>
        <div class="stat-value">${net < 0 ? '−' : ''}${formatRp(Math.abs(net))}</div>
        <div class="stat-bar"><i style="width:${pct(keluar, masuk)}%"></i></div>
        <div class="stat-note">${masuk > 0 ? `Keluar ${pct(keluar, masuk)}% dari pemasukan` : 'Belum ada pemasukan'}</div>
      </div>
      <div class="stat">
        <div class="stat-label">${svg('swap')}Transaksi</div>
        <div class="stat-value">${rows.length}</div>
        <div class="stat-bar"><i style="width:${rows.length ? 100 : 0}%"></i></div>
        <div class="stat-note">${masukCount} masuk · ${keluarCount} keluar</div>
      </div>
      <div class="stat">
        <div class="stat-label">${svg('clip')}Bukti nota</div>
        <div class="stat-value">${withProof}<small>/${rows.length}</small></div>
        <div class="stat-bar"><i style="width:${pct(withProof, rows.length)}%"></i></div>
        <div class="stat-note">${missing ? `${missing} transaksi belum ada nota` : 'Semua nota lengkap'}</div>
      </div>
    </div>`
        : '';

    const totalsHtml = totals
        ? `
  <div class="totals">
    <div><span>Total pemasukan</span><strong class="in">+ ${formatRp(masuk)}</strong></div>
    <div><span>Total pengeluaran</span><strong class="out">- ${formatRp(keluar)}</strong></div>
    <div><span>Materai (${Number(materaiSold) || 0} pcs)</span><strong>${formatRp(materaiCash)}</strong></div>
    <div><span>Kas bersih</span><strong>${net < 0 ? '−' : ''}${formatRp(Math.abs(net))}</strong></div>
  </div>`
        : '';

    const withProofRows = rows
        .map((t, idx) => ({ t, idx }))
        .filter(({ t }) => !!t.proofUrl);

    const attachmentsHtml = withProofRows.length
        ? `
  <section class="attachments">
    <div class="attach-head">
      <div>
        <h2>Lampiran Bukti Transaksi</h2>
        <p>${withProofRows.length} transaksi dengan bukti terlampir · ${esc(period)}</p>
      </div>
      ${info ? `<span class="attach-scope">${esc(info)}</span>` : ''}
    </div>
    <div class="attach-grid">
      ${withProofRows
            .map(({ t, idx }) => {
                const out = t.type === 'pengeluaran';
                const day = String(t.date || '').slice(0, 10);
                const metaSub = [day, t.paymentMethod].filter(Boolean).join(' · ');
                return `
      <article id="${esc(proofAnchorId(t, idx))}" class="attach-card">
        <span class="attach-no">${proofNo.get(t)}</span>
        <div class="attach-img-wrap">
          <img class="attach-img" src="${esc(t.proofUrl)}" alt="Bukti ${esc(t.id || '')}" />
        </div>
        <div class="attach-meta">
          <div>
            <div class="attach-title">${esc([t.id, t.title].filter(Boolean).join(' · '))}</div>
            <div class="attach-sub">${esc(metaSub)}</div>
          </div>
          <strong class="attach-amount ${out ? 'out' : 'in'}">${out ? '-' : '+'} ${formatRp(Math.abs(Number(t.amount) || 0))}</strong>
        </div>
      </article>`;
            })
            .join('')}
    </div>
  </section>`
        : '';

    return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>${PDF_CSS}</style>
</head>
<body>
  <section class="hero${totals ? '' : ' solo'}">
    ${orbsHtml(orbSeed)}
    <div class="hero-top">
      <img class="hero-logo" src="${esc(logoUrl)}" alt="Esbe" />
      <div class="hero-title">Laporan Pendapatan</div>
    </div>
    <div class="hero-main">
      <div>
        <h1>${esc(period)}</h1>
        ${info ? `<p class="hero-sub">${esc(info)}</p>` : ''}
        <p class="hero-sub"><span>Dicetak ${esc(stamp.date)} · ${esc(stamp.time)}</span></p>
      </div>
    </div>${statsHtml}
  </section>
  <div class="table-box"><table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>${totalsHtml}${attachmentsHtml}
</body>
</html>`;
}

export function printPdf(rows, cols, opts = {}) {
    const title = opts.title || 'Riwayat transaksi';
    const html = buildPdfHtml(rows, cols, { ...opts, title });

    // Iframe tersembunyi (bukan window.open) supaya tidak diblokir pop-up blocker.
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    iframe.style.cssText =
        'position:fixed;left:-10000px;top:0;width:1123px;height:794px;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(iframe);

    const prevTitle = document.title;
    let cleaned = false;
    const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        document.title = prevTitle;
        iframe.remove();
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
        cleanup();
        return false;
    }
    doc.open();
    doc.write(html);
    doc.close();

    // Tunggu layout & semua gambar bukti selesai dimuat sebelum print (maks 5 detik).
    const imgs = Array.from(doc.images || []);
    const waitImages = Promise.all(
        imgs.map(
            (img) =>
                img.complete
                    ? Promise.resolve()
                    : new Promise((resolve) => {
                        img.addEventListener('load', resolve, { once: true });
                        img.addEventListener('error', resolve, { once: true });
                    })
        )
    );
    const timeout = new Promise((resolve) => setTimeout(resolve, 5000));

    Promise.race([waitImages, timeout]).then(() => {
        setTimeout(() => {
            const w = iframe.contentWindow;
            if (!w) {
                cleanup();
                return;
            }
            document.title = title; // nama file default di dialog "Simpan sebagai PDF"
            w.addEventListener('afterprint', cleanup);
            setTimeout(cleanup, 120000); // jaga-jaga bila afterprint tidak terpanggil
            try {
                w.focus();
                w.print();
            } catch {
                cleanup();
            }
        }, 250);
    });
    return true;
}

// Preview di dalam halaman (tanpa pop-up), dengan tombol Cetak dan Tutup.
export function previewPdf(rows, cols, opts = {}) {
    // Satu seed untuk preview dan cetak, supaya orb-nya sama.
    opts = { ...opts, orbSeed: opts.orbSeed ?? newSeed() };
    const screenCss = `<style>@media screen {
        html { background: #E2E8F0; }
        body { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 12mm; }
        .attachments { margin-top: 24px; }
    }</style>`;
    const html = buildPdfHtml(rows, cols, opts).replace('</head>', () => `${screenCss}</head>`);

    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Preview PDF');
    dialog.style.cssText =
        'width:min(900px,96vw);height:92vh;max-width:none;max-height:none;padding:0;border:0;border-radius:12px;overflow:hidden';
    dialog.innerHTML = `
      <div style="display:flex;flex-direction:column;height:100%">
        <div style="display:flex;justify-content:flex-end;gap:8px;padding:10px 12px;border-bottom:1px solid #E2E8F0;background:#fff">
          <button type="button" data-act="close" style="padding:8px 14px;border:1px solid #CBD5E1;border-radius:8px;background:#fff;color:#0F172A;cursor:pointer">Tutup</button>
          <button type="button" data-act="print" style="padding:8px 14px;border:0;border-radius:8px;background:#1D4ED8;color:#fff;cursor:pointer">Cetak / Simpan PDF</button>
        </div>
        <iframe title="Isi preview PDF" style="flex:1;width:100%;border:0"></iframe>
      </div>`;

    const frame = dialog.querySelector('iframe');
    // Link "#bukti-..." di srcdoc akan memuat halaman aplikasi, jadi digulir manual.
    frame.addEventListener('load', () => {
        const doc = frame.contentDocument;
        doc?.addEventListener('click', (e) => {
            const link = e.target.closest('a[href^="#"]');
            if (!link) return;
            e.preventDefault();
            doc.getElementById(link.getAttribute('href').slice(1))?.scrollIntoView();
        });
    });
    frame.srcdoc = html;

    dialog.querySelector('[data-act="close"]').addEventListener('click', () => dialog.close());
    dialog.querySelector('[data-act="print"]').addEventListener('click', () => printPdf(rows, cols, opts));
    dialog.addEventListener('close', () => dialog.remove()); // juga saat tombol Esc
    document.body.appendChild(dialog);
    dialog.showModal();
}
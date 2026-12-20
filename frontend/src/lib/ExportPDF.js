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
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: Inter, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; color: var(--text-main); font-size: 10.5px; line-height: 1.4; margin: 0; background: var(--surface-card); }
    svg { width: 13px; height: 13px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    /* Hero */
    .hero { position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 22px; align-items: stretch;
            border-radius: 18px; padding: 18px 20px; margin-bottom: 14px; color: var(--text-inverse); background: var(--grad-hero); break-inside: avoid; }
    .hero.solo { grid-template-columns: 1fr; }
    .orb { position: absolute; border-radius: 50%; background: var(--glass-decor); pointer-events: none; }
    .hero-main { position: relative; z-index: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 14px; min-width: 0; }
    .hero h1 { margin: 0; font-size: 26px; line-height: 1.15; font-weight: 600; letter-spacing: -0.02em; }
    .hero-sub { margin: 6px 0 0; display: flex; align-items: center; gap: 7px; color: var(--glass-text-soft); font-size: 11.5px; font-variant-numeric: tabular-nums; }
    .hero-sub .dot { opacity: .6; }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .pill-glass { border-radius: 999px; padding: 3px 11px; font-size: 10.5px; font-weight: 500; background: var(--glass-subtle); border: 1px solid var(--glass-border); }

    /* Kartu ringkasan di hero (meniru kartu kaca halaman) */
    .stats { position: relative; z-index: 1; display: grid; grid-template-columns: repeat(3, 176px); gap: 10px; }
    .stat { display: flex; flex-direction: column; min-width: 0; min-height: 104px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--glass-border); background: var(--glass-subtle); }
    .stat-label { display: flex; align-items: center; gap: 6px; color: var(--glass-text-soft); font-size: 10.5px; }
    .stat-value { margin-top: 6px; font-size: 18px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .stat-value small { font-size: 12px; font-weight: 500; color: var(--glass-text-soft); }
    .stat-bar { height: 5px; margin-top: auto; border-radius: 999px; background: var(--glass-line); overflow: hidden; }
    .stat-bar i { display: block; height: 100%; border-radius: 999px; background: #fff; }
    .stat-note { margin-top: 5px; color: var(--glass-text-soft); font-size: 10px; }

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

    /* Total di bawah tabel */
    .totals { margin-top: 14px; display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid var(--border-default); border-radius: 14px; background: var(--surface-muted); break-inside: avoid; }
    .totals > div { padding: 11px 16px; }
    .totals > div + div { border-left: 1px solid var(--border-default); }
    .totals span { display: block; color: var(--text-muted); font-size: 10px; }
    .totals strong { display: block; margin-top: 2px; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; }
`;

const ICON = {
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    clip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.55"/>',
    sunset: '<path d="M12 10V2"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/>'
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

const hasProofOf = (t) => !!(t.proofUrl || t.hasProof || t.paymentProofId);
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);

// Format subjudul sama dengan LiveClock di halaman: Rabu, 16 Desember 2026 · 17.16 WIB
function formatStamp(d) {
    const date = d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    const tz = new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value || '';
    return { date, time: `${time} ${tz}`.trim() };
}

function cellHtml(c, t, minus) {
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
            return `<td>${hasProofOf(t) ? `<span class="ok">${esc(val)}</span>` : esc(val)}</td>`;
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

export function buildPdfHtml(
    rows,
    cols,
    { minus = false, totals = false, title = 'Riwayat transaksi', heading = 'Riwayat transaksi', scopeLabel = '', printedAt = new Date() } = {}
) {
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

    const headerHtml = cols.map((c) => `<th${c.key === 'nominal' ? ' class="r"' : ''}>${esc(c.label)}</th>`).join('');
    const bodyHtml = rows.map((t) => `<tr>${cols.map((c) => cellHtml(c, t, minus)).join('')}</tr>`).join('');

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
    <div><span>Kas bersih</span><strong>${net < 0 ? '−' : ''}${formatRp(Math.abs(net))}</strong></div>
  </div>`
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
    <i class="orb" style="width:210px;height:210px;top:-70px;right:-50px"></i>
    <i class="orb" style="width:190px;height:190px;bottom:-95px;left:30px"></i>
    <i class="orb" style="width:60px;height:60px;top:-24px;left:44%"></i>
    <div class="hero-main">
      <div>
        <h1>${esc(heading)}</h1>
        <p class="hero-sub">${svg('sunset')}<span>${esc(stamp.date)}</span><span class="dot">·</span><span>${esc(stamp.time)}</span></p>
      </div>
      <div class="pills">
        ${scopeLabel ? `<span class="pill-glass">${esc(scopeLabel)}</span>` : ''}
        <span class="pill-glass">${rows.length} transaksi</span>
        <span class="pill-glass">${cols.length} kolom</span>
      </div>
    </div>${statsHtml}
  </section>
  <table><thead><tr>${headerHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>${totalsHtml}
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

    // Tunggu layout selesai sebelum print.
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
    }, 400);
    return true;
}

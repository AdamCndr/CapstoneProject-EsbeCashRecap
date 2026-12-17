import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  LogOut,
  Play,
  Sun,
  Sunset,
  Wallet,
  X,
} from 'lucide-react';
import { formatRupiah } from '../data/mockData';
import { reveal as makeReveal, usePageReveal } from '../lib/motion';
import ShiftSwitch from '../components/ui/ShiftSwitch';
import TxSearch from '../components/ui/TxSearch';
import EmptyNote from '../components/ui/EmptyNote';
import OrbField, { OrbStyle, useOrbParallax, useOrbPulse } from '../components/ui/HeroOrbs';
import {
  btnPrimary,
  btnSecondary,
  card,
  ico,
  methodIcon,
  methodLabel,
  Notice,
  shiftHours,
  ShiftTag,
  todayISO,
} from '../lib/ui';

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

function formatStartTime(iso) {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
}

export function filterTransactionsForSession(transactions, activeSession, fallbackShift = null) {
  if (!Array.isArray(transactions) || transactions.length === 0) return [];
  if (!activeSession) {
    if (!fallbackShift) return [];
    const today = todayISO();
    return transactions.filter(
      (t) => t.date === today && String(t.shift || '').toLowerCase() === String(fallbackShift).toLowerCase(),
    );
  }

  const sessionId = activeSession.id ? String(activeSession.id) : null;
  const sessionShift = String(activeSession.shift || '').toLowerCase();
  const sessionDate = activeSession.trx_date || todayISO();

  return transactions.filter((t) => {
    const trxSessionId = t.sessionId || t.session_id;
    if (sessionId && trxSessionId) {
      return String(trxSessionId) === sessionId;
    }

    const trxShift = String(t.shift || '').toLowerCase();
    if (sessionShift && trxShift !== sessionShift) return false;

    return String(t.date || '') === todayISO();
  });
}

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
  onStartNewSession,
  onLogout,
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
  const hasMateraiInput = String(materaiStock).trim() !== '';
  const remainingMaterai = hasMateraiInput
    ? Math.max(0, Math.min(MATERAI_FULL_STOCK, Number(String(materaiStock).replace(/\D/g, '') || 0)))
    : MATERAI_FULL_STOCK;
  const soldMaterai = hasMateraiInput ? Math.max(0, MATERAI_FULL_STOCK - remainingMaterai) : 0;
  const materaiCash = soldMaterai * MATERAI_PRICE;
  const [nextShift, setNextShift] = useState(() =>
    (activeSession?.shift || currentUser?.shift) === 'pagi' ? 'siang' : 'pagi',
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const effectiveShift = activeSession?.shift || currentUser?.shift || 'pagi';
  const isSessionOpen = Boolean(activeSession && !activeSession.ended_at);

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

  const handleCloseAndStartNext = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback({ type: '', message: '' });
    try {
      await onCloseSession?.();
      await onStartNewSession?.(nextShift);
      setConfirmOpen(false);
      setFeedback({
        type: 'success',
        message: `Sesi sebelumnya berhasil ditutup. Shift baru (${nextShift === 'pagi' ? 'Pagi' : 'Siang'}) telah dimulai.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal menutup sesi shift.',
      });
    } finally {
      setSubmitting(false);
    }
  };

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

  const handleStartOnly = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback({ type: '', message: '' });
    try {
      await onStartNewSession?.(nextShift);
      setFeedback({
        type: 'success',
        message: `Shift ${nextShift === 'pagi' ? 'Pagi' : 'Siang'} berhasil dimulai.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Gagal memulai sesi shift.',
      });
    } finally {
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
      {confirmOpen && (
        <div
          className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
          onClick={() => setConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-session-modal-title"
        >
          <div
            className={`${card} modal-panel-smooth w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-4 p-5 sm:p-6`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--royal-50)] text-[var(--royal-600)]">
                  <Lock className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="close-session-modal-title" className="text-lg font-semibold text-[var(--text-main)]">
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
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                aria-label="Tutup dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--cash-in-light)] p-2.5">
                <span className="block text-[11px] text-[var(--cash-in)]">Total Pemasukan</span>
                <span className="mt-1 block font-bold tabular-nums text-[var(--text-main)]">{formatRupiah(stats.masuk)}</span>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--cash-out-light)] p-2.5">
                <span className="block text-[11px] text-[var(--cash-out)]">Total Pengeluaran</span>
                <span className="mt-1 block font-bold tabular-nums text-[var(--text-main)]">{formatRupiah(stats.keluar)}</span>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--royal-50)] p-2.5">
                <span className="block text-[11px] text-[var(--royal-700)]">Kas Bersih</span>
                <span className="mt-1 block font-bold tabular-nums text-[var(--text-main)]">{formatRupiah(stats.bersih)}</span>
              </div>
            </div>

            {/* Daftar Semua Transaksi Hari Ini */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-main)]">Semua Transaksi Sesi Ini</span>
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
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label htmlFor="materai-stock-input" className="block text-xs font-semibold text-[var(--text-main)]">
                    Stok Materai Tersisa (pcs)
                  </label>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Stok utuh {MATERAI_FULL_STOCK} pcs · Harga {formatRupiah(MATERAI_PRICE)}/pcs
                  </p>
                </div>
                <input
                  id="materai-stock-input"
                  type="number"
                  min="0"
                  max={MATERAI_FULL_STOCK}
                  inputMode="numeric"
                  value={materaiStock}
                  onChange={(e) => setMateraiStock(e.target.value)}
                  className="h-10 w-24 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-right text-sm font-semibold tabular-nums text-[var(--text-main)] outline-none focus:border-[color:var(--royal-500)]"
                />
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

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={handleCloseAndGoHistory}
                disabled={submitting}
                className={`${btnPrimary} w-full justify-center`}
              >
                <Lock {...ico} />
                {submitting ? 'Menutup sesi...' : 'Tutup sesi & lihat riwayat'}
              </button>
            </div>
          </div>
        </div>
      )}
      {previewProofUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau bukti transaksi"
          onClick={() => setPreviewProofUrl('')}
          className="modal-backdrop-smooth fixed inset-0 z-50 flex items-center justify-center bg-transparent p-4 backdrop-blur-[2px]"
        >
          <button
            type="button"
            onClick={() => setPreviewProofUrl('')}
            aria-label="Tutup pratinjau"
            className="absolute top-4 right-4 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          <img
            src={previewProofUrl}
            alt="Bukti transaksi"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl bg-[var(--surface-card)] object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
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

  const sessionShift = String(activeSession.shift || '').toLowerCase();
  const sessionDate = activeSession.trx_date || todayISO();
  const startedMs = activeSession.started_at ? new Date(activeSession.started_at).getTime() : NaN;

  return transactions.filter((t) => {
    const trxShift = String(t.shift || '').toLowerCase();
    if (sessionShift && trxShift !== sessionShift) return false;
    if (Number.isFinite(startedMs) && t.createdAt) {
      const createdMs = new Date(t.createdAt).getTime();
      if (Number.isFinite(createdMs)) {
        return createdMs >= startedMs;
      }
    }
    return t.date === sessionDate;
  });
}

export default function CloseSessionPage({
  currentUser,
  activeSession,
  transactions = [],
  onCloseSession,
  onStartNewSession,
  onLogout,
  onNavigateToForm,
}) {
  const { ready, settled } = usePageReveal();
  const reveal = makeReveal(ready, settled);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [nextShift, setNextShift] = useState(() =>
    (activeSession?.shift || currentUser?.shift) === 'pagi' ? 'siang' : 'pagi',
  );
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const effectiveShift = activeSession?.shift || currentUser?.shift || 'pagi';
  const isSessionOpen = Boolean(activeSession && !activeSession.ended_at);

  const sessionTransactions = useMemo(() => {
    if (!isSessionOpen) return [];
    return filterTransactionsForSession(transactions, activeSession, currentUser?.shift);
  }, [isSessionOpen, transactions, activeSession, currentUser?.shift]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sessionTransactions;
    return sessionTransactions.filter((t) =>
      `${t.id} ${t.title} ${t.category} ${t.paymentMethod} ${t.notes || ''}`.toLowerCase().includes(q),
    );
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

  const handleCloseAndLogout = async () => {
    if (submitting) return;
    setSubmitting(true);
    setFeedback({ type: '', message: '' });
    try {
      await onCloseSession?.();
      setConfirmOpen(false);
      onLogout?.();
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

  const ShiftIcon = effectiveShift === 'siang' ? Sunset : Sun;

  return (
    <div className="space-y-5">
      {/* HERO TUTUP SESI */}
      <section
        style={{ background: 'var(--grad-hero)', ...reveal(0) }}
        className="relative overflow-hidden rounded-3xl p-5 text-[var(--text-inverse)] shadow-[var(--shadow-hero)] sm:p-7"
      >
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--glass-border)] bg-[var(--glass-subtle)] px-3 py-1 text-xs font-medium">
              <ShiftIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isSessionOpen
                  ? `Sesi aktif · Shift ${effectiveShift === 'siang' ? 'Siang' : 'Pagi'} (${shiftHours[effectiveShift] || '06:00–14:00'} WIB)`
                  : 'Tidak ada sesi aktif'}
              </span>
            </div>

            <div>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Tutup Sesi Shift</h1>
              <p className="mt-1 text-sm text-[color:var(--glass-text-soft)]">
                {isSessionOpen
                  ? `Rekap transaksi yang dicatat oleh ${currentUser?.name || currentUser?.username || 'Kasir'} sejak pukul ${formatStartTime(activeSession?.started_at)} WIB (${activeSession?.trx_date || todayISO()}).`
                  : 'Sesi shift sebelumnya sudah ditutup. Mulai shift baru untuk melanjutkan pencatatan transaksi.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {isSessionOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setNextShift(effectiveShift === 'pagi' ? 'siang' : 'pagi');
                    setConfirmOpen(true);
                  }}
                  className={heroBtn}
                >
                  <Lock {...ico} className="h-4 w-4 text-[var(--royal-600)]" />
                  Tutup sesi shift
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartOnly}
                  disabled={submitting}
                  className={heroBtn}
                >
                  <Play {...ico} className="h-4 w-4 text-[var(--royal-600)]" />
                  Mulai shift baru
                </button>
              )}

              {onNavigateToForm && isSessionOpen && (
                <button
                  type="button"
                  onClick={onNavigateToForm}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-subtle)] px-4 text-sm font-medium text-[var(--text-inverse)] transition hover:bg-white/15 active:scale-[0.98]"
                >
                  Catat transaksi
                </button>
              )}
            </div>
          </div>

          {/* Kartu ringkas kanan */}
          <div className="grid grid-cols-2 gap-3 sm:min-w-[340px]">
            <div className={glassCard}>
              <p className="flex items-center gap-1.5 text-xs text-[color:var(--glass-text-soft)]">
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Kas bersih sesi
              </p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums sm:text-2xl">
                {formatRupiah(stats.bersih)}
              </p>
              <p className="mt-2 text-xs text-[color:var(--glass-text-soft)]">
                {stats.count} transaksi tercatat
              </p>
            </div>

            <div className={glassCard}>
              <p className="flex items-center gap-1.5 text-xs text-[color:var(--glass-text-soft)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Arus kas sesi
              </p>
              <div className="mt-1.5 space-y-1 text-xs">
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

      {/* Jika sesi belum aktif, tampilkan panel pilih shift */}
      {!isSessionOpen && (
        <section style={reveal(1)} className={`${card} p-5 space-y-4`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-main)]">Mulai Shift Baru</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Pilih shift kerja berikutnya untuk memulai sesi pencatatan kas baru.
              </p>
            </div>
            <div className="w-full sm:w-auto sm:min-w-[260px]">
              <ShiftSwitch name="next-shift" value={nextShift} onChange={setNextShift} />
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleStartOnly}
              disabled={submitting}
              className={btnPrimary}
            >
              <Play {...ico} />
              {submitting ? 'Memulai...' : `Mulai shift ${nextShift === 'pagi' ? 'Pagi' : 'Siang'}`}
            </button>
          </div>
        </section>
      )}

      {/* DAFTAR TRANSAKSI SELAMA SHIFT AKTIF */}
      <section style={reveal(2)} className={`${card} p-5 space-y-4`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-main)]">
              Transaksi Selama Shift Aktif
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isSessionOpen
                ? `${filteredTransactions.length} dari ${sessionTransactions.length} transaksi pada shift ${effectiveShift === 'siang' ? 'Siang' : 'Pagi'}`
                : 'Belum ada sesi shift aktif'}
            </p>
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
              title={
                isSessionOpen
                  ? 'Belum ada transaksi pada shift aktif ini'
                  : 'Sesi shift telah ditutup'
              }
              hint={
                isSessionOpen
                  ? 'Setiap transaksi yang Anda catat selama sesi berlangsung akan muncul di sini.'
                  : 'Mulai shift baru di atas atau keluar dari akun.'
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-xs text-[var(--text-muted)]">
                  <th className="py-2.5 font-medium">Waktu</th>
                  <th className="py-2.5 font-medium">Keterangan</th>
                  <th className="py-2.5 font-medium">Kategori</th>
                  <th className="py-2.5 font-medium">Shift</th>
                  <th className="py-2.5 font-medium">Metode</th>
                  <th className="py-2.5 font-medium">Status</th>
                  <th className="py-2.5 text-right font-medium">Nominal</th>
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
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-medium text-[var(--text-main)]">{trx.time || '-'} WIB</div>
                        <div className="text-xs text-[var(--text-muted)]">{trx.id}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-[var(--text-main)]">{trx.title}</div>
                        {trx.notes && (
                          <div className="text-xs text-[var(--text-muted)] line-clamp-1">{trx.notes}</div>
                        )}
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
                      <td className="py-3 pr-3 whitespace-nowrap text-xs">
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
                      <td
                        className={`py-3 text-right font-semibold whitespace-nowrap tabular-nums ${
                          isExp ? 'text-[var(--cash-out)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        {isExp ? '−' : '+'} {formatRupiah(trx.amount)}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-session-modal-title"
        >
          <div className={`${card} w-full max-w-md space-y-4 p-5 sm:p-6`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="close-session-modal-title" className="text-lg font-semibold text-[var(--text-main)]">
                  Konfirmasi Tutup Sesi
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Setelah ditutup, kamera HP yang terhubung akan diputus dan transaksi berikutnya akan masuk ke sesi shift baru.
                </p>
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

            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Shift aktif</span>
                <span className="font-semibold capitalize text-[var(--text-main)]">{effectiveShift}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Jumlah transaksi</span>
                <span className="font-semibold text-[var(--text-main)]">{stats.count} transaksi</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Total pemasukan</span>
                <span className="font-semibold text-[var(--cash-in)]">{formatRupiah(stats.masuk)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Total pengeluaran</span>
                <span className="font-semibold text-[var(--cash-out)]">{formatRupiah(stats.keluar)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border-default)] pt-1.5">
                <span className="font-medium text-[var(--text-main)]">Kas bersih sesi</span>
                <span className="font-bold text-[var(--text-main)]">{formatRupiah(stats.bersih)}</span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={handleCloseAndLogout}
                disabled={submitting}
                className={`${btnSecondary} w-full justify-center border-[var(--cash-out)] text-[var(--cash-out)] hover:bg-[var(--cash-out-light)]`}
              >
                <LogOut {...ico} />
                Tutup sesi & keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


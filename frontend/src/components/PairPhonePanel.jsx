import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Unplug,
} from 'lucide-react';
import { usePolling } from '../hooks/usePolling';
import {
  createPairingCode,
  disconnectPairedDevice,
  getPairingStatus,
  getRecentCaptures,
} from '../services/pairingApi';
import { btnPrimary, btnSecondary, card, ico, Notice } from '../lib/ui';

const AUTO_REFRESH_THRESHOLD_SEC = 1;
const MIN_REFRESH_GAP_MS = 3000;
const STATUS_POLL_INTERVAL_MS = 4000;

/**
 * Menghitung sisa detik dari timestamp ISO `expires_at` terhadap waktu sekarang.
 */
function calcRemainingSeconds(expiresAt) {
  if (!expiresAt) return 0;
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / 1000));
}

/**
 * Panel Pairing QR di halaman Catat Pendapatan (sisi PC karyawan).
 *
 * Alur data:
 * 1. Jika shift belum aktif (`!isShiftActive`), tidak memanggil API sama sekali.
 * 2. Jika shift aktif, memanggil `POST /pairing/codes` untuk mendapatkan `pair_url` & `expires_at`.
 * 3. Timer 1 detik menghitung mundur `expires_at`; saat sisa <= 30 detik, otomatis minta QR baru
 *    dengan jeda minimal 5 detik antar percobaan (`lastAttemptRef`) agar tidak membanjiri server.
 * 4. `usePolling` memanggil `GET /pairing/status` tiap 4 detik hanya saat tab terlihat.
 * 5. Jika `device != null`, QR disembunyikan, tampil notifikasi verifikasi + tombol "Putuskan HP".
 */
export default function PairPhonePanel({ isShiftActive = false, onCaptureReceived }) {
  // State kode QR aktif
  const [pairUrl, setPairUrl] = useState('');
  const [expiresAt, setExpiresAt] = useState(null);
  const [remainingSec, setRemainingSec] = useState(0);

  // State perangkat HP terhubung (null jika belum ada)
  const [device, setDevice] = useState(null);
  const [justConnectedNotice, setJustConnectedNotice] = useState(false);

  // State status UI: 'idle' | 'loading' | 'ready' | 'expired' | 'error'
  const [qrStatus, setQrStatus] = useState('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [disconnecting, setDisconnecting] = useState(false);

  // Penjaga agar auto-refresh QR tidak dipanggil lebih sering dari 5 detik
  const lastAttemptRef = useRef(0);
  const isFetchingCodeRef = useRef(false);
  // Simpan status perangkat sebelumnya untuk mendeteksi transisi baru terhubung
  const prevDeviceRef = useRef(null);
  const captureInitRef = useRef(false);
  const lastCaptureIdRef = useRef(null);

  const fetchNewQrCode = useCallback(async ({ force = false } = {}) => {
    if (!isShiftActive) return;

    const now = Date.now();
    if (!force && now - lastAttemptRef.current < MIN_REFRESH_GAP_MS) {
      return;
    }
    if (isFetchingCodeRef.current) return;

    lastAttemptRef.current = now;
    isFetchingCodeRef.current = true;
    setQrStatus((prev) => (prev === 'ready' ? prev : 'loading'));
    setErrorMessage('');

    try {
      const res = await createPairingCode();
      const data = res?.data ?? res;
      const nextUrl = data?.pair_url || data?.pairUrl || '';
      const nextExpiresAt = data?.expires_at || data?.expiresAt || null;

      if (!nextUrl || !nextExpiresAt) {
        throw new Error('Respons server tidak menyertakan pair_url atau expires_at.');
      }

      const secs = calcRemainingSeconds(nextExpiresAt);
      setPairUrl(nextUrl);
      setExpiresAt(nextExpiresAt);
      setRemainingSec(secs);
      setQrStatus(secs > 0 ? 'ready' : 'expired');
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal membuat kode QR pairing.');
      setQrStatus('error');
    } finally {
      isFetchingCodeRef.current = false;
    }
  }, [isShiftActive]);

  // Saat shift aktif, langsung buat QR pertama kali secara asinkron; jika shift nonaktif, bersihkan ref perangkat
  useEffect(() => {
    if (!isShiftActive) {
      prevDeviceRef.current = null;
      return undefined;
    }
    const id = setTimeout(() => {
      void fetchNewQrCode({ force: true });
    }, 0);
    return () => clearTimeout(id);
  }, [isShiftActive, fetchNewQrCode]);

  // Hitung mundur tiap 1 detik dari expires_at & auto-refresh saat sisa <= 30 detik
  useEffect(() => {
    if (!isShiftActive || device || !expiresAt) {
      return undefined;
    }

    const tick = () => {
      const secs = calcRemainingSeconds(expiresAt);
      setRemainingSec(secs);

      if (secs <= 0) {
        // Jangan pernah menampilkan QR yang sudah kedaluwarsa
        setQrStatus('expired');
      }

      if (secs <= AUTO_REFRESH_THRESHOLD_SEC) {
        void fetchNewQrCode({ force: false });
      }
    };

    tick();
    const intervalId = setInterval(tick, 1000);
    return () => clearInterval(intervalId);
  }, [isShiftActive, device, expiresAt, fetchNewQrCode]);

  // Polling status pairing tiap 4 detik (hanya saat tab terlihat & shift aktif)
  const pollPairingStatus = useCallback(async () => {
    if (!isShiftActive) return;

    const res = await getPairingStatus();
    const data = res?.data ?? res;
    const nextDevice = data?.device ?? null;

    // Deteksi HP baru saja terhubung agar karyawan memverifikasi perangkatnya
    if (!prevDeviceRef.current && nextDevice) {
      setJustConnectedNotice(true);
    } else if (!nextDevice) {
      setJustConnectedNotice(false);
    }

    // Jika sebelumnya terhubung lalu putus dari luar (mis. sesi berakhir), buat QR baru
    if (prevDeviceRef.current && !nextDevice) {
      void fetchNewQrCode({ force: false });
    }

    prevDeviceRef.current = nextDevice;
    setDevice(nextDevice);
  }, [isShiftActive, fetchNewQrCode]);

  usePolling(pollPairingStatus, STATUS_POLL_INTERVAL_MS, {
    enabled: isShiftActive,
    immediate: true,
  });

  // Polling foto terbaru dari HP saat perangkat terhubung agar langsung tampil di PC
  const pollRecentCaptures = useCallback(async () => {
    if (!isShiftActive || !device || typeof onCaptureReceived !== 'function') return;

    const res = await getRecentCaptures(1);
    const data = res?.data ?? res;
    const latest = Array.isArray(data?.captures) ? data.captures[0] : null;

    if (!captureInitRef.current) {
      captureInitRef.current = true;
      lastCaptureIdRef.current = latest?.id || null;
      return;
    }

    if (latest?.id && latest.id !== lastCaptureIdRef.current) {
      lastCaptureIdRef.current = latest.id;
      onCaptureReceived(latest);
    }
  }, [isShiftActive, device, onCaptureReceived]);

  usePolling(pollRecentCaptures, 3000, {
    enabled: Boolean(isShiftActive && device && onCaptureReceived),
    immediate: true,
  });

  const handleDisconnect = async () => {
    if (disconnecting) return;
    setDisconnecting(true);
    setErrorMessage('');
    try {
      await disconnectPairedDevice();
      prevDeviceRef.current = null;
      setDevice(null);
      setJustConnectedNotice(false);
      await fetchNewQrCode({ force: true });
    } catch (err) {
      setErrorMessage(err?.message || 'Gagal memutuskan sambungan HP.');
    } finally {
      setDisconnecting(false);
    }
  };

  const deviceLabel = device?.label || device?.name || device?.device_name || 'Perangkat HP';

  return (
    <section
      className={`${card} p-4 sm:p-5 space-y-4`}
      aria-label="Hubungkan kamera HP melalui QR"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-default)] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--royal-50)] text-[var(--royal-700)]">
            <Smartphone {...ico} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-main)]">
              Kamera HP (Pairing QR)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Scan QR dari HP untuk memfoto bukti langsung ke komputer ini
            </p>
          </div>
        </div>
        {isShiftActive && device && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cash-in-light)] px-2.5 py-1 text-xs font-semibold text-[var(--cash-in)]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Terhubung
          </span>
        )}
      </div>

      {/* Kasus 1: Shift belum dimulai */}
      {!isShiftActive && (
        <Notice kind="warning">
          <p className="font-semibold">Mulai shift dulu</p>
          <p className="mt-0.5 text-xs opacity-90">
            Pilih dan mulai shift kerja Anda sebelum menghubungkan kamera HP.
          </p>
        </Notice>
      )}

      {/* Kasus 2: HP sudah terhubung -> sembunyikan QR */}
      {isShiftActive && device && (
        <div className="space-y-3">
          {justConnectedNotice && (
            <Notice kind="warning">
              <p className="font-semibold">HP baru terhubung — mohon verifikasi</p>
              <p className="mt-0.5 text-xs opacity-90">
                Pastikan perangkat <strong>{deviceLabel}</strong> benar-benar milik Anda. Jika tidak dikenali, segera putuskan sambungan.
              </p>
            </Notice>
          )}

          <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--cash-in-light)] text-[var(--cash-in)]">
                <Smartphone className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text-main)] truncate">
                  HP terhubung: {deviceLabel}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Foto dari HP akan otomatis masuk ke sesi shift ini.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDisconnect}
              disabled={disconnecting}
              className={`${btnSecondary} shrink-0 border-[var(--cash-out)] text-[var(--cash-out)] hover:bg-[var(--cash-out-light)]`}
            >
              {disconnecting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Unplug {...ico} />
              )}
              {disconnecting ? 'Memutuskan...' : 'Putuskan HP'}
            </button>
          </div>

          {errorMessage && (
            <Notice kind="error">{errorMessage}</Notice>
          )}
        </div>
      )}

      {/* Kasus 3: Shift aktif dan belum ada HP terhubung -> tampilkan state QR */}
      {isShiftActive && !device && (
        <div className="flex flex-col items-center gap-3 text-center">
          {qrStatus === 'loading' && (
            <div className="flex h-[240px] w-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--text-muted)]">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--royal-600)]" aria-hidden="true" />
              <span className="text-xs font-medium">Membuat kode QR...</span>
            </div>
          )}

          {qrStatus === 'error' && (
            <div className="w-full space-y-3">
              <Notice kind="error">
                <p className="font-semibold">Gagal memuat QR</p>
                <p className="mt-0.5 text-xs">{errorMessage}</p>
              </Notice>
              <button
                type="button"
                onClick={() => fetchNewQrCode({ force: true })}
                className={btnPrimary}
              >
                <RefreshCw {...ico} />
                Coba lagi
              </button>
            </div>
          )}

          {qrStatus === 'expired' && (
            <div className="flex h-[240px] w-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--amber-500)] bg-[var(--amber-50)] p-4 text-[var(--amber-700)]">
              <AlertTriangle className="h-8 w-8" aria-hidden="true" />
              <p className="text-xs font-semibold">
                Kode QR sudah kedaluwarsa. Sedang membuat kode baru...
              </p>
              <button
                type="button"
                onClick={() => fetchNewQrCode({ force: true })}
                className={btnSecondary}
              >
                <RefreshCw {...ico} />
                Buat QR Baru
              </button>
            </div>
          )}

          {qrStatus === 'ready' && pairUrl && remainingSec > 0 && (
            <>
              <div className="rounded-2xl border border-[var(--border-default)] bg-white p-3 shadow-xs">
                <QRCodeSVG value={pairUrl} size={240} level="M" marginSize={4} />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-3 py-1 font-medium text-[var(--text-main)] tabular-nums">
                  <QrCode className="h-3.5 w-3.5 text-[var(--royal-600)]" aria-hidden="true" />
                  QR berlaku {remainingSec} detik
                </span>
                <button
                  type="button"
                  onClick={() => fetchNewQrCode({ force: true })}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[var(--royal-700)] hover:underline"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Perbarui QR
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}


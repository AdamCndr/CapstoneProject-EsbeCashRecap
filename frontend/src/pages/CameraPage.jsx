import { useCallback, useId, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { usePolling } from '../hooks/usePolling';
import {
  clearCameraAuth,
  getCameraMe,
  getCameraSession,
  getCameraToken,
  uploadCapture,
} from '../services/pairingApi';
import { compressImageForUpload } from '../utils/compressImage';
import { btnPrimary, card, Notice } from '../lib/ui';

const CAMERA_ME_POLL_MS = 15000;

/**
 * Halaman /kamera (sisi HP setelah pairing berhasil).
 *
 * Fitur utama:
 * - Layout satu kolom & tombol besar agar nyaman dioperasikan dengan satu tangan.
 * - Menyegarkan info koneksi (`GET /camera/me`) tiap 15 detik saat tab terlihat.
 * - Menangani 401 `CAMERA_SESSION_ENDED` (hapus token + minta scan QR baru)
 *   dan 409 `PC_NOT_ACTIVE` (tampilkan peringatan PC karyawan tidak aktif).
 * - Mengompres foto di browser (sisi terpanjang 1600 px, JPEG 0.8) sebelum upload ke `POST /captures`.
 */
export default function CameraPage() {
  const inputId = useId();
  const fileInputRef = useRef(null);

  const hasToken = Boolean(getCameraToken());
  const cachedSession = getCameraSession();

  const [sessionInfo, setSessionInfo] = useState({
    employeeName: cachedSession?.employeeName || 'Karyawan',
    shift: cachedSession?.shift || '-',
  });

  // Status sesi kamera: 'active' | 'session_ended' | 'pc_inactive'
  const [connectionState, setConnectionState] = useState('active');

  // Status upload foto: 'idle' | 'compressing' | 'uploading' | 'success' | 'error'
  const [uploadState, setUploadState] = useState('idle');
  const [uploadError, setUploadError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');

  // Simpan file hasil kompresi terakhir di state agar tombol "Coba lagi" bisa mengirim ulang
  const [lastCompressedFile, setLastCompressedFile] = useState(null);

  const handleApiError = useCallback((err) => {
    if (err?.status === 401 && err?.code === 'CAMERA_SESSION_ENDED') {
      clearCameraAuth();
      setConnectionState('session_ended');
      return true;
    }
    if (err?.status === 409 && err?.code === 'PC_NOT_ACTIVE') {
      setConnectionState('pc_inactive');
      return true;
    }
    return false;
  }, []);

  // Segarkan info karyawan & shift tiap 15 detik saat tab terlihat
  const refreshCameraMe = useCallback(async () => {
    try {
      const res = await getCameraMe();
      const data = res?.data ?? res;
      const employeeName =
        data?.employee_name ||
        data?.employee?.name ||
        data?.employee?.full_name ||
        data?.name ||
        'Karyawan';
      const shift = data?.shift || data?.shift_name || '-';

      setSessionInfo({ employeeName, shift });
      setConnectionState('active');
    } catch (err) {
      handleApiError(err);
    }
  }, [handleApiError]);

  usePolling(refreshCameraMe, CAMERA_ME_POLL_MS, {
    enabled: hasToken && connectionState !== 'session_ended',
    immediate: true,
  });

  // Jika belum ada camera_token di localStorage (bukan karena sesi baru saja berakhir), arahkan ke /pair-info
  if (!hasToken && connectionState !== 'session_ended') {
    return <Navigate to="/pair-info" replace />;
  }

  const sendCompressedFile = async (compressedFile) => {
    setUploadState('uploading');
    setUploadError('');
    try {
      await uploadCapture(compressedFile);
      setUploadState('success');
      setConnectionState('active');
    } catch (err) {
      const handled = handleApiError(err);
      setUploadState('error');
      if (handled && err?.code === 'PC_NOT_ACTIVE') {
        setUploadError('PC karyawan tidak aktif. Pastikan halaman Catat Pendapatan terbuka di PC.');
      } else if (handled && err?.code === 'CAMERA_SESSION_ENDED') {
        setUploadError('Shift berakhir atau HP diputus. Scan QR baru.');
      } else {
        setUploadError(err?.message || 'Gagal mengunggah foto. Silakan coba lagi.');
      }
    }
  };

  const handleFileChange = async (event) => {
    const rawFile = event.target.files?.[0];
    // Reset nilai input agar user bisa memilih/memfoto ulang file yang sama
    event.target.value = '';
    if (!rawFile) return;

    setUploadState('compressing');
    setUploadError('');

    try {
      const compressedFile = await compressImageForUpload(rawFile, {
        maxSide: 1600,
        quality: 0.8,
      });
      setLastCompressedFile(compressedFile);

      // Perbarui pratinjau foto terakhir
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(compressedFile);
      });

      await sendCompressedFile(compressedFile);
    } catch (err) {
      setUploadState('error');
      setUploadError(err?.message || 'Gagal memproses gambar sebelum unggah.');
    }
  };

  const handleRetryUpload = () => {
    if (!lastCompressedFile) return;
    void sendCompressedFile(lastCompressedFile);
  };

  const isBusy = uploadState === 'compressing' || uploadState === 'uploading';
  const isSessionEnded = connectionState === 'session_ended';

  return (
    <main className="min-h-dvh bg-[var(--surface-app)] text-[var(--text-main)]">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between gap-5 p-4 pb-8">
        {/* Bagian Atas: Info Koneksi & Status */}
        <header className="space-y-3 pt-2">
          <div className={`${card} p-4`}>
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Kamera Esbe Cash Recap
            </p>
            <h1 className="mt-1 text-base font-semibold text-[var(--text-main)]">
              Terhubung ke: {sessionInfo.employeeName} Shift {sessionInfo.shift}
            </h1>
          </div>

          {isSessionEnded && (
            <Notice kind="error">
              <p className="font-semibold">Sesi Kamera Berakhir</p>
              <p className="mt-0.5 text-xs">
                Shift berakhir atau HP diputus. Scan QR baru.
              </p>
            </Notice>
          )}

          {connectionState === 'pc_inactive' && (
            <Notice kind="warning">
              <div className="flex items-start gap-2">
                <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">PC karyawan tidak aktif</p>
                  <p className="mt-0.5 text-xs opacity-90">
                    Pastikan komputer kasir masih menyala dan membuka halaman Catat Pendapatan.
                  </p>
                </div>
              </div>
            </Notice>
          )}
        </header>

        {/* Bagian Tengah: Pratinjau & Feedback Upload */}
        <section className="flex flex-1 flex-col items-center justify-center gap-4">
          {previewUrl ? (
            <div className={`${card} w-full overflow-hidden p-3 space-y-3`}>
              <img
                src={previewUrl}
                alt="Pratinjau foto bukti terakhir"
                className="max-h-72 w-full rounded-xl object-contain bg-[var(--surface-muted)]"
              />

              {uploadState === 'compressing' && (
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-[var(--royal-700)]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Mengompres foto...
                </div>
              )}

              {uploadState === 'uploading' && (
                <div className="flex items-center justify-center gap-2 text-sm font-medium text-[var(--royal-700)]">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Mengunggah foto bukti...
                </div>
              )}

              {uploadState === 'success' && (
                <Notice kind="success">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Terkirim ke komputer kasir
                  </div>
                </Notice>
              )}

              {uploadState === 'error' && (
                <div className="space-y-2">
                  <Notice kind="error">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="text-xs">{uploadError}</span>
                    </div>
                  </Notice>
                  {!isSessionEnded && lastCompressedFile && (
                    <button
                      type="button"
                      onClick={handleRetryUpload}
                      className={`${btnPrimary} h-12 w-full text-base`}
                    >
                      <RefreshCw className="h-5 w-5" aria-hidden="true" />
                      Coba lagi
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className={`${card} w-full p-6 text-center space-y-2`}>
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--royal-50)] text-[var(--royal-700)]">
                <Camera className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[var(--text-main)]">
                Siap memfoto bukti transaksi
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Tekan tombol besar di bawah untuk membuka kamera belakang HP Anda.
              </p>
            </div>
          )}
        </section>

        {/* Bagian Bawah: Tombol Besar Nyaman Satu Tangan */}
        <footer className="pt-2">
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isBusy || isSessionEnded}
            onChange={handleFileChange}
            className="sr-only"
          />
          <label
            htmlFor={isBusy || isSessionEnded ? undefined : inputId}
            aria-disabled={isBusy || isSessionEnded}
            className={`flex h-16 w-full items-center justify-center gap-3 rounded-2xl px-6 text-lg font-semibold shadow-[var(--shadow-royal-hero)] transition active:scale-[0.98] ${
              isBusy || isSessionEnded
                ? 'cursor-not-allowed bg-[var(--border-strong)] text-[var(--text-muted)] opacity-70'
                : 'cursor-pointer bg-[var(--royal-700)] text-[var(--text-inverse)] hover:bg-[var(--royal-800)]'
            }`}
          >
            {isBusy ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-6 w-6" aria-hidden="true" />
            )}
            {uploadState === 'compressing'
              ? 'Memproses foto...'
              : uploadState === 'uploading'
                ? 'Mengunggah...'
                : 'Foto Bukti'}
          </label>
        </footer>
      </div>
    </main>
  );
}


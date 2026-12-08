import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2, QrCode } from 'lucide-react';
import {
  claimPairingCode,
  setCameraSession,
  setCameraToken,
} from '../services/pairingApi';
import { card } from '../lib/ui';

/**
 * Halaman /pair (dibuka di browser HP setelah scan QR dari layar PC).
 *
 * Alur data:
 * 1. Membaca token sekali pakai dari `window.location.hash` (menghapus karakter '#').
 * 2. Langsung menghapus hash dari address bar via `history.replaceState` agar token
 *    tidak tersimpan di riwayat browser atau bocor lewat Referer header.
 * 3. Menggunakan `useRef` sebagai penjaga agar `POST /pairing/claim` tidak terpanggil
 *    dua kali pada React StrictMode (karena token hanya berlaku satu kali).
 * 4. Jika sukses: simpan `camera_token` + info karyawan/shift ke localStorage, lalu
 *    arahkan ke `/kamera` dengan `{ replace: true }`.
 */
export default function PairPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('connecting'); // 'connecting' | 'error'
  const [errorMessage, setErrorMessage] = useState('');

  // Penjaga StrictMode: ref bertahan di antara double-mount development React
  const hasClaimedRef = useRef(false);

  useEffect(() => {
    if (hasClaimedRef.current) return;
    hasClaimedRef.current = true;

    // Ambil token dari fragment URL (#token) dan langsung bersihkan address bar
    const rawHash = window.location.hash || '';
    const token = rawHash.replace(/^#/, '').trim();

    if (rawHash) {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    }

    const runClaim = async () => {
      if (!token) {
        setStatus('error');
        setErrorMessage('QR tidak berlaku. Scan ulang QR dari layar PC.');
        return;
      }

      try {
        const res = await claimPairingCode(token);
        const data = res?.data ?? res;
        const cameraToken = data?.camera_token || data?.cameraToken;

        if (!cameraToken) {
          throw new Error('Token kamera tidak ditemukan pada respons server.');
        }

        setCameraToken(cameraToken);
        setCameraSession({
          employeeName:
            data?.employee_name ||
            data?.employee?.name ||
            data?.employee?.full_name ||
            data?.name ||
            'Karyawan',
          shift: data?.shift || data?.shift_name || '-',
        });

        navigate('/kamera', { replace: true });
      } catch {
        // Pesan ramah sesuai spesifikasi (token kedaluwarsa / sudah dipakai / salah)
        setStatus('error');
        setErrorMessage('QR tidak berlaku. Scan ulang QR dari layar PC.');
      }
    };

    void runClaim();
  }, [navigate]);

  return (
    <main className="min-h-dvh bg-[var(--surface-app)] text-[var(--text-main)] flex items-center justify-center p-4">
      <div className={`${card} w-full max-w-sm p-6 text-center space-y-4`}>
        {status === 'connecting' ? (
          <>
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--royal-50)] text-[var(--royal-700)]">
              <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-[var(--text-main)]">
                Menghubungkan...
              </h1>
              <p className="text-sm text-[var(--text-muted)]">
                Sedang memverifikasi kode QR dengan komputer kasir.
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--cash-out-light)] text-[var(--cash-out)]">
              <AlertCircle className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-[var(--text-main)]">
                Gagal Menghubungkan
              </h1>
              <p className="text-sm text-[var(--text-muted)]">
                {errorMessage || 'QR tidak berlaku. Scan ulang QR dari layar PC.'}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-muted)] flex items-center justify-center gap-2">
              <QrCode className="h-4 w-4 shrink-0 text-[var(--royal-600)]" aria-hidden="true" />
              <span>Buka kamera HP lalu scan ulang QR terbaru di layar PC.</span>
            </div>
          </>
        )}
      </div>
    </main>
  );
}


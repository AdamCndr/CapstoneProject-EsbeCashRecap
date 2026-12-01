import { QrCode, Smartphone } from 'lucide-react';
import { card } from '../lib/ui';

/**
 * Halaman /pair-info
 * Ditampilkan saat pengguna membuka /kamera di HP tanpa memiliki camera_token yang aktif.
 */
export default function PairInfoPage() {
  return (
    <main className="min-h-dvh bg-[var(--surface-app)] text-[var(--text-main)] flex items-center justify-center p-4">
      <div className={`${card} w-full max-w-sm p-6 text-center space-y-4`}>
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--royal-50)] text-[var(--royal-700)]">
          <QrCode className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold text-[var(--text-main)]">
            Scan QR dari PC
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            HP ini belum terhubung ke komputer kasir. Buka menu{' '}
            <strong>Catat Transaksi</strong> di PC, mulai shift, lalu scan kode QR
            menggunakan kamera HP Anda.
          </p>
        </div>

        <div className="flex items-center justify-center gap-2 rounded-xl bg-[var(--surface-muted)] p-3 text-xs text-[var(--text-muted)]">
          <Smartphone className="h-4 w-4 shrink-0 text-[var(--royal-600)]" aria-hidden="true" />
          <span>Setelah QR dipindai, halaman kamera akan terbuka otomatis.</span>
        </div>
      </div>
    </main>
  );
}


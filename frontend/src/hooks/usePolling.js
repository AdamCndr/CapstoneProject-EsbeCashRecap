import { useEffect, useRef } from 'react';

/**
 * Custom hook untuk menjalankan fungsi polling secara berkala HANYA saat tab browser terlihat.
 * Menggunakan Page Visibility API agar hemat baterai, bandwidth, dan tidak membebani server
 * ketika karyawan atau HP berpindah tab / mengunci layar.
 *
 * @param {() => (void | Promise<void>)} callback - Fungsi yang dipanggil setiap interval
 * @param {number} intervalMs - Jeda antar panggilan dalam milidetik (contoh: 4000)
 * @param {object} [options]
 * @param {boolean} [options.enabled=true] - Aktifkan/nonaktifkan polling
 * @param {boolean} [options.immediate=true] - Jalankan langsung saat mount/aktif
 */
export function usePolling(callback, intervalMs, options = {}) {
  const { enabled = true, immediate = true } = options;

  // Simpan callback terbaru di ref agar perubahan fungsi tidak memicu reset interval
  const callbackRef = useRef(callback);
  // Penjaga agar request berikutnya tidak menumpuk jika request sebelumnya belum selesai
  const inFlightRef = useRef(false);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || !intervalMs || intervalMs <= 0) {
      return undefined;
    }

    let timerId = null;

    const execute = async () => {
      // Jangan jalankan jika tab sedang tersembunyi atau request sebelumnya masih berjalan
      if (document.visibilityState !== 'visible' || inFlightRef.current) {
        return;
      }
      inFlightRef.current = true;
      try {
        await callbackRef.current();
      } catch (err) {
        // Error ditangani di dalam callback masing-masing; log ringan untuk debugging
        console.error('[usePolling] gagal menjalankan callback:', err);
      } finally {
        inFlightRef.current = false;
      }
    };

    const startTimer = () => {
      if (timerId !== null) return;
      timerId = setInterval(() => {
        void execute();
      }, intervalMs);
    };

    const stopTimer = () => {
      if (timerId !== null) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        // Saat tab kembali aktif, langsung segarkan data lalu mulai ulang interval
        void execute();
        startTimer();
      } else {
        // Hentikan interval saat tab disembunyikan
        stopTimer();
      }
    };

    // Mulai hanya jika saat ini tab dalam kondisi terlihat
    if (document.visibilityState === 'visible') {
      if (immediate) {
        void execute();
      }
      startTimer();
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Cleanup wajib saat unmount atau dependency berubah
    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, intervalMs, immediate]);
}


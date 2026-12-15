import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  RefreshCw,
  SwitchCamera,
  Upload,
  WifiOff,
  Zap,
  ZapOff,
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
import { btnPrimary, Notice } from '../lib/ui';
import GridSpinner from '../components/GridSpinner';

const CAMERA_ME_POLL_MS = 15000;
const MAX_SIDE_PX = 1600;
const JPEG_QUALITY = 0.8;
const GRID_KEY = 'camera_grid_on';
const RATIO = 3 / 4; // rasio foto dikunci 3:4

const sideBtn = (active) =>
  `flex h-12 w-12 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40 ${active ? 'bg-yellow-400 text-black' : 'bg-white/15 text-white'
  }`;
const shutterRing =
  'flex h-[76px] w-[76px] items-center justify-center rounded-full border-4 border-white p-1 transition active:scale-95';
const shutterCore =
  'flex h-full w-full items-center justify-center rounded-full bg-white text-xl font-semibold text-black';
const darkSecondaryBtn =
  'flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl bg-white/15 text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-50';

/** Ikon grid 3x3 seperti garis bantu kamera (tanpa bingkai luar) */
function GridIcon({ className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </svg>
  );
}

/** Kotak terbesar berrasio r yang muat di dalam w×h */
function fitRatio(w, h, r) {
  if (!r) return { w, h };
  return w / h > r ? { w: h * r, h } : { w, h: w / r };
}

function detectMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
    return navigator.userAgentData.mobile;
  }
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

function describeCameraError(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser, lalu tekan Coba Lagi.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Kamera tidak ditemukan di perangkat ini. Gunakan tombol pilih file.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi tersebut lalu tekan Coba Lagi.';
    default:
      return 'Kamera tidak dapat dibuka. Tekan Coba Lagi atau gunakan tombol pilih file.';
  }
}

/**
 * Ambil frame dengan crop yang sama persis dengan viewfinder
 * (object-cover), lalu crop lagi ke rasio 3:4.
 */
function captureVideoFrameAsFile(videoEl, ratio = RATIO) {
  const { videoWidth: vw, videoHeight: vh, clientWidth: cw, clientHeight: ch } = videoEl;
  if (!vw || !vh) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
  }

  const viewAspect = cw && ch ? cw / ch : vw / vh;
  let sw = vw;
  let sh = vh;
  if (vw / vh > viewAspect) sw = vh * viewAspect;
  else sh = vw / viewAspect;
  const fit = fitRatio(sw, sh, ratio);
  sw = fit.w;
  sh = fit.h;
  const sx = (vw - sw) / 2;
  const sy = (vh - sh) / 2;

  const scale = Math.min(1, MAX_SIDE_PX / Math.max(sw, sh));
  const tw = Math.max(1, Math.round(sw * scale));
  const th = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung Canvas.');
  ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, tw, th);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengambil gambar dari kamera.'));
          return;
        }
        resolve(
          new File([blob], `bukti-${Date.now()}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now(),
          })
        );
      },
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}

/** Object URL dengan revoke otomatis saat diganti / unmount */
function useObjectUrl() {
  const ref = useRef('');
  const [url, setUrl] = useState('');
  const setFile = useCallback((file) => {
    if (ref.current) URL.revokeObjectURL(ref.current);
    ref.current = file ? URL.createObjectURL(file) : '';
    setUrl(ref.current);
  }, []);
  useEffect(
    () => () => {
      if (ref.current) URL.revokeObjectURL(ref.current);
    },
    []
  );
  return [url, setFile];
}

/**
 * Halaman /kamera (sisi HP setelah pairing, atau /preview-kamera saat previewMode=true).
 */
export default function CameraPage({ previewMode = false }) {
  const inputId = useId();
  const videoRef = useRef(null);
  const viewRef = useRef(null);
  const streamRef = useRef(null);
  const uploadingRef = useRef(false);

  const [isMobile] = useState(detectMobileDevice);
  const hasToken = Boolean(getCameraToken());

  const [sessionInfo, setSessionInfo] = useState(() => {
    const cached = getCameraSession();
    return {
      employeeName: cached?.employeeName || (previewMode ? 'Karyawan Demo' : 'Karyawan'),
      shift: cached?.shift || (previewMode ? 'pagi' : '-'),
    };
  });

  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [connectionState, setConnectionState] = useState('active');

  // Pengaturan kamera
  const [flashOn, setFlashOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [flashNote, setFlashNote] = useState(false);
  const [gridOn, setGridOn] = useState(() => {
    try {
      return localStorage.getItem(GRID_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [viewSize, setViewSize] = useState({ w: 0, h: 0 });
  const frame = fitRatio(viewSize.w, viewSize.h, RATIO);

  // Upload
  const [uploadState, setUploadState] = useState('idle');
  const [uploadError, setUploadError] = useState('');
  const [previewUrl, showPreview] = useObjectUrl();
  const [thumbUrl, setThumb] = useObjectUrl();
  const [lastCompressedFile, setLastCompressedFile] = useState(null);
  const [sentCount, setSentCount] = useState(0);

  const isSessionEnded = connectionState === 'session_ended';
  const hasPreview = Boolean(previewUrl);
  const isBusy = uploadState === 'compressing' || uploadState === 'uploading';

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GRID_KEY, gridOn ? '1' : '0');
    } catch {
      /* abaikan */
    }
  }, [gridOn]);

  // Ukur viewfinder untuk bingkai crop
  useEffect(() => {
    const el = viewRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) =>
      setViewSize({ w: e.contentRect.width, h: e.contentRect.height })
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Buka kamera
  useEffect(() => {
    if (!previewMode && !hasToken) return undefined;
    if (isSessionEnded || hasPreview) {
      stopCameraStream();
      return undefined;
    }

    let cancelled = false;

    const openCamera = async () => {
      setCameraReady(false);
      setCameraError('');
      setTorchSupported(false);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Browser tidak mendukung akses kamera langsung. Gunakan tombol pilih file.');
        return;
      }

      stopCameraStream();

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(isMobile ? { facingMode: { ideal: facingMode } } : {}),
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track) {
          track.onended = () => {
            if (cancelled) return;
            setCameraReady(false);
            setCameraError('Kamera terputus. Tekan Coba Lagi.');
          };
          const caps = track.getCapabilities?.() ?? {};
          setTorchSupported(Boolean(caps.torch));
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          if (!cancelled) setCameraReady(true);
        }
      } catch (err) {
        if (cancelled || err?.name === 'AbortError') return;
        setCameraError(describeCameraError(err));
      }
    };

    void openCamera();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [previewMode, hasToken, isSessionEnded, hasPreview, isMobile, facingMode, cameraAttempt, stopCameraStream]);

  // Terapkan flash (torch)
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!cameraReady || !torchSupported || !track) return;
    track.applyConstraints({ advanced: [{ torch: flashOn }] }).catch(() => { });
  }, [cameraReady, torchSupported, flashOn]);

  // Stream sering mati saat di-background (iOS) -> buka ulang saat kembali
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || hasPreview || isSessionEnded) return;
      const track = streamRef.current?.getVideoTracks()[0];
      if (!track || track.readyState !== 'live') setCameraAttempt((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [hasPreview, isSessionEnded]);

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
    enabled: !previewMode && hasToken && !isSessionEnded,
    immediate: true,
  });

  if (!previewMode && !hasToken && !isSessionEnded) {
    return <Navigate to="/pair-info" replace />;
  }

  const sendCompressedFile = async (file) => {
    if (uploadingRef.current) return;
    uploadingRef.current = true;
    setUploadState('uploading');
    setUploadError('');
    try {
      if (previewMode) {
        await new Promise((resolve) => setTimeout(resolve, 800));
      } else {
        await uploadCapture(file);
        setConnectionState('active');
      }
      setUploadState('success');
      setThumb(file);
      setSentCount((c) => c + 1);
    } catch (err) {
      const handled = handleApiError(err);
      setUploadState('error');
      if (handled && err?.code === 'PC_NOT_ACTIVE') {
        setUploadError('PC karyawan tidak aktif. Pastikan halaman Catat Pendapatan Tunai terbuka di PC.');
      } else if (handled && err?.code === 'CAMERA_SESSION_ENDED') {
        setUploadError('Shift berakhir atau HP diputus. Scan QR baru.');
      } else {
        setUploadError(err?.message || 'Gagal mengunggah foto. Silakan coba lagi.');
      }
    } finally {
      uploadingRef.current = false;
    }
  };

  const prepareFile = async (produce) => {
    setUploadState('compressing');
    setUploadError('');
    try {
      const file = await produce();
      setLastCompressedFile(file);
      showPreview(file);
      setUploadState('confirm');
    } catch (err) {
      setUploadState('error');
      setUploadError(err?.message || 'Gagal memproses foto.');
    }
  };

  const doCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    void prepareFile(() => captureVideoFrameAsFile(video, RATIO));
  };

  const handleShutter = () => {
    if (!cameraReady || isBusy) return;
    doCapture();
  };

  const handleFlash = async () => {
    if (torchSupported) {
      setFlashOn((v) => !v);
      return;
    }
    // Capabilities bisa tidak akurat (mis. iOS): coba terapkan langsung, cek hasilnya
    const track = streamRef.current?.getVideoTracks()[0];
    try {
      await track?.applyConstraints({ advanced: [{ torch: true }] });
      if (track?.getSettings?.().torch) {
        setTorchSupported(true);
        setFlashOn(true);
        return;
      }
    } catch {
      /* tidak didukung */
    }
    setFlashNote(true);
    setTimeout(() => setFlashNote(false), 2500);
  };

  const handleFileChange = (event) => {
    const rawFile = event.target.files?.[0];
    event.target.value = '';
    if (!rawFile) return;
    void prepareFile(() =>
      compressImageForUpload(rawFile, { maxSide: MAX_SIDE_PX, quality: JPEG_QUALITY })
    );
  };

  const handleConfirmUpload = () => {
    if (lastCompressedFile) void sendCompressedFile(lastCompressedFile);
  };

  const handleRetake = () => {
    showPreview(null);
    setLastCompressedFile(null);
    setUploadState('idle');
    setUploadError('');
  };

  const captureFailed = uploadState === 'error' && !hasPreview;

  return (
    <main className="h-dvh bg-black text-white">
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col gap-3 p-3 pb-5">
        {/* Info + notifikasi */}
        <header className="space-y-2">
          <p className="truncate text-center text-xs font-medium text-white/70">
            Terhubung ke: {sessionInfo.employeeName} · Shift {sessionInfo.shift}
          </p>

          <div role="status" aria-live="polite" className="space-y-2">
            {isSessionEnded && (
              <Notice kind="error">
                <p className="font-semibold">Sesi Kamera Berakhir</p>
                <p className="mt-0.5 text-xs">Shift berakhir atau HP diputus. Scan QR baru.</p>
              </Notice>
            )}

            {!isSessionEnded && !isOnline && (
              <Notice kind="warning">
                <div className="flex items-center gap-2">
                  <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <p className="text-xs font-semibold">Tidak ada koneksi internet</p>
                </div>
              </Notice>
            )}

            {connectionState === 'pc_inactive' && (
              <Notice kind="warning">
                <div className="flex items-start gap-2">
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">PC karyawan tidak aktif</p>
                    <p className="mt-0.5 text-xs opacity-90">
                      Pastikan komputer kasir masih menyala dan membuka halaman Catat Pendapatan Tunai.
                    </p>
                  </div>
                </div>
              </Notice>
            )}

            {captureFailed && (
              <Notice kind="error">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs">{uploadError}</span>
                </div>
              </Notice>
            )}
          </div>
        </header>

        {/* Viewfinder / Pratinjau */}
        <section ref={viewRef} className="flex min-h-0 flex-1 items-center justify-center">
          <div
            className="relative overflow-hidden rounded-3xl bg-neutral-900"
            style={viewSize.w > 0 ? { width: frame.w, height: frame.h } : { width: '100%', height: '100%' }}
          >
            {hasPreview ? (
              <>
                <img
                  src={previewUrl}
                  alt="Pratinjau foto bukti"
                  className="absolute inset-0 h-full w-full object-contain"
                />
                <div role="status" aria-live="polite" className="absolute inset-x-3 bottom-3 space-y-2">
                  {uploadState === 'confirm' && (
                    <p className="rounded-full bg-black/60 px-3 py-1.5 text-center text-xs font-medium backdrop-blur">
                      Pastikan foto bukti terlihat jelas sebelum dikirim.
                    </p>
                  )}
                  {(uploadState === 'compressing' || uploadState === 'uploading') && (
                    <div className="flex justify-center rounded-full bg-black/60 py-2 backdrop-blur">
                      <GridSpinner
                        size="sm"
                        label={uploadState === 'compressing' ? 'Mengompres foto' : 'Mengunggah foto bukti'}
                      />
                    </div>
                  )}
                  {uploadState === 'success' && (
                    <Notice kind="success">
                      <div className="flex items-center gap-2 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {previewMode ? 'Simulasi berhasil (mode pratinjau)' : 'Terkirim ke komputer kasir'}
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
                          onClick={handleConfirmUpload}
                          disabled={!isOnline}
                          className={`${btnPrimary} h-12 w-full text-base disabled:opacity-70`}
                        >
                          <RefreshCw className="h-5 w-5" aria-hidden="true" />
                          Coba lagi
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : isSessionEnded ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
                <Camera className="h-10 w-10 text-white/50" aria-hidden="true" />
                <p className="text-sm font-medium text-white/60">Kamera dinonaktifkan</p>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="absolute inset-0 h-full w-full object-cover"
                />

                {/* Grid garis bantu (tanpa outline) */}
                {cameraReady && gridOn && (
                  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
                  </div>
                )}

                {flashNote && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
                    <p className="rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium backdrop-blur">
                      Flash tidak didukung di browser atau kamera ini.
                    </p>
                  </div>
                )}

                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/70">
                    <GridSpinner size="sm" label="Membuka kamera" />
                  </div>
                )}
                {cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 p-5 text-center">
                    <Camera className="h-8 w-8 text-white/70" aria-hidden="true" />
                    <p className="text-xs leading-relaxed text-white/90">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => setCameraAttempt((n) => n + 1)}
                      className="inline-flex h-9 items-center gap-2 rounded-xl bg-white/15 px-4 text-xs font-semibold active:scale-[0.98]"
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Coba Lagi
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Kontrol bawah */}
        <footer>
          <input
            id={inputId}
            type="file"
            accept="image/*"
            capture="environment"
            disabled={isBusy || isSessionEnded}
            onChange={handleFileChange}
            className="sr-only"
          />

          {isSessionEnded && !hasPreview ? (
            <Link to="/pair-info" replace className={`${btnPrimary} h-14 w-full rounded-2xl text-base`}>
              <Camera className="h-5 w-5" aria-hidden="true" />
              Scan QR Baru
            </Link>
          ) : hasPreview ? (
            uploadState === 'success' ? (
              <button
                type="button"
                onClick={handleRetake}
                className={`${btnPrimary} h-14 w-full rounded-2xl text-base`}
              >
                <Camera className="h-5 w-5" aria-hidden="true" />
                Foto Lagi
              </button>
            ) : (
              <div className="flex gap-2.5">
                <button type="button" onClick={handleRetake} disabled={isBusy} className={darkSecondaryBtn}>
                  <Camera className="h-5 w-5" aria-hidden="true" />
                  Foto Ulang
                </button>
                {(uploadState === 'confirm' || uploadState === 'uploading') && (
                  <button
                    type="button"
                    onClick={handleConfirmUpload}
                    disabled={isBusy || !isOnline}
                    className={`${btnPrimary} h-14 flex-1 rounded-2xl text-base disabled:opacity-70`}
                  >
                    {uploadState === 'uploading' ? (
                      <GridSpinner size="sm" label="Mengirim" />
                    ) : (
                      <>
                        <Upload className="h-5 w-5" aria-hidden="true" />
                        Kirim Bukti
                      </>
                    )}
                  </button>
                )}
              </div>
            )
          ) : (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              {/* Kiri: thumbnail foto terakhir + tombol grid (dekat shutter) */}
              <div className="flex items-center justify-between">
                {thumbUrl ? (
                  <div className="relative h-12 w-12">
                    <img
                      src={thumbUrl}
                      alt="Foto terakhir yang terkirim"
                      className="h-12 w-12 rounded-xl border border-white/30 object-cover"
                    />
                    <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-yellow-400 px-1 text-[10px] font-bold text-black">
                      {sentCount}
                    </span>
                  </div>
                ) : (
                  <div className="h-12 w-12" />
                )}
                <button
                  type="button"
                  onClick={() => setGridOn((v) => !v)}
                  disabled={!cameraReady}
                  aria-pressed={gridOn}
                  aria-label={gridOn ? 'Matikan grid' : 'Nyalakan grid'}
                  className={sideBtn(gridOn)}
                >
                  <GridIcon className="h-6 w-6" />
                </button>
              </div>

              {/* Tengah: shutter */}
              <div className="flex justify-center">
                {cameraReady ? (
                  <button
                    type="button"
                    onClick={handleShutter}
                    disabled={isBusy}
                    aria-label="Ambil foto bukti"
                    className={`${shutterRing} disabled:opacity-50`}
                  >
                    <span className={shutterCore}>
                      {isBusy ? <GridSpinner size="sm" label="Memproses" /> : null}
                    </span>
                  </button>
                ) : cameraError ? (
                  <label
                    htmlFor={isBusy ? undefined : inputId}
                    aria-label="Pilih atau ambil foto bukti dari file"
                    className={`${shutterRing} cursor-pointer`}
                  >
                    <span className={shutterCore}>
                      {isBusy ? <GridSpinner size="sm" label="Memproses" /> : <Upload className="h-7 w-7" />}
                    </span>
                  </label>
                ) : (
                  <button type="button" disabled aria-label="Kamera belum siap" className={`${shutterRing} opacity-40`}>
                    <span className={shutterCore} />
                  </button>
                )}
              </div>

              {/* Kanan: tombol flash (dekat shutter) + ganti kamera (mobile) */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleFlash}
                  disabled={!cameraReady}
                  aria-pressed={flashOn && torchSupported}
                  aria-label={flashOn && torchSupported ? 'Matikan flash' : 'Nyalakan flash'}
                  className={`${sideBtn(flashOn && torchSupported)} ${torchSupported ? '' : 'opacity-60'}`}
                >
                  {flashOn && torchSupported ? <Zap className="h-6 w-6" /> : <ZapOff className="h-6 w-6" />}
                </button>
                {isMobile ? (
                  <button
                    type="button"
                    onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                    disabled={isBusy}
                    aria-label={`Ganti ke kamera ${facingMode === 'environment' ? 'depan' : 'belakang'}`}
                    className={sideBtn(false)}
                  >
                    <SwitchCamera className="h-6 w-6" aria-hidden="true" />
                  </button>
                ) : (
                  <div className="h-12 w-12" />
                )}
              </div>
            </div>
          )}
        </footer>
      </div>
    </main>
  );
}
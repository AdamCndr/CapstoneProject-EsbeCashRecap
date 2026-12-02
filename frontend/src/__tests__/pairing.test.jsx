import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PairPhonePanel from '../components/PairPhonePanel';
import PairPage from '../pages/PairPage';
import CameraPage from '../pages/CameraPage';
import PairInfoPage from '../pages/PairInfoPage';
import { CAMERA_TOKEN_KEY } from '../services/pairingApi';

describe('Fitur Pairing QR', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState(null, '', '/');
  });

  it('PairPhonePanel menampilkan "Mulai shift dulu" dan tidak memanggil API saat shift belum aktif', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<PairPhonePanel isShiftActive={false} />);

    expect(screen.getByText('Mulai shift dulu')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('PairPhonePanel merender QR dan hitung mundur saat shift aktif', async () => {
    const futureIso = new Date(Date.now() + 90_000).toISOString();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/pairing/codes')) {
        return new Response(
          JSON.stringify({ pair_url: 'http://localhost:5173/pair#abc123', expires_at: futureIso }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ device: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    render(<PairPhonePanel isShiftActive={true} />);

    await waitFor(() => {
      expect(screen.getByText(/QR berlaku \d+ detik/)).toBeInTheDocument();
    });
  });

  it('PairPage membaca token dari hash, menghapus hash, hanya memanggil claim sekali di StrictMode, dan navigasi ke /kamera', async () => {
    window.history.replaceState(null, '', '/pair#sekali-pakai-token');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          camera_token: 'cam-jwt-123',
          employee_name: 'Budi',
          shift: 'pagi',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/pair']}>
          <Routes>
            <Route path="/pair" element={<PairPage />} />
            <Route path="/kamera" element={<div>Halaman Kamera</div>} />
          </Routes>
        </MemoryRouter>
      </StrictMode>
    );

    await waitFor(() => {
      expect(screen.getByText('Halaman Kamera')).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('');
    expect(localStorage.getItem(CAMERA_TOKEN_KEY)).toBe('cam-jwt-123');
  });

  it('CameraPage mengarahkan ke /pair-info jika camera_token tidak ada', () => {
    render(
      <MemoryRouter initialEntries={['/kamera']}>
        <Routes>
          <Route path="/kamera" element={<CameraPage />} />
          <Route path="/pair-info" element={<PairInfoPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Scan QR dari PC')).toBeInTheDocument();
  });

  it('CameraPage menghapus token dan menampilkan pesan saat 401 CAMERA_SESSION_ENDED', async () => {
    localStorage.setItem(CAMERA_TOKEN_KEY, 'expired-cam-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 'CAMERA_SESSION_ENDED', message: 'Ended' },
        }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter initialEntries={['/kamera']}>
        <Routes>
          <Route path="/kamera" element={<CameraPage />} />
          <Route path="/pair-info" element={<PairInfoPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Shift berakhir atau HP diputus. Scan QR baru.')).toBeInTheDocument();
    });
    expect(localStorage.getItem(CAMERA_TOKEN_KEY)).toBeNull();
  });
});


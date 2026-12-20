import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RelogPage from '../pages/RelogPage';

vi.mock('../services/api', () => ({
  loginRequest: vi.fn(),
  mapRoleToUi: (role) => (role === 'owner' ? 'Pemilik' : 'Karyawan'),
  setStoredToken: vi.fn(),
  startSessionRequest: vi.fn(() => Promise.resolve()),
}));

import { loginRequest, setStoredToken, startSessionRequest } from '../services/api';

describe('RelogPage', () => {
  const lastUser = {
    id: 1,
    username: 'kasir_pagi',
    name: 'Budi Santoso',
    role: 'Karyawan',
    shift: 'pagi',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menampilkan username terakhir login, alasan halaman relog muncul, dan input password', () => {
    render(
      <RelogPage
        relogUser={lastUser}
        onRelogSuccess={vi.fn()}
        onSwitchAccount={vi.fn()}
      />
    );

    expect(screen.getByText(/Relog Akun/i)).toBeInTheDocument();
    expect(screen.getByText(/browser tertutup tiba-tiba, mati listrik/i)).toBeInTheDocument();
    expect(screen.getByText(/Budi Santoso/)).toBeInTheDocument();
    expect(screen.getByText(/@kasir_pagi/)).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('memverifikasi password dan memanggil onRelogSuccess saat berhasil', async () => {
    const onRelogSuccess = vi.fn();
    loginRequest.mockResolvedValueOnce({
      data: {
        accessToken: 'new-token',
        user: { id: 1, username: 'kasir_pagi', full_name: 'Budi Santoso', role: 'cashier' },
      },
    });

    render(
      <RelogPage
        relogUser={lastUser}
        onRelogSuccess={onRelogSuccess}
        onSwitchAccount={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'rahasia123' } });
    fireEvent.click(screen.getByRole('button', { name: /Lanjutkan Sesi/i }));

    await waitFor(() => {
      expect(loginRequest).toHaveBeenCalledWith('kasir_pagi', 'rahasia123');
      expect(setStoredToken).toHaveBeenCalledWith('new-token');
      expect(startSessionRequest).toHaveBeenCalledWith({ shift: 'pagi' });
      expect(onRelogSuccess).toHaveBeenCalledWith({
        id: 1,
        username: 'kasir_pagi',
        name: 'Budi Santoso',
        role: 'Karyawan',
        shift: 'pagi',
      });
    });
  });

  it('memanggil onSwitchAccount saat tombol ganti akun diklik', () => {
    const onSwitchAccount = vi.fn();
    render(
      <RelogPage
        relogUser={lastUser}
        onRelogSuccess={vi.fn()}
        onSwitchAccount={onSwitchAccount}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Ganti akun/i }));
    expect(onSwitchAccount).toHaveBeenCalledTimes(1);
  });
});


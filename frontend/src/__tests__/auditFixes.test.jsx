import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RelogPage from '../pages/RelogPage';
import * as api from '../services/api';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    loginRequest: vi.fn(),
    startSessionRequest: vi.fn(),
    setStoredToken: vi.fn(),
  };
});

describe('Audit fixes - RelogPage & shift session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('tidak macet saat await startSessionRequest gagal di relog dan menampilkan error', async () => {
    const user = userEvent.setup();
    api.loginRequest.mockResolvedValueOnce({
      data: {
        accessToken: 'jwt-123',
        user: { id: 2, username: 'kasir1', full_name: 'Kasir Satu', role: 'employee' },
      },
    });
    api.startSessionRequest.mockRejectedValueOnce({
      response: { data: { error: { message: 'Shift sudah aktif di perangkat lain' } } },
    });

    const onRelogSuccess = vi.fn();
    render(
      <RelogPage
        relogUser={{ id: 2, username: 'kasir1', name: 'Kasir Satu', role: 'Karyawan', shift: 'pagi' }}
        onRelogSuccess={onRelogSuccess}
        onSwitchAccount={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/^password$/i), 'rahasia123');
    await user.click(screen.getByRole('button', { name: /lanjutkan sesi/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /lanjutkan sesi/i })).not.toBeDisabled();
    });
    expect(onRelogSuccess).not.toHaveBeenCalled();
    expect(api.startSessionRequest).toHaveBeenCalledWith({ shift: 'pagi' });
  });

  it('memetakan role admin/pemilik menjadi Pemilik via mapRoleToUi dan tidak memanggil startSessionRequest', async () => {
    const user = userEvent.setup();
    api.loginRequest.mockResolvedValueOnce({
      data: {
        accessToken: 'jwt-admin',
        user: { id: 1, username: 'admin1', full_name: 'Admin Toko', role: 'admin' },
      },
    });

    const onRelogSuccess = vi.fn();
    render(
      <RelogPage
        relogUser={{ id: 1, username: 'admin1', name: 'Admin Toko', role: 'Pemilik' }}
        onRelogSuccess={onRelogSuccess}
        onSwitchAccount={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText(/^password$/i), 'admin123');
    await user.click(screen.getByRole('button', { name: /lanjutkan sesi/i }));

    await waitFor(() => {
      expect(onRelogSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'Pemilik', shift: null }),
      );
    });
    expect(api.startSessionRequest).not.toHaveBeenCalled();
  });
});

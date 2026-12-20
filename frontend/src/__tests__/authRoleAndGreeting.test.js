import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('Auth role mapping & full-name resolution (mock mode)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'true');
  });

  it('memetakan berbagai varian role owner dan karyawan dengan benar', async () => {
    const { isOwnerRole, mapRoleToUi } = await import('../services/api');

    expect(isOwnerRole('owner')).toBe(true);
    expect(isOwnerRole('Owner')).toBe(true);
    expect(isOwnerRole('Pemilik')).toBe(true);
    expect(isOwnerRole('pemilik')).toBe(true);
    expect(isOwnerRole('admin')).toBe(true);
    expect(isOwnerRole('employee')).toBe(false);
    expect(isOwnerRole('staff')).toBe(false);
    expect(isOwnerRole('Karyawan')).toBe(false);

    expect(mapRoleToUi('owner')).toBe('Pemilik');
    expect(mapRoleToUi('Pemilik')).toBe('Pemilik');
    expect(mapRoleToUi('admin')).toBe('Pemilik');
    expect(mapRoleToUi('employee')).toBe('Karyawan');
    expect(mapRoleToUi('staff')).toBe('Karyawan');
  });

  it('loginRequest mengambil nama lengkap dan role Pemilik dari akun terdaftar meski login pakai nama atau nama lengkap', async () => {
    localStorage.setItem(
      'esbe_registered_accounts',
      JSON.stringify([
        { id: 'usr-owner-root', username: 'owner', name: 'Pemilik Toko (Esbe)', role: 'Pemilik', isAbsolute: true },
        { id: 'usr-1797508232108', username: 'fuad', name: 'Fuad Santosa', role: 'Pemilik', isAbsolute: false },
        { id: 'usr-003', username: 'karyawan', name: 'Budi Santoso', role: 'Karyawan', isAbsolute: false },
      ])
    );

    const { loginRequest, mapRoleToUi } = await import('../services/api');

    for (const typedInput of ['fuad', 'Fuad', 'Fuad Santosa']) {
      const res = await loginRequest(typedInput, 'password123');
      expect(res.data.user.username).toBe('fuad');
      expect(res.data.user.full_name).toBe('Fuad Santosa');
      expect(res.data.user.role).toBe('owner');
      expect(mapRoleToUi(res.data.user.role)).toBe('Pemilik');
    }

    const staffRes = await loginRequest('Budi', 'password123');
    expect(staffRes.data.user.username).toBe('karyawan');
    expect(staffRes.data.user.full_name).toBe('Budi Santoso');
    expect(staffRes.data.user.role).toBe('staff');
    expect(mapRoleToUi(staffRes.data.user.role)).toBe('Karyawan');
  });

  it('getMeRequest menyinkronkan full_name dan role terbaru dari database lokal', async () => {
    localStorage.setItem(
      'esbe_registered_accounts',
      JSON.stringify([
        { id: 'usr-1797508232108', username: 'fuad', name: 'Fuad Santosa', role: 'Pemilik', isAbsolute: false },
      ])
    );
    localStorage.setItem(
      'esbe_current_user',
      JSON.stringify({ id: 'usr-1797508232108', username: 'fuad', name: 'Fuad', role: 'Karyawan' })
    );

    const { getMeRequest, mapRoleToUi } = await import('../services/api');
    const res = await getMeRequest();

    expect(res.data.user.full_name).toBe('Fuad Santosa');
    expect(res.data.user.role).toBe('owner');
    expect(mapRoleToUi(res.data.user.role)).toBe('Pemilik');
  });
});


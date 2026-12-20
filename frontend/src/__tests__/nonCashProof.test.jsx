import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OcrConfirmationPage from '../pages/OcrConfirmationPage';
import TransactionFormPage from '../pages/TransactionFormPage';
import { extractTransactionProofRequest } from '../services/api';
import { createPairingCode, getPairingStatus } from '../services/pairingApi';

vi.mock('../services/api', async (importOriginal) => ({
  ...await importOriginal(),
  USE_MOCK: false,
  extractTransactionProofRequest: vi.fn(),
}));

vi.mock('../services/pairingApi', () => ({
  createPairingCode: vi.fn(),
  disconnectPairedDevice: vi.fn(),
  getPairingStatus: vi.fn(),
}));

const duplicateMatch = { matched_transaction_id: 7, match_method: 'reference_exact' };
const ocrResult = {
  manual_input_required: false,
  proof: { proof_id: 42 },
  draft: {
    title: 'Pembayaran QRIS',
    amount: 125000,
    transaction_date: '2026-11-20',
    transaction_time: '16:15:00',
    transaction_reference: '0000123456',
    payment_method: 'nontunai',
    shift: 'siang',
  },
  duplicate_check: { is_duplicate: true, matches: [duplicateMatch] },
};

describe('Bukti dan pairing kamera pada pencatatan non-tunai', () => {
  beforeEach(() => vi.resetAllMocks());

  it('memindahkan kedua tombol dari halaman tunai', () => {
    render(<TransactionFormPage />);

    expect(screen.queryByRole('button', { name: 'Bukti transaksi' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate pairing kamera' })).not.toBeInTheDocument();
  });

  it('mengisi formulir dari unggahan PC dan menyimpan transaksi dengan bukti OCR yang sama', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const file = new File(['bukti'], 'bukti.png', { type: 'image/png' });
    vi.mocked(extractTransactionProofRequest).mockResolvedValue({ data: ocrResult });
    render(<OcrConfirmationPage currentShift="siang" onConfirmTransaction={onConfirm} />);

    fireEvent.click(screen.getByRole('button', { name: 'Unggah bukti transaksi' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Bukti transaksi' }));
    fireEvent.change(dialog.getByLabelText(/Pilih foto bukti/), { target: { files: [file] } });

    const preview = await dialog.findByRole('img', { name: 'Pratinjau bukti' });
    expect(extractTransactionProofRequest).toHaveBeenCalledWith(file, {
      shift: 'siang',
      paymentMethod: 'nontunai',
    });
    expect(screen.getByLabelText('Nominal terbaca (Rp)')).toHaveValue('125.000');
    expect(screen.getAllByText('0000123456').length).toBeGreaterThan(0);

    fireEvent.click(dialog.getByRole('button', { name: 'Selesai' }));
    fireEvent.change(screen.getByLabelText('Nama pelanggan'), { target: { value: 'Budi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan dengan tanda Perlu ditinjau' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Budi',
      amount: 125000,
      date: '2026-11-20',
      time: '16:15',
      shift: 'siang',
      paymentMethod: 'nontunai',
      referenceId: '0000123456',
      paymentProofId: 42,
      proofUrl: preview.getAttribute('src'),
      isManualInput: false,
      isDuplicate: true,
      duplicateMatches: [duplicateMatch],
    })));
  });

  it('melepas tautan bukti dan tanda duplikat saat foto dari HP dihapus', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <OcrConfirmationPage
        currentShift="siang"
        initialCapture={{ ocr_result: ocrResult }}
        onConfirmTransaction={onConfirm}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Hapus foto' }));
    fireEvent.change(screen.getByLabelText('Nama pelanggan'), { target: { value: 'Budi' } });
    fireEvent.change(screen.getByLabelText('Nominal (Rp)'), { target: { value: '10000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi dan simpan' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      paymentProofId: null,
      proofUrl: '',
      isManualInput: true,
      isDuplicate: false,
    })));
  });

  it('membuat QR dari tombol pairing di halaman non-tunai', async () => {
    vi.mocked(createPairingCode).mockResolvedValue({
      pair_url: 'http://localhost:5173/pair#contoh',
      expires_at: new Date(Date.now() + 90000).toISOString(),
    });
    vi.mocked(getPairingStatus).mockResolvedValue({ device: null });
    render(<OcrConfirmationPage isShiftActive />);

    expect(createPairingCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Generate pairing kamera' }));

    const dialog = within(screen.getByRole('dialog', { name: 'Pairing kamera HP' }));
    expect(await dialog.findByText(/QR berlaku/)).toBeInTheDocument();
  });
});

import { Banknote, QrCode } from 'lucide-react';

// Satu set ikon: lucide, 16px, stroke 1.5
export const ico = { size: 16, strokeWidth: 1.5, 'aria-hidden': true };

// Label data
export const methodLabel = { tunai: 'Tunai', nontunai: 'Non-Tunai', qris: 'Non-Tunai', transfer: 'Non-Tunai', 'non-tunai': 'Non-Tunai' };
export const methodIcon = { tunai: Banknote, nontunai: QrCode, qris: QrCode, transfer: QrCode, 'non-tunai': QrCode };
export const shiftHours = { pagi: '06:00–14:00', siang: '14:00–22:00' };

// Tanggal lokal (toISOString memakai UTC, di WIB salah hari sebelum 07:00)
export const todayISO = () => new Date().toLocaleDateString('sv-SE');

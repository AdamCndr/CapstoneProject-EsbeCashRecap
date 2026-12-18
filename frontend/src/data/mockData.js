const TODAY_ISO = new Date().toLocaleDateString('sv-SE');

export const INITIAL_MOCK_TRANSACTIONS = [
  {
    id: 'TRX-001',
    title: 'Fotokopi Modul & Jilid Skripsi',
    type: 'pemasukan',
    category: 'Jasa Fotokopi',
    paymentMethod: 'tunai', // tunai | qris | transfer
    shift: 'pagi', // pagi | siang
    amount: 145000,
    date: TODAY_ISO,
    time: '09:15',
    referenceId: 'CASH-901',
    notes: 'Pelanggan mahasiswa, bayar uang pas',
    proofUrl: 'https://images.unsplash.com/photo-1554415707-9e4966aa500a?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-002',
    title: 'Print Warna & Kertas HVS 5 Rim',
    type: 'pemasukan',
    category: 'Percetakan & ATK',
    paymentMethod: 'qris',
    shift: 'pagi',
    amount: 275000,
    date: TODAY_ISO,
    time: '11:42',
    referenceId: 'NMID-982341209',
    notes: 'Pembayaran QRIS Merchant Esbe',
    proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-003',
    title: 'Order Cetak Spanduk Toko Sebelah',
    type: 'pemasukan',
    category: 'Percetakan',
    paymentMethod: 'transfer',
    shift: 'siang',
    amount: 350000,
    date: TODAY_ISO,
    time: '15:20',
    referenceId: 'BCA-TRF-8812',
    notes: 'Transfer rekening BCA pemilik toko',
    proofUrl: 'https://images.unsplash.com/photo-1554415707-9e4966aa500a?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-004',
    title: 'Beli Refill Tinta Printer Epson Black (2 Botol)',
    type: 'pengeluaran',
    category: 'Perlengkapan',
    paymentMethod: 'tunai',
    shift: 'siang',
    amount: 180000,
    date: TODAY_ISO,
    time: '16:05',
    referenceId: 'NOTA-ATK-44',
    notes: 'Beli di toko grosir komputer seberang',
    proofUrl: '',
    isDuplicate: false
  },
  {
    id: 'TRX-005',
    title: 'Fotokopi KTP & Print Berkas Lamaran',
    type: 'pemasukan',
    category: 'Jasa Fotokopi',
    paymentMethod: 'qris',
    shift: 'pagi',
    amount: 45000,
    date: '2026-11-21',
    time: '08:30',
    referenceId: 'NMID-992144812',
    notes: 'QRIS Gopay',
    proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-006',
    title: 'Jilid Hardcover Skripsi (3 Eksemplar)',
    type: 'pemasukan',
    category: 'Percetakan & ATK',
    paymentMethod: 'tunai',
    shift: 'pagi',
    amount: 165000,
    date: TODAY_ISO,
    time: '10:25',
    referenceId: 'CASH-902',
    notes: 'Mahasiswa Teknik Informatika',
    proofUrl: '',
    isDuplicate: false
  },
  {
    id: 'TRX-007',
    title: 'Cetak Brosur Promosi 500 Lembar',
    type: 'pemasukan',
    category: 'Percetakan',
    paymentMethod: 'transfer',
    shift: 'siang',
    amount: 420000,
    date: TODAY_ISO,
    time: '14:10',
    referenceId: 'MANDIRI-TRF-3319',
    notes: 'DP lunas via transfer Mandiri',
    proofUrl: 'https://images.unsplash.com/photo-1554415707-9e4966aa500a?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-008',
    title: 'Bayar Token Listrik Toko',
    type: 'pengeluaran',
    category: 'Operasional',
    paymentMethod: 'qris',
    shift: 'siang',
    amount: 250000,
    date: TODAY_ISO,
    time: '16:45',
    referenceId: 'PLN-9981234',
    notes: 'Token listrik bulan November',
    proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-009',
    title: 'Print Warna & Laminating A4',
    type: 'pemasukan',
    category: 'Percetakan & ATK',
    paymentMethod: 'qris',
    shift: 'pagi',
    amount: 85000,
    date: '2026-11-21',
    time: '10:15',
    referenceId: 'NMID-992144899',
    notes: 'QRIS ShopeePay',
    proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
    isDuplicate: true
  },
  {
    id: 'TRX-010',
    title: 'Pembelian Kertas F4 10 Rim',
    type: 'pengeluaran',
    category: 'Perlengkapan',
    paymentMethod: 'transfer',
    shift: 'siang',
    amount: 480000,
    date: '2026-11-21',
    time: '13:50',
    referenceId: 'BCA-TRF-9011',
    notes: 'Supplier kertas langganan',
    proofUrl: 'https://images.unsplash.com/photo-1554415707-9e4966aa500a?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  },
  {
    id: 'TRX-011',
    title: 'Fotokopi Soal Ujian & Map Plastik',
    type: 'pemasukan',
    category: 'Jasa Fotokopi',
    paymentMethod: 'tunai',
    shift: 'pagi',
    amount: 210000,
    date: '2026-11-22',
    time: '09:05',
    referenceId: 'CASH-905',
    notes: 'Pesanan sekolah dasar terdekat',
    proofUrl: '',
    isDuplicate: false
  },
  {
    id: 'TRX-012',
    title: 'Cetak Banner Acara Kampus 3x1m',
    type: 'pemasukan',
    category: 'Percetakan',
    paymentMethod: 'qris',
    shift: 'siang',
    amount: 195000,
    date: '2026-11-22',
    time: '15:30',
    referenceId: 'NMID-992145001',
    notes: 'QRIS BCA',
    proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
    isDuplicate: false
  }
];

export const INITIAL_MOCK_CLOSED_SESSIONS = [
  {
    id: 'RECAP-2026-11-19-pagi',
    date: '2026-11-19',
    shift: 'pagi',
    closedBy: 'Kasir Pagi',
    transactionCount: 3,
    totalIncome: 525000,
    totalExpense: 95000,
    netCash: 430000,
    materaiCash: 36000,
    materaiSold: 3,
    transactions: [
      {
        id: 'TRX-OLD-001',
        title: 'Fotokopi & Jilid Laporan PKL (4 Rangkap)',
        type: 'pemasukan',
        category: 'Jasa Fotokopi',
        paymentMethod: 'tunai',
        shift: 'pagi',
        amount: 240000,
        date: '2026-11-19',
        time: '08:45',
        referenceId: 'CASH-881',
        notes: 'Lunas tunai',
        proofUrl: '',
        isDuplicate: false
      },
      {
        id: 'TRX-OLD-002',
        title: 'Cetak Foto 3x4 & 4x6 Paket Kilat',
        type: 'pemasukan',
        category: 'Percetakan & ATK',
        paymentMethod: 'qris',
        shift: 'pagi',
        amount: 285000,
        date: '2026-11-19',
        time: '10:30',
        referenceId: 'NMID-981120011',
        notes: 'QRIS BCA',
        proofUrl: 'https://images.unsplash.com/photo-1607344645866-009c320c5ab8?w=500&auto=format&fit=crop&q=60',
        isDuplicate: false
      },
      {
        id: 'TRX-OLD-003',
        title: 'Beli Isi Staples & Lakban Bening',
        type: 'pengeluaran',
        category: 'Perlengkapan',
        paymentMethod: 'tunai',
        shift: 'pagi',
        amount: 95000,
        date: '2026-11-19',
        time: '11:20',
        referenceId: 'NOTA-ATK-39',
        notes: 'Stok meja kasir',
        proofUrl: '',
        isDuplicate: false
      }
    ]
  },
  {
    id: 'RECAP-2026-11-19-siang',
    date: '2026-11-19',
    shift: 'siang',
    closedBy: 'Umar Syafie',
    transactionCount: 2,
    totalIncome: 410000,
    totalExpense: 0,
    netCash: 410000,
    materaiCash: 0,
    materaiSold: 0,
    transactions: [
      {
        id: 'TRX-OLD-004',
        title: 'Cetak Undangan Pernikahan 100 Pcs',
        type: 'pemasukan',
        category: 'Percetakan',
        paymentMethod: 'transfer',
        shift: 'siang',
        amount: 320000,
        date: '2026-11-19',
        time: '14:15',
        referenceId: 'BCA-TRF-7721',
        notes: 'Pelunasan transfer BCA',
        proofUrl: 'https://images.unsplash.com/photo-1554415707-9e4966aa500a?w=500&auto=format&fit=crop&q=60',
        isDuplicate: false
      },
      {
        id: 'TRX-OLD-005',
        title: 'Print Skripsi & Revisi Bab 4-5',
        type: 'pemasukan',
        category: 'Jasa Fotokopi',
        paymentMethod: 'tunai',
        shift: 'siang',
        amount: 90000,
        date: '2026-11-19',
        time: '16:50',
        referenceId: 'CASH-884',
        notes: '',
        proofUrl: '',
        isDuplicate: false
      }
    ]
  }
];

export const formatRupiah = (number) => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0
  }).format(number);
};

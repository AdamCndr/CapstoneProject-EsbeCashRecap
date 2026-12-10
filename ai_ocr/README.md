# OCR Esbe Cash Recap

Express mengirim gambar ke FastAPI. RapidOCR membaca tulisan, lalu fungsi `read_receipt` mengubah tulisan itu menjadi kolom transaksi. Express memeriksa kemungkinan duplikat dan menyiapkan draf untuk kasir.

## Jalankan di Windows

Dari folder utama proyek, siapkan dependensi dengan `uv` dan Python 3.14. Buat virtual environment jika folder `ai_ocr/venv` belum ada.

```powershell
uv venv --python 3.14 ai_ocr/venv
uv pip install --python ai_ocr/venv/Scripts/python.exe -r ai_ocr/requirements-local.txt
```

Mulai layanan OCR dari folder utama proyek.

```powershell
.\ai_ocr\venv\Scripts\python.exe -m uvicorn ai_ocr.src.api:app --host 127.0.0.1 --port 8000
```

Buka [halaman uji FastAPI](http://127.0.0.1:8000/docs). Pilih **POST /extract**, klik **Try it out**, pilih gambar JPG, PNG, atau WebP maksimal 5 MB, lalu klik **Execute**. Lihat `data.amount`, `data.transaction_time`, dan `data.transaction_id`. Nomor referensi berupa teks agar nol di depannya tetap ada. Kolom yang tidak dikenali berisi `null`.

Untuk tangkapan layar GoPay, buka **Show more** sebelum mengambil gambar agar rincian waktu dan nomor referensi terlihat. Jika nominal, waktu, dan referensi semuanya belum terbaca, `/extract` merespons dengan `422 UNREADABLE_PROOF`.

## Hubungkan Express

Atur alamat berikut di `backend/.env`, kemudian mulai atau restart Express.

```dotenv
AI_SERVICE_URL=http://127.0.0.1:8000
```

Untuk mengetes API Express dari komputer, kirim permintaan `POST /transactions/extract` dengan token login dan file gambar pada kolom `file` dalam form-data. Hasilnya ada di `data.draft`. Di aplikasi kasir, foto dari HP yang sudah dipasangkan muncul di **Konfirmasi OCR** ketika frontend memakai `VITE_USE_MOCK=false`.

Untuk backend yang dihosting, isi `AI_SERVICE_URL` dengan alamat HTTPS layanan OCR yang bisa dijangkau Express. Atur nilai `AI_SERVICE_API_KEY` yang sama pada kedua layanan. Express mengirim nilai itu di header `X-API-Key` dan FastAPI memeriksanya.

## Pelajari dari satu fungsi

1. [`AiOcrService.js`](../backend/src/services/AiOcrService.js) membuat `FormData`, memasukkan gambar dengan nama `file`, lalu memanggil `/extract`.
2. [`api.py`](src/api.py) menerima `file: UploadFile`. `Image.open` membuka isi file sebagai gambar. `ocr(photo)` membaca teks. `read_receipt(lines)` menghasilkan data yang dikirim kembali ke Express.
3. [`receipt_fields.py`](src/receipt_fields.py) mencari label struk yang umum, seperti **Total Bayar** dan **No. Referensi**. Fungsi ini juga menulis tanggal numerik yang terbaca sebagai waktu WIB.

Coba fungsi Python ini dulu. Ubah angka total atau hapus barisnya, lalu lihat bagaimana nilai `amount` berubah.

```pycon
>>> from ai_ocr.src.receipt_fields import read_receipt
>>> read_receipt(["Total Bayar Rp31.000"])["amount"]
31000
```

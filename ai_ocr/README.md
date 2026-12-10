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

## Deploy OCR ke Vercel dan hubungkan ke produksi

OCR berjalan sebagai project Vercel terpisah dari frontend dan backend. Vercel menjalankan FastAPI sebagai Python Function, jadi jangan menjalankan `uvicorn` sebagai Start Command.

### Siapkan project OCR

Sebelum deploy, siapkan konfigurasi Python Vercel di folder `ai_ocr`:

- Entrypoint FastAPI adalah `src.api:app`, misalnya melalui `pyproject.toml`:

  ```toml
  [tool.vercel]
  entrypoint = "src.api:app"
  ```

- Vercel mengenali `requirements.txt` atau `pyproject.toml`, bukan `requirements-local.txt`. Buat manifest dependency khusus produksi yang hanya mencakup FastAPI, `python-multipart`, Pillow, dan `rapidocr-onnxruntime`. `requirements.txt` yang ada saat ini mencakup dependency benchmark/pelatihan, jadi jangan gunakan tanpa memisahkan dependency tersebut terlebih dahulu.

### Deploy

1. Di Vercel, buat project baru dari repository ini dan pilih **Root Directory** `ai_ocr`.
2. Pastikan konfigurasi Python dan dependency produksi sudah terdeteksi, lalu deploy.
3. Tambahkan `AI_SERVICE_API_KEY` pada **Settings → Environment Variables** project OCR. Gunakan secret acak yang kuat; jangan masukkan key ke Git atau frontend.
4. Setelah deploy, uji `https://<domain-ocr>/health`. Respons yang diharapkan berisi `success: true` dan `data.status: "ok"`.

### Hubungkan backend produksi

Pada project backend Vercel, buka **Settings → Environment Variables**, lalu atur:

```dotenv
AI_SERVICE_URL=https://<domain-ocr>
AI_SERVICE_API_KEY=<secret-yang-sama-dengan-project-ocr>
AI_SERVICE_TIMEOUT_MS=30000
```

`AI_SERVICE_URL` adalah URL dasar tanpa `/extract`; backend akan menambahkan `/health` atau `/extract` sendiri. Pilih environment **Production** (dan **Preview** jika diperlukan), lalu redeploy backend. Frontend tetap memakai `VITE_API_URL` yang menunjuk ke backend; jangan arahkan browser langsung ke OCR atau menaruh API key di `VITE_*`.

### Verifikasi

1. Pastikan `GET https://<domain-ocr>/health` berhasil.
2. Uji unggah bukti dari web production. Frontend memanggil `POST /transactions/extract` pada backend, lalu backend meneruskan gambar ke OCR.
3. Jika gagal, periksa log di kedua project Vercel. Python Function memiliki batas ukuran bundel; dependency ONNX/RapidOCR dapat membuat bundel terlalu besar atau startup lambat. Jika deployment atau pemrosesan tidak memenuhi batas Vercel, deploy layanan FastAPI yang sama sebagai Web Service di Render atau host ASGI lain, lalu gunakan URL host tersebut sebagai `AI_SERVICE_URL`.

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

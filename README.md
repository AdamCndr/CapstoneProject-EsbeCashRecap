# Esbe Cash Recap — Sistem Pencatatan & Rekapitulasi Pendapatan Berbasis OCR + ML

**Tim Capstone ASAH 2026:** `A26-CS191`  
**Studi Kasus UMKM:** Fotocopy Esbe Lampu Merah  

Esbe Cash Recap adalah aplikasi web untuk membantu kasir dan pemilik usaha UMKM mencatat transaksi tunai maupun non-tunai (QRIS & transfer bank), mengekstrak data bukti pembayaran secara otomatis, mendeteksi potensi bukti duplikat, serta menyusun rekapitulasi pendapatan harian per shift.

---

## 1. Latar Belakang Masalah & Sasaran Pengguna

- **Masalah:** Pencatatan bukti transfer dan QRIS secara manual rawan salah ketik nominal, kehilangan nomor referensi, serta duplikasi pengajuan bukti pembayaran yang sama.
- **Sasaran Pengguna:**
  - **Employee (Kasir):** Memulai shift, menerima atau mengunggah foto bukti pembayaran, memeriksa draf hasil ekstraksi AI, dan menyimpan transaksi.
  - **Owner (Pemilik Usaha):** Memantau ringkasan kas harian, meninjau transaksi berstatus `perlu_ditinjau` (termasuk indikasi duplikat), merekap pendapatan per tanggal/shift/metode, dan mengelola akun kasir.

---

## 2. Arsitektur Sistem (Decoupled)

```text
Frontend (React + Vite)
   │  HTTPS (JWT Auth)
   ▼
Backend API (Node.js + Express) ──► Neon PostgreSQL & Supabase Storage
   │  HTTPS + X-API-Key (Server-to-Server)
   ▼
AI Extraction Service (FastAPI — ai_ocr/)
   ├─ 1. Image Hashing (SHA-256 + 64-bit dHash pHash)
   ├─ 2. OpenCV Preprocessing + Blur Check (ReceiptPreprocessor)
   ├─ 3. RapidOCR + Spatial Line Grouping
   ├─ 4. Deterministic Rules + ML Models (.joblib)
   └─ 5. Conditional Gemini Vision Fallback (gemini-3.5-flash-lite)
```

- Frontend tidak pernah menghubungi layanan AI atau menyimpan `AI_SERVICE_API_KEY` / `GEMINI_API_KEY`.
- Seluruh komunikasi Backend ↔ AI Service mengikuti kontrak di [docs/API_CONTRACT.md](docs/API_CONTRACT.md) dengan penanganan non-blocking (`manual_input_required: true` jika AI gagal atau bukti tidak terbaca).

---

## 3. Dataset, Preprocessing, & Pemodelan AI

### Sumber Data & Privasi
- Dataset terdiri dari **298 sampel struk transaksi UMKM berlabel** ([ai_ocr/data/output/benchmark_results.csv](ai_ocr/data/output/benchmark_results.csv) & [ai_ocr/data/output/ground_truth_qris_clean.csv](ai_ocr/data/output/ground_truth_qris_clean.csv)).
- Seluruh PII pelanggan (nama pengirim, Customer PAN, nomor rekening bermasker) telah disanitasi menjadi token `[REDACTED_NAME]`, `[REDACTED_PAN]`, dan `[REDACTED_ACC]`.

### Preprocessing
- Normalisasi orientasi EXIF, resize proporsional (`target_width=1000`), estimasi ketajaman (`blur_score` / `is_blurry`), dan pengelompokan baris berbasis koordinat bounding box OCR (`group_lines_from_rapidocr`).
- Pembersihan teks OCR (`preprocess_ocr_text`) dan ekstraksi fitur posisi/konteks kandidat nominal (`extract_nominal_candidates`).

### Perbandingan Model & Alasan Pemilihan

#### A. Klasifikasi Sumber Pembayaran (`sumber_classifier.joblib` — 80/20 Stratified Split, 11 Kelas)
| Model | CV Accuracy Mean | Test Accuracy | Macro F1 | Weighted F1 | Inferensi / Struk |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `Baseline_Regex` | - | 55.00% | 50.87% | 61.01% | 0.197 ms |
| **`LogisticRegression` (Dipilih)** | **98.31%** | **96.67%** | **95.71%** | **96.69%** | **0.676 ms** |
| `LinearSVC` | 97.90% | 96.67% | 95.71% | 96.69% | 0.455 ms |
| `MLP_NeuralNet` | 97.06% | 96.67% | 95.71% | 96.69% | 0.702 ms |
| `RandomForest` | 96.63% | 93.33% | 91.25% | 93.17% | 1.778 ms |

**Alasan pemilihan:** `LogisticRegression` meraih akurasi CV tertinggi (**98.31%**) dan Test Accuracy **96.67%** (jauh melampaui baseline regex `55.00%`) dengan waktu inferensi sub-milidetik (`0.676 ms`) dan `predict_proba` terkalibrasi untuk confidence score.

#### B. Seleksi Nominal Utama (`nominal_ranker.joblib` — 80/20 Receipt-Grouped Split, 288 Struk)
| Model | GKF5 OOF Top-1 | Test Top-1 Accuracy | Test Candidate F1 | Inferensi / Struk |
| :--- | :---: | :---: | :---: | :---: |
| `Baseline_Regex` | 96.88% | 96.55% | - | 0.114 ms |
| `LogisticRegression` | 96.88% | 96.55% | 96.39% | 0.038 ms |
| `RandomForest` | 96.88% | 96.55% | 96.39% | 2.257 ms |
| **`MLP_NeuralNet` (Dipilih)** | **96.88%** | **96.55%** | **98.16%** | **0.023 ms** |

**Alasan pemilihan:** `MLP_NeuralNet` mencapai `Test Candidate F1` tertinggi (**98.16%**) dan inferensi tercepat (**0.023 ms/struk**).

#### C. Baseline Pipeline Ekstraksi (`RapidOCR + Spatial Parser`, 298 Sampel)
- **Nominal:** `97.32%` | **Tanggal:** `70.81%` | **Sumber:** `72.82%` (naik ke `96.67%` dengan `sumber_classifier`) | **ID Transaksi (`VALID`):** `70.09%` | **Rata-rata Latensi:** `2.02s`
- Fallback opsional **Gemini Vision (`gemini-3.5-flash-lite`)** dipicu jika nominal atau waktu transaksi belum terbaca, confidence salah satunya di bawah ambang, atau gambar buram. Hasil LLM hanya mengisi field OCR yang kosong; nilai OCR yang sudah valid dipertahankan dan confidence serta warnings dihitung ulang. Aturan *No Guessing* tetap berlaku: jika tanggal atau jam tidak terlihat, `transaction_time` tetap `null`, confidence `0.0`, dan warning `UNREADABLE_TIME`.

---

## 4. Artefak Model AI (Google Drive)

> **Catatan Pengumpulan ASAH 2026:** Unggah file `ai_ocr/models/nominal_ranker.joblib` dan `ai_ocr/models/sumber_classifier.joblib` ke Google Drive dan berikan akses **Viewer** ke `capstone@student.devacademy.id`.

- **Link Google Drive Model (`.joblib`):** `https://drive.google.com/drive/folders/1-lrcdw9Wcmq7JJsQ3ULpyIrwwB5TZ39J?usp=drive_link`

---

## 5. Struktur Direktori Utama

- `ai_ocr/` — Layanan AI FastAPI, pipeline OCR + ML + Gemini fallback, script training & benchmark, serta `Dockerfile` (panduan detail di [ai_ocr/README.md](ai_ocr/README.md)).
- `backend/` — REST API Express, autentikasi JWT, QR pairing kamera, deteksi duplikat 4 lapis, dan integrasi Neon PostgreSQL & Supabase Storage.
- `frontend/` — Aplikasi web React + Vite untuk kasir dan owner.
- `docs/` — Kontrak API ([docs/API_CONTRACT.md](docs/API_CONTRACT.md)) dan panduan deployment ([docs/DEPLOY_VERCEL.md](docs/DEPLOY_VERCEL.md)).
- `render.yaml` — Blueprint deployment Render Docker untuk layanan AI `esbe-ai-extractor`.

---

## 6. Menjalankan Proyek Secara Lokal

### A. AI Service (`ai_ocr`)
```powershell
# Siapkan environment (Python 3.12+)
uv venv --python 3.14 ai_ocr/venv
uv pip install --python ai_ocr/venv/Scripts/python.exe -r ai_ocr/requirements-local.txt

# Salin ai_ocr/.env.example menjadi ai_ocr/.env dan sesuaikan nilainya
.\ai_ocr\venv\Scripts\python.exe -m uvicorn ai_ocr.src.api:app --host 127.0.0.1 --port 8000
```

Jalankan unit & API test AI:
```powershell
.\ai_ocr\venv\Scripts\python.exe -m unittest discover -s ai_ocr/tests -t . -v
```

### B. Backend & Frontend
```powershell
# Terminal Backend
cd backend
npm install
npm run dev

# Terminal Frontend
cd frontend
npm install
npm run dev
```

---

## 7. Deployment Production

- **AI Service (`ai_ocr/`):** Deploy sebagai Web Service Docker di **Render** menggunakan [render.yaml](render.yaml) dan [ai_ocr/Dockerfile](ai_ocr/Dockerfile) (`ENV=production`, `AI_SERVICE_API_KEY`, `GEMINI_API_KEY`).
- **Backend & Frontend:** Deploy ke **Vercel** sesuai [docs/DEPLOY_VERCEL.md](docs/DEPLOY_VERCEL.md), lalu hubungkan `AI_SERVICE_URL` dan `AI_SERVICE_API_KEY` di environment Vercel Backend ke URL Render AI Service.

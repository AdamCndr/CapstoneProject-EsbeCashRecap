# AI Extraction Service (`ai_ocr`) — Esbe Cash Recap

Layanan ekstraksi bukti pembayaran berbasis **FastAPI** untuk tim Capstone ASAH 2026 (`A26-CS191`). Service ini menerima gambar bukti QRIS atau transfer bank dari Backend Express melalui `POST /extract`, lalu mengembalikan data terstruktur beserta confidence score dan hash anti-duplikat sesuai [docs/API_CONTRACT.md](../docs/API_CONTRACT.md).

---

## 1. Arsitektur Pipeline Ekstraksi (`POST /extract`)

1. **Validasi & Keamanan (`verify_api_key`)**
   - Memeriksa header `X-API-Key` (wajib cocok ketika `ENV=production`).
   - Memvalidasi ukuran file (maksimal 5 MB) dan format gambar (`JPEG`, `PNG`, `WEBP`).
2. **Image Hashing (`image_hashing.py`)**
   - Menghitung `image_sha256` (deteksi file identik) dan `image_phash` (64-bit dHash 16-karakter hex untuk deteksi duplikat meski gambar di-resize atau dikompres ulang).
3. **Preprocessing (`ReceiptPreprocessor`)**
   - Normalisasi orientasi EXIF, resize (`target_width=1000`), serta deteksi blur (`is_blurry`).
4. **OCR Spasial (`RapidOCR` + `receipt_parser.py`)**
   - Mengekstrak teks, koordinat bounding box, dan skor OCR (`extract_rapidocr_items`), lalu mengelompokkan teks per baris (`group_lines_from_rapidocr`).
5. **Ekstraksi Deterministik + Model ML (`.joblib`)**
   - **Rule-based (`read_receipt`)**: mengekstrak `amount`, `transaction_time` (WIB `+07:00`), `transaction_id`, dan `source` dengan aturan *No Guessing*.
   - **`nominal_ranker.joblib` (`MLP_NeuralNet`)**: memilih kandidat nominal terbaik jika rule-based belum menemukannya (`prob >= 0.75`) dan mengkalibrasi `confidence.amount`.
   - **`sumber_classifier.joblib` (`LogisticRegression`)**: memprediksi bank/e-wallet pengirim (`prob >= 0.45`) jika rule-based kosong.
6. **Conditional Gemini Vision Fallback (`llm_fallback.py`)**
   - Dipicu hanya jika `ENABLE_LLM_FALLBACK=true` dengan `GEMINI_API_KEY` aktif **dan** `amount` kosong, `transaction_time` kosong, gambar buram (`is_blurry`), atau confidence amount/waktu di bawah `OCR_CONFIDENCE_THRESHOLD` (default `0.7`).
   - Hasil LLM digabungkan dengan OCR: hanya field OCR yang kosong yang diisi, sedangkan nilai OCR valid dipertahankan. Confidence dan warnings dihitung ulang dari hasil gabungan.
   - Tetap mematuhi aturan *No Guessing*: jika tanggal atau jam tidak terlihat di bukti, `transaction_time` tetap `null`, confidence `0.0`, dan warning `UNREADABLE_TIME`.
   - Menggunakan model `gemini-3.5-flash-lite` dengan batas timeout (`LLM_TIMEOUT_SEC`) dan penanganan error kuota (`429`/`503`/`504`).

---

## 2. Ringkasan Evaluasi Model (298 Sampel Tersanitasi)

Sumber laporan: [model_comparison_report.json](data/output/model_comparison_report.json) dan [benchmark_results.csv](data/output/benchmark_results.csv).

- **RapidOCR + Spatial Parser:** Nominal `97.32%` | Tanggal `70.81%` | Sumber `72.82%` | ID Transaksi (`VALID`) `70.09%` | Rata-rata latensi `2.02s`.
- **`sumber_classifier.joblib` (`LogisticRegression`):** CV Accuracy `98.31%`, Test Accuracy `96.67%`, Macro F1 `95.71%` (dibanding `Baseline_Regex` `55.00%`).
- **`nominal_ranker.joblib` (`MLP_NeuralNet`):** GKF5 OOF Top-1 `96.88%`, Test Top-1 Accuracy `96.55%`, Test Candidate F1 `98.16%`.

> **Artefak Model:** `ai_ocr/models/nominal_ranker.joblib` & `ai_ocr/models/sumber_classifier.joblib` (dilatih pada `scikit-learn==1.10.0`).

---

## 3. Menjalankan Secara Lokal (Windows)

Dari folder root `CapstoneProject-EsbeCashRecap`:

```powershell
uv venv --python 3.14 ai_ocr/venv
uv pip install --python ai_ocr/venv/Scripts/python.exe -r ai_ocr/requirements-local.txt
```

Salin [ai_ocr/.env.example](.env.example) menjadi `ai_ocr/.env`, sesuaikan `GEMINI_API_KEY` dan `AI_SERVICE_API_KEY`, lalu jalankan server:

```powershell
.\ai_ocr\venv\Scripts\python.exe -m uvicorn ai_ocr.src.api:app --host 127.0.0.1 --port 8000 --reload
```

Cek health & Swagger UI:
- `GET http://127.0.0.1:8000/health`
- `http://127.0.0.1:8000/docs`

### Menjalankan Unit & API Tests
```powershell
.\ai_ocr\venv\Scripts\python.exe -m unittest discover -s ai_ocr/tests -t . -v
```

### Melatih Ulang Model & Menjalankan Benchmark
```powershell
# Retrain .joblib dari CSV tersanitasi
.\ai_ocr\venv\Scripts\python.exe ai_ocr\src\train_models.py

# Benchmark ulang (memerlukan folder gambar struk & GEMINI_API_KEY)
.\ai_ocr\venv\Scripts\python.exe ai_ocr\src\benchmark_ocr.py --images-dir ai_ocr\data\sampel_struk --method both --limit 50 --gemini-model gemini-3.5-flash-lite
```

---

## 4. Deployment Production (Render Docker)

Karena runtime OpenCV + ONNX Runtime + `scikit-learn` melebihi batas ukuran serverless Vercel Hobby, layanan `ai_ocr` di-deploy sebagai container Docker di **Render** menggunakan:
- [Dockerfile](Dockerfile) (`python:3.12-slim` + pre-download model ONNX RapidOCR)
- [requirements-prod.txt](requirements-prod.txt)
- [../render.yaml](../render.yaml) (`healthCheckPath: /health`)

### Variabel Environment Production
- `ENV=production`
- `AI_SERVICE_API_KEY=<secret-yang-sama-dengan-backend-vercel>`
- `GEMINI_API_KEY=<google-ai-studio-api-key>`
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `ENABLE_LLM_FALLBACK=true`

Setelah service Render aktif, atur `AI_SERVICE_URL` dan `AI_SERVICE_API_KEY` pada project Backend di Vercel, lalu redeploy Backend.

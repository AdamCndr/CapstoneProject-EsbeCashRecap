import os
from io import BytesIO
from secrets import compare_digest

from fastapi import FastAPI, Header, UploadFile
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps
from rapidocr_onnxruntime import RapidOCR

from .receipt_fields import read_receipt


app = FastAPI(title="Esbe Cash Recap OCR")
ocr = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
SUPPORTED_FORMATS = {"JPEG", "PNG", "WEBP"}


def error(status, code, message):
    return JSONResponse(
        status_code=status,
        content={"success": False, "error": {"code": code, "message": message}},
    )


@app.get("/health")
def health():
    return {"success": True, "data": {"status": "ok", "engine": "rapidocr"}}


@app.post("/extract")
def extract(file: UploadFile, x_api_key: str | None = Header(default=None)):
    expected_key = os.getenv("AI_SERVICE_API_KEY", "")
    if expected_key and not compare_digest(expected_key.encode(), (x_api_key or "").encode()):
        return error(401, "UNAUTHORIZED", "Kunci akses layanan OCR tidak valid.")

    # Express mengirim gambar sebagai kolom form bernama file.
    content = file.file.read(MAX_FILE_BYTES + 1)
    if len(content) > MAX_FILE_BYTES:
        return error(413, "FILE_TOO_LARGE", "Ukuran file maksimal 5 MB.")

    try:
        with Image.open(BytesIO(content)) as image:
            if image.format not in SUPPORTED_FORMATS:
                return error(415, "UNSUPPORTED_MEDIA_TYPE", "Gunakan gambar JPG, PNG, atau WEBP.")
            if image.width * image.height > MAX_IMAGE_PIXELS:
                return error(413, "IMAGE_TOO_LARGE", "Resolusi gambar terlalu besar.")
            photo = ImageOps.exif_transpose(image).convert("RGB")
    except Image.DecompressionBombError:
        return error(413, "IMAGE_TOO_LARGE", "Resolusi gambar terlalu besar.")
    except (OSError, ValueError):
        return error(400, "INVALID_IMAGE", "Gambar kosong atau rusak.")

    # RapidOCR menghasilkan kotak teks, isi teks, dan skor untuk setiap kotak.
    results, _ = ocr(photo)
    lines = [detected[1] for detected in (results or [])]
    data = read_receipt(lines)
    if all(data[field] is None for field in ("amount", "transaction_time", "transaction_id")):
        return error(
            422,
            "UNREADABLE_PROOF",
            "Nominal, waktu, dan referensi belum terbaca. Unggah gambar bukti yang menampilkan rincian pembayaran.",
        )
    return {"success": True, "data": {**data, "method_used": "rapidocr"}}

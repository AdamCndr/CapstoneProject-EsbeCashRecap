import hmac
import math
import os
import re
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

from .image_hashing import compute_image_hashes
from .llm_fallback import (
    LlmFallbackError,
    LlmFallbackExtractor,
    build_confidence_and_warnings,
)
from .preprocess_receipt import ReceiptPreprocessor
from .receipt_fields import read_receipt
from .receipt_parser import (
    extract_id_transaksi,
    extract_rapidocr_items,
    extract_sumber_pembayaran,
    extract_tanggal_iso,
    extract_waktu,
    group_lines_from_rapidocr,
)
from .text_features import (
    candidates_to_matrix,
    extract_nominal_candidates,
    preprocess_ocr_text,
)

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

WIB = timezone(timedelta(hours=7))
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 20_000_000
UPLOAD_CHUNK_SIZE = 256 * 1024
SUPPORTED_FORMATS = {"JPEG", "PNG", "WEBP"}

_QRIS_PROVIDERS = {"qris", "gopay", "dana", "ovo", "shopeepay", "linkaja"}
_TRANSFER_PROVIDERS = {
    "transfer",
    "bca",
    "bca syariah",
    "bca digital",
    "bri",
    "bni",
    "mandiri",
    "bsi",
    "btn",
    "seabank",
    "superbank",
    "bank jago",
    "bank jateng",
    "bank muamalat",
}


class APIError(Exception):
    """Exception terstandar sesuai format error AI di docs/API_CONTRACT.md."""

    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _parse_bool(value: Optional[str], default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _init_ocr():
    try:
        from rapidocr_onnxruntime import RapidOCR

        return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
    except ImportError:
        try:
            from rapidocr import RapidOCR

            return RapidOCR()
        except Exception:
            return None
    except Exception:
        return None


def _load_joblib_safe(path: Path) -> Optional[dict[str, Any]]:
    if not path.exists():
        return None
    try:
        return joblib.load(path)
    except Exception:
        return None


app = FastAPI(
    title="Esbe Cash Recap AI Service",
    description="Layanan AI OCR & ML ekstraksi bukti pembayaran UMKM Fotocopy Esbe Lampu Merah.",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

ocr_engine = _init_ocr()
preprocessor = ReceiptPreprocessor(target_width=1000)
sumber_bundle = _load_joblib_safe(BASE_DIR / "models" / "sumber_classifier.joblib")
nominal_bundle = _load_joblib_safe(BASE_DIR / "models" / "nominal_ranker.joblib")


def is_ocr_ready() -> bool:
    return ocr_engine is not None


def is_llm_fallback_ready() -> bool:
    enabled = _parse_bool(os.getenv("ENABLE_LLM_FALLBACK"), default=False)
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    return enabled and bool(api_key)


def verify_api_key(x_api_key: Optional[str] = Header(default=None, alias="X-API-Key")) -> None:
    expected = os.getenv("AI_SERVICE_API_KEY", "").strip()
    env = os.getenv("ENV", "development").strip().lower() or "development"
    if not expected:
        if env == "production":
            raise APIError(
                503,
                "AI_UNAVAILABLE",
                "Konfigurasi API key layanan AI belum diatur pada production.",
            )
        return
    if not hmac.compare_digest((x_api_key or "").encode(), expected.encode()):
        raise APIError(401, "UNAUTHORIZED", "API key layanan AI tidak valid atau tidak disertakan.")


async def _read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await file.read(UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise APIError(413, "FILE_TOO_LARGE", "Ukuran file melebihi batas maksimal 5 MB.")
        chunks.append(chunk)
    return b"".join(chunks)


def _normalize_contract_source(raw_source: Optional[str]) -> Optional[str]:
    if not raw_source:
        return None
    norm = raw_source.strip().lower()
    if norm in _QRIS_PROVIDERS:
        return "QRIS"
    if norm in _TRANSFER_PROVIDERS:
        return "transfer"
    return None


def _combine_date_and_time_wib(grouped_text: str) -> Optional[str]:
    raw_waktu = extract_waktu(grouped_text)
    if not raw_waktu:
        return None
    date_iso = extract_tanggal_iso(raw_waktu) or extract_tanggal_iso(grouped_text)
    if not date_iso:
        return None
    time_match = re.search(r"(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?", raw_waktu)
    if not time_match:
        return None
    hh, mm, ss = int(time_match.group(1)), int(time_match.group(2)), int(time_match.group(3) or 0)
    try:
        dt = datetime.strptime(f"{date_iso} {hh:02d}:{mm:02d}:{ss:02d}", "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None
    return dt.replace(tzinfo=WIB).isoformat()


def _predict_nominal_with_model(raw_line_joined: str) -> tuple[Optional[int], float]:
    if not nominal_bundle or not raw_line_joined.strip():
        return None, 0.0
    cands = extract_nominal_candidates(raw_line_joined)
    if not cands:
        return None, 0.0
    X_cands = np.array(candidates_to_matrix(cands), dtype=float)
    model = nominal_bundle.get("model")
    if model is None:
        return None, 0.0
    if hasattr(model, "predict_proba"):
        scores = model.predict_proba(X_cands)[:, 1]
    elif hasattr(model, "decision_function"):
        raw_scores = model.decision_function(X_cands)
        scores = np.array([1.0 / (1.0 + math.exp(-float(s))) for s in raw_scores])
    else:
        scores = model.predict(X_cands).astype(float)
    best_idx = int(np.argmax(scores))
    return int(cands[best_idx]["value"]), float(scores[best_idx])


def _predict_source_with_model(raw_line_joined: str) -> tuple[Optional[str], float]:
    if not sumber_bundle or not raw_line_joined.strip():
        return None, 0.0
    pipe = sumber_bundle.get("pipeline")
    clean_text = preprocess_ocr_text(raw_line_joined)
    if pipe is None or not clean_text:
        return None, 0.0
    if hasattr(pipe, "predict_proba"):
        probs = pipe.predict_proba([clean_text])[0]
        best_idx = int(np.argmax(probs))
        label = str(pipe.classes_[best_idx])
        return label, float(probs[best_idx])
    label = str(pipe.predict([clean_text])[0])
    return label, 0.8


def _has_any_primary_field(result: dict[str, Any]) -> bool:
    return any(result.get(k) is not None for k in ("amount", "transaction_time", "transaction_id"))


def _run_extraction_sync(
    photo: Image.Image,
    image_sha256: str,
    image_phash: str,
) -> dict[str, Any]:
    if not is_ocr_ready():
        raise APIError(503, "AI_UNAVAILABLE", "Engine OCR belum siap menerima permintaan.")

    prep = preprocessor.process_pil(photo, mode="llm_ready")
    is_blurry = bool(prep["is_blurry"])
    ocr_raw = ocr_engine(prep["image"])

    txts, boxes, scores = extract_rapidocr_items(ocr_raw)
    avg_ocr_conf = sum(scores) / len(scores) if scores else 0.85
    grouped_text = group_lines_from_rapidocr(txts, boxes)
    grouped_lines = grouped_text.splitlines() if grouped_text else []
    raw_line_joined = grouped_text.replace("\n", " | ")

    # 1. Ekstraksi deterministik berbasis label & aturan No Guessing
    det = read_receipt(grouped_lines)

    # 2. Inferensi model ML terlatih (nominal_ranker.joblib & sumber_classifier.joblib)
    ml_nominal, ml_nom_prob = _predict_nominal_with_model(raw_line_joined)
    ml_sumber, ml_src_prob = _predict_source_with_model(raw_line_joined)

    amount = det["amount"]
    amount_conf = 0.0
    if amount is not None:
        amount_conf = round(max(0.85, min(0.99, ml_nom_prob if ml_nominal == amount else avg_ocr_conf)), 2)
    elif ml_nominal is not None and ml_nom_prob >= 0.75:
        amount = ml_nominal
        amount_conf = round(ml_nom_prob, 2)

    transaction_time = det["transaction_time"] or _combine_date_and_time_wib(grouped_text)
    transaction_id = det["transaction_id"] or extract_id_transaksi(grouped_text)

    det_source = _normalize_contract_source(det["source"] or extract_sumber_pembayaran(grouped_text))
    ml_source_norm = _normalize_contract_source(ml_sumber) if ml_src_prob >= 0.45 else None
    source = det_source or ml_source_norm
    source_conf = (
        round(max(ml_src_prob, avg_ocr_conf if det_source else 0.0), 2)
        if source is not None
        else 0.0
    )

    confidence, warnings = build_confidence_and_warnings(
        amount=amount,
        transaction_time=transaction_time,
        transaction_id=transaction_id,
        source=source,
        base_conf=avg_ocr_conf,
        field_confidences={
            "amount": amount_conf,
            "source": source_conf,
        },
        is_blurry=is_blurry,
    )

    ocr_result = {
        "amount": amount,
        "transaction_time": transaction_time,
        "transaction_id": transaction_id,
        "source": source,
        "confidence": confidence,
        "warnings": warnings,
    }
    method_used = "ocr"

    # 3. Fallback opsional ke Gemini Vision bila keyakinan rendah / buram / nominal belum terbaca
    try:
        threshold = float(os.getenv("OCR_CONFIDENCE_THRESHOLD", "0.7"))
    except ValueError:
        threshold = 0.7
    try:
        llm_timeout_sec = int(os.getenv("LLM_TIMEOUT_SEC", "20"))
    except ValueError:
        llm_timeout_sec = 20

    needs_fallback = (
        amount is None
        or is_blurry
        or confidence["amount"] < threshold
        or transaction_time is None
        or confidence["transaction_time"] < threshold
    )
    if needs_fallback and is_llm_fallback_ready():
        llm = LlmFallbackExtractor(
            api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            model_name=os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite",
            timeout_sec=llm_timeout_sec,
        )
        try:
            llm_result = llm.extract(photo, is_blurry=is_blurry)
            merged_fields: dict[str, Any] = {}
            merged_confidences: dict[str, float] = {}
            llm_contributed = False
            for field in ("amount", "transaction_time", "transaction_id", "source"):
                if ocr_result[field] is not None:
                    merged_fields[field] = ocr_result[field]
                    merged_confidences[field] = ocr_result["confidence"][field]
                else:
                    merged_fields[field] = llm_result.get(field)
                    if merged_fields[field] is not None:
                        llm_contributed = True
                        merged_confidences[field] = llm_result["confidence"][field]

            confidence, warnings = build_confidence_and_warnings(
                amount=merged_fields["amount"],
                transaction_time=merged_fields["transaction_time"],
                transaction_id=merged_fields["transaction_id"],
                source=merged_fields["source"],
                base_conf=avg_ocr_conf,
                field_confidences=merged_confidences,
                is_blurry=is_blurry,
            )
            ocr_result = {
                **merged_fields,
                "confidence": confidence,
                "warnings": warnings,
            }
            if llm_contributed:
                method_used = "llm_fallback"
        except LlmFallbackError as exc:
            if not _has_any_primary_field(ocr_result):
                raise APIError(exc.status_code, exc.code, exc.message) from exc
            if "LLM_FALLBACK_FAILED" not in ocr_result["warnings"]:
                ocr_result["warnings"].append("LLM_FALLBACK_FAILED")

    if not _has_any_primary_field(ocr_result):
        raise APIError(
            422,
            "UNREADABLE_PROOF",
            "Bukti pembayaran tidak dapat dibaca. Silakan foto ulang atau isi manual.",
        )

    return {
        "amount": ocr_result["amount"],
        "transaction_time": ocr_result["transaction_time"],
        "transaction_id": ocr_result["transaction_id"],
        "source": ocr_result["source"],
        "confidence": ocr_result["confidence"],
        "method_used": method_used,
        "image_sha256": image_sha256,
        "image_phash": image_phash,
        "warnings": ocr_result["warnings"],
    }


@app.exception_handler(APIError)
async def api_error_handler(_request: Request, exc: APIError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": {"code": exc.code, "message": exc.message}},
    )


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, _exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Permintaan tidak valid atau field wajib belum lengkap.",
            },
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = "NOT_FOUND" if exc.status_code == 404 else f"HTTP_{exc.status_code}"
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": {"code": code, "message": str(exc.detail)}},
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "error": {
                "code": "INTERNAL_ERROR",
                "message": "Terjadi kesalahan internal pada layanan AI.",
            },
        },
    )


@app.get("/health")
def health() -> dict[str, Any]:
    if not is_ocr_ready():
        raise APIError(
            503,
            "AI_UNAVAILABLE",
            "Engine OCR atau layanan LLM belum siap menerima permintaan.",
        )
    return {
        "status": "ok",
        "service": "esbe-ai-extractor",
        "ocr_ready": True,
        "llm_fallback_ready": is_llm_fallback_ready(),
        "timestamp": datetime.now(WIB).isoformat(timespec="seconds"),
    }


@app.post("/extract", dependencies=[Depends(verify_api_key)])
async def extract(file: UploadFile = File(...)) -> dict[str, Any]:
    content = await _read_upload_bounded(file, MAX_FILE_BYTES)
    if not content:
        raise APIError(400, "INVALID_IMAGE", "Gambar kosong atau rusak.")

    try:
        with Image.open(BytesIO(content)) as image:
            if image.format not in SUPPORTED_FORMATS:
                raise APIError(
                    415,
                    "UNSUPPORTED_MEDIA_TYPE",
                    "Gunakan gambar JPG, PNG, atau WEBP.",
                )
            if image.width * image.height > MAX_IMAGE_PIXELS:
                raise APIError(413, "IMAGE_TOO_LARGE", "Resolusi gambar terlalu besar.")
            photo = ImageOps.exif_transpose(image).convert("RGB")
    except APIError:
        raise
    except Image.DecompressionBombError as exc:
        raise APIError(413, "IMAGE_TOO_LARGE", "Resolusi gambar terlalu besar.") from exc
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise APIError(400, "INVALID_IMAGE", "Gambar kosong atau rusak.") from exc

    image_sha256, image_phash = compute_image_hashes(content, photo)
    data = await run_in_threadpool(_run_extraction_sync, photo, image_sha256, image_phash)
    return {"success": True, "data": data}

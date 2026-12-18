import json
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from PIL import Image

PROMPT = """Baca gambar bukti pembayaran (QRIS atau transfer bank Indonesia) ini.
Ekstrak HANYA data yang terlihat jelas. JANGAN menebak nilai yang buram atau tidak ada — isi null.
transaction_time WAJIB diekstrak jika tanggal DAN jam terlihat pada bukti, termasuk format lokal Indonesia.
Jika hanya tanggal yang terlihat tanpa jam, isi transaction_time dengan null; jangan mengarang jam atau memakai 00:00.
Balas HANYA JSON valid dengan format persis:
{
  "amount": <integer Rupiah tanpa titik/koma atau null>,
  "transaction_time": "<YYYY-MM-DDTHH:MM:SS+07:00 atau null>",
  "transaction_id": "<kode referensi/NMID/RRN atau null>",
  "source": "<'QRIS' atau 'transfer' atau null>",
  "confidence": <angka 0.0 sampai 1.0>
}"""

JSON_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)
PLACEHOLDER_VALUES = {"", "null", "none", "n/a", "na", "-", "unknown", "tidak diketahui"}
WIB = timezone(timedelta(hours=7))


class LlmFallbackError(Exception):
    """Error terkontrol dari fallback LLM (timeout / kuota / tidak tersedia)."""

    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def _clean_optional_str(value: object) -> Optional[str]:
    if not isinstance(value, str):
        return None
    cleaned = value.strip()
    if cleaned.lower() in PLACEHOLDER_VALUES:
        return None
    return cleaned


def _normalize_transaction_time(value: Optional[str]) -> Optional[str]:
    if not value:
        return None
    normalized = re.sub(r"\s+(?:WIB)$", "", value, flags=re.IGNORECASE).strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", normalized):
        return None
    if normalized.endswith(("Z", "z")):
        normalized = normalized[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(normalized)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=WIB)
    else:
        parsed = parsed.astimezone(WIB)
    return parsed.isoformat(timespec="seconds")


def build_confidence_and_warnings(
    amount: Optional[int],
    transaction_time: Optional[str],
    transaction_id: Optional[str],
    source: Optional[str],
    base_conf: float,
    field_confidences: Optional[dict[str, float]] = None,
    is_blurry: bool = False,
) -> tuple[dict[str, float], list[str]]:
    """Menerapkan aturan No Guessing: field null wajib confidence 0.0 dan masuk warnings."""
    overrides = field_confidences or {}

    def _score(key: str, present: bool) -> float:
        if not present:
            return 0.0
        raw = overrides.get(key, base_conf)
        return round(max(0.0, min(1.0, float(raw))), 2)

    confidence = {
        "amount": _score("amount", amount is not None),
        "transaction_time": _score("transaction_time", transaction_time is not None),
        "transaction_id": _score("transaction_id", transaction_id is not None),
        "source": _score("source", source is not None),
    }

    warnings: list[str] = []
    if amount is None:
        warnings.append("UNREADABLE_AMOUNT")
    if transaction_time is None:
        warnings.append("UNREADABLE_TIME")
    if transaction_id is None:
        warnings.append("UNREADABLE_TRANSACTION_ID")
    if source is None:
        warnings.append("UNREADABLE_SOURCE")
    if is_blurry:
        warnings.append("BLURRY_IMAGE")
    return confidence, warnings


def parse_llm_json(raw_text: str, is_blurry: bool = False) -> dict[str, Any]:
    """Mengurai JSON keluaran LLM dengan validasi ketat dan aturan anti-tebakan."""
    cleaned = JSON_FENCE_RE.sub("", (raw_text or "{}").strip())
    payload = json.loads(cleaned)

    raw_amount = payload.get("amount")
    amount = (
        int(raw_amount)
        if not isinstance(raw_amount, bool) and isinstance(raw_amount, (int, float)) and raw_amount > 0
        else None
    )

    raw_time = _clean_optional_str(payload.get("transaction_time"))
    transaction_time = _normalize_transaction_time(raw_time)

    transaction_id = _clean_optional_str(payload.get("transaction_id"))

    raw_source = _clean_optional_str(payload.get("source"))
    source = None
    if raw_source:
        norm = raw_source.lower()
        if any(k in norm for k in ("qris", "gopay", "dana", "ovo", "shopeepay", "linkaja")):
            source = "QRIS"
        elif any(k in norm for k in ("transfer", "bca", "bri", "bni", "mandiri", "bsi", "seabank", "jago", "jateng", "btn", "muamalat")):
            source = "transfer"

    raw_conf = payload.get("confidence", 0.85)
    base_conf = (
        float(raw_conf)
        if not isinstance(raw_conf, bool) and isinstance(raw_conf, (int, float))
        else 0.85
    )

    confidence, warnings = build_confidence_and_warnings(
        amount=amount,
        transaction_time=transaction_time,
        transaction_id=transaction_id,
        source=source,
        base_conf=base_conf,
        is_blurry=is_blurry,
    )
    return {
        "amount": amount,
        "transaction_time": transaction_time,
        "transaction_id": transaction_id,
        "source": source,
        "confidence": confidence,
        "warnings": warnings,
    }


class LlmFallbackExtractor:
    """Fallback ekstraksi bukti memakai Gemini Vision dengan timeout & error guard."""

    def __init__(
        self,
        api_key: str,
        model_name: Optional[str] = None,
        timeout_sec: int = 20,
    ):
        self._api_key = api_key
        self._model_name = model_name or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        self._timeout_sec = timeout_sec
        self._client = None

    def _get_client(self):
        if self._client is None:
            try:
                from google import genai
                from google.genai import types
            except ImportError as exc:
                raise LlmFallbackError(
                    503,
                    "AI_UNAVAILABLE",
                    "Dependensi google-genai belum terpasang untuk LLM fallback.",
                ) from exc
            self._client = genai.Client(
                api_key=self._api_key,
                http_options=types.HttpOptions(timeout=self._timeout_sec * 1000),
            )
        return self._client

    def extract(self, image: Image.Image, is_blurry: bool = False) -> dict[str, Any]:
        client = self._get_client()
        try:
            response = client.models.generate_content(
                model=self._model_name,
                contents=[PROMPT, image],
            )
        except TimeoutError as exc:
            raise LlmFallbackError(504, "AI_TIMEOUT", "Waktu pemrosesan layanan AI habis.") from exc
        except Exception as exc:
            msg = str(exc).lower()
            if "timeout" in msg or "timed out" in msg:
                raise LlmFallbackError(504, "AI_TIMEOUT", "Waktu pemrosesan layanan AI habis.") from exc
            if any(code in msg for code in ("429", "resource_exhausted", "quota", "rate limit", "503", "unavailable")):
                raise LlmFallbackError(
                    503,
                    "AI_UNAVAILABLE",
                    "Layanan LLM fallback sedang mencapai batas kuota atau tidak tersedia.",
                ) from exc
            raise LlmFallbackError(
                503,
                "AI_UNAVAILABLE",
                "Layanan LLM fallback gagal memproses bukti pembayaran.",
            ) from exc

        try:
            return parse_llm_json(response.text or "{}", is_blurry=is_blurry)
        except (ValueError, TypeError) as exc:
            raise LlmFallbackError(
                503,
                "AI_UNAVAILABLE",
                "Respons LLM fallback tidak valid.",
            ) from exc

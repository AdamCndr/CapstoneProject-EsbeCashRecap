import math
import re
from typing import Any, Dict, List

try:
    from .receipt_parser import clean_nominal, without_fee_amounts
except ImportError:
    from receipt_parser import clean_nominal, without_fee_amounts

# Karakter noise yang sering muncul di status bar HP hasil OCR (ikon sinyal/baterai/huruf asing)
_NON_ASCII_NOISE_RE = re.compile(r"[^\x20-\x7E·\n]")
_MULTI_SPACE_RE = re.compile(r"[ \t]+")

# Regex kandidat nominal dari teks OCR (mendukung Rp/IDR, angka ribuan bertitik/koma, dan angka >= 3 digit)
_CANDIDATE_RE = re.compile(
    r"(?:(rp\.?|idr)\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[,.]00)?|\d{3,8}(?:[,.]00)?)",
    flags=re.IGNORECASE,
)

_POS_KEYWORDS = (
    "total transaksi", "total bayar", "total pembayaran", "nominal transaksi",
    "nominal", "jumlah bayar", "jumlah transfer", "pembayaran qris berhasil",
    "berhasil bayar", "terbayar ke", "amount", "total", "pembayaran diterima",
)
_NEG_KEYWORDS = (
    "biaya admin", "admin", "saldo", "cicil", "cobain dana", "coin", "coins",
    "poin", "point", "cashback", "diskon", "potongan", "hemat", "penghematan",
    "voucher", "biller", "merchant pan", "merchant id", "terminal", "pan",
    "solo", "57126", "no. ref", "ref id", "rrn", "id ",
)
_TIME_CONTEXT_RE = re.compile(r"(?:\d{1,2}[:.]\d{2}|wib|wita|wit|202\d)", flags=re.IGNORECASE)


def preprocess_ocr_text(raw_text: str) -> str:
    """Membersihkan dan menormalisasi teks mentah OCR sebelum masuk ke vectorizer ML/DL."""
    if not isinstance(raw_text, str):
        return ""
    text = raw_text.replace("|", " \n ")
    text = _NON_ASCII_NOISE_RE.sub(" ", text)
    text = text.lower()

    # Masking pola angka spesifik agar model mempelajari pola layout/kata kunci, bukan menghafal nominal/tanggal
    text = re.sub(r"\b\d{4}[-/]\d{2}[-/]\d{2}\b", " <tgl> ", text)
    text = re.sub(r"\b\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\b", " <tgl> ", text)
    text = re.sub(r"\b\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\b", " <jam> ", text)
    text = re.sub(r"\b\d{9,}\b", " <id_panjang> ", text)
    text = re.sub(r"(?:rp\.?|idr)\s*\d[\d.,]*", " <nominal> ", text)
    text = re.sub(r"\b\d+\b", " <angka> ", text)

    text = _MULTI_SPACE_RE.sub(" ", text)
    text = re.sub(r"\n+", " \n ", text)
    return text.strip()


def extract_nominal_candidates(raw_text: str) -> List[Dict[str, Any]]:
    """Mengekstrak seluruh kandidat angka nominal beserta fitur kontekstual untuk model ML/DL."""
    if not isinstance(raw_text, str) or not raw_text.strip():
        return []

    text = without_fee_amounts(raw_text).replace("|", " | ")
    total_len = max(len(text), 1)
    raw_candidates: List[Dict[str, Any]] = []

    for match in _CANDIDATE_RE.finditer(text):
        prefix = (match.group(1) or "").lower()
        num_str = match.group(2)
        val = clean_nominal(num_str)
        if val is None:
            continue

        start, end = match.span()
        # Abaikan jika menempel langsung di dalam angka yang lebih panjang (mis. bagian dari RRN/PAN)
        char_before = text[start - 1] if start > 0 else " "
        char_after = text[end] if end < len(text) else " "
        if char_before.isdigit() or char_after.isdigit():
            continue
        # Abaikan tahun 2024-2029 yang tidak berawalan Rp/IDR
        if not prefix and 2020 <= val <= 2035:
            continue
        # Abaikan kode pos 57126 jika tidak berawalan Rp/IDR
        if not prefix and val == 57126:
            continue

        ctx_before = text[max(0, start - 70):start].lower()
        ctx_after = text[end:min(len(text), end + 70)].lower()
        ctx_line = text[max(0, text.rfind("|", 0, start) + 1):min(len(text), text.find("|", end) if text.find("|", end) != -1 else len(text))].lower()

        has_pos_before = any(kw in ctx_before for kw in _POS_KEYWORDS)
        has_neg_before = any(kw in ctx_before for kw in _NEG_KEYWORDS)
        has_neg_after = any(kw in ctx_after for kw in _NEG_KEYWORDS)
        has_neg_line = any(kw in ctx_line for kw in _NEG_KEYWORDS)
        after_terbayar_ke = ("terbayar ke" in text[:start].lower() or "fotocopy esbe" in text[:start].lower())
        before_terbayar_ke = ("terbayar ke" in text[end:].lower())
        looks_like_time = bool(_TIME_CONTEXT_RE.search(text[max(0, start - 6):min(len(text), end + 6)])) and not prefix

        raw_candidates.append({
            "value": val,
            "raw_token": match.group(0).strip(),
            "features": {
                "log_val": math.log10(max(val, 1)),
                "is_multiple_500": float(val % 500 == 0),
                "is_multiple_1000": float(val % 1000 == 0),
                "has_rp_prefix": float("rp" in prefix),
                "has_idr_prefix": float("idr" in prefix),
                "has_thousands_sep": float("." in num_str or "," in num_str),
                "has_decimal_00": float(num_str.endswith(".00") or num_str.endswith(",00")),
                "pos_ratio": start / total_len,
                "has_pos_before": float(has_pos_before),
                "has_neg_before": float(has_neg_before),
                "has_neg_after": float(has_neg_after),
                "has_neg_line": float(has_neg_line),
                "after_terbayar_ke": float(after_terbayar_ke),
                "before_terbayar_ke": float(before_terbayar_ke),
                "looks_like_time": float(looks_like_time),
                "digit_len": float(len(str(val))),
            },
        })

    if not raw_candidates:
        return []

    max_val = max(c["value"] for c in raw_candidates)
    n_cand = len(raw_candidates)
    for idx, c in enumerate(raw_candidates):
        c["features"]["is_max_val"] = float(c["value"] == max_val)
        c["features"]["is_first_currency"] = float(
            idx == next((k for k, x in enumerate(raw_candidates) if x["features"]["has_rp_prefix"] or x["features"]["has_idr_prefix"]), -1)
        )
        c["features"]["cand_rank_ratio"] = idx / max(n_cand - 1, 1)
        c["features"]["num_candidates"] = float(n_cand)

    return raw_candidates


CANDIDATE_FEATURE_NAMES = [
    "log_val",
    "is_multiple_500",
    "is_multiple_1000",
    "has_rp_prefix",
    "has_idr_prefix",
    "has_thousands_sep",
    "has_decimal_00",
    "pos_ratio",
    "has_pos_before",
    "has_neg_before",
    "has_neg_after",
    "has_neg_line",
    "after_terbayar_ke",
    "before_terbayar_ke",
    "looks_like_time",
    "digit_len",
    "is_max_val",
    "is_first_currency",
    "cand_rank_ratio",
    "num_candidates",
]


def candidates_to_matrix(candidates: List[Dict[str, Any]]) -> List[List[float]]:
    """Mengubah daftar kandidat menjadi matriks fitur numerik terurut sesuai CANDIDATE_FEATURE_NAMES."""
    return [[c["features"][name] for name in CANDIDATE_FEATURE_NAMES] for c in candidates]

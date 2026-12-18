import re
from typing import Optional, Dict, Any, Sequence, List, Tuple

_MONTH_MAP = {
    "jan": "01", "januari": "01", "january": "01",
    "feb": "02", "februari": "02", "february": "02",
    "mar": "03", "maret": "03", "march": "03",
    "apr": "04", "april": "04",
    "mei": "05", "may": "05",
    "jun": "06", "juni": "06", "june": "06",
    "jul": "07", "juli": "07", "july": "07",
    "agu": "08", "agust": "08", "agustus": "08", "aug": "08", "august": "08",
    "sep": "09", "sept": "09", "september": "09",
    "okt": "10", "oktober": "10", "oct": "10", "october": "10",
    "nov": "11", "nop": "11", "november": "11", "nopember": "11",
    "des": "12", "desember": "12", "dec": "12", "december": "12",
}

_MONTH_PATTERN = "|".join(sorted(_MONTH_MAP.keys(), key=len, reverse=True))

_NON_PAYMENT_LINE_RE = re.compile(
    r'\b(biaya\s*admin|admin|saldo|coin|coins|poin|point|cashback|diskon|potongan|fee|merchant\s*pan|pan)\b',
    flags=re.IGNORECASE,
)

_FEE_AMOUNT_RE = re.compile(
    r'\b(?:fee|biaya\s*(?:admin(?:istrasi)?|transfer|layanan))'
    r'\s*[:=]?\s*(?:\|\s*)?(?:(?:rp\.?|idr)\s*)?\d+(?:[.,]\d+)*',
    re.IGNORECASE,
)

# Urutan prioritas penting: cek pengirim/aplikasi sebelum acquirer merchant (BSI sering muncul sebagai acquirer)
_SUMBER_PATTERNS: List[Tuple[str, str]] = [
    ("BCA Syariah", r'\bbca\s*syariah\b'),
    ("BCA Digital", r'\b(?:bca\s*digital|blu\s*by\s*bca)\b'),
    ("BCA", r'\b(?:mybca|bca\s*mobile|grup\s*bca|bca)\b'),
    ("Bank Jateng", r'\b(?:bank\s*jateng|bima)\b'),
    ("Bank Jago", r'\b(?:bank\s*jago|jago)\b'),
    ("Bank Muamalat", r'\b(?:bank\s*muamalat|muamalat)\b'),
    ("BRI", r'\b(?:brimo|bank\s*bri|bri)\b'),
    ("Mandiri", r'\b(?:livin|bank\s*mandiri|bankmandiri|mandiri)\b'),
    ("BNI", r'\b(?:wondr|bank\s*bni|bni)\b'),
    ("BTN", r'\b(?:bank\s*btn|btn)\b'),
    ("SeaBank", r'\bseabank\b'),
    ("SuperBank", r'\bsuperbank\b'),
    ("GoPay", r'\bgopay\b'),
    ("ShopeePay", r'\b(?:shopeepay|shopee)\b'),
    ("DANA", r'(?<!sumber\s)\bdana\b'),
    ("OVO", r'\bovo\b'),
    ("LinkAja", r'\blinkaja\b'),
]


def group_lines_from_rapidocr(
    txts: Sequence[str],
    boxes: Optional[Sequence[Any]] = None,
    y_tolerance_ratio: float = 0.6,
) -> str:
    """Mengelompokkan deteksi RapidOCR per baris horizontal agar label & nilai 2-kolom sejajar."""
    if not txts:
        return ""
    if boxes is None or len(boxes) != len(txts):
        return "\n".join(str(t) for t in txts)

    items = []
    for txt, box in zip(txts, boxes):
        xs = [float(pt[0]) for pt in box]
        ys = [float(pt[1]) for pt in box]
        y_min, y_max = min(ys), max(ys)
        items.append({
            "txt": str(txt).strip(),
            "x_min": min(xs),
            "y_center": (y_min + y_max) / 2.0,
            "height": max(y_max - y_min, 8.0),
        })

    items.sort(key=lambda it: (it["y_center"], it["x_min"]))

    lines: List[List[dict]] = []
    for item in items:
        if not item["txt"]:
            continue
        if not lines:
            lines.append([item])
            continue
        last_line = lines[-1]
        ref_y = sum(x["y_center"] for x in last_line) / len(last_line)
        ref_h = max(sum(x["height"] for x in last_line) / len(last_line), item["height"])
        if abs(item["y_center"] - ref_y) <= ref_h * y_tolerance_ratio:
            last_line.append(item)
        else:
            lines.append([item])

    return "\n".join(
        " ".join(tok["txt"] for tok in sorted(line, key=lambda x: x["x_min"]))
        for line in lines
    )


def clean_nominal(raw_text: str) -> Optional[int]:
    """Mengubah string nominal (misal 'Rp 25.000,00' atau 'IDR120,000.00') menjadi integer."""
    text = raw_text.strip()
    # Hapus akhiran desimal ,00 / .00 atau ,- / .-
    text = re.sub(r'[,.]-$', '', text)
    text = re.sub(r'[,.]00\b', '', text)
    # Ambil hanya digit
    digits = re.sub(r'[^\d]', '', text)
    if digits:
        val = int(digits)
        # Filter kewajaran nominal transaksi UMKM (Rp 100 - Rp 50.000.000)
        if 100 <= val <= 50_000_000:
            return val
    return None


def without_fee_amounts(text: str) -> str:
    """Hapus nilai yang melekat pada label biaya, termasuk di baris OCR berikutnya."""
    return _FEE_AMOUNT_RE.sub(' ', text)


def extract_nominal(text: str) -> Optional[int]:
    """Mencari nominal pembayaran utama pada teks struk QRIS/Transfer."""
    text = without_fee_amounts(text)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    clean_lines_text = "\n".join(line for line in lines if not _NON_PAYMENT_LINE_RE.search(line))
    search_space = clean_lines_text if clean_lines_text else text

    # Prioritas 1: Pola dengan kata kunci eksplisit (mendukung Rp/IDR dan nominal ratusan)
    priority_patterns = [
        r'(?:total\s*(?:bayar|pembayaran|transaksi)?|nominal\s*(?:transaksi|pembayaran)?|jumlah\s*(?:bayar|transfer)?|amount)\s*[:\-]?\s*(?:(?:rp\.?|idr)\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[,.]00)?|\d{3,8}(?:[,.]00)?)',
    ]
    for pattern in priority_patterns:
        matches = re.findall(pattern, search_space, flags=re.IGNORECASE)
        for m in matches:
            val = clean_nominal(m)
            if val is not None:
                return val

    # Prioritas 1b: Layout DANA (saldo DANA muncul di atas 'Terbayar ke / Menunggu hasil transaksi', nominal transaksi muncul setelahnya)
    dana_match = re.search(
        r'(?:terbayar\s*ke|menunggu\s*hasil\s*transaksi\.?)[\s\S]{0,160}?(?:rp\.?|idr)\s*(\d{1,3}(?:[.,]\d{3})+(?:[,.]00)?|\d{3,8}(?:[,.]00)?)',
        search_space,
        flags=re.IGNORECASE,
    )
    if dana_match:
        val = clean_nominal(dana_match.group(1))
        if val is not None:
            return val

    # Prioritas 2: Pola mata uang eksplisit (Rp / IDR dengan atau tanpa spasi, misal GoPay/BCA)
    currency_pattern = r'(?:rp\.?|idr)\s*(\d{1,3}(?:[.,]\d{3})+(?:[,.]00)?|\d{3,8}(?:[,.]00)?)'
    currency_matches = re.findall(currency_pattern, search_space, flags=re.IGNORECASE)
    for m in currency_matches:
        val = clean_nominal(m)
        if val is not None:
            return val

    # Prioritas 3: Fallback mencari angka berformat ribuan terbesar pada baris pembayaran
    fallback_matches = re.findall(r'(?<!\w)(\d{1,3}(?:[.,]\d{3})+)(?!\w)', search_space)
    candidates = [clean_nominal(m) for m in fallback_matches]
    valid_candidates = [c for c in candidates if c is not None]
    return max(valid_candidates) if valid_candidates else None


def extract_waktu(text: str) -> Optional[str]:
    """Mengekstrak tanggal dan jam transaksi dari teks struk."""
    patterns = [
        # Format ISO: 2026-10-24 13:07:15
        r'(\d{4}-\d{2}-\d{2}(?:[\sT·]+\d{2}:\d{2}(?::\d{2})?)?)',
        # Format nama bulan: 24 Okt 2026 13:07:15, 12 Oct2026 09:24:50, 13 Okt 2026·15:30:39 WIB
        rf'(\d{{1,2}}[\s/\-]*(?:{_MONTH_PATTERN})[\s/\-]*\d{{2,4}}(?:[\s,T·\-]*\d{{1,2}}[:.]\d{{2}}(?:[:.]\d{{2}})?)?)',
        # Format numerik DD/MM/YYYY atau DD-MM-YYYY (opsional jam setelah spasi, T, ·, atau -)
        r'(\d{1,2}[/\-]\d{1,2}[/\-]\d{2,4}(?:[\s,T·\-]+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?)?)',
    ]
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            return match.group(1).strip()
    return None


def extract_tanggal_iso(text: str) -> Optional[str]:
    """Menormalisasi tanggal transaksi yang diekstrak menjadi format YYYY-MM-DD."""
    iso_match = re.search(r'\b(\d{4})-(\d{2})-(\d{2})\b', text)
    if iso_match:
        return f"{iso_match.group(1)}-{iso_match.group(2)}-{iso_match.group(3)}"

    named_match = re.search(
        rf'\b(\d{{1,2}})[\s/\-]*({_MONTH_PATTERN})[\s/\-]*(\d{{2,4}})\b',
        text,
        flags=re.IGNORECASE,
    )
    if named_match:
        day = int(named_match.group(1))
        month = _MONTH_MAP.get(named_match.group(2).lower())
        year = named_match.group(3)
        if len(year) == 2:
            year = f"20{year}"
        if month and 1 <= day <= 31:
            return f"{year}-{month}-{day:02d}"

    num_match = re.search(r'\b(\d{1,2})[/\-](\d{1,2})[/\-](\d{2,4})\b', text)
    if num_match:
        day = int(num_match.group(1))
        month = int(num_match.group(2))
        year = num_match.group(3)
        if len(year) == 2:
            year = f"20{year}"
        if 1 <= month <= 12 and 1 <= day <= 31:
            return f"{year}-{month:02d}-{day:02d}"

    return None


def extract_id_transaksi(text: str) -> Optional[str]:
    """Mengekstrak Nomor Referensi / RRN / ID Transaksi dari struk."""
    patterns = [
        r'(?:no\.?\s*ref(?:erensi)?\.?|ref\s*id|id\s*transaksi|rrn|kode\s*referensi|transaction\s*id|ref\s*no\.?)\s*[:.\-]?\s*([A-Z0-9\-]{6,32})',
    ]
    for pattern in patterns:
        for match in re.finditer(pattern, text, flags=re.IGNORECASE):
            candidate = match.group(1).strip().strip(".-:")
            # Pastikan mengandung angka agar tidak menangkap kata biasa (mis. 'Berhasil', 'Lihat')
            if len(candidate) >= 6 and any(ch.isdigit() for ch in candidate):
                return candidate
    return None


def extract_sumber_pembayaran(text: str) -> Optional[str]:
    """Mengekstrak nama bank / e-wallet pengirim pembayaran dengan urutan prioritas aman."""
    for label, pattern in _SUMBER_PATTERNS:
        if re.search(pattern, text, flags=re.IGNORECASE):
            return label

    # Tanda khas UI struk DANA jika logo teks 'DANA' tidak ikut terbaca OCR
    if re.search(r'\bterbayar\s*ke\b', text, flags=re.IGNORECASE) and re.search(r'\bdetail\s*transaksi\b', text, flags=re.IGNORECASE):
        return "DANA"

    # BSI hanya dianggap sumber pembayaran jika tidak muncul hanya sebagai acquirer/merchant
    filtered_lines = [
        line for line in text.splitlines()
        if not re.search(r'\b(?:acquirer|pengakuisisi|fotocopy\s*esbe)\b', line, flags=re.IGNORECASE)
    ]
    filtered_text = "\n".join(filtered_lines)
    if re.search(r'\b(?:bank\s*syariah\s*indonesia|bsi)\b', filtered_text, flags=re.IGNORECASE):
        return "BSI"

    return None


def parse_receipt_text(raw_text: str) -> Dict[str, Any]:
    """Menggabungkan seluruh ekstraksi field dari teks mentah OCR."""
    return {
        "nominal": extract_nominal(raw_text),
        "waktu": extract_waktu(raw_text),
        "tanggal": extract_tanggal_iso(raw_text),
        "id_transaksi": extract_id_transaksi(raw_text),
        "sumber_pembayaran": extract_sumber_pembayaran(raw_text),
    }


def extract_rapidocr_items(ocr_result: Any) -> Tuple[List[str], Optional[List[Any]], List[float]]:
    """Menormalisasi output rapidocr (v2+ object) maupun rapidocr_onnxruntime (tuple list)."""
    if ocr_result is None:
        return [], None, []

    # Format rapidocr >= 2.0 (objek dengan atribut .txts, .boxes, .scores)
    if hasattr(ocr_result, "txts"):
        txts = [str(t) for t in (ocr_result.txts or [])]
        boxes = list(ocr_result.boxes) if getattr(ocr_result, "boxes", None) is not None else None
        raw_scores = getattr(ocr_result, "scores", None)
        scores = [float(s) for s in raw_scores] if raw_scores is not None else []
        return txts, boxes, scores

    # Format rapidocr_onnxruntime (tuple (results, elapse) atau list of [box, text, score])
    items = ocr_result[0] if isinstance(ocr_result, tuple) and len(ocr_result) >= 1 else ocr_result
    if not items:
        return [], None, []

    txts: List[str] = []
    boxes: List[Any] = []
    scores: List[float] = []
    for entry in items:
        if not isinstance(entry, (list, tuple)) or len(entry) < 2:
            continue
        boxes.append(entry[0])
        txts.append(str(entry[1]))
        if len(entry) >= 3 and entry[2] is not None:
            try:
                scores.append(float(entry[2]))
            except (TypeError, ValueError):
                pass
    return txts, (boxes if len(boxes) == len(txts) else None), scores


def parse_rapidocr_result(ocr_result: Any) -> Tuple[Dict[str, Any], str]:
    """Mem-parsing objek hasil RapidOCR menggunakan pengelompokan baris berbasis koordinat box."""
    txts, boxes, _ = extract_rapidocr_items(ocr_result)
    grouped_text = group_lines_from_rapidocr(txts, boxes)
    return parse_receipt_text(grouped_text), grouped_text

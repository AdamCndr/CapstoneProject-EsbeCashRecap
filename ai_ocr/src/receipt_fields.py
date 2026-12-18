import re
from datetime import datetime, timedelta, timezone

from .receipt_parser import extract_tanggal_iso


WIB = timezone(timedelta(hours=7))
TOTAL_LABEL = re.compile(
    r"^total(?:\s*(?:pembayaran|bayar|transaksi|transfer))?\s*[:=]?\s*(.*)$",
    re.IGNORECASE,
)
AMOUNT_LABEL = re.compile(
    r"^(?:amount|nominal(?:\s+(?:transaksi|transfer))?|jumlah\s+(?:bayar|pembayaran|transfer))"
    r"\b\s*[:=]?\s*(.*)$",
    re.IGNORECASE,
)
REFERENCE_LABEL = re.compile(
    r"^(?:(?:no\.?|nomor|id)\s*(?:ref(?:erensi)?|transaksi)|rrn|transaction\s*id|"
    r"(?:referensi|ref(?:erence)?)(?:\s+(?:no\.?|number))?)(?=$|[^a-z])\s*[:#=]?\s*(.*)$",
    re.IGNORECASE,
)
TRANSFER_SUCCESS = re.compile(r"transfer\s*(?:successful|berhasil)\b", re.IGNORECASE)
BENEFICIARY_LABEL = re.compile(r"(?:beneficiary\s*name|nama\s*penerima)\b", re.IGNORECASE)
PAID_TO_HEADING = re.compile(r"^(?i:successfully\s*paid\s*to)(?=\s|[A-Z0-9]|$)")
RUPIAH_PREFIX = re.compile(r"^(?:rp\.?|idr)\s*(?:[-:]\s*)?\d", re.IGNORECASE)
RUPIAH = re.compile(
    r"(?:(?:rp\.?|idr)\s*(?:[-:]\s*)?)?([0-9]{1,3}(?:[., ][0-9]{3})+|[0-9]+)"
    r"(?:\s*[.,]\s*(?:00|-))?",
    re.IGNORECASE,
)
CURRENCY_AMOUNT = re.compile(
    r"(?:rp\.?|idr)\s*(?:[-:]\s*)?([0-9]{1,3}(?:[., ][0-9]{3})+|[0-9]+)"
    r"(?:\s*[.,]\s*(?:00|-))?",
    re.IGNORECASE,
)
DATE_AND_TIME = re.compile(
    r"\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
    r"\d{1,2}[ \t]*[A-Za-z]{3,9}[ \t]*\d{2,4})[T,\s·]*"
    r"(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\b"
)


def labeled_values(lines, label):
    """Ambil teks setelah label. OCR kadang memisahkan label dan nilainya."""
    values = []
    for index, line in enumerate(lines):
        match = label.fullmatch(line)
        if not match:
            continue

        value = match[1].strip()
        if not value and index + 1 < len(lines):
            value = lines[index + 1]
        values.append(value)
    return values


def rupiah_values(values):
    amounts = set()
    for value in values:
        match = RUPIAH.fullmatch(value)
        if match:
            amount = int(re.sub(r"[., ]", "", match[1]))
            if 0 < amount < 10**13:
                amounts.add(amount)
    return amounts


def transfer_summary_amount(lines):
    for index, line in enumerate(lines):
        transfer = TRANSFER_SUCCESS.search(line)
        if not transfer:
            continue

        summary = [line[transfer.end() :]]
        for summary_line in lines[index + 1 :]:
            beneficiary = BENEFICIARY_LABEL.search(summary_line)
            if beneficiary:
                summary.append(summary_line[: beneficiary.start()])
                return prefixed_amount_values(" ".join(summary))
            summary.append(summary_line)
        return set()
    return set()


def prefixed_amount_values(text):
    amounts = set()
    for match in CURRENCY_AMOUNT.finditer(text):
        amount = int(re.sub(r"[., ]", "", match[1]))
        if 0 < amount < 10**13:
            amounts.add(amount)
    return amounts


def read_transaction_time(text):
    match = DATE_AND_TIME.search(text)
    if not match:
        return None

    date, hour, minute, second = match.groups()
    date = extract_tanggal_iso(date)
    if date is None:
        return None
    time = f"{int(hour):02d}:{minute}:{second or '00'}"
    try:
        parsed = datetime.strptime(f"{date} {time}", "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None
    return parsed.replace(tzinfo=WIB).isoformat()


def read_receipt(lines):
    """Ubah baris teks OCR menjadi data yang dipahami backend Express."""
    lines = [line.strip() for line in lines if line.strip()]
    text = "\n".join(lines)

    # Total bayar lebih diutamakan daripada nominal sebelum biaya admin.
    amounts = rupiah_values(labeled_values(lines, TOTAL_LABEL))
    if not amounts:
        amounts = rupiah_values(labeled_values(lines, AMOUNT_LABEL))
    if not amounts:
        amounts = transfer_summary_amount(lines)
    if not amounts:
        # Ringkasan GoPay menaruh nominal tepat sebelum tulisan "Successfully paid to".
        amounts = rupiah_values(
            amount_line
            for amount_line, next_line in zip(lines, lines[1:])
            if RUPIAH_PREFIX.match(amount_line) and PAID_TO_HEADING.match(next_line)
        )
    amount = next(iter(amounts)) if len(amounts) == 1 else None

    references = {
        value
        for value in labeled_values(lines, REFERENCE_LABEL)
        if re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9/-]{3,99}", value)
        and any(character.isdigit() for character in value)
    }
    reference = next(iter(references)) if len(references) == 1 else None

    source = None
    if re.search(r"qris\b", text, re.IGNORECASE):
        source = "QRIS"
    elif re.search(r"\btransfer(?:successful|berhasil|method)?\b", text, re.IGNORECASE):
        source = "transfer"
    elif re.search(r"gopay\s*coins", text, re.IGNORECASE):
        source = "GoPay"

    data = {
        "amount": amount,
        "transaction_time": read_transaction_time(text),
        "transaction_id": reference,
        "source": source,
    }
    data["warnings"] = [
        f"UNREADABLE_{field.upper()}"
        for field in ("amount", "transaction_time", "transaction_id")
        if data[field] is None
    ]
    return data

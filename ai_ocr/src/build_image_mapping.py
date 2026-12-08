import argparse
import re
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Tuple

import pandas as pd
from rapidocr import RapidOCR

from preprocess_receipt import ReceiptPreprocessor
from receipt_parser import parse_rapidocr_result

BASE_DIR = Path(__file__).resolve().parent.parent


def _extract_wa_date(filename: str) -> str:
    match = re.search(r'(\d{4}-\d{2}-\d{2})', filename)
    return match.group(1) if match else ""


def _hungarian_max_weight(weights: List[List[float]]) -> List[int]:
    """Algoritma Hungarian (O(N^3)) murni Python untuk pencocokan 1-ke-1 bobot maksimum."""
    n_rows = len(weights)
    n_cols = len(weights[0]) if n_rows else 0
    n = max(n_rows, n_cols)
    max_w = max((max(row) for row in weights), default=0.0)

    # Ubah masalah maksimisasi menjadi minimisasi biaya non-negatif
    cost = [[0.0] * (n + 1) for _ in range(n + 1)]
    for i in range(n_rows):
        for j in range(n_cols):
            cost[i + 1][j + 1] = max_w - weights[i][j]

    u = [0.0] * (n + 1)
    v = [0.0] * (n + 1)
    p = [0] * (n + 1)
    way = [0] * (n + 1)

    for i in range(1, n + 1):
        p[0] = i
        j0 = 0
        minv = [float("inf")] * (n + 1)
        used = [False] * (n + 1)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = float("inf")
            j1 = 0
            for j in range(1, n + 1):
                if not used[j]:
                    cur = cost[i0][j] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(n + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    assignment = [-1] * n_rows
    for j in range(1, n + 1):
        if p[j] != 0 and p[j] - 1 < n_rows and j - 1 < n_cols:
            assignment[p[j] - 1] = j - 1
    return assignment


def build_mapping(images_dir: Path, gt_csv_path: Path, output_map_path: Path) -> pd.DataFrame:
    gt_df = pd.read_csv(gt_csv_path, dtype={"id_referensi_nontunai": str}, keep_default_na=False)
    valid_exts = {".jpg", ".jpeg", ".png", ".webp"}
    image_files = sorted([p for p in images_dir.iterdir() if p.suffix.lower() in valid_exts])

    preprocessor = ReceiptPreprocessor(target_width=1000)
    rapid_ocr = RapidOCR()

    print(f"Mengekstrak fitur OCR dari {len(image_files)} gambar untuk pencocokan ground truth...")
    ocr_records: List[Dict[str, object]] = []
    for idx, img_path in enumerate(image_files, start=1):
        prep = preprocessor.process(str(img_path), mode="llm_ready")
        res = rapid_ocr(prep["image"])
        parsed, grouped_text = parse_rapidocr_result(res)
        ocr_records.append({
            "file_name": img_path.name,
            "wa_date": _extract_wa_date(img_path.name),
            "ocr_nominal": parsed["nominal"],
            "ocr_tanggal": parsed["tanggal"],
            "ocr_id": parsed["id_transaksi"],
            "ocr_sumber": parsed["sumber_pembayaran"],
            "raw_upper": grouped_text.upper(),
        })
        if idx % 50 == 0 or idx == len(image_files):
            print(f"  Progres OCR mapping: {idx}/{len(image_files)}")

    gt_dates: List[datetime] = []
    for t in gt_df["tanggal"]:
        gt_dates.append(datetime.strptime(str(t), "%Y-%m-%d"))

    weights: List[List[float]] = []
    for i, rec in enumerate(ocr_records):
        wa_dt = datetime.strptime(str(rec["wa_date"]), "%Y-%m-%d") if rec["wa_date"] else None
        raw_upper = str(rec["raw_upper"])
        row_weights: List[float] = []

        for j, gt_row in gt_df.iterrows():
            score = -0.01 * abs(i - j)
            gt_id_ref = str(gt_row["id_referensi_nontunai"]).strip()
            gt_status_id = str(gt_row["status_id_referensi"]).strip()
            gt_tgl = str(gt_row["tanggal"]).strip()
            gt_nom = int(gt_row["pendapatan_bersih"])
            gt_sumber = str(gt_row["sumber_pembayaran"]).strip()

            if gt_status_id == "VALID" and gt_id_ref and gt_id_ref.upper() in raw_upper:
                score += 1000.0

            if rec["ocr_tanggal"] == gt_tgl:
                score += 200.0
            elif rec["wa_date"] == gt_tgl:
                score += 120.0
            elif wa_dt is not None:
                day_diff = abs((wa_dt - gt_dates[j]).days)
                if day_diff == 1:
                    score += 40.0
                elif day_diff <= 2:
                    score += 10.0
                else:
                    score -= 500.0

            if rec["ocr_nominal"] == gt_nom:
                score += 300.0
            else:
                nom_dot = f"{gt_nom:,}".replace(",", ".")
                nom_comma = f"{gt_nom:,}"
                if nom_dot in raw_upper or nom_comma in raw_upper:
                    score += 150.0

            if rec["ocr_sumber"] and str(rec["ocr_sumber"]).lower() == gt_sumber.lower():
                score += 100.0

            row_weights.append(score)
        weights.append(row_weights)

    assignment = _hungarian_max_weight(weights)

    rows = []
    for i, j in enumerate(assignment):
        rec = ocr_records[i]
        gt_row = gt_df.iloc[j]
        reasons = []
        gt_id_ref = str(gt_row["id_referensi_nontunai"]).strip()
        if str(gt_row["status_id_referensi"]).strip() == "VALID" and gt_id_ref and gt_id_ref.upper() in str(rec["raw_upper"]):
            reasons.append("id_ref")
        if rec["ocr_nominal"] == int(gt_row["pendapatan_bersih"]):
            reasons.append("nominal")
        if rec["ocr_sumber"] and str(rec["ocr_sumber"]).lower() == str(gt_row["sumber_pembayaran"]).lower():
            reasons.append("sumber")
        if rec["ocr_tanggal"] == str(gt_row["tanggal"]):
            reasons.append("ocr_tgl")
        elif rec["wa_date"] == str(gt_row["tanggal"]):
            reasons.append("wa_tgl")

        score = round(weights[i][j], 2)
        confidence = "HIGH" if score >= 400 else ("MEDIUM" if score >= 150 else "LOW")
        rows.append({
            "file_name": rec["file_name"],
            "id_transaksi": gt_row["id_transaksi"],
            "gt_tanggal": gt_row["tanggal"],
            "gt_nominal": int(gt_row["pendapatan_bersih"]),
            "gt_sumber": gt_row["sumber_pembayaran"],
            "gt_id_ref": gt_id_ref,
            "ocr_nominal": rec["ocr_nominal"],
            "ocr_tanggal": rec["ocr_tanggal"],
            "ocr_sumber": rec["ocr_sumber"],
            "match_score": score,
            "match_confidence": confidence,
            "match_reason": "+".join(reasons) if reasons else "chronological_fallback",
        })

    map_df = pd.DataFrame(rows)
    output_map_path.parent.mkdir(parents=True, exist_ok=True)
    map_df.to_csv(output_map_path, index=False)

    print(f"\nMapping tersimpan di: {output_map_path}")
    print("Distribusi Confidence:", map_df["match_confidence"].value_counts().to_dict())
    return map_df


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Bangun pemetaan 1-ke-1 gambar struk ke ground truth CSV.")
    parser.add_argument("--images-dir", default=str(BASE_DIR / "data/sampel_struk"))
    parser.add_argument("--gt-csv", default=str(BASE_DIR / "data/output/ground_truth_qris_clean.csv"))
    parser.add_argument("--output-map", default=str(BASE_DIR / "data/output/image_ground_truth_map.csv"))
    args = parser.parse_args()

    build_mapping(Path(args.images_dir), Path(args.gt_csv), Path(args.output_map))

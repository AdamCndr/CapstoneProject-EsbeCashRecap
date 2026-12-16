import argparse
import json
import os
import re
import time
from pathlib import Path
from typing import Optional, Dict, Any, List

import pandas as pd
from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

try:
    from rapidocr import RapidOCR
except ImportError:
    from rapidocr_onnxruntime import RapidOCR

try:
    from .preprocess_receipt import ReceiptPreprocessor
    from .receipt_parser import parse_rapidocr_result, extract_tanggal_iso
except ImportError:
    from preprocess_receipt import ReceiptPreprocessor
    from receipt_parser import parse_rapidocr_result, extract_tanggal_iso

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def sanitize_ocr_text(raw_text: str) -> str:
    """Menyamarkan PII pelanggan (nama, PAN, nomor rekening bermasker) sebelum disimpan ke CSV."""
    if not raw_text:
        return ""
    text = raw_text
    text = re.sub(
        r"(?i)(Sumber\s*Dana|Source\s*of\s*Fund|Dari|Beneficiary\s*Name|Nama\s*Pengirim)\s*[:|]\s*[^|]+",
        lambda m: f"{m.group(1)} | [REDACTED_NAME]",
        text,
    )
    text = re.sub(
        r"(?i)(Customer\s*PAN|PAN)\s*[:|]?\s*[0-9xX*•\- ]{4,}",
        lambda m: f"{m.group(1)} [REDACTED_PAN]",
        text,
    )
    text = re.sub(r"[*•xX]{3,}\s*\d{2,6}", "[REDACTED_ACC]", text)
    return text


class ReceiptSchema(BaseModel):
    nominal: Optional[int] = Field(
        default=None,
        description="Total nominal pembayaran bersih sebagai integer tanpa titik, koma, atau Rp (bukan biaya admin atau saldo). Null jika tidak terbaca.",
    )
    waktu: Optional[str] = Field(
        default=None,
        description="Waktu transaksi dengan format standar 'YYYY-MM-DD HH:MM:SS' atau 'YYYY-MM-DD' jika jam tidak tercantum. Null jika tidak ada.",
    )
    id_transaksi: Optional[str] = Field(
        default=None,
        description="Nomor referensi / RRN / ID transaksi pembayaran. Null jika tidak tercantum.",
    )
    sumber_pembayaran: Optional[str] = Field(
        default=None,
        description="Bank atau e-wallet pengirim pembayaran (pilih salah satu standar jika cocok: BRI, Mandiri, GoPay, BCA, BNI, DANA, SeaBank, ShopeePay, Bank Jago, BSI, Bank Jateng, OVO, BCA Syariah, BCA Digital, SuperBank, LinkAja, BTN, Bank Muamalat). Jangan tertukar dengan bank acquirer merchant.",
    )


def _normalize_text(val: Optional[str]) -> str:
    return str(val).strip().lower() if val is not None else ""


class OCRBenchmark:
    def __init__(
        self,
        images_dir: str,
        gt_csv_path: str,
        output_csv_path: str,
        map_csv_path: Optional[str] = None,
        rapid_mode: str = "llm_ready",
        gemini_model: Optional[str] = None,
    ):
        self.images_dir = Path(images_dir)
        self.gt_df = pd.read_csv(gt_csv_path, dtype={"id_referensi_nontunai": str}, keep_default_na=False)
        self.output_csv_path = Path(output_csv_path)
        self.rapid_mode = rapid_mode
        self.gemini_model = gemini_model or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

        # Bangun indeks cepat berdasarkan id_transaksi dan file_name (dari mapping jika tersedia)
        self.gt_by_id: Dict[str, pd.Series] = {
            str(row["id_transaksi"]).strip(): row for _, row in self.gt_df.iterrows()
        }
        self.file_to_tx_id: Dict[str, str] = {}
        if map_csv_path and Path(map_csv_path).exists():
            map_df = pd.read_csv(map_csv_path)
            self.file_to_tx_id = {
                str(r["file_name"]).strip(): str(r["id_transaksi"]).strip()
                for _, r in map_df.iterrows()
            }

        # Inisialisasi Preprocessor & Metode 1: RapidOCR (Lokal)
        self.preprocessor = ReceiptPreprocessor(target_width=1000)
        self.rapid_ocr = RapidOCR()

        # Inisialisasi Metode 2: Gemini Multimodal
        api_key = os.getenv("GEMINI_API_KEY")
        self.gemini_client = genai.Client(api_key=api_key) if api_key else None

    def _lookup_ground_truth(self, img_path: Path) -> Optional[pd.Series]:
        # 1. Cocokkan langsung jika nama file sudah berupa ID transaksi (mis. QRX-001.jpeg)
        if img_path.stem in self.gt_by_id:
            return self.gt_by_id[img_path.stem]
        # 2. Cocokkan lewat file mapping eksplisit (file_name -> id_transaksi)
        mapped_id = self.file_to_tx_id.get(img_path.name)
        if mapped_id and mapped_id in self.gt_by_id:
            return self.gt_by_id[mapped_id]
        return None

    def run_method_1_rapidocr(self, image_path: Path) -> Dict[str, Any]:
        """Metode 1: OpenCV Preprocessing + RapidOCR (array in-memory) + Spatial Regex Parser."""
        start = time.perf_counter()
        try:
            prep_res = self.preprocessor.process(str(image_path), mode=self.rapid_mode)
            result = self.rapid_ocr(prep_res["image"])
            parsed, grouped_text = parse_rapidocr_result(result)
            latency = round(time.perf_counter() - start, 3)

            return {
                "blur_score": prep_res["blur_score"],
                "is_blurry": prep_res["is_blurry"],
                "m1_nominal": parsed["nominal"],
                "m1_waktu": parsed["waktu"],
                "m1_tanggal": parsed["tanggal"],
                "m1_id": parsed["id_transaksi"],
                "m1_sumber": parsed["sumber_pembayaran"],
                "m1_latency": latency,
                "m1_raw_text": sanitize_ocr_text(grouped_text.replace("\n", " | ")),
                "m1_error": None,
            }
        except Exception as exc:
            latency = round(time.perf_counter() - start, 3)
            return {
                "blur_score": None,
                "is_blurry": None,
                "m1_nominal": None,
                "m1_waktu": None,
                "m1_tanggal": None,
                "m1_id": None,
                "m1_sumber": None,
                "m1_latency": latency,
                "m1_raw_text": "",
                "m1_error": str(exc),
            }

    def run_method_2_gemini(self, image_path: Path, max_retries: int = 3) -> Dict[str, Any]:
        """Metode 2: OpenCV Preprocessing (llm_ready, JPEG in-memory) + Gemini Structured Output."""
        if not self.gemini_client:
            return {
                "m2_nominal": None,
                "m2_waktu": None,
                "m2_tanggal": None,
                "m2_id": None,
                "m2_sumber": None,
                "m2_latency": 0.0,
                "m2_error": "GEMINI_API_KEY tidak tersedia",
            }

        start = time.perf_counter()
        try:
            prep_res = self.preprocessor.process(str(image_path), mode="llm_ready")
            img_bytes = self.preprocessor.encode_image_bytes(prep_res["image"], ext=".jpg", jpeg_quality=90)

            prompt = (
                "Ekstrak informasi transaksi dari bukti pembayaran QRIS/transfer Indonesia ini. "
                "Kembalikan nominal pembayaran utama sebagai integer tanpa titik/koma (abaikan biaya admin/saldo/poin), "
                "waktu transaksi dalam format YYYY-MM-DD HH:MM:SS (atau YYYY-MM-DD jika jam tidak ada), "
                "ID transaksi/nomor referensi/RRN, dan nama bank/e-wallet pengirim (bukan bank acquirer merchant). "
                "Jika suatu field tidak tercantum di gambar, kembalikan null."
            )

            last_err: Optional[Exception] = None
            response = None
            for attempt in range(max_retries):
                try:
                    response = self.gemini_client.models.generate_content(
                        model=self.gemini_model,
                        contents=[
                            types.Part.from_bytes(data=img_bytes, mime_type="image/jpeg"),
                            prompt,
                        ],
                        config=types.GenerateContentConfig(
                            response_mime_type="application/json",
                            response_schema=ReceiptSchema,
                            temperature=0.0,
                        ),
                    )
                    break
                except Exception as exc:
                    last_err = exc
                    msg = str(exc).lower()
                    if any(code in msg for code in ("429", "503", "resource_exhausted", "timeout")) and attempt < max_retries - 1:
                        time.sleep(2 ** (attempt + 1))
                        continue
                    raise

            if response is None:
                raise RuntimeError(str(last_err))

            latency = round(time.perf_counter() - start, 3)
            data = json.loads(response.text)
            m2_waktu = data.get("waktu")
            m2_tanggal = extract_tanggal_iso(str(m2_waktu)) if m2_waktu else None

            return {
                "m2_nominal": data.get("nominal"),
                "m2_waktu": m2_waktu,
                "m2_tanggal": m2_tanggal,
                "m2_id": data.get("id_transaksi"),
                "m2_sumber": data.get("sumber_pembayaran"),
                "m2_latency": latency,
                "m2_error": None,
            }
        except Exception as exc:
            latency = round(time.perf_counter() - start, 3)
            return {
                "m2_nominal": None,
                "m2_waktu": None,
                "m2_tanggal": None,
                "m2_id": None,
                "m2_sumber": None,
                "m2_latency": latency,
                "m2_error": str(exc),
            }

    def _save_progress(self, records: List[Dict[str, Any]]) -> None:
        if not records:
            return
        self.output_csv_path.parent.mkdir(parents=True, exist_ok=True)
        pd.DataFrame(records).to_csv(self.output_csv_path, index=False)

    def evaluate(self, method: str = "both", limit: Optional[int] = None, resume: bool = False):
        if not self.images_dir.exists() or not self.images_dir.is_dir():
            print(
                f"[PERINGATAN] Folder gambar tidak ditemukan: {self.images_dir}\n"
                "Letakkan sampel gambar struk di folder tersebut atau gunakan argumen --images-dir <PATH_FOLDER>."
            )
            return

        valid_exts = {".jpg", ".jpeg", ".png", ".webp"}
        image_files = sorted([p for p in self.images_dir.iterdir() if p.suffix.lower() in valid_exts])

        if not image_files:
            print(f"[PERINGATAN] Tidak ada gambar ditemukan di {self.images_dir}")
            return

        if limit is not None:
            image_files = image_files[:limit]

        records: List[Dict[str, Any]] = []
        done_files = set()
        if resume and self.output_csv_path.exists():
            prev_df = pd.read_csv(self.output_csv_path)
            records = prev_df.to_dict(orient="records")
            done_files = set(prev_df["file_name"].astype(str))
            print(f"Melanjutkan benchmark: {len(done_files)} gambar sudah diproses sebelumnya.")

        print(f"Memulai benchmark ({method}) pada {len(image_files)} gambar struk...")

        try:
            for idx, img_path in enumerate(image_files, start=1):
                if img_path.name in done_files:
                    continue

                gt_row = self._lookup_ground_truth(img_path)
                gt_id = str(gt_row["id_transaksi"]).strip() if gt_row is not None else None
                gt_nominal = int(gt_row["pendapatan_bersih"]) if gt_row is not None else None
                gt_tanggal = str(gt_row["tanggal"]).strip() if gt_row is not None else None
                gt_sumber = str(gt_row["sumber_pembayaran"]).strip() if gt_row is not None else None
                gt_status_id = str(gt_row["status_id_referensi"]).strip() if gt_row is not None else None
                gt_id_ref = str(gt_row["id_referensi_nontunai"]).strip() if gt_row is not None else None

                m1 = self.run_method_1_rapidocr(img_path) if method in {"both", "rapidocr"} else {
                    "blur_score": None, "is_blurry": None,
                    "m1_nominal": None, "m1_waktu": None, "m1_tanggal": None,
                    "m1_id": None, "m1_sumber": None, "m1_latency": 0.0, "m1_raw_text": "", "m1_error": None,
                }
                m2 = self.run_method_2_gemini(img_path) if method in {"both", "gemini"} else {
                    "m2_nominal": None, "m2_waktu": None, "m2_tanggal": None,
                    "m2_id": None, "m2_sumber": None, "m2_latency": 0.0, "m2_error": None,
                }

                valid_id_gt = (gt_status_id == "VALID" and bool(gt_id_ref))

                row = {
                    "file_name": img_path.name,
                    "gt_id": gt_id,
                    "gt_nominal": gt_nominal,
                    "gt_tanggal": gt_tanggal,
                    "gt_sumber": gt_sumber,
                    "gt_status_id_ref": gt_status_id,
                    "gt_id_ref": gt_id_ref if valid_id_gt else None,
                    **m1,
                    **m2,
                    "m1_nominal_match": (m1["m1_nominal"] == gt_nominal) if gt_nominal is not None else False,
                    "m2_nominal_match": (m2["m2_nominal"] == gt_nominal) if gt_nominal is not None else False,
                    "m1_tanggal_match": (m1["m1_tanggal"] == gt_tanggal) if gt_tanggal else False,
                    "m2_tanggal_match": (m2["m2_tanggal"] == gt_tanggal) if gt_tanggal else False,
                    "m1_sumber_match": (_normalize_text(m1["m1_sumber"]) == _normalize_text(gt_sumber)) if gt_sumber else False,
                    "m2_sumber_match": (_normalize_text(m2["m2_sumber"]) == _normalize_text(gt_sumber)) if gt_sumber else False,
                    "m1_id_match": (_normalize_text(m1["m1_id"]) == _normalize_text(gt_id_ref)) if valid_id_gt else None,
                    "m2_id_match": (_normalize_text(m2["m2_id"]) == _normalize_text(gt_id_ref)) if valid_id_gt else None,
                }
                records.append(row)

                if idx % 10 == 0:
                    self._save_progress(records)

                print(
                    f"[{idx}/{len(image_files)}] {img_path.name} ({gt_id or 'NO_GT'}) | "
                    f"GT: {gt_nominal} | "
                    f"RapidOCR: {m1['m1_nominal']} ({m1['m1_latency']}s) | "
                    f"Gemini: {m2['m2_nominal']} ({m2['m2_latency']}s)"
                )
        finally:
            self._save_progress(records)

        res_df = pd.DataFrame(records)
        matched_gt = res_df[res_df["gt_nominal"].notna()]
        valid_id_df = res_df[res_df["gt_status_id_ref"] == "VALID"]

        summary: Dict[str, Any] = {
            "total_processed": int(len(res_df)),
            "matched_ground_truth": int(len(matched_gt)),
            "rapid_mode": self.rapid_mode,
            "gemini_model": self.gemini_model,
        }
        print("\n=== RINGKASAN HASIL BENCHMARK ===")
        print(f"Total gambar diproses : {len(res_df)} | Cocok Ground Truth: {len(matched_gt)}")
        if not matched_gt.empty:
            if method in {"both", "rapidocr"}:
                acc_m1_nom = matched_gt["m1_nominal_match"].mean() * 100
                acc_m1_tgl = matched_gt["m1_tanggal_match"].mean() * 100
                acc_m1_sbr = matched_gt["m1_sumber_match"].mean() * 100
                id_m1 = (valid_id_df["m1_id_match"].dropna().mean() * 100) if not valid_id_df.empty else 0.0
                lat_m1 = float(res_df["m1_latency"].mean())
                summary["method_1_rapidocr"] = {
                    "nominal_acc_pct": round(acc_m1_nom, 2),
                    "tanggal_acc_pct": round(acc_m1_tgl, 2),
                    "sumber_acc_pct": round(acc_m1_sbr, 2),
                    "id_acc_pct": round(id_m1, 2),
                    "avg_latency_s": round(lat_m1, 3),
                }
                print(
                    f"Metode 1 (RapidOCR + Spatial Parser, {self.rapid_mode}) : "
                    f"Nominal={acc_m1_nom:.1f}% | Tanggal={acc_m1_tgl:.1f}% | "
                    f"Sumber={acc_m1_sbr:.1f}% | ID(VALID={len(valid_id_df)})={id_m1:.1f}% | "
                    f"Latensi={lat_m1:.2f}s"
                )
            if method in {"both", "gemini"}:
                acc_m2_nom = matched_gt["m2_nominal_match"].mean() * 100
                acc_m2_tgl = matched_gt["m2_tanggal_match"].mean() * 100
                acc_m2_sbr = matched_gt["m2_sumber_match"].mean() * 100
                id_m2 = (valid_id_df["m2_id_match"].dropna().mean() * 100) if not valid_id_df.empty else 0.0
                lat_m2 = float(res_df["m2_latency"].mean())
                summary["method_2_gemini"] = {
                    "nominal_acc_pct": round(acc_m2_nom, 2),
                    "tanggal_acc_pct": round(acc_m2_tgl, 2),
                    "sumber_acc_pct": round(acc_m2_sbr, 2),
                    "id_acc_pct": round(id_m2, 2),
                    "avg_latency_s": round(lat_m2, 3),
                }
                print(
                    f"Metode 2 ({self.gemini_model}) : "
                    f"Nominal={acc_m2_nom:.1f}% | Tanggal={acc_m2_tgl:.1f}% | "
                    f"Sumber={acc_m2_sbr:.1f}% | ID(VALID={len(valid_id_df)})={id_m2:.1f}% | "
                    f"Latensi={lat_m2:.2f}s"
                )
            summary_path = self.output_csv_path.parent / "benchmark_summary.json"
            with open(summary_path, "w", encoding="utf-8") as f:
                json.dump(summary, f, indent=2, ensure_ascii=False)
            print(f"Ringkasan JSON tersimpan di: {summary_path}")
        else:
            print("[PERINGATAN] Tidak ada baris yang cocok dengan ground truth. Jalankan build_image_mapping.py terlebih dahulu.")
        print(f"\nLaporan lengkap tersimpan di: {self.output_csv_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Benchmark RapidOCR vs Gemini untuk struk QRIS.")
    parser.add_argument("--images-dir", default=str(BASE_DIR / "data/sampel_struk"))
    parser.add_argument("--gt-csv", default=str(BASE_DIR / "data/output/ground_truth_qris_clean.csv"))
    parser.add_argument("--map-csv", default=str(BASE_DIR / "data/output/image_ground_truth_map.csv"))
    parser.add_argument("--output-csv", default=str(BASE_DIR / "data/output/benchmark_results.csv"))
    parser.add_argument("--prep-mode", default="llm_ready", choices=["llm_ready", "ocr_adaptive", "ocr_clean", "binary"])
    parser.add_argument("--method", default="both", choices=["both", "rapidocr", "gemini"])
    parser.add_argument("--gemini-model", default=None)
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()

    benchmark = OCRBenchmark(
        images_dir=args.images_dir,
        gt_csv_path=args.gt_csv,
        output_csv_path=args.output_csv,
        map_csv_path=args.map_csv,
        rapid_mode=args.prep_mode,
        gemini_model=args.gemini_model,
    )
    benchmark.evaluate(method=args.method, limit=args.limit, resume=args.resume)

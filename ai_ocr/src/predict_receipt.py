import argparse
import json
from pathlib import Path
from typing import Any, Dict, Optional

import joblib
import numpy as np
from rapidocr import RapidOCR

from preprocess_receipt import ReceiptPreprocessor
from receipt_parser import extract_id_transaksi, extract_nominal, extract_tanggal_iso, extract_waktu, group_lines_from_rapidocr
from text_features import candidates_to_matrix, extract_nominal_candidates, preprocess_ocr_text

BASE_DIR = Path(__file__).resolve().parent.parent


class ReceiptPredictor:
    """Pipeline inferensi terpadu: OpenCV Preprocessing + RapidOCR + Model ML/DL Terlatih."""

    def __init__(
        self,
        sumber_model_path: Optional[Path] = None,
        nominal_model_path: Optional[Path] = None,
        prep_mode: str = "llm_ready",
    ):
        self.prep_mode = prep_mode
        self.preprocessor = ReceiptPreprocessor(target_width=1000)
        self.rapid_ocr = RapidOCR()

        sumber_path = sumber_model_path or (BASE_DIR / "models/sumber_classifier.joblib")
        nominal_path = nominal_model_path or (BASE_DIR / "models/nominal_ranker.joblib")

        self.sumber_bundle = joblib.load(sumber_path)
        self.nominal_bundle = joblib.load(nominal_path)

    def predict(self, image_path: str) -> Dict[str, Any]:
        prep_res = self.preprocessor.process(str(image_path), mode=self.prep_mode)
        ocr_res = self.rapid_ocr(prep_res["image"])

        txts = ocr_res.txts if (ocr_res and hasattr(ocr_res, "txts") and ocr_res.txts) else []
        boxes = getattr(ocr_res, "boxes", None) if ocr_res else None
        grouped_text = group_lines_from_rapidocr(txts, boxes)
        raw_line_joined = grouped_text.replace("\n", " | ")

        # 1. Prediksi sumber pembayaran dengan model ML/DL terlatih
        clean_text = preprocess_ocr_text(raw_line_joined)
        sumber_pipe = self.sumber_bundle["pipeline"]
        pred_sumber = str(sumber_pipe.predict([clean_text])[0]) if clean_text else None

        # 2. Prediksi nominal utama dengan model ranking ML/DL terlatih (fallback ke regex jika tanpa kandidat)
        cands = extract_nominal_candidates(raw_line_joined)
        pred_nominal: Optional[int] = None
        nominal_confidence: Optional[float] = None
        if cands:
            X_cands = np.array(candidates_to_matrix(cands), dtype=float)
            nom_model = self.nominal_bundle["model"]
            if hasattr(nom_model, "predict_proba"):
                scores = nom_model.predict_proba(X_cands)[:, 1]
            elif hasattr(nom_model, "decision_function"):
                scores = nom_model.decision_function(X_cands)
            else:
                scores = nom_model.predict(X_cands).astype(float)
            best_idx = int(np.argmax(scores))
            pred_nominal = int(cands[best_idx]["value"])
            nominal_confidence = round(float(scores[best_idx]), 4)
        else:
            pred_nominal = extract_nominal(grouped_text)

        return {
            "nominal": pred_nominal,
            "nominal_confidence": nominal_confidence,
            "sumber_pembayaran": pred_sumber,
            "waktu": extract_waktu(grouped_text),
            "tanggal": extract_tanggal_iso(grouped_text),
            "id_transaksi": extract_id_transaksi(grouped_text),
            "blur_score": prep_res["blur_score"],
            "is_blurry": prep_res["is_blurry"],
            "models_used": {
                "sumber_classifier": self.sumber_bundle["model_name"],
                "nominal_ranker": self.nominal_bundle["model_name"],
            },
        }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Inferensi struk menggunakan model ML/DL terlatih.")
    parser.add_argument("image_path", help="Path ke gambar struk pembayaran.")
    parser.add_argument("--prep-mode", default="llm_ready", choices=["llm_ready", "ocr_adaptive", "ocr_clean", "binary"])
    args = parser.parse_args()

    predictor = ReceiptPredictor(prep_mode=args.prep_mode)
    output = predictor.predict(args.image_path)
    print(json.dumps(output, indent=2, ensure_ascii=False))

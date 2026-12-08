import json
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, classification_report
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, StratifiedKFold, cross_val_score, train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import LinearSVC

from receipt_parser import extract_nominal, extract_sumber_pembayaran
from text_features import candidates_to_matrix, extract_nominal_candidates, preprocess_ocr_text

BASE_DIR = Path(__file__).resolve().parent.parent


def _build_text_vectorizer() -> FeatureUnion:
    return FeatureUnion([
        ("word_tfidf", TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True)),
        ("char_tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=3, sublinear_tf=True)),
    ])


def _score_candidate_probabilities(model: Any, X: np.ndarray) -> np.ndarray:
    if hasattr(model, "predict_proba"):
        return model.predict_proba(X)[:, 1]
    if hasattr(model, "decision_function"):
        return model.decision_function(X)
    return model.predict(X).astype(float)


def train_sumber_models(
    df: pd.DataFrame,
    models_dir: Path,
    min_class_count: int = 5,
    random_state: int = 42,
) -> Tuple[pd.DataFrame, str, Dict[str, Any]]:
    """Melatih dan membandingkan 4 model ML/DL untuk klasifikasi sumber pembayaran dari teks OCR."""
    work_df = df[df["m1_raw_text"].fillna("").str.strip().ne("") & df["gt_sumber"].fillna("").str.strip().ne("")].copy()

    # Kelompokkan kelas ultra-langka (< min_class_count) menjadi 'Lainnya' agar stratified split valid
    counts = work_df["gt_sumber"].value_counts()
    rare_classes = sorted(counts[counts < min_class_count].index.tolist())
    work_df["target_sumber"] = work_df["gt_sumber"].where(~work_df["gt_sumber"].isin(rare_classes), "Lainnya")
    work_df["clean_text"] = work_df["m1_raw_text"].apply(preprocess_ocr_text)

    X_train_txt, X_test_txt, y_train, y_test, raw_train, raw_test = train_test_split(
        work_df["clean_text"].tolist(),
        work_df["target_sumber"].tolist(),
        work_df["m1_raw_text"].tolist(),
        test_size=0.2,
        stratify=work_df["target_sumber"].tolist(),
        random_state=random_state,
    )

    candidates = {
        "LogisticRegression": Pipeline([
            ("features", _build_text_vectorizer()),
            ("clf", LogisticRegression(C=3.0, max_iter=1000, class_weight="balanced", random_state=random_state)),
        ]),
        "LinearSVC": Pipeline([
            ("features", _build_text_vectorizer()),
            ("clf", LinearSVC(C=1.5, class_weight="balanced", random_state=random_state)),
        ]),
        "RandomForest": Pipeline([
            ("features", _build_text_vectorizer()),
            ("clf", RandomForestClassifier(n_estimators=300, class_weight="balanced", random_state=random_state, n_jobs=-1)),
        ]),
        "MLP_NeuralNet": Pipeline([
            ("features", _build_text_vectorizer()),
            ("clf", MLPClassifier(
                hidden_layer_sizes=(128, 64),
                activation="relu",
                alpha=1e-2,
                max_iter=300,
                random_state=random_state,
            )),
        ]),
    }

    # Baseline Rule-Based Regex pada test split yang sama persis
    t0 = time.perf_counter()
    regex_preds = []
    for raw in raw_test:
        pred = extract_sumber_pembayaran(str(raw).replace("|", "\n")) or "Lainnya"
        if pred in rare_classes:
            pred = "Lainnya"
        regex_preds.append(pred)
    regex_ms = ((time.perf_counter() - t0) / max(len(raw_test), 1)) * 1000.0

    results = [{
        "model": "Baseline_Regex",
        "cv_accuracy_mean": None,
        "cv_accuracy_std": None,
        "test_accuracy": round(accuracy_score(y_test, regex_preds) * 100, 2),
        "test_macro_f1": round(f1_score(y_test, regex_preds, average="macro", zero_division=0) * 100, 2),
        "test_weighted_f1": round(f1_score(y_test, regex_preds, average="weighted", zero_division=0) * 100, 2),
        "train_time_s": 0.0,
        "infer_ms_per_receipt": round(regex_ms, 3),
    }]

    min_train_count = int(pd.Series(y_train).value_counts().min())
    cv_splits = min(5, max(2, min_train_count))
    cv = StratifiedKFold(n_splits=cv_splits, shuffle=True, random_state=random_state)
    best_name = ""
    best_key = (-1.0, -1.0, -1.0)
    best_pipeline = None
    best_preds: List[str] = []

    for name, pipe in candidates.items():
        cv_scores = cross_val_score(pipe, X_train_txt, y_train, cv=cv, scoring="accuracy")
        cv_mean = float(cv_scores.mean()) * 100

        t_train = time.perf_counter()
        pipe.fit(X_train_txt, y_train)
        train_time_s = time.perf_counter() - t_train

        t_inf = time.perf_counter()
        preds = pipe.predict(X_test_txt)
        infer_ms = ((time.perf_counter() - t_inf) / max(len(X_test_txt), 1)) * 1000.0

        test_acc = accuracy_score(y_test, preds) * 100
        macro_f1 = f1_score(y_test, preds, average="macro", zero_division=0) * 100
        weighted_f1 = f1_score(y_test, preds, average="weighted", zero_division=0) * 100

        results.append({
            "model": name,
            "cv_folds": cv_splits,
            "cv_accuracy_mean": round(cv_mean, 2),
            "cv_accuracy_std": round(float(cv_scores.std()) * 100, 2),
            "test_accuracy": round(test_acc, 2),
            "test_macro_f1": round(macro_f1, 2),
            "test_weighted_f1": round(weighted_f1, 2),
            "train_time_s": round(train_time_s, 3),
            "infer_ms_per_receipt": round(infer_ms, 3),
        })

        selection_key = (round(test_acc, 4), round(macro_f1, 4), round(cv_mean, 4))
        if best_pipeline is None or selection_key > best_key:
            best_key = selection_key
            best_name = name
            best_pipeline = pipe
            best_preds = list(preds)

    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "pipeline": best_pipeline,
            "model_name": best_name,
            "rare_classes_grouped_to_lainnya": rare_classes,
            "min_class_count": min_class_count,
        },
        models_dir / "sumber_classifier.joblib",
    )

    meta = {
        "train_samples": len(X_train_txt),
        "test_samples": len(X_test_txt),
        "num_classes": len(sorted(set(work_df["target_sumber"]))),
        "rare_classes_grouped_to_lainnya": rare_classes,
        "best_model": best_name,
        "classification_report": classification_report(y_test, best_preds, zero_division=0, output_dict=True),
    }
    return pd.DataFrame(results), best_name, meta


def train_nominal_ranker_models(
    df: pd.DataFrame,
    models_dir: Path,
    random_state: int = 42,
) -> Tuple[pd.DataFrame, str, Dict[str, Any]]:
    """Melatih dan membandingkan 3 model ML/DL untuk memilih nominal transaksi utama dari kandidat OCR."""
    cand_rows: List[Dict[str, Any]] = []
    receipt_ids_with_cands = set()

    for _, row in df.iterrows():
        raw_text = str(row["m1_raw_text"] or "")
        gt_nom = row["gt_nominal"]
        gt_id = str(row["gt_id"])
        if pd.isna(gt_nom):
            continue
        gt_nom_int = int(gt_nom)

        cands = extract_nominal_candidates(raw_text)
        if not cands:
            continue
        receipt_ids_with_cands.add(gt_id)
        for c in cands:
            cand_rows.append({
                "gt_id": gt_id,
                "raw_text": raw_text,
                "gt_nominal": gt_nom_int,
                "cand_value": c["value"],
                "label": int(c["value"] == gt_nom_int),
                "features": c["features"],
            })

    cand_df = pd.DataFrame(cand_rows)
    X_all = np.array(
        candidates_to_matrix([{"features": f} for f in cand_df["features"]]),
        dtype=float,
    )
    y_all = cand_df["label"].to_numpy(dtype=int)
    groups = cand_df["gt_id"].to_numpy()

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=random_state)
    train_idx, test_idx = next(splitter.split(X_all, y_all, groups))

    X_train, y_train = X_all[train_idx], y_all[train_idx]
    X_test, y_test = X_all[test_idx], y_all[test_idx]
    test_cand_df = cand_df.iloc[test_idx].copy()

    # Evaluasi Baseline Regex pada grup test struk dan keseluruhan GroupKFold
    all_receipts = cand_df[["gt_id", "raw_text", "gt_nominal"]].drop_duplicates()
    all_regex_hits = [
        int(extract_nominal(str(r["raw_text"]).replace("|", "\n")) == int(r["gt_nominal"]))
        for _, r in all_receipts.iterrows()
    ]

    test_receipts = test_cand_df[["gt_id", "raw_text", "gt_nominal"]].drop_duplicates()
    t0 = time.perf_counter()
    regex_hits = []
    for _, r in test_receipts.iterrows():
        pred = extract_nominal(str(r["raw_text"]).replace("|", "\n"))
        regex_hits.append(int(pred == int(r["gt_nominal"])))
    regex_ms = ((time.perf_counter() - t0) / max(len(test_receipts), 1)) * 1000.0

    results = [{
        "model": "Baseline_Regex",
        "gkf5_oof_top1_acc": round(float(np.mean(all_regex_hits)) * 100, 2),
        "test_top1_accuracy": round(float(np.mean(regex_hits)) * 100, 2),
        "test_candidate_f1": None,
        "train_time_s": 0.0,
        "infer_ms_per_receipt": round(regex_ms, 3),
    }]

    candidates = {
        "LogisticRegression": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(C=1.0, max_iter=1000, class_weight="balanced", random_state=random_state)),
        ]),
        "RandomForest": RandomForestClassifier(
            n_estimators=250, max_depth=8, class_weight="balanced", random_state=random_state, n_jobs=-1
        ),
        "MLP_NeuralNet": Pipeline([
            ("scaler", StandardScaler()),
            ("clf", MLPClassifier(
                hidden_layer_sizes=(64, 32),
                activation="relu",
                alpha=1e-2,
                max_iter=500,
                random_state=random_state,
            )),
        ]),
    }

    from sklearn.base import clone
    gkf = GroupKFold(n_splits=5)

    best_name = ""
    best_key = (-1.0, -1.0, -1.0)
    best_model = None

    for name, model in candidates.items():
        # Out-of-fold 5-Fold GroupKFold pada seluruh 298 struk (tanpa kebocoran antar kandidat dalam struk yang sama)
        oof_scores = np.zeros(len(X_all), dtype=float)
        for tr_i, val_i in gkf.split(X_all, y_all, groups):
            fold_model = clone(model)
            fold_model.fit(X_all[tr_i], y_all[tr_i])
            oof_scores[val_i] = _score_candidate_probabilities(fold_model, X_all[val_i])
        oof_df = cand_df[["gt_id", "cand_value", "gt_nominal"]].copy()
        oof_df["score"] = oof_scores
        oof_top1 = oof_df.sort_values("score", ascending=False).groupby("gt_id", as_index=False).first()
        gkf5_acc = float((oof_top1["cand_value"] == oof_top1["gt_nominal"]).mean()) * 100

        t_train = time.perf_counter()
        model.fit(X_train, y_train)
        train_time_s = time.perf_counter() - t_train

        t_inf = time.perf_counter()
        probs = _score_candidate_probabilities(model, X_test)
        cand_preds = model.predict(X_test)
        infer_ms = ((time.perf_counter() - t_inf) / max(len(test_receipts), 1)) * 1000.0

        scored = test_cand_df.copy()
        scored["score"] = probs
        top1_df = scored.sort_values("score", ascending=False).groupby("gt_id", as_index=False).first()
        top1_acc = float((top1_df["cand_value"] == top1_df["gt_nominal"]).mean()) * 100
        cand_f1 = f1_score(y_test, cand_preds, zero_division=0) * 100

        results.append({
            "model": name,
            "gkf5_oof_top1_acc": round(gkf5_acc, 2),
            "test_top1_accuracy": round(top1_acc, 2),
            "test_candidate_f1": round(cand_f1, 2),
            "train_time_s": round(train_time_s, 3),
            "infer_ms_per_receipt": round(infer_ms, 3),
        })

        selection_key = (round(gkf5_acc, 4), round(top1_acc, 4), round(cand_f1, 4))
        if best_model is None or selection_key > best_key:
            best_key = selection_key
            best_name = name
            best_model = model

    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": best_model, "model_name": best_name}, models_dir / "nominal_ranker.joblib")

    meta = {
        "total_receipts_with_candidates": len(receipt_ids_with_cands),
        "train_candidates": len(X_train),
        "test_candidates": len(X_test),
        "test_receipts": len(test_receipts),
        "best_model": best_name,
    }
    return pd.DataFrame(results), best_name, meta


def main():
    bench_csv = BASE_DIR / "data/output/benchmark_results.csv"
    models_dir = BASE_DIR / "models"
    out_dir = BASE_DIR / "data/output"

    df = pd.read_csv(bench_csv)
    print(f"Memuat {len(df)} data struk dari {bench_csv}...")

    sumber_df, best_sumber, sumber_meta = train_sumber_models(df, models_dir)
    nominal_df, best_nominal, nominal_meta = train_nominal_ranker_models(df, models_dir)

    sumber_df.to_csv(out_dir / "model_comparison_sumber.csv", index=False)
    nominal_df.to_csv(out_dir / "model_comparison_nominal.csv", index=False)

    report = {
        "task_1_sumber_pembayaran": {
            "meta": sumber_meta,
            "comparison": sumber_df.to_dict(orient="records"),
        },
        "task_2_nominal_ranker": {
            "meta": nominal_meta,
            "comparison": nominal_df.to_dict(orient="records"),
        },
    }
    with open(out_dir / "model_comparison_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print("\n=== TUGAS 1: KLASIFIKASI SUMBER PEMBAYARAN (80/20 Stratified Split) ===")
    print(sumber_df.to_string(index=False))
    print(f"--> Model Terbaik Tugas 1: {best_sumber} (disimpan ke {models_dir / 'sumber_classifier.joblib'})")

    print("\n=== TUGAS 2: SELEKSI NOMINAL TRANSAKSI (80/20 Receipt-Grouped Split) ===")
    print(nominal_df.to_string(index=False))
    print(f"--> Model Terbaik Tugas 2: {best_nominal} (disimpan ke {models_dir / 'nominal_ranker.joblib'})")


if __name__ == "__main__":
    main()

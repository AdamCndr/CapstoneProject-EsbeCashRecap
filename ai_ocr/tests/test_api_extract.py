import asyncio
import io
import os
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from PIL import Image, ImageDraw
from starlette.datastructures import UploadFile

from ai_ocr.src import api
from ai_ocr.src.image_hashing import compute_image_hashes
from ai_ocr.src.llm_fallback import LlmFallbackError, parse_llm_json

FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "contoh-qris-gopay-25000.png"


def _make_png_bytes(width=320, height=200, draw_box=False) -> bytes:
    img = Image.new("RGB", (width, height), color=(255, 255, 255))
    if draw_box:
        d = ImageDraw.Draw(img)
        d.rectangle([20, 20, width // 2, height // 2], fill=(0, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_upload(raw: bytes, filename: str = "proof.png") -> UploadFile:
    return UploadFile(file=io.BytesIO(raw), filename=filename)


class ApiExtractTests(unittest.TestCase):
    def test_health_contract_ok(self):
        with patch.object(api, "is_ocr_ready", return_value=True):
            res = api.health()
        self.assertEqual(res["status"], "ok")
        self.assertEqual(res["service"], "esbe-ai-extractor")
        self.assertTrue(res["ocr_ready"])
        self.assertIsInstance(res["llm_fallback_ready"], bool)
        self.assertTrue(res["timestamp"].endswith("+07:00"))

    def test_health_returns_503_when_ocr_unavailable(self):
        with patch.object(api, "is_ocr_ready", return_value=False):
            with self.assertRaises(api.APIError) as ctx:
                api.health()
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.code, "AI_UNAVAILABLE")

    def test_verify_api_key_enforces_secret_and_production_mode(self):
        with patch.dict(os.environ, {"AI_SERVICE_API_KEY": "secret-123", "ENV": "development"}):
            with self.assertRaises(api.APIError) as ctx:
                api.verify_api_key("wrong")
            self.assertEqual(ctx.exception.status_code, 401)
            self.assertEqual(ctx.exception.code, "UNAUTHORIZED")
            api.verify_api_key("secret-123")

        with patch.dict(os.environ, {"AI_SERVICE_API_KEY": "", "ENV": "production"}):
            with self.assertRaises(api.APIError) as ctx:
                api.verify_api_key(None)
            self.assertEqual(ctx.exception.status_code, 503)
            self.assertEqual(ctx.exception.code, "AI_UNAVAILABLE")

    def test_compute_image_hashes_consistent_across_resize(self):
        raw1 = _make_png_bytes(400, 300, draw_box=True)
        img1 = Image.open(io.BytesIO(raw1))
        sha1, phash1 = compute_image_hashes(raw1, img1)

        buf2 = io.BytesIO()
        img1.resize((360, 270)).save(buf2, format="JPEG", quality=85)
        raw2 = buf2.getvalue()
        sha2, phash2 = compute_image_hashes(raw2, Image.open(io.BytesIO(raw2)))

        self.assertEqual(len(sha1), 64)
        self.assertEqual(len(phash1), 16)
        self.assertNotEqual(sha1, sha2)
        self.assertEqual(phash1, phash2)

    def test_extract_rejects_empty_oversized_and_unsupported_media(self):
        with self.assertRaises(api.APIError) as ctx_empty:
            asyncio.run(api.extract(_make_upload(b"", "empty.png")))
        self.assertEqual(ctx_empty.exception.status_code, 400)
        self.assertEqual(ctx_empty.exception.code, "INVALID_IMAGE")

        with self.assertRaises(api.APIError) as ctx_big:
            asyncio.run(api.extract(_make_upload(b"x" * (api.MAX_FILE_BYTES + 1), "big.png")))
        self.assertEqual(ctx_big.exception.status_code, 413)
        self.assertEqual(ctx_big.exception.code, "FILE_TOO_LARGE")

        with self.assertRaises(api.APIError) as ctx_pdf:
            asyncio.run(api.extract(_make_upload(b"%PDF-1.4", "doc.pdf")))
        self.assertEqual(ctx_pdf.exception.status_code, 400)

        gif_buf = io.BytesIO()
        Image.new("RGB", (20, 20)).save(gif_buf, format="GIF")
        with self.assertRaises(api.APIError) as ctx_gif:
            asyncio.run(api.extract(_make_upload(gif_buf.getvalue(), "anim.gif")))
        self.assertEqual(ctx_gif.exception.status_code, 415)
        self.assertEqual(ctx_gif.exception.code, "UNSUPPORTED_MEDIA_TYPE")

    def test_extract_returns_422_when_unreadable_and_llm_disabled(self):
        raw = _make_png_bytes(320, 200)
        with (
            patch.dict(os.environ, {"ENABLE_LLM_FALLBACK": "false", "GEMINI_API_KEY": ""}),
            patch.object(api, "ocr_engine", return_value=([], 0.01)),
            patch.object(api, "is_ocr_ready", return_value=True),
        ):
            with self.assertRaises(api.APIError) as ctx:
                asyncio.run(api.extract(_make_upload(raw, "blank.png")))
        self.assertEqual(ctx.exception.status_code, 422)
        self.assertEqual(ctx.exception.code, "UNREADABLE_PROOF")

    def test_extract_triggers_llm_fallback_and_handles_quota_gracefully(self):
        raw = _make_png_bytes(320, 200)
        fake_llm_instance = MagicMock()
        fake_llm_instance.extract.return_value = {
            "amount": 75000,
            "transaction_time": "2026-12-10T11:30:00+07:00",
            "transaction_id": "RRN-998877",
            "source": "transfer",
            "confidence": {
                "amount": 0.91,
                "transaction_time": 0.91,
                "transaction_id": 0.91,
                "source": 0.91,
            },
            "warnings": [],
        }

        with (
            patch.dict(os.environ, {"ENABLE_LLM_FALLBACK": "true", "GEMINI_API_KEY": "fake-key"}),
            patch.object(api, "ocr_engine", return_value=([], 0.01)),
            patch.object(api, "is_ocr_ready", return_value=True),
            patch.object(api, "LlmFallbackExtractor", return_value=fake_llm_instance),
        ):
            res = asyncio.run(api.extract(_make_upload(raw, "blur.png")))

        self.assertTrue(res["success"])
        data = res["data"]
        self.assertEqual(data["amount"], 75000)
        self.assertEqual(data["method_used"], "llm_fallback")
        self.assertEqual(len(data["image_sha256"]), 64)
        self.assertEqual(len(data["image_phash"]), 16)

        # Partial OCR must survive when LLM raises quota error
        partial_ocr = ([([[0, 0], [100, 0], [100, 20], [0, 20]], "Total Bayar Rp 50.000", 0.60)], 0.02)
        quota_llm = MagicMock()
        quota_llm.extract.side_effect = LlmFallbackError(503, "AI_UNAVAILABLE", "Quota exceeded")
        with (
            patch.dict(os.environ, {"ENABLE_LLM_FALLBACK": "true", "GEMINI_API_KEY": "fake-key", "OCR_CONFIDENCE_THRESHOLD": "0.9"}),
            patch.object(api, "ocr_engine", return_value=partial_ocr),
            patch.object(api, "is_ocr_ready", return_value=True),
            patch.object(api, "LlmFallbackExtractor", return_value=quota_llm),
        ):
            res_partial = asyncio.run(api.extract(_make_upload(raw, "partial.png")))

        self.assertEqual(res_partial["data"]["amount"], 50000)
        self.assertEqual(res_partial["data"]["method_used"], "ocr")
        self.assertIn("LLM_FALLBACK_FAILED", res_partial["data"]["warnings"])

    def test_parse_llm_json_enforces_no_guessing_and_strips_fences(self):
        parsed = parse_llm_json(
            '```json\n{"amount": 42000, "transaction_time": "invalid", "transaction_id": "N/A", "source": "GoPay", "confidence": 0.92}\n```'
        )
        self.assertEqual(parsed["amount"], 42000)
        self.assertIsNone(parsed["transaction_time"])
        self.assertIsNone(parsed["transaction_id"])
        self.assertEqual(parsed["source"], "QRIS")
        self.assertEqual(parsed["confidence"]["transaction_time"], 0.0)
        self.assertEqual(parsed["confidence"]["transaction_id"], 0.0)
        self.assertIn("UNREADABLE_TIME", parsed["warnings"])
        self.assertIn("UNREADABLE_TRANSACTION_ID", parsed["warnings"])

    def test_parse_llm_json_normalizes_naive_datetime_to_wib(self):
        parsed = parse_llm_json(
            '{"amount": 42000, "transaction_time": "2026-12-10 09:15:00", '
            '"transaction_id": null, "source": null, "confidence": 0.9}'
        )
        self.assertEqual(parsed["transaction_time"], "2026-12-10T09:15:00+07:00")
        self.assertEqual(parsed["confidence"]["transaction_time"], 0.9)
        self.assertNotIn("UNREADABLE_TIME", parsed["warnings"])

        date_only = parse_llm_json(
            '{"amount": null, "transaction_time": "2026-12-10", '
            '"transaction_id": null, "source": null}'
        )
        self.assertIsNone(date_only["transaction_time"])
        self.assertEqual(date_only["confidence"]["transaction_time"], 0.0)
        self.assertIn("UNREADABLE_TIME", date_only["warnings"])

    def test_extract_uses_llm_to_fill_unreadable_time_without_losing_ocr_amount(self):
        raw = _make_png_bytes(320, 200)
        partial_ocr = (
            ([([[0, 0], [100, 0], [100, 20], [0, 20]], "Total Bayar Rp 50.000", 0.95)], 0.02)
        )
        llm_instance = MagicMock()
        llm_instance.extract.return_value = {
            "amount": None,
            "transaction_time": "2026-12-10T09:15:00+07:00",
            "transaction_id": None,
            "source": None,
            "confidence": {
                "amount": 0.0,
                "transaction_time": 0.93,
                "transaction_id": 0.0,
                "source": 0.0,
            },
            "warnings": ["UNREADABLE_AMOUNT", "UNREADABLE_TRANSACTION_ID", "UNREADABLE_SOURCE"],
        }

        with (
            patch.dict(os.environ, {"ENABLE_LLM_FALLBACK": "true", "GEMINI_API_KEY": "fake-key"}),
            patch.object(api, "ocr_engine", return_value=partial_ocr),
            patch.object(api, "is_ocr_ready", return_value=True),
            patch.object(api.preprocessor, "process_pil", return_value={"is_blurry": False, "image": Image.new("RGB", (320, 200))}),
            patch.object(api, "LlmFallbackExtractor", return_value=llm_instance),
        ):
            res = asyncio.run(api.extract(_make_upload(raw, "partial.png")))

        data = res["data"]
        llm_instance.extract.assert_called_once()
        self.assertEqual(data["amount"], 50000)
        self.assertEqual(data["transaction_time"], "2026-12-10T09:15:00+07:00")
        self.assertEqual(data["method_used"], "llm_fallback")
        self.assertGreater(data["confidence"]["amount"], 0.8)
        self.assertGreater(data["confidence"]["transaction_time"], 0.8)
        self.assertNotIn("UNREADABLE_TIME", data["warnings"])

    def test_extract_fixture_end_to_end(self):
        if not FIXTURE_PATH.exists() or not api.is_ocr_ready():
            self.skipTest("Fixture atau RapidOCR belum tersedia di environment ini")
        raw = FIXTURE_PATH.read_bytes()
        with patch.dict(os.environ, {"ENABLE_LLM_FALLBACK": "false", "GEMINI_API_KEY": ""}):
            res = asyncio.run(api.extract(_make_upload(raw, FIXTURE_PATH.name)))
        self.assertTrue(res["success"])
        data = res["data"]
        self.assertEqual(data["amount"], 25000)
        self.assertEqual(data["transaction_time"], "2026-12-10T09:15:00+07:00")
        self.assertEqual(data["transaction_id"], "000123456")
        self.assertEqual(data["source"], "QRIS")
        self.assertEqual(data["method_used"], "ocr")
        self.assertEqual(len(data["image_sha256"]), 64)
        self.assertEqual(len(data["image_phash"]), 16)
        self.assertGreater(data["confidence"]["amount"], 0.8)

    def test_benchmark_sanitize_ocr_text_redacts_pii(self):
        from ai_ocr.src.benchmark_ocr import sanitize_ocr_text

        sample = "Sumber Dana | BUDI SANTOSO | ****1234 | Customer PAN 9360081112345678 | Total Rp 25.000"
        cleaned = sanitize_ocr_text(sample)
        self.assertNotIn("BUDI SANTOSO", cleaned)
        self.assertNotIn("****1234", cleaned)
        self.assertNotIn("9360081112345678", cleaned)
        self.assertIn("[REDACTED_NAME]", cleaned)
        self.assertIn("[REDACTED_PAN]", cleaned)
        self.assertIn("Total Rp 25.000", cleaned)


if __name__ == "__main__":
    unittest.main()

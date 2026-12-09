import sys
import unittest
from pathlib import Path


# The training and prediction scripts import their modules from ai_ocr/src.
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from receipt_parser import extract_nominal
from text_features import extract_nominal_candidates


class NominalCandidatesTest(unittest.TestCase):
    def test_the_ranker_only_receives_the_payment_occurrence(self):
        for text, expected in (
            ("Amount IDR 1,500.00 | Fee IDR 2,500.00", 1500),
            ("Fee | IDR 2,500.00 | Amount | IDR 1,500.00", 1500),
            ("Biaya Admin: Rp3.000 | Nominal Rp3.000", 3000),
        ):
            with self.subTest(text=text):
                values = [c["value"] for c in extract_nominal_candidates(text)]
                self.assertEqual(values, [expected])

    def test_a_fee_alone_cannot_be_returned_by_the_regex_fallback(self):
        for text in ("Fee IDR 2,500.00", "Biaya Admin\nRp2.500"):
            with self.subTest(text=text):
                self.assertIsNone(extract_nominal(text))

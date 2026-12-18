import unittest

from ai_ocr.src.receipt_fields import read_receipt


class ReceiptFieldsTest(unittest.TestCase):
    def test_bca_transfer_uses_the_amount_row_even_when_the_fee_is_larger(self):
        result = read_receipt([
            "BCA", "TransferSuccessful", "IDR1,500.00",
            "Beneficiary Account No.", "000-000-0001",
            "Amount", "IDR1,500.00", "Fee", "IDR2,500.00",
        ])

        self.assertEqual(result["amount"], 1500)
        self.assertEqual(result["source"], "transfer")
        self.assertIsNone(result["transaction_id"])

    def test_bca_transfer_uses_summary_amount_when_amount_label_is_unreadable(self):
        result = read_receipt([
            "BCA", "Transfer Successful", "01 Dec 2026 19:29:31",
            "IDR - 33,500.00", "Beneficiary Name", "AURELIA DAVINA",
            "Beneficiary Account No.", "180-202-0664",
            "Fee", "IDR 2,500.00", 
        ])

        self.assertEqual(result["amount"], 33500)

    def test_bca_summary_amount_stays_unreadable_when_multiple_values_precede_beneficiary(self):
        result = read_receipt([
            "Transfer Successful", "IDR 33,500.00", "IDR 2,500.00",
            "Beneficiary Name", "AURELIA DAVINA",
        ])

        self.assertIsNone(result["amount"])

    def test_transfer_datetime_with_ocr_spaces_removed(self):
        for timestamp in ("01Dec202619:22:03", "01 Dec 2026 19:22:03"):
            with self.subTest(timestamp=timestamp):
                result = read_receipt(["TransferSuccessful", timestamp])
                self.assertEqual(result["transaction_time"], "2026-12-01T19:22:03+07:00")

    def test_common_indonesian_datetime_formats_are_normalized_to_wib(self):
        for timestamp, expected in (
            ("2026-12-10 09:15:00", "2026-12-10T09:15:00+07:00"),
            ("10/12/2026 09:15:00", "2026-12-10T09:15:00+07:00"),
            ("10-12-2026 09:15", "2026-12-10T09:15:00+07:00"),
            ("10 Des 2026 09:15 WIB", "2026-12-10T09:15:00+07:00"),
            ("10 Des 2026 09.15.00", "2026-12-10T09:15:00+07:00"),
        ):
            with self.subTest(timestamp=timestamp):
                result = read_receipt([timestamp])
                self.assertEqual(result["transaction_time"], expected)

    def test_fee_and_date_without_a_clock_leave_the_missing_fields_empty(self):
        result = read_receipt(["TransferSuccessful", "01Dec2026", "Fee", "IDR2,500.00"])
        self.assertIsNone(result["amount"])
        self.assertIsNone(result["transaction_time"])
        self.assertIsNone(result["transaction_id"])

    def test_gopay_summary_uses_the_amount_above_the_payment_heading(self):
        result = read_receipt([
            "10.276",
            "Rp3.500",
            "Successfully paid to Sample Store",
            "Yay,yougot35GoPayCoins!",
            "Paymentdetails",
            "Status",
            "Successful",
            "Showmore",
        ])

        self.assertEqual(result["amount"], 3500)
        self.assertEqual(result["source"], "GoPay")
        self.assertIsNone(result["transaction_time"])
        self.assertIsNone(result["transaction_id"])

    def test_labeled_total_takes_priority_over_the_summary_amount(self):
        result = read_receipt([
            "Rp3.500",
            "SuccessfullypaidtoSampleStore",
            "Total Bayar Rp4.000",
            "04/12/2026 14:20",
            "Transaction ID: 000123456",
        ])

        self.assertEqual(result["amount"], 4000)
        self.assertEqual(result["transaction_time"], "2026-12-04T14:20:00+07:00")
        self.assertEqual(result["transaction_id"], "000123456")

    def test_unrelated_rupiah_amount_does_not_fill_the_transaction_total(self):
        result = read_receipt(["Wallet Balance", "Rp50.000", "Payment details", "Successful"])
        self.assertIsNone(result["amount"])

    def test_two_different_payment_headings_leave_the_amount_for_review(self):
        result = read_receipt([
            "Rp3.500",
            "SuccessfullypaidtoSampleStore",
            "Rp4.000",
            "Successfully paid to Another Store",
        ])
        self.assertIsNone(result["amount"])


if __name__ == "__main__":
    unittest.main()

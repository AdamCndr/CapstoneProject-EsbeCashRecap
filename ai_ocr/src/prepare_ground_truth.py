from pathlib import Path
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent.parent

def gabung_ground_truth(file_awal: str, file_akhir: str, output_csv: str = "ground_truth_qris_clean.csv"):
    # 1. Baca kedua file sesuai pemisah masing-masing
    df_awal = pd.read_csv(
        file_awal,
        sep=",",
        dtype={"id_referensi_nontunai": str},
        keep_default_na=False
    )
    df_akhir = pd.read_csv(
        file_akhir,
        sep=";",
        dtype={"id_referensi_nontunai": str},
        keep_default_na=False
    )

    # 2. Samakan format tanggal ke YYYY-MM-DD
    df_awal["tanggal"] = pd.to_datetime(df_awal["tanggal"], format="%Y-%m-%d", errors="coerce")
    df_akhir["tanggal"] = pd.to_datetime(df_akhir["tanggal"], format="%d/%m/%Y", errors="coerce")

    # 3. Gabungkan kedua dataset (total 298 baris: QRX-001 s.d. QRX-298)
    df = pd.concat([df_awal, df_akhir], ignore_index=True)

    # 4. Rapikan kolom shift ('sore'/'Sore' diseragamkan menjadi 'Siang')
    df["shift"] = df["shift"].str.strip().str.capitalize().replace({"Sore": "Siang"})

    # 5. Seragamkan nama sumber pembayaran (bank / e-wallet)
    mapping_sumber = {
        "bri qris": "BRI", "bri": "BRI",
        "bca qris": "BCA", "bca": "BCA",
        "bca syariah qris": "BCA Syariah",
        "bca digital qris": "BCA Digital",
        "mandiri qris": "Mandiri", "mandiri": "Mandiri",
        "bni qris": "BNI", "bni": "BNI",
        "bsi qris": "BSI", "bsi": "BSI",
        "btn": "BTN",
        "bank jateng qris": "Bank Jateng",
        "bank jago qris": "Bank Jago", "bank jago": "Bank Jago",
        "bank muamalat": "Bank Muamalat",
        "superbank qris": "SuperBank",
        "seabank qris": "SeaBank", "seabank": "SeaBank",
        "gopay qris": "GoPay", "gopay": "GoPay",
        "dana qris": "DANA", "dana": "DANA",
        "shopeepay qris": "ShopeePay", "shopee qris": "ShopeePay", "shopeepay": "ShopeePay",
        "ovo qris": "OVO", "ovo cash": "OVO",
        "linkaja": "LinkAja"
    }
    df["sumber_pembayaran"] = (
        df["sumber_pembayaran"]
        .str.strip()
        .str.lower()
        .map(mapping_sumber)
        .fillna(df["sumber_pembayaran"])
    )

    # 6. Konversi kolom angka ke integer
    for col in ["pendapatan_kotor", "pengeluaran", "pendapatan_bersih"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0).astype(int)

    # 7. Tandai kualitas ID referensi agar tidak merusak perhitungan akurasi OCR
    def cek_status_id(val: str) -> str:
        val = str(val).strip()
        if val == "" or val.upper() == "NULL":
            return "KOSONG"
        if "E+" in val.upper() or "," in val:
            return "RUSAK_SCIENTIFIC"
        return "VALID"

    df["status_id_referensi"] = df["id_referensi_nontunai"].apply(cek_status_id)
    df["id_referensi_nontunai"] = df["id_referensi_nontunai"].replace({"NULL": ""})

    # 8. Lengkapi kolom hari dan kembalikan tanggal ke format string standar
    hari_indo = {0: "Senin", 1: "Selasa", 2: "Rabu", 3: "Kamis", 4: "Jumat", 5: "Sabtu", 6: "Minggu"}
    df["hari"] = df["tanggal"].dt.day_of_week.map(hari_indo)
    df["tanggal"] = df["tanggal"].dt.strftime("%Y-%m-%d")

    df.to_csv(output_csv, index=False)
    print(f"Berhasil menyimpan {len(df)} baris ke {output_csv}")
    print("\nRingkasan Status ID Referensi:")
    print(df["status_id_referensi"].value_counts())

if __name__ == "__main__":
    gabung_ground_truth(
        file_awal=str(BASE_DIR / "data/raw_csv/dataset_pendapatan_esbe_non_tunai - template_dataset_pendapatan_esbe.csv"),
        file_akhir=str(BASE_DIR / "data/raw_csv/Data qris.csv"),
        output_csv=str(BASE_DIR / "data/output/ground_truth_qris_clean.csv"),
    )
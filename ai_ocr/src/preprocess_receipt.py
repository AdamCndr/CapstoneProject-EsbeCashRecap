from pathlib import Path
import cv2
import numpy as np
from PIL import Image, ImageOps

BASE_DIR = Path(__file__).resolve().parent.parent


class ReceiptPreprocessor:
    def __init__(self, target_width: int = 1000):
        # Lebar 1000px menjaga teks kecil tetap tajam sekaligus hemat RAM di server free tier
        self.target_width = target_width

    @staticmethod
    def load_image_bgr(image_path: str) -> np.ndarray:
        """Membaca gambar sambil menghormati orientasi EXIF (foto HP miring/terbalik)."""
        try:
            with Image.open(image_path) as pil_img:
                pil_img = ImageOps.exif_transpose(pil_img).convert("RGB")
                return cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        except Exception:
            img = cv2.imread(str(image_path))
            if img is None:
                raise FileNotFoundError(f"Gambar tidak ditemukan atau rusak: {image_path}")
            return img

    @staticmethod
    def encode_image_bytes(image: np.ndarray, ext: str = ".jpg", jpeg_quality: int = 90) -> bytes:
        """Meng-encode array gambar OpenCV langsung ke bytes di memori tanpa file sementara."""
        params = [int(cv2.IMWRITE_JPEG_QUALITY), jpeg_quality] if ext.lower() in {".jpg", ".jpeg"} else []
        ok, buf = cv2.imencode(ext, image, params)
        if not ok:
            raise ValueError(f"Gagal meng-encode gambar ke format {ext}")
        return buf.tobytes()

    def resize_maintain_aspect(self, image: np.ndarray) -> np.ndarray:
        h, w = image.shape[:2]
        if w == self.target_width:
            return image
        scale = self.target_width / float(w)
        new_height = int(h * scale)
        interpolation = cv2.INTER_AREA if scale < 1.0 else cv2.INTER_CUBIC
        return cv2.resize(image, (self.target_width, new_height), interpolation=interpolation)

    def enhance_contrast_clahe(self, gray_image: np.ndarray) -> np.ndarray:
        # Meratakan pencahayaan (berguna untuk foto layar HP atau bayangan kertas struk)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        return clahe.apply(gray_image)

    def denoise(self, gray_image: np.ndarray) -> np.ndarray:
        # Mengurangi bintik kamera tanpa menghilangkan garis tipis angka
        return cv2.fastNlMeansDenoising(gray_image, None, h=10, templateWindowSize=7, searchWindowSize=21)

    def check_blur_score(self, gray_image: np.ndarray) -> float:
        # Nilai rendah (< 50) menandakan gambar sangat buram -> bisa memicu peringatan input manual
        return float(cv2.Laplacian(gray_image, cv2.CV_64F).var())

    def process_pil(self, pil_image: Image.Image, mode: str = "llm_ready") -> dict:
        """Memproses objek PIL.Image langsung di memori tanpa menulis file sementara."""
        rgb = ImageOps.exif_transpose(pil_image).convert("RGB")
        img = cv2.cvtColor(np.array(rgb), cv2.COLOR_RGB2BGR)
        return self._process_bgr(img, mode=mode)

    def process(self, image_path: str, mode: str = "ocr_clean") -> dict:
        """
        mode:
          - 'llm_ready'    : Gambar BGR yang sudah di-resize (cocok untuk Multimodal LLM / RapidOCR)
          - 'ocr_adaptive' : Resize BGR; terapkan CLAHE ringan hanya jika kontras rendah/buram
          - 'ocr_clean'    : Grayscale + denoise + CLAHE (cocok untuk foto struk bernoise / Tesseract)
          - 'binary'       : Hitam-putih tegas dengan adaptive threshold
        """
        img = self.load_image_bgr(str(image_path))
        return self._process_bgr(img, mode=mode)

    def _process_bgr(self, img: np.ndarray, mode: str = "ocr_clean") -> dict:
        resized = self.resize_maintain_aspect(img)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        blur_score = self.check_blur_score(gray)
        contrast_std = float(gray.std())

        if mode == "llm_ready":
            processed = resized
        elif mode == "ocr_adaptive":
            if contrast_std < 45.0 or blur_score < 50.0:
                lab = cv2.cvtColor(resized, cv2.COLOR_BGR2LAB)
                l_ch, a_ch, b_ch = cv2.split(lab)
                l_ch = self.enhance_contrast_clahe(l_ch)
                processed = cv2.cvtColor(cv2.merge((l_ch, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
            else:
                processed = resized
        elif mode == "ocr_clean":
            denoised = self.denoise(gray)
            processed = self.enhance_contrast_clahe(denoised)
        elif mode == "binary":
            denoised = self.denoise(gray)
            enhanced = self.enhance_contrast_clahe(denoised)
            processed = cv2.adaptiveThreshold(
                enhanced, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 31, 15
            )
        else:
            raise ValueError(
                "Mode tidak dikenal. Pilih: 'llm_ready', 'ocr_adaptive', 'ocr_clean', atau 'binary'."
            )

        return {
            "image": processed,
            "blur_score": round(blur_score, 2),
            "is_blurry": blur_score < 50.0,
            "shape": processed.shape,
        }


def batch_preprocess(input_folder: str, output_folder: str, mode: str = "ocr_clean"):
    in_dir = Path(input_folder)
    out_dir = Path(output_folder)
    out_dir.mkdir(parents=True, exist_ok=True)

    preprocessor = ReceiptPreprocessor(target_width=1000)
    ekstensi_valid = {".jpg", ".jpeg", ".png", ".webp"}

    files = [f for f in in_dir.iterdir() if f.suffix.lower() in ekstensi_valid]
    print(f"Memproses {len(files)} gambar dari '{input_folder}'...")

    for file_path in sorted(files):
        result = preprocessor.process(str(file_path), mode=mode)
        out_path = out_dir / f"{file_path.stem}_clean.png"
        cv2.imwrite(str(out_path), result["image"])
        status = "BURAM (Perlu cek manual)" if result["is_blurry"] else "OK"
        print(f"- {file_path.name} -> Blur Score: {result['blur_score']} [{status}]")


if __name__ == "__main__":
    batch_preprocess(
        input_folder=str(BASE_DIR / "data/sampel_struk"),
        output_folder=str(BASE_DIR / "data/output/sampel_struk_clean"),
        mode="ocr_clean",
    )

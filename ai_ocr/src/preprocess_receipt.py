import cv2
import numpy as np
from pathlib import Path

class ReceiptPreprocessor:
    def __init__(self, target_width: int = 1000):
        # Lebar 1000px menjaga teks kecil tetap tajam sekaligus hemat RAM di server free tier
        self.target_width = target_width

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

    def process(self, image_path: str, mode: str = "ocr_clean") -> dict:
        """
        mode:
          - 'llm_ready' : Gambar RGB yang sudah di-resize (cocok untuk Multimodal LLM / PaddleOCR)
          - 'ocr_clean' : Grayscale + denoise + CLAHE (cocok untuk Tesseract / EasyOCR)
          - 'binary'    : Hitam-putih tegas dengan adaptive threshold
        """
        img = cv2.imread(str(image_path))
        if img is None:
            raise FileNotFoundError(f"Gambar tidak ditemukan atau rusak: {image_path}")

        resized = self.resize_maintain_aspect(img)
        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        blur_score = self.check_blur_score(gray)

        if mode == "llm_ready":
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
            raise ValueError("Mode tidak dikenal. Pilih: 'llm_ready', 'ocr_clean', atau 'binary'.")

        return {
            "image": processed,
            "blur_score": round(blur_score, 2),
            "is_blurry": blur_score < 50.0,
            "shape": processed.shape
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
        input_folder="ai_ocr/data/sampel_struk",
        output_folder="ai_ocr/data/output/sampel_struk_clean",
        mode="ocr_clean"
    )
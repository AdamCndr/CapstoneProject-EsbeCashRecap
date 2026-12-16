import hashlib
from PIL import Image


def _to_grayscale_white_bg(image: Image.Image) -> Image.Image:
    """Mengonversi gambar ke grayscale dengan meratakan transparansi di atas latar putih."""
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        white_bg = Image.new("RGB", rgba.size, (255, 255, 255))
        white_bg.paste(rgba, mask=rgba.split()[3])
        return white_bg.convert("L")
    return image.convert("L")


def compute_image_hashes(raw_bytes: bytes, image: Image.Image) -> tuple[str, str]:
    """Menghitung SHA-256 bytes file dan perceptual dHash 64-bit (16 karakter hex)."""
    sha256_hex = hashlib.sha256(raw_bytes).hexdigest()

    gray = _to_grayscale_white_bg(image).resize((9, 8), Image.Resampling.LANCZOS)
    pixels = list(gray.get_flattened_data() if hasattr(gray, "get_flattened_data") else gray.getdata())
    bits = 0
    for row in range(8):
        offset = row * 9
        for col in range(8):
            bits = (bits << 1) | int(pixels[offset + col] > pixels[offset + col + 1])

    return sha256_hex, f"{bits:016x}"

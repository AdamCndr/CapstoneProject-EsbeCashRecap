/**
 * Mengompres gambar di browser menggunakan HTML5 Canvas sebelum diunggah ke server.
 * Foto kamera HP modern bisa berukuran 5–12 MB; fungsi ini mengecilkan sisi terpanjang
 * ke maksimal 1600 px dengan format JPEG kualitas 0.8 agar upload cepat dan hemat kuota.
 *
 * @param {File} file - File gambar asli dari <input type="file">
 * @param {object} [options]
 * @param {number} [options.maxSide=1600] - Ukuran maksimal sisi terpanjang (px)
 * @param {number} [options.quality=0.8] - Kualitas JPEG (0.0 – 1.0)
 * @returns {Promise<File>} File JPEG hasil kompresi
 */
export async function compressImageForUpload(file, options = {}) {
  const { maxSide = 1600, quality = 0.8 } = options;

  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('File yang dipilih bukan gambar yang valid.');
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    // Muat gambar ke elemen Image agar kita bisa membaca dimensi aslinya (naturalWidth/Height)
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      image.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    // Hitung dimensi baru sambil menjaga rasio aspek, tanpa memperbesar gambar kecil
    const longestSide = Math.max(srcWidth, srcHeight);
    const scale = longestSide > maxSide ? maxSide / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar Canvas.');
    }

    // Isi latar putih terlebih dahulu agar gambar PNG transparan tidak berubah hitam saat jadi JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error('Gagal mengonversi gambar ke format JPEG.'));
          }
        },
        'image/jpeg',
        quality
      );
    });

    const baseName = (file.name || 'bukti').replace(/\.[^.]+$/, '');
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } finally {
    // Selalu bebaskan object URL agar memori browser HP tidak bocor
    URL.revokeObjectURL(objectUrl);
  }
}


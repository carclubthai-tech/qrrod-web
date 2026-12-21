const ALLOWED_SLIP_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_SLIP_BYTES = 10 * 1024 * 1024; // 10 MB before compression
const MAX_DIMENSION = 720;
const MAX_DATA_URL_LENGTH = 260_000; // ~195 KB binary, safe within Firestore 1 MB document limit

export function isSafeSlipDataUrl(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

export async function compressSlipImage(file: File): Promise<string> {
  if (!ALLOWED_SLIP_MIME.has(file.type)) {
    throw new Error('รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น');
  }
  if (file.size > MAX_RAW_SLIP_BYTES) {
    throw new Error('ไฟล์รูปภาพมีขนาดใหญ่เกิน 10 MB กรุณาเลือกไฟล์ขนาดเล็กลง');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพสลิปได้'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    let width = Math.max(1, Math.round(img.naturalWidth * scale));
    let height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('เบราว์เซอร์ไม่รองรับการย่อขนาดรูปภาพ');
    }

    // Re-encode onto canvas to strip metadata and shrink size before storing in Firestore
    const qualities = [0.72, 0.58, 0.45, 0.34];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#0B0B0D';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualities) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
          return dataUrl;
        }
      }

      // Shrink dimensions further if still larger than budget
      width = Math.max(240, Math.round(width * 0.72));
      height = Math.max(240, Math.round(height * 0.72));
    }

    throw new Error('ไม่สามารถย่อขนาดสลิปให้พอดีกับพื้นที่จัดเก็บได้ กรุณาครอบภาพให้เล็กลง');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

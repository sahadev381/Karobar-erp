export interface ResizedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const MAX_DIMENSION = 220;
const MAX_DATA_URL_CHARS = 38000;

/**
 * Automatically resizes and compresses a product photo in the browser to a
 * minimal lightweight thumbnail (max 220x220, WebP/JPEG) so it loads fast and
 * stays safely within Firestore document limits.
 */
export async function resizeProductImage(file: File): Promise<ResizedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = bitmapUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    let width = Math.max(1, Math.round(img.width * scale));
    let height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported in this browser.');

    let dataUrl = '';
    const qualities = [0.68, 0.55, 0.42];
    const formats: ('image/webp' | 'image/jpeg')[] = ['image/webp', 'image/jpeg'];

    outer: for (let pass = 0; pass < 3; pass++) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      for (const fmt of formats) {
        for (const q of qualities) {
          const candidate = canvas.toDataURL(fmt, q);
          // Some browsers silently fall back to PNG if WebP isn't supported; enforce allowed regex
          if (!/^data:image\/(webp|jpeg|png);base64,/.test(candidate)) continue;
          if (candidate.length <= MAX_DATA_URL_CHARS) {
            dataUrl = candidate;
            break outer;
          }
        }
      }
      // Shrink further if still above max byte budget
      width = Math.max(64, Math.round(width * 0.72));
      height = Math.max(64, Math.round(height * 0.72));
    }

    if (!dataUrl) {
      throw new Error('Image is too complex to compress below 38 KB. Try a simpler photo.');
    }

    const base64Part = dataUrl.split(',')[1] ?? '';
    const compressedBytes = Math.round((base64Part.length * 3) / 4);

    return {
      dataUrl,
      width,
      height,
      originalBytes: file.size,
      compressedBytes,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

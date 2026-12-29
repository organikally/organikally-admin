// Smaller pictures upload faster and load faster on a phone. Shared by every upload box for
// website pictures. Video and other files are never touched.

export const MAX_SIDE = 1600;

/** The size that fits inside `max` on its long side, keeping the shape. Never larger than the original. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const long = Math.max(width, height);
  if (!(long > max)) return { width, height };
  const scale = max / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Pictures that are already tiny, or that lose their meaning when redrawn (moving pictures), stay as they are. */
export function canResize(type: string): boolean {
  return /^image\/(jpeg|png|webp|bmp)$/i.test(type);
}

function webpName(name: string): string {
  const dot = name.lastIndexOf('.');
  return `${dot > 0 ? name.slice(0, dot) : name}.webp`;
}

/**
 * A copy of the picture at most 1600 px on the long side, as WebP. The original comes back
 * when the browser cannot do it, the file is not a picture it can redraw, or the new file is not smaller.
 */
export async function prepareImage(file: File): Promise<File> {
  try {
    if (!canResize(file.type) || typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) return file;
    return new File([blob], webpName(file.name), { type: 'image/webp', lastModified: Date.now() });
  } catch {
    return file;
  }
}

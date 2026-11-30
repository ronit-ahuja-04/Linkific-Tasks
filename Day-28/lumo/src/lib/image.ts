import { AppError } from './errors';

/** Covers are 16:9, at most 1280×720, saved as WebP: a phone photo of several MB becomes ~100 KB. */
export const COVER = { width: 1280, height: 720, types: ['image/png', 'image/jpeg', 'image/webp'] };
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

export interface Crop {
  /** The part of the source image to keep (centre crop to 16:9). */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** The output size: never larger than the source, never larger than COVER. */
  width: number;
  height: number;
}

/** Centre-crop any image to 16:9, then scale it down (never up) to fit the cover size. */
export function coverCrop(sourceWidth: number, sourceHeight: number): Crop {
  const ratio = COVER.width / COVER.height;
  let sw = sourceWidth;
  let sh = Math.round(sourceWidth / ratio);
  if (sh > sourceHeight) {
    sh = sourceHeight;
    sw = Math.round(sourceHeight * ratio);
  }
  const sx = Math.round((sourceWidth - sw) / 2);
  const sy = Math.round((sourceHeight - sh) / 2);
  const width = Math.min(COVER.width, sw);
  return { sx, sy, sw, sh, width, height: Math.round(width / ratio) };
}

/** Why a file can't be a cover, or null if it can. */
export function checkCover(file: File): string | null {
  if (!COVER.types.includes(file.type)) return 'Use a PNG, JPEG or WebP image.';
  if (file.size > MAX_SOURCE_BYTES) return 'That image is over 15 MB. Try a smaller one.';
  return null;
}

/** Crop, shrink and re-encode an image in the browser, ready to upload. */
export async function prepareCover(file: File): Promise<File> {
  const problem = checkCover(file);
  if (problem) throw new AppError('validation', problem);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AppError('validation', 'That image couldn’t be opened. Try another file.');
  }
  const crop = coverCrop(bitmap.width, bitmap.height);
  if (crop.width < 480) {
    bitmap.close();
    throw new AppError('validation', 'That image is too small. Use one at least 480 pixels wide.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = crop.width;
  canvas.height = crop.height;
  const context = canvas.getContext('2d');
  if (!context) throw new AppError('server', 'This browser can’t prepare images.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.width, crop.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.85),
  );
  if (!blob) throw new AppError('server', 'That image couldn’t be converted. Try another file.');
  return new File([blob], 'cover.webp', { type: 'image/webp' });
}

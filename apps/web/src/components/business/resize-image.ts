import { imageLimits, type ImageKind } from '@bookly/shared';

export type ImageUse = ImageKind | 'photo';

const longestSide: Record<ImageUse, number> = { logo: 512, cover: 1600, photo: 512 };

/**
 * Makes an image small enough to upload. Drawing it again also removes what is
 * hidden in photos, such as the place where they were taken, and turns every
 * format that the browser can open into PNG or JPEG. Undefined if it cannot.
 */
export async function resizeImage(file: File, use: ImageUse): Promise<Blob | undefined> {
  const image = await open(file);
  if (!image) return undefined;
  // An SVG may have no size of its own.
  const [width, height] = [image.naturalWidth || 512, image.naturalHeight || 512];
  const scale = Math.min(1, longestSide[use] / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return undefined;

  const draw = () => context.drawImage(image, 0, 0, canvas.width, canvas.height);
  draw();
  // A logo often has transparent parts, which only PNG keeps.
  if (use === 'logo') {
    const png = await encode(canvas, 'image/png');
    if (png && png.size <= imageLimits.bytes) return png;
  }
  // JPEG has no transparency and would make it black.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  draw();
  for (const quality of [0.85, 0.7, 0.5]) {
    const jpeg = await encode(canvas, 'image/jpeg', quality);
    if (jpeg && jpeg.size <= imageLimits.bytes) return jpeg;
  }
  return undefined;
}

const encode = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

async function open(file: File): Promise<HTMLImageElement | undefined> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}

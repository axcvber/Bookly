export interface ImageInfo {
  type: 'image/png' | 'image/jpeg';
  extension: 'png' | 'jpg';
  width: number;
  height: number;
}

/**
 * Finds out from the content what an image is, never from its name or the type
 * that the sender claims. Other formats are refused, above all SVG, which can
 * contain scripts.
 */
export function readImage(bytes: Uint8Array): ImageInfo | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return readPng(view) ?? readJpeg(view);
}

function readPng(view: DataView): ImageInfo | undefined {
  // Signature, then the length and name of the first part, which has the size.
  if (view.byteLength < 24) return undefined;
  const isPng =
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452;
  if (!isPng) return undefined;
  return sized('image/png', 'png', view.getUint32(16), view.getUint32(20));
}

function readJpeg(view: DataView): ImageInfo | undefined {
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return undefined;
  // A list of parts, each with a marker and its length.
  for (let at = 2; at + 9 <= view.byteLength;) {
    if (view.getUint8(at) !== 0xff) return undefined;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // "Start of frame" has the size. C4, C8 and CC are something else.
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return sized('image/jpeg', 'jpg', view.getUint16(at + 7), view.getUint16(at + 5));
    }
    const length = view.getUint16(at + 2);
    if (length < 2) return undefined;
    at += 2 + length;
  }
  return undefined;
}

function sized(
  type: ImageInfo['type'],
  extension: ImageInfo['extension'],
  width: number,
  height: number,
): ImageInfo | undefined {
  return width > 0 && height > 0 ? { type, extension, width, height } : undefined;
}

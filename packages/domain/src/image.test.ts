import { describe, expect, it } from 'vitest';
import { checkImage } from './profile.js';
import { readImage } from './image.js';

const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  bytes.write('IHDR', 12);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};

/** With another part first, as cameras write it. */
const jpeg = (width: number, height: number, frame = 0xc0) => {
  const size = Buffer.alloc(4);
  size.writeUInt16BE(height, 0);
  size.writeUInt16BE(width, 2);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0xff, 0xc0]),
    Buffer.from([0xff, 0xff, frame, 0, 11, 8]),
    size,
    Buffer.alloc(8),
  ]);
};

describe('readImage', () => {
  it('reads PNG and JPEG with their size', () => {
    expect(readImage(png(512, 300))).toEqual({
      ...{ type: 'image/png', extension: 'png', width: 512, height: 300 },
    });
    for (const frame of [0xc0, 0xc2]) {
      expect(readImage(jpeg(1600, 900, frame))).toEqual({
        ...{ type: 'image/jpeg', extension: 'jpg', width: 1600, height: 900 },
      });
    }
  });

  it('works on a part of a larger buffer, as uploads arrive', () => {
    const bytes = Buffer.concat([Buffer.from('xyz'), png(5, 6)]).subarray(3);
    expect(readImage(bytes)).toMatchObject({ width: 5, height: 6 });
  });

  it.each([
    ['nothing', Buffer.alloc(0)],
    ['text', Buffer.from('<svg onload="alert(1)">'.repeat(4))],
    ['a GIF', Buffer.from('GIF89a'.padEnd(40, '\0'))],
    ['a PNG without a size', png(0, 5)],
    ['only the start of a PNG', png(5, 5).subarray(0, 20)],
    ['only the start of a JPEG', jpeg(5, 5).subarray(0, 12)],
    [
      'a JPEG with a part of length zero',
      Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Uint8Array(40)]),
    ],
  ])('refuses %s', (_name, bytes) => {
    expect(readImage(bytes)).toBeUndefined();
  });
});

it('checkImage refuses a picture that would fill the memory of a browser', () => {
  expect(checkImage(png(4096, 4096)).width).toBe(4096);
  expect(() => checkImage(png(4097, 1))).toThrow('up to 4096 pixels');
});

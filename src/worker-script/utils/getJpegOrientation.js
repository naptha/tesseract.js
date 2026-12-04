'use strict';

const readExifOrientation = (tiff) => {
  const byteOrder = tiff.getUint16(0);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return 1;

  const littleEndian = byteOrder === 0x4949;
  if (tiff.getUint16(2, littleEndian) !== 42) return 1;

  // Only IFD0 describes the main image. IFD1 may describe a separate thumbnail.
  const ifd = tiff.getUint32(4, littleEndian);
  if (ifd < 8 || ifd + 2 > tiff.byteLength) return 1;
  const entriesEnd = ifd + 2 + tiff.getUint16(ifd, littleEndian) * 12;
  if (entriesEnd > tiff.byteLength) return 1;

  for (let entry = ifd + 2; entry < entriesEnd; entry += 12) {
    if (tiff.getUint16(entry, littleEndian) === 0x0112
        && tiff.getUint16(entry + 2, littleEndian) === 3
        && tiff.getUint32(entry + 4, littleEndian) === 1) {
      const orientation = tiff.getUint16(entry + 8, littleEndian);
      return orientation >= 1 && orientation <= 8 ? orientation : 1;
    }
  }
  return 1;
};

module.exports = (image) => {
  const jpeg = new DataView(image.buffer, image.byteOffset, image.byteLength);
  let offset = 2; // Skip the JPEG start-of-image marker.
  while (image[offset] === 0xff) {
    // Skip marker prefix and any fill bytes between segments.
    do { offset += 1; } while (image[offset] === 0xff);
    const marker = image[offset];
    offset += 1;
    if (marker === 0xda || marker === 0xd9 || offset + 2 > jpeg.byteLength) break;
    const size = jpeg.getUint16(offset);
    const next = offset + size;
    if (size < 2 || next > jpeg.byteLength) break;

    // APP1 stores Exif\0\0 before the TIFF header. Other APP1 types can be present.
    if (marker === 0xe1 && size >= 16
        && jpeg.getUint32(offset + 2) === 0x45786966 && jpeg.getUint16(offset + 6) === 0) {
      const tiff = new DataView(jpeg.buffer, jpeg.byteOffset + offset + 8, size - 8);
      return readExifOrientation(tiff);
    }
    offset = next;
  }
  return 1;
};

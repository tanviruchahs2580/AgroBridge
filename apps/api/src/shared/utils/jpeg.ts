/**
 * Dependency-free JPEG metadata stripping.
 *
 * Photos taken on phones carry an APP1 segment holding EXIF: GPS coordinates,
 * device model/serial and timestamps. The disease-upload route validated magic
 * bytes and size but stored the bytes verbatim, so a farmer's home GPS
 * coordinates travelled with every crop photo. This stripper walks the JPEG
 * marker segments and drops APP1 before the image is written to storage.
 *
 * Decisions:
 *  - APP0 (JFIF), APP14 (Adobe colour transform) and APP2 ICC_PROFILE are
 *    KEPT: rendering metadata with no personal data, and removing the colour
 *    profile can visibly shift colours on wide-gamut devices;
 *  - every other APPn segment is dropped — APP1 (EXIF and XMP), APP13
 *    (Photoshop IRB / IPTC captions and locations), APP2 "MPF" (the index of
 *    secondary images) and vendor segments — as is COM (AI-1);
 *  - bytes after EOI are dropped: motion-photo and MPF trailers embed further
 *    images or a video, each with its own metadata (AI-1);
 *  - structural segments (SOF/DQT/DHT/DRI/SOS…) and the entropy-coded scans
 *    are kept byte-for-byte. Scans are walked rather than copied to the end,
 *    so progressive JPEGs (several SOS with tables between them) are cleaned
 *    in every gap;
 *  - anything that does not parse as a well-formed JPEG segment stream ending
 *    in EOI throws, and the caller answers 400 rather than storing bytes it
 *    could not clean.
 */

/** Raised when the buffer is not a parseable JPEG (caller maps to HTTP 400). */
export class JpegMetadataStripError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JpegMetadataStripError";
  }
}

const ICC_SIGNATURE = Buffer.from("ICC_PROFILE\0", "latin1");

/** Whether a length-carrying segment is kept (see file header). */
function keepSegment(marker: number, payload: Buffer): boolean {
  if (marker === 0xfe) return false; // COM
  if (marker < 0xe0 || marker > 0xef) return true; // not APPn: structural
  if (marker === 0xe0 || marker === 0xee) return true; // JFIF, Adobe
  if (marker === 0xe2) return payload.subarray(0, ICC_SIGNATURE.length).equals(ICC_SIGNATURE);
  return false;
}

/**
 * Index just past an entropy-coded scan that starts at `i`: the offset of the
 * next real marker. Inside a scan FF00 is a stuffed data byte and FFD0–FFD7
 * are restart markers; FF followed by more FF is fill.
 */
function scanEnd(input: Buffer, i: number): number {
  while (i < input.length) {
    if (input[i] !== 0xff) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < input.length && input[j] === 0xff) j++;
    if (j >= input.length) break;
    const next = input[j];
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
      i = j + 1;
      continue;
    }
    return i;
  }
  throw new JpegMetadataStripError("scan runs past the end of the buffer (missing EOI)");
}

/** Reads the marker at `i`, skipping fill bytes (FF FF … FF <marker>). */
function readMarker(input: Buffer, i: number): { code: number; next: number } {
  if (input[i] !== 0xff) throw new JpegMetadataStripError(`expected marker at offset ${i}`);
  while (i < input.length && input[i] === 0xff) i++;
  if (i >= input.length) throw new JpegMetadataStripError("truncated after fill byte");
  return { code: input[i], next: i + 1 };
}

/** TEM and RSTn carry no length field. */
function isStandalone(code: number): boolean {
  return code === 0x01 || (code >= 0xd0 && code <= 0xd7);
}

/** End offset of the length-carrying segment whose length field is at `i`. */
function readSegmentEnd(input: Buffer, i: number): number {
  if (i + 2 > input.length) throw new JpegMetadataStripError("truncated segment length");
  const segmentLength = input.readUInt16BE(i);
  if (segmentLength < 2) throw new JpegMetadataStripError("invalid segment length");
  const segmentEnd = i + segmentLength;
  if (segmentEnd > input.length) throw new JpegMetadataStripError("truncated segment body");
  return segmentEnd;
}

/**
 * Returns a copy of a JPEG buffer with metadata segments and trailing bytes
 * removed. Does not mutate the input; returns the input buffer itself when
 * there is nothing to drop.
 */
export function stripJpegMetadata(input: Buffer): Buffer {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    throw new JpegMetadataStripError("missing JPEG SOI");
  }

  const kept: Buffer[] = [input.subarray(0, 2)]; // SOI (FFD8)
  let dropped = false;
  let i = 2;

  for (;;) {
    if (i >= input.length) throw new JpegMetadataStripError("unterminated JPEG (missing EOI)");
    const markerStart = i;
    const marker = readMarker(input, i);
    i = marker.next;

    if (marker.code === 0xd9) {
      kept.push(input.subarray(markerStart, i));
      if (i < input.length) dropped = true; // trailer after EOI
      break;
    }
    if (isStandalone(marker.code)) {
      kept.push(input.subarray(markerStart, i));
      continue;
    }

    const segmentEnd = readSegmentEnd(input, i);

    if (marker.code === 0xda) {
      // SOS: the header, then the entropy-coded scan up to the next marker.
      const end = scanEnd(input, segmentEnd);
      kept.push(input.subarray(markerStart, end));
      i = end;
      continue;
    }

    if (keepSegment(marker.code, input.subarray(i + 2, segmentEnd))) kept.push(input.subarray(markerStart, segmentEnd));
    else dropped = true;

    i = segmentEnd;
  }

  if (!dropped) return input;
  return Buffer.concat(kept);
}

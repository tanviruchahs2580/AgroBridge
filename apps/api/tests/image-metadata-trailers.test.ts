import { describe, expect, it } from "vitest";
import { stripJpegMetadata, JpegMetadataStripError } from "../src/shared/utils/jpeg.js";
import { stripWebpMetadata } from "../src/shared/utils/webp.js";
import { jpegWithExif, webpWithExif } from "./upload-helper.js";

/**
 * AI-1 / AI-6: the strippers removed the obvious EXIF carriers but left three
 * other places personal data rides in a phone photo:
 *  - JPEG: bytes after EOI (MPF secondary images, Samsung/Google motion-photo
 *    trailers that embed a whole video with its own metadata), APP13
 *    (Photoshop IRB / IPTC: captions, names, locations), COM comments, and
 *    APP2 "MPF" (the multi-picture index; ICC profiles share APP2 and stay);
 *  - WebP: the RIFF size kept counting the dropped chunks, and the VP8X header
 *    still advertised EXIF/XMP, so strict decoders reject the cleaned file or
 *    go looking for metadata that is no longer there. Bytes after the RIFF
 *    container were kept too.
 */
const SECRET = "AGROBRIDGE_TRAILER_SECRET";

function seg(marker: number, payload: Buffer): Buffer {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([head, payload]);
}

const SOI = Buffer.from([0xff, 0xd8]);
const APP0 = seg(0xe0, Buffer.from("JFIF\0\x01\x02\0\0\x01\0\x01\0\0", "latin1"));
const SOS = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]);
const SCAN_EOI = Buffer.from([0x12, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x9a, 0xff, 0xd9]);

describe("JPEG: segments and trailers that carry metadata (AI-1)", () => {
  it("drops bytes after EOI (motion-photo / MPF trailers)", () => {
    const trailer = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.from(SECRET, "latin1")]);
    const jpeg = Buffer.concat([SOI, APP0, SOS, SCAN_EOI, trailer]);
    const cleaned = stripJpegMetadata(jpeg);
    expect(cleaned.includes(Buffer.from(SECRET, "latin1"))).toBe(false);
    expect(cleaned.subarray(-2).equals(Buffer.from([0xff, 0xd9]))).toBe(true);
    expect(cleaned.equals(Buffer.concat([SOI, APP0, SOS, SCAN_EOI]))).toBe(true);
  });

  it("drops APP13 (IPTC), COM and APP2 MPF, keeps APP2 ICC_PROFILE and APP14 Adobe", () => {
    const app13 = seg(0xed, Buffer.from(`Photoshop 3.0\0${SECRET}`, "latin1"));
    const com = seg(0xfe, Buffer.from(SECRET, "latin1"));
    const mpf = seg(0xe2, Buffer.from(`MPF\0${SECRET}`, "latin1"));
    const icc = seg(0xe2, Buffer.from("ICC_PROFILE\0\x01\x01colour", "latin1"));
    const adobe = seg(0xee, Buffer.from("Adobe\0\x64\0\0\0\0\x01", "latin1"));
    const jpeg = Buffer.concat([SOI, APP0, app13, com, mpf, icc, adobe, SOS, SCAN_EOI]);
    const cleaned = stripJpegMetadata(jpeg);
    expect(cleaned.includes(Buffer.from(SECRET, "latin1"))).toBe(false);
    expect(cleaned.equals(Buffer.concat([SOI, APP0, icc, adobe, SOS, SCAN_EOI]))).toBe(true);
  });

  it("walks progressive JPEGs: a metadata segment between two scans is dropped too", () => {
    const com = seg(0xfe, Buffer.from(SECRET, "latin1"));
    const scan1 = Buffer.from([0x11, 0x22, 0xff, 0x00, 0x33]);
    const jpeg = Buffer.concat([SOI, APP0, SOS, scan1, com, SOS, SCAN_EOI]);
    const cleaned = stripJpegMetadata(jpeg);
    expect(cleaned.includes(Buffer.from(SECRET, "latin1"))).toBe(false);
    expect(cleaned.equals(Buffer.concat([SOI, APP0, SOS, scan1, SOS, SCAN_EOI]))).toBe(true);
  });

  it("a scan that never reaches EOI is rejected, not stored", () => {
    const jpeg = Buffer.concat([SOI, APP0, SOS, Buffer.from([0x12, 0x34])]);
    expect(() => stripJpegMetadata(jpeg)).toThrow(JpegMetadataStripError);
  });

  it("clean input is returned as the same buffer, and the EXIF fixture stays clean on a second pass", () => {
    const clean = Buffer.concat([SOI, APP0, SOS, SCAN_EOI]);
    expect(stripJpegMetadata(clean)).toBe(clean);
    const once = stripJpegMetadata(jpegWithExif());
    expect(stripJpegMetadata(once)).toBe(once);
  });
});

function chunk(fourcc: string, payload: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.write(fourcc, 0, "latin1");
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload, payload.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);
}

function riff(chunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from("WEBP", "latin1"), ...chunks]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from("RIFF", "latin1"), size, body]);
}

describe("WebP: container consistency after stripping (AI-6)", () => {
  it("rewrites the RIFF size to the cleaned length", () => {
    const cleaned = stripWebpMetadata(webpWithExif());
    expect(cleaned.readUInt32LE(4)).toBe(cleaned.length - 8);
  });

  it("clears the VP8X EXIF and XMP flags and keeps the others", () => {
    // flags: ICC 0x20 | alpha 0x10 | EXIF 0x08 | XMP 0x04
    const vp8x = chunk("VP8X", Buffer.from([0x3c, 0, 0, 0, 1, 0, 0, 1, 0, 0]));
    const webp = riff([
      vp8x,
      chunk("ICCP", Buffer.from("icc")),
      chunk("VP8L", Buffer.from([0x2f, 0, 0, 0, 0])),
      chunk("EXIF", Buffer.from(SECRET, "latin1")),
      chunk("XMP ", Buffer.from(SECRET, "latin1")),
    ]);
    const cleaned = stripWebpMetadata(webp);
    expect(cleaned.includes(Buffer.from(SECRET, "latin1"))).toBe(false);
    expect(cleaned[20]).toBe(0x30);
    expect(cleaned.readUInt32LE(4)).toBe(cleaned.length - 8);
    expect(webp[20]).toBe(0x3c); // the input is not mutated
  });

  it("drops bytes after the RIFF container", () => {
    const base = riff([chunk("VP8L", Buffer.from([0x2f, 0, 0, 0, 0]))]);
    const withTrailer = Buffer.concat([base, Buffer.from(SECRET, "latin1")]);
    const cleaned = stripWebpMetadata(withTrailer);
    expect(cleaned.equals(base)).toBe(true);
    expect(stripWebpMetadata(base)).toBe(base);
  });
});

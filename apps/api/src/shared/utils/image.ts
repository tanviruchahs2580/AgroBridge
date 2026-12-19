import { stripJpegMetadata } from "./jpeg.js";
import { stripPngMetadata } from "./png.js";
import { stripWebpMetadata } from "./webp.js";

export type ImageFormat = "jpeg" | "png" | "webp";

const FORMATS: Record<ImageFormat, { extension: string; contentType: string; strip: (bytes: Buffer) => Buffer }> = {
  jpeg: { extension: ".jpg", contentType: "image/jpeg", strip: stripJpegMetadata },
  png: { extension: ".png", contentType: "image/png", strip: stripPngMetadata },
  webp: { extension: ".webp", contentType: "image/webp", strip: stripWebpMetadata },
};

export const ACCEPTED_IMAGE_MIME_TYPES: ReadonlySet<string> = new Set(Object.values(FORMATS).map((f) => f.contentType));

/**
 * The format the BYTES are, from the full signature (a bare "RIFF" prefix
 * would accept WAV/AVI as WebP). The declared Content-Type is client-chosen,
 * so it never decides stripping, extension or stored type.
 */
export function sniffImageFormat(bytes: Buffer): ImageFormat | null {
  if (startsWith(bytes, JPEG_SIGNATURE)) return "jpeg";
  if (startsWith(bytes, PNG_SIGNATURE)) return "png";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function startsWith(bytes: Buffer, signature: Buffer): boolean {
  return bytes.length >= signature.length && bytes.subarray(0, signature.length).equals(signature);
}

/** Drops location/device metadata in the format's own container; throws on a file it cannot parse. */
export function stripImageMetadata(format: ImageFormat, bytes: Buffer): Buffer {
  return FORMATS[format].strip(bytes);
}

export function imageExtension(format: ImageFormat): string {
  return FORMATS[format].extension;
}

export function imageContentType(format: ImageFormat): string {
  return FORMATS[format].contentType;
}

/** Content type of a stored image, from the extension the sniffed format chose at upload. */
export function contentTypeOfStoredImage(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return FORMATS.png.contentType;
  if (lower.endsWith(".webp")) return FORMATS.webp.contentType;
  return FORMATS.jpeg.contentType;
}

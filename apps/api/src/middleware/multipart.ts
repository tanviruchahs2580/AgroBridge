import busboy from "busboy";
import type { Request } from "express";
import { AppError, badRequest, payloadTooLarge } from "../shared/errors/index.js";

export interface UploadedFile {
  data: Buffer;
  /** Client-declared type — informative only; callers sniff the bytes. */
  declaredMimeType: string;
}

export interface SingleFileUpload {
  file: UploadedFile | null;
  fields: Record<string, string>;
}

export interface SingleFileUploadOptions {
  /** The form field carrying the file; parts under any other name are discarded unread. */
  fileField: string;
  maxFileBytes: number;
  fileTooLargeMessage: string;
  /** Text fields kept; anything else is ignored. */
  fieldNames: readonly string[];
  maxFieldBytes: number;
}

/** Headroom for boundaries and part headers on top of the file itself. */
const ENVELOPE_OVERHEAD_BYTES = 64 * 1024;

/** Accumulates one upload; the first failure wins and is reported once the body is drained. */
class UploadCollector {
  failure: AppError | null = null;
  file: UploadedFile | null = null;
  readonly fields: Record<string, string> = {};
  private fileDone: Promise<void> | null = null;

  constructor(private readonly options: SingleFileUploadOptions) {}

  fail(error: AppError): void {
    this.failure ??= error;
  }

  /** Settles once the kept file, if any, has delivered its last byte. */
  done(): Promise<void> {
    return this.fileDone ?? Promise.resolve();
  }

  readonly onFile = (name: string, stream: busboy.FileStream, info: busboy.FileInfo): void => {
    if (name !== this.options.fileField || this.fileDone) {
      stream.resume();
      return;
    }
    const chunks: Buffer[] = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("limit", () => this.fail(payloadTooLarge(this.options.fileTooLargeMessage)));
    this.fileDone = new Promise((settle) => {
      stream.on("end", () => {
        if (!stream.truncated) this.file = { data: Buffer.concat(chunks), declaredMimeType: info.mimeType.trim().toLowerCase() };
        settle();
      });
      stream.on("error", () => settle());
    });
  };

  readonly onField = (name: string, value: string, info: busboy.FieldInfo): void => {
    if (!this.options.fieldNames.includes(name)) return;
    if (info.valueTruncated) this.fail(badRequest(`Field '${name}' is too long`));
    else this.fields[name] = value;
  };
}

/**
 * Unrelated file parts are drained unread, but each still counts against
 * busboy's `files` limit — a budget of 1 would let a decoy part before the
 * real one take the only slot.
 */
const MAX_FILE_PARTS = 3;

function createParser(req: Request, options: SingleFileUploadOptions): busboy.Busboy {
  try {
    return busboy({
      headers: req.headers,
      limits: {
        files: MAX_FILE_PARTS,
        fileSize: options.maxFileBytes,
        fields: options.fieldNames.length,
        fieldSize: options.maxFieldBytes,
        parts: options.fieldNames.length + MAX_FILE_PARTS,
      },
    });
  } catch {
    // Not multipart, or no boundary parameter.
    throw badRequest("Malformed multipart payload: a multipart/form-data body with a boundary is required");
  }
}

/**
 * Reads a multipart/form-data body carrying one file and a few text fields,
 * streaming it through busboy (RFC 7578: boundary from the header, preamble
 * ignored, parameters read by name). Bytes over a limit are never buffered.
 *
 * A failure is answered only once the request has been drained, so the client
 * reads the 400 instead of an ECONNRESET.
 */
export function readSingleFileUpload(req: Request, options: SingleFileUploadOptions): Promise<SingleFileUpload> {
  return new Promise((resolve, reject) => {
    let parser: busboy.Busboy;
    try {
      parser = createParser(req, options);
    } catch (e) {
      req.resume();
      reject(e instanceof Error ? e : badRequest("Malformed multipart payload"));
      return;
    }
    const collector = new UploadCollector(options);
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      void collector.done().then(() => {
        if (collector.failure) reject(collector.failure);
        else resolve({ file: collector.file, fields: collector.fields });
      });
    };
    const abandon = (error: AppError) => {
      collector.fail(error);
      req.unpipe(parser);
      req.resume();
    };

    let received = 0;
    req.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received > options.maxFileBytes + ENVELOPE_OVERHEAD_BYTES && !collector.failure) abandon(payloadTooLarge("Payload too large"));
    });
    req.on("end", () => collector.failure && settle());
    req.on("error", () => {
      collector.fail(badRequest("Upload interrupted"));
      settle();
    });

    parser.on("file", collector.onFile);
    parser.on("field", collector.onField);
    parser.on("partsLimit", () => collector.fail(badRequest("Too many form parts")));
    parser.on("error", () => {
      abandon(badRequest("Malformed multipart payload"));
      if (req.readableEnded) settle();
    });
    parser.on("close", settle);
    req.pipe(parser);
  });
}

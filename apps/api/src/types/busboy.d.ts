/**
 * Types for busboy 1.6 (the package ships none), limited to the surface
 * middleware/multipart.ts uses. Kept local rather than adding @types/busboy:
 * one consumer, a stable 1.x API, and one less dependency to triage.
 */
declare module "busboy" {
  import type { IncomingHttpHeaders } from "node:http";
  import type { Readable, Writable } from "node:stream";

  namespace busboy {
    interface Limits {
      fieldNameSize?: number;
      fieldSize?: number;
      fields?: number;
      fileSize?: number;
      files?: number;
      parts?: number;
      headerPairs?: number;
    }
    interface Config {
      headers: IncomingHttpHeaders;
      limits?: Limits;
      highWaterMark?: number;
      fileHwm?: number;
      defCharset?: string;
      defParamCharset?: string;
      preservePath?: boolean;
    }
    interface FileInfo {
      filename: string | undefined;
      encoding: string;
      mimeType: string;
    }
    interface FieldInfo {
      nameTruncated: boolean;
      valueTruncated: boolean;
      encoding: string;
      mimeType: string;
    }
    /** Set to true once `limits.fileSize` cut the stream short. */
    interface FileStream extends Readable {
      truncated: boolean;
    }
    interface Busboy extends Writable {
      on(event: "file", listener: (name: string, stream: FileStream, info: FileInfo) => void): this;
      on(event: "field", listener: (name: string, value: string, info: FieldInfo) => void): this;
      on(event: "partsLimit" | "filesLimit" | "fieldsLimit" | "close", listener: () => void): this;
      on(event: "error", listener: (error: Error) => void): this;
    }
  }
  function busboy(config: busboy.Config): busboy.Busboy;
  export = busboy;
}

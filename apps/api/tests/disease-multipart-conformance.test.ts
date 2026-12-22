import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer } from "./helpers.js";
import { EXIF_SECRET_MARKER, jpegWithExif } from "./upload-helper.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

/**
 * WP-23b / SEC-06: the photo intake reads multipart/form-data per RFC 7578 and
 * RFC 2046 — the boundary comes from the Content-Type header, a preamble before
 * the first boundary is ignored, and Content-Disposition parameters are read by
 * name in any order. The hand-rolled parser this replaces took the boundary
 * from the body's first line and matched `name="` inside `filename="`.
 */

const BOUNDARY = "agrobridge-conformance-boundary";

function post(token: string, body: Buffer, contentType = `multipart/form-data; boundary=${BOUNDARY}`) {
  return request(app)
    .post("/api/v1/disease/cases")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", contentType)
    .send(body);
}

function imagePart(disposition: string, data: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: ${disposition}\r\nContent-Type: image/jpeg\r\n\r\n`),
    data,
    Buffer.from("\r\n"),
  ]);
}

const closing = Buffer.from(`--${BOUNDARY}--\r\n`);

describe("disease photo intake — multipart conformance", () => {
  it("ignores a preamble before the first boundary (RFC 2046 §5.1.1)", async () => {
    const f = await registerFarmer();
    const body = Buffer.concat([
      Buffer.from("This is the preamble. It is to be ignored.\r\n"),
      imagePart('form-data; name="image"; filename="leaf.jpg"', jpegWithExif()),
      closing,
    ]);
    const res = await post(f.accessToken, body);
    expect(res.status).toBe(201);
  });

  it("reads the field name regardless of parameter order", async () => {
    const f = await registerFarmer();
    const body = Buffer.concat([imagePart('form-data; filename="leaf.jpg"; name="image"', jpegWithExif()), closing]);
    const res = await post(f.accessToken, body);
    expect(res.status).toBe(201);
  });

  it("strips metadata and stores the bytes from the named part only", async () => {
    const f = await registerFarmer();
    const decoy = Buffer.concat([
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="other"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      Buffer.from("not the image"),
      Buffer.from("\r\n"),
    ]);
    const body = Buffer.concat([decoy, imagePart('form-data; name="image"; filename="leaf.jpg"', jpegWithExif()), closing]);
    const res = await post(f.accessToken, body);
    expect(res.status).toBe(201);
    const imagePath = res.body.data.imagePath as string;
    const stored = readFileSync(path.resolve(imagePath));
    expect(stored.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(stored.toString("latin1")).not.toContain(EXIF_SECRET_MARKER);
    expect(res.body.data.status).toBe("PENDING_REVIEW");
    rmSync(path.resolve(imagePath), { force: true });
  });

  it("a multipart request without a boundary parameter is a 400, not a 500", async () => {
    const f = await registerFarmer();
    const body = Buffer.concat([imagePart('form-data; name="image"; filename="leaf.jpg"', jpegWithExif()), closing]);
    const res = await post(f.accessToken, body, "multipart/form-data");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
  });

  it("an unterminated body is a 400 and stores nothing", async () => {
    const f = await registerFarmer();
    const before = await prisma.diseaseCase.count({ where: { userId: f.user.id } });
    const truncated = imagePart('form-data; name="image"; filename="leaf.jpg"', jpegWithExif()).subarray(0, 120);
    const res = await post(f.accessToken, truncated);
    expect(res.status).toBe(400);
    expect(await prisma.diseaseCase.count({ where: { userId: f.user.id } })).toBe(before);
  });

  it("a text field over its size cap is refused", async () => {
    const f = await registerFarmer();
    const body = Buffer.concat([
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="cropGuess"\r\n\r\n${"x".repeat(5000)}\r\n`),
      imagePart('form-data; name="image"; filename="leaf.jpg"', jpegWithExif()),
      closing,
    ]);
    const res = await post(f.accessToken, body);
    expect(res.status).toBe(400);
  });
});

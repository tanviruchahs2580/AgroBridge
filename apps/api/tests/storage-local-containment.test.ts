import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalStorageProvider } from "../src/providers/storage/local.js";

/**
 * AI-12: LocalStorageProvider resolved any key without the uploads/disease/ prefix as a plain
 * filesystem path, for reads AND deletes. Keys are server-generated today, but the provider is
 * the last line before the filesystem: a key that ever carried "../../etc/…" or an absolute path
 * would read or unlink outside the upload directory. Unprefixed keys (kept for legacy rows) are
 * now honoured only when they resolve inside the provider's base directory.
 */
const root = mkdtempSync(path.join(tmpdir(), "ab-storage-"));
const base = path.join(root, "uploads");
mkdirSync(path.join(base, "disease"), { recursive: true });
const outside = path.join(root, "outside.txt");
writeFileSync(outside, "not an upload");
const legacy = path.join(base, "legacy.jpg");
writeFileSync(legacy, "legacy bytes");

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe("local storage stays inside its base directory (AI-12)", () => {
  const provider = new LocalStorageProvider(base);

  it("refuses to read a path outside the base directory", async () => {
    expect(await provider.get(outside)).toBeNull();
    expect(await provider.get(path.join(base, "..", "outside.txt"))).toBeNull();
  });

  it("refuses to delete a path outside the base directory, and leaves the file", async () => {
    await expect(provider.delete(outside)).rejects.toThrow(/outside the upload directory/);
    expect(existsSync(outside)).toBe(true);
  });

  it("still serves and deletes a legacy unprefixed key inside the base directory", async () => {
    expect((await provider.get(legacy))?.toString()).toBe("legacy bytes");
    await provider.delete(legacy);
    expect(existsSync(legacy)).toBe(false);
  });

  it("prefixed keys keep working", async () => {
    const key = await provider.save("a.jpg", Buffer.from("x"), "image/jpeg");
    expect((await provider.get(key))?.toString()).toBe("x");
    await provider.delete(key);
    expect(await provider.get(key)).toBeNull();
  });
});

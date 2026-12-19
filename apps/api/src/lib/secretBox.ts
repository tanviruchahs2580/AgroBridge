import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

/**
 * Seal and open TOTP secrets at rest (AUTH-18) with AES-256-GCM under
 * `TOTP_ENCRYPTION_KEY`. A sealed value is `enc:v1:` + base64(iv | tag | data);
 * anything without the prefix is a legacy plaintext secret and is returned as
 * is, so rows written before the key existed keep working until they are
 * re-sealed. With no key configured, sealing is the identity (the pre-AUTH-18
 * behaviour) and a sealed value cannot be opened — that is a configuration
 * error, not a wrong code, so it throws.
 */
const PREFIX = "enc:v1:";

function key(): Buffer | null {
  return env.TOTP_ENCRYPTION_KEY ? Buffer.from(env.TOTP_ENCRYPTION_KEY, "hex") : null;
}

function isSealed(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

export function sealSecret(plain: string): string {
  const k = key();
  if (!k) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function openSecret(stored: string): string {
  if (!isSealed(stored)) return stored;
  const k = key();
  if (!k) throw new Error("TOTP secret is sealed but TOTP_ENCRYPTION_KEY is not configured");
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

/** Whether a stored secret should be re-sealed now that a key is configured. */
export function needsSealing(stored: string): boolean {
  return key() !== null && !isSealed(stored);
}

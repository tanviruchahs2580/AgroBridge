import { LOG_REDACT_PATHS } from "./logger.js";

/**
 * Deep-redaction for outbound error reports (Sentry `beforeSend` when it is
 * provisioned): returns a copy of the value with every sensitive key removed,
 * at any depth. The key set derives from LOG_REDACT_PATHS — the same list the
 * logger redacts with — plus the transport names an event typically carries.
 * Values are dropped, not masked: a masked phone still leaks its shape.
 */

const EXTRA_KEYS = ["authorization", "cookie", "accessToken", "coordinates", "otp", "totp", "code"];

const SENSITIVE_KEYS: ReadonlySet<string> = new Set(
  [
    ...LOG_REDACT_PATHS.flatMap((path) => {
      const key = path.split(".").pop() ?? path;
      return key === "headers" ? ["authorization", "cookie"] : [key];
    }),
    ...EXTRA_KEYS,
  ].map((k) => k.toLowerCase()),
);

export function redactSensitive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) continue;
      out[key] = redactSensitive(entry);
    }
    return out;
  }
  return value;
}

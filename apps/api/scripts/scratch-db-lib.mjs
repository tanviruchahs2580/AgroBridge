/**
 * URL helpers for the restore drill (backup-restore-rehearsal.mjs). Kept apart
 * from the script so the target rules are unit-tested
 * (tests/backup-rehearsal-target.test.ts) without a database.
 */

/** The database a postgres url names, without any `?query`. */
export function databaseNameOf(url) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
}

/**
 * Maintenance connection (the `postgres` database) on the SAME server as
 * `scratchUrl`. DROP/CREATE DATABASE for the scratch target must run here —
 * on the server the disposable-target guard vetted — never on the source's.
 */
export function scratchAdminUrl(scratchUrl) {
  const url = new URL(scratchUrl);
  url.pathname = "/postgres";
  return url.toString();
}

const LOCAL_HOSTS = "localhost|127\\.0\\.0\\.1|::1|\\[::1\\]|0\\.0\\.0\\.0";

/**
 * True when `url` names a host a destructive or seeding script may write to:
 * a local host, or one named on `allowSpec` (comma-separated regexes, each
 * matched against the whole hostname). An empty or missing allow-list means
 * local hosts only. Shared by the restore drill (which drops its target) and
 * provision-postgres.mjs (which seeds demo admins into it), PLT-5.
 */
export function isDisposableHost(url, allowSpec) {
  const host = new URL(url).hostname;
  const spec = allowSpec && allowSpec.trim() ? allowSpec : LOCAL_HOSTS;
  return spec
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .some((p) => new RegExp(`^(?:${p})$`, "i").test(host));
}

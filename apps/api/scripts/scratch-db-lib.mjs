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

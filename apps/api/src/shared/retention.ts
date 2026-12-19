import type { PrismaClient } from "@prisma/client";
import { drainPendingPurges } from "../providers/storage/purgeQueue.js";

/**
 * Data-retention enforcement (SEC-06 / ADR-0011) — the single source of truth
 * for the policy and its executor. Two callers share this module:
 *   - `npm run retention` (scripts/retention.mjs, manual/CI), and
 *   `GET /api/v1/ops/retention` (the Vercel cron that runs it in production —
 *   apps/api/vercel.json `crons`), so the scheduled and manual paths can never
 *   drift apart.
 *
 * Policy — stated here and in docs/data-protection.md:
 *   - expired or revoked refresh tokens older than 30 days;
 *   - consumed or expired OTP challenges older than 24 hours (dead auth
 *     secrets have no retention value);
 *   - AuditLog rows older than 180 days (security-trail retention window);
 *   - PendingUploadPurge rows older than 30 days — but only AFTER one final
 *     drain attempt, so the last failure reason is retried before the row is
 *     dropped (otherwise a permanently failing key would pin the row forever).
 *     A dropped row is the last record of a blob that was never deleted, so
 *     the run returns those keys (`abandonedPurgeKeys`, DOM-4) and the caller
 *     logs and counts them — the drop is policy, the leak must be visible;
 *   - AnalyticsEvent / Notification / AiUsageLog / AdvisoryQuery rows older
 *     than 180 days — these four previously sat outside every retention
 *     window and grew without bound (AUD-V3).
 */
export const RETENTION_POLICY = {
  refreshTokensDays: 30,
  otpChallengesHours: 24,
  auditLogDays: 180,
  pendingPurgesDays: 30,
  analyticsEventsDays: 180,
  notificationsDays: 180,
  aiUsageLogsDays: 180,
  advisoryQueriesDays: 180,
} as const;

const DAY_MS = 24 * 3600 * 1000;

/**
 * Audit actions on the money path, kept beyond `auditLogDays` (DOM-5): the
 * withdrawal approver and payer, payment and refund events, procurement
 * approvals and payouts, wallet reconciliations and order checkout/cancel.
 * There is no ledger-retention policy yet (docs/data-protection.md), so these
 * rows are not purged at all until one is set.
 */
const MONEY_AUDIT_ACTION_PREFIXES = ["WITHDRAWAL_", "PAYMENT_", "PROCUREMENT_", "WALLET_", "ORDER_"] as const;

/**
 * Rows removed per statement (PLT-7). One unbounded `deleteMany` per table was
 * a single long statement holding the table's write lock, run inside a
 * request-time-limited function; bounded batches keep each statement short and
 * let the job make progress even when it is cut off.
 */
const DEFAULT_BATCH_SIZE = 1000;

/** The slice of a Prisma model delegate a batched delete needs. */
type BatchDeletable<W> = {
  findMany(args: { where: W; select: { id: true }; take: number }): Promise<Array<{ id: string }>>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
};

/** Delete every row matching `where`, at most `batchSize` per statement. */
async function deleteInBatches<W>(model: BatchDeletable<W>, where: W, batchSize: number): Promise<{ count: number }> {
  let count = 0;
  for (;;) {
    const ids = (await model.findMany({ where, select: { id: true }, take: batchSize })).map((r) => r.id);
    if (ids.length === 0) return { count };
    count += (await model.deleteMany({ where: { id: { in: ids } } })).count;
    if (ids.length < batchSize) return { count };
  }
}

/**
 * Default drain runs the retryable upload-purge queue directly (the same
 * drainPendingPurges the purge job uses). Returns false when rows failed, so
 * the caller reports a non-clean run instead of pretending success.
 */
async function defaultDrain(log: (m: string) => void): Promise<boolean> {
  const result = await drainPendingPurges(200);
  if (result.drained > 0 || result.failed > 0) {
    log(`retention: purge drain drained=${result.drained} failed=${result.failed} remaining=${result.remaining}`);
  }
  return result.failed === 0;
}

/**
 * Applies the retention policy. Safe to re-run; every window is idempotent.
 *
 * @param client Prisma client (the shared instance in-process; a fresh one in the CLI).
 * @param opts.now Clock injection for tests.
 * @param opts.drain Drain injection for tests (and for callers that must not
 *   shell out — the HTTP endpoint uses the programmatic default).
 */
export async function runRetention(
  client: PrismaClient,
  {
    now = new Date(),
    drain = defaultDrain,
    log = console.log,
    batchSize = DEFAULT_BATCH_SIZE,
  }: {
    now?: Date;
    drain?: (log: (m: string) => void) => boolean | Promise<boolean>;
    log?: (m: string) => void;
    batchSize?: number;
  } = {}
): Promise<{
  refreshTokens: number;
  otpChallenges: number;
  auditLogs: number;
  pendingPurges: number;
  analyticsEvents: number;
  notifications: number;
  aiUsageLogs: number;
  advisoryQueries: number;
  drained: boolean;
  abandonedPurgeKeys: string[];
}> {
  const cutoff = (ms: number) => new Date(now.getTime() - ms);

  const tokenCutoff = cutoff(RETENTION_POLICY.refreshTokensDays * DAY_MS);
  const refreshTokens = await deleteInBatches(
    client.refreshToken,
    { OR: [{ expiresAt: { lt: tokenCutoff } }, { revokedAt: { lt: tokenCutoff } }] },
    batchSize,
  );

  const otpCutoff = cutoff(RETENTION_POLICY.otpChallengesHours * 3600 * 1000);
  const otpChallenges = await deleteInBatches(
    client.otpChallenge,
    { OR: [{ consumedAt: { lt: otpCutoff } }, { expiresAt: { lt: otpCutoff } }] },
    batchSize,
  );

  // Money-path audit rows (who approved, paid, refunded, checked out) are the
  // record of financial decisions and outlive the general window (DOM-5).
  const auditLogs = await deleteInBatches(
    client.auditLog,
    {
      createdAt: { lt: cutoff(RETENTION_POLICY.auditLogDays * DAY_MS) },
      AND: MONEY_AUDIT_ACTION_PREFIXES.map((prefix) => ({ NOT: { action: { startsWith: prefix } } })),
    },
    batchSize,
  );

  // Drain before the purge-row delete: the attempt must see the old rows.
  const drained = (await drain(log)) === true;
  // Whatever is still queued past the window after the drain failed to purge:
  // its blob stays in storage once the row goes (DOM-4).
  const purgeWindow = { createdAt: { lt: cutoff(RETENTION_POLICY.pendingPurgesDays * DAY_MS) } };
  const abandoned = await client.pendingUploadPurge.findMany({ where: purgeWindow, select: { key: true } });
  const pendingPurges = await client.pendingUploadPurge.deleteMany({ where: purgeWindow });

  const analyticsEvents = await deleteInBatches(
    client.analyticsEvent,
    { createdAt: { lt: cutoff(RETENTION_POLICY.analyticsEventsDays * DAY_MS) } },
    batchSize,
  );
  const notifications = await deleteInBatches(
    client.notification,
    { createdAt: { lt: cutoff(RETENTION_POLICY.notificationsDays * DAY_MS) } },
    batchSize,
  );
  const aiUsageLogs = await deleteInBatches(
    client.aiUsageLog,
    { createdAt: { lt: cutoff(RETENTION_POLICY.aiUsageLogsDays * DAY_MS) } },
    batchSize,
  );
  const advisoryQueries = await deleteInBatches(
    client.advisoryQuery,
    { createdAt: { lt: cutoff(RETENTION_POLICY.advisoryQueriesDays * DAY_MS) } },
    batchSize,
  );

  return {
    refreshTokens: refreshTokens.count,
    otpChallenges: otpChallenges.count,
    auditLogs: auditLogs.count,
    pendingPurges: pendingPurges.count,
    analyticsEvents: analyticsEvents.count,
    notifications: notifications.count,
    aiUsageLogs: aiUsageLogs.count,
    advisoryQueries: advisoryQueries.count,
    drained,
    abandonedPurgeKeys: abandoned.map((row) => row.key),
  };
}

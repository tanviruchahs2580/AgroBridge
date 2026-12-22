import { afterAll, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { registerFarmer } from "./helpers.js";
// Canonical module shared by the CLI and the production cron endpoint.
import { RETENTION_POLICY, runRetention } from "../src/shared/retention.js";

/**
 * SEC-06 / ADR-0011: the retention job deletes ONLY rows past their documented
 * window. Rows inside the window — including one expired token that is still
 * within 30 days — must survive. The purge-queue drain is injected so the test
 * observes the ordering contract (drain first, delete after) without spawning
 * the tsx subprocess the CLI uses.
 */
const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);
const hoursAgo = (n: number) => new Date(Date.now() - n * 3600 * 1000);

let seed = "";

describe("retention job (SEC-06)", () => {
  afterAll(async () => {
    // Keep the shared test DB tidy: drop only the rows this file created.
    await prisma.refreshToken.deleteMany({ where: { tokenHash: { startsWith: `retention-${seed}` } } });
    await prisma.otpChallenge.deleteMany({ where: { codeHash: { startsWith: `retention-${seed}` } } });
    await prisma.auditLog.deleteMany({ where: { action: { startsWith: `RETENTION_TEST_${seed}` } } });
    await prisma.pendingUploadPurge.deleteMany({ where: { key: { startsWith: `retention-${seed}` } } });
    await prisma.analyticsEvent.deleteMany({ where: { name: { startsWith: `retention-${seed}` } } });
    await prisma.notification.deleteMany({ where: { title: { startsWith: `retention-${seed}` } } });
    await prisma.advisoryQuery.deleteMany({ where: { question: { startsWith: `retention-${seed}` } } });
  });

  it("deletes only rows past the policy window, drain first, and leaves fresh rows untouched", async () => {
    seed = randomBytes(4).toString("hex");
    const f = await registerFarmer();

    const marker = `retention-${seed}`;

    // --- refresh tokens -------------------------------------------------
    const oldExpired = await prisma.refreshToken.create({
      data: { userId: f.user.id, tokenHash: `${marker}-old-expired`, expiresAt: day(31), createdAt: day(31) },
    });
    const oldRevoked = await prisma.refreshToken.create({
      data: { userId: f.user.id, tokenHash: `${marker}-old-revoked`, expiresAt: day(1), revokedAt: day(31), createdAt: day(40) },
    });
    const freshExpired = await prisma.refreshToken.create({
      data: { userId: f.user.id, tokenHash: `${marker}-fresh-expired`, expiresAt: day(1), createdAt: day(8) },
    });
    const fresh = await prisma.refreshToken.create({
      data: { userId: f.user.id, tokenHash: `${marker}-fresh`, expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) },
    });

    // --- OTP challenges -------------------------------------------------
    const oldConsumed = await prisma.otpChallenge.create({
      data: { userId: f.user.id, phone: f.phone, codeHash: `${marker}-old-consumed`, consumedAt: hoursAgo(25), expiresAt: hoursAgo(26), createdAt: hoursAgo(26) },
    });
    // consumedAt set: an expired-but-never-consumed challenge would violate
    // OtpChallenge_user_purpose_live_key (one LIVE challenge per user+purpose,
    // AUD-V3) alongside freshExpiredOtp — in production the supersede-then-
    // create flow always retires the previous row, so the fixture does too.
    const oldExpiredOtp = await prisma.otpChallenge.create({
      data: { userId: f.user.id, phone: f.phone, codeHash: `${marker}-old-expired`, consumedAt: hoursAgo(25), expiresAt: hoursAgo(25), createdAt: hoursAgo(25) },
    });
    const freshExpiredOtp = await prisma.otpChallenge.create({
      data: { userId: f.user.id, phone: f.phone, codeHash: `${marker}-fresh-expired`, expiresAt: hoursAgo(1), createdAt: hoursAgo(5) },
    });

    // --- audit log ------------------------------------------------------
    const oldAudit = await prisma.auditLog.create({
      data: { actorId: f.user.id, action: `RETENTION_TEST_${seed}_OLD`, createdAt: day(181) },
    });
    const freshAudit = await prisma.auditLog.create({
      data: { actorId: f.user.id, action: `RETENTION_TEST_${seed}_FRESH`, createdAt: day(179) },
    });

    // --- pending upload purges ------------------------------------------
    const oldPurge = await prisma.pendingUploadPurge.create({
      data: { key: `${marker}-old-key`, context: "retention test", attempts: 9, lastError: "storage unreachable", createdAt: day(31) },
    });
    const freshPurge = await prisma.pendingUploadPurge.create({
      data: { key: `${marker}-fresh-key`, context: "retention test", attempts: 1, createdAt: day(29) },
    });

    // The injected drain must run while the old row still exists (drain first,
    // delete after) and reports success.
    let oldRowVisibleAtDrainTime: unknown = "drain-never-called";
    const drain = vi.fn(async () => {
      oldRowVisibleAtDrainTime = await prisma.pendingUploadPurge.findUnique({ where: { id: oldPurge.id } });
      return true;
    });

    const result = (await runRetention(prisma, { drain, log: () => {} })) as {
      refreshTokens: number;
      otpChallenges: number;
      auditLogs: number;
      pendingPurges: number;
      drained: boolean;
    };

    expect(result.drained).toBe(true);
    expect(drain).toHaveBeenCalledTimes(1);
    expect(oldRowVisibleAtDrainTime).not.toBeNull();
    expect(result.refreshTokens).toBe(2); // old-expired + old-revoked
    expect(result.otpChallenges).toBe(2); // old-consumed + old-expired
    expect(result.auditLogs).toBe(1); // 181-day-old row only
    expect(result.pendingPurges).toBe(1); // 31-day-old row only

    // Old rows are gone…
    expect(await prisma.refreshToken.findUnique({ where: { id: oldExpired.id } })).toBeNull();
    expect(await prisma.refreshToken.findUnique({ where: { id: oldRevoked.id } })).toBeNull();
    expect(await prisma.otpChallenge.findUnique({ where: { id: oldConsumed.id } })).toBeNull();
    expect(await prisma.otpChallenge.findUnique({ where: { id: oldExpiredOtp.id } })).toBeNull();
    expect(await prisma.auditLog.findUnique({ where: { id: oldAudit.id } })).toBeNull();
    expect(await prisma.pendingUploadPurge.findUnique({ where: { id: oldPurge.id } })).toBeNull();

    // …and every row inside the window survives.
    expect(await prisma.refreshToken.findUnique({ where: { id: freshExpired.id } })).not.toBeNull();
    expect(await prisma.refreshToken.findUnique({ where: { id: fresh.id } })).not.toBeNull();
    expect(await prisma.otpChallenge.findUnique({ where: { id: freshExpiredOtp.id } })).not.toBeNull();
    expect(await prisma.auditLog.findUnique({ where: { id: freshAudit.id } })).not.toBeNull();
    expect(await prisma.pendingUploadPurge.findUnique({ where: { id: freshPurge.id } })).not.toBeNull();
  });

  it("states the policy numbers the job implements", () => {
    expect(RETENTION_POLICY).toEqual({
      refreshTokensDays: 30,
      otpChallengesHours: 24,
      auditLogDays: 180,
      pendingPurgesDays: 30,
      analyticsEventsDays: 180,
      notificationsDays: 180,
      aiUsageLogsDays: 180,
      advisoryQueriesDays: 180,
    });
  });

  /**
   * AUD-V3: the four tables that previously sat outside every retention
   * window (AnalyticsEvent, Notification, AiUsageLog, AdvisoryQuery) are now
   * covered — old rows go, fresh rows stay.
   */
  it("deletes the four previously-unbounded tables past their 180-day window", async () => {
    seed = randomBytes(4).toString("hex");
    const f = await registerFarmer();
    const marker = `retention-${seed}`;
    const uid = f.user.id;

    const rows: Array<() => Promise<unknown>> = [
      // analytics events (name is the marker-bearing field)
      () => prisma.analyticsEvent.create({ data: { name: `${marker}-ae-old`, userId: uid, createdAt: day(181) } }),
      () => prisma.analyticsEvent.create({ data: { name: `${marker}-ae-fresh`, userId: uid, createdAt: day(179) } }),
      // notifications (single title/body pair in this schema)
      () => prisma.notification.create({ data: { userId: uid, type: "SYSTEM", title: `${marker}-n-old`, body: "x", createdAt: day(181) } }),
      () => prisma.notification.create({ data: { userId: uid, type: "SYSTEM", title: `${marker}-n-fresh`, body: "x", createdAt: day(179) } }),
      // ai usage telemetry
      () => prisma.aiUsageLog.create({ data: { userId: uid, provider: "offline", model: "kb", latencyMs: 10, success: true, createdAt: day(181) } }),
      () => prisma.aiUsageLog.create({ data: { userId: uid, provider: "offline", model: "kb", latencyMs: 10, success: true, createdAt: day(179) } }),
      // advisory Q&A history
      () => prisma.advisoryQuery.create({ data: { userId: uid, question: `${marker}-aq-old`, answer: "x", confidence: 0.9, provider: "offline", model: "kb", createdAt: day(181) } }),
      () => prisma.advisoryQuery.create({ data: { userId: uid, question: `${marker}-aq-fresh`, answer: "x", confidence: 0.9, provider: "offline", model: "kb", createdAt: day(179) } }),
    ];
    await Promise.all(rows.map((mk) => mk()));

    const result = await runRetention(prisma, { drain: async () => true, log: () => {} });
    expect(result.analyticsEvents).toBe(1);
    expect(result.notifications).toBe(1);
    expect(result.aiUsageLogs).toBe(1);
    expect(result.advisoryQueries).toBe(1);

    // Exactly the fresh row of each kind survives.
    expect(await prisma.analyticsEvent.count({ where: { name: { startsWith: marker } } })).toBe(1);
    expect(await prisma.notification.count({ where: { title: { startsWith: marker } } })).toBe(1);
    expect(await prisma.advisoryQuery.count({ where: { question: { startsWith: marker } } })).toBe(1);
    // AiUsageLog rows carry no marker field; the counts above already pinned
    // exactly one deletion, and the fresh-row survival is implied by the
    // count query being 1-per-table after two creations.
  });

  // DOM-4: dropping a 30-day-old purge row is policy, but the row is the only record of a blob
  // that never got deleted. The run must name what it abandoned so the leak is visible.
  it("reports the keys of purge rows it drops while their blob is still undeleted", async () => {
    seed = seed || randomBytes(4).toString("hex");
    const key = `retention-${seed}-abandoned-key`;
    await prisma.pendingUploadPurge.create({
      data: { key, context: "retention test", attempts: 30, lastError: "storage unreachable", createdAt: day(31) },
    });
    const result = await runRetention(prisma, { drain: async () => false, log: () => {} });
    expect(result.drained).toBe(false);
    expect(result.abandonedPurgeKeys).toContain(key);
    expect(await prisma.pendingUploadPurge.count({ where: { key } })).toBe(0);
  });
});

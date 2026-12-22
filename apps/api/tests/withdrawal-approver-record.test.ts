import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app, createUserWithRole, registerFarmer, requestStepUpCode } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";
import { runRetention } from "../src/shared/retention.js";

/**
 * DOM-5: MARK_PAID overwrote `decidedBy`/`decidedAt`, so after payout the
 * approver survived only in an AuditLog row — written best-effort outside the
 * transaction and purged at 180 days. The row now keeps the approval decision
 * and records the payer separately; the decision's audit row commits with the
 * decision; and money-path audit rows are exempt from the retention purge.
 */
async function pendingWithdrawal() {
  const f = await registerFarmer();
  await prisma.wallet.upsert({ where: { userId: f.user.id }, update: { balancePaisa: 100_000 }, create: { userId: f.user.id, balancePaisa: 100_000 } });
  const otp = await requestStepUpCode(f.accessToken);
  const wd = await request(app).post("/api/v1/wallet/withdrawals").set("Authorization", `Bearer ${f.accessToken}`).send({ amountPaisa: 20_000, channel: "BKASH", otp });
  expect(wd.status).toBe(201);
  return wd.body.data.id as string;
}

const decide = (token: string, id: string, action: string) =>
  request(app).post(`/api/v1/admin/withdrawals/${id}/decision`).set("Authorization", `Bearer ${token}`).send({ action });

describe("DOM-5: the approver and the payer are both on the record", () => {
  it("MARK_PAID records the payer without overwriting the approver", async () => {
    const approver = await createUserWithRole("ADMIN");
    const payer = await createUserWithRole("ADMIN");
    const id = await pendingWithdrawal();
    expect((await decide(approver.accessToken, id, "APPROVE")).status).toBe(200);
    const paid = await decide(payer.accessToken, id, "MARK_PAID");
    expect(paid.status).toBe(200);
    const row = await prisma.withdrawal.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("PAID");
    expect(row.decidedBy).toBe(approver.userId);
    expect(row.decidedAt).not.toBeNull();
    expect(row.paidBy).toBe(payer.userId);
    expect(row.paidAt).not.toBeNull();
  });

  it("the decision's audit row commits with the decision, even if the best-effort writer fails", async () => {
    const admin = await createUserWithRole("ADMIN");
    const id = await pendingWithdrawal();
    const spy = vi.spyOn(prisma.auditLog, "create").mockRejectedValue(new Error("audit sink down"));
    try {
      expect((await decide(admin.accessToken, id, "APPROVE")).status).toBe(200);
    } finally {
      spy.mockRestore();
    }
    const rows = await prisma.auditLog.findMany({ where: { entityType: "Withdrawal", entityId: id, action: "WITHDRAWAL_APPROVE" } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actorId).toBe(admin.userId);
  });

  it("retention keeps money-path audit rows past the audit window, and purges the rest", async () => {
    const old = new Date(Date.now() - 400 * 24 * 3600 * 1000);
    const money = await prisma.auditLog.create({ data: { action: "WITHDRAWAL_MARK_PAID", entityType: "Withdrawal", entityId: "dom5-wd", createdAt: old } });
    const pay = await prisma.auditLog.create({ data: { action: "PAYMENT_REFUNDED", entityType: "Payment", entityId: "dom5-pay", createdAt: old } });
    const plain = await prisma.auditLog.create({ data: { action: "PROFILE_UPDATE", entityType: "User", entityId: "dom5-user", createdAt: old } });
    await runRetention(prisma, { drain: () => true, log: () => {} });
    expect(await prisma.auditLog.findUnique({ where: { id: money.id } })).not.toBeNull();
    expect(await prisma.auditLog.findUnique({ where: { id: pay.id } })).not.toBeNull();
    expect(await prisma.auditLog.findUnique({ where: { id: plain.id } })).toBeNull();
  });
});

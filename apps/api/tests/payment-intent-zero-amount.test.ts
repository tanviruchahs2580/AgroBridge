/**
 * PAY-21: a payment intent for nothing is refused.
 *
 * BRONZE costs 0 paisa. A MEMBERSHIP intent for it opened a gateway session (or, in sandbox,
 * a PENDING row the webhook could confirm) for a zero amount: money-path rows with no money,
 * and in live mode a request SSLCommerz rejects. The web app never offers it (the Buy button
 * is only shown for a price above zero), so the API refuses it too and writes nothing.
 */
import { describe, expect, it } from "vitest";
import request from "supertest";
import { app, registerFarmer } from "./helpers.js";
import { prisma } from "../src/infrastructure/database/prisma.js";

describe("zero-amount payment intents (PAY-21)", () => {
  it("a 0-paisa membership plan cannot be paid for, and no payment row is written", async () => {
    await prisma.membershipPlan.upsert({
      where: { tier: "BRONZE" },
      update: { pricePaisa: 0, isActive: true },
      create: { tier: "BRONZE", pricePaisa: 0, benefitsStr: "[]", isActive: true },
    });
    const f = await registerFarmer();

    const res = await request(app)
      .post("/api/v1/payments/intent")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ purposeType: "MEMBERSHIP", purposeId: "BRONZE" });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("NOTHING_TO_PAY");
    expect(await prisma.payment.count({ where: { userId: f.user.id } })).toBe(0);
  });

  it("a priced plan still opens an intent", async () => {
    const f = await registerFarmer();
    const res = await request(app)
      .post("/api/v1/payments/intent")
      .set("Authorization", `Bearer ${f.accessToken}`)
      .send({ purposeType: "MEMBERSHIP", purposeId: "SILVER" });
    expect(res.status).toBe(201);
  });
});

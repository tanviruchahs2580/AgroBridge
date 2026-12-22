import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * AI-2: a hosted call is admitted against a worst-case reservation, and a failed call kept that
 * full reservation as spend. When the provider answered with an HTTP error status no completion
 * was produced and nothing was billed, so a burst of 429s consumed the monthly budget and locked
 * every farmer out of hosted answers. An HTTP-status failure now releases its reservation (cost 0).
 * A timeout or a dropped connection may have been billed, so it still keeps the reservation.
 */
process.env.AI_PROVIDER = "openai-compatible";
process.env.OPENAI_API_KEY = "test-key";
process.env.AI_COST_PER_1K_TOKENS_PAISA = "100";
process.env.AI_MONTHLY_BUDGET_PAISA = "1000000";
process.env.LOG_LEVEL = "silent";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

let gateway: typeof import("../src/providers/ai/gateway.js");
let prisma: typeof import("../src/infrastructure/database/prisma.js")["prisma"];
const IDS = ["release-429", "release-400", "keep-network"];

beforeAll(async () => {
  gateway = await import("../src/providers/ai/gateway.js");
  ({ prisma } = await import("../src/infrastructure/database/prisma.js"));
}, 120_000);
afterEach(() => fetchMock.mockReset());
afterAll(async () => {
  await prisma.aiUsageLog.deleteMany({ where: { requestId: { in: IDS } } });
});

async function hostedFailure(requestId: string) {
  const rows = await prisma.aiUsageLog.findMany({ where: { requestId, provider: "openai-compatible" } });
  expect(rows).toHaveLength(1);
  expect(rows[0]?.success).toBe(false);
  return rows[0]?.costEstimatePaisa ?? -1;
}

describe("AI budget reservation on failure (AI-2)", () => {
  it("a 429 from the provider releases the reservation", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: async () => ({}) } as Response);
    await gateway.askAgroAgent("When should I apply urea to my rice field?", { lang: "en", requestId: "release-429" });
    expect(await hostedFailure("release-429")).toBe(0);
  });

  it("a 400 from the provider releases the reservation", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({}) } as Response);
    await gateway.askAgroAgent("When should I apply urea to my rice field?", { lang: "en", requestId: "release-400" });
    expect(await hostedFailure("release-400")).toBe(0);
  });

  it("a dropped connection keeps the reservation (the request may have been billed)", async () => {
    fetchMock.mockRejectedValue(new Error("socket hang up"));
    await gateway.askAgroAgent("When should I apply urea to my rice field?", { lang: "en", requestId: "keep-network" });
    expect(await hostedFailure("keep-network")).toBeGreaterThan(0);
  });
});

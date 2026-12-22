import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * AI-5: the monthly budget was one pool for the whole tenant, so one heavy
 * account (or a handful) could spend it and lock every other farmer out of
 * hosted answers for the rest of the month. Each account now has its own
 * monthly share; past it, that account (and only it) is refused the hosted
 * provider — 429 AI_USER_BUDGET_EXCEEDED in production, the offline engine
 * elsewhere, exactly like the tenant guard.
 */
process.env.NODE_ENV = "production";
process.env.ALLOW_PLACEHOLDER_PROVIDERS = "1";
process.env.AI_PROVIDER = "openai-compatible";
process.env.OPENAI_API_KEY = "test-key";
process.env.AI_COST_PER_1K_TOKENS_PAISA = "100";
process.env.AI_MONTHLY_BUDGET_PAISA = "100000000";
process.env.AI_USER_MONTHLY_BUDGET_PAISA = "500";
process.env.LOG_LEVEL = "silent";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

let gateway: typeof import("../src/providers/ai/gateway.js");
let prisma: typeof import("../src/infrastructure/database/prisma.js")["prisma"];
const users: string[] = [];

beforeAll(async () => {
  gateway = await import("../src/providers/ai/gateway.js");
  ({ prisma } = await import("../src/infrastructure/database/prisma.js"));
}, 120_000);
afterEach(() => fetchMock.mockReset());
afterAll(async () => {
  await prisma.aiUsageLog.deleteMany({ where: { userId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

async function user(tag: string): Promise<string> {
  const u = await prisma.user.create({ data: { fullName: tag, phone: `0171${String(Date.now()).slice(-7)}`, passwordHash: "x" } });
  users.push(u.id);
  return u.id;
}

function completion() {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content: "Apply urea in three splits." }, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 7 } }),
  } as Response;
}

describe("per-account share of the AI budget (AI-5)", () => {
  it("an account past its monthly share is refused; another account is not", async () => {
    const heavy = await user("AI-5 heavy");
    await prisma.aiUsageLog.create({
      data: { userId: heavy, provider: "openai-compatible", model: "gpt-4o-mini", latencyMs: 5, success: true, costEstimatePaisa: 500 },
    });
    const err = await gateway
      .askAgroAgent("When should I apply urea to my rice field?", { lang: "en", userId: heavy, requestId: "ai5-heavy" })
      .catch((e: unknown) => e);
    expect((err as { status?: number }).status).toBe(429);
    expect((err as { code?: string }).code).toBe("AI_USER_BUDGET_EXCEEDED");
    expect(fetchMock).not.toHaveBeenCalled();
    // The refused call leaves no reservation behind.
    expect(await prisma.aiUsageLog.count({ where: { userId: heavy } })).toBe(1);

    const light = await user("AI-5 light");
    fetchMock.mockResolvedValue(completion());
    const answer = await gateway.askAgroAgent("When should I apply urea to my rice field?", { lang: "en", userId: light, requestId: "ai5-light" });
    expect(answer).toBeTruthy();
    expect(fetchMock).toHaveBeenCalled();
  });
});

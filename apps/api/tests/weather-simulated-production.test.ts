import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { WeatherProvider } from "../src/providers/weather/types.js";

/**
 * MP-PRD-01 — production must never derive farming advisories from sample
 * weather. With the mock provider explicitly accepted in production the
 * response says so (`simulated: true`) and carries no risks; a real provider is
 * never marked simulated and still carries its advisories. Outside production
 * the sample provider keeps deriving advisories so the local demo is unchanged
 * (pinned in weather-provenance.test.ts).
 */
process.env.NODE_ENV = "production";
process.env.ALLOW_PLACEHOLDER_PROVIDERS = "1";
process.env.LOG_LEVEL = "silent";

const provider = vi.hoisted(() => ({ current: null as WeatherProvider | null }));
vi.mock("../src/providers/weather/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/providers/weather/index.js")>();
  return {
    ...actual,
    getWeatherProvider: (): WeatherProvider => {
      if (!provider.current) throw new Error("weather-simulated-production: no provider installed");
      return provider.current;
    },
  };
});

let app: import("express").Express;
let registerFarmer: typeof import("./helpers.js").registerFarmer;
let clearWeatherCache: typeof import("../src/modules/weather/cache.js").clearWeatherCache;
let MockWeatherProvider: typeof import("../src/providers/weather/mock.js").MockWeatherProvider;
let OpenWeatherProvider: typeof import("../src/providers/weather/openweather.js").OpenWeatherProvider;

beforeAll(async () => {
  ({ app, registerFarmer } = await import("./helpers.js"));
  ({ clearWeatherCache } = await import("../src/modules/weather/cache.js"));
  ({ MockWeatherProvider } = await import("../src/providers/weather/mock.js"));
  ({ OpenWeatherProvider } = await import("../src/providers/weather/openweather.js"));
}, 120_000);

beforeEach(() => {
  provider.current = new MockWeatherProvider();
  clearWeatherCache();
});
afterEach(() => vi.unstubAllGlobals());

async function readWeather() {
  const f = await registerFarmer();
  const res = await request(app).get("/api/v1/weather?lat=25.9&lng=89.1").set("Authorization", `Bearer ${f.accessToken}`);
  expect(res.status).toBe(200);
  return res.body.data as { simulated: boolean; risks: unknown[]; current: { tempC: number }; source: string };
}

describe("sample weather in production (MP-PRD-01)", () => {
  it("is labelled simulated and carries no advisories, while the reading itself is still served", async () => {
    const data = await readWeather();
    expect(data.simulated).toBe(true);
    expect(data.risks).toEqual([]);
    expect(typeof data.current.tempC).toBe("number");
  });

  it("a real provider is never marked simulated and still carries its advisories", async () => {
    vi.stubGlobal("fetch", async (url: unknown) => {
      const body = String(url).includes("/forecast")
        ? { list: [] }
        : { dt: 1_781_500_000, main: { temp: 36, feels_like: 40, humidity: 70 }, wind: { speed: 2 }, weather: [{ description: "clear sky" }] };
      return { ok: true, json: async () => body } as Response;
    });
    provider.current = new OpenWeatherProvider("test-key");
    const data = await readWeather();
    expect(data.source).toBe("openweather");
    expect(data.simulated).toBe(false);
    expect(data.risks.length).toBeGreaterThan(0);
  });
});

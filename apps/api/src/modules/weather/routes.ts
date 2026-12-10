import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { getWeatherProvider, deriveAgriRisks } from "../../providers/weather/index.js";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { ok } from "../../middleware/context.js";
import { getOrLoadWeather } from "./cache.js";
import { weatherProviderUnavailable, weatherProviderOverloaded } from "../../shared/errors/index.js";
import { ResilienceError } from "../../providers/resilience.js";
import { logger } from "../../lib/logger.js";
import { env } from "../../config/env.js";
import { createRedisStore } from "../../lib/rateLimitRedis.js";
import { userOrIpKey } from "../../middleware/rateLimitKeys.js";
import { rateLimitHandler } from "../../middleware/rateLimitResponse.js";

export const weatherRouter = Router();
weatherRouter.use(requireAuth);

/**
 * Per-user budget on a paid upstream (BE-07). The cache absorbs repeat views;
 * this bounds a caller who varies coordinates to force provider calls. 300 an
 * hour is far above any farmer's real use (a few farms, a few visits a day).
 */
const WEATHER_LIMIT_PER_HOUR = 300;
const weatherStore = env.REDIS_URL ? createRedisStore(env.REDIS_URL, 60 * 60 * 1000, "weather") : undefined;
weatherRouter.use(
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: WEATHER_LIMIT_PER_HOUR,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: userOrIpKey,
    store: weatherStore,
    message: { ok: false, error: { code: "RATE_LIMITED", message: "Too many weather requests. Please try again later." } },
    handler: rateLimitHandler,
  }),
);

weatherRouter.get(
  "/",
  validate({ query: z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), cropStage: z.string().optional() }) }),
  async (req: import("express").Request, res: import("express").Response, next: import("express").NextFunction) => {
    try {
      const { lat, lng, cropStage } = req.query as unknown as { lat: number; lng: number; cropStage?: string };
      const provider = getWeatherProvider();

      // Cache hits reuse the ORIGINAL successful payload and its fetch time.
      // A provider failure takes the `catch` path below and is NEVER served
      // from a cache entry: an outage must surface as an honest error, not as
      // stale "current" weather presented as fresh. Risks
      // are re-derived per request because they depend on the caller's
      // cropStage, which is not part of the cached payload.
      //
      // Loading goes through the single-flight helper (F-07): concurrent requests
      // for a location that is not cached yet await one provider fetch instead of
      // each issuing their own. `cached` reports a stored-entry reuse only — a
      // request that shared an in-flight fetch received that same fresh payload,
      // so claiming a cache hit for it would misreport its age.
      const { payload, cached } = await getOrLoadWeather(lat, lng, async () => {
        const [current, forecast] = await Promise.all([
          provider.getCurrent(lat, lng),
          provider.getForecast(lat, lng, 3),
        ]);
        return { current, forecast, fetchedAt: Date.now() };
      });

      // Provenance envelope: where the data came from, when
      // it was fetched from the provider, the provider's own observation time
      // (when reported), and whether this response was a cache reuse.
      const current = { ...payload.current, source: payload.current.source ?? provider.name };
      const risks = deriveAgriRisks(current, payload.forecast, cropStage);
      ok(res, {
        provider: provider.name,
        source: provider.name,
        fetchedAt: new Date(payload.fetchedAt).toISOString(),
        cached,
        current,
        forecast: payload.forecast,
        risks,
      });
    } catch (e) {
      // Never a fake forecast: provider failures become explicit upstream
      // errors — 503 when OUR policy refused the call (circuit open after
      // repeated failures, bulkhead full), 502 for any upstream failure the
      // retry policy could not rescue. Clients can retry both, and the
      // weather card's honest error state is what the UI already renders.
      if (e instanceof ResilienceError) {
        next(weatherProviderOverloaded({ code: e.code }));
      } else {
        logger.warn({ err: (e as Error).message?.slice(0, 200) }, "weather provider failed");
        next(weatherProviderUnavailable());
      }
    }
  }
);

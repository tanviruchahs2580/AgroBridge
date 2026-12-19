import { beforeEach, describe, expect, it } from "vitest";
import {
  WEATHER_CACHE_MAX_ENTRIES,
  clearWeatherCache,
  getCachedWeather,
  setCachedWeather,
  weatherCacheSize,
  type CachedWeatherPayload,
} from "../src/modules/weather/cache.js";

/**
 * DOM-7: the weather cache dropped an expired entry only when that same key was read again, and
 * the route accepts any coordinates on Earth. Each distinct location a caller asked for stayed in
 * memory for the life of the process. The cache is now bounded: at capacity it drops expired
 * entries first, then the least recently used one.
 */
const payload = (fetchedAt: number): CachedWeatherPayload => ({
  current: { tempC: 30, feelsLikeC: 33, humidityPct: 70, windKmh: 8, precipitationMm: 0, condition: "clear" },
  forecast: [],
  fetchedAt,
});
const TTL = 600;
/** The i-th distinct cache location (keys round to 2 decimals, so step by 0.01 on a grid). */
const loc = (i: number): [number, number] => [20 + (i % 100) / 100, 80 + Math.floor(i / 100) / 100];

beforeEach(() => clearWeatherCache());

describe("weather cache is bounded (DOM-7)", () => {
  it("never holds more than its capacity, however many locations are asked for", () => {
    const now = Date.now();
    for (let i = 0; i < WEATHER_CACHE_MAX_ENTRIES + 50; i++) {
      setCachedWeather(...loc(i), payload(now), TTL);
    }
    expect(weatherCacheSize()).toBe(WEATHER_CACHE_MAX_ENTRIES);
  });

  it("evicts the least recently used location, not one that was just read", () => {
    const now = Date.now();
    for (let i = 0; i < WEATHER_CACHE_MAX_ENTRIES; i++) setCachedWeather(...loc(i), payload(now), TTL);
    // Read the oldest entry: it becomes the most recently used.
    expect(getCachedWeather(...loc(0), now, TTL)).not.toBeNull();
    setCachedWeather(5, 5, payload(now), TTL);
    expect(getCachedWeather(...loc(0), now, TTL)).not.toBeNull();
    expect(getCachedWeather(...loc(1), now, TTL)).toBeNull();
  });

  it("drops expired entries before evicting live ones", () => {
    const now = Date.now();
    setCachedWeather(...loc(0), payload(now - TTL * 1000 - 1), TTL); // already expired
    for (let i = 1; i < WEATHER_CACHE_MAX_ENTRIES; i++) setCachedWeather(...loc(i), payload(now), TTL);
    setCachedWeather(5, 5, payload(now), TTL, now);
    expect(getCachedWeather(...loc(1), now, TTL)).not.toBeNull();
    expect(weatherCacheSize()).toBe(WEATHER_CACHE_MAX_ENTRIES);
  });
});

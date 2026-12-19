import assert from "node:assert/strict";
import { test } from "node:test";
import { overclaims } from "./product-claims.mjs";

test("flags the phrases the README used to carry", () => {
  assert.deepEqual(overclaims("Farmer-centric, AI-powered digital agriculture platform."), ["AI-powered"]);
  assert.deepEqual(overclaims("grounded retrieval over a curated Bangladesh-crop knowledge base"), [
    "curated Bangladesh-crop knowledge base",
  ]);
});

test("matches an unhyphenated or lower-case variant", () => {
  assert.deepEqual(overclaims("an AI powered advisor"), ["AI powered"]);
  assert.deepEqual(overclaims("ai-Powered"), ["ai-Powered"]);
});

test("returns every occurrence, not only the first", () => {
  assert.deepEqual(overclaims("AI-powered. Still AI-powered."), ["AI-powered", "AI-powered"]);
});

test("accepts the truthful description and the owner-owned product name", () => {
  const truth =
    "A pilot knowledge base under agronomist review. **AI Agro Agent** — AI advisory, " +
    "an AI usage log, a curated knowledge base, AI-assisted tooling.";
  assert.deepEqual(overclaims(truth), []);
});

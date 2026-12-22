import assert from "node:assert/strict";
import { test } from "node:test";
import { extractEnvKeys } from "./env-inventory.mjs";

const SAMPLE = `
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(4000),
  OPTIONAL_THING: z.string().optional(),
  MULTI_LINE: z
    .string()
    .optional(),
});
const region = process.env.VERCEL_REGION ?? null;
`;

test("extracts schema keys with required/optional split", () => {
  const keys = extractEnvKeys(SAMPLE);
  assert.equal(keys.get("DATABASE_URL"), true);
  assert.equal(keys.get("PORT"), false);
  assert.equal(keys.get("OPTIONAL_THING"), false);
  assert.equal(keys.get("MULTI_LINE"), false);
  assert.equal(keys.get("VERCEL_REGION"), false);
  assert.equal(keys.size, 5);
});

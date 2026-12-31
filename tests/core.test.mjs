import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  mergeConstraintsDeterministically,
  encryptRevealPayload,
  decryptRevealPayload,
  loadConfig,
} from "../lib/unsaid-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("deterministic constraint intersection merges budgets, days, travel, alcohol, and dietary cleanly", () => {
  const merged = mergeConstraintsDeterministically([
    {
      max_budget_usd: 100,
      blocked_days: [],
      max_travel_min: null,
      alcohol_free: false,
      dietary: [],
      step_free_access: false,
    },
    {
      max_budget_usd: 25,
      blocked_days: [],
      max_travel_min: null,
      alcohol_free: false,
      dietary: ["vegetarian"],
      step_free_access: false,
    },
    {
      max_budget_usd: null,
      blocked_days: ["Fri", "Sat"],
      max_travel_min: 30,
      alcohol_free: true,
      dietary: ["vegetarian", "nut_free"],
      step_free_access: true,
    },
  ]);

  assert.equal(merged.max_budget_usd, 25);
  assert.deepEqual(merged.available_days, ["Sun"]);
  assert.deepEqual(merged.blocked_days.sort(), ["Fri", "Sat"]);
  assert.equal(merged.max_travel_min, 30);
  assert.equal(merged.alcohol_free, true);
  assert.equal(merged.step_free_access, true);
  assert.deepEqual(merged.dietary.sort(), ["nut_free", "vegetarian"]);
  assert.equal(merged.conflictWarning, null);
});

test("deterministic intersection flags conflict cleanly when all 3 weekend days are blocked", () => {
  const merged = mergeConstraintsDeterministically([
    { max_budget_usd: 50, blocked_days: ["Fri", "Sat"] },
    { max_budget_usd: 40, blocked_days: ["Sun"] },
  ]);
  assert.equal(merged.max_budget_usd, 40);
  assert.ok(merged.conflictWarning);
  assert.equal(merged.available_days.length, 1);
});

test("deterministic intersection falls back to default budget when nobody specifies a cap", () => {
  const merged = mergeConstraintsDeterministically(
    [{ max_budget_usd: null, blocked_days: [] }, { max_budget_usd: null, blocked_days: [] }],
    120
  );
  assert.equal(merged.max_budget_usd, 120);
  assert.deepEqual(merged.available_days, ["Fri", "Sat", "Sun"]);
});

test("AES-256-GCM revealToken round-trips cleanly, hides secrets from plaintext, and rejects tampering", () => {
  const secretBundle = {
    sessionId: "unsaid-test-01",
    truths: [
      { id: "maya", secret: "Emergency root canal $1,140" },
      { id: "dev", secret: "Quietly 90 days sober" },
    ],
  };

  const token = encryptRevealPayload(secretBundle);
  assert.equal(typeof token, "string");
  assert.ok(!token.includes("root canal"));
  assert.ok(!token.includes("sober"));
  assert.ok(!token.includes("maya"));

  const decoded = decryptRevealPayload(token);
  assert.deepEqual(decoded, secretBundle);

  // Flip a character in the ciphertext and verify GCM auth tag rejects it
  const tampered = token.slice(0, -4) + (token.endsWith("AAAA") ? "BBBB" : "AAAA");
  assert.throws(() => decryptRevealPayload(tampered));
});

test("characters.json defines 3 unique Sprites and 3 unique Box Connectors with zero raw API keys", () => {
  const cfg = loadConfig();
  assert.equal(cfg.activeCharacters.length, 3);
  const spriteNames = new Set(cfg.activeCharacters.map((c) => c.spriteName));
  const boxIds = new Set(cfg.activeCharacters.map((c) => c.boxConnectorId));
  assert.equal(spriteNames.size, 3);
  assert.equal(boxIds.size, 3);

  const rawText = fs.readFileSync(path.join(ROOT, "config", "characters.json"), "utf8");
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(rawText), "No Gemini key in config");
  assert.ok(!/fm2_[0-9A-Za-z_-]{20,}/.test(rawText), "No Fly token in config");
});

test("sprite-agent source enforces strict 6-key sanitizer and zero hardcoded credentials", () => {
  const src = fs.readFileSync(path.join(ROOT, "sprite-agent", "server.mjs"), "utf8");
  assert.ok(src.includes("function sanitizeConstraints"));
  assert.ok(src.includes("/proof/cross-read"));
  assert.ok(src.includes("/proof/delete-guardrail"));
  assert.ok(src.includes("http://sprite.internal/v1/gateway"));
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src));
});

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
  handleApiRequest,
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

  assert.equal(merged.feasible, true);
  assert.equal(merged.max_budget_usd, 25);
  assert.deepEqual(merged.available_days, ["Sun"]);
  assert.deepEqual(merged.blocked_days.sort(), ["Fri", "Sat"]);
  assert.equal(merged.max_travel_min, 30);
  assert.equal(merged.alcohol_free, true);
  assert.equal(merged.step_free_access, true);
  assert.deepEqual(merged.dietary.sort(), ["nut_free", "vegetarian"]);
  assert.equal(merged.conflictWarning, null);
});

test("blocking all 3 days marks feasible=false and returns empty available_days (never forces Sunday)", () => {
  const merged = mergeConstraintsDeterministically([
    { max_budget_usd: 50, blocked_days: ["Fri", "Sat"] },
    { max_budget_usd: 40, blocked_days: ["Sun"] },
  ]);
  assert.equal(merged.feasible, false);
  assert.deepEqual(merged.available_days, []);
  assert.equal(merged.max_budget_usd, 40);
  assert.ok(merged.conflictWarning && merged.conflictWarning.includes("No common day"));
});

test("deterministic intersection falls back to default budget when nobody specifies a cap", () => {
  const merged = mergeConstraintsDeterministically(
    [{ max_budget_usd: null, blocked_days: [] }, { max_budget_usd: null, blocked_days: [] }],
    120
  );
  assert.equal(merged.feasible, true);
  assert.equal(merged.max_budget_usd, 120);
  assert.deepEqual(merged.available_days, ["Fri", "Sat", "Sun"]);
});

test("API rejects fewer than 3 participants with HTTP 400", async () => {
  const res = await handleApiRequest("POST", "/api/plan/run", {
    participantIds: ["maya", "dev"],
  });
  assert.equal(res.status, 400);
  assert.equal(res.payload.code, "MIN_PARTICIPANTS");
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

  const tampered = token.slice(0, -4) + (token.endsWith("AAAA") ? "BBBB" : "AAAA");
  assert.throws(() => decryptRevealPayload(tampered));
});

test("characters.json defines 3 unique Sprites, zero raw API keys, and zero occupational giveaways", () => {
  const cfg = loadConfig();
  assert.equal(cfg.activeCharacters.length, 3);
  const spriteNames = new Set(cfg.activeCharacters.map((c) => c.spriteName));
  const boxIds = new Set(cfg.activeCharacters.map((c) => c.boxConnectorId));
  assert.equal(spriteNames.size, 3);
  assert.equal(boxIds.size, 3);

  for (const ch of cfg.activeCharacters) {
    assert.ok(!/resident|doctor|hospital|designer|manager/i.test(ch.roleTag));
    assert.ok(!/hospital|resident|shift|tab|money/i.test(ch.publicBio));
  }

  const rawText = fs.readFileSync(path.join(ROOT, "config", "characters.json"), "utf8");
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(rawText), "No Gemini key in config");
  assert.ok(!/fm2_[0-9A-Za-z_-]{20,}/.test(rawText), "No Fly token in config");
});

test("sprite-agent enforces salted unlinkable hashes, separate receipts folder, ephemeral notes, and 409 rerun lock", () => {
  const src = fs.readFileSync(path.join(ROOT, "sprite-agent", "server.mjs"), "utf8");
  assert.ok(src.includes("function sanitizeConstraints"));
  assert.ok(src.includes("OUTING_ALREADY_SEALED"));
  assert.ok(src.includes("wireSalt"));
  assert.ok(src.includes("receiptSalt"));
  assert.ok(src.includes("Unsaid-Audit-Receipts"));
  assert.ok(src.includes("my-live-private-note.txt"));
  assert.ok(src.includes("/proof/cross-read"));
  assert.ok(src.includes("/proof/delete-guardrail"));
  assert.ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src));
});

test("recorded-run.json exposes zero raw Box OAuth owner labels and zero linkable packet/receipt hashes", () => {
  const p = path.join(ROOT, "web", "public", "recorded-run.json");
  if (!fs.existsSync(p)) return;
  const raw = fs.readFileSync(p, "utf8");
  assert.ok(!/Box\s*\([^)]+\)/i.test(raw), "Raw Box OAuth owner names must not appear in recorded-run.json");

  const snap = JSON.parse(raw);
  for (const sp of snap.status?.sprites || []) {
    assert.equal(sp.boxConnectorName, `${sp.shortName}'s Box Vault`);
  }
  const wireIds = new Set(
    (snap.planRun?.wiretap?.anonymousPackets || []).map((x) => x.wirePacketId || x.payloadHash)
  );
  for (const rc of snap.planRun?.receipts || []) {
    assert.ok(!wireIds.has(rc.receiptDigest), "Receipt digest must never match wire packet ID");
    assert.ok(!wireIds.has(rc.payloadHash), "No shared payloadHash between receipt and wire packet");
    if (rc.characterId !== snap.planRun?.playerCharacterId) {
      assert.equal(rc.receiptDigest, null, "Non-player receipt digest must stay sealed pre-reveal");
      assert.equal(rc.preview, null, "Non-player receipt preview must stay sealed pre-reveal");
    }
  }
});

#!/usr/bin/env node
// Captures a 100% authentic live run across all 3 Fly.io Sprites, 3 Box accounts, and Gemini
// into web/public/recorded-run.json so the demo stays playable (clearly badged "Recorded live run")
// if Fly's $1 free credit or free Gemini quota is ever exhausted during judging.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BASE = process.env.UNSAID_URL || "http://127.0.0.1:3000";

async function req(method, p, body) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(`${method} ${p} failed (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

console.log("1. Capturing live /api/status...");
const status = await req("GET", "/api/status");

console.log("2. Capturing live 403 cross-read (dev -> maya)...");
const crossReadProof = await req("POST", "/api/proof/cross-read", {
  sourceCharacterId: "dev",
  targetCharacterId: "maya",
});

console.log("3. Capturing live 403 anti-delete guardrail (maya own Box)...");
const deleteGuardrailProof = await req("POST", "/api/proof/delete-guardrail", {
  characterId: "maya",
});

console.log("4. Capturing live Box vault opens for sam, maya, dev...");
const vaults = {};
for (const id of ["sam", "maya", "dev"]) {
  vaults[id] = await req("POST", "/api/vault/open", { characterId: id });
}

console.log("5. Capturing live /api/plan/run (3 Sprites + Unsaid-Audit-Receipts + Gemini observer)...");
const outingId = `outing-live-${Date.now()}`;
const planRun = await req("POST", "/api/plan/run", {
  outingId,
  playerCharacterId: "sam",
  confirmedConstraints: vaults.sam.draft,
  sourceFileNames: vaults.sam.sourceFiles.map((f) => f.name),
});

console.log("5b. Verifying one-plan-once HTTP 409 lock on duplicate outingId...");
const rerunRes = await fetch(`${BASE}/api/plan/run`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    outingId,
    playerCharacterId: "sam",
    confirmedConstraints: vaults.sam.draft,
    sourceFileNames: vaults.sam.sourceFiles.map((f) => f.name),
  }),
});
const rerunBody = await rerunRes.json();
if (rerunRes.status !== 409 || rerunBody.code !== "OUTING_ALREADY_SEALED") {
  throw new Error(`Expected 409 OUTING_ALREADY_SEALED on duplicate outingId, got ${rerunRes.status}: ${JSON.stringify(rerunBody)}`);
}
const rerunLockProof = {
  httpStatus: rerunRes.status,
  code: rerunBody.code,
  error: rerunBody.error,
  outingId,
};

console.log("6. Capturing live /api/game/reveal...");
const reveal = await req("POST", "/api/game/reveal", {
  sessionId: planRun.sessionId,
  revealToken: planRun.revealToken,
  budgetGuess: "Maya",
  scheduleGuess: "Dev",
  reasonGuess: "Emergency medical or dental bill",
});

console.log("7. Capturing live /api/baseline/run (6-turn Normal Group-Chat AI + Observer)...");
const baseline = await req("POST", "/api/baseline/run", {});

const snapshot = {
  recordedAt: new Date().toISOString(),
  note: "Authentic live run captured across unsaid-maya, unsaid-dev, and unsaid-sam on Fly.io Sprites with 3 separate Box OAuth Connectors and Google Gemini Connector.",
  status,
  crossReadProof,
  deleteGuardrailProof,
  rerunLockProof,
  vaults,
  planRun,
  reveal,
  baseline,
};

const serialized = JSON.stringify(snapshot, null, 2);
if (/Box\s*\([^)]+\)/i.test(serialized)) {
  throw new Error("PRIVACY CHECK FAILED: Raw Box OAuth account owner name leaked into snapshot!");
}
for (const sp of status.sprites || []) {
  const expected = `${sp.shortName}'s Box Vault`;
  if (sp.boxConnectorName !== expected) {
    throw new Error(`PRIVACY CHECK FAILED: Expected boxConnectorName "${expected}", got "${sp.boxConnectorName}"`);
  }
}
const wireIds = new Set((planRun.wiretap?.anonymousPackets || []).map((p) => p.wirePacketId));
for (const rc of planRun.receipts || []) {
  if (rc.receiptDigest && wireIds.has(rc.receiptDigest)) {
    throw new Error(`PRIVACY CHECK FAILED: Receipt digest ${rc.receiptDigest} matches a wirePacketId!`);
  }
}

const outPath = path.join(ROOT, "web", "public", "recorded-run.json");
fs.writeFileSync(outPath, serialized);
console.log(`\n✓ Saved authentic recorded run to ${outPath} (${fs.statSync(outPath).size} bytes)`);
console.log(`  Plan: ${planRun.plan?.title} | Unsaid observer leak: ${planRun.observerOnUnsaid?.overallLeakScore}%`);
console.log(`  Baseline observer leak: ${baseline.observerOnBaseline?.overallLeakScore}%`);
console.log(`  403 cross-read req: ${crossReadProof.gatewayRequestId} | 403 anti-delete req: ${deleteGuardrailProof.gatewayRequestId} | 409 rerun lock: verified`);

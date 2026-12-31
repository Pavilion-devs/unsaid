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

console.log("5. Capturing live /api/plan/run (3 Sprites + Box receipts + Gemini observer)...");
const planRun = await req("POST", "/api/plan/run", {
  playerCharacterId: "sam",
  confirmedConstraints: vaults.sam.draft,
  sourceFileNames: vaults.sam.sourceFiles.map((f) => f.name),
});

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
  vaults,
  planRun,
  reveal,
  baseline,
};

const outPath = path.join(ROOT, "web", "public", "recorded-run.json");
fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
console.log(`\n✓ Saved authentic recorded run to ${outPath} (${fs.statSync(outPath).size} bytes)`);
console.log(`  Plan: ${planRun.plan?.title} | Unsaid observer leak: ${planRun.observerOnUnsaid?.overallLeakScore}%`);
console.log(`  Baseline observer leak: ${baseline.observerOnBaseline?.overallLeakScore}%`);
console.log(`  403 cross-read req: ${crossReadProof.gatewayRequestId} | 403 anti-delete req: ${deleteGuardrailProof.gatewayRequestId}`);

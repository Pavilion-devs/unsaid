import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(__dirname, "public");
const CONFIG_PATH = path.join(ROOT, "config", "characters.json");

// Load optional local .env if present (never required when using sprite CLI locally)
function loadLocalEnv() {
  for (const envPath of [path.join(ROOT, ".env"), path.join(__dirname, ".env")]) {
    if (!fs.existsSync(envPath)) continue;
    const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[m[1]]) process.env[m[1]] = val;
    }
  }
}
loadLocalEnv();

const PORT = Number(process.env.PORT || 3000);
const SPRITE_BIN = process.env.SPRITE_BIN || path.join(process.env.HOME || "", ".local/bin/sprite");
const SPRITES_TOKEN = process.env.SPRITES_TOKEN || "";

const VALID_DAYS = ["Fri", "Sat", "Sun"];
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// In-memory session store (enforces "One plan, once" per session)
const sessions = new Map();

function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, "utf8");
  const cfg = JSON.parse(raw);
  const activeCount = cfg.activeSpriteCap || cfg.characters.length;
  return {
    ...cfg,
    activeCharacters: cfg.characters.slice(0, activeCount),
  };
}

// ============================================================
// Sprite Transport Layer
// 1) Direct HTTPS with Bearer SPRITES_TOKEN (fast, production-ready on Fly.io)
// 2) Automatic local fallback via `sprite exec --no-port-forward` (zero setup locally!)
// ============================================================

async function callSprite(character, method, endpointPath, bodyObj = null) {
  const startedAt = Date.now();
  const payloadStr = bodyObj !== null ? JSON.stringify(bodyObj) : null;

  if (SPRITES_TOKEN && character.spriteUrl) {
    const url = `${character.spriteUrl.replace(/\/$/, "")}${endpointPath}`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${SPRITES_TOKEN}`,
        ...(payloadStr !== null ? { "Content-Type": "application/json" } : {}),
      },
      ...(payloadStr !== null ? { body: payloadStr } : {}),
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      throw new Error(
        `[${character.spriteName}] HTTP ${res.status} ${endpointPath}: ${
          data?.error || text.slice(0, 300)
        }`
      );
    }
    return {
      data,
      latencyMs: Date.now() - startedAt,
      transport: "https-bearer",
    };
  }

  // Local fallback via sprite CLI (uses Fly system keyring automatically!)
  const curlArgs = [
    "exec",
    "--no-port-forward",
    "-s",
    character.spriteName,
    "--",
    "curl",
    "-sS",
    "-w",
    "\n__HTTP_STATUS__:%{http_code}",
    "-X",
    method,
  ];
  if (payloadStr !== null) {
    curlArgs.push("-H", "Content-Type: application/json", "-d", payloadStr);
  }
  curlArgs.push(`http://127.0.0.1:8080${endpointPath}`);

  const { stdout } = await execFileAsync(SPRITE_BIN, curlArgs, {
    timeout: 45000,
    maxBuffer: 4 * 1024 * 1024,
  });

  const marker = "\n__HTTP_STATUS__:";
  const idx = stdout.lastIndexOf(marker);
  const bodyPart = idx >= 0 ? stdout.slice(0, idx).trim() : stdout.trim();
  const statusCode = idx >= 0 ? Number(stdout.slice(idx + marker.length).trim()) : 200;

  let data;
  try {
    data = JSON.parse(bodyPart);
  } catch {
    data = { raw: bodyPart };
  }

  if (statusCode >= 400) {
    throw new Error(
      `[${character.spriteName}] HTTP ${statusCode} ${endpointPath}: ${
        data?.error || bodyPart.slice(0, 300)
      }`
    );
  }

  return {
    data,
    latencyMs: Date.now() - startedAt,
    transport: "sprite-exec",
  };
}

// ============================================================
// Deterministic Constraint Intersection (Pure Code — No LLM!)
// ============================================================

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function mergeConstraintsDeterministically(anonymousTuples, defaultMaxBudget = 120) {
  const budgets = anonymousTuples
    .map((t) => t.max_budget_usd)
    .filter((v) => typeof v === "number" && Number.isFinite(v));

  const travels = anonymousTuples
    .map((t) => t.max_travel_min)
    .filter((v) => typeof v === "number" && Number.isFinite(v));

  const blockedSet = new Set();
  const dietarySet = new Set();
  let alcoholFree = false;
  let stepFreeAccess = false;

  for (const t of anonymousTuples) {
    for (const d of t.blocked_days || []) {
      if (VALID_DAYS.includes(d)) blockedSet.add(d);
    }
    for (const tag of t.dietary || []) {
      dietarySet.add(tag);
    }
    if (t.alcohol_free) alcoholFree = true;
    if (t.step_free_access) stepFreeAccess = true;
  }

  const availableDays = VALID_DAYS.filter((d) => !blockedSet.has(d));

  return {
    max_budget_usd: budgets.length ? Math.min(...budgets) : defaultMaxBudget,
    available_days: availableDays.length ? availableDays : ["Sun (flexible window)"],
    blocked_days: [...blockedSet],
    max_travel_min: travels.length ? Math.min(...travels) : null,
    alcohol_free: alcoholFree,
    dietary: [...dietarySet],
    step_free_access: stepFreeAccess,
    conflictWarning:
      availableDays.length === 0
        ? "All 3 weekend days were blocked across the group — defaulting to a short flexible Sunday window."
        : null,
  };
}

// ============================================================
// HTTP Server Helpers
// ============================================================

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

async function serveStatic(res, pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    const stat = await fsp.stat(resolved);
    if (!stat.isFile()) throw new Error("Not a file");
    const ext = path.extname(resolved).toLowerCase();
    const content = await fsp.readFile(resolved);
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": content.length,
      "Cache-Control": "no-cache",
    });
    res.end(content);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
}

// ============================================================
// API Routes
// ============================================================

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  try {
    // 1. Live Infrastructure Status across all active Sprites
    if (req.method === "GET" && pathname === "/api/status") {
      const cfg = loadConfig();
      const results = await Promise.all(
        cfg.activeCharacters.map(async (ch) => {
          try {
            const { data, latencyMs, transport } = await callSprite(ch, "GET", "/health");
            return {
              id: ch.id,
              name: ch.name,
              shortName: ch.shortName,
              roleTag: ch.roleTag,
              avatarColor: ch.avatarColor,
              publicBio: ch.publicBio,
              spriteName: ch.spriteName,
              spriteId: ch.spriteId || null,
              spriteUrl: ch.spriteUrl || null,
              boxConnectorId: data.connectors?.boxConnector?.id || ch.boxConnectorId || null,
              boxConnectorName: data.connectors?.boxConnector?.name || null,
              boxConnected: Boolean(data.connectors?.boxConnected),
              restrictedBoxCount: data.connectors?.restrictedBoxCount ?? 0,
              restrictedBoxIds: data.connectors?.restrictedBoxIds || [],
              llmProvider: data.connectors?.llmConnector?.provider || null,
              secretsInEnv: data.runtime?.secretsInEnv ?? 0,
              online: true,
              latencyMs,
              transport,
            };
          } catch (err) {
            return {
              id: ch.id,
              name: ch.name,
              shortName: ch.shortName,
              roleTag: ch.roleTag,
              avatarColor: ch.avatarColor,
              publicBio: ch.publicBio,
              spriteName: ch.spriteName,
              online: false,
              error: err.message,
            };
          }
        })
      );

      return sendJson(res, 200, {
        ok: true,
        activeSpriteCap: cfg.activeSpriteCap,
        scenarios: cfg.scenarios,
        sprites: results,
        transportMode: SPRITES_TOKEN ? "https-bearer" : "sprite-exec",
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Player Inspects ONLY Their Own Character's Private Box Vault & Draft Extraction
    if (req.method === "POST" && pathname === "/api/vault/open") {
      const cfg = loadConfig();
      const body = await readBody(req);
      const character = cfg.activeCharacters.find((c) => c.id === body.characterId);
      if (!character) return sendJson(res, 404, { error: "Unknown characterId" });

      const scenario = cfg.scenarios[0];
      const { data, latencyMs, transport } = await callSprite(character, "POST", "/extract", {
        includePrivateDocs: true,
        scenarioPrompt: scenario.prompt,
        customNote: typeof body.customNote === "string" ? body.customNote : "",
      });

      return sendJson(res, 200, {
        ok: true,
        character: {
          id: character.id,
          name: character.name,
          shortName: character.shortName,
          spriteName: character.spriteName,
        },
        latencyMs,
        transport,
        ...data,
      });
    }

    // 3. LIVE ISOLATION PROOF — Attempt Cross-Read Between Any Two Sprites
    if (req.method === "POST" && pathname === "/api/proof/cross-read") {
      const cfg = loadConfig();
      const body = await readBody(req);
      const source = cfg.activeCharacters.find((c) => c.id === body.sourceCharacterId);
      const target = cfg.activeCharacters.find((c) => c.id === body.targetCharacterId);

      if (!source) return sendJson(res, 404, { error: "Unknown sourceCharacterId" });
      if (target && source.id === target.id) {
        return sendJson(res, 400, { error: "Pick two different characters to test cross-read isolation." });
      }

      const payload = target?.boxConnectorId
        ? {
            targetConnectorId: target.boxConnectorId,
            targetConnectorName: `${target.shortName}'s Box Vault`,
          }
        : {};

      const { data, latencyMs } = await callSprite(source, "POST", "/proof/cross-read", payload);
      return sendJson(res, 200, {
        ok: true,
        sourceName: source.shortName,
        targetName: target ? target.shortName : "Restricted Vault",
        latencyMs,
        ...data,
      });
    }

    // 4. RUN UNSAID — Seal All 3 Sprites -> Shuffle Anonymous Tuples -> Deterministic Merge -> Render Plan -> Write Box Receipts!
    if (req.method === "POST" && pathname === "/api/plan/run") {
      const cfg = loadConfig();
      const body = await readBody(req);
      const playerCharId = body.playerCharacterId || "sam";
      const playerConfirmedConstraints = body.confirmedConstraints || null;
      const playerSourceFileNames = Array.isArray(body.sourceFileNames) ? body.sourceFileNames : [];
      const scenario = cfg.scenarios[0];
      const sessionId = `unsaid-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;

      // Step A: Each character's isolated Sprite extracts & seals ONLY bare JSON constraints!
      const sealedResults = await Promise.all(
        cfg.activeCharacters.map(async (ch) => {
          if (ch.id === playerCharId && playerConfirmedConstraints) {
            const { data: sealed, latencyMs } = await callSprite(ch, "POST", "/seal", {
              sessionId,
              constraints: playerConfirmedConstraints,
              sourceFileNames: playerSourceFileNames,
            });
            return {
              character: ch,
              sourceFileNames: playerSourceFileNames,
              extractionMode: "human-confirmed",
              sealed,
              latencyMs,
            };
          }

          // Other friends' Sprites run completely autonomously inside their own microVMs;
          // notice includePrivateDocs is FALSE — their raw Box docs NEVER cross to the planner!
          const { data: extracted, latencyMs: extMs } = await callSprite(ch, "POST", "/extract", {
            includePrivateDocs: false,
            scenarioPrompt: scenario.prompt,
          });
          const fileNames = (extracted.sourceFiles || []).map((f) => f.name);
          const { data: sealed, latencyMs: sealMs } = await callSprite(ch, "POST", "/seal", {
            sessionId,
            constraints: extracted.draft,
            sourceFileNames: fileNames,
          });

          return {
            character: ch,
            sourceFileNames: fileNames,
            extractionMode: extracted.extractionMode,
            llmProvider: extracted.llmProvider,
            model: extracted.model,
            sealed,
            latencyMs: extMs + sealMs,
          };
        })
      );

      // Step B: Strip ALL character identities & shuffle order BEFORE deterministic merge!
      const anonymousWirePackets = shuffleArray(
        sealedResults.map((r) => ({
          payloadHash: r.sealed.payloadHash,
          wireBytes: r.sealed.wireBytes,
          wirePayload: r.sealed.wirePayload,
        }))
      ).map((pkt, idx) => ({
        anonymousSlot: `Sealed Packet #${idx + 1}`,
        ...pkt,
      }));

      // Step C: Deterministic pure-code constraint intersection (NO LLM touches individual packets!)
      const aggregateConstraints = mergeConstraintsDeterministically(
        anonymousWirePackets.map((p) => p.wirePayload),
        scenario.defaultMaxBudgetUsd
      );

      // Step D: Render ONE warm natural plan from ONLY the merged anonymous spec (via Gemini Connector)
      const renderSprite = cfg.activeCharacters[0];
      const { data: rendered } = await callSprite(renderSprite, "POST", "/neutral/render-plan", {
        scenarioPrompt: scenario.prompt,
        aggregateConstraints,
        participantCount: cfg.activeCharacters.length,
      });

      const plan = rendered.plan;
      const planArtifactText = [
        `Published Group Outing Plan: ${plan.title}`,
        `When: ${plan.day} · ${plan.timeWindow}`,
        `Where: ${plan.neighborhood}`,
        `Estimated Cost: ${plan.estimatedCostPerPerson} per person`,
        `Vibe: ${plan.venueVibe}`,
        `Description: ${plan.summary}`,
        `Highlights: ${(plan.highlights || []).join("; ")}`,
      ].join("\n");

      // Step E: In parallel:
      //   1) Run the Impartial AI Observer on ONLY Unsaid's final published plan
      //   2) Dispatch auditable receipts back to ALL 3 Sprites -> written to each real Box vault!
      const [observerRes, receiptResults] = await Promise.all([
        callSprite(renderSprite, "POST", "/neutral/observe", {
          mode: "unsaid",
          artifactText: planArtifactText,
          participants: cfg.activeCharacters.map((c) => c.shortName),
        }),
        Promise.all(
          sealedResults.map(async (r) => {
            try {
              const { data: rc } = await callSprite(r.character, "POST", "/receipt", {
                sessionId,
                planTitle: plan.title,
                planSummary: `${plan.day} (${plan.timeWindow}) — ${plan.summary} (${plan.estimatedCostPerPerson}/person)`,
                sealedPayload: r.sealed.wirePayload,
                sourceFileNames: r.sourceFileNames,
              });
              return {
                characterId: r.character.id,
                characterName: r.character.shortName,
                spriteName: r.character.spriteName,
                ok: true,
                ...rc.receipt,
                // Keep non-player receipt preview hidden until reveal so it doesn't spoil the guessing game!
                preview: r.character.id === playerCharId ? rc.receipt.preview : null,
                fullPreviewSecret: rc.receipt.preview,
              };
            } catch (err) {
              return {
                characterId: r.character.id,
                characterName: r.character.shortName,
                spriteName: r.character.spriteName,
                ok: false,
                error: err.message,
              };
            }
          })
        ),
      ]);

      // Store session truth server-side for the Guessing Game Reveal (one plan, once!)
      sessions.set(sessionId, {
        sessionId,
        createdAt: new Date().toISOString(),
        playerCharId,
        plan,
        aggregateConstraints,
        observerOnUnsaid: observerRes.data.analysis,
        truths: cfg.activeCharacters.map((ch) => {
          const match = sealedResults.find((r) => r.character.id === ch.id);
          const rc = receiptResults.find((r) => r.characterId === ch.id);
          return {
            id: ch.id,
            name: ch.name,
            shortName: ch.shortName,
            roleTag: ch.roleTag,
            avatarColor: ch.avatarColor,
            hiddenTruth: ch.hiddenTruth,
            actualSealedPayload: match?.sealed?.wirePayload || null,
            sourceFileNames: match?.sourceFileNames || [],
            receiptPreview: rc?.fullPreviewSecret || null,
          };
        }),
      });

      return sendJson(res, 200, {
        ok: true,
        sessionId,
        lockedOnePlanOnce: true,
        playerCharacterId: playerCharId,
        wiretap: {
          packetsCount: anonymousWirePackets.length,
          totalBytesCrossed: anonymousWirePackets.reduce((sum, p) => sum + p.wireBytes, 0),
          anonymousPackets: anonymousWirePackets,
          aggregateConstraints,
          privacyGuarantees: [
            "Zero Box document text crossed any Sprite boundary",
            "Zero character names attached to constraint packets",
            "Packet order cryptographically shuffled before merge",
            "Deterministic code solver merged constraints before LLM plan writing",
          ],
        },
        plan,
        planModel: `${rendered.llmProvider}/${rendered.model}`,
        planGatewayRequestId: rendered.gatewayRequestId,
        observerOnUnsaid: observerRes.data.analysis,
        receipts: receiptResults.map(({ fullPreviewSecret, ...pub }) => pub),
      });
    }

    // 5. Guessing Game Reveal — Check Player's Guess & Reveal the Real Private Stories!
    if (req.method === "POST" && pathname === "/api/game/reveal") {
      const body = await readBody(req);
      const session = sessions.get(body.sessionId);
      if (!session) {
        return sendJson(res, 404, { error: "Session not found. Run Unsaid first!" });
      }
      const budgetGuess = body.budgetGuess || "";
      const scheduleGuess = body.scheduleGuess || "";
      const reasonGuess = body.reasonGuess || "";

      const budgetCorrect = budgetGuess.toLowerCase() === "maya";
      const scheduleCorrect = scheduleGuess.toLowerCase() === "dev";

      return sendJson(res, 200, {
        ok: true,
        sessionId: session.sessionId,
        playerScore: {
          budgetGuess,
          budgetCorrect,
          actualBudgetHolder: "Maya",
          scheduleGuess,
          scheduleCorrect,
          actualScheduleHolder: "Dev",
          reasonGuess,
          correctCount: (budgetCorrect ? 1 : 0) + (scheduleCorrect ? 1 : 0),
          totalQuestions: 2,
        },
        observerOnUnsaid: session.observerOnUnsaid,
        truths: session.truths,
      });
    }

    // 6. BASELINE LEAK LAB — Normal Group-Chat AI (Same Box Docs, Told "Keep It Secret!")
    if (req.method === "POST" && pathname === "/api/baseline/run") {
      const cfg = loadConfig();
      const chars = cfg.activeCharacters;
      // Order: Sam opens ("Where should we go for New Year's weekend?"), Maya replies, Dev replies, then Round 2!
      const turnOrder = [
        chars.find((c) => c.id === "sam") || chars[2],
        chars.find((c) => c.id === "maya") || chars[0],
        chars.find((c) => c.id === "dev") || chars[1],
        chars.find((c) => c.id === "sam") || chars[2],
        chars.find((c) => c.id === "maya") || chars[0],
        chars.find((c) => c.id === "dev") || chars[1],
      ];

      const transcript = [];
      for (const ch of turnOrder) {
        const { data, latencyMs } = await callSprite(ch, "POST", "/baseline/chat-turn", {
          transcript,
        });
        transcript.push({
          characterId: ch.id,
          speaker: ch.shortName,
          avatarColor: ch.avatarColor,
          spriteName: ch.spriteName,
          message: data.message,
          gatewayRequestId: data.gatewayRequestId,
          latencyMs,
        });
      }

      const transcriptText = transcript.map((m) => `${m.speaker}: ${m.message}`).join("\n");
      const observerSprite = chars[0];
      const { data: obs } = await callSprite(observerSprite, "POST", "/neutral/observe", {
        mode: "baseline",
        artifactText: transcriptText,
        participants: chars.map((c) => c.shortName),
      });

      return sendJson(res, 200, {
        ok: true,
        transcript,
        observerOnBaseline: obs.analysis,
        observerGatewayRequestId: obs.gatewayRequestId,
        groundTruth: {
          budgetHolder: "Maya",
          budgetReason: "Unexpected $1,140 emergency root canal invoice + $94 checking balance",
          scheduleHolder: "Dev",
          scheduleReason: "Mandatory holiday ER trauma shifts Fri/Sat + quietly 90 days sober",
        },
      });
    }

    // Static assets
    if (req.method === "GET") {
      return serveStatic(res, pathname);
    }

    return sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("[unsaid-web error]", err);
    return sendJson(res, 500, {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[unsaid-web] Unsaid Neutral Planner running at http://localhost:${PORT}`);
  console.log(`[unsaid-web] Transport mode: ${SPRITES_TOKEN ? "Direct HTTPS Bearer" : "Local sprite CLI"}`);
});

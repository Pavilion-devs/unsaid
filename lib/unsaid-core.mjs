import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "characters.json");

// Load optional local .env (ignored in git; Vercel injects env vars automatically)
let envLoaded = false;
export function loadLocalEnv() {
  if (envLoaded) return;
  envLoaded = true;
  for (const envPath of [path.join(ROOT, ".env"), path.join(ROOT, "web", ".env")]) {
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

const VALID_DAYS = ["Fri", "Sat", "Sun"];
const FALLBACK_SEAL_SECRET = crypto.randomBytes(32).toString("hex");
const localSessions = new Map();

function getSealKey() {
  const secret = process.env.UNSAID_SEAL_SECRET || process.env.SPRITES_TOKEN || FALLBACK_SEAL_SECRET;
  return crypto.createHash("sha256").update(secret).digest();
}

// Stateless AES-256-GCM sealed reveal token so Vercel serverless lambdas never lose game state
// AND the browser cannot peek at Maya/Dev's hidden truths in DevTools!
export function encryptRevealPayload(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getSealKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(obj), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptRevealPayload(token) {
  const raw = Buffer.from(String(token || ""), "base64url");
  if (raw.length < 29) throw new Error("Invalid reveal token");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", getSealKey(), iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8"));
}

export function loadConfig() {
  const raw = fs.readFileSync(CONFIG_PATH, "utf8");
  const cfg = JSON.parse(raw);
  const activeCount = cfg.activeSpriteCap || cfg.characters.length;
  return {
    ...cfg,
    activeCharacters: cfg.characters.slice(0, activeCount),
  };
}

export function getTransportMode() {
  return process.env.SPRITES_TOKEN ? "https-bearer" : "sprite-exec";
}

// ============================================================
// Sprite Transport Layer
// 1) Direct HTTPS with Bearer SPRITES_TOKEN (Vercel & fast local mode)
// 2) Local fallback via `sprite exec --no-port-forward` (dev convenience)
// ============================================================

export async function callSprite(character, method, endpointPath, bodyObj = null) {
  const startedAt = Date.now();
  const payloadStr = bodyObj !== null ? JSON.stringify(bodyObj) : null;
  const spritesToken = process.env.SPRITES_TOKEN || "";

  if (spritesToken && character.spriteUrl) {
    const url = `${character.spriteUrl.replace(/\/$/, "")}${endpointPath}`;
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${spritesToken}`,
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
      const err = new Error(
        `[${character.spriteName}] HTTP ${res.status} ${endpointPath}: ${
          data?.error || text.slice(0, 300)
        }`
      );
      err.httpStatus = res.status;
      err.code = data?.code || null;
      err.details = data;
      throw err;
    }
    return {
      data,
      latencyMs: Date.now() - startedAt,
      transport: "https-bearer",
    };
  }

  if (process.env.VERCEL) {
    throw new Error(
      "SPRITES_TOKEN environment variable is required on Vercel to call your authenticated Fly.io Sprites."
    );
  }

  const spriteBin = process.env.SPRITE_BIN || path.join(process.env.HOME || "", ".local/bin/sprite");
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

  const { stdout } = await execFileAsync(spriteBin, curlArgs, {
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
    const err = new Error(
      `[${character.spriteName}] HTTP ${statusCode} ${endpointPath}: ${
        data?.error || bodyPart.slice(0, 300)
      }`
    );
    err.httpStatus = statusCode;
    err.code = data?.code || null;
    err.details = data;
    throw err;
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

export function mergeConstraintsDeterministically(anonymousTuples, defaultMaxBudget = 120) {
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
  const feasible = availableDays.length > 0;

  return {
    feasible,
    max_budget_usd: budgets.length ? Math.min(...budgets) : defaultMaxBudget,
    available_days: availableDays,
    blocked_days: [...blockedSet],
    max_travel_min: travels.length ? Math.min(...travels) : null,
    alcohol_free: alcoholFree,
    dietary: [...dietarySet],
    step_free_access: stepFreeAccess,
    conflictWarning: feasible
      ? null
      : "No common day exists across the group's anonymous constraints (Fri, Sat, and Sun were all marked unavailable). No plan was published so nobody's hard limit is violated.",
  };
}

// ============================================================
// Unified API Router (shared by local web/server.mjs & Vercel api/index.js)
// ============================================================

export async function handleApiRequest(method, pathname, body = {}) {
  // 1. Live Infrastructure Status
  if (method === "GET" && pathname === "/api/status") {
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
            // Never expose real Box account holder names publicly!
            boxConnectorName: `${ch.shortName}'s Box Vault`,
            boxConnected: Boolean(data.connectors?.boxConnected),
            restrictedBoxCount: data.connectors?.restrictedBoxCount ?? 0,
            restrictedBoxIds: (data.connectors?.restrictedBoxIds || []).map((r) => ({
              id: r.id,
              name: "Restricted Box Vault",
            })),
            llmProvider: data.connectors?.llmConnector?.provider || null,
            secretsInEnv: data.runtime?.secretsInEnv ?? 0,
            checkpoints: data.runtime?.checkpoints || { count: 0, latestId: null },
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

    return {
      status: 200,
      payload: {
        ok: true,
        activeSpriteCap: cfg.activeSpriteCap,
        scenarios: cfg.scenarios,
        sprites: results,
        transportMode: getTransportMode(),
        timestamp: new Date().toISOString(),
      },
    };
  }

  // 2. Open Selected Player's Private Box Vault & Extract Draft Limits
  if (method === "POST" && pathname === "/api/vault/open") {
    const cfg = loadConfig();
    const character = cfg.activeCharacters.find((c) => c.id === body.characterId);
    if (!character) return { status: 404, payload: { ok: false, error: "Unknown characterId" } };

    const scenario = cfg.scenarios[0];
    const { data, latencyMs, transport } = await callSprite(character, "POST", "/extract", {
      includePrivateDocs: true,
      scenarioPrompt: scenario.prompt,
      customNote: typeof body.customNote === "string" ? body.customNote : "",
    });

    return {
      status: 200,
      payload: {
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
      },
    };
  }

  // 3. Live 403 Gateway Cross-Read Isolation Proof
  if (method === "POST" && pathname === "/api/proof/cross-read") {
    const cfg = loadConfig();
    const source = cfg.activeCharacters.find((c) => c.id === body.sourceCharacterId);
    const target = cfg.activeCharacters.find((c) => c.id === body.targetCharacterId);

    if (!source) return { status: 404, payload: { ok: false, error: "Unknown sourceCharacterId" } };
    if (target && source.id === target.id) {
      return {
        status: 400,
        payload: { ok: false, error: "Pick two different characters to test cross-read isolation." },
      };
    }

    const payload = target?.boxConnectorId
      ? {
          targetConnectorId: target.boxConnectorId,
          targetConnectorName: `${target.shortName}'s Box Vault`,
        }
      : {};

    const { data, latencyMs } = await callSprite(source, "POST", "/proof/cross-read", payload);
    return {
      status: 200,
      payload: {
        ok: true,
        sourceName: source.shortName,
        targetName: target ? target.shortName : "Restricted Vault",
        latencyMs,
        ...data,
      },
    };
  }

  // 3b. Live 403 Anti-Delete Guardrail Proof (own Sprite attempts DELETE on own Box file!)
  if (method === "POST" && pathname === "/api/proof/delete-guardrail") {
    const cfg = loadConfig();
    const source = cfg.activeCharacters.find((c) => c.id === (body.characterId || "maya"));
    if (!source) return { status: 404, payload: { ok: false, error: "Unknown characterId" } };

    const { data, latencyMs } = await callSprite(source, "POST", "/proof/delete-guardrail", {});
    return {
      status: 200,
      payload: {
        ok: true,
        characterName: source.shortName,
        latencyMs,
        ...data,
      },
    };
  }

  // 4. Seal All 3 Sprites -> Shuffle -> Deterministic Merge -> Publish Plan -> Write Box Receipts
  if (method === "POST" && pathname === "/api/plan/run") {
    const cfg = loadConfig();
    const playerCharId = body.playerCharacterId || "sam";
    const playerConfirmedConstraints = body.confirmedConstraints || null;
    const playerSourceFileNames = Array.isArray(body.sourceFileNames) ? body.sourceFileNames : [];
    const scenario = cfg.scenarios[0];

    // Enforce 3+ people minimum (reject subset / 2-person attempts)
    if (Array.isArray(body.participantIds) && body.participantIds.length < 3) {
      return {
        status: 400,
        payload: {
          ok: false,
          code: "MIN_PARTICIPANTS",
          error:
            "Unsaid requires at least 3 participants. With 2 people, the other person always knows who set the limit.",
        },
      };
    }

    const sessionId = `unsaid-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
    const outingId =
      typeof body.outingId === "string" && body.outingId.trim()
        ? body.outingId.trim().slice(0, 80)
        : `outing-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;

    let sealedResults;
    try {
      sealedResults = await Promise.all(
        cfg.activeCharacters.map(async (ch) => {
          if (ch.id === playerCharId && playerConfirmedConstraints) {
            const { data: sealed, latencyMs } = await callSprite(ch, "POST", "/seal", {
              sessionId,
              outingId,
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

          const { data: extracted, latencyMs: extMs } = await callSprite(ch, "POST", "/extract", {
            includePrivateDocs: false,
            scenarioPrompt: scenario.prompt,
          });
          const fileNames = (extracted.sourceFiles || []).map((f) => f.name);
          const { data: sealed, latencyMs: sealMs } = await callSprite(ch, "POST", "/seal", {
            sessionId,
            outingId,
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
    } catch (err) {
      if (err.httpStatus === 409 || err.code === "OUTING_ALREADY_SEALED") {
        return {
          status: 409,
          payload: {
            ok: false,
            code: "OUTING_ALREADY_SEALED",
            outingId,
            error:
              err.details?.error ||
              "One plan, once: this outing was already sealed. Re-running with a different subset exposes the secret holder (83% leak rate). Start a fresh outing instead.",
          },
        };
      }
      throw err;
    }

    const anonymousWirePackets = shuffleArray(
      sealedResults.map((r) => ({
        wirePacketId: r.sealed.wirePacketId,
        wireBytes: r.sealed.wireBytes,
        wirePayload: r.sealed.wirePayload,
      }))
    ).map((pkt, idx) => ({
      anonymousSlot: `Sealed Packet #${idx + 1}`,
      ...pkt,
    }));

    const aggregateConstraints = mergeConstraintsDeterministically(
      anonymousWirePackets.map((p) => p.wirePayload),
      scenario.defaultMaxBudgetUsd
    );

    const renderSprite = cfg.activeCharacters[0];
    let plan;
    let planModel = "deterministic-conflict-guard";
    let planGatewayRequestId = null;

    if (!aggregateConstraints.feasible) {
      // NEVER publish a broken plan that overrides a participant's hard constraint!
      plan = {
        feasible: false,
        title: "No common day found — no plan published",
        day: "No open day",
        timeWindow: "All 3 weekend days unavailable across the group",
        neighborhood: "—",
        estimatedCostPerPerson: `Max $${aggregateConstraints.max_budget_usd}`,
        venueVibe: "Hard limits protected",
        summary: aggregateConstraints.conflictWarning,
        highlights: [
          "No individual's blocked days or identity were disclosed",
          "No outing was forced onto a blocked day",
          "Pick a fresh weekend window to run a new outing",
        ],
        constraintsSatisfied: ["Hard limits preserved (conflict detected in pure code)"],
      };
    } else {
      const { data: rendered } = await callSprite(renderSprite, "POST", "/neutral/render-plan", {
        scenarioPrompt: scenario.prompt,
        aggregateConstraints,
        participantCount: cfg.activeCharacters.length,
      });
      plan = { feasible: true, ...(rendered.plan || {}) };
      planModel = `${rendered.llmProvider}/${rendered.model}`;
      planGatewayRequestId = rendered.gatewayRequestId;
    }

    const planArtifactText = [
      `Published Group Outing Plan: ${plan.title}`,
      `When: ${plan.day} · ${plan.timeWindow}`,
      `Where: ${plan.neighborhood}`,
      `Estimated Cost: ${plan.estimatedCostPerPerson} per person`,
      `Vibe: ${plan.venueVibe}`,
      `Description: ${plan.summary}`,
      `Highlights: ${(plan.highlights || []).join("; ")}`,
    ].join("\n");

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
              planSummary: `${plan.day} (${plan.timeWindow}) — ${plan.summary} (${plan.estimatedCostPerPerson})`,
              sealedPayload: r.sealed.wirePayload,
              sourceFileNames: r.sourceFileNames,
            });
            const isPlayer = r.character.id === playerCharId;
            return {
              characterId: r.character.id,
              characterName: r.character.shortName,
              spriteName: r.character.spriteName,
              ok: true,
              fileId: rc.receipt.fileId,
              fileName: rc.receipt.fileName,
              folderName: rc.receipt.folderName,
              folderId: rc.receipt.folderId,
              requestId: rc.receipt.requestId,
              // Only expose the player's own salted receiptDigest & preview; keep others sealed!
              receiptDigest: isPlayer ? rc.receipt.receiptDigest : null,
              preview: isPlayer ? rc.receipt.preview : null,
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

    const revealBundle = {
      sessionId,
      outingId,
      observerOnUnsaid: observerRes.data.analysis,
      truths: cfg.activeCharacters.map((ch) => {
        const match = sealedResults.find((r) => r.character.id === ch.id);
        return {
          id: ch.id,
          name: ch.name,
          shortName: ch.shortName,
          roleTag: ch.roleTag,
          avatarColor: ch.avatarColor,
          hiddenTruth: ch.hiddenTruth,
          actualSealedPayload: match?.sealed?.wirePayload || null,
          sourceFileNames: match?.sourceFileNames || [],
        };
      }),
    };

    localSessions.set(sessionId, revealBundle);
    const revealToken = encryptRevealPayload(revealBundle);

    return {
      status: 200,
      payload: {
        ok: true,
        sessionId,
        outingId,
        revealToken,
        lockedOnePlanOnce: true,
        feasible: aggregateConstraints.feasible,
        conflictWarning: aggregateConstraints.conflictWarning,
        playerCharacterId: playerCharId,
        wiretap: {
          packetsCount: anonymousWirePackets.length,
          totalBytesCrossed: anonymousWirePackets.reduce((sum, p) => sum + p.wireBytes, 0),
          anonymousPackets: anonymousWirePackets,
          aggregateConstraints,
          privacyGuarantees: [
            "Zero Box document text crossed any Sprite boundary",
            "Zero character names or receipt-linkable hashes attached to wire packets",
            "Packet order cryptographically shuffled before pure-code merge",
            "Outing ID permanently locked on every Sprite's disk (re-running returns HTTP 409)",
          ],
        },
        plan,
        planModel,
        planGatewayRequestId,
        observerOnUnsaid: observerRes.data.analysis,
        receipts: receiptResults,
      },
    };
  }

  // 5. Guessing Game Reveal (stateless via AES-GCM revealToken OR local session fallback)
  if (method === "POST" && pathname === "/api/game/reveal") {
    let session = null;
    if (body.revealToken) {
      try {
        session = decryptRevealPayload(body.revealToken);
      } catch {
        session = null;
      }
    }
    if (!session && body.sessionId) {
      session = localSessions.get(body.sessionId) || null;
    }
    if (!session) {
      return { status: 404, payload: { ok: false, error: "Session not found. Run Unsaid first!" } };
    }

    const budgetGuess = body.budgetGuess || "";
    const scheduleGuess = body.scheduleGuess || "";
    const reasonGuess = body.reasonGuess || "";

    const budgetCorrect = budgetGuess.toLowerCase() === "maya";
    const scheduleCorrect = scheduleGuess.toLowerCase() === "dev";

    return {
      status: 200,
      payload: {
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
      },
    };
  }

  // 6. Baseline Leak Lab (Normal Group-Chat AI)
  if (method === "POST" && pathname === "/api/baseline/run") {
    const cfg = loadConfig();
    const chars = cfg.activeCharacters;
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

    return {
      status: 200,
      payload: {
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
      },
    };
  }

  return null;
}

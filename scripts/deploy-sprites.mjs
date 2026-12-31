#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "characters.json");
const AGENT_DIR = path.join(ROOT, "sprite-agent");

const SPRITE_BIN = process.env.SPRITE_BIN || path.join(process.env.HOME || "", ".local/bin/sprite");

function runSprite(args, { ignoreError = false } = {}) {
  try {
    return execFileSync(SPRITE_BIN, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    if (ignoreError) return (err.stdout || "") + (err.stderr || "");
    console.error(`Command failed: sprite ${args.join(" ")}`);
    console.error(err.stderr || err.message);
    process.exit(1);
  }
}

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const characters = config.characters.slice(0, config.activeSpriteCap || config.characters.length);

console.log(`Deploying unsaid-sprite-agent to ${characters.length} Sprites...`);

for (const ch of characters) {
  const s = ch.spriteName;
  console.log(`\n==> [${s}] (${ch.name})`);

  // Ensure directories exist on Sprite
  runSprite(["exec", "-s", s, "--", "mkdir", "-p", "/home/sprite/unsaid-agent", "/home/sprite/unsaid-data"]);

  // Write character-only non-secret metadata to a temp local file & push
  const meta = {
    id: ch.id,
    name: ch.name,
    shortName: ch.shortName,
    roleTag: ch.roleTag,
    spriteName: ch.spriteName,
    boxFolderName: ch.boxFolderName || "Unsaid-Private-Vault",
    boxReceiptsFolderName: ch.boxReceiptsFolderName || "Unsaid-Audit-Receipts",
  };
  const tmpMeta = path.join("/tmp", `unsaid-meta-${ch.id}.json`);
  fs.writeFileSync(tmpMeta, JSON.stringify(meta, null, 2));

  runSprite(["file", "push", "-s", s, "-p", path.join(AGENT_DIR, "package.json"), "/home/sprite/unsaid-agent/package.json"]);
  runSprite(["file", "push", "-s", s, "-p", path.join(AGENT_DIR, "server.mjs"), "/home/sprite/unsaid-agent/server.mjs"]);
  runSprite(["file", "push", "-s", s, "-p", tmpMeta, "/home/sprite/unsaid-data/character.json"]);
  fs.unlinkSync(tmpMeta);

  // Locate node binary inside Sprite
  const nodePath = runSprite(["exec", "-s", s, "--", "bash", "-lc", "which node"]);

  // Delete previous service if present, then recreate & verify
  runSprite(["exec", "-s", s, "--", "sprite-env", "services", "delete", "unsaid-agent"], { ignoreError: true });
  runSprite([
    "exec",
    "-s",
    s,
    "--",
    "sprite-env",
    "services",
    "create",
    "unsaid-agent",
    "--cmd",
    nodePath,
    "--args",
    "server.mjs",
    "--dir",
    "/home/sprite/unsaid-agent",
    "--http-port",
    "8080",
  ]);

  // Wait briefly and hit localhost:8080/health inside the Sprite
  const health = runSprite([
    "exec",
    "-s",
    s,
    "--",
    "bash",
    "-lc",
    "sleep 1 && curl -fsS http://127.0.0.1:8080/health",
  ]);
  const parsed = JSON.parse(health);
  console.log(
    `   ✓ Live! boxConnected=${parsed.connectors.boxConnected}, restrictedBox=${parsed.connectors.restrictedBoxCount}, llm=${parsed.connectors.llmConnector?.provider || "none"}, secretsInEnv=${parsed.runtime.secretsInEnv}`
  );
}

console.log("\nAll Sprites deployed and verified!");

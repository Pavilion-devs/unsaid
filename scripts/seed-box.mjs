#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "characters.json");
const SPRITE_BIN = process.env.SPRITE_BIN || path.join(process.env.HOME || "", ".local/bin/sprite");

const targetChar = process.argv[2] || null;
const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const characters = config.characters
  .slice(0, config.activeSpriteCap || config.characters.length)
  .filter((c) => !targetChar || c.id === targetChar);

for (const ch of characters) {
  console.log(`\n==> Seeding Box vault for ${ch.name} (${ch.spriteName})...`);
  const healthRaw = execFileSync(
    SPRITE_BIN,
    ["exec", "-s", ch.spriteName, "--", "curl", "-fsS", "http://127.0.0.1:8080/health"],
    { encoding: "utf8" }
  );
  const health = JSON.parse(healthRaw);
  if (!health.connectors?.boxConnected) {
    console.log(`   ⚠ Skipping ${ch.spriteName}: Box connector not connected yet.`);
    continue;
  }
  const docsDir = path.join(ROOT, ch.seedDocsDir);
  const files = fs.readdirSync(docsDir).filter((f) => !f.startsWith("."));
  for (const fileName of files) {
    const content = fs.readFileSync(path.join(docsDir, fileName), "utf8");
    const payload = JSON.stringify({ fileName, content });
    const respRaw = execFileSync(
      SPRITE_BIN,
      [
        "exec",
        "-s",
        ch.spriteName,
        "--",
        "curl",
        "-fsS",
        "-X",
        "POST",
        "http://127.0.0.1:8080/box/upload",
        "-H",
        "Content-Type: application/json",
        "-d",
        payload,
      ],
      { encoding: "utf8" }
    );
    const resp = JSON.parse(respRaw);
    console.log(
      `   ✓ Uploaded ${fileName} -> Box file ID ${resp.uploaded.id} (requestId: ${resp.uploaded.requestId})`
    );
  }
}

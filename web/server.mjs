import http from "node:http";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleApiRequest, getTransportMode } from "../lib/unsaid-core.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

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
  let safePath = pathname === "/" ? "/index.html" : pathname;
  if (safePath.endsWith("/")) safePath += "index.html";
  let resolved = path.resolve(PUBLIC_DIR, `.${safePath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  try {
    let stat = await fsp.stat(resolved);
    if (stat.isDirectory()) {
      resolved = path.join(resolved, "index.html");
      stat = await fsp.stat(resolved);
    }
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

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const pathname = urlObj.pathname;

  try {
    if (pathname.startsWith("/api/")) {
      const body = req.method === "POST" ? await readBody(req) : {};
      const result = await handleApiRequest(req.method || "GET", pathname, body);
      if (result) return sendJson(res, result.status, result.payload);
      return sendJson(res, 404, { ok: false, error: `Not found: ${req.method} ${pathname}` });
    }
    if (req.method === "GET") return serveStatic(res, pathname);
    return sendJson(res, 404, { ok: false, error: "Not found" });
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
  console.log(`[unsaid-web] Transport mode: ${getTransportMode()}`);
});

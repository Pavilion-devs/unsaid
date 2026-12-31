import { handleApiRequest } from "../lib/unsaid-core.mjs";

export default async function handler(req, res) {
  try {
    const urlObj = new URL(req.url, "http://localhost");
    const pathname = urlObj.pathname;
    let body = req.body;
    if (typeof body === "string" && body.trim()) {
      body = JSON.parse(body);
    } else if (!body || typeof body !== "object") {
      body = {};
    }

    const result = await handleApiRequest(req.method || "GET", pathname, body);
    if (!result) {
      res.status(404).json({ ok: false, error: `Not found: ${req.method} ${pathname}` });
      return;
    }

    res.setHeader("Cache-Control", "no-store");
    res.status(result.status).json(result.payload);
  } catch (err) {
    console.error("[unsaid-vercel-api error]", err);
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

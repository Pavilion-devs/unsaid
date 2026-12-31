// Thin API client for the existing Unsaid Neutral Planner backend.

async function request(method, url, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  }
  return data;
}

export const api = {
  getStatus: () => request("GET", "/api/status"),
  openVault: (characterId, customNote = "") =>
    request("POST", "/api/vault/open", { characterId, customNote }),
  proveCrossRead: (sourceCharacterId, targetCharacterId) =>
    request("POST", "/api/proof/cross-read", { sourceCharacterId, targetCharacterId }),
  runPlan: (playerCharacterId, confirmedConstraints, sourceFileNames) =>
    request("POST", "/api/plan/run", {
      playerCharacterId,
      confirmedConstraints,
      sourceFileNames,
    }),
  revealGame: (sessionId, revealToken, budgetGuess, scheduleGuess, reasonGuess) =>
    request("POST", "/api/game/reveal", {
      sessionId,
      revealToken,
      budgetGuess,
      scheduleGuess,
      reasonGuess,
    }),
  runBaseline: () => request("POST", "/api/baseline/run", {}),
};

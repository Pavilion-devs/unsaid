// API client for the Unsaid Neutral Planner backend with automatic Recorded-Replay fallback.
import { state } from "./state.js";

async function loadRecordedSnapshot() {
  if (state.recordedSnapshot) return state.recordedSnapshot;
  const res = await fetch("/recorded-run.json");
  if (!res.ok) throw new Error("Recorded replay file unavailable");
  const snap = await res.json();
  state.recordedSnapshot = snap;
  state.recordedAt = snap.recordedAt || null;
  return snap;
}

async function liveRequest(method, url, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || `Request failed (HTTP ${res.status})`);
    err.httpStatus = res.status;
    err.code = data.code || null;
    err.data = data;
    throw err;
  }
  return data;
}

export async function activateReplayMode() {
  const snap = await loadRecordedSnapshot();
  state.mode = "replay";
  state.sprites = snap.status?.sprites || [];
  state.scenarios = snap.status?.scenarios || [];
  state.transportMode = "recorded-replay";
  document.dispatchEvent(new CustomEvent("state-updated"));
  document.dispatchEvent(new CustomEvent("infra-updated"));
  return snap;
}

export const api = {
  loadRecordedSnapshot,

  async getStatus() {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return snap.status;
    }
    try {
      const data = await liveRequest("GET", "/api/status");
      const anyOnline = (data.sprites || []).some((s) => s.online);
      if (!anyOnline) {
        const snap = await activateReplayMode();
        return snap.status;
      }
      return data;
    } catch {
      const snap = await activateReplayMode();
      return snap.status;
    }
  },

  async openVault(characterId, customNote = "") {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return structuredClone(snap.vaults?.[characterId] || snap.vaults?.sam);
    }
    try {
      return await liveRequest("POST", "/api/vault/open", { characterId, customNote });
    } catch (err) {
      if (!customNote) {
        const snap = await activateReplayMode();
        return structuredClone(snap.vaults?.[characterId] || snap.vaults?.sam);
      }
      throw err;
    }
  },

  async proveCrossRead(sourceCharacterId, targetCharacterId) {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return structuredClone(snap.crossReadProof);
    }
    try {
      return await liveRequest("POST", "/api/proof/cross-read", {
        sourceCharacterId,
        targetCharacterId,
      });
    } catch {
      const snap = await activateReplayMode();
      return structuredClone(snap.crossReadProof);
    }
  },

  async proveDeleteGuardrail(characterId = "maya") {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return structuredClone(snap.deleteGuardrailProof);
    }
    try {
      return await liveRequest("POST", "/api/proof/delete-guardrail", { characterId });
    } catch {
      const snap = await activateReplayMode();
      return structuredClone(snap.deleteGuardrailProof);
    }
  },

  async runPlan(playerCharacterId, confirmedConstraints, sourceFileNames, outingId = null) {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return structuredClone(snap.planRun);
    }
    try {
      return await liveRequest("POST", "/api/plan/run", {
        playerCharacterId,
        confirmedConstraints,
        sourceFileNames,
        outingId,
      });
    } catch (err) {
      // Never swallow real 409/400 privacy policy rejections into replay fallback!
      if (err.httpStatus === 409 || err.httpStatus === 400) throw err;
      const snap = await activateReplayMode();
      return structuredClone(snap.planRun);
    }
  },

  async revealGame(sessionId, revealToken, budgetGuess, scheduleGuess, reasonGuess) {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      const budgetCorrect = (budgetGuess || "").toLowerCase() === "maya";
      const scheduleCorrect = (scheduleGuess || "").toLowerCase() === "dev";
      return {
        ...structuredClone(snap.reveal),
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
      };
    }
    return liveRequest("POST", "/api/game/reveal", {
      sessionId,
      revealToken,
      budgetGuess,
      scheduleGuess,
      reasonGuess,
    });
  },

  async runBaseline() {
    if (state.mode === "replay") {
      const snap = await loadRecordedSnapshot();
      return structuredClone(snap.baseline);
    }
    try {
      return await liveRequest("POST", "/api/baseline/run", {});
    } catch {
      const snap = await activateReplayMode();
      return structuredClone(snap.baseline);
    }
  },
};

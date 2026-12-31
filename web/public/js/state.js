// Shared client state across all Unsaid screens.

function makeOutingId() {
  return `outing-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const state = {
  mode: "live", // "live" | "replay"
  recordedSnapshot: null,
  recordedAt: null,
  loadingInfra: false,
  transportMode: "sprite-exec",
  sprites: [],
  scenarios: [],

  // Current outing ID (locked permanently on every Sprite once sealed — "One plan, once"!)
  outingId: makeOutingId(),
  rerunLockProof: null,

  // Player seat & private Box vault
  selectedCharId: "sam",
  customNoteText: "",
  vaultData: null,

  // Confirmed constraints in the Human Confirmation Gate
  draftConstraints: {
    max_budget_usd: null,
    blocked_days: [],
    max_travel_min: null,
    alcohol_free: false,
    dietary: [],
    step_free_access: false,
  },

  // Sealed session result (Wiretap packets + Published plan + Receipts + AI Observer)
  planResult: null,
  planWallMs: null,

  // Deduction Game guesses (unselected by default so answers are never spoiled!)
  guesses: {
    budgetGuess: null,
    scheduleGuess: null,
    reasonGuess: "No idea — pure guess",
  },
  revealResult: null,

  // Live 403 proofs (Cross-tenant isolation + Anti-delete guardrail)
  isolationSource: "dev",
  isolationTarget: "maya",
  isolationResult: null,
  deleteGuardrailResult: null,

  // Baseline Leak Lab (Normal Group-Chat AI)
  baselineResult: null,
  baselineWallMs: null,

  // Workspace view state
  workspaceDocTab: "vault", // "vault" | "plan" | "receipt"
  selectedInspectorItem: null,
  docZoom: 100,
};

export function resetRunForCharacter(charId) {
  state.outingId = makeOutingId();
  state.rerunLockProof = null;
  state.selectedCharId = charId;
  state.vaultData = null;
  state.planResult = null;
  state.revealResult = null;
  state.guesses = {
    budgetGuess: null,
    scheduleGuess: null,
    reasonGuess: "No idea — pure guess",
  };
  state.workspaceDocTab = "vault";
  state.selectedInspectorItem = { type: "gate" };
}

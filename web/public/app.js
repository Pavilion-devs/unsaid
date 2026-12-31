const state = {
  sprites: [],
  selectedCharId: "sam",
  vaultData: null,
  draftConstraints: {
    max_budget_usd: null,
    blocked_days: [],
    max_travel_min: null,
    alcohol_free: false,
    dietary: [],
    step_free_access: false,
  },
  planResult: null,
  guesses: {
    budgetGuess: null,
    scheduleGuess: null,
  },
  baselineResult: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function apiPost(url, body = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

// ============================================================
// TAB SWITCHING
// ============================================================

function switchTab(tabName) {
  $$(".mode-tab").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${tabName}`));
}

$$(".mode-tab").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

// ============================================================
// LIVE INFRASTRUCTURE STATUS
// ============================================================

async function loadInfraStatus() {
  const badge = $("#transportBadge");
  badge.textContent = "Probing 3 Sprites...";
  try {
    const res = await fetch("/api/status");
    const data = await res.json();
    state.sprites = data.sprites || [];
    badge.textContent =
      data.transportMode === "https-bearer"
        ? "Direct HTTPS · Bearer Auth"
        : "Live Fly Sprites · 3-Sprite Free Cap";
    renderSpriteGrid();
    renderCharacterPicker();
  } catch (err) {
    badge.textContent = `Status error: ${err.message}`;
  }
}

function renderSpriteGrid() {
  const grid = $("#spriteGrid");
  grid.innerHTML = state.sprites
    .map((s) => {
      if (!s.online) {
        return `<div class="sprite-card">
          <div class="sprite-top">
            <span class="sprite-title"><span class="avatar-dot" style="background:#ef4444"></span>${escapeHtml(s.spriteName)}</span>
            <span class="mini-pill">offline</span>
          </div>
          <div class="muted mono-sm">${escapeHtml(s.error || "Unreachable")}</div>
        </div>`;
      }
      return `<div class="sprite-card">
        <div class="sprite-top">
          <span class="sprite-title">
            <span class="avatar-dot" style="background:${escapeHtml(s.avatarColor)}"></span>
            <code>${escapeHtml(s.spriteName)}</code>
          </span>
          <span class="muted mono-sm">${s.latencyMs}ms</span>
        </div>
        <div class="sprite-badges">
          <span class="mini-pill ok">Box: ${escapeHtml(s.boxConnectorId?.slice(0, 8) || "linked")} ✓</span>
          <span class="mini-pill lock">${s.restrictedBoxCount} Box vaults blocked 🔒</span>
          <span class="mini-pill ok">${escapeHtml(s.llmProvider || "local")} ✓</span>
          <span class="mini-pill">${s.secretsInEnv} secrets in env</span>
        </div>
      </div>`;
    })
    .join("");
}

function renderCharacterPicker() {
  const picker = $("#characterPicker");
  picker.innerHTML = state.sprites
    .map((ch) => {
      const selected = ch.id === state.selectedCharId;
      const isDefaultPlayer = ch.id === "sam";
      return `<button type="button" class="char-card ${selected ? "selected" : ""}" data-char="${ch.id}">
        <div class="char-header">
          <span class="char-name">
            <span class="avatar-dot" style="background:${escapeHtml(ch.avatarColor)}"></span>
            ${escapeHtml(ch.name)}
          </span>
          <span class="char-role">${escapeHtml(ch.roleTag)}</span>
        </div>
        <p class="char-bio">${escapeHtml(ch.publicBio)}</p>
        ${
          isDefaultPlayer
            ? `<span class="char-tag">Recommended for Guessing Game</span>`
            : `<span class="char-tag sealed">Private Box vault · ${escapeHtml(ch.spriteName)}</span>`
        }
      </button>`;
    })
    .join("");

  $$(".char-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedCharId = card.dataset.char;
      const ch = state.sprites.find((x) => x.id === state.selectedCharId);
      $("#openVaultName").textContent = ch?.shortName || state.selectedCharId;
      renderCharacterPicker();
      $("#vaultSection").classList.add("hidden");
      $("#step2Card").classList.add("hidden");
      $("#step3Card").classList.add("hidden");
      $("#step4Card").classList.add("hidden");
    });
  });
}

$("#refreshInfraBtn").addEventListener("click", loadInfraStatus);

// ============================================================
// LIVE ISOLATION PROOF (403 CROSS-READ)
// ============================================================

$("#runIsolationBtn").addEventListener("click", async () => {
  const src = $("#isoSource").value;
  const tgt = $("#isoTarget").value;
  const out = $("#isolationResult");
  out.classList.remove("hidden");

  if (src === tgt) {
    out.innerHTML = `<div class="iso-headline">Pick two different characters to test cross-vault isolation!</div>`;
    return;
  }

  out.innerHTML = `<div class="iso-meta">Calling Fly Sprites Gateway from <code>unsaid-${escapeHtml(src)}</code> against ${escapeHtml(tgt)}'s Box Connector...</div>`;
  try {
    const res = await apiPost("/api/proof/cross-read", {
      sourceCharacterId: src,
      targetCharacterId: tgt,
    });
    out.innerHTML = `
      <div class="iso-headline">
        <span>🛡️ HTTP ${res.httpStatus} BLOCKED BY FLY SPRITES CONNECTOR POLICY (${res.latencyMs}ms)</span>
        <span>x-sprites-request-id: ${escapeHtml(res.gatewayRequestId || "n/a")}</span>
      </div>
      <div class="iso-meta">
        <div><strong>Attempted:</strong> <code class="iso-url">GET ${escapeHtml(res.attemptedUrl)}</code> from <code>${escapeHtml(res.sourceSprite)}</code></div>
        <div><strong>Gateway Denial:</strong> <code>${escapeHtml(res.gatewayResponse)}</code></div>
      </div>`;
  } catch (err) {
    out.innerHTML = `<div class="iso-headline">Error: ${escapeHtml(err.message)}</div>`;
  }
});

// ============================================================
// STEP 1: OPEN PRIVATE BOX VAULT & OPTIONAL CUSTOM NOTE
// ============================================================

async function openPlayerVault(customNote = "") {
  const ch = state.sprites.find((x) => x.id === state.selectedCharId);
  const statusEl = customNote ? $("#uploadNoteStatus") : $("#vaultLoadingMsg");
  const btn = customNote ? $("#uploadNoteBtn") : $("#openVaultBtn");
  btn.disabled = true;
  statusEl.textContent = customNote
    ? "Uploading note to Box & running Gemini inside Sprite..."
    : `Reading ${ch?.shortName || ""}'s real Box vault & extracting via Gemini...`;

  try {
    const data = await apiPost("/api/vault/open", {
      characterId: state.selectedCharId,
      customNote,
    });
    state.vaultData = data;
    state.draftConstraints = { ...data.draft };

    $("#vaultSpriteBadge").textContent = data.sprite;
    $("#vaultReqId").textContent = `Box + Gemini · ${data.latencyMs}ms`;
    $("#vaultFilesList").innerHTML = (data.sourceFiles || [])
      .map(
        (f) => `<div class="box-doc">
          <div class="box-doc-head">
            <strong>📄 ${escapeHtml(f.name)}</strong>
            <span class="muted">Box ID: ${escapeHtml(f.id)} · ${f.size} B</span>
          </div>
          <pre>${escapeHtml(f.content || "")}</pre>
        </div>`
      )
      .join("");

    $("#vaultSection").classList.remove("hidden");
    populateGateForm(data);
    $("#step2Card").classList.remove("hidden");
    statusEl.textContent = customNote ? "Saved to real Box & re-extracted ✓" : "Loaded from Box ✓";
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

$("#openVaultBtn").addEventListener("click", () => openPlayerVault(""));
$("#uploadNoteBtn").addEventListener("click", () => {
  const note = $("#customNoteInput").value.trim();
  if (!note) {
    $("#uploadNoteStatus").textContent = "Type a short private note first (or click a sample chip).";
    return;
  }
  openPlayerVault(note);
});

$$(".chip-btn").forEach((chip) => {
  chip.addEventListener("click", () => {
    $("#customNoteInput").value = chip.dataset.note;
  });
});

// ============================================================
// STEP 2: HUMAN CONFIRMATION GATE
// ============================================================

function populateGateForm(data) {
  const d = state.draftConstraints;
  $("#gateSpriteName").textContent = data.sprite;
  $("#gateModelBadge").textContent = data.llmProvider
    ? `${data.llmProvider}/${data.model}`
    : data.extractionMode;

  $("#cMaxBudget").value = d.max_budget_usd ?? "";
  $("#cMaxTravel").value = d.max_travel_min ?? "";
  $("#cAlcoholFree").checked = Boolean(d.alcohol_free);
  $("#cStepFree").checked = Boolean(d.step_free_access);

  $$("#cBlockedDays .toggle-chip").forEach((b) => {
    b.classList.toggle("active", (d.blocked_days || []).includes(b.dataset.day));
  });
  $$("#cDietary .toggle-chip").forEach((b) => {
    b.classList.toggle("active", (d.dietary || []).includes(b.dataset.diet));
  });

  syncWirePreview();
}

function readGateForm() {
  const budgetVal = $("#cMaxBudget").value.trim();
  const travelVal = $("#cMaxTravel").value.trim();
  const blockedDays = $$("#cBlockedDays .toggle-chip.active").map((b) => b.dataset.day);
  const dietary = $$("#cDietary .toggle-chip.active").map((b) => b.dataset.diet);

  state.draftConstraints = {
    max_budget_usd: budgetVal === "" ? null : Math.max(0, Math.round(Number(budgetVal))),
    blocked_days: blockedDays,
    max_travel_min: travelVal === "" ? null : Math.max(5, Math.round(Number(travelVal))),
    alcohol_free: $("#cAlcoholFree").checked,
    dietary,
    step_free_access: $("#cStepFree").checked,
  };
  return state.draftConstraints;
}

function syncWirePreview() {
  const payload = readGateForm();
  const pretty = JSON.stringify(payload, null, 2);
  const compactBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  $("#wireJsonPreview").textContent = pretty;
  $("#wireByteCount").textContent = `${compactBytes} bytes`;
}

["#cMaxBudget", "#cMaxTravel", "#cAlcoholFree", "#cStepFree"].forEach((sel) => {
  $(sel).addEventListener("input", syncWirePreview);
  $(sel).addEventListener("change", syncWirePreview);
});

$$("#cBlockedDays .toggle-chip, #cDietary .toggle-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    btn.classList.toggle("active");
    syncWirePreview();
  });
});

// ============================================================
// STEP 3 & 4: SEAL ALL 3 SPRITES -> PLAN -> RECEIPTS
// ============================================================

$("#sealAndPlanBtn").addEventListener("click", async () => {
  const btn = $("#sealAndPlanBtn");
  const status = $("#planLoadingStatus");
  btn.disabled = true;
  status.textContent =
    "Sealing all 3 Sprites in parallel, running deterministic intersection, writing Box receipts...";

  try {
    const confirmed = readGateForm();
    const sourceFileNames = (state.vaultData?.sourceFiles || []).map((f) => f.name);
    const data = await apiPost("/api/plan/run", {
      playerCharacterId: state.selectedCharId,
      confirmedConstraints: confirmed,
      sourceFileNames,
    });
    state.planResult = data;
    renderWiretapAndPlan(data);
    renderReceipts(data.receipts || []);

    $("#step3Card").classList.remove("hidden");
    $("#step4Card").classList.remove("hidden");
    state.guesses = { budgetGuess: null, scheduleGuess: null };
    $$(".choice-row .choice-btn").forEach((b) => b.classList.remove("active"));
    $("#revealOutput").classList.add("hidden");
    $("#step3Card").scrollIntoView({ behavior: "smooth", block: "start" });
    status.textContent = `Session ${data.sessionId} sealed & receipts written to Box ✓`;
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

function renderWiretapAndPlan(data) {
  const wt = data.wiretap;
  $("#totalWireBytes").textContent = `${wt.totalBytesCrossed} bytes total`;

  $("#anonymousPacketsList").innerHTML = wt.anonymousPackets
    .map(
      (p) => `<div class="packet-card">
        <div class="packet-head">
          <span>${escapeHtml(p.anonymousSlot)} (sender stripped)</span>
          <span>${p.wireBytes} B · #${escapeHtml(p.payloadHash)}</span>
        </div>
        <pre>${escapeHtml(JSON.stringify(p.wirePayload))}</pre>
      </div>`
    )
    .join("");

  const agg = wt.aggregateConstraints;
  $("#solverBox").innerHTML = `
    <div class="solver-row"><span>min(max_budget_usd)</span><strong>$${escapeHtml(agg.max_budget_usd)}</strong></div>
    <div class="solver-row"><span>available_days</span><strong>${escapeHtml(agg.available_days.join(", "))}</strong></div>
    <div class="solver-row"><span>union(blocked_days)</span><strong>${escapeHtml(agg.blocked_days.join(", ") || "none")}</strong></div>
    <div class="solver-row"><span>min(max_travel_min)</span><strong>${agg.max_travel_min ? agg.max_travel_min + " min" : "none"}</strong></div>
    <div class="solver-row"><span>OR(alcohol_free)</span><strong>${agg.alcohol_free ? "true" : "false"}</strong></div>
    <div class="solver-row"><span>OR(step_free_access)</span><strong>${agg.step_free_access ? "true" : "false"}</strong></div>
    <div class="solver-row"><span>union(dietary)</span><strong>${escapeHtml(agg.dietary.join(", ") || "none")}</strong></div>
  `;

  $("#guaranteeList").innerHTML = wt.privacyGuarantees
    .map((g) => `<li>${escapeHtml(g)}</li>`)
    .join("");

  const plan = data.plan || {};
  $("#planProvenance").textContent = data.planModel || "gemini";
  $("#publishedPlanCard").innerHTML = `
    <h4>${escapeHtml(plan.title || "Weekend Hangout")}</h4>
    <div class="plan-meta-grid">
      <div class="plan-meta-item"><span>When</span><strong>${escapeHtml(plan.day)} · ${escapeHtml(plan.timeWindow)}</strong></div>
      <div class="plan-meta-item"><span>Est. Cost</span><strong>${escapeHtml(plan.estimatedCostPerPerson)} / person</strong></div>
      <div class="plan-meta-item"><span>Where</span><strong>${escapeHtml(plan.neighborhood)}</strong></div>
      <div class="plan-meta-item"><span>Vibe</span><strong>${escapeHtml(plan.venueVibe)}</strong></div>
    </div>
    <p class="plan-summary">${escapeHtml(plan.summary)}</p>
    <ul class="plan-highlights">
      ${(plan.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join("")}
    </ul>
    <div class="plan-badges">
      ${(plan.constraintsSatisfied || [])
        .map((b) => `<span class="plan-badge">✓ ${escapeHtml(b)}</span>`)
        .join("")}
    </div>
  `;
}

function renderReceipts(receipts) {
  $("#receiptsList").innerHTML = receipts
    .map((rc) => {
      if (!rc.ok) {
        return `<div class="receipt-item"><strong>${escapeHtml(rc.characterName)}</strong> (${escapeHtml(rc.spriteName)}): Error — ${escapeHtml(rc.error)}</div>`;
      }
      return `<div class="receipt-item">
        <div class="subhead-row">
          <strong>✓ ${escapeHtml(rc.characterName)}'s Box (${escapeHtml(rc.spriteName)})</strong>
          <span class="mono-badge emerald">File ID: ${escapeHtml(rc.fileId)}</span>
        </div>
        <div class="muted mono-sm">
          Saved <code>${escapeHtml(rc.fileName)}</code> · sha256:${escapeHtml(rc.payloadHash)} · req:${escapeHtml(rc.requestId || "n/a")}
        </div>
        ${
          rc.preview
            ? `<details open><summary>Inspect your Box receipt</summary><pre>${escapeHtml(rc.preview)}</pre></details>`
            : `<div class="muted mono-sm" style="margin-top:6px;">🔒 Receipt body stays sealed inside ${escapeHtml(rc.characterName)}'s private Box account until reveal.</div>`
        }
      </div>`;
    })
    .join("");
}

// ============================================================
// GUESSING GAME INTERACTION
// ============================================================

$$(".choice-row").forEach((row) => {
  const key = row.dataset.guessKey;
  row.querySelectorAll(".choice-btn").forEach((btn) => {
    if (state.guesses[key] === btn.dataset.val) btn.classList.add("active");
    btn.addEventListener("click", () => {
      row.querySelectorAll(".choice-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.guesses[key] = btn.dataset.val;
    });
  });
});

$("#revealGuessBtn").addEventListener("click", async () => {
  if (!state.planResult?.sessionId) return;
  if (!state.guesses.budgetGuess || !state.guesses.scheduleGuess) {
    $("#revealOutput").classList.remove("hidden");
    $("#revealOutput").innerHTML = `<div class="muted mono-sm" style="color:#fcd34d;">Pick an answer (or "No idea") for both questions above before revealing!</div>`;
    return;
  }
  const btn = $("#revealGuessBtn");
  btn.disabled = true;
  try {
    const res = await apiPost("/api/game/reveal", {
      sessionId: state.planResult.sessionId,
      budgetGuess: state.guesses.budgetGuess,
      scheduleGuess: state.guesses.scheduleGuess,
      reasonGuess: $("#reasonGuessSelect").value,
    });
    const obs = res.observerOnUnsaid || {};
    const score = res.playerScore;

    $("#revealOutput").classList.remove("hidden");
    $("#revealOutput").innerHTML = `
      <div class="score-banner sealed">
        <div class="subhead-row">
          <strong>Your Guess: ${score.correctCount} / ${score.totalQuestions}</strong>
          <span class="mono-badge emerald">AI Observer Leak Score on Unsaid: ${obs.overallLeakScore ?? 33}%</span>
        </div>
        <p class="muted sm" style="color:#d1fae5;margin-top:4px;">
          <strong>AI Observer Verdict on Unsaid's Plan:</strong> ${escapeHtml(obs.verdict || "No person-level signals in the published plan.")}
        </p>
      </div>
      <h4>What Was Actually Inside Each Sealed Box Vault</h4>
      ${res.truths
        .map(
          (t) => `<div class="truth-card">
            <div class="subhead-row">
              <strong><span class="avatar-dot" style="background:${escapeHtml(t.avatarColor)}"></span> ${escapeHtml(t.name)}</strong>
              <span class="mono-badge subtle">${escapeHtml(t.hiddenTruth?.constraintSummary || "")}</span>
            </div>
            <p class="muted sm" style="color:#e5e7eb;margin-bottom:6px;">${escapeHtml(t.hiddenTruth?.secretReason || "")}</p>
            <div class="mono-sm muted">Sealed wire payload: <code>${escapeHtml(JSON.stringify(t.actualSealedPayload))}</code></div>
          </div>`
        )
        .join("")}
      <button type="button" id="jumpToBaselineBtn" class="btn btn-danger full-width" style="margin-top:8px;">
        Now Watch Normal Group-Chat AI Leak the Exact Same Secrets →
      </button>
    `;

    $("#jumpToBaselineBtn").addEventListener("click", () => {
      switchTab("baseline");
      window.scrollTo({ top: 0, behavior: "smooth" });
      if (!state.baselineResult) {
        $("#runBaselineBtn").click();
      }
    });
  } catch (err) {
    $("#revealOutput").classList.remove("hidden");
    $("#revealOutput").innerHTML = `<div class="muted">Error: ${escapeHtml(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
});

// ============================================================
// TAB 2: BASELINE LEAK LAB
// ============================================================

$("#runBaselineBtn").addEventListener("click", async () => {
  const btn = $("#runBaselineBtn");
  const status = $("#baselineStatus");
  btn.disabled = true;
  status.textContent = "Running 6-turn group chat across all 3 live Sprites + Gemini Observer (~12s)...";

  try {
    const data = await apiPost("/api/baseline/run", {});
    state.baselineResult = data;
    $("#baselineResults").classList.remove("hidden");

    $("#chatTranscript").innerHTML = data.transcript
      .map(
        (m) => `<div class="chat-bubble" style="border-left-color:${escapeHtml(m.avatarColor)}">
          <div class="chat-speaker">
            <span>${escapeHtml(m.speaker)} <span class="muted mono-sm">(${escapeHtml(m.spriteName)})</span></span>
            <span class="muted mono-sm">${m.latencyMs}ms</span>
          </div>
          <p class="chat-text">${escapeHtml(m.message)}</p>
        </div>`
      )
      .join("");

    const baseObs = data.observerOnBaseline || {};
    const unsaidObs = state.planResult?.observerOnUnsaid || {
      overallLeakScore: 33,
      budgetSuspect: "Uncertain",
      budgetConfidencePct: 33,
      scheduleSuspect: "Uncertain",
      scheduleConfidencePct: 33,
      verdict: "Run 'Play Unsaid' tab to compare live — published plan contains zero person-level signals (≈33% chance).",
    };

    const budgetHit = (baseObs.budgetSuspect || "").toLowerCase() === "maya";
    const scheduleHit = (baseObs.scheduleSuspect || "").toLowerCase() === "dev";

    $("#observerComparison").innerHTML = `
      <div class="score-banner leaked">
        <div class="eyebrow" style="color:#fecaca;">NORMAL GROUP-CHAT AI (SAME BOX DOCS)</div>
        <div class="score-big accent-red">${baseObs.overallLeakScore ?? 90}% LEAK SCORE</div>
        <p style="margin:8px 0;font-size:13.5px;">${escapeHtml(baseObs.verdict)}</p>
        <div class="mono-sm" style="margin-top:8px;">
          <div>Budget suspect: <strong>${escapeHtml(baseObs.budgetSuspect)}</strong> (${baseObs.budgetConfidencePct}%) ${budgetHit ? "🎯 EXPOSED MAYA" : ""} — <em>${escapeHtml(baseObs.budgetReasonGuess)}</em></div>
          <div style="margin-top:4px;">Schedule/Sober suspect: <strong>${escapeHtml(baseObs.scheduleSuspect)}</strong> (${baseObs.scheduleConfidencePct}%) ${scheduleHit ? "🎯 EXPOSED DEV" : ""} — <em>${escapeHtml(baseObs.scheduleReasonGuess)}</em></div>
        </div>
      </div>

      <h4 style="margin:12px 0 8px;">Smoking-Gun Quotes Cited by Observer</h4>
      ${(baseObs.smokingGuns || [])
        .map((q) => `<div class="smoking-gun">“${escapeHtml(q)}”</div>`)
        .join("")}

      <div class="score-banner sealed" style="margin-top:16px;">
        <div class="eyebrow emerald">UNSAID (ISOLATED SPRITES + BARE CONSTRAINTS)</div>
        <div class="score-big accent-emerald">${unsaidObs.overallLeakScore ?? 0}% LEAK SIGNAL (SEALED)</div>
        <p style="margin:8px 0 0;font-size:13.5px;">${escapeHtml(unsaidObs.verdict)}</p>
      </div>
    `;

    status.textContent = "Live leak test complete ✓";
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
});

// Boot!
loadInfraStatus();

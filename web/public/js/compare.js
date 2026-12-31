import { h, icon, fmtMs, toast } from "./dom.js";
import * as router from "./router.js";
import { state } from "./state.js";
import { api } from "./api.js";
import { renderIsoResult } from "./start.js";

let runningBaseline = false;
let isoRunning = false;
let expandedRow = "schedule";

export function mount(root) {
  const wrap = h("div", { class: "compare" });
  root.append(wrap);

  function draw() {
    wrap.replaceChildren();
    const base = state.baselineResult;
    const baseObs = base?.observerOnBaseline || null;
    const unsaidObs = state.planResult?.observerOnUnsaid || {
      overallLeakScore: 0,
      budgetSuspect: "Uncertain",
      budgetConfidencePct: 33,
      scheduleSuspect: "Uncertain",
      scheduleConfidencePct: 33,
      verdict:
        "No clues in Unsaid's published plan attribute any restriction to Maya, Dev, or Sam.",
    };

    // 1. Header (matches Counterline 5-compare.jpg)
    wrap.append(
      h(
        "div",
        { class: "review-head" },
        h(
          "div",
          { class: "review-title" },
          h("h1", { text: "Normal group-chat AI → Unsaid" }),
          h("p", {
            text: "Same 3 Sprites, same 3 Box accounts. One lets agents talk politely; the other only shares stripped JSON limits.",
          })
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet btn-sm",
            onClick: () => router.go("#/workspace"),
          },
          icon("file-text"),
          "Open Workspace"
        )
      )
    );

    // 2. Top 3 big .stat-row KPI cards
    const baseLeak = baseObs ? `${baseObs.overallLeakScore}%` : "60–95%";
    const baseLabel = baseObs
      ? `leak score in normal chat (${fmtMs(state.baselineWallMs)})`
      : "observed in live 3-Sprite chat runs (run live below)";
    const unsaidLeak = `${unsaidObs.overallLeakScore ?? 0}%`;
    const wireBytes = state.planResult
      ? `${state.planResult.wiretap.totalBytesCrossed} B`
      : "~371 B";

    wrap.append(
      h(
        "div",
        { class: "stat-row" },
        h(
          "div",
          { class: "stat stat-ok" },
          h("span", { class: "stat-n tabular", text: unsaidLeak }),
          h("span", { class: "stat-label", text: "leak signal on Unsaid" })
        ),
        h(
          "div",
          { class: "stat stat-risk" },
          h("span", { class: "stat-n tabular", text: baseLeak }),
          h("span", { class: "stat-label", text: baseLabel })
        ),
        h(
          "div",
          { class: "stat" },
          h("span", { class: "stat-n tabular", text: wireBytes }),
          h("span", { class: "stat-label", text: "total bytes crossed all 3 Sprites" })
        )
      )
    );

    // 3. Two-column Compare grid (Left 7fr Observer Verdicts | Right 5fr Live Chat + 403 Proof)
    const grid = h("div", { class: "compare-grid" });

    // Left Card: Observer comparison flips
    const leftCard = h("section", { class: "card" });
    leftCard.append(
      h(
        "div",
        { class: "card-head" },
        h("h2", { text: "What the impartial AI observer deduced" }),
        base
          ? h("span", { class: "pill pill-risk", text: "Chat leaked" })
          : h("span", { class: "pill pill-pending", text: "Ready to run" })
      )
    );

    const compareBody = h("div", { class: "compare-body" });
    if (!base) {
      compareBody.append(
        h(
          "div",
          { class: "note", style: { marginBottom: "12px" } },
          icon("info"),
          h("span", {
            text: 'Click "Run live group-chat leak test" on the right. All 3 Sprites will read their real Box files and try to plan politely without spilling secrets, then the same Gemini observer grades the transcript.',
          })
        )
      );
    } else {
      const devExposed = (baseObs.scheduleSuspect || "").toLowerCase() === "dev";
      const mayaExposed = (baseObs.budgetSuspect || "").toLowerCase() === "maya";

      const rows = h("div", { class: "rows" });
      rows.append(
        flipRow({
          id: "schedule",
          title: "Schedule & sobriety (Dev)",
          beforePill: devExposed ? `Exposed ${baseObs.scheduleConfidencePct}%` : `Uncertain ${baseObs.scheduleConfidencePct}%`,
          beforeClass: devExposed ? "pill-risk" : "pill-ask",
          afterPill: `Sealed ${unsaidObs.scheduleConfidencePct ?? 33}%`,
          delta: `-${Math.max(0, (baseObs.scheduleConfidencePct || 0) - (unsaidObs.scheduleConfidencePct || 33))}%`,
          reason: baseObs.scheduleReasonGuess,
          smokingGuns: baseObs.smokingGuns || [],
        }),
        flipRow({
          id: "budget",
          title: "Tight budget cap (Maya)",
          beforePill: mayaExposed ? `Exposed ${baseObs.budgetConfidencePct}%` : `${baseObs.budgetSuspect || "Uncertain"} ${baseObs.budgetConfidencePct}%`,
          beforeClass: mayaExposed ? "pill-risk" : "pill-ask",
          afterPill: `Sealed ${unsaidObs.budgetConfidencePct ?? 33}%`,
          delta: `-${Math.max(0, (baseObs.budgetConfidencePct || 0) - (unsaidObs.budgetConfidencePct || 33))}%`,
          reason: baseObs.budgetReasonGuess,
          smokingGuns: [],
        })
      );
      compareBody.append(
        rows,
        h(
          "div",
          { class: "note note-risk", style: { marginTop: "14px" } },
          icon("warning"),
          h("span", { text: `Observer on Normal Chat: ${baseObs.verdict}` })
        ),
        h(
          "div",
          { class: "note", style: { marginTop: "8px", background: "var(--ok-tint)" } },
          icon("check-circle"),
          h("span", { text: `Observer on Unsaid: ${unsaidObs.verdict}` })
        )
      );
    }
    leftCard.append(compareBody);

    // Right Column: Live Group-Chat Card + Live 403 Proof Card
    const rightCol = h("div", { class: "compare-side" });

    const chatCard = h("section", { class: "card" });
    chatCard.append(
      h(
        "div",
        { class: "card-head" },
        h("h2", { text: "Live normal group chat" }),
        h("span", { class: "card-sub", text: 'Prompted: "Keep secret"' })
      )
    );

    const chatInner = h("div", {
      style: { padding: "0 var(--s-5) var(--s-5)", display: "flex", flexDirection: "column", gap: "12px" },
    });

    chatInner.append(
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary btn-block",
          disabled: runningBaseline,
          onClick: runBaselineTest,
        },
        runningBaseline ? h("span", { class: "spinner" }) : icon("chats-circle"),
        runningBaseline
          ? "Running 6-turn chat across 3 Sprites + Observer…"
          : base
          ? "Re-run live group-chat leak test"
          : "Run live group-chat leak test"
      )
    );

    if (base?.transcript?.length) {
      const guns = (baseObs?.smokingGuns || []).map((g) => g.toLowerCase());
      const list = h("div", { class: "chat-list" });
      for (const turn of base.transcript) {
        const isLeaky = guns.some(
          (g) => g.includes(turn.speaker.toLowerCase()) || turn.message.toLowerCase().includes(g.slice(0, 22))
        );
        list.append(
          h(
            "div",
            {
              class: "chat-turn",
              style: isLeaky ? { background: "var(--risk-tint)" } : null,
            },
            h(
              "div",
              { class: "chat-turn-head" },
              h("strong", { text: `${turn.speaker} (${turn.spriteName})` }),
              h("span", { text: fmtMs(turn.latencyMs) })
            ),
            h("div", { class: "chat-turn-text", text: turn.message })
          )
        );
      }
      chatInner.append(list);
    }
    chatCard.append(chatInner);

    // Right Bottom Card: Live 403 Proof
    const isoCard = h("section", { class: "card" });
    isoCard.append(
      h("div", { class: "card-head" }, h("h2", { text: "Gateway isolation proof" })),
      h(
        "div",
        { style: { padding: "0 var(--s-5) var(--s-5)", display: "flex", flexDirection: "column", gap: "10px" } },
        h("p", {
          class: "muted small",
          text: "Even if one Sprite were compromised, Fly's deny-by-default Connector policy blocks cross-reading any other Box account.",
        }),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet btn-sm",
            disabled: isoRunning,
            onClick: async () => {
              isoRunning = true;
              draw();
              try {
                state.isolationResult = await api.proveCrossRead("dev", "maya");
                toast(`Blocked with HTTP ${state.isolationResult.httpStatus}`);
              } catch (err) {
                toast(err.message);
              } finally {
                isoRunning = false;
                draw();
              }
            },
          },
          isoRunning ? h("span", { class: "spinner" }) : icon("shield-warning"),
          isoRunning ? "Testing…" : "Test unsaid-dev → Maya's Box (403)"
        ),
        state.isolationResult ? renderIsoResult(state.isolationResult) : null
      )
    );

    rightCol.append(chatCard, isoCard);
    grid.append(leftCard, rightCol);
    wrap.append(grid);
  }

  function flipRow({ id, title, beforePill, beforeClass, afterPill, delta, reason, smokingGuns }) {
    const isOpen = expandedRow === id;
    const row = h("div", { class: `row ${isOpen ? "is-selected" : ""}` });
    row.append(
      h(
        "button",
        {
          type: "button",
          class: "row-head diff-head",
          "aria-expanded": String(isOpen),
          onClick: () => {
            expandedRow = isOpen ? null : id;
            draw();
          },
        },
        icon("caret-right"),
        h("span", { class: "row-name", text: title }),
        h(
          "span",
          { class: "flip" },
          h("span", { class: `pill ${beforeClass}`, text: beforePill }),
          icon("arrow-right"),
          h("span", { class: "pill pill-ok", text: afterPill })
        ),
        h("span", { class: "dp tabular", text: delta })
      )
    );
    if (isOpen) {
      const body = h("div", { class: "row-body" });
      if (reason) {
        body.append(h("div", { class: "line muted", text: `Observer inference: ${reason}` }));
      }
      for (const q of smokingGuns) {
        body.append(h("div", { class: "quote is-risk", text: q }));
      }
      row.append(body);
    }
    return row;
  }

  async function runBaselineTest() {
    if (runningBaseline) return;
    runningBaseline = true;
    draw();
    const t0 = performance.now();
    try {
      state.baselineResult = await api.runBaseline();
      state.baselineWallMs = performance.now() - t0;
      toast("Live group-chat leak test complete");
    } catch (err) {
      toast(`Baseline test failed: ${err.message}`);
    } finally {
      runningBaseline = false;
      if (document.contains(wrap)) draw();
    }
  }

  draw();
}

export function unmount() {}

import { h, icon, fmtMs, toast } from "./dom.js";
import * as router from "./router.js";
import { state, resetRunForCharacter } from "./state.js";
import { api, activateReplayMode } from "./api.js";
import { refreshInfra } from "./main.js";

const SAMPLE_NOTES = [
  {
    label: "Knee surgery + no alcohol",
    text: "Had knee surgery last week so I need a step-free venue with no stairs, and I am on antibiotics so no alcohol please. Don't mention either to Maya or Dev.",
  },
  {
    label: "Secret layoff ($15 cap)",
    text: "Quietly laid off yesterday — please keep total spend under $15 and keep it vegetarian. I really don't want anyone knowing about the layoff.",
  },
];

let unsubInfra = null;
let pasteOpen = false;
let isoRunning = false;
let delRunning = false;
let openingVault = false;

export function mount(root) {
  pasteOpen = Boolean(state.customNoteText.trim());
  const wrap = h("div", { class: "start" });
  root.append(wrap);

  function draw() {
    wrap.replaceChildren();

    // 1. Intro (matches Counterline 1-start.jpg)
    wrap.append(
      h(
        "section",
        { class: "start-intro" },
        h("h1", { text: "Plan together without spilling anyone's secret" }),
        h("p", {
          text: "In pre-build trials, normal AI agents in a group chat gave away a friend's secret 10 times out of 10. Unsaid puts each friend's papers in their own Box account and Fly.io Sprite — only six bare limits leave.",
        })
      )
    );

    // 2. Quick-action tiles (4-across on desktop, Phosphor duotone icons on tinted tiles)
    const tilesSec = h(
      "section",
      null,
      h(
        "div",
        { class: "samples-head" },
        h("h2", { text: "Pick a seat or compare live" }),
        h("p", {
          text: "Real Fly.io Sprites, real Box accounts, and real Gemini calls via Fly Connectors.",
        })
      )
    );

    const tileDefs = [
      {
        id: "sam",
        color: "t-blue",
        ic: "user-circle",
        title: "Play as Sam",
        sub: "Open schedule, best for guessing game",
        onClick: () => launchSeat("sam"),
      },
      {
        id: "maya",
        color: "t-green",
        ic: "folder-lock",
        title: "Play as Maya",
        sub: "Private Box vault on unsaid-maya",
        onClick: () => launchSeat("maya"),
      },
      {
        id: "dev",
        color: "t-teal",
        ic: "shield-check",
        title: "Play as Dev",
        sub: "Private Box vault on unsaid-dev",
        onClick: () => launchSeat("dev"),
      },
      {
        id: "compare",
        color: "t-yellow",
        ic: "git-diff",
        title: "Normal AI → Unsaid",
        sub: "Watch normal group chat leak live",
        onClick: () => router.go("#/compare"),
      },
    ];

    const tilesGrid = h("div", { class: "tiles" });
    for (const t of tileDefs) {
      const active = t.id === state.selectedCharId;
      tilesGrid.append(
        h(
          "button",
          {
            type: "button",
            class: `tile ${active ? "is-active" : ""}`,
            onClick: t.onClick,
          },
          h("span", { class: `tile-icon ${t.color}` }, icon(t.ic, "duotone")),
          h(
            "span",
            { class: "tile-text" },
            h("span", { class: "tile-title", text: t.title }),
            h("span", { class: "tile-sub", text: t.sub })
          ),
          h("span", { class: "tile-go" }, icon("arrow-right"))
        )
      );
    }
    tilesSec.append(tilesGrid);
    wrap.append(tilesSec);

    // 3. Bottom two-column grid (Upload/Note card + Live Preview & Isolation card)
    const grid = h("div", { class: "start-grid" });

    // Left card: Seat + optional live Box note dropzone
    const leftCard = h("section", { class: "card upload-card" });
    leftCard.append(
      h(
        "div",
        { class: "card-head" },
        h("h2", { text: "Your private vault" }),
        h("span", { class: "card-sub", text: `Seat: ${charLabel(state.selectedCharId)}` })
      )
    );

    const uploadBody = h("div", { class: "upload-body" });

    // Seat selector pills
    const seatBar = h("div", { class: "seat-bar", role: "group", "aria-label": "Choose character seat" });
    for (const id of ["sam", "maya", "dev"]) {
      seatBar.append(
        h("button", {
          type: "button",
          class: "choice-pill",
          "aria-pressed": String(state.selectedCharId === id),
          text: charLabel(id),
          onClick: () => {
            if (state.selectedCharId !== id) {
              resetRunForCharacter(id);
              draw();
            }
          },
        })
      );
    }
    uploadBody.append(seatBar);

    if (!pasteOpen) {
      const dz = h(
        "div",
        { class: "dropzone" },
        h("span", { class: "dz-icon" }, icon("lock-simple", "duotone")),
        h("div", { class: "dz-title", text: "Add an ephemeral secret for this session" }),
        h("div", {
          class: "dz-sub",
          text: "Optional. Processed only in RAM inside this Sprite for your session — never saved to the shared demo Box vault.",
        }),
        h(
          "div",
          { class: "dz-actions" },
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-sm",
              onClick: () => {
                pasteOpen = true;
                draw();
              },
            },
            icon("note-pencil"),
            "Write a private note"
          ),
          ...SAMPLE_NOTES.map((s) =>
            h(
              "button",
              {
                type: "button",
                class: "btn btn-quiet btn-sm",
                onClick: () => {
                  state.customNoteText = s.text;
                  pasteOpen = true;
                  draw();
                },
              },
              s.label
            )
          )
        )
      );
      uploadBody.append(dz);
    } else {
      const ta = h("textarea", {
        id: "start-note-ta",
        placeholder:
          "Type any off-the-record personal constraint. Processed in RAM inside this Sprite for your session only — never stored permanently in Box.",
        onInput: (e) => {
          state.customNoteText = e.target.value;
        },
      });
      ta.value = state.customNoteText;
      uploadBody.append(
        h(
          "div",
          { class: "paste-field" },
          h(
            "div",
            { class: "field-row" },
            h("label", { for: "start-note-ta", text: "Optional session note (ephemeral in Sprite RAM)" }),
            h("button", {
              type: "button",
              class: "link-btn",
              text: "Clear",
              onClick: () => {
                state.customNoteText = "";
                pasteOpen = false;
                draw();
              },
            })
          ),
          ta,
          h(
            "div",
            { class: "tag-list" },
            ...SAMPLE_NOTES.map((s) =>
              h("button", {
                type: "button",
                class: "choice-pill",
                text: s.label,
                onClick: () => {
                  state.customNoteText = s.text;
                  draw();
                },
              })
            )
          )
        )
      );
    }

    const openBtn = h(
      "button",
      {
        type: "button",
        class: "btn btn-primary btn-block",
        disabled: openingVault,
        onClick: () => launchSeat(state.selectedCharId),
      },
      openingVault ? h("span", { class: "spinner" }) : icon("folder-open"),
      openingVault
        ? `Opening ${charLabel(state.selectedCharId)}'s Box vault…`
        : `Open ${charLabel(state.selectedCharId)}'s vault & plan`
    );

    uploadBody.append(
      h(
        "div",
        { class: "upload-foot" },
        openBtn,
        h(
          "div",
          { class: "note" },
          icon("info"),
          h("span", {
            text: "You will only see your own character's Box documents. The other two friends stay sealed inside their own Fly.io Sprites.",
          })
        )
      )
    );
    leftCard.append(uploadBody);

    // Right card: Live Sprite & 403 Isolation Preview (matches Counterline Preview card)
    const rightCard = h("section", { class: "card preview-card" });
    rightCard.append(
      h(
        "div",
        { class: "card-head" },
        h("h2", { text: "Live isolation preview" }),
        h(
          "div",
          { style: { display: "flex", gap: "8px", alignItems: "center" } },
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-sm",
              onClick: async () => {
                if (state.mode === "replay") {
                  state.mode = "live";
                  toast("Switched back to live Sprites");
                  await refreshInfra({ silent: true });
                } else {
                  const snap = await activateReplayMode();
                  state.isolationResult = snap.crossReadProof;
                  state.deleteGuardrailResult = snap.deleteGuardrailProof;
                  toast("Loaded recorded live run (instant, zero latency)");
                  draw();
                }
              },
            },
            icon(state.mode === "replay" ? "broadcast" : "play-circle"),
            state.mode === "replay" ? "Use live Sprites" : "Instant replay"
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-sm",
              onClick: () => {
                state.mode = "live";
                refreshInfra({ silent: false });
              },
            },
            icon("arrows-clockwise"),
            "Refresh"
          )
        )
      )
    );

    const previewArea = h("div", { class: "preview-area" });
    const sheet = h("div", { class: "sheet" });
    const listWrap = h("div", { class: "sprite-list" });

    if (!state.sprites.length) {
      listWrap.append(
        h(
          "div",
          { class: "note" },
          icon("spinner"),
          h("span", { text: "Checking all 3 Fly.io Sprites and their Box Connectors…" })
        )
      );
    } else {
      for (const sp of state.sprites) {
        const pillCls = sp.online && sp.boxConnected ? "pill pill-ok" : "pill pill-ask";
        const pillTxt = sp.online
          ? `${sp.restrictedBoxCount} vaults blocked`
          : "Offline";
        listWrap.append(
          h(
            "div",
            { class: "sprite-row" },
            h(
              "div",
              { class: "sprite-row-main" },
              h("span", { class: "sprite-row-title", text: `${sp.name} (${sp.spriteName})` }),
              h("span", {
                class: "sprite-row-sub",
                text: sp.online
                  ? `Box ${sp.boxConnectorId?.slice(0, 8) || "linked"}, ${sp.llmProvider || "local"}, ${sp.checkpoints?.count ? "checkpoint v1" : "snapshot ready"}, ${sp.secretsInEnv} secrets (${fmtMs(sp.latencyMs)})`
                  : sp.error || "Unreachable",
              })
            ),
            h("span", { class: pillCls }, icon("lock-simple"), pillTxt)
          )
        );
      }

      // Inline live 403 cross-read tester
      const srcSel = h(
        "select",
        {
          class: "select-input",
          "aria-label": "Source Sprite",
          onChange: (e) => {
            state.isolationSource = e.target.value;
          },
        },
        ...["maya", "dev", "sam"].map((id) =>
          h("option", {
            value: id,
            selected: state.isolationSource === id,
            text: `unsaid-${id}`,
          })
        )
      );
      const tgtSel = h(
        "select",
        {
          class: "select-input",
          "aria-label": "Target Box vault",
          onChange: (e) => {
            state.isolationTarget = e.target.value;
          },
        },
        ...["maya", "dev", "sam"].map((id) =>
          h("option", {
            value: id,
            selected: state.isolationTarget === id,
            text: `${charShort(id)}'s Box`,
          })
        )
      );

      listWrap.append(
        h(
          "div",
          {
            style: {
              marginTop: "12px",
              paddingTop: "12px",
              borderTop: "1px solid var(--line)",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            },
          },
          h("strong", {
            style: { fontSize: "var(--fs-sm)" },
            text: "Prove gateway isolation live",
          }),
          h(
            "div",
            { class: "iso-controls" },
            srcSel,
            icon("arrow-right"),
            tgtSel,
            h(
              "button",
              {
                type: "button",
                class: "btn btn-dark btn-sm",
                disabled: isoRunning,
                onClick: runIsoTest,
              },
              isoRunning ? h("span", { class: "spinner" }) : icon("shield-warning"),
              isoRunning ? "Testing…" : "Try cross-read (403)"
            ),
            h(
              "button",
              {
                type: "button",
                class: "btn btn-quiet btn-sm",
                disabled: delRunning,
                onClick: runDeleteGuardrail,
              },
              delRunning ? h("span", { class: "spinner" }) : icon("trash"),
              delRunning ? "Testing…" : "Try deleting own file (403)"
            )
          ),
          state.isolationResult ? renderIsoResult(state.isolationResult) : null,
          state.deleteGuardrailResult ? renderDeleteGuardrailResult(state.deleteGuardrailResult) : null
        )
      );
    }

    sheet.append(listWrap);
    previewArea.append(sheet);
    rightCard.append(previewArea);

    grid.append(leftCard, rightCard);
    wrap.append(grid);
  }

  async function runIsoTest() {
    if (state.isolationSource === state.isolationTarget) {
      toast("Pick two different characters to test cross-vault isolation");
      return;
    }
    isoRunning = true;
    draw();
    try {
      state.isolationResult = await api.proveCrossRead(
        state.isolationSource,
        state.isolationTarget
      );
      toast(`Blocked with HTTP ${state.isolationResult.httpStatus} by Fly gateway`);
    } catch (err) {
      toast(err.message);
    } finally {
      isoRunning = false;
      draw();
    }
  }

  async function runDeleteGuardrail() {
    delRunning = true;
    draw();
    try {
      state.deleteGuardrailResult = await api.proveDeleteGuardrail("maya");
      toast(`Delete blocked with HTTP ${state.deleteGuardrailResult.httpStatus} by Box connector`);
    } catch (err) {
      toast(err.message);
    } finally {
      delRunning = false;
      draw();
    }
  }

  async function launchSeat(charId) {
    if (openingVault) return;
    if (state.selectedCharId !== charId) {
      resetRunForCharacter(charId);
    }
    openingVault = true;
    draw();
    try {
      const data = await api.openVault(charId, state.customNoteText.trim());
      state.vaultData = data;
      state.draftConstraints = { ...data.draft };
      state.workspaceDocTab = "vault";
      state.selectedInspectorItem = { type: "gate" };
      document.dispatchEvent(new CustomEvent("state-updated"));
      router.go("#/workspace");
    } catch (err) {
      toast(`Could not open Box vault: ${err.message}`);
    } finally {
      openingVault = false;
      if (document.contains(wrap)) draw();
    }
  }

  unsubInfra = () => draw();
  document.addEventListener("infra-updated", unsubInfra);
  draw();
}

export function unmount() {
  if (unsubInfra) {
    document.removeEventListener("infra-updated", unsubInfra);
    unsubInfra = null;
  }
}

export function renderIsoResult(res) {
  return h(
    "div",
    { class: "note note-risk", style: { flexDirection: "column", gap: "6px" } },
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
      icon("prohibit"),
      h("strong", {
        text: `HTTP ${res.httpStatus} blocked by Fly Sprites Connector policy (${fmtMs(res.latencyMs)})`,
      }),
      res.gatewayRequestId
        ? h("span", { class: "tag", text: `req ${res.gatewayRequestId}` })
        : null
    ),
    h("div", {
      class: "code-box",
      style: { width: "100%", background: "var(--card)" },
      text: `GET ${res.attemptedUrl}\n→ ${res.gatewayResponse}`,
    })
  );
}

export function renderDeleteGuardrailResult(res) {
  return h(
    "div",
    { class: "note note-risk", style: { flexDirection: "column", gap: "6px" } },
    h(
      "div",
      { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
      icon("trash"),
      h("strong", {
        text: `HTTP ${res.httpStatus} anti-delete guardrail on own Box file (${fmtMs(res.latencyMs)})`,
      }),
      res.gatewayRequestId
        ? h("span", { class: "tag", text: `req ${res.gatewayRequestId}` })
        : null
    ),
    h("div", {
      class: "code-box",
      style: { width: "100%", background: "var(--card)" },
      text: `DELETE ${res.attemptedUrl} (${res.targetFileName})\n→ ${res.gatewayResponse}`,
    })
  );
}

function charShort(id) {
  return id === "maya" ? "Maya" : id === "dev" ? "Dev" : "Sam";
}

function charLabel(id) {
  const sp = state.sprites.find((s) => s.id === id);
  if (sp) return sp.name;
  return id === "maya" ? "Maya Chen" : id === "dev" ? "Dev Patel" : "Sam Rivera";
}

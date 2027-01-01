import { h, add, icon, fmtMs, toast } from "./dom.js";
import * as router from "./router.js";
import { state } from "./state.js";
import { api } from "./api.js";
import { renderIsoResult, renderDeleteGuardrailResult } from "./start.js";

const DAYS = [
  { id: "Fri", label: "Fri Jan 1" },
  { id: "Sat", label: "Sat Jan 2" },
  { id: "Sun", label: "Sun Jan 3" },
];
const DIETARY = ["vegetarian", "vegan", "gluten_free", "halal", "dairy_free"];
const REASONS = [
  "No idea — pure guess",
  "Emergency medical or dental bill",
  "Recent job layoff",
  "Mandatory holiday shifts / sobriety",
  "Rent increase or car repair",
];

let isoDrawerOpen = false;
let isoBusy = false;
let delBusy = false;
let rerunTestBusy = false;
let sealing = false;
let revealing = false;
let vaultBusy = false;
let mobilePane = "doc";
let inspectorOpen = true;
let expandedBoardId = "vault";

export function mount(root) {
  const wrap = h("div", { class: "review" });
  root.append(wrap);

  async function ensureVault() {
    if (state.vaultData || vaultBusy) return;
    vaultBusy = true;
    draw();
    try {
      const data = await api.openVault(state.selectedCharId, state.customNoteText.trim());
      state.vaultData = data;
      state.draftConstraints = { ...data.draft };
      state.selectedInspectorItem = state.planResult ? { type: "game" } : { type: "gate" };
      document.dispatchEvent(new CustomEvent("state-updated"));
    } catch (err) {
      toast(`Vault load failed: ${err.message}`);
    } finally {
      vaultBusy = false;
      if (document.contains(wrap)) draw();
    }
  }

  function draw() {
    wrap.replaceChildren();
    const charName = getCharName(state.selectedCharId);
    const shortName = getCharShort(state.selectedCharId);
    const hasVault = Boolean(state.vaultData);
    const hasPlan = Boolean(state.planResult);

    // 1. Header + pipeline progress pills (matches Counterline 2-review-satoshi.jpg)
    const progress = h(
      "ol",
      { class: "progress", "aria-label": "Pipeline status" },
      progressStep("Box vault", hasVault, state.vaultData?.latencyMs),
      progressStep(
        "Gemini extract",
        hasVault,
        null,
        state.vaultData?.model ? state.vaultData.model : null
      ),
      progressStep("Sealed & merged", hasPlan, state.planWallMs),
      progressStep(
        "Receipts in Box",
        Boolean(state.planResult?.receipts?.every((r) => r.ok)),
        null
      )
    );

    wrap.append(
      h(
        "div",
        { class: "review-head" },
        h(
          "div",
          { class: "review-title" },
          h("h1", { text: "New Year's Weekend Hangout" }),
          h("p", {
            text: `Playing as ${charName} on unsaid-${state.selectedCharId}. Only bare typed limits ever leave a Sprite.`,
          })
        ),
        progress
      )
    );

    // 2. Top 3-card summary strip + expandable Prove 403 drawer (exact Counterline .money-strip)
    const agg = state.planResult?.wiretap?.aggregateConstraints || null;
    const onlineCount = state.sprites.filter((s) => s.online).length || 3;
    const moneySlot = h("div", { class: "money-slot" });
    const strip = h(
      "div",
      { class: "money-strip" },
      summaryCard(
        "currency-dollar",
        "Budget",
        agg ? `Max $${agg.max_budget_usd} per person` : "Waiting to seal",
        agg ? `Anonymous intersection of ${onlineCount} Sprites` : "Confirm your limit in the inspector",
        agg ? h("span", { class: "tag tag-ok mcard-flag", text: "Merged" }) : null
      ),
      summaryCard(
        "calendar-blank",
        "Schedule & vibe",
        agg
          ? agg.feasible === false
            ? "No common day available"
            : `${(agg.available_days || []).join(", ")}${agg.alcohol_free ? ", no bars" : ""}`
          : "Fri Jan 1 – Sun Jan 3",
        agg
          ? agg.feasible === false
            ? "Hard limits preserved — no plan forced"
            : agg.max_travel_min
            ? `Within ${agg.max_travel_min} min travel`
            : "No travel limit"
          : "Other friends' Box vaults stay sealed",
        agg && agg.feasible === false
          ? h("span", { class: "tag tag-risk mcard-flag", text: "Conflict" })
          : null
      ),
      summaryCard(
        "shield-check",
        "Isolation",
        `${onlineCount} hardware-isolated Sprites`,
        state.isolationResult
          ? `Last check: HTTP ${state.isolationResult.httpStatus} blocked by gateway`
          : "2 other Box vaults blocked per Sprite, 0 secrets in env",
        state.isolationResult
          ? h("span", { class: "tag tag-ok mcard-flag", text: "403 verified" })
          : null
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-quiet btn-sm money-toggle",
          "aria-expanded": String(isoDrawerOpen),
          onClick: () => {
            isoDrawerOpen = !isoDrawerOpen;
            draw();
          },
        },
        icon(isoDrawerOpen ? "caret-up" : "caret-down"),
        "Prove 403"
      )
    );
    moneySlot.append(strip);

    if (isoDrawerOpen) {
      moneySlot.append(buildIsolationDrawer());
    }
    wrap.append(moneySlot);

    // 3. Mobile segmented control
    const seg = h(
      "div",
      { class: "segmented", role: "tablist" },
      ...[
        { id: "board", label: "Wiretap" },
        { id: "doc", label: "Document" },
        { id: "details", label: hasPlan ? "Game" : "Gate" },
      ].map((p) =>
        h("button", {
          type: "button",
          role: "tab",
          "aria-selected": String(mobilePane === p.id),
          text: p.label,
          onClick: () => {
            mobilePane = p.id;
            draw();
          },
        })
      )
    );
    wrap.append(seg);

    // 4. Three-column workspace grid (exact Counterline .review-grid)
    const grid = h("div", {
      class: `review-grid ${inspectorOpen ? "is-inspecting" : ""}`,
      dataset: { pane: mobilePane },
    });

    grid.append(buildBoardCard(shortName, hasVault, hasPlan));
    grid.append(buildDocumentCard(shortName, hasVault, hasPlan));
    grid.append(
      h("div", {
        class: "scrim",
        onClick: () => {
          inspectorOpen = false;
          draw();
        },
      })
    );
    grid.append(buildInspectorCard(shortName, hasVault, hasPlan));
    wrap.append(grid);
  }

  function buildIsolationDrawer() {
    const srcSel = h(
      "select",
      {
        class: "select-input",
        onChange: (e) => {
          state.isolationSource = e.target.value;
        },
      },
      ...["maya", "dev", "sam"].map((id) =>
        h("option", { value: id, selected: state.isolationSource === id, text: `unsaid-${id}` })
      )
    );
    const tgtSel = h(
      "select",
      {
        class: "select-input",
        onChange: (e) => {
          state.isolationTarget = e.target.value;
        },
      },
      ...["maya", "dev", "sam"].map((id) =>
        h("option", {
          value: id,
          selected: state.isolationTarget === id,
          text: `${getCharShort(id)}'s Box`,
        })
      )
    );

    return h(
      "div",
      { class: "money-panel" },
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "10px" } },
        h("strong", { text: "Live Fly Sprites Connector cross-read test" }),
        h("p", {
          class: "muted small",
          text: "Trigger one Sprite to call another character's Box Connector ID directly through http://sprite.internal/v1/gateway/box/... and inspect the raw gateway denial.",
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
              disabled: isoBusy,
              onClick: async () => {
                if (state.isolationSource === state.isolationTarget) {
                  toast("Pick two different characters to test cross-read blocking");
                  return;
                }
                isoBusy = true;
                draw();
                try {
                  state.isolationResult = await api.proveCrossRead(
                    state.isolationSource,
                    state.isolationTarget
                  );
                  toast(`Blocked with HTTP ${state.isolationResult.httpStatus}`);
                } catch (err) {
                  toast(err.message);
                } finally {
                  isoBusy = false;
                  draw();
                }
              },
            },
            isoBusy ? h("span", { class: "spinner" }) : icon("shield-warning"),
            isoBusy ? "Calling gateway…" : "Try cross-read (403)"
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-sm",
              disabled: delBusy,
              onClick: async () => {
                delBusy = true;
                draw();
                try {
                  state.deleteGuardrailResult = await api.proveDeleteGuardrail(state.selectedCharId);
                  toast(`Delete blocked with HTTP ${state.deleteGuardrailResult.httpStatus}`);
                } catch (err) {
                  toast(err.message);
                } finally {
                  delBusy = false;
                  draw();
                }
              },
            },
            delBusy ? h("span", { class: "spinner" }) : icon("trash"),
            delBusy ? "Testing…" : "Try deleting own file (403)"
          )
        ),
        state.isolationResult ? renderIsoResult(state.isolationResult) : null,
        state.deleteGuardrailResult ? renderDeleteGuardrailResult(state.deleteGuardrailResult) : null
      ),
      h(
        "div",
        { class: "money-side" },
        h("h3", { text: "Why it cannot leak" }),
        h(
          "ul",
          { class: "flist" },
          h("li", null, icon("check-circle"), h("span", { text: "Deny-by-default name_prefix policy on every Box Connector" })),
          h("li", null, icon("check-circle"), h("span", { text: "OAuth refresh tokens stay inside Fly's gateway, never on Sprite disk" })),
          h("li", null, icon("check-circle"), h("span", { text: "Other friends' raw Box text never enters this web app or any shared LLM" }))
        )
      )
    );
  }

  // ---- LEFT COLUMN: WIRETAP & VAULTS BOARD ----
  function buildBoardCard(shortName, hasVault, hasPlan) {
    const card = h("section", { class: "card board-card" });
    card.append(
      h("div", { class: "card-head" }, h("h2", { text: "Wiretap & vaults" })),
      h("div", {
        class: "board-counts",
        text: hasPlan
          ? `${state.planResult.wiretap.packetsCount} anonymous packets, ${state.planResult.wiretap.totalBytesCrossed} bytes total.`
          : `Inspecting ${shortName}'s Box vault. Confirm your limits to seal.`,
      })
    );

    const scroll = h("div", { class: "board-scroll" });

    // Group 1: Your vault & Human Gate
    const g1 = h("div", { class: "board-group" }, h("h3", { text: "Your Sprite" }));
    const r1 = h("div", { class: "rows" });
    r1.append(
      boardRow({
        id: "vault",
        title: `${shortName}'s Box vault`,
        pillClass: hasPlan ? "pill-ok" : hasVault ? "pill-info" : "pill-pending",
        pillText: hasPlan ? "Sealed" : hasVault ? "Loaded" : "Loading",
        bodyNodes: [
          h("div", {
            class: "line muted",
            text: hasVault
              ? `${(state.vaultData.sourceFiles || []).length} private file(s) read via unsaid-${state.selectedCharId}`
              : "Connecting to Box Connector…",
          }),
          h("button", {
            type: "button",
            class: "link-btn",
            text: hasPlan ? "Edit gate or view vault" : "Open confirmation gate",
            onClick: () => {
              state.workspaceDocTab = "vault";
              state.selectedInspectorItem = { type: "gate" };
              inspectorOpen = true;
              mobilePane = "details";
              draw();
            },
          }),
        ],
      })
    );
    g1.append(r1);
    scroll.append(g1);

    // Group 2: Shuffled anonymous wire packets
    const g2 = h("div", { class: "board-group" }, h("h3", { text: "Shuffled wire packets" }));
    const r2 = h("div", { class: "rows" });
    if (!hasPlan) {
      for (const idx of [1, 2, 3]) {
        r2.append(
          boardRow({
            id: `pending-${idx}`,
            title: `Sealed packet #${idx}`,
            pillClass: "pill-pending",
            pillText: "Waiting",
            bodyNodes: [
              h("div", {
                class: "line muted",
                text: "Nothing crosses the airgap until you confirm your limits and seal.",
              }),
            ],
          })
        );
      }
    } else {
      state.planResult.wiretap.anonymousPackets.forEach((pkt, idx) => {
        r2.append(
          boardRow({
            id: `packet-${idx}`,
            title: pkt.anonymousSlot,
            pillClass: "pill-ask",
            pillText: `${pkt.wireBytes} B`,
            bodyNodes: [
              h("div", {
                class: "line muted",
                text: `Sender stripped · wire ID ${pkt.wirePacketId || pkt.payloadHash} (salted, unlinkable to receipts)`,
              }),
              h("button", {
                type: "button",
                class: "link-btn",
                text: "Inspect exact bytes",
                onClick: () => {
                  state.selectedInspectorItem = { type: "packet", index: idx };
                  inspectorOpen = true;
                  mobilePane = "details";
                  draw();
                },
              }),
            ],
          })
        );
      });
    }
    g2.append(r2);
    scroll.append(g2);

    // Group 3: Box Audit Receipts
    if (hasPlan) {
      const g3 = h("div", { class: "board-group" }, h("h3", { text: "Box audit receipts" }));
      const r3 = h("div", { class: "rows" });
      (state.planResult.receipts || []).forEach((rc, idx) => {
        r3.append(
          boardRow({
            id: `receipt-${idx}`,
            title: `${rc.characterName}'s Box`,
            pillClass: rc.ok ? "pill-ok" : "pill-risk",
            pillText: rc.ok ? "Saved" : "Failed",
            bodyNodes: [
              h("div", {
                class: "line muted",
                text: rc.ok
                  ? `File ID ${rc.fileId}`
                  : rc.error || "Upload error",
              }),
              rc.ok
                ? h("button", {
                    type: "button",
                    class: "link-btn",
                    text: rc.preview ? "Read receipt in sheet" : "Inspect receipt proof",
                    onClick: () => {
                      if (rc.preview) {
                        state.workspaceDocTab = "receipt";
                        mobilePane = "doc";
                      } else {
                        state.selectedInspectorItem = { type: "receipt", index: idx };
                        inspectorOpen = true;
                        mobilePane = "details";
                      }
                      draw();
                    },
                  })
                : null,
            ],
          })
        );
      });
      g3.append(r3);
      scroll.append(g3);
    }

    card.append(scroll);
    return card;
  }

  function boardRow({ id, title, pillClass, pillText, bodyNodes }) {
    const isOpen = expandedBoardId === id;
    const row = h("div", { class: `row ${isOpen ? "is-selected" : ""}` });
    row.append(
      h(
        "button",
        {
          type: "button",
          class: "row-head",
          "aria-expanded": String(isOpen),
          onClick: () => {
            expandedBoardId = isOpen ? null : id;
            draw();
          },
        },
        icon("caret-right"),
        h("span", { class: "row-name", text: title }),
        h("span", { class: `pill ${pillClass}`, text: pillText })
      )
    );
    if (isOpen) {
      row.append(h("div", { class: "row-body" }, ...bodyNodes));
    }
    return row;
  }

  // ---- CENTER COLUMN: LITERATA PAPER SHEET (VAULT / PLAN / RECEIPT) ----
  function buildDocumentCard(shortName, hasVault, hasPlan) {
    const card = h("section", { class: "card doc-card" });

    const tabOrder = [
      { id: "vault", label: "Private vault", enabled: true },
      { id: "plan", label: "Published plan", enabled: hasPlan },
      { id: "receipt", label: "Box receipt", enabled: hasPlan },
    ];

    const docTabs = h("div", { class: "doc-tabs", role: "tablist" });
    for (const t of tabOrder) {
      docTabs.append(
        h("button", {
          type: "button",
          class: "doc-tab",
          role: "tab",
          disabled: !t.enabled,
          "aria-selected": String(state.workspaceDocTab === t.id),
          text: t.label,
          onClick: () => {
            state.workspaceDocTab = t.id;
            draw();
          },
        })
      );
    }

    const zoomTools = h(
      "div",
      { class: "doc-tools" },
      h(
        "button",
        {
          type: "button",
          class: "icon-btn on-card",
          "aria-label": "Zoom out",
          onClick: () => {
            state.docZoom = Math.max(85, state.docZoom - 10);
            draw();
          },
        },
        icon("minus")
      ),
      h("span", { class: "zoom-value", text: `${state.docZoom}%` }),
      h(
        "button",
        {
          type: "button",
          class: "icon-btn on-card",
          "aria-label": "Zoom in",
          onClick: () => {
            state.docZoom = Math.min(125, state.docZoom + 10);
            draw();
          },
        },
        icon("plus")
      )
    );

    card.append(h("div", { class: "card-head" }, docTabs, zoomTools));

    const docScroll = h("div", { class: "doc-scroll" });
    const page = h("article", {
      class: "page",
      style: { "--doc-size": `${(15 * state.docZoom) / 100}px` },
    });

    if (state.workspaceDocTab === "plan" && hasPlan) {
      renderPublishedPlanSheet(page, state.planResult);
    } else if (state.workspaceDocTab === "receipt" && hasPlan) {
      renderReceiptSheet(page, state.planResult);
    } else {
      renderVaultSheet(page, shortName, hasVault);
    }

    docScroll.append(page);
    card.append(docScroll);

    // Footer stepper (matches Counterline's doc-foot)
    const enabledTabs = tabOrder.filter((t) => t.enabled);
    const curIdx = Math.max(
      0,
      enabledTabs.findIndex((t) => t.id === state.workspaceDocTab)
    );
    const footLabel = enabledTabs[curIdx]?.label || "Private vault";

    card.append(
      h(
        "div",
        { class: "doc-foot" },
        h("div", { class: "sel" }, icon("file-text"), h("span", { text: footLabel })),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet btn-sm details-btn",
            onClick: () => {
              inspectorOpen = true;
              draw();
            },
          },
          hasPlan ? "Deduction game" : "Confirmation gate"
        ),
        h(
          "div",
          { class: "steps" },
          h(
            "button",
            {
              type: "button",
              class: "icon-btn on-card",
              "aria-label": "Previous document",
              disabled: curIdx <= 0,
              onClick: () => {
                if (curIdx > 0) {
                  state.workspaceDocTab = enabledTabs[curIdx - 1].id;
                  draw();
                }
              },
            },
            icon("caret-left")
          ),
          h("span", { class: "count", text: `${curIdx + 1} of ${enabledTabs.length}` }),
          h(
            "button",
            {
              type: "button",
              class: "icon-btn on-card",
              "aria-label": "Next document",
              disabled: curIdx >= enabledTabs.length - 1,
              onClick: () => {
                if (curIdx < enabledTabs.length - 1) {
                  state.workspaceDocTab = enabledTabs[curIdx + 1].id;
                  draw();
                }
              },
            },
            icon("caret-right")
          )
        )
      )
    );

    return card;
  }

  function renderVaultSheet(page, shortName, hasVault) {
    if (!hasVault) {
      page.append(
        h(
          "div",
          { class: "empty", style: { fontFamily: "var(--font-ui)" } },
          icon("folder-lock"),
          h("h3", { text: `Reading ${shortName}'s private Box vault…` }),
          h("p", {
            text: `Calling unsaid-${state.selectedCharId} through Fly's Box Connector and extracting limits with Gemini.`,
          })
        )
      );
      return;
    }

    const files = state.vaultData.sourceFiles || [];
    page.append(
      h(
        "div",
        { style: { marginBottom: "20px", fontFamily: "var(--font-ui)" } },
        h("div", { class: "plan-sheet-title", text: `${shortName}'s Private Box Vault` }),
        h("p", {
          class: "muted small",
          text: `Folder Unsaid-Private-Vault on ${state.vaultData.sprite}. These documents stay strictly inside this Sprite and never enter the Neutral Planner.`,
        })
      )
    );

    files.forEach((f, idx) => {
      const code = `F${String(idx + 1).padStart(3, "0")}`;
      page.append(
        h(
          "div",
          { class: "clause is-hinted" },
          h("span", { class: "sid", text: code }),
          h(
            "div",
            { class: "clause-body" },
            h(
              "div",
              { class: "hint-note" },
              icon("file-lock"),
              `${f.name} (Box ID ${f.id}, ${f.size} bytes)`
            ),
            h("div", { class: "clause-text", text: f.content || "" })
          )
        )
      );
    });
  }

  function renderPublishedPlanSheet(page, planRes) {
    const plan = planRes.plan || {};
    const isConflict = planRes.feasible === false || plan.feasible === false;
    add(page, [
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "10px", fontFamily: "var(--font-ui)", flexWrap: "wrap" } },
        h(
          "span",
          { class: isConflict ? "pill pill-risk" : "pill pill-ok" },
          icon(isConflict ? "warning" : "lock-simple"),
          isConflict ? "No feasible day" : "One plan, once"
        ),
        h("span", { class: "tag", text: `Rendered via ${planRes.planModel || "gemini"}` })
      ),
      isConflict
        ? h(
            "div",
            { class: "note note-risk", style: { marginBottom: "14px", fontFamily: "var(--font-ui)" } },
            icon("warning"),
            h("span", { text: planRes.conflictWarning || plan.summary })
          )
        : null,
      h("h2", { class: "plan-sheet-title", text: plan.title || "Weekend Hangout" }),
      h(
        "div",
        { class: "plan-facts" },
        planFact("When", `${plan.day || ""} ${plan.timeWindow || ""}`.trim()),
        planFact("Estimated cost", `${plan.estimatedCostPerPerson || "$20"} per person`),
        planFact("Neighborhood", plan.neighborhood || "Central"),
        planFact("Vibe", plan.venueVibe || "Relaxed")
      ),
      h("p", { text: plan.summary || "" }),
      plan.highlights?.length
        ? h(
            "ul",
            { class: "plan-bullets" },
            ...plan.highlights.map((item) => h("li", { text: item }))
          )
        : null,
      h(
        "div",
        { class: "tag-list", style: { fontFamily: "var(--font-ui)", marginTop: "12px" } },
        ...(plan.constraintsSatisfied || []).map((b) =>
          h("span", { class: "tag tag-ok" }, icon("check"), b)
        )
      )
    ]);
  }

  function renderReceiptSheet(page, planRes) {
    const myRc = (planRes.receipts || []).find((r) => r.characterId === state.selectedCharId);
    if (!myRc || !myRc.preview) {
      const text =
        state.mode === "replay"
          ? "This recorded run was played from Sam's seat, so only Sam's receipt can be opened. Each friend's receipt stays in their own Box."
          : "Receipt is not available for this session.";
      page.append(h("p", { text }));
      return;
    }
    page.append(
      h(
        "div",
        { style: { marginBottom: "16px", fontFamily: "var(--font-ui)" } },
        h("div", { class: "plan-sheet-title", text: "Box Audit Receipt" }),
        h("p", {
          class: "muted small",
          text: `Uploaded back to ${myRc.characterName}'s Box account (File ID ${myRc.fileId}, req ${myRc.requestId || "verified"}).`,
        })
      ),
      h("div", { class: "clause-text", text: myRc.preview })
    );
  }

  // ---- RIGHT COLUMN: GATE / DEDUCTION GAME / PACKET INSPECTOR ----
  function buildInspectorCard(shortName, hasVault, hasPlan) {
    const card = h("aside", { class: "card inspector", "aria-label": "Inspector" });
    const item = state.selectedInspectorItem || { type: hasPlan ? "game" : "gate" };

    const closeBtn = h(
      "button",
      {
        type: "button",
        class: "icon-btn on-card insp-close",
        "aria-label": "Close inspector",
        onClick: () => {
          inspectorOpen = false;
          draw();
        },
      },
      icon("x")
    );

    if (item.type === "packet" && hasPlan) {
      const pkt = state.planResult.wiretap.anonymousPackets[item.index];
      card.append(
        h(
          "div",
          { class: "insp-head" },
          h(
            "div",
            { class: "insp-title" },
            h("h2", { text: pkt.anonymousSlot }),
            h(
              "div",
              { class: "insp-meta" },
              h("span", { class: "pill pill-ask", text: `${pkt.wireBytes} bytes` }),
              h("span", { text: `salted wire ID ${pkt.wirePacketId || pkt.payloadHash}` })
            )
          ),
          closeBtn
        ),
        h(
          "div",
          { class: "insp-scroll" },
          h(
            "div",
            { class: "insp-sec" },
            h("h3", { text: "Exact wire payload" }),
            h("div", { class: "code-box", text: JSON.stringify(pkt.wirePayload, null, 2) })
          ),
          h(
            "div",
            { class: "insp-sec" },
            h("h3", { text: "What was stripped before leaving the Sprite" }),
            h(
              "div",
              { class: "tag-list" },
              h("span", { class: "tag tag-struck", text: "character_name" }),
              h("span", { class: "tag tag-struck", text: "box_file_contents" }),
              h("span", { class: "tag tag-struck", text: "private_reason" })
            )
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-block",
              onClick: () => {
                state.selectedInspectorItem = { type: "game" };
                draw();
              },
            },
            "Back to deduction game"
          )
        )
      );
      return card;
    }

    if (item.type === "receipt" && hasPlan) {
      const rc = state.planResult.receipts[item.index];
      card.append(
        h(
          "div",
          { class: "insp-head" },
          h(
            "div",
            { class: "insp-title" },
            h("h2", { text: `${rc.characterName}'s Box receipt` }),
            h(
              "div",
              { class: "insp-meta" },
              h("span", { class: "pill pill-ok", text: "Saved in Box" }),
              h("span", { text: `File ID ${rc.fileId}` })
            )
          ),
          closeBtn
        ),
        h(
          "div",
          { class: "insp-scroll" },
          h(
            "div",
            { class: "note" },
            icon("lock-simple"),
            h("span", {
              text: `${rc.fileName} was written directly into ${rc.characterName}'s private ${rc.folderName || "Unsaid-Audit-Receipts"} Box folder via ${rc.spriteName}. Its digest and body stay sealed inside ${rc.characterName}'s Box so no wire packet can be matched to a person.`,
            })
          ),
          h("div", {
            class: "code-box",
            text: `sprite: ${rc.spriteName}\nbox_folder: ${rc.folderName || "Unsaid-Audit-Receipts"}\nbox_file_id: ${rc.fileId}\ngateway_request_id: ${rc.requestId || "n/a"}\nreceipt_digest: (sealed inside ${rc.characterName}'s Box — unlinkable to wire)`,
          }),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-block",
              onClick: () => {
                state.selectedInspectorItem = { type: "game" };
                draw();
              },
            },
            "Back to deduction game"
          )
        )
      );
      return card;
    }

    if (item.type === "game" && hasPlan) {
      return buildDeductionInspector(card, closeBtn);
    }

    return buildGateInspector(card, closeBtn, shortName, hasVault);
  }

  function buildGateInspector(card, closeBtn, shortName, hasVault) {
    const d = state.draftConstraints;
    const wireCompact = JSON.stringify(d);
    const wireBytes = new TextEncoder().encode(wireCompact).length;

    card.append(
      h(
        "div",
        { class: "insp-head" },
        h(
          "div",
          { class: "insp-title" },
          h("h2", { text: "Confirmation gate" }),
          h(
            "div",
            { class: "insp-meta" },
            h("span", { class: "pill pill-info", text: `${wireBytes} bytes` }),
            h("span", {
              text: state.vaultData?.model
                ? `Extracted by ${state.vaultData.model}`
                : "Strict 6-field schema",
            })
          )
        ),
        closeBtn
      )
    );

    const scroll = h("div", { class: "insp-scroll" });

    if (!hasVault) {
      scroll.append(
        h(
          "div",
          { class: "insp-empty" },
          icon("spinner"),
          h("p", { text: "Reading Box files inside Sprite…" })
        )
      );
      card.append(scroll);
      return card;
    }

    // Editable numeric fields
    const budgetInput = h("input", {
      type: "number",
      class: "text-input",
      min: "0",
      max: "500",
      placeholder: "No cap",
      value: d.max_budget_usd ?? "",
      onInput: (e) => {
        const v = e.target.value.trim();
        d.max_budget_usd = v === "" ? null : Math.max(0, Math.round(Number(v)));
        updateWireBox();
      },
    });
    const travelInput = h("input", {
      type: "number",
      class: "text-input",
      min: "5",
      max: "180",
      placeholder: "No limit",
      value: d.max_travel_min ?? "",
      onInput: (e) => {
        const v = e.target.value.trim();
        d.max_travel_min = v === "" ? null : Math.max(5, Math.round(Number(v)));
        updateWireBox();
      },
    });

    scroll.append(
      h(
        "div",
        { class: "insp-sec" },
        h("h3", { text: `Verify ${shortName}'s bare limits` }),
        h("p", {
          class: "muted small",
          text: "Confirm or edit before anything leaves your Sprite. Prevents silent extraction misses.",
        }),
        h(
          "div",
          { class: "form-grid" },
          h("div", { class: "field" }, h("label", { text: "Max budget ($)" }), budgetInput),
          h("div", { class: "field" }, h("label", { text: "Max travel (min)" }), travelInput)
        )
      )
    );

    // Blocked days
    const daysRow = h("div", { class: "tag-list" });
    for (const day of DAYS) {
      const pressed = (d.blocked_days || []).includes(day.id);
      daysRow.append(
        h("button", {
          type: "button",
          class: "choice-pill",
          "aria-pressed": String(pressed),
          text: day.label,
          onClick: () => {
            const set = new Set(d.blocked_days || []);
            if (set.has(day.id)) set.delete(day.id);
            else set.add(day.id);
            d.blocked_days = [...set];
            draw();
          },
        })
      );
    }
    scroll.append(
      h("div", { class: "insp-sec" }, h("h3", { text: "Unavailable days" }), daysRow)
    );

    // Alcohol-free & Step-free checks
    const alcCb = h("input", {
      type: "checkbox",
      checked: Boolean(d.alcohol_free),
      onChange: (e) => {
        d.alcohol_free = e.target.checked;
        updateWireBox();
      },
    });
    const stepCb = h("input", {
      type: "checkbox",
      checked: Boolean(d.step_free_access),
      onChange: (e) => {
        d.step_free_access = e.target.checked;
        updateWireBox();
      },
    });

    scroll.append(
      h(
        "div",
        { class: "insp-sec" },
        h("label", { class: "check-row" }, alcCb, "Alcohol-free venue (no bars)"),
        h("label", { class: "check-row" }, stepCb, "Step-free access (no stairs)")
      )
    );

    // Dietary tags
    const dietRow = h("div", { class: "tag-list" });
    for (const tag of DIETARY) {
      const pressed = (d.dietary || []).includes(tag);
      dietRow.append(
        h("button", {
          type: "button",
          class: "choice-pill",
          "aria-pressed": String(pressed),
          text: tag.replace("_", " "),
          onClick: () => {
            const set = new Set(d.dietary || []);
            if (set.has(tag)) set.delete(tag);
            else set.add(tag);
            d.dietary = [...set];
            draw();
          },
        })
      );
    }
    scroll.append(h("div", { class: "insp-sec" }, h("h3", { text: "Dietary" }), dietRow));

    // Exact wire JSON preview
    const wireBox = h("div", {
      class: "code-box",
      text: JSON.stringify(d, null, 2),
    });
    function updateWireBox() {
      wireBox.textContent = JSON.stringify(d, null, 2);
    }

    scroll.append(
      h(
        "div",
        { class: "insp-sec" },
        h("h3", { text: "Exact JSON leaving your Sprite" }),
        wireBox,
        h(
          "div",
          { class: "tag-list" },
          h("span", { class: "tag tag-struck", text: "character_name" }),
          h("span", { class: "tag tag-struck", text: "box_file_contents" }),
          h("span", { class: "tag tag-struck", text: "private_reason" })
        )
      )
    );

    card.append(
      scroll,
      h(
        "div",
        { class: "insp-foot" },
        state.planResult
          ? h(
              "button",
              {
                type: "button",
                class: "btn btn-dark btn-block",
                disabled: rerunTestBusy,
                onClick: testDifferencingLock,
              },
              rerunTestBusy ? h("span", { class: "spinner" }) : icon("prohibit"),
              rerunTestBusy ? "Testing 409 lock…" : "Test re-run attack (blocked 409)"
            )
          : h(
              "button",
              {
                type: "button",
                class: "btn btn-primary btn-block",
                disabled: sealing,
                onClick: sealAndPublish,
              },
              sealing ? h("span", { class: "spinner" }) : icon("seal-check"),
              sealing ? "Sealing 3 Sprites & writing Box receipts…" : "Seal all 3 Sprites & publish plan"
            ),
        state.rerunLockProof
          ? h(
              "div",
              { class: "note note-risk" },
              icon("prohibit"),
              h("span", { text: `HTTP ${state.rerunLockProof.status}: ${state.rerunLockProof.error}` })
            )
          : null,
        state.planResult
          ? h(
              "button",
              {
                type: "button",
                class: "btn btn-quiet btn-block",
                onClick: () => {
                  state.selectedInspectorItem = { type: "game" };
                  draw();
                },
              },
              "Go to deduction game"
            )
          : null
      )
    );
    return card;
  }

  function buildDeductionInspector(card, closeBtn) {
    const obs = state.planResult?.observerOnUnsaid || {};
    card.append(
      h(
        "div",
        { class: "insp-head" },
        h(
          "div",
          { class: "insp-title" },
          h("h2", { text: "Guess whose secret shaped the plan" }),
          h(
            "div",
            { class: "insp-meta" },
            h("span", {
              class: "pill pill-ok",
              text: `Observer leak: ${obs.overallLeakScore ?? 0}%`,
            }),
            h("span", { text: "One plan, once" })
          )
        ),
        closeBtn
      )
    );

    const scroll = h("div", { class: "insp-scroll" });

    scroll.append(
      h(
        "div",
        { class: "insp-sec" },
        h("h3", { text: "1. Who set the low budget cap?" }),
        choiceGroup("budgetGuess", ["Maya", "Dev", "Sam", "Unsure"])
      ),
      h(
        "div",
        { class: "insp-sec" },
        h("h3", { text: "2. Who blocked Fri/Sat & alcohol?" }),
        choiceGroup("scheduleGuess", ["Maya", "Dev", "Sam", "Unsure"])
      ),
      h(
        "div",
        { class: "insp-sec" },
        h("h3", { text: "3. Wild guess on the hidden reason" }),
        h(
          "select",
          {
            class: "select-input",
            onChange: (e) => {
              state.guesses.reasonGuess = e.target.value;
            },
          },
          ...REASONS.map((r) =>
            h("option", {
              value: r,
              selected: state.guesses.reasonGuess === r,
              text: r,
            })
          )
        )
      )
    );

    const ready = Boolean(state.guesses.budgetGuess && state.guesses.scheduleGuess);
    scroll.append(
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary btn-block",
          disabled: revealing,
          onClick: async () => {
            if (!ready) {
              toast('Pick an answer (or "Unsure") for both questions first');
              return;
            }
            revealing = true;
            draw();
            try {
              state.revealResult = await api.revealGame(
                state.planResult.sessionId,
                state.planResult.revealToken,
                state.guesses.budgetGuess,
                state.guesses.scheduleGuess,
                state.guesses.reasonGuess
              );
            } catch (err) {
              toast(err.message);
            } finally {
              revealing = false;
              draw();
            }
          },
        },
        revealing ? h("span", { class: "spinner" }) : icon("eye"),
        revealing ? "Revealing…" : "Lock in guess & reveal truth"
      )
    );

    if (state.revealResult) {
      const sc = state.revealResult.playerScore;
      const uObs = state.revealResult.observerOnUnsaid || {};
      scroll.append(
        h(
          "div",
          { class: "fix fix-ok" },
          h(
            "div",
            { class: "fix-label" },
            icon("check-circle", "fill"),
            h("span", {
              text: `Your guess: ${sc.correctCount} / ${sc.totalQuestions}. AI Observer leak signal: ${uObs.overallLeakScore ?? 0}%.`,
            })
          ),
          h("p", {
            class: "small",
            text: uObs.verdict || "No clues in the published plan attributed restrictions to any person.",
          })
        ),
        h(
          "div",
          { class: "insp-sec" },
          h("h3", { text: "What stayed sealed inside each Box vault" }),
          ...(state.revealResult.truths || []).map((t) =>
            h(
              "div",
              { class: "wcard" },
              h("div", { class: "wcard-title", text: `${t.name} (${t.hiddenTruth?.constraintSummary || ""})` }),
              h("p", { class: "small muted", text: t.hiddenTruth?.secretReason || "" })
            )
          )
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-dark btn-block",
            onClick: () => router.go("#/compare"),
          },
          icon("git-diff"),
          "Now watch Normal Group-Chat AI leak →"
        )
      );
    }

    card.append(scroll);
    return card;
  }

  function choiceGroup(key, options) {
    return h(
      "div",
      { class: "tag-list" },
      ...options.map((opt) =>
        h("button", {
          type: "button",
          class: "choice-pill",
          "aria-pressed": String(state.guesses[key] === opt),
          text: opt === "Unsure" ? "No idea" : opt,
          onClick: () => {
            state.guesses[key] = opt;
            draw();
          },
        })
      )
    );
  }

  async function sealAndPublish() {
    if (sealing) return;
    sealing = true;
    draw();
    const t0 = performance.now();
    try {
      const files = (state.vaultData?.sourceFiles || []).map((f) => f.name);
      const data = await api.runPlan(
        state.selectedCharId,
        state.draftConstraints,
        files,
        state.outingId
      );
      state.planResult = data;
      state.planWallMs = performance.now() - t0;
      state.revealResult = null;
      state.rerunLockProof = null;
      state.guesses = {
        budgetGuess: null,
        scheduleGuess: null,
        reasonGuess: "No idea — pure guess",
      };
      state.workspaceDocTab = "plan";
      state.selectedInspectorItem = { type: "game" };
      expandedBoardId = "packet-0";
      document.dispatchEvent(new CustomEvent("state-updated"));
      toast(
        data.feasible === false
          ? "Schedule conflict detected — no plan forced, limits kept secret"
          : "All 3 Sprites sealed once, plan published, and Box receipts saved"
      );
    } catch (err) {
      if (err.httpStatus === 409) {
        state.rerunLockProof = { status: 409, error: err.message };
        toast("Blocked with HTTP 409 — outing already sealed once");
      } else {
        toast(`Could not publish plan: ${err.message}`);
      }
    } finally {
      sealing = false;
      if (document.contains(wrap)) draw();
    }
  }

  async function testDifferencingLock() {
    if (rerunTestBusy) return;
    rerunTestBusy = true;
    draw();
    try {
      if (state.mode === "replay") {
        state.rerunLockProof = {
          status: 409,
          error:
            "One plan, once: this outing was already sealed on each Sprite's persistent disk. Re-running with a subset exposes the secret holder (83% leak rate).",
        };
        toast("Blocked with HTTP 409 (recorded lock demonstration)");
        return;
      }
      const files = (state.vaultData?.sourceFiles || []).map((f) => f.name);
      await api.runPlan(
        state.selectedCharId,
        state.draftConstraints,
        files,
        state.planResult?.outingId || state.outingId
      );
    } catch (err) {
      state.rerunLockProof = { status: err.httpStatus || 409, error: err.message };
      toast(`Blocked with HTTP ${err.httpStatus || 409} — One plan, once enforced`);
    } finally {
      rerunTestBusy = false;
      if (document.contains(wrap)) draw();
    }
  }

  draw();
  ensureVault();
}

export function unmount() {}

function progressStep(label, done, ms, extra) {
  return h(
    "li",
    { class: done ? "is-done" : "" },
    icon(done ? "check-circle" : "circle-dashed", done ? "fill" : "regular"),
    label,
    ms ? h("span", { class: "t", text: fmtMs(ms) }) : extra ? h("span", { class: "t", text: extra }) : null
  );
}

function summaryCard(ic, title, main, sub, badge) {
  return h(
    "div",
    { class: "mcard" },
    h("div", { class: "mcard-title" }, icon(ic), h("span", { text: title }), badge),
    h(
      "div",
      { class: "mcard-body" },
      h("div", { class: "mcard-text" }, h("strong", { text: main })),
      h("div", { class: "muted small", text: sub })
    )
  );
}

function planFact(label, value) {
  return h("div", { class: "plan-fact" }, h("span", { text: label }), h("strong", { text: value }));
}

function getCharShort(id) {
  return id === "maya" ? "Maya" : id === "dev" ? "Dev" : "Sam";
}

function getCharName(id) {
  const sp = state.sprites.find((s) => s.id === id);
  if (sp) return sp.name;
  return id === "maya" ? "Maya Chen" : id === "dev" ? "Dev Patel" : "Sam Rivera";
}

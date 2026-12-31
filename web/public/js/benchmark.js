import { h } from "./dom.js";

export function mount(root) {
  const wrap = h("div", { class: "page-wrap bench" });

  wrap.append(
    h("h1", { text: "Benchmark & threat model" }),
    h("p", {
      class: "lede",
      text: "Pre-build blind observer trials (4 friends, one-line plain-English secrets), Monte Carlo simulations, and repeated live 3-Sprite Box runs. Known limitations are stated openly below.",
    })
  );

  // Top 4 Counterline .kpis headline cards
  const kpis = [
    {
      label: "Normal AI (pre-build eval)",
      value: "10/10",
      sub: "4-friend blind trials with one-line secrets: observer named the right person 10/10 times (reason in 7/10).",
    },
    {
      label: "Unsaid (plan only eval)",
      value: "4/10",
      sub: "Same 4-friend blind trials showing only the final plan (chance ≈ 3.3/10), reason guessed in 1/10.",
    },
    {
      label: "Limit extraction",
      value: "19/20",
      sub: "Plain-English secrets turned into typed limits. The 1 silent drop is why the human gate is mandatory.",
    },
    {
      label: "Live 3-Sprite leak lab",
      value: "0–10%",
      sub: "Observer leak signal on Unsaid's Box plan vs. 60–95% across repeated live group-chat runs on the same Box files.",
    },
  ];

  wrap.append(
    h(
      "div",
      { class: "kpis" },
      ...kpis.map((k) =>
        h(
          "div",
          { class: "kpi" },
          h("span", { class: "kpi-label", text: k.label }),
          h("span", { class: "kpi-value tabular", text: k.value }),
          h("span", { class: "kpi-sub", text: k.sub })
        )
      )
    )
  );

  const barRows = [
    { label: "Normal group-chat AI (pre-build 4-friend trials)", pct: 100, val: "100%", note: "10/10", hi: false },
    { label: "Re-running without one friend (blocked via HTTP 409)", pct: 83, val: "83%", note: "enforced", hi: false },
    { label: "Unsaid — 4-friend blind trials (plan only)", pct: 40, val: "40%", note: "4/10", hi: false },
    { label: "Unsaid — 4-person Monte Carlo simulation", pct: 35, val: "35%", note: "vs 33%", hi: true },
    { label: "Pure random guess (4 friends, 3 other suspects)", pct: 33, val: "33%", note: "floor", hi: false },
  ];

  const barCard = h(
    "section",
    { class: "card chart-card" },
    h("h2", { text: "Secret-holder identification rate" }),
    h("p", {
      class: "muted small",
      text: "Lower is better. Pre-build trials used 4 fictional friends with one-line secrets; closer to the 33% floor means guessing blindly.",
    }),
    h(
      "div",
      { class: "hbars" },
      ...barRows.map((r) =>
        h(
          "div",
          { class: `hbar ${r.hi ? "is-hi" : ""}` },
          h("span", { class: "hbar-label", text: r.label }),
          h(
            "div",
            { class: "hbar-track", style: { "--val-w": "7rem" } },
            h(
              "div",
              { class: "hbar-rail" },
              h("span", { class: "hbar-fill", style: { width: `${r.pct}%` } })
            ),
            h("span", { class: "hbar-value tabular" }, r.val, " ", h("small", { text: r.note }))
          )
        )
      )
    )
  );

  const limitsCard = h(
    "section",
    { class: "card chart-card" },
    h("h2", { text: "Honest limitations we disclose" }),
    h("p", {
      class: "muted small",
      text: "Unsaid eliminates conversational and document leakage, not basic mathematical inference.",
    }),
    h(
      "div",
      { class: "table-wrap" },
      h(
        "table",
        { class: "dtable" },
        h(
          "thead",
          null,
          h("tr", null, h("th", { text: "Boundary" }), h("th", { style: { textAlign: "left" }, text: "Reality & safeguard" }))
        ),
        h(
          "tbody",
          null,
          limitRow("One plan, once (enforced)", "Re-running without one friend leaks 83%. Each outing ID is locked on every Sprite's NVMe disk — repeat runs return HTTP 409."),
          limitRow("3+ friends minimum", "With 2 people, the other always knows (HTTP 400 rejects < 3). Free cap uses 3 Sprites; 1 config entry scales to 4+."),
          limitRow("No forced broken plans", "If all 3 days are blocked, pure code refuses to publish a fake plan and reports an anonymous conflict without naming anyone."),
          limitRow("Bayesian priors", "A 50% prior hunch someone is tight on cash rises to ~69% after a cheap plan."),
          limitRow("Org boundary", "Production puts each Sprite in its own Fly org; this demo uses 1 org with strict per-Sprite 403 policies.")
        )
      )
    )
  );

  wrap.append(h("div", { class: "bench-grid" }, barCard, limitsCard));
  root.append(wrap);
}

function limitRow(name, desc) {
  return h(
    "tr",
    null,
    h("th", { text: name }),
    h("td", { style: { textAlign: "left" }, text: desc })
  );
}

export function unmount() {}

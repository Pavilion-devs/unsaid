import { h } from "./dom.js";

export function mount(root) {
  const wrap = h("div", { class: "page-wrap bench" });

  wrap.append(
    h("h1", { text: "Benchmark & threat model" }),
    h("p", {
      class: "lede",
      text: "Measured across adversarial AI observer runs, plain-English extraction trials, and Monte Carlo simulations before writing application code. Known limitations are stated openly below.",
    })
  );

  // Top 4 Counterline .kpis headline cards (matches 6-benchmark.jpg)
  const kpis = [
    {
      label: "Normal AI in chat",
      value: "10/10",
      sub: "Observer named the secret holder in 10 of 10 runs (and the exact reason in 7).",
    },
    {
      label: "Unsaid plan only",
      value: "4/10",
      sub: "Right person 4 of 10 (pure chance is about 3), and the reason in 1.",
    },
    {
      label: "Limit extraction",
      value: "19/20",
      sub: "Plain-English secrets turned into exact limits. The 1 miss is why the human gate exists.",
    },
    {
      label: "Secrets on Sprite",
      value: "0",
      sub: "Zero Box OAuth tokens or Gemini keys in Sprite disk or env; all calls go through Fly Gateway.",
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

  // Bottom 2-column chart + threat table (matches 6-benchmark.jpg)
  const barRows = [
    { label: "Normal group-chat AI (told to keep a secret)", pct: 100, val: "100%", note: "10/10", hi: false },
    { label: "Re-running Unsaid with one friend dropped", pct: 83, val: "83%", note: "blocked", hi: false },
    { label: "Unsaid — 3-person live trials", pct: 40, val: "40%", note: "4/10", hi: false },
    { label: "Unsaid — 4-person Monte Carlo simulation", pct: 35, val: "35%", note: "vs 33%", hi: true },
    { label: "Pure random guess (4 people, 3 other suspects)", pct: 33, val: "33%", note: "floor", hi: false },
  ];

  const barCard = h(
    "section",
    { class: "card chart-card" },
    h("h2", { text: "Secret-holder identification rate" }),
    h("p", {
      class: "muted small",
      text: "Lower is better. Closer to the 33% floor means the observer is guessing blindly.",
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
          limitRow("One plan, once", "Re-running without one friend leaks 83%. Each session locks after one plan."),
          limitRow("3+ friends minimum", "With 2 people, the other always knows. Free cap uses 3 Sprites; 1 config entry scales to 4+."),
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

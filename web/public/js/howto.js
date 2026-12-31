import { h, icon } from "./dom.js";

export function mount(root) {
  const wrap = h("div", { class: "page-wrap" });

  wrap.append(
    h("h1", { text: "How Unsaid works" }),
    h("p", {
      class: "lede",
      text: "Hardware-isolated Fly.io Sprites and deny-by-default Box Connectors replace the shared group-chat context window.",
    })
  );

  const steps = [
    {
      color: "t-blue",
      ic: "folder-lock",
      title: "1. Private Box vault",
      body: "Each friend's bank alert, clinic letter, or shift rota stays in their own separate Box account.",
    },
    {
      color: "t-green",
      ic: "cpu",
      title: "2. Isolated Sprite",
      body: "Each person's agent runs on its own Fly.io Sprite with a name_prefix Box Connector policy that returns 403 to every other Sprite.",
    },
    {
      color: "t-teal",
      ic: "sliders-horizontal",
      title: "3. Gate & shuffle",
      body: "Gemini extracts 6 typed fields (no reason, no name). You confirm exact bytes, then tuples are shuffled anonymously.",
    },
    {
      color: "t-yellow",
      ic: "receipt",
      title: "4. Merge & Box receipt",
      body: "Pure code intersects the limits before Gemini writes one natural plan. Every Sprite saves an audit receipt back to Box.",
    },
  ];

  wrap.append(
    h(
      "div",
      { class: "flow" },
      ...steps.map((s) =>
        h(
          "div",
          { class: "flow-step" },
          h("span", { class: `tile-icon ${s.color}` }, icon(s.ic, "duotone")),
          h("h3", { text: s.title }),
          h("p", { text: s.body })
        )
      )
    )
  );

  wrap.append(
    h(
      "section",
      { class: "card prose-card" },
      h("h2", { text: "Architecture" }),
      h("p", {
        class: "muted small",
        text: "Drawn in Excalidraw (editable source in docs/architecture.excalidraw). Three separate Box accounts, three Fly.io Sprites with v1 checkpoints, two live 403 gateway guardrails, and stateless AES-GCM reveal tokens.",
      }),
      h("img", {
        src: "/architecture.svg",
        alt: "Unsaid Excalidraw architecture diagram showing three Box vaults, three Fly.io Sprites, 403 cross-read and anti-delete guardrails, deterministic constraint merge, Box audit receipts, and Baseline Leak Lab.",
        style: { width: "100%", height: "auto", borderRadius: "var(--r-inner)", border: "1px solid var(--line)" },
      })
    )
  );

  wrap.append(
    h(
      "section",
      { class: "card prose-card" },
      h("h2", { text: "Why separate Sprites matter" }),
      h("p", {
        text: "A single shared AI agent holding everyone's bank statements and clinic letters is a central honeypot — one prompt injection or bad log exposes every friend's private life.",
      }),
      h(
        "ul",
        null,
        h("li", {
          text: "Zero shared context window: Maya's dental bill never touches Dev's Sprite, Sam's Sprite, or the Neutral Planner's memory or prompt.",
        }),
        h("li", {
          text: "Zero credentials on Sprite disk: Box OAuth tokens and the Google Gemini API key stay inside Fly's Connector Gateway (secretsInEnv = 0).",
        }),
        h("li", {
          text: "Unlinkable salted hashes & 409 rerun lock: Wire packets and Box receipts use separate random-salted SHA-256 IDs so nobody can match a receipt back to a wire packet, and each Sprite locks every outingId on NVMe disk (HTTP 409 on duplicate re-runs) to stop differencing attacks.",
        }),
        h("li", {
          text: "Dedicated Box audit folder: After every plan, each Sprite uploads unsaid-receipt-<session>.md into a separate Unsaid-Audit-Receipts/ folder in its owner's Box account so audit receipts never crowd out private notes.",
        }),
        h("li", {
          text: "Scales from 3 to 4+ Sprites in one edit: This build runs inside Fly's 3-Sprite Free cap and scales to 4+ friends by adding one character entry to config/characters.json.",
        })
      )
    )
  );

  root.append(wrap);
}

export function unmount() {}

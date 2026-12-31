# Unsaid — Fly.io Hack-mas 2026 Project Plan

> **Tagline:** Plan together without spilling anyone's secret.  
> **Opening Hook:** *"We told normal AI agents to keep a secret in a group chat. They gave it away 10 times out of 10. So we built Unsaid."*

---

## 1. Hackathon Targets & Constraints

- **Event:** Fly.io Hack-mas 2026 (Dec 26, 2026 – Jan 1, 2027, Midnight PST)
- **Primary Prize Targets:**
  - **Grand Prize (\$2,500):** Best overall personal AI agent running on Fly.io Sprites + Sprites Connectors
  - **Box Partner Prize (\$1,500):** Deep, authentic integration with Box via Sprites Connectors (reading sensitive personal files + writing auditable sharing receipts back to Box)
  - **Optional Phase-2 Stretch:** **Deepgram** Sprites Connector for voice input ("whisper your limit off-the-record") and audio readout of the final plan (accessibility + Deepgram judge appeal)
- **Current Tier Budget:** **3-Sprite Free Cap** for initial build (no credit card required). Architecture is strictly data-driven (`config/characters.json`) so upgrading from 3 friends to 4+ Sprites later is a 1-entry config change + 1 deploy command.

---

## 2. The Core Concept

Three (or more) friends or family members are planning a holiday / New Year's outing together. Each person has private documents sitting in **their own Box account** — a bank overdraft alert, a clinic appointment letter, a holiday shift rota, or a normal receipt.

Instead of putting everyone's sensitive life details into one shared group chat or one central AI context window:

1. **Each person has their own personal agent running on their own hardware-isolated Fly.io Sprite.**
2. **Each Sprite can ONLY access that person's Box account** via a dedicated **Sprites Connector** with a **deny-by-default access policy** (Box OAuth tokens never touch the Sprite's disk or env).
3. Inside the Sprite, the personal agent reads the private Box files and extracts **only bare, typed constraints** (e.g., `max_budget_usd: 25`, `blocked_days: ["Saturday"]`) — **no reason field, no free-text prose**.
4. **Human Confirmation Gate:** The user sees the exact minimal JSON payload about to leave their Sprite and confirms (or edits) it before anything crosses the boundary — preventing silent extraction misses.
5. **Anonymous Deterministic Merge:** Only stripped, shuffled constraint tuples leave the Sprites. The Neutral Planner intersects them **deterministically in code** (`min` budget, `union` blocked days, `union` accessibility/dietary requirements) and hands *only the single merged anonymous spec* to an LLM to write one warm, natural plan.
6. **Auditable Box Receipt:** Each personal Sprite writes an immutable receipt (`unsaid-receipt-<session>.md`) back into its owner's Box folder showing the exact bytes that left their Sprite alongside the final plan.
7. **Playable Demo + Baseline Comparison:** Judges play one of the friends, inspect the live **Wiretap** + **"Prove Isolation" (`403` cross-read test)**, try to guess *whose* secret shaped the plan, and compare Unsaid side-by-side against **Normal Group-Chat AI** (where agents leak the secret holder 10/10 times).

---

## 3. Architecture (3-Sprite Free-Cap MVP -> 4+ Scalable)

```
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│  Sprite 1: Maya  │  │  Sprite 2: Dev   │  │  Sprite 3: Sam   │
│  (unsaid-maya)   │  │  (unsaid-dev)    │  │  (unsaid-sam)    │
│                  │  │                  │  │                  │
│  Connector:      │  │  Connector:      │  │  Connector:      │
│  Box (Maya ONLY) │  │  Box (Dev ONLY)  │  │  Box (Sam ONLY)  │
│  [Deny Dev/Sam]  │  │  [Deny Maya/Sam] │  │  [Deny Maya/Dev] │
└────────┬─────────┘  └────────┬─────────┘  └────────┬─────────┘
         │ bare JSON           │ bare JSON           │ bare JSON
         │ (user confirmed)    │ (user confirmed)    │ (user confirmed)
         └─────────────────────┼─────────────────────┘
                               ▼
            ┌──────────────────────────────────────┐
            │   Unsaid Neutral Planner & Game App  │
            │   (Web UI + Orchestrator outside     │
            │    Sprites to stay within 3-Sprite   │
            │    free cap; deployable on Fly Apps) │
            │                                      │
            │  1. Strips IDs & shuffles tuples     │
            │  2. Deterministic constraint solver  │
            │  3. LLM renders ONE warm plan        │
            │  4. Baseline leak comparison engine  │
            │  5. Deduction game + Wiretap UI      │
            └──────────────────────────────────────┘
                               │ final plan only
                               ▼
         Each Sprite writes Audit Receipt back to its own Box
```

### Scaling to 4+ Sprites Later
- Add `unsaid-priya` to `config/characters.json`, connect Priya's Box account with a scoped Connector policy, and run `scripts/deploy-sprites.sh`.
- Zero application code changes required. Moving from 3 friends -> 4 friends reduces random-guess odds for an unconstrained player from 50% (1 of 2 others) to 33% (1 of 3 others).

---

## 4. Per-Sprite Agent Contract (`sprite-agent/`)

Each personal Sprite runs a lightweight Node.js HTTP service registered via `sprite-env service register`:

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Returns Sprite name, character display name, active Box connector ID, and uptime. |
| `GET /box/files` | Lists files in this character's private Box folder through the Sprites Connector gateway (never exposes tokens). |
| `POST /extract` | Reads this character's private Box files (plus optional user-supplied custom note written to Box), extracts strict typed `ConstraintPayload` JSON with zero reason text, and returns a draft for user confirmation (never forwarded automatically). |
| `POST /seal` | Accepts the user-confirmed `ConstraintPayload`, validates strict schema (rejects any extra keys/strings), records an audit hash locally, and returns ONLY the sanitized anonymous constraint object + exact byte size. |
| `POST /receipt` | Writes a human-readable + JSON Audit Receipt back into this character's Box folder via the Box Connector and returns the Box file ID/timestamp. |
| `POST /proof/cross-read` | **Live Isolation Proof:** Attempts to query *another* character's Box connector ID from inside this Sprite and returns the raw HTTP `403` / gateway denial from Fly Sprites. |

### Strict Typed Schema (All That Ever Leaves a Sprite)
```json
{
  "max_budget_usd": 25,
  "blocked_days": ["Fri", "Sat"],
  "max_travel_min": 25,
  "alcohol_free": true,
  "dietary": ["vegetarian"],
  "step_free_access": false
}
```
No `name`, no `reason`, no `notes`, no raw document quotes.

---

## 5. Honest Threat Model & Empirical Findings (To Highlight in README & Video)

1. **Why separate Sprites (not one shared agent):** A single shared agent holding everyone's bank statements and medical letters is a honeypot — one prompt injection or context leak exposes all raw documents. With per-user Sprites + deny-by-default Sprites Connector policies, Alice's documents never enter Bob's Sprite or the Neutral Planner's memory, disk, or prompt.
2. **One plan, once:** Re-running the planner with one person removed exposes the secret holder ~83% of the time. Unsaid locks a session to one published plan.
3. **3+ people minimum:** With 2 people, the other person always knows it was you. With 3 people (Free cap), an unconstrained player faces 50/50 uncertainty; with 4 people, ~35% (vs 33% pure chance).
4. **Bayesian reality:** Prior suspicions still update (a 50% hunch rises to ~69% after a low-budget plan). We state this openly rather than overclaiming magic cryptography.
5. **Demo vs Production Org Boundary:** In production, each user runs their personal Sprite in their own Fly organization so no single admin controls multiple Box connectors. In this single-URL hackathon demo, all Sprites run inside one Fly org with strict per-Sprite deny-by-default Connector policies demonstrating the isolation boundary.

---

## 6. Execution Phases & Milestones

### Phase 0: Technical Gate Check (First 30 Minutes — Mandatory Before App Code)
- [ ] Install `sprite` CLI and `flyctl` locally.
- [ ] Authenticate `sprite login` and `fly auth login` against the user's Fly.io Personal org.
- [ ] Create 1 test Sprite and inspect `sprite-env connectors` + gateway URL format.
- [ ] Verify whether one Fly org supports **3 distinct Box Connectors** (one per character Box account) with **per-Sprite deny-by-default access policies**.
- [ ] Confirm a Sprite can read a file from its allowed Box connector, write a receipt back to Box, and gets **blocked (`403`)** when attempting to call another character's Box connector.
- *(Fallback if Fly org limits to 1 Box connection per org: create 3 separate free Fly orgs — 1 Sprite + 1 Box connector per org — or confirm Box folder/service-account scoping; we'll decide immediately based on the live test result!)*

### Phase 1: Provision 3 Character Sprites & Box Vaults
- [ ] Create 3 realistic character personas & Box accounts (e.g., **Maya**, **Dev**, **Sam**) with rich holiday-planning scenarios:
  - **Scenario A ("New Year's Weekend Dinner & Hangout"):**
    - Maya: `$1,140` surprise dental/clinic invoice + checking balance `$94` -> `max_budget_usd: 25`
    - Dev: Hospital/retail holiday overtime shift rota covering Fri/Sat -> `blocked_days: ["Fri", "Sat"]`
    - Sam: Completely open schedule & normal budget (or quiet recovery / `alcohol_free: true` in Scenario B)
  - Allow the player to pick any character OR **drop their own private note into their character's Box** to test live arbitrary extraction.
- [ ] Build `sprite-agent/` service (Node.js, zero secrets on disk, uses Sprites Connector gateway for Box + LLM).
- [ ] Deploy `sprite-agent/` to `unsaid-maya`, `unsaid-dev`, `unsaid-sam` and register HTTP services.
- [ ] Verify live cross-read `403` isolation proof between Sprites.

### Phase 2: Neutral Planner, Deterministic Solver & Baseline Leak Engine
- [ ] Build `web/` (Next.js or Vite + Node Express/Hono API) serving both the Neutral Planner API and the interactive Game UI.
- [ ] Implement deterministic constraint intersection + anonymous LLM plan writer.
- [ ] Implement **"Normal Group-Chat AI" Baseline Mode** (3 conversational agents instructed *"plan dinner, do NOT reveal your private reason"* + Observer LLM that guesses who had the secret and why) so judges can watch the real leak side-by-side.
- [ ] Implement Box Audit Receipt dispatch back to all 3 Sprites.

### Phase 3: Playable Deduction Game & Wiretap UI
- [ ] Build a clean, editorial, high-contrast UI featuring:
  1. **Character Selector & Scenario Picker**
  2. **Your Private Box Vault** (live files read from your Sprite's Box connector + optional custom private note upload)
  3. **Human Confirmation Gate** (inspect/edit bare JSON constraints -> *Seal & Send*)
  4. **Live Split-Screen Wiretap & Isolation Inspector** (animated anonymous constraint chips, exact byte inspector, live **"Try Cross-Read" `403` button**, and Box Audit Receipt links)
  5. **The Deduction Game** (read final plan -> guess who shaped it & why -> reveal truth + AI Observer score)
  6. **Side-by-Side Comparison Tab:** *Normal Group-Chat AI (Leaked)* vs *Unsaid (Sealed)*

### Phase 4: Stretch Goal & Deployment
- [ ] Deploy the web coordinator publicly (Fly.io App via `fly deploy` or Vercel) connected to the 3 live Sprites.
- [ ] Handle Sprite cold-wake gracefully (instant wake status indicator).
- [ ] *(Stretch, only after core is rock-solid)* Add **Deepgram Sprites Connector** for voice constraint input + audio plan readout.
- [ ] Polish `README.md` with architecture diagram, honest threat model, empirical benchmark table, and setup instructions.

### Phase 5: Demo Video & Submission (Before Jan 1 Midnight PST)
- [ ] Record a tight 60–90 second demo video:
  - 0:00–0:10: *"We told normal AI agents to keep a secret. They gave it away 10/10 times."* (show baseline leak)
  - 0:10–0:35: Live walkthrough of Unsaid — 3 isolated Sprites, 3 Box accounts, live `403` cross-read isolation proof, human confirmation gate
  - 0:35–0:65: Anonymous merge -> natural plan -> guessing game reveal -> Audit Receipt written back to Box
  - 0:65–0:80: Honest privacy benchmarks + link to live playable demo & GitHub repo
- [ ] Post demo video on X / Bluesky / LinkedIn tagging `@flydotio` (`#Hackmas`).
- [ ] Submit repo URL, live demo URL, and crisp 1–2 sentence description via the official Hack-mas submission form.

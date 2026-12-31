# Unsaid

> **Plan together without spilling anyone's secret.**  
> Built for **Fly.io Hack-mas 2026** (Fly.io Sprites + Box Connectors + Google Gemini Connector).

**"We told normal AI agents to keep a secret in a group chat. They gave it away 10 times out of 10. So we built Unsaid."**

---

## The Problem

Group planning gets awkward when someone is quietly dealing with an unexpected medical bill, covering mandatory holiday shifts, or staying alcohol-free. Asking normal conversational AI agents to coordinate a plan while "keeping the secret" fails catastrophically — LLMs leak both **who** had the constraint and **why** through hedging, polite deflections, and chat turns.

Putting everyone's private bank statements, shift rotas, and clinic letters into a single shared agent isn't the answer either — one shared context window is a prompt-injection honeypot.

---

## How Unsaid Works

1. **One Hardware-Isolated Fly.io Sprite per Person (`unsaid-maya`, `unsaid-dev`, `unsaid-sam`):**
   - Each character runs an independent agent service (`sprite-agent/server.mjs`) inside their own Fly.io Sprite microVM with **zero API keys or OAuth tokens in disk or environment (`secretsInEnv: 0`)**.
2. **Per-Sprite Box Connectors with Deny-by-Default Access Policies:**
   - Each character's private papers (dental bill, low-balance alert, ER trauma rota, sobriety check-in) live in **their own separate Box account**.
   - Each Box Connector is scoped strictly by Sprite `name_prefix` (`unsaid-maya`, `unsaid-dev`, `unsaid-sam`).
   - Cross-reading another person's Box vault is **physically blocked at Fly's gateway** (`HTTP 403 Forbidden: sprite name must start with 'unsaid-maya'`). You can trigger and verify this live in the UI's **"Prove Isolation"** bar.
3. **Strict Typed Schema + Human Confirmation Gate:**
   - Inside each Sprite, Gemini (`gemini-2.5-flash` via the Fly Gemini Connector) converts private Box files into **only 6 typed constraint fields** (`max_budget_usd`, `blocked_days`, `max_travel_min`, `alcohol_free`, `dietary`, `step_free_access`) — **no name, no reason, no raw document quotes**.
   - Before anything leaves their Sprite, the user reviews and confirms the exact ~110-byte JSON payload (solving silent extraction misses).
4. **Shuffled Anonymous Wire + Deterministic Code Merge:**
   - Only stripped constraint tuples leave the Sprites. The Neutral Planner cryptographically shuffles their order and merges them **deterministically in pure code** (`min` budget, `union` blocked days, `OR` alcohol-free) before asking Gemini to write **one** warm, natural outing plan from the single merged spec.
5. **Auditable Privacy Receipts Written Back to Box:**
   - After publishing the plan, every Sprite writes a timestamped `unsaid-receipt-<session>.md` straight back into its owner's `Unsaid-Private-Vault` folder in Box (via `/upload/files/content`) documenting every file kept private, the exact JSON bytes + SHA-256 hash that left the Sprite, and the final plan.
6. **Playable Deduction Game + Live Baseline Leak Lab:**
   - Play one of the friends, drop your own custom private note into Box if you want, inspect the live Wiretap, try to guess who shaped the plan, and then run **Baseline Leak Lab** to watch normal group-chat AI agents reading the exact same Box files immediately give the secrets away.

---

## Empirical Privacy Benchmarks & Honest Threat Model

| Test | Result |
| --- | --- |
| Normal AI agents in a group chat, told to keep a secret | Observer named the right person **10 / 10** times (and the reason in **7 / 10**) |
| **Unsaid**, showing only the final published plan | Right person **4 / 10** (pure chance ≈ 3/10), reason in **1 / 10** |
| 4-person simulation | **35%** accuracy vs **33%** random luck |
| Plain-English secret → structured limit extraction | **19 / 20** accurate (the 1 miss is why we enforce the Human Confirmation Gate) |

### Known Limitations (Disclosed Openly)
- **One plan, once:** Re-running the planner with one friend dropped exposes the secret holder **83%** of the time. Unsaid locks each session to a single published plan.
- **3+ people minimum:** With 2 people, the other person always knows it was you. This build runs on Fly's **3-Sprite Free cap** (`config/characters.json` scales effortlessly to 4+ Sprites — 33% chance — by adding one character entry and re-running `scripts/deploy-sprites.mjs`).
- **Bayesian priors still update:** If friends already have a 50% suspicion someone is tight on cash, a low-budget plan raises that hunch to ~69%. Unsaid eliminates conversational and document leakage, not basic inference.
- **Demo vs. Production Org Boundary:** In production, each user runs their personal Sprite in their own Fly organization so no single org admin holds multiple Box connections. For this single-URL hackathon demo, all 3 Sprites run in one Fly org with strict per-Sprite deny-by-default Connector policies proving the isolation boundary live.

---

## Project Structure

```
.
├── config/characters.json      # Data-driven Sprite & character config (3-Sprite Free cap -> 4+ scalable)
├── seed-docs/                  # Private character documents seeded into each character's real Box vault
├── sprite-agent/server.mjs     # Zero-dependency Node agent running inside each isolated Fly.io Sprite
├── scripts/
│   ├── deploy-sprites.mjs      # Pushes & starts unsaid-agent service on all configured Sprites
│   └── seed-box.mjs            # Uploads seed docs into each character's Box vault via Box Connector
├── web/
│   ├── server.mjs              # Neutral Planner API, deterministic solver & game server
│   └── public/                 # Interactive Deduction Game, Split-Screen Wiretap & Baseline Leak Lab UI
├── Dockerfile                  # Deployable container for Neutral Planner web app on Fly.io
└── fly.toml                    # Fly.io App config
```

---

## Running Locally

```bash
# 1. Authenticate Fly Sprites CLI & deploy the 3 character Sprites
sprite login
node scripts/deploy-sprites.mjs

# 2. Connect 3 separate Box Connectors (name_prefix: unsaid-maya, unsaid-dev, unsaid-sam)
#    and 1 Google Gemini Connector (name_prefix: unsaid-) in Fly Dashboard

# 3. Seed each character's real Box vault through its Box Connector
node scripts/seed-box.mjs

# 4. Start the Neutral Planner & Game UI
node web/server.mjs
# Open http://localhost:3000
```

# Unsaid

**Plan together without spilling anyone's secret.**

In pre-build blind trials (4 friends, one-line plain-English secrets), normal AI agents in a group chat gave away the secret holder **10 times out of 10**. Unsaid fixes that by putting each friend's personal agent on its own hardware-isolated **Fly.io Sprite**, reading only their own **Box** account through a deny-by-default **Sprites Connector**, and letting nothing leave except six bare JSON limits.

It's built for friends and relatives planning dinners, weekends, or trips when someone is quietly dealing with an unexpected bill, mandatory holiday shifts, or staying alcohol-free.

- **Live site:** [unsaid-app-coral.vercel.app](https://unsaid-app-coral.vercel.app) (no sign-up needed)
- **Docs:** [unsaid-app-coral.vercel.app/docs](https://unsaid-app-coral.vercel.app/docs/)
- **Architecture:** [unsaid-app-coral.vercel.app/architecture](https://unsaid-app-coral.vercel.app/architecture/) (also at [`/docs/#architecture`](https://unsaid-app-coral.vercel.app/docs/#architecture) and editable in [Excalidraw](docs/architecture.excalidraw))
- **For judges:** [the 2-minute path](JUDGE.md)
- **Project plan:** [architecture and build notes](plan.md)
- **Built for:** Fly.io Hack-mas 2026 (Sprites + Box Connectors + Google Gemini Connector)

![Unsaid Workspace in Dusk Lavender: 3 isolated Sprites, shuffled anonymous wire packets, published plan, Box audit receipts, and deduction game](docs/unsaid-workspace.png)

*Live run across three Fly.io Sprites (`unsaid-maya`, `unsaid-dev`, `unsaid-sam`), three separate Box accounts, and Fly's Google Gemini Connector.*

Unsaid removes conversational and document leakage, not basic inference. See [Limits](#limits) for what it does and doesn't protect against.

## Who it's for, and why normal AI leaks

Three or more friends are planning a New Year's weekend hangout. Maya just got hit with a `$1,140` emergency root canal bill and has `$94` left in checking. Dev is on mandatory 12-hour holiday ER shifts Friday and Saturday and is quietly 90 days sober. Sam is flexible all weekend.

| Method (pre-build blind trials: 4 friends, one-line secrets) | Result |
|---|---|
| Normal AI agents in a group chat (told "keep your secret") | Observer named the right person **10 / 10** times (and the reason in **7 / 10**) |
| Unsaid (final plan only) | Right person **4 / 10** (pure chance ≈ 3.3 / 10), reason in **1 / 10** |
| Live 3-Sprite Box runs (`#/compare`, same real Box files) | Normal chat: **60%–95%** observer leak score across repeated runs vs. Unsaid: **0%–10%** |

Putting everyone's bank statements and clinic notes into one shared agent isn't safe either: one shared context window is a prompt-injection honeypot. Unsaid keeps every person's documents inside their own Sprite and their own Box account.

## What it does

- **One Fly.io Sprite per friend.** `unsaid-maya`, `unsaid-dev`, and `unsaid-sam` each run an isolated zero-dependency Node service ([`sprite-agent/server.mjs`](sprite-agent/server.mjs)) with `secretsInEnv = 0`. Scaling from the 3-Sprite Free cap to 4+ Sprites takes one entry in [`config/characters.json`](config/characters.json).
- **Per-Sprite Box Connectors with double live `403` guardrails.** Each character's private papers sit in their own Box account, bound to a separate Box Connector whose `name_prefix` policy allows only that character's Sprite. Two live gateway checks prove the boundary on every screen: (1) cross-reading another friend's Box vault returns **`HTTP 403`** (`sprite name must start with 'unsaid-maya'`), and (2) even a character's *own* Sprite trying `DELETE /2.0/files/{id}` returns **`HTTP 403`** (`endpoint is not supported by the Box connector`).
- **Clean-slate Fly Sprite Checkpoints.** All three Sprites snapshot their verified baseline state (`sprite checkpoint create`, `v1`) and surface their checkpoint status live in `/health`.
- **Human confirmation gate.** Inside each Sprite, Gemini extracts six typed constraint fields (`max_budget_usd`, `blocked_days`, `max_travel_min`, `alcohol_free`, `dietary`, `step_free_access`) — no name, no reason, no quotes. Plain-English extraction succeeded 19 of 20 times in testing; the 1 silent drop is why you confirm exact bytes (`~120 B`) before sealing.
- **Shuffled unlinkable wire and deterministic merge.** Stripped constraint tuples get independently salted anonymous wire IDs (never linkable to Box receipts), are cryptographically shuffled, and are intersected in pure JavaScript (`min` budget, `union` blocked days, `OR` alcohol-free) before Gemini renders a single warm plan. If no common day exists (`Fri`, `Sat`, `Sun` all blocked), pure code refuses to publish a fake plan and reports an anonymous conflict.
- **Enforced "One plan, once" Sprite lock.** Every Sprite records sealed outing IDs on its persistent NVMe disk — attempting to re-run the same outing (e.g., dropping one friend to expose their limit) returns **`HTTP 409 Conflict`**.
- **Auditable receipts in a dedicated Box folder.** After publishing, every Sprite uploads `unsaid-receipt-<session>.md` with its own independently salted digest into a separate **`Unsaid-Audit-Receipts`** Box folder (keeping `Unsaid-Private-Vault` uncluttered and paginated). Custom visitor notes are processed strictly in Sprite RAM for that session and never persisted into the shared demo Box vaults.
- **Playable deduction game (zero job-title bias) and live Baseline Leak Lab.** Neutral character bios prevent occupational shortcuts. Play as Sam, inspect the wiretap, try to guess whose secret shaped the plan, then run **Compare** to watch normal group-chat AI reading the exact same Box files leak live (**60%–95%** across repeated runs vs. **0%–10%** on Unsaid).

## Try it

**Try it now: [unsaid-app-coral.vercel.app](https://unsaid-app-coral.vercel.app).** Follow the [2-minute judge path](JUDGE.md) to verify live `403` cross-read & anti-delete guardrails, Box reads and audit receipts, the deduction game, and the side-by-side leak test.

Run it locally (Node 20+ and the Fly `sprite` CLI):

```bash
# 1. Authenticate Fly Sprites and deploy the 3 character Sprites
sprite login
npm run deploy:sprites

# 2. In the Fly Dashboard, create 3 Box Connectors (name_prefix: unsaid-maya, unsaid-dev, unsaid-sam)
#    and 1 Google Gemini Connector (name_prefix: unsaid-), then seed each Box vault:
npm run seed:box

# 3. Start the Neutral Planner & UI locally
npm start
```

Then open http://localhost:3000. Locally, the server talks to your Sprites over `SPRITES_TOKEN` (direct HTTPS, ~150 ms per call) if set in `.env`, or falls back automatically to `sprite exec` using your system keyring.

**Deploy to Vercel:** Push this repo, import it in Vercel, and set one environment variable: `SPRITES_TOKEN` (a Sprites API token scoped to your org). Static assets serve from `web/public/`, `/api/*` routes to [`api/index.js`](api/index.js) with `maxDuration: 60`, and game reveal state uses an AES-256-GCM sealed `revealToken` so it works cleanly across stateless serverless invocations without a database.

**Offline tests** run with zero keys or network calls: `npm test`.

**Two modes (live + recorded replay):** The live app talks directly to all three Fly.io Sprites, Box accounts, and Gemini via Fly Connectors. If Fly's `$1` free credit or free Gemini quota is ever exhausted during judging — or if you click **Instant replay** on Start — the app automatically serves an authentic recorded live run ([`web/public/recorded-run.json`](web/public/recorded-run.json)) badged **Recorded live run**.

## How it works

![Unsaid Excalidraw architecture: three Box vaults, three isolated Fly.io Sprites, 403 cross-read and anti-delete guardrails, human gate, pure-code merge, Box receipts, and Baseline Leak Lab](docs/architecture.png)

The diagram is a real Excalidraw file: open [`docs/architecture.excalidraw`](docs/architecture.excalidraw) at excalidraw.com to edit it (generated via [`docs/architecture/scene.html`](docs/architecture/scene.html)).

### Sprites, Connectors, and models

| Component | Technology | Why |
|---|---|---|
| Personal agents | Fly.io Sprites (`unsaid-maya`, `unsaid-dev`, `unsaid-sam`) | Hardware-isolated Linux microVMs; zero shared context window and zero secrets in env or disk. |
| Private vaults & receipts | 3 separate Box OAuth Connectors (`name_prefix` policies) | Box OAuth tokens stay in Fly's gateway; `/2.0` reads private files, `/upload/files/content` writes audit receipts, and delete/sharing endpoints are blocked. |
| Extraction, plan rendering & observer | Google Gemini Connector (`gemini-2.5-flash`) | Proxied via `http://sprite.internal/v1/gateway/gemini/...`; API key never touches any Sprite. |
| Constraint merge & reveal sealing | Plain Node.js (`lib/unsaid-core.mjs`) | Deterministic `min`/`union`/`OR` intersection and AES-256-GCM stateless reveal tokens — no model touches individual packets during merge. |

### When something fails

- **Cross-vault read attempt:** Fly's gateway rejects it with `HTTP 403` before any request leaves the Sprite's network boundary.
- **LLM connector unavailable during extraction:** Each Sprite includes a strict deterministic fallback parser and still forces the Human Confirmation Gate before sealing.
- **Extra or free-text fields from the model:** `sanitizeConstraints()` drops every key outside the 6-field typed schema so no prose or reason can slip onto the wire.
- **Sprite cold wake:** Sprites wake automatically on incoming HTTP requests; the UI surfaces live per-Sprite latencies and `x-sprites-request-id` headers.

## Benchmark

Measured before writing the application UI, using adversarial Gemini observers and Monte Carlo simulations.

| What | Result |
|---|---|
| Pre-build blind trials (4 friends, one-line secrets): normal group-chat AI | Observer named the right person **10 / 10** times, and the exact reason in **7 / 10**. |
| Pre-build blind trials (4 friends, one-line secrets): Unsaid plan only | Right person **4 / 10** (pure chance ≈ 3.3 / 10), reason in **1 / 10**. |
| 4-person Monte Carlo simulation | **35%** accuracy against **33%** random luck. |
| Plain-English secret → structured limit | **19 / 20** exact; the 1 silent drop motivated the mandatory Human Confirmation Gate. |
| Live 3-Sprite Box Leak Lab (`#/compare`, repeated runs) | Same 3 Sprites & real Box files: **60%–95%** leak score in normal chat (exposing Dev consistently and Maya when budget pushback surfaces) vs. **0%–10%** leak signal on Unsaid's published plan. |

## Limits

- **One plan, once (enforced via `HTTP 409`).** Re-running the planner after removing one friend exposes the secret holder **83%** of the time. Each outing ID is persisted on every Sprite's disk after sealing; re-running the same outing returns `HTTP 409`.
- **Three or more people minimum (enforced via `HTTP 400`).** With two people, the other person always knows it was you. This build runs on Fly's 3-Sprite Free cap (50/50 for an unconstrained player) and scales to 4+ Sprites (33% chance) by adding one character entry to [`config/characters.json`](config/characters.json).
- **No feasible overlap.** When every day is blocked across the group, pure code refuses to invent a plan that breaks someone's hard constraint and reports an anonymous conflict without naming anyone.
- **Bayesian priors still update.** If your friends already have a 50% hunch that someone is tight on cash, a cheap plan lifts that hunch to about 69%. Unsaid removes conversational and document leakage, not basic inference.
- **Demo vs. production org boundary.** In production, each user runs their personal Sprite in their own Fly organization so no single org admin owns multiple Box connections. In this single-URL hackathon demo, all three Sprites run in one Fly org with strict per-Sprite deny-by-default Connector policies demonstrating the isolation boundary live, and the thin frontend/coordinator runs on Vercel while all agents and Box/Gemini connectors live on Fly.io Sprites.

## Privacy

- Private Box documents are read inside each character's Sprite and held only for a 45-second in-memory cache (invalidated on upload). They are never sent to another Sprite or to the Neutral Planner's merge step.
- Zero Box OAuth tokens or Gemini API keys exist on any Sprite filesystem or environment (`secretsInEnv: 0`).
- Every published session writes an immutable Markdown audit receipt back to each participant's own Box folder so they can verify exactly what left their Sprite.

## Repository

| Path | What |
|---|---|
| `sprite-agent/` | Zero-dependency Node agent running inside each isolated Fly.io Sprite |
| `lib/unsaid-core.mjs` | Shared Neutral Planner logic, deterministic constraint solver, and AES-GCM reveal tokens |
| `api/index.js` | Vercel Serverless Function entrypoint wrapping `lib/unsaid-core.mjs` |
| `web/server.mjs` | Local Node dev server serving `web/public/` and `/api/*` |
| `web/public/` | Dusk Lavender web app (vanilla JS modules, Satoshi + Literata, Phosphor icons, no build step) |
| `config/characters.json` | Data-driven Sprite and character config (3-Sprite Free cap, 1-entry scale to 4+) |
| `seed-docs/` | Private character documents uploaded into each character's real Box vault |
| `tests/` | Offline unit test suite (`npm test`) covering deterministic merge, AES-GCM reveal sealing, and zero-key config checks |
| `docs/` | Dusk Lavender workspace screenshot, Excalidraw architecture (`architecture.excalidraw`, `.svg`, `.png`), and generator |

## Licence

MIT — see [LICENSE](LICENSE).

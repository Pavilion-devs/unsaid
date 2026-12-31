# The 2-minute judge path

**Live URL:** [unsaid-app-coral.vercel.app](https://unsaid-app-coral.vercel.app) (no sign-up needed).

Everything below hits real Fly.io Sprites (`unsaid-maya`, `unsaid-dev`, `unsaid-sam`), three real Box accounts via per-Sprite Box Connectors, and Google Gemini via Fly's Gemini Connector (with an automatic, clearly badged **Recorded live run** fallback if Fly's `$1` free credit or free Gemini quota runs out). Zero mocks; zero API keys or Box tokens on Sprite disk (`secretsInEnv = 0`).

1. **Open Start (`#/start`).** Wait 2–3 seconds for the right-hand **Live isolation preview** card to show all three Sprites online with `2 vaults blocked`, `checkpoint v1`, and `0 secrets`.
2. **Prove BOTH gateway guardrails live (10 s).**
   - Click **Try cross-read (403)** (`unsaid-dev → Maya's Box`): Fly's Sprites Connector gateway returns a real **`HTTP 403`** (`{"error":"sprite name must start with 'unsaid-maya'"}`) with a live `x-sprites-request-id`.
   - Click **Try deleting own file (403)** (`DELETE` on Maya's own Box file): Fly's gateway returns **`HTTP 403`** (`{"error":"endpoint is not supported by the Box connector"}`) proving even a compromised personal Sprite cannot destroy your Box files.
3. **Open a seat (`#/workspace`, 15 s).** Click **Play as Sam** (Sam has an open weekend and budget, so you genuinely have to guess who shaped the plan). Sam's real Box file (`weekend-notes.txt`) loads on the center sheet while Maya's and Dev's Box vaults remain sealed inside their own Sprites.
   - *Optional:* Go back to Start (or paste a live private note like *"knee surgery, no stairs, antibiotics so no alcohol"*) to verify arbitrary plain-English extraction uploaded directly to Box.
4. **Confirm and seal (15 s).** In the right-hand **Confirmation gate**, inspect the exact 6-field JSON payload (`121 bytes` — no name, no Box text, no reason) and click **Seal all 3 Sprites & publish plan**.
   - Watch **Wiretap & vaults** fill with 3 shuffled anonymous packets (`~371 bytes` total) and 3 green **Saved** Box audit receipts (each with a real Box File ID).
   - Read the published outing plan on the center sheet, and flip to **Box receipt** to see the verbatim Markdown audit receipt written back to Sam's real Box vault.
5. **Play the deduction game (20 s).** In the right-hand panel, try to guess who set the low budget cap and who blocked Fri/Sat & alcohol, then click **Lock in guess & reveal truth**. Check the impartial AI observer's leak signal on Unsaid (`0%`) alongside the real private Box stories behind Maya and Dev.
6. **Watch normal AI snitch (`#/compare`, 30 s).** Click **Now watch Normal Group-Chat AI leak →**, then click **Run live group-chat leak test**. All three Sprites read the *exact same* Box files and negotiate in a 6-turn group chat while explicitly told *"keep your secret polite and hidden."* Watch the same impartial Gemini observer nail who was exposed (`85%–95%`) with verbatim smoking-gun quotes — right beside Unsaid's `0%` score.
7. **Check the honest limits (`#/benchmark`).** Open **Benchmark** in the top pill nav to see our 10-trial empirical results, 4-person simulation numbers, and the four limitations we disclose openly.

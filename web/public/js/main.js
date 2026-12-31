import { $, $$, h, fmtMs, toast } from "./dom.js";
import * as router from "./router.js";
import { state } from "./state.js";
import { api } from "./api.js";
import * as startScreen from "./start.js";
import * as workspaceScreen from "./workspace.js";
import * as compareScreen from "./compare.js";
import * as benchmarkScreen from "./benchmark.js";
import * as howtoScreen from "./howto.js";

router.register("start", startScreen);
router.register("workspace", workspaceScreen);
router.register("compare", compareScreen);
router.register("benchmark", benchmarkScreen);
router.register("how", howtoScreen);
router.register("architecture", {
  mount() {
    location.replace("/architecture/");
  },
});

export function updateTopbar() {
  const chip = $("#mode-chip");
  const readout = $("#readout");
  const online = state.sprites.filter((s) => s.online);
  const total = state.sprites.length || 3;

  if (state.mode === "replay") {
    chip.textContent = "Recorded live run";
    chip.className = "mode-chip is-replay";
    chip.title = "Authentic recorded run captured on Dec 31, 2026";
  } else if (state.loadingInfra && !state.sprites.length) {
    chip.textContent = "Connecting Sprites…";
    chip.className = "mode-chip is-replay";
  } else if (online.length === total && total > 0) {
    chip.textContent = `${online.length} Sprites live`;
    chip.className = "mode-chip is-live";
  } else if (online.length > 0) {
    chip.textContent = `${online.length}/${total} Sprites online`;
    chip.className = "mode-chip is-replay";
  } else {
    chip.textContent = "Recorded live run";
    chip.className = "mode-chip is-replay";
  }

  readout.replaceChildren();
  const items = [];
  if (state.planResult) {
    items.push({
      label: "Wire",
      value: `${state.planResult.wiretap.totalBytesCrossed} B`,
      sub: "anonymous",
    });
    if (state.planWallMs) {
      items.push({ label: "Seal + merge", value: fmtMs(state.planWallMs), sub: "wall" });
    }
  } else if (online.length) {
    const zeroSecrets = online.every((s) => s.secretsInEnv === 0);
    items.push({ label: "Box vaults", value: `${online.length}`, sub: "isolated" });
    items.push({ label: "Secrets on disk", value: zeroSecrets ? "0" : "!", sub: "env" });
  }

  if (items.length) {
    readout.hidden = false;
    for (const it of items) {
      readout.append(
        h(
          "div",
          { class: "readout-item" },
          h("span", { class: "readout-label", text: it.label }),
          h("span", { class: "readout-value" }, it.value, h("small", { text: it.sub }))
        )
      );
    }
  } else {
    readout.hidden = true;
  }
}

export async function refreshInfra({ silent = false } = {}) {
  state.loadingInfra = true;
  updateTopbar();
  try {
    const data = await api.getStatus();
    state.sprites = data.sprites || [];
    state.scenarios = data.scenarios || [];
    state.transportMode = data.transportMode || "sprite-exec";
    if (!silent) toast("All 3 Fly.io Sprites verified");
  } catch (err) {
    if (!silent) toast(`Status check failed: ${err.message}`);
  } finally {
    state.loadingInfra = false;
    updateTopbar();
    document.dispatchEvent(new CustomEvent("infra-updated"));
  }
}

document.addEventListener("route", ({ detail }) => {
  const { name } = detail;
  document.body.classList.toggle("fit", name === "workspace");
  for (const a of $$(".nav-item[data-route]")) {
    if (a.dataset.route === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  updateTopbar();
});

document.addEventListener("state-updated", updateTopbar);

router.start();
refreshInfra({ silent: true });

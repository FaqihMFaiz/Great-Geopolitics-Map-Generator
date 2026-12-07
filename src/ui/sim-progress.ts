import { nextPaint } from "@/app/loading";
import {
  EconomySimulation,
  SIMULATION_PHASES,
  type SimulationProgress,
  type SimulationStepResult
} from "@/model/economy/simulation";
import { t } from "@/utils/i18n";
import { escapeHtml } from "@/utils/string-utils";

export type SimulationHorizon = "month" | "year" | "fiveYears";

const OVERLAY_ID = "simProgressOverlay";
let running = false;

function titleForHorizon(kind: SimulationHorizon): string {
  if (kind === "month") return t("Simulating 1 Month");
  if (kind === "year") return t("Simulating 1 Year");
  return t("Simulating 5 Years");
}

function mountOverlay(kind: SimulationHorizon): HTMLElement {
  document.getElementById(OVERLAY_ID)?.remove();
  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  overlay.className = "sim-progress-backdrop";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "simProgressTitle");

  const phasesHtml = SIMULATION_PHASES.map(
    p =>
      `<li class="sim-progress-item pending" data-sim-phase="${p.id}"><span class="sim-progress-dot" aria-hidden="true">○</span><span>${escapeHtml(p.label())}</span></li>`
  ).join("");

  overlay.innerHTML = /* html */ `
    <div class="sim-progress-card">
      <div class="sim-progress-head">
        <span id="simProgressTitle" class="sim-progress-title">${escapeHtml(titleForHorizon(kind))}</span>
        <span id="simProgressCycle" class="sim-progress-badge">${t("Starting...")}</span>
      </div>
      <div id="simProgressStage" class="sim-progress-stage">${escapeHtml(SIMULATION_PHASES[0].label())}</div>
      <div class="sim-progress-track" aria-hidden="true">
        <div id="simProgressFill" class="sim-progress-fill" style="width:0%"></div>
      </div>
      <div class="sim-progress-meta">
        <span id="simProgressSub">${t("Preparing simulation...")}</span>
        <b id="simProgressPct">0%</b>
      </div>
      <ul class="sim-progress-list">${phasesHtml}</ul>
    </div>`;

  document.body.append(overlay);
  return overlay;
}

function renderProgress(overlay: HTMLElement, progress: SimulationProgress): void {
  const cycleEl = overlay.querySelector("#simProgressCycle");
  const stageEl = overlay.querySelector("#simProgressStage");
  const fillEl = overlay.querySelector<HTMLElement>("#simProgressFill");
  const subEl = overlay.querySelector("#simProgressSub");
  const pctEl = overlay.querySelector("#simProgressPct");

  if (cycleEl) {
    cycleEl.textContent = `${t("Cycle")} ${progress.stepIndex} / ${progress.totalSteps}`;
  }
  if (stageEl) stageEl.textContent = progress.phaseLabel;
  if (fillEl) fillEl.style.width = `${progress.percent}%`;
  if (subEl) {
    subEl.textContent = `${t("World Cycle")} #${progress.cycleNumber} · +${progress.monthsPerStep} ${t("mo/step")}`;
  }
  if (pctEl) pctEl.textContent = `${progress.percent}%`;

  const activeIdx = SIMULATION_PHASES.findIndex(p => p.id === progress.phase);
  overlay.querySelectorAll<HTMLElement>("[data-sim-phase]").forEach(item => {
    const id = item.dataset.simPhase;
    const idx = SIMULATION_PHASES.findIndex(p => p.id === id);
    const dot = item.querySelector(".sim-progress-dot");
    item.classList.remove("done", "active", "pending");
    if (idx < activeIdx) {
      item.classList.add("done");
      if (dot) dot.textContent = "✓";
    } else if (idx === activeIdx) {
      item.classList.add("active");
      if (dot) dot.textContent = "●";
    } else {
      item.classList.add("pending");
      if (dot) dot.textContent = "○";
    }
  });
}

/** Run a monthly/annual/5-year simulation with live cycle-by-cycle & phase-by-phase UI feedback */
export async function runSimulationWithProgress(
  kind: SimulationHorizon,
  onDone: (result: SimulationStepResult) => void | Promise<void>
): Promise<SimulationStepResult | null> {
  if (running) return null;
  running = true;
  const overlay = mountOverlay(kind);

  try {
    await nextPaint();
    const totalSteps = kind === "month" ? 1 : kind === "year" ? 4 : 10;
    const monthsPerStep = kind === "month" ? 1 : kind === "year" ? 3 : 6;
    const runner =
      kind === "month"
        ? (opts: { onProgress: (p: SimulationProgress) => Promise<void> }) => EconomySimulation.simulateMonthAsync(opts)
        : kind === "year"
          ? (opts: { onProgress: (p: SimulationProgress) => Promise<void> }) =>
              EconomySimulation.simulateYearAsync(opts)
          : (opts: { onProgress: (p: SimulationProgress) => Promise<void> }) =>
              EconomySimulation.simulateFiveYearsAsync(opts);

    let lastCycle = 0;
    let lastPaintAt = 0;
    const result = await runner({
      onProgress: async progress => {
        renderProgress(overlay, progress);
        const now = performance.now();
        // Yield on every simulation phase change or cycle rollover so multi-cycle and single-cycle progress render smoothly
        if (progress.cycleNumber !== lastCycle || totalSteps === 1 || now - lastPaintAt >= 16) {
          lastCycle = progress.cycleNumber;
          lastPaintAt = now;
          await nextPaint();
        }
      }
    });

    renderProgress(overlay, {
      stepIndex: totalSteps,
      totalSteps,
      monthsPerStep,
      cycleNumber: EconomySimulation.getClock().cycle,
      phase: "render",
      phaseLabel: SIMULATION_PHASES[SIMULATION_PHASES.length - 1].label(),
      percent: 96
    });
    await nextPaint();

    await onDone(result);

    renderProgress(overlay, {
      stepIndex: totalSteps,
      totalSteps,
      monthsPerStep,
      cycleNumber: EconomySimulation.getClock().cycle,
      phase: "render",
      phaseLabel: t("Simulation complete"),
      percent: 100
    });
    const renderItem = overlay.querySelector<HTMLElement>('[data-sim-phase="render"]');
    if (renderItem) {
      renderItem.classList.remove("active");
      renderItem.classList.add("done");
      const dot = renderItem.querySelector(".sim-progress-dot");
      if (dot) dot.textContent = "✓";
    }
    await nextPaint();
    return result;
  } finally {
    overlay.remove();
    running = false;
  }
}

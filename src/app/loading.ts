import { select } from "d3";
import { t } from "@/utils/i18n";

// The splash overlay shown while a map is being generated

const fade = (id: string, opacity: number, duration: number) =>
  select(`#${id}`).interrupt().transition().duration(duration).style("opacity", String(opacity));

export type LoadingOptions = {
  stage?: string;
  meta?: string;
  determinate?: boolean;
};

export type LoadingProgress = {
  stage: string;
  current?: number;
  total?: number;
  percent?: number;
  completedStages?: readonly string[];
};

/** Yield to the browser so progress bars and stage labels actually paint between heavy work */
export function nextPaint(): Promise<void> {
  return new Promise(resolve => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const fallback = setTimeout(done, 24);
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        clearTimeout(fallback);
        done();
      });
    }
  });
}

export function showLoading(opts?: LoadingOptions): void {
  const loading = document.getElementById("loading");
  if (loading) {
    select(loading).interrupt().style("display", null).style("opacity", "1");
  }
  const barFill = document.getElementById("loading-bar-fill");
  if (barFill) {
    if (opts?.determinate) {
      barFill.classList.add("determinate");
      barFill.style.width = "0%";
    } else {
      barFill.classList.remove("determinate");
      barFill.style.width = "";
    }
  }
  const stageEl = document.getElementById("loading-stage");
  if (stageEl) stageEl.textContent = opts?.stage ?? "";
  const metaEl = document.getElementById("loading-meta");
  if (metaEl) metaEl.textContent = opts?.meta ?? "";
  const stepsEl = document.getElementById("loading-steps");
  if (stepsEl) stepsEl.replaceChildren();

  fade("optionsContainer", 0, 100);
  fade("tooltip", 0, 200);
}

export function updateLoadingProgress(progress: LoadingProgress): void {
  const pct = Math.max(
    0,
    Math.min(
      100,
      Math.round(progress.percent ?? (progress.total ? ((progress.current ?? 0) / progress.total) * 100 : 0))
    )
  );

  const stageEl = document.getElementById("loading-stage");
  if (stageEl) stageEl.textContent = progress.stage;

  const metaEl = document.getElementById("loading-meta");
  if (metaEl) {
    metaEl.textContent = progress.total
      ? `${t("Step")} ${progress.current ?? 0} / ${progress.total} · ${pct}%`
      : `${pct}%`;
  }

  const barFill = document.getElementById("loading-bar-fill");
  if (barFill) {
    barFill.classList.add("determinate");
    barFill.style.width = `${pct}%`;
  }

  const stepsEl = document.getElementById("loading-steps");
  if (stepsEl && progress.completedStages) {
    const recent = progress.completedStages.slice(-5);
    const frag = document.createDocumentFragment();
    for (const label of recent) {
      const chip = document.createElement("span");
      chip.className = "loading-step-chip done";
      chip.textContent = label;
      frag.append(chip);
    }
    stepsEl.replaceChildren(frag);
  }
}

export function hideLoading(duration = 450): void {
  // display:none after the fade so the splash animations stop; opacity 0 alone keeps them
  // ticking and re-rasterizing the SVG underneath, which is catastrophic at 100K+ burgs
  const loading = document.getElementById("loading");
  if (loading) {
    select(loading)
      .interrupt()
      .transition()
      .duration(duration)
      .style("opacity", "0")
      .on("end", () => {
        loading.style.display = "none";
      });
  }
  fade("optionsContainer", 1, Math.min(800, duration + 200));
  fade("tooltip", 1, Math.min(1000, duration + 400));
}

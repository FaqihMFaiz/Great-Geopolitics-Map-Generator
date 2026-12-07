// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getGenerationStepLabel } from "@/model/generation-pipeline";
import { Pipeline, type PipelineStep } from "@/model/pipeline";
import { hideLoading, showLoading, updateLoadingProgress } from "./loading";

describe("Map generation loading progress UI & pipeline hook", () => {
  it("reports sequential progress for every pipeline step via onStep", async () => {
    const seen: { id: string; index: number; total: number }[] = [];
    const steps: PipelineStep<"grid" | "heightmap" | "states">[] = [
      { id: "grid", run: () => {} },
      { id: "heightmap", run: () => {} },
      { id: "states", run: () => {} }
    ];
    const pipeline = new Pipeline("Test Pipeline", steps);
    await pipeline.run(undefined, step => {
      seen.push(step);
    });

    expect(seen).toEqual([
      { id: "grid", index: 1, total: 3 },
      { id: "heightmap", index: 2, total: 3 },
      { id: "states", index: 3, total: 3 }
    ]);
    expect(getGenerationStepLabel("heightmap")).toContain("heightmap");
    expect(getGenerationStepLabel("states")).toContain("states");
  });

  it("updates #loading stage, progress percentage, and completed chips in DOM", () => {
    document.body.innerHTML = `
      <div id="loading">
        <div id="loading-bar"><div id="loading-bar-fill"></div></div>
        <p id="loading-text">LOADING</p>
        <p id="loading-stage"></p>
        <p id="loading-meta"></p>
        <div id="loading-steps"></div>
      </div>
      <div id="optionsContainer"></div>
      <div id="tooltip"></div>
    `;

    showLoading({ stage: "Preparing new map...", determinate: true });
    expect(document.getElementById("loading-stage")?.textContent).toBe("Preparing new map...");
    expect(document.getElementById("loading-bar-fill")?.classList.contains("determinate")).toBe(true);

    updateLoadingProgress({
      stage: "Generating states & politics...",
      current: 26,
      total: 44,
      completedStages: ["Generating Voronoi grid", "Generating heightmap"]
    });

    expect(document.getElementById("loading-stage")?.textContent).toBe("Generating states & politics...");
    expect(document.getElementById("loading-meta")?.textContent).toContain("Step 26 / 44");
    expect(document.getElementById("loading-meta")?.textContent).toContain("59%");
    expect(document.getElementById("loading-bar-fill")?.style.width).toBe("59%");
    expect(document.querySelectorAll("#loading-steps .loading-step-chip")).toHaveLength(2);

    hideLoading(0);
    expect(document.getElementById("loading")).not.toBeNull();
  });
});

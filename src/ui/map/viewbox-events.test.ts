// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { openStateOverview, openBurgEditor } = vi.hoisted(() => ({
  openStateOverview: vi.fn(),
  openBurgEditor: vi.fn()
}));

let statesLayerOn = true;

vi.mock("@/controllers", () => ({
  Controllers: {
    StateOverview: { open: openStateOverview },
    BurgEditor: { open: openBurgEditor },
    UnitsEditor: { open: vi.fn() }
  }
}));
vi.mock("@/renderers/layers", () => ({ Layers: { isOn: (layer: string) => layer === "states" && statesLayerOn } }));
vi.mock("@/renderers/legend-boxes", () => ({ LegendBoxes: { hide: vi.fn() } }));
vi.mock("@/renderers/draw-legend", () => ({ dragLegendBox: vi.fn(), legendBoxFromEvent: vi.fn() }));
vi.mock("@/ui/tooltips", () => ({ tip: vi.fn() }));
vi.mock("@/model/graph/pack-generator", () => ({ Pack: { findCell: () => 2 } }));
vi.mock("./map-tooltip", () => ({ handleMouseMove: vi.fn() }));
vi.mock("./zoom", () => ({ applyZoomBehavior: vi.fn() }));
vi.mock("@/utils/node-utils", async importOriginal => {
  const actual = await importOriginal<typeof import("@/utils/node-utils")>();
  return { ...actual, getPointer: () => [50, 60] as [number, number] };
});

import { applyDefaultViewboxEvents } from "./viewbox-events";

describe("applyDefaultViewboxEvents state click", () => {
  beforeEach(() => {
    openStateOverview.mockReset();
    openBurgEditor.mockReset();
    statesLayerOn = true;

    document.body.innerHTML = /* html */ `
      <svg id="map">
        <g id="viewbox">
          <g id="states"><g id="statesBody"><path id="state1" d="M0 0L10 10" /></g></g>
          <g id="labels"><g id="burgLabels"><text data-label-type="burg" data-id="7">Town</text></g></g>
        </g>
        <g id="legend"></g>
        <g id="scaleBar"></g>
      </svg>`;

    vi.stubGlobal("options", { app: { mode: null }, map: { viewOnly: false } });
    vi.stubGlobal("pack", {
      cells: { h: [10, 25, 30], state: [0, 1, 2] },
      states: [{ i: 0 }, { i: 1, name: "A" }, { i: 2, name: "B", removed: false }]
    });

    applyDefaultViewboxEvents();
  });

  it("opens StateOverview when clicking a state territory with the states layer enabled", () => {
    const path = document.getElementById("state1")!;
    path.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(openStateOverview).toHaveBeenCalledWith(2);
  });

  it("does not open StateOverview when the states layer is off or in an edit mode", () => {
    const path = document.getElementById("state1")!;
    statesLayerOn = false;
    path.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(openStateOverview).not.toHaveBeenCalled();

    statesLayerOn = true;
    (globalThis as unknown as { options: { app: { mode: string | null } } }).options.app.mode = "paint";
    path.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(openStateOverview).not.toHaveBeenCalled();
  });

  it("prefers entity editors such as burg labels over StateOverview", () => {
    const label = document.querySelector<SVGTextElement>('text[data-label-type="burg"]')!;
    label.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(openBurgEditor).toHaveBeenCalledWith(7);
    expect(openStateOverview).not.toHaveBeenCalled();
  });
});

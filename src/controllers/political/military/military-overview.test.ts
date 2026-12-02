// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ui/tooltips", () => ({ tip: vi.fn(), clearMainTip: vi.fn(), loadingTip: { start: vi.fn(), end: vi.fn() } }));
vi.mock("@/renderers/layers", () => ({ Layers: { show: vi.fn(), draw: vi.fn(), isOn: () => false } }));
vi.mock("@/renderers/draw-military", () => ({ drawRegiment: vi.fn() }));
vi.mock("@/services/io/csv", () => ({ Csv: { download: vi.fn() } }));
vi.mock("@/controllers", () => ({
  Controllers: {
    RegimentsOverview: { open: vi.fn() }
  }
}));

import { Burgs } from "@/model/political/burgs-generator";
import { noFinance } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { MilitaryOverview } from "./military-overview";

describe("MilitaryOverview", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="dialogs"></div><svg id="viewbox"></svg>`;

    vi.stubGlobal("options", {
      app: { mode: null },
      map: {
        goods: [],
        military: {
          units: [
            { name: "Infantry", icon: "⚔️", rural: 0.25, urban: 0.2, crew: 1, power: 1, type: "melee", separate: 0 },
            { name: "Artillery", icon: "💣", rural: 0, urban: 0.1, crew: 8, power: 1, type: "machinery", separate: 0 }
          ]
        },
        units: {
          population: { scale: 1000, urbanization: { rate: 1 } }
        }
      }
    });

    vi.stubGlobal("pack", {
      cells: {
        i: [0, 1, 2],
        h: [30, 35, 30],
        area: [100, 100, 100],
        pop: [100000, 34000, 5000],
        state: [1, 1, 2],
        culture: [1, 1, 2],
        burg: [1, 0, 0]
      },
      burgs: [{ i: 0 }, { i: 1, name: "Ping", state: 1, cell: 0, population: 11000 }],
      cultures: [
        { i: 0, name: "Wildlands" },
        { i: 1, name: "Hantzu" },
        { i: 2, name: "Other" }
      ],
      states: [
        { i: 0, name: "Neutrals", economy: noFinance() },
        {
          i: 1,
          name: "Han",
          fullName: "Han Empire",
          color: "#4a8",
          rural: 13400,
          urban: 1100,
          alert: 0.1,
          economy: noFinance(),
          military: [
            {
              i: 1,
              a: 58,
              n: 0,
              name: "1st Imperial Army",
              icon: "⚔️",
              state: 1,
              cell: 0,
              x: 10,
              y: 10,
              t: 0,
              u: { Infantry: 57, Artillery: 1 }
            }
          ]
        },
        {
          i: 2,
          name: "Wei",
          fullName: "Kingdom of Wei",
          color: "#a48",
          rural: 500,
          urban: 0,
          alert: 1,
          economy: noFinance(),
          military: []
        }
      ],
      deals: []
    });
  });

  it("shows live state population and syncs stale state.rural and state.urban on open", () => {
    MilitaryOverview.open();

    const hanRow = document.querySelector('#militaryBody .states[data-id="1"]')!;
    expect(hanRow).not.toBeNull();
    // Rural 134000 * 1000 = 134M + Urban 11000 * 1000 = 11M => 145M (even when state.rural/urban started 10x stale)
    expect(hanRow.querySelector('[data-col="population"]')!.textContent).toBe("145M");
    expect(hanRow.querySelector('[data-col="total"]')!.textContent).toBe("65K");

    expect(pack.states[1].rural).toBe(134000);
    expect(pack.states[1].urban).toBe(11000);
  });

  it("updates MilitaryOverview population when cell or burg population changes and refreshEditors runs", () => {
    MilitaryOverview.open();

    Cultures.setPopulation(2, 25000000, 0);
    Burgs.setPopulation(1, 21000000);
    refreshEditors();

    const weiPop = document.querySelector('#militaryBody .states[data-id="2"] [data-col="population"]')!.textContent;
    const hanPop = document.querySelector('#militaryBody .states[data-id="1"] [data-col="population"]')!.textContent;
    expect(weiPop).toBe("25M");
    expect(hanPop).toBe("155M");
  });
});

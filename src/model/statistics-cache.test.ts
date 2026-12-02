import { beforeEach, describe, expect, it } from "vitest";
import { Provinces } from "@/model/political/provinces-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Religions } from "@/model/society/religions-generator";

describe("Derived entity statistics sync (Provinces, Cultures, Religions)", () => {
  beforeEach(() => {
    globalThis.pack = {
      cells: {
        i: [0, 1, 2],
        h: [30, 35, 10],
        area: [100, 150, 80],
        pop: [40, 60, 0],
        province: [1, 1, 0],
        culture: [1, 1, 0],
        religion: [1, 1, 0],
        burg: [1, 0, 0]
      },
      burgs: [{ i: 0 }, { i: 1, name: "Capital", cell: 0, state: 1, population: 25 }],
      provinces: [{ i: 0 }, { i: 1, state: 1, burg: 0, name: "Heartland", area: 1, rural: 1, urban: 1, burgs: [] }],
      cultures: [
        { i: 0, name: "Wildlands", cells: 0, area: 0, rural: 0, urban: 0 },
        { i: 1, name: "Highborn", cells: 9, area: 9, rural: 9, urban: 9 }
      ],
      religions: [
        { i: 0, name: "None", cells: 0, area: 0, rural: 0, urban: 0 },
        { i: 1, name: "Solar", cells: 9, area: 9, rural: 9, urban: 9 }
      ]
    } as any;
  });

  it("recalculates stale province, culture, and religion rural/urban/area/cells totals from cells and burgs", () => {
    Provinces.collectStatistics();
    Cultures.collectStatistics();
    Religions.collectStatistics();

    expect(pack.provinces[1]).toMatchObject({ area: 250, rural: 100, urban: 25, burgs: [1], burg: 1 });
    expect(pack.cultures[1]).toMatchObject({ cells: 2, area: 250, rural: 100, urban: 25 });
    expect(pack.religions[1]).toMatchObject({ cells: 2, area: 250, rural: 100, urban: 25 });
  });
});

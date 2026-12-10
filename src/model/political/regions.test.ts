import { describe, expect, it } from "vitest";
import { Accounts } from "@/model/economy/accounts";
import { Prosperity } from "@/model/economy/prosperity";
import { Autonomy } from "./autonomy";
import { getPoliticalTaxEfficiency } from "./political-modifiers";
import { Politics } from "./politics";
import { Regions } from "./regions";
import { noFinance, type State } from "./states-generator";

function setupRegionsWorld(provCount = 4) {
  (globalThis as { seed?: string }).seed = "regions-test-seed";
  (globalThis as Record<string, unknown>).Names = { getCultureShort: () => "Val", getState: () => "Valoria" };
  globalThis.options = {
    map: {
      graph: { width: 1000, height: 600 },
      goods: [],
      units: { population: { scale: 1000, urbanization: { rate: 0.2 } } },
      military: { units: [{ name: "Infantry", power: 1 }] }
    }
  } as any;

  // Linear chain of land provinces 1..provCount (cell k -> province k+1)
  const cellsIdx = Array.from({ length: provCount }, (_, k) => k);
  const cells = {
    i: new Uint32Array(cellsIdx),
    c: cellsIdx.map(k => {
      const n: number[] = [];
      if (k > 0) n.push(k - 1);
      if (k + 1 < provCount) n.push(k + 1);
      return n;
    }),
    state: new Uint16Array(provCount).fill(1),
    province: new Uint16Array(cellsIdx.map(k => k + 1)),
    pop: new Float32Array(cellsIdx.map(k => 60 - k * 5)),
    development: new Float32Array(provCount).fill(50),
    culture: new Uint16Array(cellsIdx.map(k => (k >= 2 ? 2 : 1))),
    religion: new Uint16Array(provCount).fill(1),
    burg: new Uint16Array(cellsIdx.map(k => k + 1)),
    f: new Uint16Array(provCount).fill(1),
    h: new Uint8Array(provCount).fill(30),
    area: new Uint16Array(provCount).fill(100),
    p: cellsIdx.map(k => [100 + k * 250, 200])
  } as any;

  const provinces = [
    { i: 0 },
    ...cellsIdx.map(k => ({
      i: k + 1,
      state: 1,
      name: `Prov${k + 1}`,
      fullName: `Province ${k + 1}`,
      burg: k + 1,
      center: k,
      pole: [100 + k * 250, 200] as [number, number],
      rural: 60 - k * 5,
      urban: 20,
      color: "#6d7cc7"
    }))
  ] as any[];

  const burgs = [
    { i: 0 },
    ...cellsIdx.map(k => ({
      i: k + 1,
      name: `City${k + 1}`,
      cell: k,
      x: 100 + k * 250,
      y: 200,
      state: 1,
      culture: k >= 2 ? 2 : 1,
      population: 20,
      capital: k === 0 ? 1 : 0
    }))
  ] as any[];

  const state: State = {
    i: 1,
    name: "Valoria",
    fullName: "Empire of Valoria",
    form: "Monarchy",
    formName: "Empire",
    capital: 1,
    culture: 1,
    rural: 200,
    urban: 80,
    provinces: cellsIdx.map(k => k + 1),
    diplomacy: ["x", "x"],
    economy: noFinance()
  } as State;

  globalThis.pack = {
    deals: [
      [1, 0, 0],
      [0, 1, 0]
    ],
    provinces,
    burgs,
    cells,
    states: [{ i: 0, name: "Neutrals", economy: noFinance() } as State, state],
    cultures: [{ i: 0 }, { i: 1, name: "Valorian" }, { i: 2, name: "Eastern" }],
    religions: [{ i: 0 }, { i: 1, name: "Solar" }]
  } as any;

  Accounts.ofState = (() => ({
    people: 280,
    urbanPeople: 80,
    rural: 200,
    manufacturing: 100,
    trade: 60,
    product: 360,
    wealth: 5,
    prosperity: 0.65,
    living: { urban: null, rural: null }
  })) as any;
  Prosperity.getBurg = (() => ({ needs: 1, comfort: 2.2, variety: 4, infrastructure: 0.7, prosperity: 0.65 })) as any;

  Politics.backfillDefaults();
  return state;
}

describe("Regions (v0.5.2 Macro-Regions & Governors)", () => {
  it("partitions state into contiguous Macro-Regions covering every province once with a Crown Capital Region", () => {
    const state = setupRegionsWorld(6);
    const regions = state.politics!.macroRegions!;

    expect(regions.length).toBeGreaterThanOrEqual(2);
    expect(regions[0].isCapitalRegion).toBe(true);
    expect(regions[0].provinceIds).toContain(1);

    const seen = new Set<number>();
    for (const r of regions) {
      expect(r.provinceIds.length).toBeGreaterThan(0);
      expect(r.governor.name).toBeTruthy();
      expect(r.governor.skill).toBeGreaterThanOrEqual(1);
      for (const pid of r.provinceIds) {
        expect(seen.has(pid)).toBe(false);
        seen.add(pid);
      }
    }
    expect(seen.size).toBe(6);
  });

  it("enforces contiguity when reassigning provinces and blocks removing capital from Crown Region", () => {
    const state = setupRegionsWorld(4);
    // Split province 4 out so we have explicit non-adjacent regions [1,2,3] and [4]
    const splitRes = Regions.createRegion(1, 4, "Far March", () => 0.4);
    expect(splitRes.ok).toBe(true);

    const crownId = state.politics!.macroRegions![0].id;
    const farId = splitRes.region!.id;

    // Capital province 1 cannot move
    expect(Regions.assignProvinceToRegion(1, 1, farId).ok).toBe(false);

    // Province 2 is only adjacent to 1 and 3, NOT to Far March [4] -> rejected by contiguity check
    const nonContig = Regions.assignProvinceToRegion(1, 2, farId);
    expect(nonContig.ok).toBe(false);

    // Province 3 IS adjacent to 4 -> accepted cleanly
    const contig = Regions.assignProvinceToRegion(1, 3, farId);
    expect(contig.ok).toBe(true);
    expect(state.politics!.macroRegions!.find(r => r.id === farId)!.provinceIds).toEqual(
      expect.arrayContaining([3, 4])
    );
    expect(state.politics!.macroRegions!.find(r => r.id === crownId)!.provinceIds).not.toContain(3);

    // Dissolving Far March merges [3, 4] back into neighboring Crown Region
    expect(Regions.dissolveRegion(1, farId).ok).toBe(true);
    expect(state.politics!.macroRegions).toHaveLength(1);
    expect(state.politics!.macroRegions![0].provinceIds).toHaveLength(4);
  });

  it("applies directives, governor traits, loyalty crisis, tax, unrest, admin sprawl, and autonomy targets", () => {
    const state = setupRegionsWorld(4);
    const regions = state.politics!.macroRegions!;
    const region = regions[0];
    region.governor.trait = "administrator";
    region.governor.loyalty = 80;
    region.directive = "pacification";
    const pacifiedTax = getPoliticalTaxEfficiency(state);

    Regions.setRegionDirective(1, region.id, "fiscal_extraction");
    region.governor.trait = "tax_farmer";
    const fiscalTax = getPoliticalTaxEfficiency(state);
    expect(fiscalTax).toBeGreaterThan(pacifiedTax);

    // Disloyal non-capital governor raises autonomy target, unrest, and separatism over advanceCycle
    const outerRegion = regions[regions.length - 1];
    outerRegion.isCapitalRegion = false;
    const outerProvId = outerRegion.provinceIds[0];
    const outerProv = pack.provinces[outerProvId];
    const loyalTarget = Autonomy.getAutonomyTarget(outerProv, state);

    outerRegion.governor.loyalty = 20;
    outerRegion.governor.trait = "ambitious_viceroy";
    const disloyalTarget = Autonomy.getAutonomyTarget(outerProv, state);
    expect(disloyalTarget).toBeGreaterThanOrEqual(loyalTarget);

    const sepBefore = state.politics!.provinceSeparatism?.[outerProvId] ?? 0;
    Politics.advanceCycle(12, 1, () => 0.1);
    expect(state.politics!.provinceSeparatism?.[outerProvId] ?? 0).toBeGreaterThan(sepBefore);

    // Appointing over a loyal governor adds +3 reform penalty
    region.governor.loyalty = 75;
    const penBefore = state.politics!.reformPenalty || 0;
    const appRes = Regions.appointGovernor(1, region.id, "nobility", () => 0.5);
    expect(appRes.ok).toBe(true);
    expect(appRes.governor!.estate).toBe("nobility");
    expect(state.politics!.reformPenalty).toBe(penBefore + 3);
  });
});

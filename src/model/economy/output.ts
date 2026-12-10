import { sum } from "d3";
import { DEFAULT_CULTURE_TYPE } from "@/data/culture-types";
import { PRODUCTION_METHOD_TIERS } from "@/data/development";
import { getDoctrineModifiers, getSubsidyBoost } from "@/data/economic-doctrines";
import { Autonomy } from "@/model/political/autonomy";
import { getLawOutputMultiplier } from "@/model/political/law-modifiers";
import { getPoliticalCrisisOutputMultiplier } from "@/model/political/political-modifiers";
import { Regions } from "@/model/political/regions";
import type { Zone } from "@/model/political/zones-generator";
import { Development } from "@/model/society/development-generator";
import type { Good } from "@/types/economy";
import { rn } from "@/utils/number-utils";
import { EconomicShocks } from "./economic-shocks";
import { Goods } from "./goods-generator";
import { Infrastructure } from "./infrastructure";
import { Markets } from "./markets-generator";

const RURAL_OUTPUT_FACTOR = 0.9;
export const EMPTY_RURAL_OUTPUT = Object.freeze({}) as Record<number, number>;
export const DEPOSIT_RICHNESS = 2.2; // units a day per population point of its cell, on a map of DEPOSIT_MAP_CELLS
const DEPOSIT_MAP_CELLS = 5000; // deposit counts are per map, so their yield grows with the map's cells
const DEPOSIT_MAX_POPULATION = 20; // a deposit's yield stops growing past this population
const PRODUCTIVITY_START = 30; // development past this makes more of every good

/** What the land yields at the map's people and good rules: rural output, deposits and their multipliers */
class OutputModule {
  private zoneCellSets: Map<number, Set<number>> | null = null; // lazy zoneId -> cells lookup, built only when a good uses zone multipliers
  private zoneCellSetsSource: Zone[] | null = null;
  private ambientCache: { goodsRef: unknown; fish?: Good; stone?: Good; coal?: Good; tools?: Good } | null = null;

  forgetZones(): void {
    this.zoneCellSets = null;
  }

  private getAmbientGoods(): { fish?: Good; stone?: Good; coal?: Good; tools?: Good } {
    const goods = options.map?.goods;
    if (!this.ambientCache || this.ambientCache.goodsRef !== goods) {
      this.ambientCache = {
        goodsRef: goods,
        fish: goods?.find(g => g.name === "Fish"),
        stone: goods?.find(g => g.name === "Stone"),
        coal: goods?.find(g => g.name === "Coal"),
        tools: goods?.find(g => g.name === "Tools")
      };
    }
    return this.ambientCache;
  }

  getProvinceIndustryMultiplier(cellId: number): number {
    const working = this.getWorkingCell(cellId);
    const provId = pack.cells?.province?.[working];
    const tier = Math.min(3, Math.max(0, (provId ? pack.provinces?.[provId]?.industrialTier : 0) || 0));
    return 1 + tier * 0.15;
  }

  /** Effective development for mining/quarrying deposits, borrowing 85% of market center / 75% of capital tech */
  getDepositDevelopment(cellId: number): number {
    const working = this.getWorkingCell(cellId);
    let dev = Development.ofCell(working);
    const market = Markets.get(pack.cells?.market?.[working]);
    const centerBurg = market ? pack.burgs?.[market.centerBurgId] : undefined;
    if (centerBurg && !centerBurg.removed) {
      dev = Math.max(dev, Development.ofCell(centerBurg.cell) * 0.85);
    }
    const state = pack.states?.[pack.cells?.state?.[working]];
    const capBurg = state?.capital ? pack.burgs?.[state.capital] : undefined;
    if (capBurg && !capBurg.removed) {
      dev = Math.max(dev, Development.ofCell(capBurg.cell) * 0.75);
    }
    return dev;
  }

  /** Each cell's rural output a day, units by good id */
  getRural(): Record<number, number>[] {
    if (!pack.cells?.i || !pack.cells?.biome || !pack.cells?.pop) return [];
    const biomes = Goods.getBiomesProduction();
    return Array.from(pack.cells.i, cellId => this.getCell(cellId, biomes));
  }

  /** The land cell whose people work a cell's output: its own, or a shore cell of the same market */
  getWorkingCell(cellId: number): number {
    const { c, h, market } = pack.cells;
    if (h[cellId] >= 20) return cellId;
    const shore = c[cellId].filter(neighbor => h[neighbor] >= 20);
    return shore.find(neighbor => market[neighbor] === market[cellId]) ?? shore[0] ?? cellId;
  }

  ofCell(cellId: number): Record<number, number> {
    return this.getCell(cellId, Goods.getBiomesProduction());
  }

  private getCell(cellId: number, biomes: ReturnType<typeof Goods.getBiomesProduction>): Record<number, number> {
    const pop = this.getCellPopulation(cellId);
    if (pop <= 0) return EMPTY_RURAL_OUTPUT;

    const produced: Record<number, number> = {};
    let hasOutput = false;

    const modifier = (good: Good) => this.getModifiers(good, cellId);
    const hasFoodShocks = EconomicShocks.hasActiveFoodShocks();
    const ruralMult = this.getRuralPolicyMultiplier(cellId);
    const add = (goodId: number, amount: number) => {
      produced[goodId] = rn((produced[goodId] || 0) + amount * RURAL_OUTPUT_FACTOR, 2);
      hasOutput = true;
    };

    for (const { goodId, production } of biomes[pack.cells.biome[cellId]] || []) {
      const good = Goods.get(goodId);
      if (good) {
        const isFood = Boolean(good.tags?.includes("food") || (good.demandCoverage?.food ?? 0));
        const foodShock = isFood && hasFoodShocks ? EconomicShocks.getFoodOutputMultiplier(cellId) : 1;
        add(
          goodId,
          pop * production * modifier(good) * ruralMult * this.getRuralMethodMultiplier(good, cellId) * foodShock
        );
      }
    }

    const deposit = Goods.get(pack.cells.good[cellId]);
    if (deposit) {
      const yieldAmount = this.getDeposit(deposit, cellId, ruralMult);
      if (yieldAmount > 0) {
        produced[deposit.i] = rn((produced[deposit.i] || 0) + yieldAmount, 2);
        hasOutput = true;
      }
    }

    if ((pack.cells.h?.[cellId] ?? 20) >= 20) {
      const { fish, stone } = this.getAmbientGoods();
      if (fish && deposit?.i !== fish.i) {
        const isCoast = pack.cells.t?.[cellId] === 1;
        const isRiver = !isCoast && (pack.cells.r?.[cellId] ?? 0) > 0;
        const fishRate = isCoast ? 0.09 : isRiver ? 0.05 : 0;
        if (fishRate > 0) {
          const fishMod = modifier(fish);
          if (fishMod > 0) {
            const foodShock = hasFoodShocks ? EconomicShocks.getFoodOutputMultiplier(cellId) : 1;
            add(fish.i, pop * fishRate * fishMod * ruralMult * foodShock);
          }
        }
      }
      if (stone && deposit?.i !== stone.i) {
        const h = pack.cells.h?.[cellId] ?? 20;
        const stoneRate = h >= 60 ? 0.055 : h >= 45 ? 0.03 : 0;
        if (stoneRate > 0) {
          const stoneMod = modifier(stone);
          if (stoneMod > 0) add(stone.i, pop * stoneRate * stoneMod * ruralMult);
        }
      }
    }

    return hasOutput ? produced : EMPTY_RURAL_OUTPUT;
  }

  private getRuralPolicyMultiplier(cellId: number): number {
    const working = this.getWorkingCell(cellId);
    const state = pack.states?.[pack.cells.state[working]];
    const provId = pack.cells?.province?.[working];
    const prov = provId ? pack.provinces?.[provId] : undefined;
    return (
      getDoctrineModifiers(state).ruralOutputMult *
      getSubsidyBoost(state, "rural") *
      Infrastructure.getRuralMultiplier(working) *
      this.getProvinceIndustryMultiplier(working) *
      getPoliticalCrisisOutputMultiplier(state) *
      getLawOutputMultiplier(state, "rural") *
      Autonomy.getProvinceModifiers(prov, state).ruralOutputMult *
      Math.max(0.75, 1 + Regions.getProvinceModifiers(prov, state).ruralMod)
    );
  }

  /** True when a deposit's extraction is still gated behind its development discoveryThreshold */
  isDepositDormant(good: Good | undefined, cellId: number): boolean {
    if (!good?.discoveryThreshold) return false;
    return this.getDepositDevelopment(cellId) < good.discoveryThreshold;
  }

  /** Units a day, capped by people; sqrt-scaled above DEPOSIT_MAP_CELLS as deposits scale up too */
  getDeposit(good: Good, cellId: number, ruralMultOverride?: number): number {
    if (this.isDepositDormant(good, cellId)) return 0;
    const pop = Math.min(this.getCellPopulation(cellId), DEPOSIT_MAX_POPULATION);
    const cellCount = pack.cells.i.length;
    const mapScale =
      cellCount <= DEPOSIT_MAP_CELLS ? cellCount / DEPOSIT_MAP_CELLS : Math.sqrt(cellCount / DEPOSIT_MAP_CELLS);
    return (
      pop *
      DEPOSIT_RICHNESS *
      mapScale *
      this.getModifiers(good, cellId, this.getDepositDevelopment(cellId)) *
      (ruralMultOverride ?? this.getRuralPolicyMultiplier(cellId)) *
      EconomicShocks.getDepositMultiplier(good.i, cellId)
    );
  }

  /** Active agrarian farming tier and yield multiplier for a rural cell, boosted when its market stocks Tools or Coal */
  getRuralFarmingMethod(cellId: number): { name: string; multiplier: number; minDevelopment: number } {
    const working = this.getWorkingCell(cellId);
    const dev = Development.ofCell(working);
    const market = Markets.get(pack.cells.market?.[working]);
    const { coal, tools } = this.getAmbientGoods();
    const hasCoal = Boolean(coal && (market?.goods?.[coal.i]?.stock ?? 0) > 0);
    const hasTools = Boolean(tools && (market?.goods?.[tools.i]?.stock ?? 0) > 0);

    if (dev >= PRODUCTION_METHOD_TIERS.mechanized) {
      return {
        name: "Mechanized Farming",
        multiplier: hasCoal || hasTools ? 2.8 : 2.2,
        minDevelopment: PRODUCTION_METHOD_TIERS.mechanized
      };
    }
    if (dev >= PRODUCTION_METHOD_TIERS.ironTools) {
      return {
        name: "Iron Tools Farming",
        multiplier: hasTools ? 1.6 : 1.35,
        minDevelopment: PRODUCTION_METHOD_TIERS.ironTools
      };
    }
    return { name: "Subsistence Farming", multiplier: 1, minDevelopment: 0 };
  }

  /** Agrarian crop yields scale across iron-plow and mechanized development tiers */
  private getRuralMethodMultiplier(good: Good, cellId: number): number {
    if (!good.biomeOutput || (!good.tags?.includes("food") && !(good.demandCoverage?.food ?? 0))) return 1;
    const working = this.getWorkingCell(cellId);
    const dev = Development.ofCell(working);
    if (dev < PRODUCTION_METHOD_TIERS.ironTools) return 1;
    const market = Markets.get(pack.cells.market?.[working]);
    const { coal, tools } = this.getAmbientGoods();
    const hasTools = Boolean(tools && (market?.goods?.[tools.i]?.stock ?? 0) > 0);
    if (dev >= PRODUCTION_METHOD_TIERS.mechanized) {
      const hasCoal = Boolean(coal && (market?.goods?.[coal.i]?.stock ?? 0) > 0);
      return hasCoal || hasTools ? 2.8 : 2.2;
    }
    return hasTools ? 1.6 : 1.35;
  }

  /** A land cell's people, or a water cell's from the land around it */
  private getCellPopulation(cellId: number): number {
    const { cells } = pack;
    if (cells.h[cellId] >= 20) return cells.pop[cellId];
    return sum(cells.c[cellId].map(c => cells.pop[c])) || 0;
  }

  /** Multipliers and development on the good at the cell; 0 beyond its technology */
  getModifiers(good: Good, cellId: number, devOverride?: number): number {
    const development = devOverride ?? Development.ofCell(cellId);
    if (good.development && development < good.development) return 0; // beyond the cell's technology
    const productivity = Math.max(1, development / PRODUCTIVITY_START);
    const mult = good.multipliers;
    if (!mult) return productivity;

    const biomeId = pack.cells.biome[cellId];
    const cultureId = pack.cells.culture[cellId];
    const stateId = pack.cells.state[cellId];
    const religionId = pack.cells.religion[cellId];

    const burgId = pack.cells.burg[cellId];
    const cultureType = (burgId ? pack.burgs[burgId]?.type : pack.cultures[cultureId]?.type) ?? DEFAULT_CULTURE_TYPE;

    let modifier =
      (mult.cultureType?.[cultureType] ?? 1) *
      (mult.culture?.[cultureId] ?? 1) *
      (mult.state?.[stateId] ?? 1) *
      (mult.religion?.[religionId] ?? 1) *
      (mult.biome?.[biomeId] ?? 1);

    if (mult.zone) {
      const zoneCellSets = this.getZoneCellSets();
      for (const zoneIdStr in mult.zone) {
        const value = mult.zone[+zoneIdStr];
        if (value === undefined || value === 1) continue;
        if (zoneCellSets.get(+zoneIdStr)?.has(cellId)) modifier *= value;
      }
    }

    return modifier * productivity;
  }

  private getZoneCellSets(): Map<number, Set<number>> {
    const zones = pack.zones || [];
    if (this.zoneCellSets && this.zoneCellSetsSource === zones) return this.zoneCellSets;

    const sets = new Map<number, Set<number>>();
    for (const zone of zones) sets.set(zone.i, new Set(zone.cells));
    this.zoneCellSets = sets;
    this.zoneCellSetsSource = zones;
    return sets;
  }
}

export const Output = new OutputModule();

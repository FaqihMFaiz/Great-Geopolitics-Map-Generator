import { color as d3Color, interpolateRgb, max, quadtree, range } from "d3";
import { CULTURE_SETS } from "@/data/culture-sets";
import { CULTURE_TYPES, type CultureType, DEFAULT_CULTURE_TYPE } from "@/data/culture-types";
import { DEFAULT_DEVELOPMENT } from "@/data/development";
import { NAME_BASE_DIALECT_FAMILIES, NAME_BASE_FAMILIES } from "@/data/name-bases";
import { getSubculturePresets, type SubculturePreset } from "@/data/subculture-presets";
import { Goods } from "@/model/economy/goods-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Emblems } from "@/model/political/emblems-generator";
import { Names } from "@/model/society/names-generator";
import { Population } from "@/model/society/population-generator";
import type { Emblem } from "@/types/emblems";
import type { PackedGraph } from "@/types/packed-graph";
import { Dialog } from "@/ui/dialog/dialog";
import { getColors, getMixedColor, getRandomColor, requireColor } from "@/utils/color-utils";
import { FlatQueue } from "@/utils/flat-queue";
import { t } from "@/utils/i18n";
import { abbreviate } from "@/utils/language-utils";
import { log } from "@/utils/logger";
import { minmax, rn } from "@/utils/number-utils";
import { biased, P, rand, rw } from "@/utils/probability-utils";
import { requireCode, requireName, requireOneOf, requireOrigins } from "@/utils/validation-utils";
export interface Culture {
  name: string;
  i: number;
  base: number;
  shield: string;
  ancestry?: string;
  lock?: boolean;
  code?: string;
  center?: number;
  // transient coordinates cached by the heightmap editor across a re-graph
  x?: number;
  y?: number;
  sort?: (i: number) => number;
  odd?: number;
  color?: string;
  type: CultureType;
  expansionism?: number;
  development?: number; // technological development, 0–100, at its center
  origins?: (number | null)[];
  removed?: boolean;
  cells?: number;
  area?: number;
  rural?: number;
  urban?: number;
  note?: string;
  tags?: string[];
}

type ContinentsAndArcsLayout = {
  neckX: number;
  bridgePosition: "north" | "south" | "both";
  westContinentCells: number[];
  eastContinentCells: number[];
  easternIslandCells: number[];
  easternIslandSet: Set<number>;
  bridgeCells: number[];
  northBridgeCells: number[];
  southBridgeCells: number[];
  offshoreIslandCells: number[];
};

const EXCLUDED_CA_NAMES = new Set(["Nawatli", "Inuk", "Yoruba", "Inqan", "Kiswaili"]);
const EXCLUDED_CA_BASES = new Set([14, 19, 21, 27, 28]);
const EAST_ASIAN_MAINLAND_NAMES = new Set(["Hantzu", "Guantzu", "Koryo", "Vietic", "Ulus", "Carnatic"]);
const EAST_ASIAN_MAINLAND_BASES = new Set([10, 11, 26, 29, 30, 31]);
const YAMATO_NAMES = new Set(["Yamoto"]);
const WESTERN_EURO_NAMES = new Set([
  "Romian",
  "Roman",
  "Angshire",
  "Shwazen",
  "Germanic",
  "Portuzian",
  "Astellian",
  "Tallian",
  "Luari",
  "Norse",
  "Elladan",
  "Hellenic",
  "Soumi",
  "Estian",
  "Vengrian",
  "Euskati",
  "Keltan",
  "Celtic"
]);
const WESTERN_EURO_BASES = new Set([0, 1, 2, 3, 4, 6, 7, 8, 9, 13, 15, 20, 22]);
const SLAVIC_NAMES = new Set(["Slovan"]);
const MIDDLE_EASTERN_NAMES = new Set([
  "Eurabic",
  "Tehrani",
  "Levent",
  "Efratic",
  "Turchian",
  "Amazi",
  "Mesopotamian",
  "Carthaginian",
  "Hebrew"
]);
const MIDDLE_EASTERN_BASES = new Set([16, 17, 18, 23, 24, 42]);
const ESSENTIAL_CA_NAMES = [
  "Hantzu",
  "Koryo",
  "Vietic",
  "Yamoto",
  "Romian",
  "Roman",
  "Angshire",
  "Shwazen",
  "Germanic"
];
const EXTRA_EURO_CA_NAMES = ["Portuzian", "Astellian", "Tallian"];
const MIDDLE_EASTERN_PRIORITY_NAMES = ["Eurabic", "Tehrani", "Levent", "Efratic", "Turchian"];

export type SubcultureOptions = {
  mode?: "branch" | "split";
  deepBranchChance?: number;
  maxDepth?: number;
};

/** A random culture's level by name, 15–42: drawing a number would shift the random sequence */
function getNameDevelopment(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return 15 + ((hash >>> 0) % 28);
}

class CulturesGenerator {
  cells!: PackedGraph["cells"];
  private developmentByName: Map<string, number> | null = null;

  getRandomShield() {
    const type = rw(Emblems.shields.types);
    return rw(Emblems.shields[type]);
  }

  /** A predefined culture's development by name, for older maps; sets naming at random are skipped */
  getDefaultDevelopment(name: string): number | undefined {
    if (!this.developmentByName) {
      this.developmentByName = new Map();
      for (const set of Object.keys(CULTURE_SETS)) {
        if (set === "english" || set === "random") continue;
        for (const culture of this.getDefault(0, set))
          if (culture.development !== undefined) this.developmentByName.set(culture.name, culture.development);
      }
    }
    return this.developmentByName.get(name);
  }

  getDefault(count: number = 0, set = options.map.cultures.set): Omit<Culture, "i" | "type">[] {
    // sorting functions; they read the map only when called, so the list's data can be read without one
    const cells = pack.cells,
      s = cells.s,
      t = cells.t,
      h = cells.h;
    let sMax = 0;
    const n = (cell: number) => {
      sMax ||= max(s) as number;
      return Math.ceil((s[cell] / sMax) * 3);
    }; // normalized cell score
    const td = (cell: number, goal: number) => {
      const d = Math.abs(grid.cells.temp[cells.g[cell]] - goal);
      return d ? d + 1 : 1;
    }; // temperature difference fee
    const bd = (cell: number, biomes: number[], fee = 4) => (biomes.includes(cells.biome[cell]) ? 1 : fee); // biome difference fee
    const sf = (cell: number, fee = 4) =>
      cells.haven[cell] && pack.features[cells.f[cells.haven[cell]]].type !== "lake" ? 1 : fee; // not on sea coast fee

    if (set === "european") {
      return [
        {
          name: "Shwazen",
          development: 36,
          base: 0,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / bd(i, [6, 8]),
          shield: "swiss"
        },
        {
          name: "Angshire",
          development: 36,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / sf(i),
          shield: "wedged"
        },
        {
          name: "Luari",
          development: 40,
          base: 2,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12) / bd(i, [6, 8]),
          shield: "french"
        },
        {
          name: "Tallian",
          development: 42,
          base: 3,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15),
          shield: "horsehead"
        },
        {
          name: "Astellian",
          development: 36,
          base: 4,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "spanish"
        },
        {
          name: "Slovan",
          development: 32,
          base: 5,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 6)) * t[i],
          shield: "polish"
        },
        {
          name: "Norse",
          development: 30,
          base: 6,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 5),
          shield: "heater"
        },
        {
          name: "Elladan",
          development: 36,
          base: 7,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "boeotian"
        },
        {
          name: "Romian",
          development: 36,
          base: 8,
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "roman"
        },
        {
          name: "Soumi",
          development: 28,
          base: 9,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / bd(i, [9])) * t[i],
          shield: "pavise"
        },
        {
          name: "Portuzian",
          development: 36,
          base: 13,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 17) / sf(i),
          shield: "renaissance"
        },
        {
          name: "Vengrian",
          development: 33,
          base: 15,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 11) / bd(i, [4])) * t[i],
          shield: "horsehead2"
        },
        {
          name: "Turchian",
          development: 35,
          base: 16,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 14),
          shield: "round"
        },
        {
          name: "Euskati",
          development: 30,
          base: 20,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 15)) * h[i],
          shield: "oldFrench"
        },
        {
          name: "Keltan",
          development: 30,
          base: 22,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 11) / bd(i, [6, 8])) * t[i],
          shield: "oval"
        }
      ];
    }

    if (set === "oriental") {
      return [
        {
          name: "Koryo",
          development: 36,
          base: 10,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12) / t[i],
          shield: "round"
        },
        {
          name: "Hantzu",
          development: 42,
          base: 11,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "banner"
        },
        {
          name: "Yamoto",
          development: 35,
          base: 12,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "round"
        },
        {
          name: "Turchian",
          development: 35,
          base: 16,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "round"
        },
        {
          name: "Amazi",
          development: 28,
          base: 17,
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 19) / bd(i, [1, 2, 3], 7)) * t[i],
          shield: "oval"
        },
        {
          name: "Eurabic",
          development: 40,
          base: 18,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 26) / bd(i, [1, 2], 7)) * t[i],
          shield: "oval"
        },
        {
          name: "Efratic",
          development: 35,
          base: 23,
          odd: 0.1,
          sort: (i: number) => (n(i) / td(i, 22)) * t[i],
          shield: "round"
        },
        {
          name: "Tehrani",
          development: 38,
          base: 24,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "round"
        },
        {
          name: "Maui",
          development: 12,
          base: 25,
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 24) / sf(i) / t[i],
          shield: "vesicaPiscis"
        },
        {
          name: "Carnatic",
          development: 33,
          base: 26,
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 26),
          shield: "round"
        },
        {
          name: "Vietic",
          development: 32,
          base: 29,
          odd: 0.8,
          sort: (i: number) => n(i) / td(i, 25) / bd(i, [7], 7) / t[i],
          shield: "banner"
        },
        {
          name: "Guantzu",
          development: 38,
          base: 30,
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 17),
          shield: "banner"
        },
        {
          name: "Ulus",
          development: 26,
          base: 31,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / bd(i, [2, 4, 10], 7)) * t[i],
          shield: "banner"
        }
      ];
    }

    if (set === "english") {
      const getName = () => Names.getBase(1, 5, 9, "");
      return [
        { name: getName(), development: 36, base: 1, odd: 1, shield: "heater" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "wedged" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "swiss" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "oldFrench" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "swiss" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "spanish" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "hessen" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "fantasy5" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "fantasy4" },
        { name: getName(), development: 36, base: 1, odd: 1, shield: "fantasy1" }
      ];
    }

    if (set === "antique") {
      return [
        {
          name: "Roman",
          development: 24,
          base: 8,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 14) / t[i],
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: 8,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 15) / sf(i),
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: 8,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16) / sf(i),
          shield: "roman"
        }, // Roman
        {
          name: "Roman",
          development: 24,
          base: 8,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 17) / t[i],
          shield: "roman"
        }, // Roman
        {
          name: "Hellenic",
          development: 23,
          base: 7,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 18) / sf(i)) * h[i],
          shield: "boeotian"
        }, // Greek
        {
          name: "Hellenic",
          development: 23,
          base: 7,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 19) / sf(i)) * h[i],
          shield: "boeotian"
        }, // Greek
        {
          name: "Macedonian",
          development: 21,
          base: 7,
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 12)) * h[i],
          shield: "round"
        }, // Greek
        {
          name: "Celtic",
          development: 18,
          base: 22,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / bd(i, [6, 8]),
          shield: "round"
        },
        {
          name: "Germanic",
          development: 16,
          base: 0,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) ** 0.5 / bd(i, [6, 8]),
          shield: "round"
        },
        {
          name: "Persian",
          development: 21,
          base: 24,
          odd: 0.8,
          sort: (i: number) => (n(i) / td(i, 18)) * h[i],
          shield: "oval"
        }, // Iranian
        {
          name: "Scythian",
          development: 15,
          base: 24,
          odd: 0.5,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / bd(i, [4]),
          shield: "round"
        }, // Iranian
        {
          name: "Cantabrian",
          development: 16,
          base: 20,
          odd: 0.5,
          sort: (i: number) => (n(i) / td(i, 16)) * h[i],
          shield: "oval"
        }, // Basque
        {
          name: "Estian",
          development: 12,
          base: 9,
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 5)) * t[i],
          shield: "pavise"
        }, // Finnic
        {
          name: "Carthaginian",
          development: 21,
          base: 42,
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 20) / sf(i),
          shield: "oval"
        }, // Levantine
        {
          name: "Hebrew",
          development: 19,
          base: 42,
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 19)) * sf(i),
          shield: "oval"
        }, // Levantine
        {
          name: "Mesopotamian",
          development: 19,
          base: 23,
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 22) / bd(i, [1, 2, 3]),
          shield: "oval"
        } // Mesopotamian
      ];
    }

    if (set === "highFantasy") {
      return [
        // fantasy races
        {
          name: "Quenian",
          development: 44,
          ancestry: "Elfish",
          base: 33,
          odd: 1,
          sort: (i: number) => (n(i) / bd(i, [6, 7, 8, 9], 10)) * t[i],
          shield: "gondor"
        }, // Elves
        {
          name: "Eldar",
          development: 46,
          ancestry: "Elfish",
          base: 33,
          odd: 1,
          sort: (i: number) => (n(i) / bd(i, [6, 7, 8, 9], 10)) * t[i],
          shield: "noldor"
        }, // Elves
        {
          name: "Trow",
          development: 36,
          ancestry: "Dark Elfish",
          base: 34,
          odd: 0.9,
          sort: (i: number) => (n(i) / bd(i, [7, 8, 9, 12], 10)) * t[i],
          shield: "hessen"
        }, // Dark Elves
        {
          name: "Lothian",
          development: 36,
          ancestry: "Dark Elfish",
          base: 34,
          odd: 0.3,
          sort: (i: number) => (n(i) / bd(i, [7, 8, 9, 12], 10)) * t[i],
          shield: "wedged"
        }, // Dark Elves
        {
          name: "Dunirr",
          development: 50,
          ancestry: "Dwarven",
          base: 35,
          odd: 1,
          sort: (i: number) => n(i) + h[i],
          shield: "ironHills"
        }, // Dwarfs
        {
          name: "Khazadur",
          development: 53,
          ancestry: "Dwarven",
          base: 35,
          odd: 1,
          sort: (i: number) => n(i) + h[i],
          shield: "erebor"
        }, // Dwarfs
        {
          name: "Kobold",
          development: 18,
          ancestry: "Goblin",
          base: 36,
          odd: 1,
          sort: (i: number) => t[i] - s[i],
          shield: "moriaOrc"
        }, // Goblin
        {
          name: "Uruk",
          development: 18,
          ancestry: "Orkish",
          base: 37,
          odd: 1,
          sort: (i: number) => h[i] * t[i],
          shield: "urukHai"
        }, // Orc
        {
          name: "Ugluk",
          development: 15,
          ancestry: "Orkish",
          base: 37,
          odd: 0.5,
          sort: (i: number) => (h[i] * t[i]) / bd(i, [1, 2, 10, 11]),
          shield: "moriaOrc"
        }, // Orc
        {
          name: "Yotunn",
          development: 8,
          ancestry: "Giants",
          base: 38,
          odd: 0.7,
          sort: (i: number) => td(i, -10),
          shield: "pavise"
        }, // Giant
        {
          name: "Rake",
          development: 28,
          ancestry: "Drakonic",
          base: 39,
          odd: 0.7,
          sort: (i: number) => -s[i],
          shield: "fantasy2"
        }, // Draconic
        {
          name: "Arago",
          development: 12,
          ancestry: "Arachnid",
          base: 40,
          odd: 0.7,
          sort: (i: number) => t[i] - s[i],
          shield: "horsehead2"
        }, // Arachnid
        {
          name: "Aj'Snaga",
          development: 22,
          ancestry: "Serpents",
          base: 41,
          odd: 0.7,
          sort: (i: number) => n(i) / bd(i, [12], 10),
          shield: "fantasy1"
        }, // Serpents
        // fantasy human
        {
          name: "Anor",
          development: 36,
          ancestry: "Human",
          base: 32,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10),
          shield: "fantasy5"
        },
        {
          name: "Dail",
          development: 32,
          ancestry: "Human",
          base: 32,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "roman"
        },
        {
          name: "Rohand",
          development: 30,
          ancestry: "Human",
          base: 16,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "round"
        },
        {
          name: "Dulandir",
          development: 34,
          ancestry: "Human",
          base: 31,
          odd: 1,
          sort: (i: number) => (n(i) / td(i, 5) / bd(i, [2, 4, 10], 7)) * t[i],
          shield: "easterling"
        }
      ];
    }

    if (set === "darkFantasy") {
      return [
        // common real-world English
        {
          name: "Angshire",
          development: 36,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10) / sf(i),
          shield: "heater"
        },
        {
          name: "Enlandic",
          development: 35,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "heater"
        },
        {
          name: "Westen",
          development: 35,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 10),
          shield: "heater"
        },
        {
          name: "Nortumbic",
          development: 33,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 7),
          shield: "heater"
        },
        {
          name: "Mercian",
          development: 35,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 9),
          shield: "heater"
        },
        {
          name: "Kentian",
          development: 35,
          base: 1,
          odd: 1,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "heater"
        },
        // rare real-world western
        {
          name: "Norse",
          development: 30,
          base: 6,
          odd: 0.7,
          sort: (i: number) => n(i) / td(i, 5) / sf(i),
          shield: "oldFrench"
        },
        {
          name: "Schwarzen",
          development: 36,
          base: 0,
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 10) / bd(i, [6, 8]),
          shield: "gonfalon"
        },
        {
          name: "Luarian",
          development: 40,
          base: 2,
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 12) / bd(i, [6, 8]),
          shield: "oldFrench"
        },
        {
          name: "Hetallian",
          development: 42,
          base: 3,
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 15),
          shield: "oval"
        },
        {
          name: "Astellian",
          development: 36,
          base: 4,
          odd: 0.3,
          sort: (i: number) => n(i) / td(i, 16),
          shield: "spanish"
        },
        // rare real-world exotic
        {
          name: "Kiswaili",
          development: 28,
          base: 28,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 29) / bd(i, [1, 3, 5, 7]),
          shield: "vesicaPiscis"
        },
        {
          name: "Yoruba",
          development: 27,
          base: 21,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 15) / bd(i, [5, 7]),
          shield: "vesicaPiscis"
        },
        {
          name: "Koryo",
          development: 36,
          base: 10,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 12) / t[i],
          shield: "round"
        },
        {
          name: "Hantzu",
          development: 42,
          base: 11,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 13),
          shield: "banner"
        },
        {
          name: "Yamoto",
          development: 35,
          base: 12,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 15) / t[i],
          shield: "round"
        },
        {
          name: "Guantzu",
          development: 38,
          base: 30,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 17),
          shield: "banner"
        },
        {
          name: "Ulus",
          development: 26,
          base: 31,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 5) / bd(i, [2, 4, 10], 7)) * t[i],
          shield: "banner"
        },
        {
          name: "Turan",
          development: 30,
          base: 16,
          odd: 0.05,
          sort: (i: number) => n(i) / td(i, 12),
          shield: "round"
        },
        {
          name: "Amazi",
          development: 28,
          base: 17,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 19) / bd(i, [1, 2, 3], 7)) * t[i],
          shield: "round"
        },
        {
          name: "Eurabic",
          development: 40,
          base: 18,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 26) / bd(i, [1, 2], 7)) * t[i],
          shield: "round"
        },
        {
          name: "Slovan",
          development: 32,
          base: 5,
          odd: 0.05,
          sort: (i: number) => (n(i) / td(i, 6)) * t[i],
          shield: "round"
        },
        {
          name: "Keltan",
          development: 30,
          base: 22,
          odd: 0.1,
          sort: (i: number) => n(i) / td(i, 11) ** 0.5 / bd(i, [6, 8]),
          shield: "vesicaPiscis"
        },
        {
          name: "Elladan",
          development: 36,
          base: 7,
          odd: 0.2,
          sort: (i: number) => (n(i) / td(i, 18) / sf(i)) * h[i],
          shield: "boeotian"
        },
        {
          name: "Romian",
          development: 36,
          base: 8,
          odd: 0.2,
          sort: (i: number) => n(i) / td(i, 14) / t[i],
          shield: "roman"
        },
        // fantasy races
        {
          name: "Eldar",
          development: 46,
          ancestry: "Elfish",
          base: 33,
          odd: 0.5,
          sort: (i: number) => (n(i) / bd(i, [6, 7, 8, 9], 10)) * t[i],
          shield: "fantasy5"
        }, // Elves
        {
          name: "Trow",
          development: 36,
          ancestry: "Dark Elfish",
          base: 34,
          odd: 0.8,
          sort: (i: number) => (n(i) / bd(i, [7, 8, 9, 12], 10)) * t[i],
          shield: "hessen"
        }, // Dark Elves
        {
          name: "Durinn",
          development: 53,
          ancestry: "Dwarven",
          base: 35,
          odd: 0.8,
          sort: (i: number) => n(i) + h[i],
          shield: "erebor"
        }, // Dwarven
        {
          name: "Kobblin",
          development: 18,
          ancestry: "Goblin",
          base: 36,
          odd: 0.8,
          sort: (i: number) => t[i] - s[i],
          shield: "moriaOrc"
        }, // Goblin
        {
          name: "Uruk",
          development: 18,
          ancestry: "Orkish",
          base: 37,
          odd: 0.8,
          sort: (i: number) => (h[i] * t[i]) / bd(i, [1, 2, 10, 11]),
          shield: "urukHai"
        }, // Orc
        {
          name: "Yotunn",
          development: 8,
          ancestry: "Giants",
          base: 38,
          odd: 0.8,
          sort: (i: number) => td(i, -10),
          shield: "pavise"
        }, // Giant
        {
          name: "Drake",
          development: 28,
          ancestry: "Drakonic",
          base: 39,
          odd: 0.9,
          sort: (i: number) => -s[i],
          shield: "fantasy2"
        }, // Draconic
        {
          name: "Rakhnid",
          development: 12,
          ancestry: "Arachnid",
          base: 40,
          odd: 0.9,
          sort: (i: number) => t[i] - s[i],
          shield: "horsehead2"
        }, // Arachnid
        {
          name: "Aj'Snaga",
          development: 22,
          ancestry: "Serpents",
          base: 41,
          odd: 0.9,
          sort: (i: number) => n(i) / bd(i, [12], 10),
          shield: "fantasy1"
        } // Serpents
      ];
    }

    if (set === "random") {
      return range(count).map(() => {
        const rnd = rand(Names.nameBases.length - 1);
        const name = Names.getBaseShort(rnd);
        return { name, development: getNameDevelopment(name), base: rnd, odd: 1, shield: this.getRandomShield() };
      });
    }

    // all-world
    return [
      {
        name: "Shwazen",
        development: 36,
        base: 0,
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 10) / bd(i, [6, 8]),
        shield: "hessen"
      },
      {
        name: "Angshire",
        development: 36,
        base: 1,
        odd: 1,
        sort: (i: number) => n(i) / td(i, 10) / sf(i),
        shield: "heater"
      },
      {
        name: "Luari",
        development: 40,
        base: 2,
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 12) / bd(i, [6, 8]),
        shield: "oldFrench"
      },
      {
        name: "Tallian",
        development: 42,
        base: 3,
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 15),
        shield: "horsehead2"
      },
      {
        name: "Astellian",
        development: 36,
        base: 4,
        odd: 0.6,
        sort: (i: number) => n(i) / td(i, 16),
        shield: "spanish"
      },
      {
        name: "Slovan",
        development: 32,
        base: 5,
        odd: 0.7,
        sort: (i: number) => (n(i) / td(i, 6)) * t[i],
        shield: "round"
      },
      {
        name: "Norse",
        development: 30,
        base: 6,
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 5),
        shield: "heater"
      },
      {
        name: "Elladan",
        development: 36,
        base: 7,
        odd: 0.7,
        sort: (i: number) => (n(i) / td(i, 18)) * h[i],
        shield: "boeotian"
      },
      {
        name: "Romian",
        development: 36,
        base: 8,
        odd: 0.7,
        sort: (i: number) => n(i) / td(i, 15),
        shield: "roman"
      },
      {
        name: "Soumi",
        development: 28,
        base: 9,
        odd: 0.3,
        sort: (i: number) => (n(i) / td(i, 5) / bd(i, [9])) * t[i],
        shield: "pavise"
      },
      {
        name: "Koryo",
        development: 36,
        base: 10,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 12) / t[i],
        shield: "round"
      },
      {
        name: "Hantzu",
        development: 42,
        base: 11,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 13),
        shield: "banner"
      },
      {
        name: "Yamoto",
        development: 35,
        base: 12,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 15) / t[i],
        shield: "round"
      },
      {
        name: "Portuzian",
        development: 36,
        base: 13,
        odd: 0.4,
        sort: (i: number) => n(i) / td(i, 17) / sf(i),
        shield: "spanish"
      },
      {
        name: "Nawatli",
        development: 18,
        base: 14,
        odd: 0.1,
        sort: (i: number) => h[i] / td(i, 18) / bd(i, [7]),
        shield: "square"
      },
      {
        name: "Vengrian",
        development: 33,
        base: 15,
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 11) / bd(i, [4])) * t[i],
        shield: "wedged"
      },
      {
        name: "Turchian",
        development: 35,
        base: 16,
        odd: 0.2,
        sort: (i: number) => n(i) / td(i, 13),
        shield: "round"
      },
      {
        name: "Amazi",
        development: 28,
        base: 17,
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 19) / bd(i, [1, 2, 3], 7)) * t[i],
        shield: "round"
      },
      {
        name: "Eurabic",
        development: 40,
        base: 18,
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 26) / bd(i, [1, 2], 7)) * t[i],
        shield: "round"
      },
      {
        name: "Inuk",
        development: 6,
        base: 19,
        odd: 0.05,
        sort: (i: number) => td(i, -1) / bd(i, [10, 11]) / sf(i),
        shield: "square"
      },
      {
        name: "Euskati",
        development: 30,
        base: 20,
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 15)) * h[i],
        shield: "spanish"
      },
      {
        name: "Yoruba",
        development: 27,
        base: 21,
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 15) / bd(i, [5, 7]),
        shield: "vesicaPiscis"
      },
      {
        name: "Keltan",
        development: 30,
        base: 22,
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 11) / bd(i, [6, 8])) * t[i],
        shield: "vesicaPiscis"
      },
      {
        name: "Efratic",
        development: 35,
        base: 23,
        odd: 0.05,
        sort: (i: number) => (n(i) / td(i, 22)) * t[i],
        shield: "diamond"
      },
      {
        name: "Tehrani",
        development: 38,
        base: 24,
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 18)) * h[i],
        shield: "round"
      },
      {
        name: "Maui",
        development: 12,
        base: 25,
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 24) / sf(i) / t[i],
        shield: "round"
      },
      {
        name: "Carnatic",
        development: 33,
        base: 26,
        odd: 0.05,
        sort: (i: number) => n(i) / td(i, 26),
        shield: "round"
      },
      {
        name: "Inqan",
        development: 20,
        base: 27,
        odd: 0.05,
        sort: (i: number) => h[i] / td(i, 13),
        shield: "square"
      },
      {
        name: "Kiswaili",
        development: 28,
        base: 28,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 29) / bd(i, [1, 3, 5, 7]),
        shield: "vesicaPiscis"
      },
      {
        name: "Vietic",
        development: 32,
        base: 29,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 25) / bd(i, [7], 7) / t[i],
        shield: "banner"
      },
      {
        name: "Guantzu",
        development: 38,
        base: 30,
        odd: 0.1,
        sort: (i: number) => n(i) / td(i, 17),
        shield: "banner"
      },
      {
        name: "Ulus",
        development: 26,
        base: 31,
        odd: 0.1,
        sort: (i: number) => (n(i) / td(i, 5) / bd(i, [2, 4, 10], 7)) * t[i],
        shield: "banner"
      },
      {
        name: "Levent",
        development: 35,
        base: 42,
        odd: 0.2,
        sort: (i: number) => (n(i) / td(i, 18)) * sf(i),
        shield: "oval"
      } // Levantine
    ];
  }

  generate() {
    options.map.cultures.set = options.generation.cultures.set;
    this.cells = pack.cells;
    const cultureIds = new Uint16Array(this.cells.i.length); // cell cultures

    const culturesInputNumber = options.generation.cultures.limit;
    const culturesInSetNumber = CULTURE_SETS[options.map.cultures.set]?.max ?? 0;
    let count = Math.min(culturesInputNumber, culturesInSetNumber);
    const populated = this.cells.i.filter((i: number) => this.cells.s[i]); // populated cells

    if (populated.length < count * 25) {
      count = Math.floor(populated.length / 50);
      if (!count) {
        log.warn(`There are no populated cells. Cannot generate cultures`);
        pack.cultures = [
          {
            name: "Wildlands",
            i: 0,
            base: 1,
            shield: "round",
            type: DEFAULT_CULTURE_TYPE,
            tags: []
          }
        ];
        this.cells.culture = cultureIds;

        Dialog.message({
          message: `${t("The climate is harsh and people cannot live in this world.")}<br>${t("No cultures, states and burgs will be created.")}<br>${t("Please consider changing climate settings in the World Configurator")}`,
          title: t("Extreme climate warning")
        });
        return;
      } else {
        log.warn(`Not enough populated cells (${populated.length}). Will generate only ${count} cultures`);
        Dialog.message({
          message: [
            t("There are only {{populated}} populated cells and it's insufficient livable area.", {
              populated: populated.length
            }),
            t("Cultures to generate: {{cultures}}, requested: {{limit}}", {
              cultures: count,
              limit: options.generation.cultures.limit
            }),
            t("Please consider changing climate settings in the World Configurator")
          ].join("<br>"),
          title: t("Extreme climate warning")
        });
      }
    }

    const prioritizeCore = options.generation.template === "continentsAndArcs";
    const caLayout = prioritizeCore ? this.analyzeContinentsAndArcsLayout(populated) : null;
    const selectCultures = (culturesNumber: number): Culture[] => {
      const defaultCultures = this.getDefault(culturesNumber);
      const cultures: Culture[] = [];

      pack.cultures?.forEach(culture => {
        if (culture.lock && !culture.removed) cultures.push(culture);
      });

      if (caLayout) {
        for (let idx = defaultCultures.length - 1; idx >= 0; idx--) {
          const d = defaultCultures[idx];
          const excluded = EXCLUDED_CA_NAMES.has(d.name) || EXCLUDED_CA_BASES.has(d.base);
          const wrongNorth = caLayout.bridgePosition === "south" && (SLAVIC_NAMES.has(d.name) || d.base === 5);
          const wrongSouth =
            caLayout.bridgePosition === "north" &&
            (MIDDLE_EASTERN_NAMES.has(d.name) || MIDDLE_EASTERN_BASES.has(d.base));
          if (excluded || wrongNorth || wrongSouth) defaultCultures.splice(idx, 1);
        }

        const pickedNames = new Set(cultures.map(c => c.name));
        const takeByName = (names: readonly string[], limitCount = Infinity) => {
          let taken = 0;
          for (const targetName of names) {
            if (cultures.length >= culturesNumber || taken >= limitCount) break;
            if (pickedNames.has(targetName)) continue;
            const idx = defaultCultures.findIndex(d => d.name === targetName);
            if (idx === -1) continue;
            cultures.push(defaultCultures[idx] as Culture);
            pickedNames.add(targetName);
            defaultCultures.splice(idx, 1);
            taken++;
          }
        };

        takeByName(ESSENTIAL_CA_NAMES);
        if (caLayout.bridgePosition === "north" || caLayout.bridgePosition === "both") takeByName(["Slovan"], 1);
        if (caLayout.bridgePosition === "south" || caLayout.bridgePosition === "both")
          takeByName(MIDDLE_EASTERN_PRIORITY_NAMES, 1);
        takeByName(EXTRA_EURO_CA_NAMES);
      }

      if (!cultures.length) {
        if (culturesNumber === defaultCultures.length) return defaultCultures as Culture[];
        if (defaultCultures.every(d => d.odd === 1)) return defaultCultures.splice(0, culturesNumber) as Culture[];
      }

      for (let culture: Culture, rnd: number, i = 0; cultures.length < culturesNumber && defaultCultures.length > 0; ) {
        do {
          rnd = rand(defaultCultures.length - 1);
          culture = defaultCultures[rnd] as Culture;
          i++;
        } while (i < 200 && !P(culture.odd as number));
        cultures.push(culture);
        defaultCultures.splice(rnd, 1);
      }
      return cultures;
    };

    const previousCultures = pack.cultures;
    const cultures = selectCultures(count);
    const lockedIdMap = new Map<number, number>();
    cultures.forEach((c: Culture, i: number) => {
      if (c.lock && c.i) lockedIdMap.set(c.i, i + 1);
    });
    const resolveKeptOrigin = (oldOriginId: number): number => {
      let cur = oldOriginId;
      const seen = new Set<number>();
      while (cur > 0 && !seen.has(cur)) {
        const keptId = lockedIdMap.get(cur);
        if (keptId !== undefined) return keptId;
        seen.add(cur);
        cur = previousCultures?.[cur]?.origins?.[0] ?? 0;
      }
      return 0;
    };
    pack.cultures = cultures;
    const centers = quadtree<[number, number]>();
    const colors = getColors(count);
    const emblemShape = Emblems.shape;

    const codes: string[] = [];

    const placeCenter = (sortingFn: (i: number) => number, pool = populated) => {
      const candidates = pool.length ? pool : populated;
      let spacing = (options.map.graph.width + options.map.graph.height) / 2 / count;
      const MAX_ATTEMPTS = 100;

      const sorted = [...candidates].sort((a, b) => sortingFn(b) - sortingFn(a));
      const max = Math.floor(sorted.length / 2);

      let cellId = 0;
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        cellId = sorted[biased(0, max, 5)];
        spacing *= 0.9;
        if (!cultureIds[cellId] && !centers.find(this.cells.p[cellId][0], this.cells.p[cellId][1], spacing)) break;
      }

      if (cultureIds[cellId]) cellId = sorted.find(id => !cultureIds[id]) ?? cellId;
      return cellId;
    };

    cultures.forEach((c: Culture, i: number) => {
      const newId = i + 1;

      if (c.lock) {
        codes.push(c.code as string);
        const lockedCenter = c.center === undefined ? undefined : this.cells.p[c.center];
        if (lockedCenter) centers.add(lockedCenter);

        for (const i of this.cells.i) {
          if (this.cells.culture[i] === c.i) cultureIds[i] = newId;
        }

        c.i = newId;
        const remapped = (c.origins ?? [])
          .map(origin => (origin ? resolveKeptOrigin(origin) : 0))
          .filter(origin => origin > 0 && origin !== newId);
        c.origins = remapped.length ? [...new Set(remapped)] : [0];
        return;
      }

      const sortingFn = c.sort ? c.sort : (i: number) => this.cells.s[i];
      const pool = caLayout ? this.getContinentsAndArcsPool(c, caLayout, populated) : populated;
      const center = placeCenter(sortingFn, pool);

      centers.add(this.cells.p[center]);
      c.center = center;
      c.i = newId;
      delete c.odd;
      delete c.sort;
      c.color = colors[i];
      c.type =
        caLayout && (YAMATO_NAMES.has(c.name) || c.base === 12) && caLayout.easternIslandSet.has(center)
          ? "Naval"
          : this.defineCultureType(center);
      c.expansionism = this.defineCultureExpansionism(c.type);
      c.development ??= DEFAULT_DEVELOPMENT;
      c.origins = [0];
      c.code = abbreviate(c.name, codes);
      codes.push(c.code);
      cultureIds[center] = newId;
      if (emblemShape === "random") c.shield = this.getRandomShield();
      c.tags = c.tags ?? [];
    });

    this.cells.culture = cultureIds;

    // the first culture with id 0 is for wildlands
    cultures.unshift({
      name: "Wildlands",
      i: 0,
      base: 1,
      origins: [null],
      shield: "round",
      type: DEFAULT_CULTURE_TYPE,
      tags: []
    });

    // make sure all bases exist in Names.nameBases
    if (!Names.nameBases.length) {
      log.error("Name base is empty, default nameBases will be applied");
      Names.nameBases = Names.getNameBases();
    }

    cultures.forEach((c: Culture) => {
      c.base = c.base % Names.nameBases.length;
    });
  }

  private defineCultureType(i: number): CultureType {
    if (this.cells.h[i] < 70 && [1, 2, 4].includes(this.cells.biome[i])) return "Nomadic";
    if (this.cells.h[i] > 50) return "Highland";
    const f = pack.features[this.cells.f[this.cells.haven[i]]];
    if (f?.type === "lake" && f.cells > 5) return "Lake";
    if (
      (this.cells.harbor[i] && f?.type !== "lake" && P(0.1)) ||
      (this.cells.harbor[i] === 1 && P(0.6)) ||
      (pack.features[this.cells.f[i]]?.subtype === "isle" && P(0.4))
    )
      return "Naval";
    if (this.cells.r[i] && this.cells.fl[i] > 100) return "River";
    if (this.cells.t[i] > 2 && [3, 7, 8, 9, 10, 12].includes(this.cells.biome[i])) return "Hunting";
    return DEFAULT_CULTURE_TYPE;
  }

  private defineCultureExpansionism(type: CultureType): number {
    let base = 1;
    if (type === "Lake") base = 0.8;
    else if (type === "Naval") base = 1.5;
    else if (type === "River") base = 0.9;
    else if (type === "Nomadic") base = 1.5;
    else if (type === "Hunting") base = 0.7;
    else if (type === "Highland") base = 1.2;
    return rn(((Math.random() * options.generation.cultures.sizeVariety) / 2 + 1) * base, 1);
  }

  /** Primary parent culture id from the culture tree (`origins[0]`), or `0` for top-level / wildlands */
  getParent(cultureId: number): number {
    const culture = pack?.cultures?.[cultureId];
    if (!culture?.i || culture.removed) return 0;
    const parentId = culture.origins?.[0] ?? 0;
    if (!parentId || parentId === cultureId) return 0;
    const parent = pack?.cultures?.[parentId];
    return parent?.i && !parent.removed ? parentId : 0;
  }

  /** Top-level ancestor culture id in the culture tree (`0` for wildlands or missing culture) */
  getRootCulture(cultureId: number): number {
    const culture = pack?.cultures?.[cultureId];
    if (!culture?.i || culture.removed) return 0;
    let cur = cultureId;
    const seen = new Set<number>([cur]);
    while (true) {
      const parentId = this.getParent(cur);
      if (!parentId || seen.has(parentId)) return cur;
      seen.add(parentId);
      cur = parentId;
    }
  }

  /** Direct living child subcultures of `parentId` in the culture tree */
  getSubcultures(parentId: number): Culture[] {
    if (!parentId) return [];
    return pack.cultures.filter(c => Boolean(c?.i && !c.removed && this.getParent(c.i) === parentId));
  }

  /** Living sibling culture ids sharing the same primary parent in the culture tree */
  getSiblings(cultureId: number): number[] {
    const parentId = this.getParent(cultureId);
    if (!parentId) return [];
    return this.getSubcultures(parentId)
      .map(c => c.i)
      .filter(id => id !== cultureId);
  }

  /** Depth of a living culture in the primary culture tree (0 = top-level, 1 = subculture, 2+ = deeper dialect) */
  getDepth(cultureId: number): number {
    const culture = pack?.cultures?.[cultureId];
    if (!culture?.i || culture.removed) return 0;
    let depth = 0;
    let cur = cultureId;
    const seen = new Set<number>([cur]);
    while (true) {
      const parentId = this.getParent(cur);
      if (!parentId || seen.has(parentId)) return depth;
      seen.add(parentId);
      cur = parentId;
      depth++;
    }
  }

  /** All living descendant culture ids beneath `cultureId` in the primary culture tree */
  getDescendants(cultureId: number): number[] {
    if (!cultureId || !pack?.cultures?.[cultureId] || pack.cultures[cultureId].removed) return [];
    const descendants: number[] = [];
    const seen = new Set<number>([cultureId]);
    const queue = [cultureId];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      for (const child of this.getSubcultures(cur)) {
        if (seen.has(child.i)) continue;
        seen.add(child.i);
        descendants.push(child.i);
        queue.push(child.i);
      }
    }
    return descendants;
  }

  private getOriginRoots(cultureId: number): number[] {
    const culture = pack?.cultures?.[cultureId];
    if (!culture?.i || culture.removed) return [];
    const roots = new Set<number>();
    const root = this.getRootCulture(cultureId);
    if (root) roots.add(root);
    for (const origin of culture.origins ?? []) {
      if (origin && origin > 0) {
        const originRoot = this.getRootCulture(origin);
        if (originRoot) roots.add(originRoot);
      }
    }
    return [...roots];
  }

  /** True when two living cultures belong to the same lineage in the culture tree */
  areRelated(a: number, b: number): boolean {
    if (!a || !b) return false;
    if (a === b) return true;
    const cultureA = pack?.cultures?.[a];
    const cultureB = pack?.cultures?.[b];
    if (!cultureA?.i || !cultureB?.i || cultureA.removed || cultureB.removed) return false;
    if (cultureA.origins?.includes(b) || cultureB.origins?.includes(a)) return true;
    const rootsA = this.getOriginRoots(a);
    const rootsB = new Set(this.getOriginRoots(b));
    return rootsA.some(r => rootsB.has(r));
  }

  /** Kinship tier between two cultures: 0 same, 1 parent/child/sibling, 2 same clade, -1 unrelated */
  getKinship(a: number, b: number): -1 | 0 | 1 | 2 {
    if (!a || !b) return -1;
    if (a === b) return 0;
    const cultureA = pack?.cultures?.[a];
    const cultureB = pack?.cultures?.[b];
    if (!cultureA?.i || !cultureB?.i || cultureA.removed || cultureB.removed) return -1;
    const parentA = this.getParent(a);
    const parentB = this.getParent(b);
    if (
      parentA === b ||
      parentB === a ||
      (parentA > 0 && parentA === parentB) ||
      cultureA.origins?.includes(b) ||
      cultureB.origins?.includes(a)
    )
      return 1;
    return this.areRelated(a, b) ? 2 : -1;
  }

  private pickSubcultureBase(parentBase: number, usedBases: Set<number>): number {
    const dialect = NAME_BASE_DIALECT_FAMILIES.find(group => group.includes(parentBase));
    if (dialect) {
      const valid = dialect.filter(id => id < Names.nameBases.length);
      const unused = valid.filter(id => id !== parentBase && !usedBases.has(id));
      if (unused.length && P(0.8)) return unused[rand(unused.length - 1)];
      if (valid.length > 1 && P(0.6)) return valid[rand(valid.length - 1)];
    }

    const family = NAME_BASE_FAMILIES.find(group => group.includes(parentBase));
    if (!family) return parentBase;
    const valid = family.filter(id => id < Names.nameBases.length);
    const unused = valid.filter(id => id !== parentBase && !usedBases.has(id));
    if (unused.length && P(0.55)) return unused[rand(unused.length - 1)];
    if (valid.length > 1 && P(0.35)) return valid[rand(valid.length - 1)];
    return parentBase;
  }

  /** Hop distance inside same-clade cells from the nearest unrelated-culture border (`-1` if isolated) */
  private computeForeignBorderDistance(): Int16Array {
    const { cells } = pack;
    const dist = new Int16Array(cells.i.length).fill(-1);
    const queue: number[] = [];

    for (const cell of cells.i) {
      const owner = cells.culture[cell];
      if (!owner || cells.s[cell] <= 0) continue;
      for (const neib of cells.c[cell]) {
        const neibOwner = cells.culture[neib];
        if (neibOwner > 0 && !this.areRelated(owner, neibOwner)) {
          dist[cell] = 0;
          queue.push(cell);
          break;
        }
      }
    }

    for (let head = 0; head < queue.length; head++) {
      const q = queue[head];
      const nextDist = dist[q] + 1;
      const owner = cells.culture[q];
      for (const neib of cells.c[q]) {
        if (dist[neib] !== -1) continue;
        const neibOwner = cells.culture[neib];
        if (neibOwner > 0 && cells.s[neib] > 0 && this.areRelated(owner, neibOwner)) {
          dist[neib] = nextDist;
          queue.push(neib);
        }
      }
    }

    return dist;
  }

  private analyzeContinentsAndArcsLayout(populated: number[]): ContinentsAndArcsLayout {
    const cells = this.cells ?? pack.cells;
    const graphWidth = options.map.graph.width || 1;
    const features = new Map<number, { id: number; cells: number[]; sumX: number; sumY: number }>();

    for (const cell of populated) {
      if (cells.h[cell] < 20) continue;
      const fId = cells.f[cell];
      let bucket = features.get(fId);
      if (!bucket) {
        bucket = { id: fId, cells: [], sumX: 0, sumY: 0 };
        features.set(fId, bucket);
      }
      bucket.cells.push(cell);
      bucket.sumX += cells.p[cell][0];
      bucket.sumY += cells.p[cell][1];
    }

    const ordered = [...features.values()]
      .map(b => ({ ...b, cx: b.sumX / b.cells.length, cy: b.sumY / b.cells.length }))
      .sort((a, b) => b.cells.length - a.cells.length);

    if (!ordered.length) {
      return {
        neckX: graphWidth / 2,
        bridgePosition: "both",
        westContinentCells: [],
        eastContinentCells: [],
        easternIslandCells: [],
        easternIslandSet: new Set(),
        bridgeCells: [],
        northBridgeCells: [],
        southBridgeCells: [],
        offshoreIslandCells: []
      };
    }

    const f0 = ordered[0];
    const f1 = ordered[1];
    let continentFeatureIds: Set<number>;
    let neckX: number;
    let corridorHalf: number;
    let eastIslandThresholdX: number;
    let westContinentCells: number[];
    let eastContinentCells: number[];
    let disconnectedPair: { westCx: number; eastCx: number } | null = null;

    if (f1 && f1.cells.length >= f0.cells.length * 0.25 && Math.abs(f0.cx - f1.cx) > graphWidth * 0.22) {
      const [west, east] = f0.cx <= f1.cx ? [f0, f1] : [f1, f0];
      continentFeatureIds = new Set([west.id, east.id]);
      neckX = (west.cx + east.cx) / 2;
      corridorHalf = Math.max(graphWidth * 0.08, (east.cx - west.cx) * 0.35);
      eastIslandThresholdX = east.cx;
      disconnectedPair = { westCx: west.cx, eastCx: east.cx };
      westContinentCells = west.cells;
      eastContinentCells = east.cells;
    } else {
      continentFeatureIds = new Set([f0.id]);
      let minX = Infinity;
      let maxX = -Infinity;
      const landCells: number[] = [];
      for (const cell of cells.i) {
        if (cells.f[cell] !== f0.id || cells.h[cell] < 20) continue;
        landCells.push(cell);
        const x = cells.p[cell][0];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
      if (!landCells.length) {
        for (const cell of f0.cells) {
          const x = cells.p[cell][0];
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      const spanX = Math.max(1, maxX - minX);
      const midX = (minX + maxX) / 2;
      const startX = minX + 0.28 * spanX;
      const bandWidth = 0.44 * spanX;
      const sliceCount = 12;
      const counts = new Int32Array(sliceCount);
      for (const cell of landCells.length ? landCells : f0.cells) {
        const x = cells.p[cell][0];
        if (x < startX || x > startX + bandWidth) continue;
        const idx = Math.min(sliceCount - 1, Math.floor(((x - startX) / bandWidth) * sliceCount));
        counts[idx]++;
      }
      let bestIdx = Math.floor(sliceCount / 2);
      let bestCount = Infinity;
      let bestDist = Infinity;
      for (let i = 0; i < sliceCount; i++) {
        const sliceX = startX + ((i + 0.5) / sliceCount) * bandWidth;
        const dist = Math.abs(sliceX - midX);
        if (counts[i] < bestCount || (counts[i] === bestCount && dist < bestDist)) {
          bestCount = counts[i];
          bestDist = dist;
          bestIdx = i;
        }
      }
      neckX = startX + ((bestIdx + 0.5) / sliceCount) * bandWidth;
      corridorHalf = Math.max(spanX * 0.14, graphWidth * 0.06);
      eastIslandThresholdX = neckX + corridorHalf;
      westContinentCells = f0.cells.filter(c => cells.p[c][0] < neckX);
      eastContinentCells = f0.cells.filter(c => cells.p[c][0] >= neckX);
    }

    let contMinY = Infinity;
    let contMaxY = -Infinity;
    const allLandCells: number[] = [];
    const disconnectedMiddleLand: number[] = [];
    for (const cell of cells.i) {
      if (cells.h[cell] < 20) continue;
      const x = cells.p[cell][0];
      const fId = cells.f[cell];
      const inCont = continentFeatureIds.has(fId);
      const inCorridor = Math.abs(x - neckX) <= corridorHalf;
      if (!inCont && !inCorridor) continue;
      allLandCells.push(cell);
      if (disconnectedPair && !inCont && x > disconnectedPair.westCx && x < disconnectedPair.eastCx) {
        disconnectedMiddleLand.push(cell);
      }
      const y = cells.p[cell][1];
      if (y < contMinY) contMinY = y;
      if (y > contMaxY) contMaxY = y;
    }
    const contMidY = Number.isFinite(contMinY) ? (contMinY + contMaxY) / 2 : (options.map.graph.height || 1) / 2;

    let corridorLand = disconnectedMiddleLand.length
      ? disconnectedMiddleLand
      : allLandCells.filter(c => Math.abs(cells.p[c][0] - neckX) <= corridorHalf);
    if (!corridorLand.length) {
      corridorLand = cells.i.filter(
        (c: number) => cells.h[c] >= 20 && Math.abs(cells.p[c][0] - neckX) <= corridorHalf * 1.6
      );
    }

    let northCount = 0;
    let southCount = 0;
    for (const cell of corridorLand) {
      if (cells.p[cell][1] < contMidY) northCount++;
      else southCount++;
    }
    const totalCorridor = Math.max(1, northCount + southCount);
    const northShare = northCount / totalCorridor;
    const southShare = southCount / totalCorridor;
    const bridgePosition: ContinentsAndArcsLayout["bridgePosition"] =
      northCount > 0 && southCount > 0 && northShare >= 0.28 && southShare >= 0.28
        ? "both"
        : southShare > northShare
          ? "south"
          : "north";

    const populatedLand = populated.filter(c => cells.h[c] >= 20);
    const disconnectedMiddlePop = disconnectedPair
      ? populatedLand.filter(
          c =>
            !continentFeatureIds.has(cells.f[c]) &&
            cells.p[c][0] > disconnectedPair.westCx &&
            cells.p[c][0] < disconnectedPair.eastCx
        )
      : [];
    let bridgeCells = disconnectedMiddlePop.length
      ? disconnectedMiddlePop
      : populatedLand.filter(c => Math.abs(cells.p[c][0] - neckX) <= corridorHalf);
    if (!bridgeCells.length) {
      bridgeCells = populatedLand.filter(c => Math.abs(cells.p[c][0] - neckX) <= corridorHalf * 1.6);
    }
    const northRaw = bridgeCells.filter(c => cells.p[c][1] < contMidY);
    const southRaw = bridgeCells.filter(c => cells.p[c][1] >= contMidY);
    const northBridgeCells = northRaw.length ? northRaw : bridgeCells;
    const southBridgeCells = southRaw.length ? southRaw : bridgeCells;

    const offshoreIslandCells = populatedLand.filter(c => !continentFeatureIds.has(cells.f[c]));
    const easternIslandCells: number[] = [];
    for (const bucket of ordered) {
      if (!continentFeatureIds.has(bucket.id) && bucket.cx > eastIslandThresholdX) {
        easternIslandCells.push(...bucket.cells);
      }
    }

    return {
      neckX,
      bridgePosition,
      westContinentCells,
      eastContinentCells,
      easternIslandCells,
      easternIslandSet: new Set(easternIslandCells),
      bridgeCells,
      northBridgeCells,
      southBridgeCells,
      offshoreIslandCells
    };
  }

  private getContinentsAndArcsPool(
    culture: { name: string; base: number },
    layout: ContinentsAndArcsLayout,
    populated: number[]
  ): number[] {
    if (YAMATO_NAMES.has(culture.name) || culture.base === 12) {
      return layout.easternIslandCells.length ? layout.easternIslandCells : layout.eastContinentCells;
    }
    if (EAST_ASIAN_MAINLAND_NAMES.has(culture.name) || EAST_ASIAN_MAINLAND_BASES.has(culture.base)) {
      return layout.eastContinentCells;
    }
    if (WESTERN_EURO_NAMES.has(culture.name) || WESTERN_EURO_BASES.has(culture.base)) {
      return layout.westContinentCells;
    }
    if (SLAVIC_NAMES.has(culture.name) || culture.base === 5) {
      return layout.northBridgeCells.length ? layout.northBridgeCells : layout.bridgeCells;
    }
    if (MIDDLE_EASTERN_NAMES.has(culture.name) || MIDDLE_EASTERN_BASES.has(culture.base)) {
      return layout.southBridgeCells.length ? layout.southBridgeCells : layout.bridgeCells;
    }
    if (culture.base === 25) {
      return layout.offshoreIslandCells.length ? layout.offshoreIslandCells : layout.eastContinentCells;
    }
    return populated;
  }

  private isCoreContinentsAndArcsCulture(name: string): boolean {
    return (
      ESSENTIAL_CA_NAMES.includes(name) ||
      EXTRA_EURO_CA_NAMES.includes(name) ||
      SLAVIC_NAMES.has(name) ||
      MIDDLE_EASTERN_NAMES.has(name)
    );
  }

  /** Branch regional subcultures inside existing culture territories and expand them. Returns created ids */
  generateSubcultures(
    count = options.generation.cultures.subcultures,
    parentId?: number,
    opts?: SubcultureOptions
  ): number[] {
    if (count < 1) return [];
    if (parentId !== undefined) {
      if (!parentId) throw new Error("Wildlands cannot have subcultures");
      this.living(parentId);
    }

    const mode = opts?.mode ?? "branch";
    const deepBranchChance = opts?.deepBranchChance ?? 0.22;
    const maxDepth = opts?.maxDepth ?? 3;

    this.cells = pack.cells;
    const { cells, cultures } = pack;
    const centers = quadtree<[number, number]>();
    const usedCenters = new Set<number>();
    const usedNames = new Set<string>();
    const codes: string[] = [];
    const cellsByCulture = new Map<number, number[]>();
    const eligibleCounts = new Map<number, number>();

    for (const culture of cultures) {
      if (!culture.i || culture.removed) continue;
      usedNames.add(culture.name);
      if (culture.code) codes.push(culture.code);
      if (culture.center !== undefined) {
        usedCenters.add(culture.center);
        centers.add(cells.p[culture.center]);
      }
      cellsByCulture.set(culture.i, []);
      eligibleCounts.set(culture.i, 0);
    }

    const rebuildTerritories = () => {
      for (const c of cultures) {
        if (c?.i && !c.removed) {
          if (!cellsByCulture.has(c.i)) cellsByCulture.set(c.i, []);
          eligibleCounts.set(c.i, 0);
        }
      }
      for (const list of cellsByCulture.values()) list.length = 0;
      for (const cell of cells.i) {
        const owner = cells.culture[cell];
        if (owner && cells.s[cell] > 0 && !usedCenters.has(cell)) {
          cellsByCulture.get(owner)?.push(cell);
          eligibleCounts.set(owner, (eligibleCounts.get(owner) || 0) + 1);
        }
      }
    };
    rebuildTerritories();

    const caLayout =
      options.generation.template === "continentsAndArcs"
        ? this.analyzeContinentsAndArcsLayout(cells.i.filter((i: number) => cells.s[i] > 0))
        : null;

    const minCellsRequired = parentId !== undefined ? 4 : 12;
    const prioritizeCore = parentId === undefined && options.generation.template === "continentsAndArcs";
    const cellFloor = (c: Culture) =>
      prioritizeCore && this.isCoreContinentsAndArcsCulture(c.name) ? 4 : minCellsRequired;
    const subMinCellsRequired = Math.max(minCellsRequired, 16);
    const sMax = (max(cells.s) as number) || 1;
    let foreignDist = this.computeForeignBorderDistance();
    const usedBases = new Map<number, Set<number>>();
    const approxStep = Math.sqrt((options.map.graph.width * options.map.graph.height) / Math.max(cells.i.length, 1));
    const baseSpacing = (options.map.graph.width + options.map.graph.height) / 2 / Math.max(cultures.length + count, 8);
    const created: number[] = [];
    let batchParentId = 0;
    let batchRemaining = 0;
    const midExpandAt =
      parentId === undefined &&
      count >= 6 &&
      deepBranchChance > 0 &&
      maxDepth >= 3 &&
      !cultures.some(c => c.i && !c.removed && this.getParent(c.i) > 0)
        ? Math.ceil(count * 0.7)
        : 0;

    const eligibleCount = (id: number) => eligibleCounts.get(id) ?? 0;
    const eligibleCells = (id: number) => (cellsByCulture.get(id) ?? []).filter(c => !usedCenters.has(c));

    const pickWeighted = (pool: Culture[]): Culture => {
      const weights = pool.map(c => eligibleCount(c.i));
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      let roll = Math.random() * totalWeight;
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[i];
        if (roll <= 0) return pool[i];
      }
      return pool[pool.length - 1];
    };

    const pickParent = (remaining: number): Culture | undefined => {
      if (parentId !== undefined) {
        return eligibleCount(parentId) >= minCellsRequired ? cultures[parentId] : undefined;
      }
      if (
        batchParentId &&
        batchRemaining > 0 &&
        this.getDepth(batchParentId) < maxDepth - 1 &&
        eligibleCount(batchParentId) >= cellFloor(cultures[batchParentId])
      ) {
        batchRemaining--;
        return cultures[batchParentId];
      }
      const eligible = cultures.filter(
        c => c.i && !c.removed && !c.lock && this.getDepth(c.i) < maxDepth - 1 && eligibleCount(c.i) >= cellFloor(c)
      );
      if (!eligible.length) return undefined;
      if (prioritizeCore) {
        const unbranchedCore = eligible.filter(
          c =>
            this.getDepth(c.i) === 0 && this.isCoreContinentsAndArcsCulture(c.name) && !this.getSubcultures(c.i).length
        );
        if (unbranchedCore.length) {
          batchParentId = 0;
          batchRemaining = 0;
          return pickWeighted(unbranchedCore);
        }
      }
      const topLevel = eligible.filter(c => this.getDepth(c.i) === 0);
      const subEligible = eligible.filter(c => this.getDepth(c.i) > 0 && eligibleCount(c.i) >= subMinCellsRequired);
      const useSub = subEligible.length > 0 && (!topLevel.length || P(deepBranchChance));
      const pool = useSub ? subEligible : topLevel.length ? topLevel : eligible;
      const chosen = pickWeighted(pool);
      const chosenFloor = cellFloor(chosen);
      const maxBatch = useSub
        ? Math.max(1, Math.min(2, Math.floor(eligibleCount(chosen.i) / subMinCellsRequired)))
        : Math.max(2, Math.min(4, Math.floor(eligibleCount(chosen.i) / chosenFloor)));
      batchParentId = chosen.i;
      batchRemaining = Math.min(remaining - 1, maxBatch - 1);
      return chosen;
    };

    for (let step = 0; step < count; step++) {
      if (midExpandAt && step === midExpandAt && created.length) {
        this.expand();
        rebuildTerritories();
        foreignDist = this.computeForeignBorderDistance();
        batchParentId = 0;
        batchRemaining = 0;
      }

      const parent = pickParent(count - step);
      if (!parent) break;
      const parentCells = eligibleCells(parent.i);
      if (parentCells.length < cellFloor(parent)) break;

      const parentCenter = parent.center ?? parentCells[0];
      const [px, py] = cells.p[parentCenter];
      const parentFeature = cells.f[parentCenter];
      const parentBiome = cells.biome[parentCenter];

      const unusedPresets = getSubculturePresets(parent.name).filter(p => !usedNames.has(p.name));
      const preset: SubculturePreset | undefined = unusedPresets.length
        ? unusedPresets[rand(unusedPresets.length - 1)]
        : undefined;

      const siblings = this.getSubcultures(parent.i);
      const siblingPoints = siblings.flatMap(s => (s.center !== undefined ? [cells.p[s.center]] : []));
      const targetSpacing = minmax(
        (Math.sqrt(parentCells.length) * approxStep) / Math.max(2, Math.sqrt(siblings.length + 2)),
        approxStep * 1.6,
        Math.max(approxStep * 2, baseSpacing * 1.4)
      );
      const coreRadius =
        mode === "branch"
          ? Math.max(approxStep * 1.5, Math.min(targetSpacing * 0.85, Math.sqrt(parentCells.length) * approxStep * 0.3))
          : 0;
      const hasOuterCell =
        mode === "branch" &&
        parentCells.some(cell => Math.hypot(cells.p[cell][0] - px, cells.p[cell][1] - py) >= coreRadius);

      const rootCulture = cultures[this.getRootCulture(parent.i)];
      const isYamatoLine = rootCulture && (YAMATO_NAMES.has(rootCulture.name) || rootCulture.base === 12);
      const islandParentCells =
        caLayout && isYamatoLine && caLayout.easternIslandCells.length
          ? parentCells.filter(c => caLayout.easternIslandSet.has(c))
          : [];
      const candidateCells = islandParentCells.length ? islandParentCells : parentCells;

      const ranked = candidateCells
        .map(cell => {
          const [cx, cy] = cells.p[cell];
          const fd = foreignDist[cell] < 0 ? 99 : foreignDist[cell];
          const interiorWeight = fd === 0 ? 0.18 : fd === 1 ? 0.75 : Math.min(3.5, 1.4 + fd * 0.45);
          const parentDist = Math.hypot(cx - px, cy - py);

          let minDist = parentDist;
          if (siblingPoints.length) {
            minDist = Infinity;
            for (const [sx, sy] of siblingPoints) {
              const d = Math.hypot(cx - sx, cy - sy);
              if (d < minDist) minDist = d;
            }
          }
          const ideal = targetSpacing * (siblingPoints.length ? 1.35 : 1.4);
          const spread = targetSpacing * (siblingPoints.length ? 0.9 : 1.1);
          const peak = siblingPoints.length ? 4.5 : 3.0;
          const adjacencyWeight = 1 + peak * Math.exp(-(((minDist - ideal) / spread) ** 2));

          const nicheWeight =
            (cells.f[cell] !== parentFeature ? 1.35 : 1) * (cells.biome[cell] !== parentBiome ? 1.2 : 1);
          const corePenalty = mode === "branch" && hasOuterCell && parentDist < coreRadius ? 0.05 : 1;
          let presetBonus = 1;
          if (preset) {
            if (preset.biomes?.includes(cells.biome[cell])) presetBonus *= 1.4;
            if (preset.coastal && cells.harbor[cell]) presetBonus *= 1.4;
            if (preset.highland && cells.h[cell] >= 50) presetBonus *= 1.4;
          }
          return {
            cell,
            score:
              interiorWeight *
              adjacencyWeight *
              nicheWeight *
              corePenalty *
              presetBonus *
              (1 + 0.5 * (cells.s[cell] / sMax))
          };
        })
        .sort((a, b) => b.score - a.score);

      const topSpan = Math.max(0, Math.floor(ranked.length / 5));
      let center = ranked[0].cell;
      let spacing = Math.min(baseSpacing, targetSpacing * 0.9);
      for (let attempt = 0; attempt < 40; attempt++) {
        const candidate = ranked[biased(0, topSpan, 5)].cell;
        const [x, y] = cells.p[candidate];
        if (!centers.find(x, y, spacing)) {
          center = candidate;
          break;
        }
        spacing *= 0.85;
      }

      usedCenters.add(center);
      const centerOwner = cells.culture[center];
      if (centerOwner) eligibleCounts.set(centerOwner, Math.max(0, (eligibleCounts.get(centerOwner) || 0) - 1));
      centers.add(cells.p[center]);

      const parentBases = usedBases.get(parent.i) ?? new Set<number>();
      usedBases.set(parent.i, parentBases);
      const base =
        preset?.base !== undefined && preset.base < Names.nameBases.length
          ? preset.base
          : this.pickSubcultureBase(parent.base, parentBases) % Names.nameBases.length;
      parentBases.add(base);

      let name = preset ? preset.name : Names.getBase(base, 5, 9, "");
      if (!preset) {
        for (let t = 0; t < 15 && usedNames.has(name); t++) name = Names.getBase(base, 5, 9, "");
      }
      if (usedNames.has(name)) name = `${name} ${created.length + 1}`;
      usedNames.add(name);

      const code = abbreviate(name, codes);
      codes.push(code);

      const canAdoptPresetType = (presetType: CultureType | undefined, cell: number): boolean => {
        if (!presetType) return false;
        if (presetType === "Highland") return cells.h[cell] >= 50;
        if (presetType === "Naval") return Boolean(cells.harbor[cell]) || cells.t[cell] === 1;
        if (presetType === "Lake") return pack.features[cells.f[cells.haven[cell]]]?.type === "lake";
        if (presetType === "River") return Boolean(cells.r[cell]);
        if (presetType === "Nomadic") return cells.h[cell] < 70 && [1, 2, 4].includes(cells.biome[cell]);
        return true;
      };
      const type = canAdoptPresetType(preset?.type, center) ? preset!.type! : this.defineCultureType(center);
      const color = getMixedColor(parent.color || getRandomColor(), 0.28, (Math.random() - 0.5) * 0.5);
      const expansionism = rn(minmax((parent.expansionism ?? 1) * (0.45 + Math.random() * 0.35), 0.4, 2.0), 1);
      const development = minmax((parent.development ?? DEFAULT_DEVELOPMENT) + rand(-5, 5), 1, 100);
      const shield = Emblems.shape === "random" ? this.getRandomShield() : parent.shield;

      const id = cultures.length;
      const subculture: Culture = {
        name,
        i: id,
        base,
        shield,
        center,
        color,
        type,
        expansionism,
        development,
        origins: [parent.i],
        code,
        tags: []
      };
      if (parent.ancestry) subculture.ancestry = parent.ancestry;

      cultures.push(subculture);
      cells.culture[center] = id;
      created.push(id);
    }

    if (created.length) this.expand();
    return created;
  }

  /** Spawn rare borderland hybrid (creole) cultures along frontiers between unrelated cultures. Returns created ids */
  generateHybrids(count = options.generation.cultures.hybrids): number[] {
    if (count < 1) return [];
    this.cells = pack.cells;
    const { cells, cultures } = pack;
    const centers = quadtree<[number, number]>();
    const usedCenters = new Set<number>();
    const usedNames = new Set<string>();
    const codes: string[] = [];
    const existingPairs = new Set<string>();

    for (const culture of cultures) {
      if (!culture.i || culture.removed) continue;
      usedNames.add(culture.name);
      if (culture.code) codes.push(culture.code);
      if (culture.center !== undefined) {
        usedCenters.add(culture.center);
        centers.add(cells.p[culture.center]);
      }
      const origins = (culture.origins ?? []).filter((o): o is number => Boolean(o && o > 0));
      if (origins.length >= 2) {
        for (let i = 0; i < origins.length; i++) {
          for (let j = i + 1; j < origins.length; j++) {
            const a = origins[i];
            const b = origins[j];
            existingPairs.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
          }
        }
      }
    }

    const frontierPairs = new Map<string, { a: number; b: number; cells: number[] }>();
    for (const cell of cells.i) {
      if (cells.h[cell] < 20 || cells.s[cell] <= 0 || usedCenters.has(cell)) continue;
      const ownerA = cells.culture[cell];
      const cultureA = cultures[ownerA];
      if (!ownerA || !cultureA || cultureA.removed || cultureA.lock) continue;

      for (const neib of cells.c[cell]) {
        const ownerB = cells.culture[neib];
        const cultureB = cultures[ownerB];
        if (!ownerB || !cultureB || cultureB.removed || cultureB.lock || ownerA === ownerB) continue;
        if (this.areRelated(ownerA, ownerB)) continue;

        const lo = Math.min(ownerA, ownerB);
        const hi = Math.max(ownerA, ownerB);
        const key = `${lo}-${hi}`;
        if (existingPairs.has(key)) continue;

        let entry = frontierPairs.get(key);
        if (!entry) {
          entry = { a: lo, b: hi, cells: [] };
          frontierPairs.set(key, entry);
        }
        entry.cells.push(cell);
        break;
      }
    }

    const candidates = [...frontierPairs.values()].filter(p => p.cells.length >= 2);
    if (!candidates.length) return [];

    const spacing = (options.map.graph.width + options.map.graph.height) / 2 / Math.max(cultures.length + count, 8);
    const created: number[] = [];

    for (let step = 0; step < count && candidates.length; step++) {
      const weights = candidates.map(c => c.cells.length);
      const total = weights.reduce((a, b) => a + b, 0);
      let roll = Math.random() * total;
      let pickedIdx = candidates.length - 1;
      for (let i = 0; i < candidates.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          pickedIdx = i;
          break;
        }
      }

      const [pair] = candidates.splice(pickedIdx, 1);
      const sorted = pair.cells.filter(c => !usedCenters.has(c)).sort((a, b) => cells.s[b] - cells.s[a]);
      if (!sorted.length) continue;

      const center =
        sorted.find(cell => {
          const [x, y] = cells.p[cell];
          return !centers.find(x, y, spacing * 0.65);
        }) ?? sorted[0];

      usedCenters.add(center);
      centers.add(cells.p[center]);

      const parentA = cultures[pair.a];
      const parentB = cultures[pair.b];
      const base = (P(0.5) ? parentA.base : parentB.base) % Names.nameBases.length;

      let name = Names.getBase(base, 5, 9, "");
      for (let t = 0; t < 15 && usedNames.has(name); t++) name = Names.getBase(base, 5, 9, "");
      if (usedNames.has(name)) name = `${name} ${created.length + 1}`;
      usedNames.add(name);

      const code = abbreviate(name, codes);
      codes.push(code);

      const blended = d3Color(
        interpolateRgb(parentA.color || getRandomColor(), parentB.color || getRandomColor())(0.5)
      );
      const color = blended ? blended.formatHex() : getMixedColor(parentA.color || getRandomColor(), 0.5, 0);
      const development = minmax(
        Math.round(((parentA.development ?? DEFAULT_DEVELOPMENT) + (parentB.development ?? DEFAULT_DEVELOPMENT)) / 2),
        1,
        100
      );
      const expansionism = rn(minmax(((parentA.expansionism ?? 1) + (parentB.expansionism ?? 1)) * 0.35, 0.4, 1.3), 1);
      const shield = Emblems.shape === "random" ? this.getRandomShield() : P(0.5) ? parentA.shield : parentB.shield;
      const type = this.defineCultureType(center);

      const id = cultures.length;
      const hybrid: Culture = {
        name,
        i: id,
        base,
        shield,
        center,
        color,
        type,
        expansionism,
        development,
        origins: [pair.a, pair.b],
        code,
        tags: ["hybrid"]
      };
      if (parentA.ancestry && parentA.ancestry === parentB.ancestry) hybrid.ancestry = parentA.ancestry;

      cultures.push(hybrid);
      cells.culture[center] = id;
      created.push(id);
    }

    if (created.length) this.expand();
    return created;
  }

  /** Found a culture centered at a map point; it takes land when cultures are recalculated. Returns its id */
  add(x: number, y: number): number {
    const center = Pack.requireCell(x, y);
    if (pack.cells.h[center] < 20) throw new Error("A culture center cannot be placed in the water");
    if (pack.cultures.some(c => c.i && !c.removed && c.center === center))
      throw new Error(`Cell ${center} is already a culture center`);
    const defaultCultures = this.getDefault();
    let culture: number, base: number, name: string, ancestry: string | undefined, development: number | undefined;

    if (pack.cultures.length < defaultCultures.length) {
      // add one of the default cultures
      culture = pack.cultures.length;
      base = defaultCultures[culture].base;
      name = defaultCultures[culture].name;
      ancestry = defaultCultures[culture].ancestry;
      development = defaultCultures[culture].development;
    } else {
      // add random culture based on one of the current ones
      culture = rand(pack.cultures.length - 1);
      name = Names.getCulture(culture, 5, 8, "");
      base = pack.cultures[culture].base;
      ancestry = pack.cultures[culture].ancestry;
      development = pack.cultures[culture].development;
    }

    const code = abbreviate(name, pack.cultures.map(c => c.code) as string[]);
    const i = pack.cultures.length;
    const color = getRandomColor();

    const newCulture: Culture = {
      name,
      color,
      base,
      center,
      i,
      expansionism: 1,
      development: development ?? DEFAULT_DEVELOPMENT,
      type: DEFAULT_CULTURE_TYPE,
      cells: 0,
      area: 0,
      rural: 0,
      urban: 0,
      origins: [pack.cells.culture[center]],
      code,
      shield: Emblems.shape === "random" ? this.getRandomShield() : "",
      tags: []
    };
    if (ancestry) newCulture.ancestry = ancestry;
    pack.cultures.push(newCulture);
    return i;
  }

  private runExpansion(
    seedCultures: Culture[],
    target: PackedGraph["cells"]["culture"],
    hasLocked: boolean,
    cladeOwner?: Uint16Array,
    allowedRootsByCulture?: Map<number, Set<number>>
  ): void {
    const { cells, cultures } = pack;
    const n = cells.i.length;
    const queue = new FlatQueue();
    // Float64Array — Float32 rounding breaks the staleness check (see equivalent
    // comment in states-generator.ts). BFS would stop at first hop.
    const cost = new Float64Array(n);
    const cellCulture = new Uint16Array(n);

    const growthRate = options.generation.cultures.growthRate;
    const maxExpansionCost = cells.i.length * 0.6 * growthRate; // limit cost for culture growth

    // Seed BFS. Push with priority 1 to match the cost[center] = 1 sentinel
    // that protects seed cells from being overwritten by reverse expansion.
    for (const culture of seedCultures) {
      if (!culture.i || culture.removed || culture.lock) continue;
      const center = culture.center as number;
      if (cells.pop[center] > 0 && (!target[center] || !cultures[target[center]]?.lock)) {
        target[center] = culture.i;
      }
      cost[center] = 1;
      cellCulture[center] = culture.i as number;
      queue.push(center, 1);
    }

    const getBiomeCost = (c: number, biome: number, type: string) => {
      if (cells.biome[cultures[c].center as number] === biome) return 10; // tiny penalty for native biome
      if (type === "Hunting") return pack.biomes[biome].cost * 5; // non-native biome penalty for hunters
      if (type === "Nomadic" && biome > 4 && biome < 10) return pack.biomes[biome].cost * 10; // forest biome penalty for nomads
      return pack.biomes[biome].cost * 2; // general non-native biome penalty
    };

    const getHeightCost = (i: number, h: number, type: string) => {
      const f = pack.features[cells.f[i]],
        a = cells.area[i];
      if (type === "Lake" && f.type === "lake") return 10; // no lake crossing penalty for Lake cultures
      if (type === "Naval" && h < 20) return a * 2; // low sea/lake crossing penalty for Naval cultures
      if (type === "Nomadic" && h < 20) return a * 50; // giant sea/lake crossing penalty for Nomads
      if (h < 20) return a * 6; // general sea/lake crossing penalty
      if (type === "Highland" && h < 44) return 3000; // giant penalty for highlanders on lowlands
      if (type === "Highland" && h < 62) return 200; // giant penalty for highlanders on lowhills
      if (type === "Highland") return 0; // no penalty for highlanders on highlands
      if (h >= 67) return 200; // general mountains crossing penalty
      if (h >= 44) return 30; // general hills crossing penalty
      return 0;
    };

    const getRiverCost = (riverId: number, cellId: number, type: string) => {
      if (type === "River") return riverId ? 0 : 100; // penalty for river cultures
      if (!riverId) return 0; // no penalty for others if there is no river
      return minmax(cells.fl[cellId] / 10, 20, 100); // river penalty from 20 to 100 based on flux
    };

    const getTypeCost = (t: number, type: string) => {
      if (t === 1) return type === "Naval" || type === "Lake" ? 0 : type === "Nomadic" ? 60 : 20; // penalty for coastline
      if (t === 2) return type === "Naval" || type === "Nomadic" ? 30 : 0; // low penalty for land level 2 for Navals and nomads
      if (t !== -1) return type === "Naval" || type === "Lake" ? 100 : 0; // penalty for mainland for navals
      return 0;
    };

    while (queue.length) {
      const priority = queue.peekValue() as number;
      const cellId = queue.pop() as number;
      // Skip stale entries — a cheaper cost was pushed for this cell since
      if (priority !== cost[cellId]) continue;

      const cultureId = cellCulture[cellId];
      const culture = cultures[cultureId];
      const type = culture.type as string;
      const expansionism = culture.expansionism as number;

      for (const neibCellId of cells.c[cellId]) {
        if (hasLocked) {
          const neibCultureId = cells.culture[neibCellId];
          if (neibCultureId && cultures[neibCultureId].lock) continue; // do not overwrite cell of locked culture
        }

        const neibBiome = cells.biome[neibCellId];
        const biomeCost = getBiomeCost(cultureId, neibBiome, type);
        // biomeChangeCost preserved as always-0 to match the original (buggy-but-tuned)
        // FMG behaviour. The other expansion costs are balanced around this; restoring
        // the 20-on-change penalty starves expansion at 500K density.
        const biomeChangeCost = 0;
        const heightCost = getHeightCost(neibCellId, cells.h[neibCellId], type);
        const riverCost = getRiverCost(cells.r[neibCellId], neibCellId, type);
        const typeCost = getTypeCost(cells.t[neibCellId], type);
        let cellCost = (biomeCost + biomeChangeCost + heightCost + riverCost + typeCost) / expansionism;
        if (cladeOwner && allowedRootsByCulture) {
          const neibClade = cladeOwner[neibCellId];
          const myRoots = allowedRootsByCulture.get(cultureId);
          if (neibClade && myRoots?.size && !myRoots.has(neibClade)) cellCost *= 3.5; // prefer kin territory before crossing foreign clades
        }
        const totalCost = priority + cellCost;

        if (totalCost > maxExpansionCost) continue;

        if (!cost[neibCellId] || totalCost < cost[neibCellId]) {
          if (cells.pop[neibCellId] > 0) target[neibCellId] = cultureId; // assign culture to populated cell
          cost[neibCellId] = totalCost;
          cellCulture[neibCellId] = cultureId;
          queue.push(neibCellId, totalCost);
        }
      }
    }
  }

  expand() {
    const { cells, cultures } = pack;
    const n = cells.i.length;

    // remove culture from all cells except of locked
    const hasLocked = cultures.some(c => !c.removed && c.lock);
    if (hasLocked) {
      for (const cellId of cells.i) {
        const culture = cultures[cells.culture[cellId]];
        if (culture.lock) continue;
        cells.culture[cellId] = 0;
      }
    } else {
      cells.culture = new Uint16Array(n);
    }

    const hasSubcultures = cultures.some(c => c.i && !c.removed && this.getParent(c.i) > 0);
    if (!hasSubcultures) {
      this.runExpansion(cultures, cells.culture, hasLocked);
      return;
    }

    const rootByCulture = new Uint16Array(cultures.length);
    const allowedRootsByCulture = new Map<number, Set<number>>();
    for (const c of cultures) {
      if (!c?.i || c.removed) continue;
      rootByCulture[c.i] = this.getRootCulture(c.i);
      allowedRootsByCulture.set(c.i, new Set(this.getOriginRoots(c.i)));
    }

    // Pass 1: partition map into top-level clade homelands via the culture tree
    const cladeOwner = new Uint16Array(n);
    if (hasLocked) {
      for (const cellId of cells.i) {
        const owner = cells.culture[cellId];
        if (owner) cladeOwner[cellId] = rootByCulture[owner];
      }
    }
    const rootCultures = cultures.filter(c => c?.i && !c.removed && !c.lock && this.getParent(c.i) === 0);
    this.runExpansion(rootCultures, cladeOwner, hasLocked);

    // Pass 2: expand all cultures while penalizing expansion across foreign culture-tree clades
    this.runExpansion(cultures, cells.culture, hasLocked, cladeOwner, allowedRootsByCulture);
  }

  /** Rename a culture; its code is recomputed */
  rename(cultureId: number, name: string): void {
    const culture = pack.cultures[cultureId];
    if (!culture || culture.removed) throw new Error(`Culture ${cultureId} does not exist`);
    culture.name = requireName(name);
    culture.code = abbreviate(
      culture.name,
      pack.cultures.flatMap(other => (other !== culture && other.code ? [other.code] : []))
    );
  }

  /** Set a culture's ancestry, or delete if empty */
  setAncestry(cultureId: number, ancestry: string): void {
    const culture = this.living(cultureId);
    const trimmed = ancestry.trim();
    if (trimmed) culture.ancestry = trimmed;
    else delete culture.ancestry;
  }

  /** Set a culture's color */
  recolor(cultureId: number, color: string): void {
    this.living(cultureId).color = requireColor(color);
  }

  /** Set a culture's type: Generic, Hunting, Highland, River, Lake, Naval or Nomadic */
  setType(cultureId: number, type: string): void {
    this.living(cultureId).type = requireOneOf(type, CULTURE_TYPES, "The type");
  }

  /** Set the name base a culture takes its names from, by index in Names.nameBases */
  setBase(cultureId: number, baseId: number): void {
    if (!Names.nameBases[baseId]) throw new Error(`Name base ${baseId} does not exist`);
    this.living(cultureId).base = baseId;
  }

  /** Set how strongly a culture expands when cultures are recalculated, from 0 to 99 */
  setExpansionism(cultureId: number, expansionism: number): void {
    if (typeof expansionism !== "number" || !(expansionism >= 0 && expansionism <= 99))
      throw new Error("The expansionism must be a number from 0 to 99");
    this.living(cultureId).expansionism = expansionism;
  }

  /** Set a culture's development at its center, a whole number from 1 to 100; takes effect when development is regenerated */
  setDevelopment(cultureId: number, development: number): void {
    if (!Number.isInteger(development) || development < 1 || development > 100)
      throw new Error("The development must be a whole number from 1 to 100");
    this.living(cultureId).development = development;
  }

  /** Redraw culture borders from their centers, types and expansionism; burgs take their cell's culture */
  recalculate(): void {
    this.expand();
    for (const burg of pack.burgs) if (burg?.i && !burg.removed) burg.culture = pack.cells.culture[burg.cell];
  }

  /** Merge `sourceId` culture into `targetId`, transferring territory, entities, and child origins */
  merge(sourceId: number, targetId: number): void {
    if (!sourceId || !targetId) throw new Error("Wildlands cannot be merged");
    if (sourceId === targetId) throw new Error("Cannot merge a culture into itself");
    const source = this.living(sourceId);
    this.living(targetId);

    const { burgs, states, religions, cells, cultures } = pack;
    for (const burg of burgs) if (burg?.i && burg.culture === sourceId) burg.culture = targetId;
    for (const state of states) if (state.culture === sourceId) state.culture = targetId;
    for (const religion of religions) if (religion.culture === sourceId) religion.culture = targetId;
    cells.culture.forEach((owner, cell) => {
      if (owner === sourceId) cells.culture[cell] = targetId;
    });

    source.lock = false;
    source.removed = true;
    for (const other of cultures) {
      if (!other.i || other.removed || !other.origins?.includes(sourceId)) continue;
      const promoted = other.origins.map(origin => (origin === sourceId ? targetId : origin));
      const deduped = [
        ...new Set(promoted.filter((origin): origin is number => Boolean(origin && origin !== other.i)))
      ];
      other.origins = deduped.length ? deduped : [0];
    }
  }

  /** Remove a culture; its lands, burgs, states and religions fall to the wildlands */
  remove(cultureId: number): void {
    const culture = this.living(cultureId);
    if (!cultureId) throw new Error("The wildlands cannot be removed");
    const { burgs, states, religions, cells, cultures } = pack;
    for (const burg of burgs) if (burg?.i && burg.culture === cultureId) burg.culture = 0;
    for (const state of states) if (state.culture === cultureId) state.culture = 0;
    for (const religion of religions) if (religion.culture === cultureId) religion.culture = 0;
    cells.culture.forEach((owner, cell) => {
      if (owner === cultureId) cells.culture[cell] = 0;
    });
    const inheritedOrigins = (culture.origins ?? []).filter((origin): origin is number =>
      Boolean(origin && origin !== cultureId && cultures[origin] && !cultures[origin].removed)
    );
    culture.removed = true;
    for (const other of cultures) {
      if (!other.i || other.removed || !other.origins?.includes(cultureId)) continue;
      const promoted = other.origins.flatMap(origin => (origin === cultureId ? inheritedOrigins : [origin]));
      const deduped = [
        ...new Set(promoted.filter((origin): origin is number => Boolean(origin && origin !== other.i)))
      ];
      other.origins = deduped.length ? deduped : [0];
    }
  }

  /** Set a culture's rural and urban population, in people: its cells and burgs scale to the totals */
  setPopulation(cultureId: number, rural: number, urban: number): void {
    this.living(cultureId);
    const { cells } = pack;
    Population.setArea(
      Population.landCells(cell => cells.culture[cell] === cultureId),
      Population.burgIds(burg => burg.culture === cultureId),
      rural,
      urban
    );
  }

  /** Lock a culture so regeneration keeps it, or unlock it */
  setLocked(cultureId: number, locked: boolean): void {
    const culture = this.living(cultureId);
    if (locked) culture.lock = true;
    else delete culture.lock;
  }

  /** Set a culture's origins, as the Hierarchy tree does: the first is primary (0 = top level), the rest secondary */
  setOrigins(cultureId: number, originIds: number[]): void {
    this.living(cultureId).origins = requireOrigins(pack.cultures, cultureId, originIds);
  }

  /** Set a culture's short code, 1 to 3 characters */
  setCode(cultureId: number, code: string): void {
    this.living(cultureId).code = requireCode(code);
  }

  /** Move a culture's center to a land cell at a map point; it takes effect when cultures are recalculated */
  moveCenter(cultureId: number, x: number, y: number): void {
    const culture = this.living(cultureId);
    if (!cultureId) throw new Error("The wildlands have no center");
    const cell = Pack.requireCell(x, y);
    if (pack.cells.h[cell] < 20) throw new Error("A culture center cannot be placed in the water");
    const other = pack.cultures.find(item => item.i && !item.removed && item !== culture && item.center === cell);
    if (other) throw new Error(`Cell ${cell} is already the center of culture ${other.i}`);
    culture.center = cell;
  }

  /** Give land cells to a culture, or to the wildlands with id 0; burgs there take it too */
  setCells(cultureId: number, cellIds: number[]): void {
    this.living(cultureId);
    const { cells } = pack;
    if (!Array.isArray(cellIds) || !cellIds.length) throw new Error("Name at least one cell");
    for (const cell of cellIds) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= cells.i.length) throw new Error(`Cell ${cell} does not exist`);
      if (cells.h[cell] < 20) throw new Error(`Cell ${cell} is water; cultures hold land only`);
    }
    for (const cell of cellIds) {
      cells.culture[cell] = cultureId;
      if (cells.burg[cell]) pack.burgs[cells.burg[cell]].culture = cultureId;
    }
  }

  /** Set a culture's emblem shape; emblems of its states, provinces and burgs take it, except icon emblems */
  setEmblemShape(cultureId: number, shape: string): void {
    const culture = this.living(cultureId);
    const shapes = Object.keys(Emblems.shields.types).flatMap(type => Object.keys(Emblems.shields[type]));
    culture.shield = requireOneOf(shape, shapes, "The shape");
    const reshape = (coa: Emblem | undefined) => {
      if (coa && !("icon" in coa)) coa.shield = culture.shield;
    };
    for (const state of pack.states) if (state.i && !state.removed && state.culture === cultureId) reshape(state.coa);
    for (const province of pack.provinces)
      if (province.i && !province.removed && pack.cells.culture[province.center] === cultureId) reshape(province.coa);
    for (const burg of pack.burgs) if (burg?.i && !burg.removed && burg.culture === cultureId) reshape(burg.coa);
  }

  /** Recalculate culture cell count, area, and rural/urban population from cells and burgs */
  collectStatistics(): void {
    const { cells, cultures, burgs } = pack;
    if (!cultures?.length || !cells?.i) return;

    for (const c of cultures) {
      if (!c) continue;
      c.cells = c.area = c.rural = c.urban = 0;
    }

    for (const i of cells.i) {
      if ((cells.h?.[i] ?? 20) < 20) continue;
      const cultureId = cells.culture?.[i] ?? 0;
      const culture = cultures[cultureId];
      if (!culture || culture.removed) continue;
      culture.cells! += 1;
      culture.area! += cells.area?.[i] ?? 0;
      culture.rural! += cells.pop?.[i] ?? 0;
      const burgId = cells.burg?.[i];
      if (burgId && burgs?.[burgId] && !burgs[burgId].removed) culture.urban! += burgs[burgId].population ?? 0;
    }
  }

  private living(cultureId: number): Culture {
    const culture = pack.cultures[cultureId];
    if (!culture || culture.removed) throw new Error(`Culture ${cultureId} does not exist`);
    return culture;
  }

  regenerate(): void {
    const kept = pack.cultures?.filter(culture => culture.i && culture.lock && !culture.removed) ?? [];
    const previousIds = kept.map(culture => culture.i!);
    this.generate();
    this.expand();
    if (options.generation.cultures.subcultures > 0) this.generateSubcultures();
    if (options.generation.cultures.hybrids > 0) this.generateHybrids();
    Goods.remapEntityMultipliers(
      "culture",
      new Map([[0, 0], ...kept.map((culture, at): [number, number] => [previousIds[at], culture.i!])])
    );

    pack.states = pack.states.map(state =>
      !state.i || state.removed ? state : { ...state, culture: pack.cells.culture[state.center] }
    );
    pack.burgs = pack.burgs.map(burg =>
      !burg.i || burg.removed ? burg : { ...burg, culture: pack.cells.culture[burg.cell] }
    );
    pack.religions = pack.religions.map(religion =>
      !religion.i || religion.removed ? religion : { ...religion, culture: pack.cells.culture[religion.center] }
    );
  }
}

export const Cultures = new CulturesGenerator();

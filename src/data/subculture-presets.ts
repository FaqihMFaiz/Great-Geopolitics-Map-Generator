import type { CultureType } from "@/data/culture-types";

export interface SubculturePreset {
  name: string;
  base?: number;
  type?: CultureType;
  biomes?: readonly number[];
  coastal?: boolean;
  highland?: boolean;
}

export const SUBCULTURE_PRESETS: Readonly<Record<string, readonly SubculturePreset[]>> = {
  Yamoto: [
    { name: "Kanto", base: 12, biomes: [6, 7] },
    { name: "Kansai", base: 43, type: "River", biomes: [6, 7] },
    { name: "Tohoku", base: 45, type: "Highland", highland: true, biomes: [6, 8, 9] },
    { name: "Kyushu", base: 43, type: "Naval", coastal: true, biomes: [7] },
    { name: "Ryukyu", base: 44, type: "Naval", coastal: true, biomes: [5, 7] }
  ],
  Hantzu: [
    { name: "Wu", base: 47, type: "River", coastal: true, biomes: [6, 7] },
    { name: "Shu", base: 46, type: "Highland", highland: true, biomes: [6, 7] },
    { name: "Hakka", base: 48, type: "Highland", highland: true },
    { name: "Min", base: 48, type: "Naval", coastal: true },
    { name: "Zhongyuan", base: 46, type: "River" }
  ],
  Guantzu: [
    { name: "Guangfu", base: 49, type: "River", coastal: true },
    { name: "Taishan", base: 50, type: "Naval", coastal: true },
    { name: "Teochew", base: 51, type: "Naval", coastal: true },
    { name: "Yuehai", base: 50, coastal: true }
  ],
  Elladan: [
    { name: "Ionian", base: 7, type: "Naval", coastal: true, biomes: [5, 7] },
    { name: "Dorian", base: 7, type: "Highland", highland: true },
    { name: "Aeolian", base: 42, coastal: true },
    { name: "Macedon", base: 7, type: "Highland", highland: true },
    { name: "Cretan", base: 7, type: "Naval", coastal: true }
  ],
  Hellenic: [
    { name: "Ionian", base: 7, type: "Naval", coastal: true },
    { name: "Dorian", base: 7, type: "Highland", highland: true },
    { name: "Athenian", base: 7, type: "Naval", coastal: true },
    { name: "Spartan", base: 7, type: "Highland", highland: true }
  ],
  Keltan: [
    { name: "Gaelic", base: 22, type: "Hunting", coastal: true, biomes: [6, 8] },
    { name: "Brythonic", base: 22, biomes: [6, 8] },
    { name: "Gaulish", base: 22, type: "River" },
    { name: "Celtiberian", base: 20, type: "Highland", highland: true }
  ],
  Celtic: [
    { name: "Gaelic", base: 22, coastal: true },
    { name: "Brythonic", base: 22 },
    { name: "Gaulish", base: 22 },
    { name: "Galatian", base: 22, highland: true }
  ],
  Norse: [
    { name: "Svear", base: 6, type: "Naval", coastal: true },
    { name: "Geats", base: 6, type: "Naval", coastal: true },
    { name: "Jutes", base: 6, type: "Naval", coastal: true },
    { name: "Fjordmen", base: 6, type: "Highland", coastal: true, highland: true }
  ],
  Shwazen: [
    { name: "Swabian", base: 0, type: "Highland", highland: true },
    { name: "Bavarian", base: 0, type: "Highland", highland: true },
    { name: "Saxon", base: 0, type: "River" },
    { name: "Franconian", base: 0 }
  ],
  Germanic: [
    { name: "Alamanni", base: 0, highland: true },
    { name: "Marcomanni", base: 0 },
    { name: "Chatti", base: 0 }
  ],
  Angshire: [
    { name: "Mercian", base: 1 },
    { name: "Northumbrian", base: 1, highland: true },
    { name: "Wessex", base: 1, coastal: true },
    { name: "East Anglian", base: 1, type: "Naval", coastal: true }
  ],
  Luari: [
    { name: "Aquitanian", base: 2, coastal: true },
    { name: "Burgundian", base: 2, type: "Highland", highland: true },
    { name: "Norman", base: 6, type: "Naval", coastal: true },
    { name: "Occitan", base: 2 }
  ],
  Tallian: [
    { name: "Venetian", base: 3, type: "Naval", coastal: true },
    { name: "Tuscan", base: 3 },
    { name: "Lombard", base: 3, type: "River" },
    { name: "Neapolitan", base: 3, coastal: true }
  ],
  Astellian: [
    { name: "Castilian", base: 4 },
    { name: "Aragonese", base: 4, highland: true },
    { name: "Andalusian", base: 4, coastal: true },
    { name: "Leonese", base: 4 }
  ],
  Portuzian: [
    { name: "Lusitanian", base: 13, type: "Naval", coastal: true },
    { name: "Galician", base: 13, coastal: true },
    { name: "Algarvian", base: 13, type: "Naval", coastal: true }
  ],
  Romian: [
    { name: "Latin", base: 8 },
    { name: "Etrurian", base: 8, coastal: true },
    { name: "Sabine", base: 8, highland: true },
    { name: "Byzantine", base: 7, type: "Naval", coastal: true }
  ],
  Roman: [
    { name: "Latin", base: 8 },
    { name: "Campanian", base: 8, coastal: true },
    { name: "Cisalpine", base: 8 },
    { name: "Greco-Roman", base: 7, coastal: true }
  ],
  Slovan: [
    { name: "Polan", base: 5 },
    { name: "Ruthene", base: 5, type: "River" },
    { name: "Drevlian", base: 5, type: "Hunting", biomes: [6, 8] },
    { name: "Cossack", base: 5, type: "Nomadic", biomes: [4] }
  ],
  Soumi: [
    { name: "Karelian", base: 9, type: "Hunting", biomes: [8, 9] },
    { name: "Tavastian", base: 9, type: "Lake" },
    { name: "Savonian", base: 9, type: "Hunting", biomes: [8, 9] }
  ],
  Vengrian: [
    { name: "Transylvanian", base: 15, type: "Highland", highland: true },
    { name: "Alfold", base: 15, type: "Nomadic", biomes: [4] },
    { name: "Szekely", base: 15, highland: true }
  ],
  Turchian: [
    { name: "Oghuz", base: 16, type: "Nomadic", biomes: [1, 2, 4] },
    { name: "Seljuk", base: 16 },
    { name: "Anatolian", base: 16, highland: true },
    { name: "Cuman", base: 16, type: "Nomadic" }
  ],
  Turan: [
    { name: "Sogdian", base: 24 },
    { name: "Karluks", base: 16, type: "Nomadic" },
    { name: "Khwarazm", base: 24, type: "River" }
  ],
  Eurabic: [
    { name: "Hejazi", base: 18, type: "Nomadic", biomes: [1, 2] },
    { name: "Levantine", base: 42, coastal: true },
    { name: "Mesopotamian", base: 23, type: "River" },
    { name: "Maghrebi", base: 17, coastal: true }
  ],
  Amazi: [
    { name: "Riffian", base: 17, type: "Highland", highland: true },
    { name: "Kabyle", base: 17, type: "Highland", highland: true },
    { name: "Tuareg", base: 17, type: "Nomadic", biomes: [1, 2] }
  ],
  Tehrani: [
    { name: "Persian", base: 24 },
    { name: "Parthian", base: 24, type: "Nomadic" },
    { name: "Median", base: 24, type: "Highland", highland: true },
    { name: "Bactrian", base: 24 }
  ],
  Koryo: [
    { name: "Goguryeo", base: 10, type: "Highland", highland: true },
    { name: "Baekje", base: 10, coastal: true },
    { name: "Silla", base: 10 },
    { name: "Tamna", base: 10, type: "Naval", coastal: true }
  ],
  Vietic: [
    { name: "Red River", base: 29, type: "River" },
    { name: "Champa", base: 29, type: "Naval", coastal: true },
    { name: "Annamite", base: 29, type: "Highland", highland: true }
  ],
  Ulus: [
    { name: "Chagatai", base: 31, type: "Nomadic" },
    { name: "Oirat", base: 31, type: "Nomadic", highland: true },
    { name: "Khamag", base: 31, type: "Nomadic" },
    { name: "Buryat", base: 31, type: "Hunting", biomes: [4, 9] }
  ],
  Carnatic: [
    { name: "Chola", base: 26, type: "Naval", coastal: true },
    { name: "Pandya", base: 26, coastal: true },
    { name: "Chera", base: 26, biomes: [7] },
    { name: "Hoysala", base: 26, highland: true }
  ],
  Kiswaili: [
    { name: "Zanzibari", base: 28, type: "Naval", coastal: true },
    { name: "Kilwa", base: 28, type: "Naval", coastal: true },
    { name: "Mombasan", base: 28, coastal: true }
  ],
  Yoruba: [
    { name: "Oyo", base: 21 },
    { name: "Ife", base: 21 },
    { name: "Ijebu", base: 21, coastal: true }
  ],
  Nawatli: [
    { name: "Mexica", base: 14, type: "Lake" },
    { name: "Tlaxcalan", base: 14, type: "Highland", highland: true },
    { name: "Tepanec", base: 14 }
  ],
  Inqan: [
    { name: "Cusco", base: 27, type: "Highland", highland: true },
    { name: "Chimu", base: 27, coastal: true },
    { name: "Aymara", base: 27, type: "Highland", highland: true }
  ],
  Maui: [
    { name: "Kauaian", base: 25, type: "Naval", coastal: true },
    { name: "Tahitian", base: 25, type: "Naval", coastal: true },
    { name: "Samoan", base: 25, type: "Naval", coastal: true }
  ]
};

export function getSubculturePresets(parentName: string): readonly SubculturePreset[] {
  return SUBCULTURE_PRESETS[parentName] ?? [];
}

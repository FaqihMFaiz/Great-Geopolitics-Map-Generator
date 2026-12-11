// Diplomatic relations, keyed by the value a state stores in `diplomacy` for another state
import type { CasusBelliKind, DiplomaticCrisisKind, PowerBlocKind, SubjectTier, TreatyKind } from "@/types/diplomacy";
import { t } from "@/utils/i18n";

interface Relation {
  /** the relation's name as the interface shows it */
  label: string;
  /** "subject is an ally of object", in the interface language */
  describe: (subject: string, object: string) => string;
  color: string;
  tip: string;
  /** chronicle record of a state taking up the relation towards another; a generic change record if not set */
  event?: { title: string; text: (subject: string, object: string) => string };
}

export const RELATIONS: Record<string, Relation> = {
  Ally: {
    label: t("Ally"),
    describe: (subject, object) => t("{{subject}} is an ally of {{object}}", { subject, object }),
    color: "#00b300",
    tip: t("Allies formed a defensive pact and protect each other in case of third party aggression"),
    event: { title: "Defence pact", text: (subject, object) => `${subject} entered into defensive pact with ${object}` }
  },
  Friendly: {
    label: t("Friendly"),
    describe: (subject, object) => t("{{subject}} is friendly to {{object}}", { subject, object }),
    color: "#d4f8aa",
    tip: t("State is friendly to another state when they share some common interests")
  },
  Neutral: {
    label: t("Neutral"),
    describe: (subject, object) => t("{{subject}} is neutral to {{object}}", { subject, object }),
    color: "#edeee8",
    tip: t("Neutral means states relations are neither positive nor negative")
  },
  Suspicion: {
    label: t("Suspicion"),
    describe: (subject, object) => t("{{subject}} is suspicious of {{object}}", { subject, object }),
    color: "#eeafaa",
    tip: t("Suspicion means state has a cautious distrust of another state")
  },
  Enemy: {
    label: t("Enemy"),
    describe: (subject, object) => t("{{subject}} is at war with {{object}}", { subject, object }),
    color: "#e64b40",
    tip: t("Enemies are states at war with each other"),
    event: { title: "War declaration", text: (subject, object) => `${subject} declared a war on its enemy ${object}` }
  },
  Unknown: {
    label: t("Unknown"),
    describe: (subject, object) => t("{{subject}} does not know about {{object}}", { subject, object }),
    color: "#a9a9a9",
    tip: t("Relations are unknown if states do not have enough information about each other"),
    event: {
      title: "Relations severance",
      text: (subject, object) => `${subject} recalled their ambassadors and wiped all the records about ${object}`
    }
  },
  Rival: {
    label: t("Rival"),
    describe: (subject, object) => t("{{subject}} is a rival of {{object}}", { subject, object }),
    color: "#ad5a1f",
    tip: t("Rivalry is a state of competing for dominance in the region"),
    event: { title: "Rivalization", text: (subject, object) => `${subject} and ${object} became rivals` }
  },
  Vassal: {
    label: t("Vassal"),
    describe: (subject, object) => t("{{subject}} is a vassal of {{object}}", { subject, object }),
    color: "#87CEFA",
    tip: t("Vassal is a state having obligation to its suzerain (selected state)"),
    event: { title: "Vassalization", text: (subject, object) => `${subject} became a vassal of ${object}` }
  },
  Suzerain: {
    label: t("Suzerain"),
    describe: (subject, object) => t("{{subject}} is suzerain to {{object}}", { subject, object }),
    color: "#00008B",
    tip: t("Suzerain is a state having some control over its vassal (selected state)"),
    event: { title: "Vassalization", text: (subject, object) => `${subject} vassalized ${object}` }
  }
};

export const isRelation = (value: string): boolean => Object.hasOwn(RELATIONS, value);

/** the relation the other state holds back */
export const getInverseRelation = (relation: string): string =>
  relation === "Vassal" ? "Suzerain" : relation === "Suzerain" ? "Vassal" : relation;

export const NO_RELATION_COLOR = "#4682b4";

export type TreatyDefinition = {
  kind: TreatyKind;
  label: string;
  shortLabel: string;
  badgeColor: string;
  durationMonths: number;
  slotCost: number;
  mutual: boolean;
  minOpinion: number;
  relationSync?: string;
  description: string;
};

export const TREATY_KINDS: TreatyKind[] = [
  "defensive_pact",
  "offensive_alliance",
  "non_aggression",
  "military_access",
  "guarantee",
  "royal_marriage",
  "reparations",
  "truce"
];

export const TREATY_CATALOG: Record<TreatyKind, TreatyDefinition> = {
  defensive_pact: {
    kind: "defensive_pact",
    label: t("Defensive Pact"),
    shortLabel: t("Def. Pact"),
    badgeColor: "#2e6fb8",
    durationMonths: 120,
    slotCost: 1,
    mutual: true,
    minOpinion: 10,
    description: t("Pledge mutual defense if either signatory is attacked.")
  },
  offensive_alliance: {
    kind: "offensive_alliance",
    label: t("Offensive Alliance"),
    shortLabel: t("Alliance"),
    badgeColor: "#1d4ed8",
    durationMonths: 120,
    slotCost: 1,
    mutual: true,
    minOpinion: 25,
    relationSync: "Ally",
    description: t("Bind both realms in full defensive and offensive military partnership.")
  },
  non_aggression: {
    kind: "non_aggression",
    label: t("Non-Aggression Pact"),
    shortLabel: t("NAP"),
    badgeColor: "#2a7b4f",
    durationMonths: 60,
    slotCost: 0.5,
    mutual: true,
    minOpinion: -15,
    description: t("Formal renunciation of armed hostilities between both states.")
  },
  military_access: {
    kind: "military_access",
    label: t("Military Access"),
    shortLabel: t("Access"),
    badgeColor: "#6b5b95",
    durationMonths: 60,
    slotCost: 0,
    mutual: false,
    minOpinion: 0,
    description: t("Grant army passage across the signatory's territory.")
  },
  guarantee: {
    kind: "guarantee",
    label: t("Guarantee Independence"),
    shortLabel: t("Guarantee"),
    badgeColor: "#0e7490",
    durationMonths: 120,
    slotCost: 1,
    mutual: false,
    minOpinion: 5,
    description: t("Pledge to defend the target realm's sovereignty against aggression.")
  },
  royal_marriage: {
    kind: "royal_marriage",
    label: t("Royal Marriage"),
    shortLabel: t("Marriage"),
    badgeColor: "#b83280",
    durationMonths: 240,
    slotCost: 0.5,
    mutual: true,
    minOpinion: 10,
    description: t("Unite royal houses to strengthen trust and forge succession claims.")
  },
  reparations: {
    kind: "reparations",
    label: t("War Reparations"),
    shortLabel: t("Reparations"),
    badgeColor: "#b45309",
    durationMonths: 60,
    slotCost: 0,
    mutual: false,
    minOpinion: -100,
    description: t("Annual financial tribute remitted from the debtor treasury.")
  },
  truce: {
    kind: "truce",
    label: t("Formal Truce"),
    shortLabel: t("Truce"),
    badgeColor: "#64748b",
    durationMonths: 36,
    slotCost: 0,
    mutual: true,
    minOpinion: -100,
    description: t("Enforced armistice halting active hostilities for a fixed term.")
  }
};

export const SUBJECT_TIER_IDS: SubjectTier[] = ["tributary", "vassal", "protectorate", "march", "personal_union"];

export const SUBJECT_TIERS: Record<
  SubjectTier,
  {
    label: string;
    shortLabel: string;
    tributeShare: number;
    autoJoinWar: boolean;
    autoPreferentialTrade: boolean;
    militaryBonus: number;
    autonomyDefault: number;
    libertyBase: number;
    description: string;
  }
> = {
  tributary: {
    label: t("Tributary"),
    shortLabel: t("Tributary"),
    tributeShare: 0.08,
    autoJoinWar: false,
    autoPreferentialTrade: false,
    militaryBonus: 0,
    autonomyDefault: 80,
    libertyBase: 10,
    description: t("Pays annual tribute while keeping full diplomatic and border autonomy.")
  },
  vassal: {
    label: t("Vassal"),
    shortLabel: t("Vassal"),
    tributeShare: 0.12,
    autoJoinWar: true,
    autoPreferentialTrade: false,
    militaryBonus: 0,
    autonomyDefault: 45,
    libertyBase: 20,
    description: t("Pays moderate treasury tribute and follows the overlord into wars.")
  },
  protectorate: {
    label: t("Protectorate"),
    shortLabel: t("Protectorate"),
    tributeShare: 0.05,
    autoJoinWar: false,
    autoPreferentialTrade: true,
    militaryBonus: 0,
    autonomyDefault: 65,
    libertyBase: 12,
    description: t("Receives overlord protection in exchange for preferential trade access.")
  },
  march: {
    label: t("March"),
    shortLabel: t("March"),
    tributeShare: 0,
    autoJoinWar: true,
    autoPreferentialTrade: false,
    militaryBonus: 0.25,
    autonomyDefault: 40,
    libertyBase: 8,
    description: t("Exempt from tribute; fortifies the frontier with boosted military readiness.")
  },
  personal_union: {
    label: t("Personal Union"),
    shortLabel: t("Union"),
    tributeShare: 0,
    autoJoinWar: true,
    autoPreferentialTrade: true,
    militaryBonus: 0.1,
    autonomyDefault: 55,
    libertyBase: 16,
    description: t("Shares a sovereign monarch and dynasty with close diplomatic alignment.")
  }
};

export const POWER_BLOC_KINDS: PowerBlocKind[] = [
  "defensive_league",
  "military_entente",
  "hegemonic_sphere",
  "trade_confederation",
  "coalition"
];

export const POWER_BLOC_CATALOG: Record<
  PowerBlocKind,
  {
    label: string;
    shortLabel: string;
    badgeColor: string;
    suffix: string;
    description: string;
  }
> = {
  defensive_league: {
    label: t("Defensive League"),
    shortLabel: t("League"),
    badgeColor: "#2563eb",
    suffix: t("League"),
    description: t("Collective security league deterring outside aggression.")
  },
  military_entente: {
    label: t("Military Entente"),
    shortLabel: t("Entente"),
    badgeColor: "#7c3aed",
    suffix: t("Entente"),
    description: t("Coordinated military alliance led by a Great Power.")
  },
  hegemonic_sphere: {
    label: t("Hegemonic Sphere"),
    shortLabel: t("Sphere"),
    badgeColor: "#9333ea",
    suffix: t("Pact"),
    description: t("Great Power sphere uniting junior partners and subjects.")
  },
  trade_confederation: {
    label: t("Trade Confederation"),
    shortLabel: t("Confederation"),
    badgeColor: "#0d9488",
    suffix: t("Accord"),
    description: t("Commercial bloc binding sovereign realms in shared prosperity.")
  },
  coalition: {
    label: t("Anti-Hegemonic Coalition"),
    shortLabel: t("Coalition"),
    badgeColor: "#b91c1c",
    suffix: t("Coalition"),
    description: t("Defensive coalition assembled to contain a high-infamy aggressor.")
  }
};

export const CASUS_BELLI_KINDS: CasusBelliKind[] = [
  "conquest",
  "reclamation",
  "trade_war",
  "succession",
  "independence",
  "coalition",
  "regime_change",
  "humiliation",
  "holy_war",
  "reclaim_holy_site"
];

export const CASUS_BELLI_CATALOG: Record<
  CasusBelliKind,
  { label: string; shortLabel: string; suffix: string; badgeColor: string; infamyCost: number; description: string }
> = {
  conquest: {
    label: t("Territorial Conquest"),
    shortLabel: t("Conquest"),
    suffix: t("Conquest War"),
    badgeColor: "#b91c1c",
    infamyCost: 14,
    description: t("Campaign to annex contested borderland provinces.")
  },
  reclamation: {
    label: t("Border Reclamation"),
    shortLabel: t("Reclamation"),
    suffix: t("Reclamation"),
    badgeColor: "#c2410c",
    infamyCost: 8,
    description: t("War to recover frontier provinces held by a foreign crown.")
  },
  trade_war: {
    label: t("Commercial & Trade War"),
    shortLabel: t("Trade War"),
    suffix: t("Trade War"),
    badgeColor: "#b45309",
    infamyCost: 7,
    description: t("Enforce preferential market access and demand war reparations.")
  },
  succession: {
    label: t("War of Succession"),
    shortLabel: t("Succession"),
    suffix: t("Succession War"),
    badgeColor: "#9333ea",
    infamyCost: 12,
    description: t("Press a dynastic throne claim to establish a Personal Union.")
  },
  independence: {
    label: t("War of Independence"),
    shortLabel: t("Independence"),
    suffix: t("Independence War"),
    badgeColor: "#0f766e",
    infamyCost: 0,
    description: t("Struggle by a restless subject realm to throw off overlord rule.")
  },
  coalition: {
    label: t("Coalition Containment War"),
    shortLabel: t("Coalition"),
    suffix: t("Coalition War"),
    badgeColor: "#991b1b",
    infamyCost: 4,
    description: t("Collective intervention to curb an expansionist Great Power.")
  },
  regime_change: {
    label: t("Ideological Regime War"),
    shortLabel: t("Regime Change"),
    suffix: t("Ideological War"),
    badgeColor: "#4338ca",
    infamyCost: 10,
    description: t("Overthrow an incompatible government and impose our constitutional order.")
  },
  humiliation: {
    label: t("Rival Humiliation"),
    shortLabel: t("Humiliation"),
    suffix: t("Rivalry War"),
    badgeColor: "#475569",
    infamyCost: 5,
    description: t("Break a rival's prestige and force indemnity without annexing land.")
  },
  holy_war: {
    label: t("Sacred Holy War"),
    shortLabel: t("Holy War"),
    suffix: t("Sacred War"),
    badgeColor: "#ca8a04",
    infamyCost: 9,
    description: t("Sanctified crusade declared against a rival faith under militant religious doctrine.")
  },
  reclaim_holy_site: {
    label: t("Reclaim Holy Site"),
    shortLabel: t("Holy Site"),
    suffix: t("Crusade"),
    badgeColor: "#d97706",
    infamyCost: 4,
    description: t("Campaign to restore a lost Holy Site back into faithful stewardship.")
  }
};

export const CRISIS_KINDS: DiplomaticCrisisKind[] = [
  "border_flashpoint",
  "separatist_crisis",
  "succession_crisis",
  "coalition_ultimatum"
];

export const CRISIS_CATALOG: Record<DiplomaticCrisisKind, { label: string; badgeColor: string; description: string }> =
  {
    border_flashpoint: {
      label: t("Border Flashpoint"),
      badgeColor: "#c2410c",
      description: t("Disputed frontier province escalates to Great Power mediation.")
    },
    separatist_crisis: {
      label: t("Separatist Crisis"),
      badgeColor: "#0d9488",
      description: t("Restive minority province threatens secession backed by foreign patrons.")
    },
    succession_crisis: {
      label: t("Succession Congress"),
      badgeColor: "#7c3aed",
      description: t("Rival powers contest an unstable monarchy's royal inheritance.")
    },
    coalition_ultimatum: {
      label: t("Containment Ultimatum"),
      badgeColor: "#b91c1c",
      description: t("Great Powers demand an aggressive hegemon surrender conquests.")
    }
  };

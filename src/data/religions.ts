import type { RulerTraitId } from "@/types/politics";
import type {
  AuthoritySourceId,
  ClericalAppointmentDoctrine,
  CosmologyId,
  DoctrineSlotId,
  EconomicEthicDoctrine,
  GenderDoctrine,
  HeadOfFaithDoctrine,
  HolySiteBonusKind,
  MarriageDoctrine,
  MilitancyDoctrine,
  PluralismDoctrine,
  ReligionDoctrines,
  ReligionTenetId,
  SacredDomainId,
  SoteriologyId,
  TheologyPillarId
} from "@/types/religions";
import { t } from "@/utils/i18n";

export type DoctrineOptionDef = {
  id: string;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  clergyCloutMod?: number;
  clergyApprovalMod?: number;
  titheShare?: number;
  ruralOutMod?: number;
  craftOutMod?: number;
  devRateMod?: number;
  tradeMarginMod?: number;
  stapleFloorBonus?: number;
  militaryMoraleMod?: number;
  unrestMinorityMult?: number;
  opinionTolerance?: number;
  legitimacyMod?: number;
};

export const DOCTRINE_SLOT_DEFS: Record<
  DoctrineSlotId,
  {
    id: DoctrineSlotId;
    label: () => string;
    options: DoctrineOptionDef[];
  }
> = {
  pluralism: {
    id: "pluralism",
    label: () => t("Religious Attitude"),
    options: [
      {
        id: "fundamentalist",
        label: () => t("Fundamentalist"),
        shortLabel: () => t("Fundamentalist"),
        description: () => t("Uncompromising orthodoxy; sharpens sectarian divides and minority unrest."),
        clergyCloutMod: 4,
        clergyApprovalMod: 4,
        militaryMoraleMod: 0.05,
        unrestMinorityMult: 1.35,
        opinionTolerance: -6
      },
      {
        id: "righteous",
        label: () => t("Righteous"),
        shortLabel: () => t("Righteous"),
        description: () => t("Conventional orthodoxy; balances faithful zeal with pragmatic governance."),
        clergyCloutMod: 1,
        unrestMinorityMult: 1.0,
        opinionTolerance: 0
      },
      {
        id: "pluralist",
        label: () => t("Pluralist"),
        shortLabel: () => t("Pluralist"),
        description: () => t("Accommodating creed; lowers minority unrest and softens interfaith distrust."),
        clergyCloutMod: -2,
        tradeMarginMod: 0.02,
        unrestMinorityMult: 0.55,
        opinionTolerance: 5
      }
    ]
  },
  headOfFaith: {
    id: "headOfFaith",
    label: () => t("Head of Faith"),
    options: [
      {
        id: "none",
        label: () => t("None (Autonomous)"),
        shortLabel: () => t("None"),
        description: () => t("No supreme primate; congregations govern locally without excommunication."),
        clergyCloutMod: -2
      },
      {
        id: "spiritual",
        label: () => t("Spiritual Primate"),
        shortLabel: () => t("Spiritual"),
        description: () => t("Independent sacred primate able to bless coronations, excommunicate, and call crusades."),
        clergyCloutMod: 3,
        legitimacyMod: 1
      },
      {
        id: "temporal",
        label: () => t("Temporal Sovereign"),
        shortLabel: () => t("Temporal"),
        description: () => t("Secular sovereign holds supreme religious office, binding crown and altar."),
        clergyCloutMod: 2,
        legitimacyMod: 3
      }
    ]
  },
  clericalAppointment: {
    id: "clericalAppointment",
    label: () => t("Clerical Appointment"),
    options: [
      {
        id: "theocratic",
        label: () => t("Theocratic Hierarchy"),
        shortLabel: () => t("Theocratic"),
        description: () => t("Sacred synods appoint priests for life and collect regular tithes."),
        clergyCloutMod: 4,
        clergyApprovalMod: 5,
        titheShare: 0.025
      },
      {
        id: "temporal_revocable",
        label: () => t("Crown Revocable"),
        shortLabel: () => t("Revocable"),
        description: () => t("The ruler appoints and dismisses prelates at court pleasure."),
        clergyCloutMod: -1,
        clergyApprovalMod: -2,
        titheShare: 0.015,
        legitimacyMod: 2
      },
      {
        id: "congregational",
        label: () => t("Congregational"),
        shortLabel: () => t("Congregational"),
        description: () => t("Local parishes elect clergy without state tithes."),
        clergyCloutMod: -3,
        titheShare: 0,
        ruralOutMod: 0.02
      }
    ]
  },
  gender: {
    id: "gender",
    label: () => t("Clerical & Civic Gender"),
    options: [
      {
        id: "male_dominated",
        label: () => t("Patriarchal"),
        shortLabel: () => t("Patriarchal"),
        description: () => t("Priesthood and senior offices reserved primarily for men.")
      },
      {
        id: "equal",
        label: () => t("Equal Ministry"),
        shortLabel: () => t("Equal"),
        description: () => t("All genders serve equally in temples and public administration."),
        craftOutMod: 0.02,
        devRateMod: 0.03
      },
      {
        id: "female_dominated",
        label: () => t("Matriarchal"),
        shortLabel: () => t("Matriarchal"),
        description: () => t("Sacred lineages and temple leadership pass through mothers and priestesses.")
      }
    ]
  },
  marriage: {
    id: "marriage",
    label: () => t("Marriage Doctrine"),
    options: [
      {
        id: "monogamous",
        label: () => t("Monogamous"),
        shortLabel: () => t("Monogamous"),
        description: () => t("Sacred union bound strictly between two spouses."),
        legitimacyMod: 2
      },
      {
        id: "polygamous",
        label: () => t("Polygamous"),
        shortLabel: () => t("Polygamous"),
        description: () => t("Allows plural marriages to cement wider aristocratic alliances."),
        ruralOutMod: 0.02
      },
      {
        id: "concubinage",
        label: () => t("Consorts & Concubines"),
        shortLabel: () => t("Consorts"),
        description: () => t("Permits recognized secondary consorts alongside a primary spouse.")
      }
    ]
  },
  economicEthic: {
    id: "economicEthic",
    label: () => t("Economic Ethic"),
    options: [
      {
        id: "charity_alms",
        label: () => t("Alms & Poor Relief"),
        shortLabel: () => t("Alms"),
        description: () => t("Temples distribute grain and charity to lift peasant staple affordability."),
        stapleFloorBonus: 0.06,
        clergyApprovalMod: 2
      },
      {
        id: "merchant_guild",
        label: () => t("Sanctified Commerce"),
        shortLabel: () => t("Commerce"),
        description: () => t("Blesses contracts, fair weights, and caravan guilds across trade hubs."),
        craftOutMod: 0.03,
        tradeMarginMod: 0.04
      },
      {
        id: "monastic_scholarship",
        label: () => t("Monastic Scholarship"),
        shortLabel: () => t("Scholarship"),
        description: () => t("Scriptoria and temple academies cultivate literacy and technological diffusion."),
        devRateMod: 0.08,
        craftOutMod: 0.02
      },
      {
        id: "tithe_estates",
        label: () => t("Tithe & Glebe Estates"),
        shortLabel: () => t("Tithe Estates"),
        description: () => t("Extensive temple lands yield steady agricultural output and formal tithe levies."),
        ruralOutMod: 0.04,
        clergyCloutMod: 3,
        titheShare: 0.02
      }
    ]
  },
  militancy: {
    id: "militancy",
    label: () => t("Militancy"),
    options: [
      {
        id: "pacifist",
        label: () => t("Pacifist"),
        shortLabel: () => t("Pacifist"),
        description: () => t("Forbids aggressive sacred wars; nurtures domestic calm and commerce."),
        ruralOutMod: 0.03,
        tradeMarginMod: 0.02,
        militaryMoraleMod: -0.04,
        opinionTolerance: 4
      },
      {
        id: "defensive",
        label: () => t("Defensive Faith"),
        shortLabel: () => t("Defensive"),
        description: () => t("Sanctions wars to defend the faithful or reclaim lost Holy Sites."),
        militaryMoraleMod: 0.02
      },
      {
        id: "sanctioned_holy_war",
        label: () => t("Sanctioned Holy War"),
        shortLabel: () => t("Militant"),
        description: () => t("Authorizes sacred wars against rival faiths and lifts martial zeal."),
        militaryMoraleMod: 0.08,
        opinionTolerance: -4
      }
    ]
  }
};

export const DOCTRINE_SLOT_ORDER: DoctrineSlotId[] = [
  "pluralism",
  "headOfFaith",
  "clericalAppointment",
  "economicEthic",
  "militancy",
  "gender",
  "marriage"
];

export type ReligionTenetDef = {
  id: ReligionTenetId;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  incompatibleWith?: ReligionTenetId[];
  incompatibleMilitancy?: MilitancyDoctrine[];
  ruralOutMod?: number;
  craftOutMod?: number;
  devRateMod?: number;
  tradeMarginMod?: number;
  stapleFloorBonus?: number;
  fervorFloor?: number;
  pilgrimageMult?: number;
  legitimacyMod?: number;
  clergyApprovalMod?: number;
  militaryMoraleMod?: number;
  opinionTolerance?: number;
};

export const RELIGION_TENET_IDS: ReligionTenetId[] = [
  "sacred_pilgrimages",
  "mendicant_preachers",
  "armed_pilgrimages",
  "monasticism",
  "communal_identity",
  "syncretic_folk",
  "legalism",
  "asceticism",
  "divine_right",
  "esotericism",
  "merchant_sanctuaries",
  "chthonic_redoubts",
  "pastoral_isolation",
  "ritual_hospitality",
  "crusading_orders",
  "scholarly_scripture"
];

export const RELIGION_TENET_CATALOG: Record<ReligionTenetId, ReligionTenetDef> = {
  sacred_pilgrimages: {
    id: "sacred_pilgrimages",
    label: () => t("Sacred Pilgrimages"),
    shortLabel: () => t("Pilgrimages"),
    description: () => t("Encourages long journeys to Holy Sites, swelling pilgrimage markets and fervor."),
    pilgrimageMult: 1.45,
    fervorFloor: 35,
    tradeMarginMod: 0.03
  },
  mendicant_preachers: {
    id: "mendicant_preachers",
    label: () => t("Mendicant Preachers"),
    shortLabel: () => t("Mendicants"),
    description: () => t("Wandering friars preach thrift and charity among rural and urban commons."),
    stapleFloorBonus: 0.04,
    clergyApprovalMod: 3,
    fervorFloor: 30
  },
  armed_pilgrimages: {
    id: "armed_pilgrimages",
    label: () => t("Armed Pilgrimages"),
    shortLabel: () => t("Armed Pilgrims"),
    description: () => t("Pilgrims carry arms to guard shrines and bolster holy-war campaigns."),
    incompatibleWith: ["asceticism", "pastoral_isolation", "syncretic_folk"],
    incompatibleMilitancy: ["pacifist"],
    pilgrimageMult: 1.25,
    militaryMoraleMod: 0.06,
    fervorFloor: 40
  },
  monasticism: {
    id: "monasticism",
    label: () => t("Cloistered Monasticism"),
    shortLabel: () => t("Monasticism"),
    description: () => t("Disciplined abbeys tend vineyards, granaries, and chronicles."),
    ruralOutMod: 0.03,
    devRateMod: 0.05,
    clergyApprovalMod: 2
  },
  communal_identity: {
    id: "communal_identity",
    label: () => t("Communal Solidarity"),
    shortLabel: () => t("Communal"),
    description: () => t("Binds parish communities tightly in mutual aid and shared loyalty."),
    legitimacyMod: 3,
    ruralOutMod: 0.02
  },
  syncretic_folk: {
    id: "syncretic_folk",
    label: () => t("Syncretic Traditions"),
    shortLabel: () => t("Syncretic"),
    description: () => t("Woven peacefully into local folk customs, easing interfaith tensions."),
    incompatibleWith: ["armed_pilgrimages", "crusading_orders"],
    opinionTolerance: 6,
    tradeMarginMod: 0.02
  },
  legalism: {
    id: "legalism",
    label: () => t("Sacred Legalism"),
    shortLabel: () => t("Legalism"),
    description: () => t("Anchors statutes in sacred jurisprudence and learned courts."),
    legitimacyMod: 4,
    craftOutMod: 0.02
  },
  asceticism: {
    id: "asceticism",
    label: () => t("Vows of Asceticism"),
    shortLabel: () => t("Asceticism"),
    description: () => t("Celebrates austerity and inner discipline over worldly luxury."),
    incompatibleWith: ["armed_pilgrimages", "merchant_sanctuaries"],
    fervorFloor: 35,
    clergyApprovalMod: 4
  },
  divine_right: {
    id: "divine_right",
    label: () => t("Divine Coronation"),
    shortLabel: () => t("Divine Right"),
    description: () => t("Anoints legitimate sovereigns as ordained stewards of heaven."),
    legitimacyMod: 5,
    clergyApprovalMod: 2
  },
  esotericism: {
    id: "esotericism",
    label: () => t("Esoteric Mysteries"),
    shortLabel: () => t("Esotericism"),
    description: () => t("Cultivates mystic philosophy, starlore, and secret guild initiation."),
    devRateMod: 0.06,
    craftOutMod: 0.02
  },
  merchant_sanctuaries: {
    id: "merchant_sanctuaries",
    label: () => t("Sanctuary Freeports"),
    shortLabel: () => t("Sanctuaries"),
    description: () => t("Hallowed truce zones at shrine markets shelter caravans and credit."),
    incompatibleWith: ["asceticism", "pastoral_isolation"],
    tradeMarginMod: 0.05,
    pilgrimageMult: 1.25
  },
  chthonic_redoubts: {
    id: "chthonic_redoubts",
    label: () => t("Sacred Redoubts"),
    shortLabel: () => t("Redoubts"),
    description: () => t("Hallowed mountain and shrine fortresses stiffen homeland defense."),
    militaryMoraleMod: 0.05,
    ruralOutMod: 0.01
  },
  pastoral_isolation: {
    id: "pastoral_isolation",
    label: () => t("Pastoral Seclusion"),
    shortLabel: () => t("Seclusion"),
    description: () => t("Self-sufficient rural parishes wary of foreign entanglements."),
    incompatibleWith: ["armed_pilgrimages", "merchant_sanctuaries", "crusading_orders"],
    ruralOutMod: 0.05,
    tradeMarginMod: -0.02
  },
  ritual_hospitality: {
    id: "ritual_hospitality",
    label: () => t("Ritual Hospitality"),
    shortLabel: () => t("Hospitality"),
    description: () => t("Sacred guest-right feeds travelers and softens sectarian enmity."),
    stapleFloorBonus: 0.04,
    opinionTolerance: 4,
    tradeMarginMod: 0.02
  },
  crusading_orders: {
    id: "crusading_orders",
    label: () => t("Militant Orders"),
    shortLabel: () => t("Crusaders"),
    description: () => t("Dedicated knightly and temple brotherhoods sworn to sacred warfare."),
    incompatibleWith: ["pastoral_isolation", "syncretic_folk"],
    incompatibleMilitancy: ["pacifist"],
    militaryMoraleMod: 0.08,
    fervorFloor: 45
  },
  scholarly_scripture: {
    id: "scholarly_scripture",
    label: () => t("Scholarly Exegesis"),
    shortLabel: () => t("Scripture"),
    description: () => t("Values disputation, printing, and learned commentaries on sacred texts."),
    devRateMod: 0.08,
    craftOutMod: 0.03
  }
};

export const HOLY_SITE_BONUS_CATALOG: Record<
  HolySiteBonusKind,
  { id: HolySiteBonusKind; label: () => string; shortLabel: () => string; description: () => string }
> = {
  fervor: {
    id: "fervor",
    label: () => t("Eternal Flame Shrine"),
    shortLabel: () => t("+Fervor"),
    description: () => t("Anchors religious fervor and boosts faithful morale when held.")
  },
  pilgrimage: {
    id: "pilgrimage",
    label: () => t("Great Pilgrimage Basilica"),
    shortLabel: () => t("+Pilgrimage"),
    description: () => t("Draws steady pilgrim caravans that lift local market demand and margins.")
  },
  scholarship: {
    id: "scholarship",
    label: () => t("Grand Seminary & Archive"),
    shortLabel: () => t("+Dev Rate"),
    description: () => t("Accelerates provincial development and scholarly exchange.")
  },
  legitimacy: {
    id: "legitimacy",
    label: () => t("Sacred Coronation Altar"),
    shortLabel: () => t("+Legitimacy"),
    description: () => t("Confers sovereign prestige upon the realm guarding its sanctuary.")
  },
  defense: {
    id: "defense",
    label: () => t("Hallowed Citadel"),
    shortLabel: () => t("+Morale"),
    description: () => t("Inspires resolute frontier defense among pious garrisons.")
  }
};

export const RULER_TRAIT_META: Record<
  RulerTraitId,
  { id: RulerTraitId; label: () => string; opposite?: RulerTraitId }
> = {
  pious: { id: "pious", label: () => t("Pious"), opposite: "corrupt" },
  just: { id: "just", label: () => t("Just"), opposite: "ambitious" },
  mercantile: { id: "mercantile", label: () => t("Mercantile"), opposite: "miser" },
  martial: { id: "martial", label: () => t("Martial") },
  scholarly: { id: "scholarly", label: () => t("Scholarly") },
  popular: { id: "popular", label: () => t("Beloved") },
  reformer: { id: "reformer", label: () => t("Reformer") },
  miser: { id: "miser", label: () => t("Austere"), opposite: "mercantile" },
  ambitious: { id: "ambitious", label: () => t("Ambitious"), opposite: "just" },
  corrupt: { id: "corrupt", label: () => t("Venal"), opposite: "pious" }
};

export const ALL_RULER_TRAITS: RulerTraitId[] = [
  "pious",
  "just",
  "mercantile",
  "martial",
  "scholarly",
  "popular",
  "reformer",
  "miser",
  "ambitious",
  "corrupt"
];

export function getDoctrineOption(slot: DoctrineSlotId, value: string): DoctrineOptionDef {
  const def = DOCTRINE_SLOT_DEFS[slot];
  return def.options.find(o => o.id === value) ?? def.options[0];
}

export function validateTenetSelection(
  tenets: ReligionTenetId[],
  militancy: MilitancyDoctrine
): { ok: boolean; reason?: string } {
  const seen = new Set<ReligionTenetId>();
  for (const tid of tenets) {
    if (seen.has(tid)) return { ok: false, reason: t("Duplicate tenets are not permitted.") };
    seen.add(tid);
    const def = RELIGION_TENET_CATALOG[tid];
    if (!def) return { ok: false, reason: t("Unknown tenet.") };
    if (def.incompatibleMilitancy?.includes(militancy)) {
      return { ok: false, reason: t("Tenet conflicts with Pacifist militancy.") };
    }
    for (const conflict of def.incompatibleWith ?? []) {
      if (tenets.includes(conflict)) {
        return {
          ok: false,
          reason: t("{{a}} conflicts with {{b}}.", {
            a: def.label(),
            b: RELIGION_TENET_CATALOG[conflict].label()
          })
        };
      }
    }
  }
  return { ok: true };
}

export function getSeedDoctrineTemplate(
  type: string,
  form: string,
  seedUnit: number
): { doctrines: ReligionDoctrines; tenets: ReligionTenetId[] } {
  const f = (form || "").toLowerCase();
  const isMono = f.includes("monotheis") || f.includes("dual");
  const isPoly = f.includes("polytheis") || f.includes("henotheis") || f.includes("syncret");
  const isPhilosophical = f.includes("philosoph") || f.includes("ethical") || f.includes("non-theism");
  const isDark = f.includes("dark");

  let pluralism: PluralismDoctrine = "righteous";
  if (type === "Folk" || isPoly || f.includes("syncret")) pluralism = "pluralist";
  else if (type === "Heresy" || isDark || (isMono && seedUnit % 3 === 0)) pluralism = "fundamentalist";

  let headOfFaith: HeadOfFaithDoctrine = "none";
  if (type === "Organized") headOfFaith = seedUnit % 5 === 0 ? "temporal" : "spiritual";
  else if (type === "Heresy" && seedUnit % 2 === 0) headOfFaith = "spiritual";

  let clericalAppointment: ClericalAppointmentDoctrine = "congregational";
  if (type === "Organized") {
    clericalAppointment = headOfFaith === "temporal" ? "temporal_revocable" : "theocratic";
  } else if (type === "Heresy") {
    clericalAppointment = "theocratic";
  }

  const gender: GenderDoctrine =
    seedUnit % 7 === 0 ? "female_dominated" : isPhilosophical || isPoly || type === "Folk" ? "equal" : "male_dominated";
  const marriage: MarriageDoctrine =
    seedUnit % 6 === 0 ? "polygamous" : seedUnit % 9 === 0 ? "concubinage" : "monogamous";

  let economicEthic: EconomicEthicDoctrine = "charity_alms";
  if (isPhilosophical) economicEthic = "monastic_scholarship";
  else if (isPoly || f.includes("deis")) economicEthic = "merchant_guild";
  else if (type === "Organized") {
    const ethics: EconomicEthicDoctrine[] = ["charity_alms", "merchant_guild", "monastic_scholarship", "tithe_estates"];
    economicEthic = ethics[seedUnit % ethics.length];
  } else if (type === "Folk") {
    economicEthic = seedUnit % 2 === 0 ? "charity_alms" : "tithe_estates";
  }

  let militancy: MilitancyDoctrine = "defensive";
  if (type === "Folk" || isPhilosophical) militancy = seedUnit % 3 === 0 ? "pacifist" : "defensive";
  else if (type === "Heresy" || isDark || pluralism === "fundamentalist") militancy = "sanctioned_holy_war";
  else if (type === "Organized" && seedUnit % 3 === 1) militancy = "sanctioned_holy_war";

  const virtuePool: RulerTraitId[] = [
    "pious",
    "just",
    "scholarly",
    "mercantile",
    "popular",
    "martial",
    "reformer",
    "miser"
  ];
  const sinPool: RulerTraitId[] = ["corrupt", "ambitious", "miser", "martial", "reformer", "mercantile"];
  const virtues: RulerTraitId[] = [];
  const sins: RulerTraitId[] = [];

  if (economicEthic === "merchant_guild") virtues.push("mercantile");
  else if (economicEthic === "monastic_scholarship") virtues.push("scholarly");
  else virtues.push("pious");

  if (militancy === "sanctioned_holy_war") virtues.push("martial");
  else if (pluralism === "pluralist") virtues.push("popular");
  else virtues.push("just");

  for (let i = 0; i < virtuePool.length && virtues.length < 3; i++) {
    const candidate = virtuePool[(seedUnit + i) % virtuePool.length];
    if (!virtues.includes(candidate)) virtues.push(candidate);
  }

  sins.push("corrupt");
  for (let i = 0; i < sinPool.length && sins.length < 3; i++) {
    const candidate = sinPool[(seedUnit + i * 2) % sinPool.length];
    if (!virtues.includes(candidate) && !sins.includes(candidate)) sins.push(candidate);
  }
  for (const fallback of ["ambitious", "miser", "corrupt"] as RulerTraitId[]) {
    if (sins.length < 3 && !virtues.includes(fallback) && !sins.includes(fallback)) sins.push(fallback);
  }

  const candidateTenets: ReligionTenetId[] = [];
  if (type === "Folk") {
    candidateTenets.push(
      "syncretic_folk",
      "ritual_hospitality",
      "pastoral_isolation",
      "chthonic_redoubts",
      "monasticism"
    );
  } else if (type === "Heresy" || isDark) {
    candidateTenets.push("armed_pilgrimages", "communal_identity", "asceticism", "esotericism", "crusading_orders");
  } else if (isPhilosophical) {
    candidateTenets.push("scholarly_scripture", "monasticism", "legalism", "esotericism", "ritual_hospitality");
  } else {
    candidateTenets.push(
      economicEthic === "merchant_guild" ? "merchant_sanctuaries" : "sacred_pilgrimages",
      militancy === "sanctioned_holy_war" ? "crusading_orders" : "communal_identity",
      isMono ? "divine_right" : "ritual_hospitality",
      "monasticism",
      "scholarly_scripture",
      "legalism",
      "mendicant_preachers"
    );
  }

  const tenets: ReligionTenetId[] = [];
  for (let i = 0; i < candidateTenets.length && tenets.length < 3; i++) {
    const tId = candidateTenets[(i + (seedUnit % 2)) % candidateTenets.length];
    const next = [...tenets, tId];
    if (!tenets.includes(tId) && validateTenetSelection(next, militancy).ok) {
      tenets.push(tId);
    }
  }
  for (const fallback of RELIGION_TENET_IDS) {
    if (tenets.length >= 3) break;
    const next = [...tenets, fallback];
    if (!tenets.includes(fallback) && validateTenetSelection(next, militancy).ok) {
      tenets.push(fallback);
    }
  }

  return {
    doctrines: {
      pluralism,
      headOfFaith,
      clericalAppointment,
      gender,
      marriage,
      economicEthic,
      militancy,
      virtues: virtues.slice(0, 3),
      sins: sins.slice(0, 3)
    },
    tenets
  };
}

export type TheologyOptionDef = {
  id: string;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  secularFrictionMod?: number;
  creedPhrase: () => string;
  templeNouns?: string[];
  primateTitles?: string[];
  clergyTitles?: string[];
  usesScripture?: boolean;
  scripturePrefixes?: string[];
  epithets?: string[];
  adjectives?: string[];
};

export const THEOLOGY_PILLAR_ORDER: TheologyPillarId[] = ["cosmology", "soteriology", "authority", "domain"];

export const THEOLOGY_PILLAR_DEFS: Record<
  TheologyPillarId,
  { id: TheologyPillarId; label: () => string; options: TheologyOptionDef[] }
> = {
  cosmology: {
    id: "cosmology",
    label: () => t("Cosmology"),
    options: [
      {
        id: "creator_covenant",
        label: () => t("Creator & Sacred Covenant"),
        shortLabel: () => t("Covenant"),
        description: () => t("One sovereign Maker binds mortals through ordained commandments and law."),
        secularFrictionMod: 4,
        creedPhrase: () => t("honors one sovereign Creator who sealed an eternal covenant with the faithful"),
        templeNouns: ["Basilica", "Cathedral", "Covenant Hall"],
        primateTitles: ["High Patriarch", "Supreme Hierophant", "First Pontiff"],
        clergyTitles: ["Priests", "Prelates", "Ordinants"]
      },
      {
        id: "cosmic_dualism",
        label: () => t("Cosmic Dualism"),
        shortLabel: () => t("Dualism"),
        description: () => t("Creation is a perpetual struggle between luminous order and encroaching chaos."),
        secularFrictionMod: 2,
        creedPhrase: () => t("stands vigilance in the cosmic struggle between eternal Light and Darkness"),
        templeNouns: ["Fire Temple", "Spire", "Beacon"],
        primateTitles: ["Arch-Illuminator", "Warden of Dawn", "Grand Magus"],
        clergyTitles: ["Vigilants", "Luminary Priests", "Wardens"]
      },
      {
        id: "pantheon_domains",
        label: () => t("Pantheon of Domains"),
        shortLabel: () => t("Pantheon"),
        description: () => t("Many immortal powers govern sky, hearth, forge, storm, and sea in balance."),
        secularFrictionMod: 0,
        creedPhrase: () => t("venerates an ancestral pantheon of spirits and deities ruling the realms of life"),
        templeNouns: ["Sanctum", "Pantheon", "High Temple"],
        primateTitles: ["Arch-Hierophant", "First Oracle", "Pontifex"],
        clergyTitles: ["Hierophants", "Oracle-Priests", "Flamines"]
      },
      {
        id: "world_soul",
        label: () => t("World-Soul & Immanence"),
        shortLabel: () => t("Immanence"),
        description: () => t("Divinity breathes through forests, rivers, stars, and living communities alike."),
        secularFrictionMod: -3,
        creedPhrase: () => t("seeks communion with the living World-Soul woven through land, water, and kin"),
        templeNouns: ["Sacred Grove", "Shrine", "Sanctuary"],
        primateTitles: ["Arch-Druid", "Speaker of Roots", "Elder Keeper"],
        clergyTitles: ["Keepers", "Druids", "Shamans"]
      },
      {
        id: "cyclical_cosmos",
        label: () => t("Eternal Wheel & Rebirth"),
        shortLabel: () => t("Cyclical"),
        description: () => t("Ages rise, turn, and renew along the Great Wheel of fate and transmigration."),
        secularFrictionMod: -3,
        creedPhrase: () => t("teaches that all souls walk the turning Wheel of death, karma, and renewal"),
        templeNouns: ["Grand Pagoda", "Monastery", "Wheel Shrine"],
        primateTitles: ["Grand Lama", "Arch-Abbot", "Master of the Wheel"],
        clergyTitles: ["Monks", "Ascetics", "Lamas"]
      },
      {
        id: "natural_law",
        label: () => t("Natural Law & Reason"),
        shortLabel: () => t("Natural Law"),
        description: () => t("Harmony springs from cultivated virtue, civic duty, and cosmic rational order."),
        secularFrictionMod: -6,
        creedPhrase: () => t("roots human dignity in universal Natural Law, cultivated reason, and civic harmony"),
        templeNouns: ["Academy", "Lyceum", "Observatory"],
        primateTitles: ["Grand Preceptor", "First Scholar", "Provost"],
        clergyTitles: ["Preceptors", "Scholars", "Magisters"]
      }
    ]
  },
  soteriology: {
    id: "soteriology",
    label: () => t("Soteriology & Path"),
    options: [
      {
        id: "faith_grace",
        label: () => t("Faith & Grace"),
        shortLabel: () => t("Grace"),
        description: () => t("Salvation comes through steadfast devotion, sacraments, and divine mercy."),
        secularFrictionMod: 1,
        creedPhrase: () => t("holding that grace is attained through steadfast devotion and sacred sacraments")
      },
      {
        id: "righteous_works",
        label: () => t("Righteous Works & Law"),
        shortLabel: () => t("Works"),
        description: () => t("Mortals justify themselves before heaven by charity, justice, and dutiful deeds."),
        secularFrictionMod: 0,
        creedPhrase: () => t("commanding righteous works, fair courts, and daily alms as the measure of the soul")
      },
      {
        id: "enlightenment_release",
        label: () => t("Awakening & Release"),
        shortLabel: () => t("Awakening"),
        description: () => t("Discipline and contemplation free the spirit from attachment and illusion."),
        secularFrictionMod: -2,
        creedPhrase: () => t("seeking spiritual awakening and release from worldly sorrow through contemplation")
      },
      {
        id: "ancestral_continuity",
        label: () => t("Ancestral Continuity"),
        shortLabel: () => t("Ancestors"),
        description: () => t("The honored dead abide beside their descendants so long as rites endure."),
        secularFrictionMod: -1,
        creedPhrase: () => t("binding living lineages to honored ancestors through uninterrupted household rites")
      },
      {
        id: "heroic_apotheosis",
        label: () => t("Heroic Honor & Valor"),
        shortLabel: () => t("Valor"),
        description: () => t("Courageous deeds and oath-keeping earn eternal renown in the halls beyond."),
        secularFrictionMod: 0,
        creedPhrase: () => t("proclaiming that courage, oath-fidelity, and valor merit immortal glory")
      },
      {
        id: "civic_harmony",
        label: () => t("Civic & Social Harmony"),
        shortLabel: () => t("Harmony"),
        description: () => t("Moral perfection is realized within a just, learned, and peaceful commonwealth."),
        secularFrictionMod: -4,
        creedPhrase: () => t("teaching that sacred fulfillment lives in a just, peaceful, and humane commonwealth")
      }
    ]
  },
  authority: {
    id: "authority",
    label: () => t("Source of Authority"),
    options: [
      {
        id: "revealed_scripture",
        label: () => t("Revealed Scripture"),
        shortLabel: () => t("Scripture"),
        description: () => t("Inerrant sacred books dictate doctrine, law, and moral truth."),
        secularFrictionMod: 3,
        usesScripture: true,
        scripturePrefixes: ["Codex", "Book", "Testament", "Scriptures"],
        creedPhrase: () => t("guided by revealed scripture")
      },
      {
        id: "living_prophets",
        label: () => t("Living Prophets & Oracles"),
        shortLabel: () => t("Prophets"),
        description: () => t("Ongoing inspiration speaks through living visionaries, seers, and saints."),
        secularFrictionMod: 1,
        usesScripture: true,
        scripturePrefixes: ["Scrolls", "Oracles", "Visions", "Chronicles"],
        creedPhrase: () => t("renewed by living prophets and seers")
      },
      {
        id: "sacred_tradition",
        label: () => t("Sacred Councils & Tradition"),
        shortLabel: () => t("Councils"),
        description: () => t("Doctrine unfolds through synods, canonists, and unbroken priestly consensus."),
        secularFrictionMod: 0,
        usesScripture: true,
        scripturePrefixes: ["Canons", "Concordance", "Liturgies", "Acts"],
        creedPhrase: () => t("stewarded by synodal councils and ancient liturgy")
      },
      {
        id: "philosophical_canon",
        label: () => t("Philosophical Canon"),
        shortLabel: () => t("Canon"),
        description: () => t("Scholars and sages debate treatises, ethics, and commentaries freely."),
        secularFrictionMod: -3,
        usesScripture: true,
        scripturePrefixes: ["Analects", "Treatises", "Discourses", "Enchiridion"],
        creedPhrase: () => t("illuminated by scholarly treatises and open disputation")
      },
      {
        id: "ancestral_oral",
        label: () => t("Oral Lore & Elders"),
        shortLabel: () => t("Oral Lore"),
        description: () => t("Wisdom passes down through chants, sacred songs, and memory rather than ink."),
        secularFrictionMod: -1,
        usesScripture: false,
        scripturePrefixes: ["Songlines", "Oral Cycle", "Elder Chants"],
        creedPhrase: () => t("preserved in living oral lore and elder memory")
      }
    ]
  },
  domain: {
    id: "domain",
    label: () => t("Sacred Domain"),
    options: [
      {
        id: "sun_radiance",
        label: () => t("Sun & Radiance"),
        shortLabel: () => t("Sun"),
        description: () => t("Solar crowns, dawn altars, and unclouded truth."),
        creedPhrase: () => t("Sun & Radiance"),
        epithets: ["Golden Sun", "Radiant Dawn", "Unconquered Sun"],
        adjectives: ["Solar", "Radiant", "Luminous"]
      },
      {
        id: "law_scales",
        label: () => t("Law & Scales"),
        shortLabel: () => t("Law"),
        description: () => t("Oaths, cosmic measure, contracts, and weighed justice."),
        creedPhrase: () => t("Law & Scales"),
        epithets: ["Just Scales", "Sacred Law", "Measured Crown"],
        adjectives: ["Righteous", "Ordinate", "Chartered"]
      },
      {
        id: "hearth_harvest",
        label: () => t("Hearth & Harvest"),
        shortLabel: () => t("Hearth"),
        description: () => t("Living soil, seasonal sheaves, kin-bonds, and hospitable bread."),
        creedPhrase: () => t("Hearth & Harvest"),
        epithets: ["Green Harvest", "Eternal Hearth", "Living Bough"],
        adjectives: ["Verdant", "Bountiful", "Hearthside"]
      },
      {
        id: "sea_storm",
        label: () => t("Sea & Storm"),
        shortLabel: () => t("Sea"),
        description: () => t("Open horizons, gale winds, tides, and mariners' vows."),
        creedPhrase: () => t("Sea & Storm"),
        epithets: ["Deep Tide", "Storm-Horizon", "Azure Wave"],
        adjectives: ["Pelagic", "Tidal", "Tempest"]
      },
      {
        id: "stars_fate",
        label: () => t("Stars & Fate"),
        shortLabel: () => t("Stars"),
        description: () => t("Celestial spheres, prophecy, navigation, and woven destiny."),
        creedPhrase: () => t("Stars & Fate"),
        epithets: ["Silver Star", "Celestial Vault", "Woven Fate"],
        adjectives: ["Astral", "Starlit", "Celestial"]
      },
      {
        id: "flame_forge",
        label: () => t("Flame & Forge"),
        shortLabel: () => t("Flame"),
        description: () => t("Refining fire, craftsmanship, courage, and tempered steel."),
        creedPhrase: () => t("Flame & Forge"),
        epithets: ["Undying Flame", "Sacred Forge", "Tempered Ember"],
        adjectives: ["Blazing", "Tempered", "Ember"]
      },
      {
        id: "shadow_mystery",
        label: () => t("Shadow & Mystery"),
        shortLabel: () => t("Mystery"),
        description: () => t("Hidden gnosis, nocturnal contemplation, veils, and twilight rites."),
        creedPhrase: () => t("Shadow & Mystery"),
        epithets: ["Silver Veil", "Hidden Moon", "Quiet Twilight"],
        adjectives: ["Veiled", "Nocturnal", "Arcane"]
      },
      {
        id: "mountain_stone",
        label: () => t("Mountain & Stone"),
        shortLabel: () => t("Stone"),
        description: () => t("Enduring peaks, unyielding foundations, and ancient patience."),
        creedPhrase: () => t("Mountain & Stone"),
        epithets: ["Still Mountain", "Living Stone", "High Crag"],
        adjectives: ["Steadfast", "Highland", "Granite"]
      }
    ]
  }
};

export function getTheologyOption(pillar: TheologyPillarId, value: string): TheologyOptionDef {
  const def = THEOLOGY_PILLAR_DEFS[pillar];
  return def.options.find(o => o.id === value) ?? def.options[0];
}

export function getSeedTheologyPillars(
  type: string,
  form: string,
  doctrines: ReligionDoctrines,
  geo: { isCoast?: boolean; height?: number; biome?: number; meaning?: string },
  seedUnit: number
): { cosmology: CosmologyId; soteriology: SoteriologyId; authority: AuthoritySourceId; domain: SacredDomainId } {
  const f = (form || "").toLowerCase();
  const meaningLower = (geo.meaning || "").toLowerCase();

  let cosmology: CosmologyId = "creator_covenant";
  if (f.includes("dual")) cosmology = "cosmic_dualism";
  else if (f.includes("polytheis") || f.includes("henotheis")) cosmology = "pantheon_domains";
  else if (f.includes("philosoph") || f.includes("ethical") || f.includes("deis")) cosmology = "natural_law";
  else if (f.includes("non-theism")) cosmology = "cyclical_cosmos";
  else if (
    f.includes("animis") ||
    f.includes("shaman") ||
    f.includes("nature") ||
    f.includes("totem") ||
    f.includes("pantheis")
  ) {
    cosmology = "world_soul";
  } else if (f.includes("ancestor") || f.includes("syncret")) {
    cosmology = seedUnit % 2 === 0 ? "pantheon_domains" : "cyclical_cosmos";
  } else if (f.includes("monotheis")) {
    cosmology = "creator_covenant";
  } else {
    const allCosm: CosmologyId[] = [
      "creator_covenant",
      "cosmic_dualism",
      "pantheon_domains",
      "world_soul",
      "cyclical_cosmos",
      "natural_law"
    ];
    cosmology = allCosm[seedUnit % allCosm.length];
  }

  let soteriology: SoteriologyId = "righteous_works";
  if (f.includes("ancestor")) soteriology = "ancestral_continuity";
  else if (cosmology === "natural_law") soteriology = "civic_harmony";
  else if (cosmology === "cyclical_cosmos") soteriology = "enlightenment_release";
  else if (doctrines.militancy === "sanctioned_holy_war" && seedUnit % 2 === 0) soteriology = "heroic_apotheosis";
  else if (cosmology === "creator_covenant" || cosmology === "cosmic_dualism") {
    soteriology = seedUnit % 2 === 0 ? "faith_grace" : "righteous_works";
  } else if (type === "Folk") {
    soteriology = seedUnit % 2 === 0 ? "ancestral_continuity" : "civic_harmony";
  }

  let authority: AuthoritySourceId = "sacred_tradition";
  if (type === "Folk" && cosmology === "world_soul") authority = "ancestral_oral";
  else if (cosmology === "natural_law") authority = "philosophical_canon";
  else if (type === "Heresy" || f.includes("cult") || f.includes("dark")) authority = "living_prophets";
  else if (cosmology === "creator_covenant" || cosmology === "cosmic_dualism") {
    authority = seedUnit % 2 === 0 ? "revealed_scripture" : "sacred_tradition";
  } else if (cosmology === "cyclical_cosmos") {
    authority = seedUnit % 2 === 0 ? "philosophical_canon" : "sacred_tradition";
  }

  let domain: SacredDomainId;
  if (meaningLower.includes("sea") || meaningLower.includes("storm") || geo.isCoast) {
    domain = "sea_storm";
  } else if ((geo.height ?? 0) >= 55 || meaningLower.includes("peak") || meaningLower.includes("stone")) {
    domain = "mountain_stone";
  } else if (
    f.includes("dark") ||
    meaningLower.includes("night") ||
    meaningLower.includes("moon") ||
    meaningLower.includes("shadow") ||
    meaningLower.includes("abyss")
  ) {
    domain = "shadow_mystery";
  } else if (meaningLower.includes("sun") || meaningLower.includes("dawn") || meaningLower.includes("light")) {
    domain = "sun_radiance";
  } else if (
    meaningLower.includes("fire") ||
    meaningLower.includes("war") ||
    doctrines.militancy === "sanctioned_holy_war"
  ) {
    domain = seedUnit % 2 === 0 ? "flame_forge" : "sun_radiance";
  } else if (doctrines.economicEthic === "merchant_guild" || meaningLower.includes("justice")) {
    domain = "law_scales";
  } else if (
    meaningLower.includes("star") ||
    meaningLower.includes("sky") ||
    meaningLower.includes("fate") ||
    cosmology === "natural_law"
  ) {
    domain = "stars_fate";
  } else {
    const domains: SacredDomainId[] = [
      "sun_radiance",
      "law_scales",
      "hearth_harvest",
      "sea_storm",
      "stars_fate",
      "flame_forge",
      "shadow_mystery",
      "mountain_stone"
    ];
    domain = domains[seedUnit % domains.length];
  }

  return { cosmology, soteriology, authority, domain };
}

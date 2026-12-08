export type ProvinceStatusId = "crown_core" | "integrated" | "free_city" | "frontier_march" | "autonomous_territory";

export type ProvinceCharterId = "free_port" | "tax_immunity" | "local_diet" | "martial_law" | "development_grant";

export type ProvinceStatusDef = {
  id: ProvinceStatusId;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  color: string;
  autonomyFloor: number;
  autonomyCap: number;
  sprawlWeight: number;
  taxScale: number;
  craftMod: number;
  ruralMod: number;
  devRateMod: number;
  unrestMod: number;
  separatismMult: number;
  defenseMod: number;
};

export type ProvinceCharterDef = {
  id: ProvinceCharterId;
  label: () => string;
  shortLabel: () => string;
  description: () => string;
  autonomyFloorAdd: number;
  autonomyTargetShift: number;
  taxMod: number;
  sprawlMult: number;
  craftMod: number;
  ruralMod: number;
  devRateMod: number;
  expandCostMult: number;
  unrestMod: number;
  separatismMult: number;
  defenseMod: number;
};

export type ProvinceAutonomyModifiers = {
  autonomy: number;
  targetAutonomy: number;
  floor: number;
  cap: number;
  status: ProvinceStatusId;
  charters: ProvinceCharterId[];
  taxRetentionMult: number;
  sprawlWeight: number;
  ruralOutputMult: number;
  craftOutputMult: number;
  devRateMult: number;
  expandCostMult: number;
  unrestMod: number;
  separatismGrowthMult: number;
  defenseMod: number;
};

export type StateAutonomySummary = {
  avgAutonomy: number;
  taxRetentionMult: number;
  avgSprawlWeight: number;
  totalProvinces: number;
  charterCount: number;
  byStatus: Record<ProvinceStatusId, number>;
};

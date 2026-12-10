import { Controllers } from "@/controllers";
import { type LayerId, Layers } from "@/renderers/layers";
import { DiplomaticLenses, type DiplomaticLensId } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses, type EconomicLensId } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses, type GovernanceLensId } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses, type PoliticalLensId } from "@/renderers/overlays/political-lenses";
import { resetZoom } from "@/ui/map/zoom";
import { cycleUiTheme, onUiThemeChange, UI_THEME_META } from "@/ui/theme";
import { isCtrlClick } from "@/utils/common-utils";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";

const COLLAPSED_KEY = "ggmg-hud-collapsed";
const DOMAIN_KEY = "ggmg-hud-domain";

export type HudDomain = "econ" | "pol" | "diplo" | "gov";

type QuickLayer = { id: LayerId; label: () => string };
const QUICK_LAYERS: readonly QuickLayer[] = [
  { id: "states", label: () => t("States") },
  { id: "provinces", label: () => t("Provinces") },
  { id: "cultures", label: () => t("Cultures") },
  { id: "religions", label: () => t("Religions") },
  { id: "markets", label: () => t("Markets") },
  { id: "military", label: () => t("Military") }
];

type QuickLens = { id: EconomicLensId; label: () => string; tip: () => string };
const QUICK_LENSES: readonly QuickLens[] = [
  { id: "gdpPerCapita", label: () => t("GDP/Cap"), tip: () => t("Toggle GDP / Wealth per Capita Choropleth lens") },
  {
    id: "tradeFlows",
    label: () => t("Flows"),
    tip: () => t("Toggle Directional Trade-Flow Arrows & Chokepoints lens")
  },
  { id: "tradeSphere", label: () => t("Spheres"), tip: () => t("Toggle Trade Dependency / Economic Sphere lens") },
  { id: "priceStress", label: () => t("Stress"), tip: () => t("Toggle Price Stress & Shortage lens") }
];

type QuickPolLens = { id: PoliticalLensId; label: () => string; tip: () => string };
const QUICK_POL_LENSES: readonly QuickPolLens[] = [
  { id: "regime", label: () => t("Regimes"), tip: () => t("Toggle Government Regime Lens") },
  { id: "unrest", label: () => t("Unrest"), tip: () => t("Toggle Stability & Unrest Heatmap Lens") },
  { id: "legitimacy", label: () => t("Legit"), tip: () => t("Toggle Legitimacy & Control Lens") },
  { id: "faction", label: () => t("Factions"), tip: () => t("Toggle Dominant Faction Lens") }
];

type QuickDipLens = { id: DiplomaticLensId; label: () => string; tip: () => string };
const QUICK_DIP_LENSES: readonly QuickDipLens[] = [
  { id: "blocs", label: () => t("Blocs"), tip: () => t("Toggle Power Blocs & Spheres Lens") },
  { id: "infamy", label: () => t("Infamy"), tip: () => t("Toggle Great Powers & Infamy Lens") },
  { id: "wars", label: () => t("Wars"), tip: () => t("Toggle Active Wars & Fronts Lens") },
  { id: "opinion", label: () => t("Opinion"), tip: () => t("Toggle Diplomatic Opinion Lens") }
];

type QuickGovLens = { id: GovernanceLensId; label: () => string; tip: () => string };
const QUICK_GOV_LENSES: readonly QuickGovLens[] = [
  { id: "autonomy", label: () => t("Autonomy"), tip: () => t("Toggle Local Autonomy Lens") },
  { id: "macroRegions", label: () => t("Regions"), tip: () => t("Toggle Macro-Regions & Viceroyalties Lens") },
  { id: "legal", label: () => t("Laws"), tip: () => t("Toggle World Legal Landscape Lens") },
  { id: "adminReach", label: () => t("Admin"), tip: () => t("Toggle Administrative Reach Lens") }
];

let activeDomain: HudDomain = "econ";
let unsubscribeLayers: (() => void) | null = null;
let unsubscribeLenses: (() => void) | null = null;
let unsubscribePolLenses: (() => void) | null = null;
let unsubscribeDipLenses: (() => void) | null = null;
let unsubscribeGovLenses: (() => void) | null = null;
let unsubscribeTheme: (() => void) | null = null;

/** Mount the floating geopolitical quick-navigation HUD into #optionsContainer */
export function initMapHud(): void {
  const container = findEl("optionsContainer");
  if (!container) return;

  findEl("mapHud")?.remove();
  unsubscribeLayers?.();
  unsubscribeLenses?.();
  unsubscribePolLenses?.();
  unsubscribeDipLenses?.();
  unsubscribeGovLenses?.();
  unsubscribeTheme?.();

  activeDomain = safeGetDomain();
  const collapsed = safeGetCollapsed();
  const hud = document.createElement("div");
  hud.id = "mapHud";
  hud.className = `map-hud${collapsed ? " collapsed" : ""}`;
  hud.setAttribute("role", "toolbar");
  hud.setAttribute("aria-label", t("Quick map navigation"));

  const layerButtons = QUICK_LAYERS.map(
    ({ id, label }) =>
      `<button type="button" class="map-hud-btn" data-hud-layer="${id}" data-tip="${t("Toggle {{- layer}} (Ctrl+click for style)", { layer: label() })}">${label()}</button>`
  ).join("");

  const lensButtons = QUICK_LENSES.map(
    ({ id, label, tip }) =>
      `<button type="button" class="map-hud-btn" data-hud-lens="${id}" data-tip="${tip()}">${label()}</button>`
  ).join("");

  const polLensButtons = QUICK_POL_LENSES.map(
    ({ id, label, tip }) =>
      `<button type="button" class="map-hud-btn" data-hud-pol-lens="${id}" data-tip="${tip()}">${label()}</button>`
  ).join("");

  const dipLensButtons = QUICK_DIP_LENSES.map(
    ({ id, label, tip }) =>
      `<button type="button" class="map-hud-btn" data-hud-dip-lens="${id}" data-tip="${tip()}">${label()}</button>`
  ).join("");

  const govLensButtons = QUICK_GOV_LENSES.map(
    ({ id, label, tip }) =>
      `<button type="button" class="map-hud-btn" data-hud-gov-lens="${id}" data-tip="${tip()}">${label()}</button>`
  ).join("");

  hud.innerHTML = /* html */ `
    <button type="button" id="mapHudToggle" class="map-hud-btn map-hud-toggle" aria-expanded="${!collapsed}" data-tip="${collapsed ? t("Expand quick bar") : t("Collapse quick bar")}">${collapsed ? "»" : "«"}</button>
    <div class="map-hud-items">
      ${layerButtons}
      <span class="map-hud-sep" aria-hidden="true"></span>
      <span class="map-hud-domain-group" role="group" aria-label="${t("Lens domain")}">
        <button type="button" class="map-hud-domain-btn" data-hud-domain="econ" data-tip="${t("Economic Lenses")}">${t("Econ")}</button>
        <button type="button" class="map-hud-domain-btn" data-hud-domain="pol" data-tip="${t("Political Lenses")}">${t("Pol")}</button>
        <button type="button" class="map-hud-domain-btn" data-hud-domain="diplo" data-tip="${t("Diplomatic Lenses")}">${t("Diplo")}</button>
        <button type="button" class="map-hud-domain-btn" data-hud-domain="gov" data-tip="${t("Governance Lenses")}">${t("Gov")}</button>
      </span>
      <span class="map-hud-domain-slot" data-hud-domain-panel="econ">${lensButtons}</span>
      <span class="map-hud-domain-slot" data-hud-domain-panel="pol" hidden>${polLensButtons}</span>
      <span class="map-hud-domain-slot" data-hud-domain-panel="diplo" hidden>${dipLensButtons}</span>
      <span class="map-hud-domain-slot" data-hud-domain-panel="gov" hidden>${govLensButtons}</span>
      <span class="map-hud-sep" aria-hidden="true"></span>
      <button type="button" id="mapHudLedger" class="map-hud-btn" data-tip="${t("Open Global Economic Ledger")}">${t("Ledger")}</button>
      <button type="button" id="mapHudPoliticalLedger" class="map-hud-btn" data-tip="${t("Open Global Political Ledger")}">${t("Politics")}</button>
      <button type="button" id="mapHudDiplomacyLedger" class="map-hud-btn" data-tip="${t("Open Global Diplomacy Ledger")}">${t("Diplomacy")}</button>
      <button type="button" id="mapHudGovernanceLedger" class="map-hud-btn" data-tip="${t("Open Global Laws & Governance Ledger")}">${t("Governance")}</button>
      <span class="map-hud-sep" aria-hidden="true"></span>
      <button type="button" id="mapHudSearch" class="map-hud-btn icon-search" data-shortcut="Space" data-tip="${t("Search map and commands")}">${t("Search")}</button>
      <button type="button" id="mapHudZoom" class="map-hud-btn icon-resize-normal" data-shortcut="0" data-tip="${t("Reset map zoom")}">${t("Reset")}</button>
      <button type="button" id="mapHudTheme" class="map-hud-btn" data-tip="${t("Switch UI theme (Light / Dark / Parchment)")}"></button>
    </div>
  `;

  container.append(hud);
  hud.addEventListener("click", onHudClick);

  unsubscribeLayers = Layers.subscribe(syncMapHud);
  unsubscribeLenses = EconomicLenses.subscribe(() => {
    if (QUICK_LENSES.some(l => EconomicLenses.isOn(l.id))) activeDomain = "econ";
    syncMapHud();
  });
  unsubscribePolLenses = PoliticalLenses.subscribe(() => {
    if (QUICK_POL_LENSES.some(l => PoliticalLenses.isOn(l.id))) activeDomain = "pol";
    syncMapHud();
  });
  unsubscribeDipLenses = DiplomaticLenses.subscribe(() => {
    if (QUICK_DIP_LENSES.some(l => DiplomaticLenses.isOn(l.id))) activeDomain = "diplo";
    syncMapHud();
  });
  unsubscribeGovLenses = GovernanceLenses.subscribe(() => {
    if (QUICK_GOV_LENSES.some(l => GovernanceLenses.isOn(l.id))) activeDomain = "gov";
    syncMapHud();
  });
  unsubscribeTheme = onUiThemeChange(() => syncMapHud());
  syncMapHud();
}

/** Sync active layer buttons, lens domain panel, and active UI theme indicator on the HUD */
export function syncMapHud(): void {
  const hud = findEl("mapHud");
  if (!hud) return;

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-layer]")) {
    const id = button.dataset.hudLayer as LayerId;
    const isOn = Layers.isOn(id);
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-domain]")) {
    const dom = button.dataset.hudDomain as HudDomain;
    const isOn = dom === activeDomain;
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  for (const panel of hud.querySelectorAll<HTMLElement>("[data-hud-domain-panel]")) {
    const dom = panel.dataset.hudDomainPanel as HudDomain;
    panel.hidden = dom !== activeDomain;
  }

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-lens]")) {
    const id = button.dataset.hudLens as EconomicLensId;
    const isOn = EconomicLenses.isOn(id);
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-pol-lens]")) {
    const id = button.dataset.hudPolLens as PoliticalLensId;
    const isOn = PoliticalLenses.isOn(id);
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-dip-lens]")) {
    const id = button.dataset.hudDipLens as DiplomaticLensId;
    const isOn = DiplomaticLenses.isOn(id);
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  for (const button of hud.querySelectorAll<HTMLElement>("[data-hud-gov-lens]")) {
    const id = button.dataset.hudGovLens as GovernanceLensId;
    const isOn = GovernanceLenses.isOn(id);
    button.classList.toggle("active", isOn);
    button.setAttribute("aria-pressed", String(isOn));
  }

  const themeBtn = findEl("mapHudTheme");
  if (themeBtn) {
    const mode = options.app?.ui?.themeMode ?? "parchment";
    const meta = UI_THEME_META[mode];
    themeBtn.textContent = `${meta.icon} ${meta.shortLabel()}`;
  }
}

function onHudClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
  if (!target) return;

  const domain = target.dataset.hudDomain as HudDomain | undefined;
  if (domain) {
    activeDomain = domain;
    safeSetDomain(domain);
    syncMapHud();
    return;
  }

  const layerId = target.dataset.hudLayer as LayerId | undefined;
  if (layerId) {
    if (isCtrlClick(event)) void Controllers.StyleEditor.open(layerId);
    else Layers.toggle(layerId);
    syncMapHud();
    return;
  }

  const lensId = target.dataset.hudLens as EconomicLensId | undefined;
  if (lensId) {
    EconomicLenses.toggle(lensId);
    if (EconomicLenses.isOn(lensId)) activeDomain = "econ";
    syncMapHud();
    return;
  }

  if (target.id === "mapHudLedger") {
    void Controllers.EconomicLedger.open();
    return;
  }

  const polLensId = target.dataset.hudPolLens as PoliticalLensId | undefined;
  if (polLensId) {
    PoliticalLenses.toggle(polLensId);
    if (PoliticalLenses.isOn(polLensId)) activeDomain = "pol";
    syncMapHud();
    return;
  }

  const dipLensId = target.dataset.hudDipLens as DiplomaticLensId | undefined;
  if (dipLensId) {
    DiplomaticLenses.toggle(dipLensId);
    if (DiplomaticLenses.isOn(dipLensId)) activeDomain = "diplo";
    syncMapHud();
    return;
  }

  const govLensId = target.dataset.hudGovLens as GovernanceLensId | undefined;
  if (govLensId) {
    GovernanceLenses.toggle(govLensId);
    if (GovernanceLenses.isOn(govLensId)) activeDomain = "gov";
    syncMapHud();
    return;
  }

  if (target.id === "mapHudPoliticalLedger") {
    void Controllers.PoliticalLedger.open();
    return;
  }

  if (target.id === "mapHudDiplomacyLedger") {
    void Controllers.DiplomacyLedger.open();
    return;
  }

  if (target.id === "mapHudGovernanceLedger") {
    void Controllers.GovernanceLedger.open();
    return;
  }

  if (target.id === "mapHudToggle") {
    const hud = findEl("mapHud");
    if (!hud) return;
    const collapsed = hud.classList.toggle("collapsed");
    const expanded = !collapsed;
    target.textContent = expanded ? "«" : "»";
    target.setAttribute("aria-expanded", String(expanded));
    target.dataset.tip = expanded ? t("Collapse quick bar") : t("Expand quick bar");
    safeSetCollapsed(collapsed);
    return;
  }

  if (target.id === "mapHudSearch") {
    void Controllers.Omnibar.open();
    return;
  }

  if (target.id === "mapHudZoom") {
    resetZoom();
    return;
  }

  if (target.id === "mapHudTheme") {
    cycleUiTheme();
    syncMapHud();
  }
}

function safeGetCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function safeSetCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, "1");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // ignore storage failures
  }
}

function safeGetDomain(): HudDomain {
  try {
    const saved = localStorage.getItem(DOMAIN_KEY);
    return saved === "pol" || saved === "diplo" || saved === "gov" ? saved : "econ";
  } catch {
    return "econ";
  }
}

function safeSetDomain(domain: HudDomain): void {
  try {
    localStorage.setItem(DOMAIN_KEY, domain);
  } catch {
    // ignore storage failures
  }
}

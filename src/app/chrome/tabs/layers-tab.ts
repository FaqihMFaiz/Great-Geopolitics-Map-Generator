// Layers tab: a projection of the Layers registry. Renders the layer buttons and wires them up.

import { Controllers } from "@/controllers";
import { LAW_CATEGORIES, LAW_CATEGORY_IDS } from "@/data/laws";
import { LAYER_TOGGLES, underlineHotkey } from "@/data/layer-labels";
import type { GdpGranularity, StressCategory } from "@/model/economy/economic-lenses-data";
import { Options } from "@/model/options/options-model";
import type { AdminReachGranularity, LegalLensFocus } from "@/model/political/governance-lenses-data";
import type { FactionLensMode, LegitimacyGranularity } from "@/model/political/political-lenses-data";
import type { LayerId } from "@/renderers/layers";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses, type DiplomaticLensId } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses, type EconomicLensId } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses, type GovernanceLensId } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses, type PoliticalLensId } from "@/renderers/overlays/political-lenses";
import { ViewportLayers } from "@/renderers/viewport/viewport-renderer";
import { isCtrlClick } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";

// built-in layer presets, in the order the select shows them; the layer sets live in layers-presets
export const LAYER_PRESETS: Record<string, string> = {
  political: t("Political map"),
  cultural: t("Cultural map"),
  religions: t("Religions map"),
  provinces: t("Provinces map"),
  biomes: t("Biomes map"),
  heightmap: t("Heightmap"),
  physical: t("Physical map"),
  poi: t("Places of interest"),
  goods: t("Goods and production"),
  trade: t("Trade map"),
  military: t("Military map"),
  emblems: t("Emblems"),
  landmass: t("Pure landmass")
};

export const getLayerByShortcut = (code: string): LayerId | undefined =>
  [...LAYER_TOGGLES].find(([, button]) => button.shortcut === code)?.[0];

type LensDomain = "econ" | "pol" | "dip" | "gov";

const LENS_DOMAINS: { id: LensDomain; short: string; label: string }[] = [
  { id: "econ", short: t("Econ"), label: t("Economic Lenses") },
  { id: "pol", short: t("Pol"), label: t("Political Lenses") },
  { id: "dip", short: t("Dip"), label: t("Diplomatic Lenses") },
  { id: "gov", short: t("Gov"), label: t("Governance Lenses") }
];

let activeLensDomain: LensDomain = "econ";

function isDomainActive(domain: LensDomain): boolean {
  if (domain === "econ")
    return (["gdpPerCapita", "tradeFlows", "tradeSphere", "priceStress"] as EconomicLensId[]).some(id =>
      EconomicLenses.isOn(id)
    );
  if (domain === "pol")
    return (["regime", "unrest", "legitimacy", "faction"] as PoliticalLensId[]).some(id => PoliticalLenses.isOn(id));
  if (domain === "dip")
    return (["blocs", "infamy", "wars", "opinion"] as DiplomaticLensId[]).some(id => DiplomaticLenses.isOn(id));
  return (["autonomy", "macroRegions", "legal", "adminReach"] as GovernanceLensId[]).some(id =>
    GovernanceLenses.isOn(id)
  );
}

const TEMPLATE = /* html */ `
  <div class="head">
    <p data-tip="${t("Select a map layers preset")}">${t("Layers preset")}:</p>
    <select data-tip="${t("Select a map layers preset")}" id="layersPreset">
      ${Object.entries(LAYER_PRESETS)
        .map(([id, label]) => `<option value="${id}">${label}</option>`)
        .join("")}
      <option hidden value="custom">${t("Custom (not saved)")}</option>
    </select>
    <button
      id="savePresetButton"
      data-tip="${t("Click to save displayed layers as a new preset")}"
      class="icon-plus sideButton"
      style="display: none"
    ></button>
    <button
      id="removePresetButton"
      data-tip="${t("Remove")}"
      class="icon-minus sideButton"
      style="display: none"
    ></button>
    <button id="layersOrderButton" data-tip="${t("Change the layer order")}" class="icon-sort-alt-down sideButton"></button>
  </div>
  <div data-tip="${sentences(t("Click to toggle the layer"), t("Ctrl + click to edit layer style"))}" id="mapLayers"></div>
  <div id="culturesLayerMode" style="display: none; margin: 0.25em 0 0.4em;">
    <button
      id="culturesCladeMode"
      data-tip="${t("Toggle between individual subcultures and parent clades on the map")}"
      style="width: 100%"
    ></button>
  </div>
  <div id="mapLensesSection" class="layers-lenses-section">
    <div class="layers-lenses-head">
      <span>${t("Map Lenses")}</span>
      <div id="mapLensesTabs" class="layers-lenses-tabs"></div>
    </div>
    <div id="mapLensesGrid" class="layers-econ-lenses"></div>
    <div id="mapLensesSub" class="layers-econ-sub" style="display: none;"></div>
  </div>
  <div class="tip">${t("Click to toggle the layer")}. ${t("Ctrl + click to edit layer style")}</div>
  <div id="viewMode" data-tip="${t("Set view mode")}">
    <p>${t("View mode")}:</p>
    <button data-tip="${t("Standard view mode for editing the map")}" id="viewStandard" class="pressed">
      ${t("Standard")}
    </button>
    <button
      data-tip="${sentences(t("Map presentation in 3D scene"), t("Works best for heightmap"), t("Cannot be used for editing"))}"
      id="viewMesh"
    >
      ${t("3D scene")}
    </button>
    <button data-tip="${sentences(t("Project map on globe"), t("Cannot be used for editing"))}" id="viewGlobe">${t("Globe")}</button>
  </div>
`;

ensureEl("layersContent").innerHTML = TEMPLATE;

function render(): void {
  ensureEl("mapLayers").replaceChildren(
    ...Layers.all.flatMap(layer => {
      const button = LAYER_TOGGLES.get(layer.id);
      if (!button) return [];

      const item = document.createElement("button");
      item.dataset.layer = layer.id;
      item.dataset.tip = sentences(
        t("Toggle {{- layer}}", { layer: button.label }),
        t("Ctrl + click to edit layer style")
      );
      if (button.shortcut) item.dataset.shortcut = button.hint ?? button.shortcut.replace("Key", "");
      item.innerHTML = underlineHotkey(button);
      item.classList.toggle("buttonoff", !Layers.isOn(layer.id));
      return [item];
    })
  );

  const modeRow = ensureEl("culturesLayerMode");
  const modeButton = ensureEl("culturesCladeMode");
  const culturesOn = Layers.isOn("cultures");
  modeRow.style.display = culturesOn ? "block" : "none";
  if (culturesOn) {
    const grouped = Boolean(options.app?.cultures?.groupByClade);
    modeButton.textContent = grouped ? t("Cultures view: Clades") : t("Cultures view: Subcultures");
    modeButton.classList.toggle("pressed", grouped);
  }

  ensureEl("mapLensesTabs").innerHTML = LENS_DOMAINS.map(
    d =>
      `<button type="button" data-lens-domain="${d.id}" data-tip="${d.label}" class="layers-lens-tab${
        activeLensDomain === d.id ? " active" : ""
      }${isDomainActive(d.id) ? " has-active" : ""}">${d.short}</button>`
  ).join("");

  const gridEl = ensureEl("mapLensesGrid");
  const subRow = ensureEl("mapLensesSub");

  if (activeLensDomain === "econ") {
    const lenses: { id: EconomicLensId; label: string; tip: string }[] = [
      { id: "gdpPerCapita", label: t("GDP / Capita"), tip: t("GDP and wealth per capita choropleth") },
      { id: "tradeFlows", label: t("Trade Flows"), tip: t("Directional market trade arcs and chokepoints") },
      { id: "tradeSphere", label: t("Trade Spheres"), tip: t("Great Power import/export dominance spheres") },
      { id: "priceStress", label: t("Price Stress"), tip: t("Food, fuel/utilities, and military supply deficits") }
    ];
    gridEl.innerHTML = lenses
      .map(
        ({ id, label, tip }) =>
          `<button type="button" data-lens="${id}" data-tip="${tip}" class="${EconomicLenses.isOn(id) ? "" : "buttonoff"}">${label}</button>`
      )
      .join("");

    if (EconomicLenses.isOn("gdpPerCapita")) {
      const mode = EconomicLenses.getGdpGranularity();
      subRow.style.display = "flex";
      subRow.innerHTML = (["province", "state"] as GdpGranularity[])
        .map(
          m =>
            `<button type="button" data-lens-gran="${m}" class="${mode === m ? "pressed" : "buttonoff"}">${m === "province" ? t("By Province") : t("By State")}</button>`
        )
        .join("");
    } else if (EconomicLenses.isOn("priceStress")) {
      const cat = EconomicLenses.getStressCategory();
      const cats: { id: StressCategory; label: string }[] = [
        { id: "all", label: t("All") },
        { id: "food", label: t("Food") },
        { id: "utilities", label: t("Fuel/Utilities") },
        { id: "military", label: t("Military") }
      ];
      subRow.style.display = "flex";
      subRow.innerHTML = cats
        .map(
          c =>
            `<button type="button" data-lens-stress="${c.id}" class="${cat === c.id ? "pressed" : "buttonoff"}">${c.label}</button>`
        )
        .join("");
    } else {
      subRow.style.display = "none";
      subRow.innerHTML = "";
    }
  } else if (activeLensDomain === "pol") {
    const polLenses: { id: PoliticalLensId; label: string; tip: string }[] = [
      { id: "regime", label: t("Regimes"), tip: t("Government regime family choropleth") },
      { id: "unrest", label: t("Unrest"), tip: t("Provincial stability and separatism heatmap") },
      { id: "legitimacy", label: t("Legitimacy"), tip: t("State legitimacy and administrative control") },
      { id: "faction", label: t("Factions"), tip: t("Dominant estate or ruling parliamentary party") }
    ];
    gridEl.innerHTML = polLenses
      .map(
        ({ id, label, tip }) =>
          `<button type="button" data-pol-lens="${id}" data-tip="${tip}" class="${PoliticalLenses.isOn(id) ? "" : "buttonoff"}">${label}</button>`
      )
      .join("");

    if (PoliticalLenses.isOn("legitimacy")) {
      const mode = PoliticalLenses.getLegitimacyGranularity();
      subRow.style.display = "flex";
      subRow.innerHTML = (["state", "province"] as LegitimacyGranularity[])
        .map(
          m =>
            `<button type="button" data-pol-gran="${m}" class="${mode === m ? "pressed" : "buttonoff"}">${m === "province" ? t("By Province") : t("By State")}</button>`
        )
        .join("");
    } else if (PoliticalLenses.isOn("faction")) {
      const mode = PoliticalLenses.getFactionMode();
      subRow.style.display = "flex";
      subRow.innerHTML = (["estates", "parties"] as FactionLensMode[])
        .map(
          m =>
            `<button type="button" data-pol-faction="${m}" class="${mode === m ? "pressed" : "buttonoff"}">${m === "estates" ? t("By Estate") : t("By Party")}</button>`
        )
        .join("");
    } else {
      subRow.style.display = "none";
      subRow.innerHTML = "";
    }
  } else if (activeLensDomain === "dip") {
    const dipLenses: { id: DiplomaticLensId; label: string; tip: string }[] = [
      { id: "blocs", label: t("Power Blocs"), tip: t("Multilateral coalitions and Power Bloc spheres") },
      { id: "infamy", label: t("GP & Infamy"), tip: t("Great Power rankings and aggressive expansion threat") },
      { id: "wars", label: t("Active Wars"), tip: t("Belligerents, occupied provinces, war fronts, and crises") },
      { id: "opinion", label: t("Opinion"), tip: t("Bilateral opinion (-100 to +100) toward a selected focus realm") }
    ];
    gridEl.innerHTML = dipLenses
      .map(
        ({ id, label, tip }) =>
          `<button type="button" data-dip-lens="${id}" data-tip="${tip}" class="${DiplomaticLenses.isOn(id) ? "" : "buttonoff"}">${label}</button>`
      )
      .join("");

    if (DiplomaticLenses.isOn("opinion")) {
      const focusId = DiplomaticLenses.getFocusStateId();
      const states = (pack?.states ?? []).filter(s => s?.i && !s.removed && s.form !== "Anarchy");
      subRow.style.display = "flex";
      subRow.innerHTML = `<select data-dip-focus style="width:100%">${states
        .map(s => `<option value="${s.i}"${s.i === focusId ? " selected" : ""}>${s.fullName || s.name}</option>`)
        .join("")}</select>`;
    } else {
      subRow.style.display = "none";
      subRow.innerHTML = "";
    }
  } else {
    const govLenses: { id: GovernanceLensId; label: string; tip: string }[] = [
      {
        id: "autonomy",
        label: t("Local Autonomy"),
        tip: t("Provincial autonomy (0–100%), statuses, and special charters")
      },
      {
        id: "macroRegions",
        label: t("Macro-Regions"),
        tip: t("Contiguous Macro-Regions, viceroyalties, and governors")
      },
      { id: "legal", label: t("Legal Landscape"), tip: t("World statutory law codes and legal ideology alignment") },
      {
        id: "adminReach",
        label: t("Admin Reach"),
        tip: t("Administrative capacity ratio, sprawl relief, and overextension")
      }
    ];
    gridEl.innerHTML = govLenses
      .map(
        ({ id, label, tip }) =>
          `<button type="button" data-gov-lens="${id}" data-tip="${tip}" class="${GovernanceLenses.isOn(id) ? "" : "buttonoff"}">${label}</button>`
      )
      .join("");

    if (GovernanceLenses.isOn("legal")) {
      const focus = GovernanceLenses.getLegalFocus();
      subRow.style.display = "flex";
      subRow.innerHTML = `<select data-gov-legal-focus style="width:100%"><option value="ideology"${focus === "ideology" ? " selected" : ""}>${t("All: Legal Ideology Spectrum")}</option>${LAW_CATEGORY_IDS.map(
        id => `<option value="${id}"${focus === id ? " selected" : ""}>${LAW_CATEGORIES[id].label}</option>`
      ).join("")}</select>`;
    } else if (GovernanceLenses.isOn("adminReach")) {
      const mode = GovernanceLenses.getAdminReachGranularity();
      subRow.style.display = "flex";
      subRow.innerHTML = (["state", "province"] as AdminReachGranularity[])
        .map(
          m =>
            `<button type="button" data-gov-admin-gran="${m}" class="${mode === m ? "pressed" : "buttonoff"}">${m === "province" ? t("By Province") : t("By State")}</button>`
        )
        .join("");
    } else {
      subRow.style.display = "none";
      subRow.innerHTML = "";
    }
  }
}

ensureEl("mapLensesSection").addEventListener("click", event => {
  const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
  if (!btn) return;
  if (btn.dataset.lensDomain) {
    activeLensDomain = btn.dataset.lensDomain as LensDomain;
    render();
  } else if (btn.dataset.lens) EconomicLenses.toggle(btn.dataset.lens as EconomicLensId);
  else if (btn.dataset.lensGran) EconomicLenses.setGdpGranularity(btn.dataset.lensGran as GdpGranularity);
  else if (btn.dataset.lensStress) EconomicLenses.setStressCategory(btn.dataset.lensStress as StressCategory);
  else if (btn.dataset.polLens) PoliticalLenses.toggle(btn.dataset.polLens as PoliticalLensId);
  else if (btn.dataset.polGran) PoliticalLenses.setLegitimacyGranularity(btn.dataset.polGran as LegitimacyGranularity);
  else if (btn.dataset.polFaction) PoliticalLenses.setFactionMode(btn.dataset.polFaction as FactionLensMode);
  else if (btn.dataset.dipLens) DiplomaticLenses.toggle(btn.dataset.dipLens as DiplomaticLensId);
  else if (btn.dataset.govLens) GovernanceLenses.toggle(btn.dataset.govLens as GovernanceLensId);
  else if (btn.dataset.govAdminGran) {
    GovernanceLenses.setAdminReachGranularity(btn.dataset.govAdminGran as AdminReachGranularity);
  }
});

ensureEl("mapLensesSection").addEventListener("change", event => {
  const sel = event.target as HTMLSelectElement | null;
  if (sel?.hasAttribute("data-dip-focus")) DiplomaticLenses.setFocusStateId(Number(sel.value) || 0);
  else if (sel?.hasAttribute("data-gov-legal-focus")) {
    GovernanceLenses.setLegalFocus((sel.value as LegalLensFocus) || "ideology");
  }
});

ensureEl("culturesCladeMode").addEventListener("click", () => {
  options.app.cultures ??= { groupByClade: false };
  options.app.cultures.groupByClade = !options.app.cultures.groupByClade;
  Options.persist();
  Layers.draw("cultures");
  render();
});

ensureEl("mapLayers").addEventListener("click", event => {
  const id = (event.target as HTMLElement).closest("button")?.dataset.layer;
  if (!id || !Layers.has(id)) return;

  if (isCtrlClick(event) && !options.map.viewOnly) return void Controllers.StyleEditor.open(id);
  Layers.toggle(id);
});

ensureEl("layersOrderButton").addEventListener("click", () => void Controllers.LayersOrder.open());

Layers.subscribe(render);
for (const [domain, mod] of [
  ["econ", EconomicLenses],
  ["pol", PoliticalLenses],
  ["dip", DiplomaticLenses],
  ["gov", GovernanceLenses]
] as const) {
  mod.subscribe(() => {
    if (isDomainActive(domain)) activeLensDomain = domain;
    render();
  });
}
Layers.subscribe(() => ViewportLayers.renderNow());

// the 3d view renders the map as a texture: refresh it on any layer change, once the batch has settled
let view3dRefresh: number | undefined;
Layers.subscribe(() => {
  if (!findEl("canvas3d")) return;
  clearTimeout(view3dRefresh);
  view3dRefresh = window.setTimeout(() => void Controllers.View3d.update(), 400);
});

render();

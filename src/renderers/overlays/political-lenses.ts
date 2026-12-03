import { color, interpolateRgbBasis } from "d3";
import {
  computeFactionLens,
  computeLegitimacyLens,
  computeRegimeLens,
  computeUnrestLens,
  type FactionLensData,
  type FactionLensMode,
  type LegitimacyGranularity,
  type LegitimacyLensData,
  type PoliticalLensId,
  type RegimeLensData,
  type UnrestLensData
} from "@/model/political/political-lenses-data";
import { buildFillPaths } from "@/renderers/isoline-fills";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { escapeHtml } from "@/utils/string-utils";

export type { FactionLensMode, LegitimacyGranularity, PoliticalLensId } from "@/model/political/political-lenses-data";

const FILL_GROUP_ID = "politicalLensFill";
const LEGEND_ID = "politicalLensLegend";

const UNREST_RAMP = interpolateRgbBasis(["#3ba55d", "#b5cf5b", "#e6b83a", "#e07b28", "#c92a2a"]);
const LEGITIMACY_RAMP = interpolateRgbBasis(["#c92a2a", "#e07b28", "#e6b83a", "#6ec07e", "#1d7a74"]);

function withAlpha(hex: string, alpha: number): string {
  const c = color(hex)?.rgb();
  if (!c) return hex;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${rn(minmax(alpha, 0, 1), 2)})`;
}

function getOrCreateGroup(id: string, beforeId: string, attrs: Record<string, string>): SVGGElement | null {
  const viewbox = findEl("viewbox");
  if (!viewbox) return null;
  let el = findEl<SVGGElement>(id);
  if (!el) {
    el = document.createElementNS("http://www.w3.org/2000/svg", "g");
    el.id = id;
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    const anchor = findEl(beforeId) ?? findEl("labels");
    if (anchor && anchor.parentNode === viewbox) viewbox.insertBefore(el, anchor);
    else viewbox.appendChild(el);
  }
  return el;
}

class PoliticalLensesModule {
  revision = 0;
  private activeLens: PoliticalLensId | null = null;
  private legitimacyGranularity: LegitimacyGranularity = "state";
  private factionMode: FactionLensMode = "estates";
  private listeners = new Set<() => void>();

  private lastRegime: RegimeLensData | null = null;
  private lastUnrest: UnrestLensData | null = null;
  private lastLegitimacy: LegitimacyLensData | null = null;
  private lastFaction: FactionLensData | null = null;

  constructor() {
    EconomicLenses.subscribe(() => {
      if (EconomicLenses.getActiveChoropleth() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
  }

  isOn(id: PoliticalLensId): boolean {
    return this.activeLens === id;
  }

  isAnyActive(): boolean {
    return this.activeLens !== null;
  }

  getActive(): PoliticalLensId | null {
    return this.activeLens;
  }

  getLegitimacyGranularity(): LegitimacyGranularity {
    return this.legitimacyGranularity;
  }

  setLegitimacyGranularity(mode: LegitimacyGranularity): void {
    if (this.legitimacyGranularity === mode) return;
    this.legitimacyGranularity = mode;
    if (this.activeLens === "legitimacy") this.redraw();
    else this.emit();
  }

  getFactionMode(): FactionLensMode {
    return this.factionMode;
  }

  setFactionMode(mode: FactionLensMode): void {
    if (this.factionMode === mode) return;
    this.factionMode = mode;
    if (this.activeLens === "faction") this.redraw();
    else this.emit();
  }

  toggle(id: PoliticalLensId): void {
    this.set(id, !this.isOn(id));
  }

  set(id: PoliticalLensId, on: boolean): void {
    if (on) {
      if (this.activeLens === id) return;
      this.activeLens = id;
      const econActive = EconomicLenses.getActiveChoropleth();
      if (econActive) EconomicLenses.set(econActive, false);
    } else {
      if (this.activeLens !== id) return;
      this.activeLens = null;
    }
    this.redraw();
  }

  clear(): void {
    if (!this.isAnyActive()) return;
    this.activeLens = null;
    this.clearDom();
    this.emit();
  }

  clearDom(): void {
    findEl(FILL_GROUP_ID)?.remove();
    findEl(LEGEND_ID)?.remove();
    this.lastRegime = null;
    this.lastUnrest = null;
    this.lastLegitimacy = null;
    this.lastFaction = null;
    this.revision++;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  redraw(): void {
    if (!this.isAnyActive() || !globalThis.pack?.cells?.p) {
      this.clearDom();
      this.emit();
      return;
    }

    this.renderChoropleth();
    this.renderLegend();
    this.revision++;
    this.emit();
  }

  getCellTip(cellId: number): string | undefined {
    if (this.activeLens === "regime" && this.lastRegime) {
      const key = this.lastRegime.cellKey(cellId);
      const e = key ? this.lastRegime.regions.get(key) : undefined;
      if (!e) return undefined;
      const dyn = e.dynasty ? ` (${escapeHtml(e.dynasty)})` : "";
      return t("<b>{{state}}</b><br/>{{regime}} · {{ruler}}{{dyn}}<br/>{{exec}} · {{leg}} · {{str}}", {
        state: escapeHtml(e.stateName),
        regime: escapeHtml(e.regimeLabel),
        ruler: escapeHtml(e.rulerLabel),
        dyn,
        exec: escapeHtml(e.executiveLabel),
        leg: escapeHtml(e.legislatureLabel),
        str: escapeHtml(e.structureLabel)
      });
    }

    if (this.activeLens === "unrest" && this.lastUnrest) {
      const key = this.lastUnrest.cellKey(cellId);
      const e = key ? this.lastUnrest.regions.get(key) : undefined;
      if (!e) return undefined;
      const tag = e.autonomous ? ` · ${t("Autonomous")}` : "";
      const drv = e.drivers.length ? `<br/>${e.drivers.map(d => escapeHtml(d)).join(" · ")}` : "";
      return t(
        "<b>{{prov}}</b> ({{state}}{{tag}})<br/>Unrest: {{unrest}}/100 · Separatism: {{sep}}% · Culture: {{cul}}{{drv}}",
        {
          prov: escapeHtml(e.name),
          state: escapeHtml(e.stateName),
          tag,
          unrest: e.unrest,
          sep: e.separatism,
          cul: escapeHtml(e.majorityCultureName),
          drv
        }
      );
    }

    if (this.activeLens === "legitimacy" && this.lastLegitimacy) {
      const key = this.lastLegitimacy.cellKey(cellId);
      const e = key ? this.lastLegitimacy.regions.get(key) : undefined;
      if (!e) return undefined;
      const over = e.overextended ? t("Overextended") : t("Within Cap");
      return t(
        "<b>{{name}}</b> ({{state}})<br/>Control: {{score}}/100 ({{label}}) · Admin: {{ratio}}× ({{over}}) · Tax Eff: {{tax}}%",
        {
          name: escapeHtml(e.name),
          state: escapeHtml(e.stateName),
          score: e.score,
          label: escapeHtml(e.label),
          ratio: rn(e.adminRatio, 2),
          over,
          tax: e.taxEfficiencyPct
        }
      );
    }

    if (this.activeLens === "faction" && this.lastFaction) {
      const key = this.lastFaction.cellKey(cellId);
      const e = key ? this.lastFaction.regions.get(key) : undefined;
      if (!e) return undefined;
      const unit = e.isParty ? t("seats") : t("clout");
      return `<b>${escapeHtml(e.stateName)}</b><br/>${escapeHtml(e.label)}: ${e.sharePct}% ${unit}<br/>${escapeHtml(e.secondaryNote)}`;
    }

    return undefined;
  }

  private renderChoropleth(): void {
    if (!this.activeLens) {
      findEl(FILL_GROUP_ID)?.remove();
      this.lastRegime = null;
      this.lastUnrest = null;
      this.lastLegitimacy = null;
      this.lastFaction = null;
      return;
    }

    const group = getOrCreateGroup(FILL_GROUP_ID, "borders", {
      mask: "url(#land)",
      style: "pointer-events: none; opacity: 0.78"
    });
    if (!group) return;

    this.lastRegime = null;
    this.lastUnrest = null;
    this.lastLegitimacy = null;
    this.lastFaction = null;

    if (this.activeLens === "regime") {
      const data = computeRegimeLens();
      this.lastRegime = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("pol-regime", isolines, idx => {
        const e = data.regions.get(idx);
        return e ? withAlpha(e.color, 0.76) : "#d9d4c7";
      });
      return;
    }

    if (this.activeLens === "unrest") {
      const data = computeUnrestLens();
      this.lastUnrest = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("pol-unrest", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "rgba(59,165,93,0.22)";
        const tVal = minmax(Math.max(e.unrest, e.separatism * 0.9) / 100, 0, 1);
        return withAlpha(UNREST_RAMP(tVal), 0.35 + tVal * 0.55);
      });
      return;
    }

    if (this.activeLens === "legitimacy") {
      const data = computeLegitimacyLens(this.legitimacyGranularity);
      this.lastLegitimacy = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("pol-legit", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        const tVal = minmax(e.score / 100, 0, 1);
        return withAlpha(LEGITIMACY_RAMP(tVal), 0.78);
      });
      return;
    }

    const data = computeFactionLens(this.factionMode);
    this.lastFaction = data;
    const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
    group.innerHTML = buildFillPaths("pol-faction", isolines, idx => {
      const e = data.regions.get(idx);
      return e ? withAlpha(e.color, 0.76) : "#d9d4c7";
    });
  }

  private renderLegend(): void {
    findEl(LEGEND_ID)?.remove();
    if (!this.isAnyActive()) return;

    const legend = document.createElement("aside");
    legend.id = LEGEND_ID;
    legend.className = "economic-lens-legend";
    if (EconomicLenses.isAnyActive()) legend.style.bottom = "8.8em";

    let sectionHtml = "";

    if (this.activeLens === "regime" && this.lastRegime) {
      const chips = this.lastRegime.legendItems
        .map(
          item =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.label)} (${item.count})</span>`
        )
        .join("");
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row"><span>${t("Government Regimes")}</span></div>
          <div class="ell-chips">${chips || `<span class="ell-muted">${t("No active states")}</span>`}</div>
        </div>
      `;
    } else if (this.activeLens === "unrest" && this.lastUnrest) {
      const { avgUnrest, maxUnrest, secessionRiskCount } = this.lastUnrest;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Stability & Unrest Heatmap")}</span>
            <span class="ell-muted">${t("Flashpoints")}: ${secessionRiskCount}</span>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #3ba55d, #b5cf5b, #e6b83a, #e07b28, #c92a2a);"></div>
          <div class="ell-scale">
            <span>0</span>
            <span>${t("Avg")}: ${avgUnrest}</span>
            <span>${t("Max")}: ${maxUnrest}</span>
          </div>
        </div>
      `;
    } else if (this.activeLens === "legitimacy" && this.lastLegitimacy) {
      const { granularity, avgScore, overextendedCount } = this.lastLegitimacy;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Legitimacy & Control")}</span>
            <div class="ell-pills">
              <button type="button" class="ell-pill ${granularity === "state" ? "active" : ""}" data-pll-gran="state">${t("State")}</button>
              <button type="button" class="ell-pill ${granularity === "province" ? "active" : ""}" data-pll-gran="province">${t("Province")}</button>
            </div>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #c92a2a, #e07b28, #e6b83a, #6ec07e, #1d7a74);"></div>
          <div class="ell-scale">
            <span>0</span>
            <span>${t("Avg")}: ${avgScore} · ${t("Overext")}: ${overextendedCount}</span>
            <span>100</span>
          </div>
        </div>
      `;
    } else if (this.activeLens === "faction" && this.lastFaction) {
      const mode = this.lastFaction.mode;
      const chips = this.lastFaction.legendItems
        .slice(0, 8)
        .map(
          item =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.label)} (${item.count})</span>`
        )
        .join("");
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Dominant Faction")}</span>
            <div class="ell-pills">
              <button type="button" class="ell-pill ${mode === "estates" ? "active" : ""}" data-pll-faction="estates">${t("Estates")}</button>
              <button type="button" class="ell-pill ${mode === "parties" ? "active" : ""}" data-pll-faction="parties">${t("Parties")}</button>
            </div>
          </div>
          <div class="ell-chips">${chips || `<span class="ell-muted">${t("No active states")}</span>`}</div>
        </div>
      `;
    }

    legend.innerHTML = /* html */ `
      <div class="ell-header">
        <strong>${t("Political Map Lens")}</strong>
        <button type="button" class="ell-close" id="politicalLensClose" title="${t("Close lens")}">×</button>
      </div>
      ${sectionHtml}
    `;

    legend.addEventListener("click", event => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
      if (!target) return;
      if (target.id === "politicalLensClose") return this.clear();
      if (target.dataset.pllGran) return this.setLegitimacyGranularity(target.dataset.pllGran as LegitimacyGranularity);
      if (target.dataset.pllFaction) return this.setFactionMode(target.dataset.pllFaction as FactionLensMode);
    });

    (findEl("optionsContainer") ?? document.body).append(legend);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export const PoliticalLenses = new PoliticalLensesModule();

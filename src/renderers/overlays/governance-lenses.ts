import { color, interpolateRgbBasis } from "d3";
import { LAW_CATEGORIES, LAW_CATEGORY_IDS } from "@/data/laws";
import {
  type AdminReachGranularity,
  type AdminReachLensData,
  type AutonomyLensData,
  computeAdminReachLens,
  computeAutonomyLens,
  computeLegalLandscapeLens,
  computeMacroRegionsLens,
  type GovernanceLensId,
  type LegalLandscapeLensData,
  type LegalLensFocus,
  type MacroRegionsLensData
} from "@/model/political/governance-lenses-data";
import { buildFillPaths } from "@/renderers/isoline-fills";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import { t } from "@/utils/i18n";
import { findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { getIsolines } from "@/utils/path-utils";
import { escapeHtml } from "@/utils/string-utils";

export type { AdminReachGranularity, GovernanceLensId, LegalLensFocus } from "@/model/political/governance-lenses-data";

const FILL_GROUP_ID = "governanceLensFill";
const LEGEND_ID = "governanceLensLegend";

const AUTONOMY_RAMP = interpolateRgbBasis(["#1d7a74", "#6ec07e", "#e6b83a", "#e07b28", "#c92a2a"]);
const IDEOLOGY_RAMP = interpolateRgbBasis(["#9a3412", "#d97706", "#a1a1aa", "#2563eb", "#0d9488"]);
const ADMIN_REACH_RAMP = interpolateRgbBasis(["#c92a2a", "#e07b28", "#e6b83a", "#6ec07e", "#1d7a74"]);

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

class GovernanceLensesModule {
  revision = 0;
  private activeLens: GovernanceLensId | null = null;
  private legalFocus: LegalLensFocus = "ideology";
  private adminReachGranularity: AdminReachGranularity = "state";
  private listeners = new Set<() => void>();

  private lastAutonomy: AutonomyLensData | null = null;
  private lastMacroRegions: MacroRegionsLensData | null = null;
  private lastLegal: LegalLandscapeLensData | null = null;
  private lastAdminReach: AdminReachLensData | null = null;

  constructor() {
    EconomicLenses.subscribe(() => {
      if (EconomicLenses.getActiveChoropleth() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
    PoliticalLenses.subscribe(() => {
      if (PoliticalLenses.isAnyActive() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
    DiplomaticLenses.subscribe(() => {
      if (DiplomaticLenses.isAnyActive() && this.activeLens !== null) {
        this.clear();
      } else if (this.activeLens !== null) {
        this.renderLegend();
      }
    });
  }

  isOn(id: GovernanceLensId): boolean {
    return this.activeLens === id;
  }

  isAnyActive(): boolean {
    return this.activeLens !== null;
  }

  getActive(): GovernanceLensId | null {
    return this.activeLens;
  }

  getLegalFocus(): LegalLensFocus {
    return this.legalFocus;
  }

  setLegalFocus(focus: LegalLensFocus): void {
    if (this.legalFocus === focus) return;
    this.legalFocus = focus;
    if (this.activeLens === "legal") this.redraw();
    else this.emit();
  }

  getAdminReachGranularity(): AdminReachGranularity {
    return this.adminReachGranularity;
  }

  setAdminReachGranularity(mode: AdminReachGranularity): void {
    if (this.adminReachGranularity === mode) return;
    this.adminReachGranularity = mode;
    if (this.activeLens === "adminReach") this.redraw();
    else this.emit();
  }

  toggle(id: GovernanceLensId): void {
    this.set(id, !this.isOn(id));
  }

  set(id: GovernanceLensId, on: boolean): void {
    if (on) {
      if (this.activeLens === id) return;
      this.activeLens = id;
      const econActive = EconomicLenses.getActiveChoropleth();
      if (econActive) EconomicLenses.set(econActive, false);
      if (PoliticalLenses.isAnyActive()) PoliticalLenses.clear();
      if (DiplomaticLenses.isAnyActive()) DiplomaticLenses.clear();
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
    this.lastAutonomy = null;
    this.lastMacroRegions = null;
    this.lastLegal = null;
    this.lastAdminReach = null;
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
    if (this.activeLens === "autonomy" && this.lastAutonomy) {
      const key = this.lastAutonomy.cellKey(cellId);
      const e = key ? this.lastAutonomy.regions.get(key) : undefined;
      if (!e) return undefined;
      const charters = e.charterLabels.length
        ? `<br/>${t("Charters")}: ${e.charterLabels.map(l => escapeHtml(l)).join(", ")}`
        : "";
      const signedUnrest = e.unrestMod > 0 ? `+${e.unrestMod}` : String(e.unrestMod);
      return `<b>${escapeHtml(e.provinceName)}</b> (${escapeHtml(e.stateName)})<br/>${escapeHtml(e.statusLabel)} · ${t("Autonomy")}: <b>${e.autonomy}%</b> → ${e.targetAutonomy}%<br/>${t("Tax Retention")}: ${e.taxRetentionPct}% · ${t("Unrest")}: ${signedUnrest}${charters}`;
    }

    if (this.activeLens === "macroRegions" && this.lastMacroRegions) {
      const key = this.lastMacroRegions.cellKey(cellId);
      const e = key ? this.lastMacroRegions.regions.get(key) : undefined;
      if (!e) return undefined;
      const disloyalTag = e.disloyal ? ` <span style="color:#dc2626;font-weight:700">(${t("Disloyal")})</span>` : "";
      const capTag = e.isCapitalRegion ? ` · ${t("Crown Seat")}` : "";
      return `<b>${escapeHtml(e.regionName)}</b> (${escapeHtml(e.stateName)}${capTag})<br/>${escapeHtml(e.governorTitle)} ${escapeHtml(e.governorName)} (${escapeHtml(e.governorEstateLabel)}, ${t("Skill")} ${e.governorSkill}/5)<br/>${t("Loyalty")}: <b>${e.governorLoyalty}%</b>${disloyalTag} · ${t("Directive")}: ${escapeHtml(e.directiveLabel)}<br/>${t("Sprawl Relief")}: ${e.sprawlReliefPct}% · ${e.provinceCount} ${t("provinces")}`;
    }

    if (this.activeLens === "legal" && this.lastLegal) {
      const key = this.lastLegal.cellKey(cellId);
      const e = key ? this.lastLegal.regions.get(key) : undefined;
      if (!e) return undefined;
      const signedIdeology = e.ideologyScore > 0 ? `+${e.ideologyScore}` : String(e.ideologyScore);
      const billLine = e.activeBillLabel ? `<br/>${t("Active Bill")}: ${escapeHtml(e.activeBillLabel)}` : "";
      const demLine = e.demandCount ? ` · ${e.demandCount} ${t("demands")}` : "";
      if (this.lastLegal.focus === "ideology") {
        return `<b>${escapeHtml(e.stateName)}</b><br/>${t("Legal Alignment")}: <b>${escapeHtml(e.ideologyLabel)}</b> (${signedIdeology})${demLine}${billLine}`;
      }
      return `<b>${escapeHtml(e.stateName)}</b><br/>${escapeHtml(this.lastLegal.focusLabel)}: <b>${escapeHtml(e.lawLabel)}</b><br/>${t("Alignment")}: ${escapeHtml(e.ideologyLabel)} (${signedIdeology})${demLine}${billLine}`;
    }

    if (this.activeLens === "adminReach" && this.lastAdminReach) {
      const key = this.lastAdminReach.cellKey(cellId);
      const e = key ? this.lastAdminReach.regions.get(key) : undefined;
      if (!e) return undefined;
      const ratioPct = Math.round(e.ratio * 100);
      const provLine =
        this.lastAdminReach.granularity === "province"
          ? `${t("Effective Control")}: <b>${e.reachScore}%</b> (${t("Autonomy")}: ${e.autonomy ?? 0}%)${e.regionName ? ` · ${escapeHtml(e.regionName)}` : ""}<br/>`
          : "";
      const overTag = e.overextension > 0 ? ` · ${t("Overextension")}: ${e.overextension}%` : "";
      return `<b>${escapeHtml(e.name)}</b> (${escapeHtml(e.stateName)})<br/>${provLine}${t("Admin Ratio")}: <b>${ratioPct}%</b> (${e.capacity}/${e.sprawl})${overTag}<br/>${t("Sprawl Relief")}: ${e.sprawlSaved}% · ${t("Corruption")}: +${e.corruptionPenalty}%`;
    }

    return undefined;
  }

  private renderChoropleth(): void {
    if (!this.activeLens) {
      findEl(FILL_GROUP_ID)?.remove();
      this.lastAutonomy = null;
      this.lastMacroRegions = null;
      this.lastLegal = null;
      this.lastAdminReach = null;
      return;
    }

    const group = getOrCreateGroup(FILL_GROUP_ID, "borders", {
      mask: "url(#land)",
      style: "pointer-events: none; opacity: 0.78"
    });
    if (!group) return;

    this.lastAutonomy = null;
    this.lastMacroRegions = null;
    this.lastLegal = null;
    this.lastAdminReach = null;

    if (this.activeLens === "autonomy") {
      const data = computeAutonomyLens();
      this.lastAutonomy = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("gov-autonomy", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        const tVal = minmax(e.autonomy / 100, 0, 1);
        return withAlpha(AUTONOMY_RAMP(tVal), 0.76);
      });
      return;
    }

    if (this.activeLens === "macroRegions") {
      const data = computeMacroRegionsLens();
      this.lastMacroRegions = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("gov-regions", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        return withAlpha(e.color, e.disloyal ? 0.88 : 0.74);
      });
      return;
    }

    if (this.activeLens === "legal") {
      const data = computeLegalLandscapeLens(this.legalFocus);
      this.lastLegal = data;
      const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
      group.innerHTML = buildFillPaths("gov-legal", isolines, idx => {
        const e = data.regions.get(idx);
        if (!e) return "#d9d4c7";
        if (data.focus !== "ideology" && e.color) {
          return withAlpha(e.color, 0.78);
        }
        const tVal = minmax((e.ideologyScore + 100) / 200, 0, 1);
        return withAlpha(IDEOLOGY_RAMP(tVal), 0.78);
      });
      return;
    }

    const data = computeAdminReachLens(this.adminReachGranularity);
    this.lastAdminReach = data;
    const isolines = getIsolines(pack, data.cellKey, { fill: true, waterGap: true });
    group.innerHTML = buildFillPaths("gov-admin", isolines, idx => {
      const e = data.regions.get(idx);
      if (!e) return "#d9d4c7";
      const tVal = minmax(e.reachScore / 100, 0, 1);
      return withAlpha(ADMIN_REACH_RAMP(tVal), 0.76);
    });
  }

  private renderLegend(): void {
    findEl(LEGEND_ID)?.remove();
    if (!this.isAnyActive()) return;

    const legend = document.createElement("aside");
    legend.id = LEGEND_ID;
    legend.className = "economic-lens-legend";

    let sectionHtml = "";

    if (this.activeLens === "autonomy" && this.lastAutonomy) {
      const { avgAutonomy, highAutonomyCount, charteredCount } = this.lastAutonomy;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Local Autonomy")}</span>
            <span class="ell-muted">${t("Avg")}: ${avgAutonomy}% · ${t("High")}: ${highAutonomyCount} · ${t("Charters")}: ${charteredCount}</span>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #1d7a74, #6ec07e, #e6b83a, #e07b28, #c92a2a);"></div>
          <div class="ell-scale">
            <span>0% (${t("Direct")})</span>
            <span>50%</span>
            <span>100% (${t("Home Rule")})</span>
          </div>
        </div>
      `;
    } else if (this.activeLens === "macroRegions" && this.lastMacroRegions) {
      const { regionCount, disloyalCount, legendItems } = this.lastMacroRegions;
      const chips = legendItems
        .map(
          item =>
            `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.label)} (${item.count})</span>`
        )
        .join("");
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Macro-Regions & Viceroyalties")}</span>
            <span class="ell-muted">${regionCount} ${t("regions")} · ${t("Disloyal")}: ${disloyalCount}</span>
          </div>
          <div class="ell-chips">${chips || `<span class="ell-muted">${t("No active regions")}</span>`}</div>
        </div>
      `;
    } else if (this.activeLens === "legal" && this.lastLegal) {
      const catOpts = LAW_CATEGORY_IDS.map(
        id =>
          `<option value="${id}"${this.lastLegal!.focus === id ? " selected" : ""}>${escapeHtml(LAW_CATEGORIES[id].label)}</option>`
      ).join("");
      const bodyHtml =
        this.lastLegal.focus === "ideology"
          ? /* html */ `
            <div class="ell-ramp" style="background: linear-gradient(90deg, #9a3412, #d97706, #a1a1aa, #2563eb, #0d9488);"></div>
            <div class="ell-scale">
              <span>${t("Traditional")}</span>
              <span>${t("Mixed")}</span>
              <span>${t("Progressive")}</span>
            </div>
          `
          : `<div class="ell-chips">${this.lastLegal.legendItems
              .map(
                item =>
                  `<span class="ell-chip"><span class="ell-dot" style="background:${escapeHtml(item.color)}"></span>${escapeHtml(item.shortLabel)} (${item.count})</span>`
              )
              .join("")}</div>`;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("World Legal Landscape")}</span>
            <select data-gov-legal-focus style="max-width:12.5em;font-size:0.9em">
              <option value="ideology"${this.lastLegal.focus === "ideology" ? " selected" : ""}>${t("All: Legal Ideology Spectrum")}</option>
              ${catOpts}
            </select>
          </div>
          ${bodyHtml}
        </div>
      `;
    } else if (this.activeLens === "adminReach" && this.lastAdminReach) {
      const { granularity, overextendedStateCount, totalSprawlSaved } = this.lastAdminReach;
      sectionHtml = /* html */ `
        <div class="ell-section">
          <div class="ell-title-row">
            <span>${t("Administrative Reach")}</span>
            <span class="ell-inline-group">
              <button type="button" data-gov-admin-gran="state" class="${granularity === "state" ? "active" : ""}">${t("By State")}</button>
              <button type="button" data-gov-admin-gran="province" class="${granularity === "province" ? "active" : ""}">${t("By Province")}</button>
            </span>
          </div>
          <div class="ell-ramp" style="background: linear-gradient(90deg, #c92a2a, #e07b28, #e6b83a, #6ec07e, #1d7a74);"></div>
          <div class="ell-scale">
            <span>${t("Overextended")} (${overextendedStateCount})</span>
            <span>${t("Sprawl Relief")}: ${totalSprawlSaved}%</span>
            <span>${t("Full Reach")}</span>
          </div>
        </div>
      `;
    }

    legend.innerHTML = /* html */ `
      <div class="ell-header">
        <strong>${t("Governance Map Lens")}</strong>
        <button type="button" class="ell-close" id="governanceLensClose" title="${t("Close lens")}">×</button>
      </div>
      ${sectionHtml}
    `;

    legend.addEventListener("click", event => {
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("button");
      if (!target) return;
      if (target.id === "governanceLensClose") this.clear();
      else if (target.dataset.govAdminGran) {
        this.setAdminReachGranularity(target.dataset.govAdminGran as AdminReachGranularity);
      }
    });
    legend.addEventListener("change", event => {
      const target = event.target as HTMLSelectElement | null;
      if (target?.hasAttribute("data-gov-legal-focus")) {
        this.setLegalFocus((target.value as LegalLensFocus) || "ideology");
      }
    });

    (findEl("optionsContainer") ?? document.body).append(legend);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export const GovernanceLenses = new GovernanceLensesModule();

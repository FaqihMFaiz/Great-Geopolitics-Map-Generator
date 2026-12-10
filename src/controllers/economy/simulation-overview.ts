import { Controllers } from "@/controllers";
import { Accounts } from "@/model/economy/accounts";
import { ECONOMIC_SHOCK_TYPES, EconomicShocks, SHOCK_CATALOG } from "@/model/economy/economic-shocks";
import { Markets } from "@/model/economy/markets-generator";
import { ANNUAL_GDP_DAYS, EconomySimulation, type SimulationStepResult } from "@/model/economy/simulation";
import { Diplomacy } from "@/model/political/diplomacy";
import { Politics } from "@/model/political/politics";
import type { State } from "@/model/political/states-generator";
import { formatPrice } from "@/model/units";
import { Layers } from "@/renderers/layers";
import { DiplomaticLenses } from "@/renderers/overlays/diplomatic-lenses";
import { EconomicLenses } from "@/renderers/overlays/economic-lenses";
import { GovernanceLenses } from "@/renderers/overlays/governance-lenses";
import { PoliticalLenses } from "@/renderers/overlays/political-lenses";
import type { EconomicShockType } from "@/types/economy";
import { Dialog } from "@/ui/dialog/dialog";
import { refreshEditors } from "@/ui/dialog/dialog-helpers";
import { runSimulationWithProgress } from "@/ui/sim-progress";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn, si } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type SimulationOverviewTab = "fiscal" | "shocks" | "trends";

const dialogId = "economySimulation";

const STYLE = /* css */ `
  #${dialogId} { display: flex; flex-direction: column; gap: 0.45em; width: 100%; max-width: 100%; min-width: 0; overflow: hidden !important; box-sizing: border-box; padding: 0.55em 0.75em; }
  #${dialogId} * { box-sizing: border-box; }
  #${dialogId} > div { width: 100%; max-width: 100%; min-width: 0; }
  #${dialogId} .es-bar { flex: 0 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding: 0.4em 0.55em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .es-bar button { font-size: 0.9em; padding: 0.24em 0.52em; }
  #${dialogId} .es-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3em; min-width: 0; }
  #${dialogId} .es-toggle { display: inline-flex; align-items: center; padding: 0.16em 0.5em; border: 1px solid var(--ui-border, #bbb); border-radius: 4px; background: var(--ui-input-bg, rgba(255,255,255,0.75)); font-size: 0.88em; margin-left: 0.25em; }
  #${dialogId} .es-toggle .checkbox-label { display: inline-flex; align-items: center; gap: 0.25em; }
  #${dialogId} .es-tabs { flex: 0 0 auto; display: flex; flex-wrap: wrap; gap: 0.25em; border-bottom: 2px solid var(--header); padding-bottom: 0.3em; }
  #${dialogId} .es-tab { padding: 0.3em 0.7em; border-radius: 5px 5px 0 0; cursor: pointer; font-weight: 600; font-size: 0.9em; }
  #${dialogId} .es-tab.active { background: var(--header); color: var(--header-color, #fff); border-color: var(--header); font-weight: 600; }
  #${dialogId} .es-body { flex: 1 1 auto; min-height: 0; max-height: min(64vh, calc(100vh - 175px)); overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column; gap: 0.55em; padding-right: 4px; scrollbar-width: thin; }
  #${dialogId} .es-body::-webkit-scrollbar, #${dialogId} .es-table-wrap::-webkit-scrollbar { width: 6px; height: 6px; background-color: transparent; }
  #${dialogId} .es-body::-webkit-scrollbar-thumb, #${dialogId} .es-table-wrap::-webkit-scrollbar-thumb { background-color: #aaa; border-radius: 6px; }
  #${dialogId} .es-body::-webkit-scrollbar-thumb:hover, #${dialogId} .es-table-wrap::-webkit-scrollbar-thumb:hover { background: #666; }
  #${dialogId} .es-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 5px; padding: 0.5em 0.6em; background: var(--ui-surface-elevated, transparent); min-width: 0; max-width: 100%; }
  #${dialogId} .es-panel-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; padding-bottom: 0.4em; }
  #${dialogId} .es-hubs { display: flex; flex-wrap: wrap; gap: 0.3em; margin-top: 0.35em; min-width: 0; max-width: 100%; }
  #${dialogId} .es-table-wrap { width: 100%; max-width: 100%; max-height: min(44vh, 25em); overflow: auto; scrollbar-width: thin; margin-top: 0.3em; }
  #${dialogId} .es-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.86em; }
  #${dialogId} .es-table thead th { position: sticky; top: 0; z-index: 1; background: var(--ui-table-head, #eef1f5); color: var(--ui-text, inherit); white-space: nowrap; padding: 0.3em 0.38em; border-bottom: 1px solid var(--ui-notch-dark, #ccc); text-align: left; }
  #${dialogId} .es-table tbody td { padding: 0.26em 0.38em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); text-align: left; vertical-align: middle; }
  #${dialogId} .es-table tbody tr:nth-child(even) { background: var(--ui-table-zebra, rgba(15,23,42,0.022)); }
  #${dialogId} .es-table tbody tr:hover { background: var(--ui-hover, rgba(128,128,128,0.1)); }
  #${dialogId} .es-table th.right, #${dialogId} .es-table td.right { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  #${dialogId} .es-ellipsis { max-width: 10.5em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #${dialogId} .es-link { background: none; border: none; padding: 0; font: inherit; color: inherit; cursor: pointer; text-decoration: underline dotted; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
  #${dialogId} .es-mint-btn { padding: 0.08em 0.35em; font-size: 0.92em; }
  #${dialogId} .es-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.25em; flex-shrink: 0; vertical-align: middle; }
  #${dialogId} .es-badge { display: inline-flex; align-items: center; gap: 0.25em; padding: 0.1em 0.45em; border-radius: 4px; font-size: 0.83em; background: var(--ui-surface-subtle, #eaeaea); max-width: 100%; flex-wrap: wrap; line-height: 1.3; }
  #${dialogId} .es-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .es-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .es-sparks { display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: 0.5em; }
  #${dialogId} .es-spark-card { border: 1px solid var(--ui-border, #d5d5d5); border-radius: 4px; padding: 0.45em 0.55em; }
  #${dialogId} .es-spark-head { display: flex; justify-content: space-between; font-size: 0.86em; margin-bottom: 0.25em; }
  #${dialogId} svg.es-spark { width: 100%; height: 38px; display: block; }
  #${dialogId} .es-muted { color: var(--ui-text-muted, #666); font-style: italic; }
  #${dialogId} .es-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.5em; }
  #${dialogId} .es-field { display: flex; flex-direction: column; gap: 0.2em; font-size: 0.88em; max-width: 100%; }
  #${dialogId} .es-field select { max-width: 16em; }
`;

let activeTab: SimulationOverviewTab = "fiscal";
let lastRenderedTab: SimulationOverviewTab | null = null;
let focusStateId = 0;

function open(stateId = 0, tab: SimulationOverviewTab = "fiscal"): void {
  activeTab = tab;
  lastRenderedTab = null;
  focusStateId = stateId;

  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Bar" class="es-bar"></div><div id="${dialogId}Tabs" class="es-tabs"></div><div id="${dialogId}Body" class="es-body"></div></div>`
  );
  bindEvents();
  render();

  Dialog.open(dialogId, {
    title: t("Multi-Cycle Economy Simulation & World Shocks"),
    width: "min(62em, calc(100vw - 32px))",
    minWidth: 420,
    maxWidth: Math.max(420, window.innerWidth - 20),
    maxHeight: Math.max(400, window.innerHeight - 36),
    resizable: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: () => Dialog.destroy(dialogId)
  });
}

function redrawEconomyLayers(): void {
  const active = (["goods", "trade", "routes", "markets"] as const).filter(id => Layers.isOn(id));
  if (active.length) Layers.draw(...active);
  EconomicLenses.redraw();
  PoliticalLenses.redraw();
  DiplomaticLenses.redraw();
  GovernanceLenses.redraw();
}

function afterStep(res: SimulationStepResult): void {
  redrawEconomyLayers();
  const extraLayers: ("states" | "borders" | "provinces" | "labels" | "burgIcons" | "emblems" | "military")[] = [];
  if (res.secessions?.length || res.integratedSubjects) {
    extraLayers.push("states", "borders", "provinces", "labels", "burgIcons", "emblems");
  }
  if (res.recruitedTroops) extraLayers.push("military");
  const polLayers = extraLayers.filter(id => Layers.isOn(id));
  if (polLayers.length) {
    try {
      Layers.draw(...polLayers);
    } catch {
      // headless guard
    }
  }
  refreshEditors();
  const msg = t("Simulated {{cycles}} cycles ({{months}} mo)", {
    cycles: res.cyclesRun,
    months: res.monthsAdvanced
  });
  const extras = [
    res.spawnedShocks.length ? t("{{n}} shock(s)", { n: res.spawnedShocks.length }) : "",
    res.defaults.length ? t("{{n}} default(s)", { n: res.defaults.length }) : "",
    res.restructurings?.length ? t("{{n}} restructured", { n: res.restructurings.length }) : "",
    res.repudiations?.length ? t("{{n}} debt repudiated", { n: res.repudiations.length }) : "",
    res.unlockedDeposits ? t("{{n}} deposit(s) unlocked", { n: res.unlockedDeposits }) : "",
    res.prospectedDeposits ? t("{{n}} deposit(s) prospected", { n: res.prospectedDeposits }) : "",
    res.expandedProvinces ? t("{{n}} province(s) expanded", { n: res.expandedProvinces }) : "",
    res.recruitedTroops ? t("{{n}} troops recruited", { n: si(res.recruitedTroops) }) : "",
    res.integratedSubjects ? t("{{n}} subject(s) integrated", { n: res.integratedSubjects }) : "",
    res.politicalCrises?.length ? t("{{n}} political crisis", { n: res.politicalCrises.length }) : "",
    res.secessions?.length ? t("{{n}} breakaway secession", { n: res.secessions.length }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  tip(extras ? `${msg} · ${extras}` : msg, false, res.defaults.length ? "warn" : "success", 3500);
}

function populateTargetOptions(): void {
  const typeSelect = findEl<HTMLSelectElement>("esShockType");
  const targetSelect = findEl<HTMLSelectElement>("esShockTarget");
  if (!typeSelect || !targetSelect) return;

  const type = typeSelect.value as EconomicShockType;
  let optionsHtml = "";

  if (type === "harvestBlight" || type === "bumperHarvest") {
    const biomes = (pack.biomes ?? []).filter((b): b is NonNullable<typeof b> => Boolean(b?.i));
    optionsHtml =
      `<option value="">${t("All biomes")}</option>` +
      biomes.map(b => `<option value="biome:${b.i}">${escapeHtml(b.name)}</option>`).join("");
  } else if (type === "mineralRush") {
    const rawGoods = (options.map.goods ?? []).filter(g => (g.deposits?.[1] ?? 0) > 0 || g.distribution);
    optionsHtml =
      `<option value="">${t("All deposits")}</option>` +
      rawGoods.map(g => `<option value="good:${g.i}">${escapeHtml(g.name)}</option>`).join("");
  } else if (type === "maritimePiracy") {
    const oceans = (pack.features ?? []).filter(ft => ft && ft.type === "ocean");
    optionsHtml =
      `<option value="">${t("All ocean waters")}</option>` +
      oceans
        .map(ft => `<option value="water:${ft.i}">${t("Sea Zone")} #${ft.i} (${ft.cells} ${t("cells")})</option>`)
        .join("");
  } else if (type === "tradeFair") {
    const markets = (pack.markets ?? []).filter(m => m?.i);
    optionsHtml =
      `<option value="">${t("All markets")}</option>` +
      markets.map(m => `<option value="market:${m.i}">${escapeHtml(Markets.getName(m))}</option>`).join("");
  } else {
    const states = (pack.states ?? []).filter(s => s?.i && !s.removed);
    optionsHtml =
      `<option value="">${t("All states")}</option>` +
      states
        .map(
          s => `<option value="state:${s.i}" ${s.i === focusStateId ? "selected" : ""}>${escapeHtml(s.name)}</option>`
        )
        .join("");
  }
  targetSelect.innerHTML = optionsHtml;

  const meta = SHOCK_CATALOG[type];
  const durInput = findEl<HTMLInputElement>("esShockDuration");
  const sevInput = findEl<HTMLInputElement>("esShockSeverity");
  if (durInput) durInput.value = String(meta.defaultDuration);
  if (sevInput) sevInput.value = String(Math.round(meta.defaultSeverity * 100));
}

function triggerManualShock(): void {
  const type = ensureEl<HTMLSelectElement>("esShockType").value as EconomicShockType;
  const targetVal = ensureEl<HTMLSelectElement>("esShockTarget").value;
  const severity = minmax((ensureEl<HTMLInputElement>("esShockSeverity").valueAsNumber || 60) / 100, 0.1, 1);
  const remainingCycles = Math.max(1, Math.round(ensureEl<HTMLInputElement>("esShockDuration").valueAsNumber || 6));

  const meta = SHOCK_CATALOG[type];
  const [kind, idStr] = targetVal ? targetVal.split(":") : ["", ""];
  const numId = idStr ? Number(idStr) : undefined;

  let targetName = t("Global");
  const extra: Partial<Parameters<typeof EconomicShocks.add>[0]> = {};
  if (kind === "biome" && numId !== undefined) {
    extra.biomeId = numId;
    targetName = pack.biomes?.[numId]?.name ?? `#${numId}`;
  } else if (kind === "good" && numId) {
    extra.goodId = numId;
    targetName = options.map.goods?.find(g => g.i === numId)?.name ?? `#${numId}`;
  } else if (kind === "water" && numId) {
    extra.waterFeatureId = numId;
    targetName = `${t("Sea Zone")} #${numId}`;
  } else if (kind === "market" && numId) {
    extra.marketId = numId;
    const market = Markets.get(numId);
    targetName = market ? Markets.getName(market) : `#${numId}`;
    extra.stateId = market ? Markets.getState(market) || undefined : undefined;
  } else if (kind === "state" && numId) {
    extra.stateId = numId;
    targetName = pack.states?.[numId]?.name ?? `#${numId}`;
  }

  EconomicShocks.add({
    type,
    label: `${meta.label()}: ${targetName}`,
    severity,
    remainingCycles,
    ...extra
  });
  refreshEditors();
  render();
}

function bindEvents(): void {
  const root = ensureEl(dialogId);

  root.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const tabBtn = target.closest<HTMLElement>("[data-es-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.esTab as SimulationOverviewTab;
      render();
      return;
    }

    const actionEl = target.closest<HTMLElement>("[data-es-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.esAction;

    if (action === "refresh") {
      render();
      return;
    }
    if (action === "simMonth") {
      void runSimulationWithProgress("month", res => {
        afterStep(res);
        render();
      });
      return;
    }
    if (action === "simYear") {
      void runSimulationWithProgress("year", res => {
        afterStep(res);
        render();
      });
      return;
    }
    if (action === "simFiveYears") {
      void runSimulationWithProgress("fiveYears", res => {
        afterStep(res);
        render();
      });
      return;
    }
    if (action === "resetSim") {
      EconomySimulation.resetHistory();
      redrawEconomyLayers();
      refreshEditors();
      render();
      tip(t("Simulation reserves, debt, and shocks reset"), false, "success", 2500);
      return;
    }
    if (action === "triggerShock") {
      triggerManualShock();
      return;
    }
    if (action === "removeShock" && actionEl.dataset.id) {
      EconomicShocks.remove(actionEl.dataset.id);
      refreshEditors();
      render();
      return;
    }
    if (action === "clearShocks") {
      EconomicShocks.clear();
      refreshEditors();
      render();
      return;
    }
    if (action === "openLedger") {
      void Controllers.EconomicLedger.open();
      return;
    }
    if (action === "inspectState" && actionEl.dataset.state) {
      void Controllers.StateOverview.open(+actionEl.dataset.state, "economic");
      return;
    }
    if (action === "editBudget" && actionEl.dataset.state) {
      void Controllers.StateBudgetEditor.open(+actionEl.dataset.state, () => {
        refreshEditors();
        render();
      });
    }
  });

  root.addEventListener("change", event => {
    const target = event.target as HTMLElement;
    if (target.id === "esAutoShocks") {
      EconomySimulation.setAutoShocks((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "esAllowSecessions") {
      Politics.setAllowSecessions((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "esAllowAiWars") {
      Diplomacy.setAllowAiWars((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "esAllowBorderChanges") {
      Diplomacy.setAllowBorderChanges((target as HTMLInputElement).checked);
      return;
    }
    if (target.id === "esShockType") {
      populateTargetOptions();
    }
  });
}

function render(): void {
  const bar = ensureEl(`${dialogId}Bar`);
  const tabs = ensureEl(`${dialogId}Tabs`);
  const body = ensureEl(`${dialogId}Body`);
  const prevScroll = lastRenderedTab === activeTab ? body.scrollTop : 0;

  const { cycle, months } = EconomySimulation.getClock();
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  const autoChecked = EconomySimulation.isAutoShocks() ? "checked" : "";

  bar.innerHTML = `
    <div class="es-group">
      <b>${t("Cycle")} #${cycle}</b>
      <span class="es-badge accent">${t("{{y}}y {{m}}m elapsed", { y: years, m: remMonths })}</span>
      <span class="es-toggle">
        <input id="esAutoShocks" type="checkbox" class="checkbox" ${autoChecked}/>
        <label for="esAutoShocks" class="checkbox-label">${t("Auto-roll Shocks")}</label>
      </span>
      <span class="es-toggle" data-tip="${t("Allow provincial separatism at 100% to spawn independent breakaway states")}">
        <input id="esAllowSecessions" type="checkbox" class="checkbox" ${Politics.isAllowSecessions() ? "checked" : ""}/>
        <label for="esAllowSecessions" class="checkbox-label">${t("Allow Secessions")}</label>
      </span>
      <span class="es-toggle" data-tip="${t("Allow AI realms to declare wars and spark crises during simulation ticks")}">
        <input id="esAllowAiWars" type="checkbox" class="checkbox" ${(Diplomacy.isAllowAiWars?.() ?? true) ? "checked" : ""}/>
        <label for="esAllowAiWars" class="checkbox-label">${t("Allow AI Wars")}</label>
      </span>
      <span class="es-toggle" data-tip="${t("Allow victorious peace treaties to transfer occupied provinces across borders")}">
        <input id="esAllowBorderChanges" type="checkbox" class="checkbox" ${(Diplomacy.isAllowBorderChanges?.() ?? true) ? "checked" : ""}/>
        <label for="esAllowBorderChanges" class="checkbox-label">${t("Allow Border Changes")}</label>
      </span>
    </div>
    <div class="es-group">
      <button type="button" data-es-action="simMonth" data-tip="${t("Advance economy by 1 month")}">${t("Simulate Month")}</button>
      <button type="button" data-es-action="simYear" data-tip="${t("Advance 4 quarterly cycles (1 year)")}">${t("Simulate Year")}</button>
      <button type="button" data-es-action="simFiveYears" data-tip="${t("Advance 10 semi-annual cycles (5 years)")}">${t("Simulate 5 Years")}</button>
      <button type="button" data-es-action="resetSim" class="icon-arrows-cw" data-tip="${t("Clear simulation clock, reserves, debt, inflation, history, and shocks")}">${t("Reset")}</button>
      <button type="button" data-es-action="openLedger" data-tip="${t("Open Global Economic Ledger")}">${t("Ledger")}</button>
      <button type="button" id="economySimulationRefresh" class="icon-cw" data-es-action="refresh" data-tip="${t("Refresh")}"></button>
    </div>`;

  const shocksCount = EconomicShocks.getActive().length;
  tabs.innerHTML = `
    <button type="button" class="es-tab ${activeTab === "fiscal" ? "active" : ""}" data-es-tab="fiscal">${t("Fiscal & Banking Hubs")}</button>
    <button type="button" class="es-tab ${activeTab === "shocks" ? "active" : ""}" data-es-tab="shocks">${t("Economic Shocks")} (${shocksCount})</button>
    <button type="button" class="es-tab ${activeTab === "trends" ? "active" : ""}" data-es-tab="trends">${t("World Trends")}</button>`;

  let content = "";
  if (activeTab === "fiscal") content = renderFiscalTab();
  else if (activeTab === "shocks") content = renderShocksTab();
  else content = renderTrendsTab();

  body.innerHTML = content;
  body.scrollTop = prevScroll;
  lastRenderedTab = activeTab;
  if (activeTab === "shocks") populateTargetOptions();
}

const fmtCoin = (value: number): string => formatPrice(rn(value, Math.abs(value) >= 100 ? 0 : 1));

function renderFiscalTab(): string {
  const hubs = EconomySimulation.getBankingHubs().slice(0, 6);
  const hubsHtml = hubs.length
    ? `<div class="es-hubs">${hubs
        .map(h => {
          const interest = h.interestEarned > 0 ? ` (+${fmtCoin(h.interestEarned)})` : "";
          const tipText = `${escapeHtml(h.stateName)} · ${t("Score")} ${h.score} · ${t("Liquidity")} ${rn(h.bankingLiquidity, 1)}`;
          return `<span class="es-badge accent" data-tip="${tipText}"><i class="es-swatch" style="background: ${escapeHtml(h.color)}"></i><b>${escapeHtml(h.stateName)}</b> · ${h.score} · ${fmtCoin(h.bankingLiquidity)}${interest}</span>`;
        })
        .join("")}</div>`
    : `<div class="es-muted" style="margin-top: 0.25em">${t("Run a cycle or build market liquidity with low corruption to establish Banking Hubs")}</div>`;

  const states = (pack.states ?? []).filter((s): s is State => Boolean(s?.i && !s.removed && s.form !== "Anarchy"));
  const rows = states
    .map(s => {
      const gdp = Accounts.ofState(s.i)?.product || 0;
      const annualGdp = Math.max(gdp * ANNUAL_GDP_DAYS, 10);
      const reserve = s.economy.treasuryReserve || 0;
      const debt = s.economy.debt || 0;
      const ratioPct = rn((debt / annualGdp) * 100, 1);
      const ratePct = rn(
        (s.economy.interestRate ?? EconomySimulation.computeBorrowingRate(s.i, debt / annualGdp)) * 100,
        1
      );
      const inflPct = rn((s.economy.inflation || 0) * 100, 1);
      const mintPct = Math.round((s.economy.mintingRate || 0) * 100);
      const lender =
        debt > 0
          ? s.economy.lenderStateId
            ? pack.states?.[s.economy.lenderStateId]?.name || t("Foreign Hub")
            : t("Domestic Guilds")
          : "—";
      const statusBadge = s.economy.fiscalCrisis
        ? `<span class="es-badge warn">${t("Default / Crisis")}</span>`
        : debt > 0
          ? `<span class="es-badge">${t("Indebted")}</span>`
          : `<span class="es-badge accent">${t("Solvent")}</span>`;

      return `<tr>
        <td class="es-ellipsis" title="${escapeHtml(s.name)}"><span class="es-swatch" style="background: ${escapeHtml(s.color || "#ccc")}"></span><button type="button" class="unstyled es-link" data-es-action="inspectState" data-state="${s.i}">${escapeHtml(s.name)}</button></td>
        <td class="right">${fmtCoin(gdp)}</td>
        <td class="right positive">${fmtCoin(reserve)}</td>
        <td class="right ${debt > 0 ? "negative" : ""}">${fmtCoin(debt)}</td>
        <td class="right">${ratioPct}%</td>
        <td class="right">${ratePct}%</td>
        <td class="right ${inflPct >= 10 ? "negative" : ""}">${inflPct}%</td>
        <td class="right"><button type="button" class="es-mint-btn" data-es-action="editBudget" data-state="${s.i}" data-tip="${t("Edit Minting & Budget")}">${mintPct}%</button></td>
        <td class="es-ellipsis" title="${escapeHtml(lender)}">${escapeHtml(lender)}</td>
        <td>${statusBadge}</td>
      </tr>`;
    })
    .join("");

  return `
    <div class="es-panel">
      <b>${t("Global Banking Hubs")}</b>
      ${hubsHtml}
    </div>
    <div class="es-panel">
      <div class="es-table-wrap">
        <table class="es-table">
          <thead><tr>
            <th>${t("State")}</th>
            <th class="right">${t("Daily GDP")}</th>
            <th class="right">${t("Reserve")}</th>
            <th class="right">${t("Debt")}</th>
            <th class="right">${t("Debt/GDP")}</th>
            <th class="right">${t("Rate")}</th>
            <th class="right">${t("Inflation")}</th>
            <th class="right">${t("Minting")}</th>
            <th>${t("Creditor")}</th>
            <th>${t("Status")}</th>
          </tr></thead>
          <tbody>${rows || `<tr><td colspan="10" class="es-muted">${t("No states available")}</td></tr>`}</tbody>
        </table>
      </div>
    </div>`;
}

function renderShocksTab(): string {
  const active = EconomicShocks.getActive();
  const activeRows = active
    .map(
      s => `<tr>
        <td>${SHOCK_CATALOG[s.type]?.icon || ""} <b>${escapeHtml(s.label)}</b></td>
        <td class="right">${rn(s.severity * 100)}%</td>
        <td class="right">${s.remainingCycles} ${t("mo")}</td>
        <td class="right"><button type="button" data-es-action="removeShock" data-id="${escapeHtml(s.id)}">${t("End")}</button></td>
      </tr>`
    )
    .join("");

  const typeOpts = ECONOMIC_SHOCK_TYPES.map(
    type => `<option value="${type}">${SHOCK_CATALOG[type].icon} ${escapeHtml(SHOCK_CATALOG[type].label())}</option>`
  ).join("");

  const logRows = EconomicShocks.getLog()
    .slice(0, 12)
    .map(
      entry =>
        `<div style="font-size: 0.87em; padding: 0.12em 0"><b>#${entry.cycle}</b> ${SHOCK_CATALOG[entry.type]?.icon || ""} ${escapeHtml(entry.label)} <span class="es-muted">(${escapeHtml(entry.detail)})</span></div>`
    )
    .join("");

  return `
    <div class="es-panel">
      <div class="es-panel-head">
        <b>${t("Trigger Economic Shock")}</b>
        ${active.length ? `<button type="button" data-es-action="clearShocks">${t("Clear All Shocks")}</button>` : ""}
      </div>
      <div class="es-form">
        <label class="es-field"><span>${t("Event Type")}</span><select id="esShockType">${typeOpts}</select></label>
        <label class="es-field"><span>${t("Target")}</span><select id="esShockTarget"></select></label>
        <label class="es-field"><span>${t("Severity %")}</span><input id="esShockSeverity" type="number" min="10" max="100" step="5" value="65" style="width: 4.5em"/></label>
        <label class="es-field"><span>${t("Months")}</span><input id="esShockDuration" type="number" min="1" max="36" step="1" value="6" style="width: 4.5em"/></label>
        <button type="button" data-es-action="triggerShock">${t("Trigger Shock")}</button>
      </div>
    </div>
    <div class="es-panel">
      <b>${t("Active World Shocks")}</b>
      <div class="es-table-wrap">
        <table class="es-table">
          <thead><tr><th>${t("Event")}</th><th class="right">${t("Severity")}</th><th class="right">${t("Remaining")}</th><th class="right"></th></tr></thead>
          <tbody>${activeRows || `<tr><td colspan="4" class="es-muted">${t("No active economic shocks")}</td></tr>`}</tbody>
        </table>
      </div>
    </div>
    <div class="es-panel">
      <b>${t("Recent Event Log")}</b>
      <div style="margin-top: 0.3em">${logRows || `<span class="es-muted">${t("No events recorded yet")}</span>`}</div>
    </div>`;
}

export function buildSparklineSvg(values: number[], stroke: string): string {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * 136 + 2 : 70;
      const y = 30 - ((v - min) / span) * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return `<svg class="es-spark so-sparkline" viewBox="0 0 140 34" preserveAspectRatio="none"><polyline fill="none" stroke="${escapeHtml(stroke)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/></svg>`;
}

function renderTrendsTab(): string {
  const states = (pack.states ?? []).filter((s): s is State =>
    Boolean(s?.i && !s.removed && s.economy.history?.length)
  );
  if (!states.length) {
    return `<div class="es-panel"><span class="es-muted">${t("Run at least two simulation steps using Simulate Month/Year above to plot historical trend sparklines")}</span></div>`;
  }

  const byCycle = new Map<number, { gdp: number; debt: number; inflSum: number; prosSum: number; count: number }>();
  for (const s of states) {
    for (const snap of s.economy.history ?? []) {
      const row = byCycle.get(snap.cycle) ?? { gdp: 0, debt: 0, inflSum: 0, prosSum: 0, count: 0 };
      row.gdp += snap.gdp;
      row.debt += snap.debt;
      row.inflSum += snap.inflation * 100;
      row.prosSum += snap.prosperity;
      row.count++;
      byCycle.set(snap.cycle, row);
    }
  }
  const ordered = Array.from(byCycle.entries()).sort((a, b) => a[0] - b[0]);
  if (ordered.length < 2) {
    return `<div class="es-panel"><span class="es-muted">${t("Simulate one more step to plot multi-cycle trend lines")}</span></div>`;
  }

  const series = [
    { label: t("World Daily GDP"), vals: ordered.map(([, r]) => r.gdp), color: "#3d7a3d", fmt: (v: number) => si(v) },
    {
      label: t("Total Sovereign Debt"),
      vals: ordered.map(([, r]) => r.debt),
      color: "#b63b32",
      fmt: (v: number) => si(v)
    },
    {
      label: t("Avg Inflation %"),
      vals: ordered.map(([, r]) => r.inflSum / r.count),
      color: "#c97b36",
      fmt: (v: number) => `${rn(v, 1)}%`
    },
    {
      label: t("Avg Prosperity %"),
      vals: ordered.map(([, r]) => r.prosSum / r.count),
      color: "#4a7ac0",
      fmt: (v: number) => `${rn(v, 1)}%`
    }
  ];

  const cards = series
    .map(item => {
      const latest = item.vals[item.vals.length - 1];
      return `<div class="es-spark-card">
        <div class="es-spark-head"><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.fmt(latest))}</b></div>
        ${buildSparklineSvg(item.vals, item.color)}
      </div>`;
    })
    .join("");

  return `<div class="es-panel"><div class="es-sparks">${cards}</div></div>`;
}

export const EconomySimulationOverview = { open };

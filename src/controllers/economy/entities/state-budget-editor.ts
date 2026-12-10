import { sum } from "d3";
import { Controllers } from "@/controllers";
import {
  ECONOMIC_DOCTRINE_IDS,
  ECONOMIC_DOCTRINES,
  type EconomicDoctrineId,
  formatDoctrineEffects,
  getSubsidyBoost,
  getTotalSubsidyShare,
  isEconomicDoctrine,
  MAX_EXPORT_DUTY,
  MAX_LAND_TAX,
  MAX_SUBSIDY_SHARE,
  noSubsidies,
  type StateSubsidies,
  SUBSIDY_SECTORS,
  type SubsidySector
} from "@/data/economic-doctrines";
import { EXPENSES, type Expense } from "@/data/expenses";
import { EXPENSE_LABELS } from "@/data/id-labels";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { Goods } from "@/model/economy/goods-generator";
import { Infrastructure } from "@/model/economy/infrastructure";
import { type PolicyDraft, type PolicyProjection, projectStatePolicy } from "@/model/economy/policy-preview";
import { ANNUAL_GDP_DAYS, DAYS_PER_MONTH } from "@/model/economy/simulation";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import { MAX_TRANSIT_TOLL, TradeDiplomacy } from "@/model/economy/trade-diplomacy";
import { Military } from "@/model/political/military-generator";
import {
  MAX_MINTING_RATE,
  type State,
  type StateBudget,
  type StateFinance,
  States,
  type TariffRule
} from "@/model/political/states-generator";
import { formatPrice } from "@/model/units";
import { goodBadge } from "@/renderers/draw-goods";
import { getFileName } from "@/services/io/file-name";
import { downloadReportPdf, type PdfReportDocument } from "@/services/io/pdf";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import {
  bindEconomyWiki,
  budgetBackground,
  EconomyTerms,
  economyWikiButton,
  mountAdjustments,
  tone
} from "@/ui/economy-view";
import { tip } from "@/ui/tooltips";
import { downloadFile } from "@/utils/file-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

const STYLE = /* css */ `
  #statePolicyPreview { display: flex; flex-direction: column; gap: 0.32em; padding: 0.42em 0.55em; margin-bottom: 0.35em; border: 1px solid var(--ui-border, #ccc); border-radius: 5px; background: var(--ui-surface-elevated, rgba(0,0,0,0.02)); }
  #statePolicyPreview .sbp-head { display: flex; align-items: center; justify-content: space-between; gap: 0.4em; font-size: 0.88em; font-weight: 600; }
  #statePolicyPreview .sbp-actions { display: inline-flex; gap: 0.28em; }
  #statePolicyPreview .sbp-actions button { font-size: 0.9em; padding: 0.14em 0.45em; }
  #statePolicyPreview .sbp-badges { display: flex; flex-wrap: wrap; gap: 0.3em; }
  #statePolicyPreview .sbp-badge { display: inline-flex; align-items: center; gap: 0.25em; padding: 0.14em 0.48em; border-radius: 4px; font-size: 0.84em; font-variant-numeric: tabular-nums; border: 1px solid var(--ui-border, #ccc); background: var(--ui-input-bg, rgba(255,255,255,0.65)); }
  #statePolicyPreview .sbp-badge.pos { border-color: #2f7d44; background: rgba(47, 125, 68, 0.14); color: #1d5c2e; font-weight: 600; }
  #statePolicyPreview .sbp-badge.neg { border-color: #a62b2b; background: rgba(166, 43, 43, 0.14); color: #8c1f1f; font-weight: 600; }
  #statePolicyPreview .sbp-badge.flat { opacity: 0.78; }
  :root[data-theme="dark"] #statePolicyPreview .sbp-badge.pos { color: #8ee0a4; }
  :root[data-theme="dark"] #statePolicyPreview .sbp-badge.neg { color: #f59b9b; }
  #stateBudgetForm { width: auto; max-height: 60vh; overflow: auto; margin: 0.15em 0 0.4em }
  #stateBudgetForm table { width: 100%; border-collapse: collapse; table-layout: fixed }
  #stateBudgetForm td, #stateBudgetForm th { padding: 0.15em 0; vertical-align: middle; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
  #stateBudgetForm th { text-align: left; border-bottom: 1px solid var(--dark-solid); padding-top: 0.7em }
  #stateBudgetForm tbody:first-child th { padding-top: 0 }
  #stateBudgetForm th.actions, #stateBudgetForm td.amount { text-align: right }
  #stateBudgetForm td.amount { font-variant-numeric: tabular-nums }
  #stateBudgetForm td.amount input { width: 100%; text-align: right }
  #stateBudgetForm input[type="number"] { width: 4em; margin: 0 }
  #stateBudgetForm button { font-size: 0.9em; padding: 0 0.4em; }
  #stateBudgetForm button::before { margin-right: 0.2em; }
  #stateBudgetForm .muted { color: #666 }
  #stateBudgetForm tr.total td { font-weight: bold; border-top: 1px solid #ccc }
  #stateBudgetForm tr.minor td { color: #666; }
  #stateBudgetForm input.share[type="range"] { appearance: none; width: 100%; height: 0.7em; margin: 0; padding: 0; border: 0; border-radius: 2px; vertical-align: middle }
  #stateBudgetForm input.share[type="range"]::-webkit-slider-thumb { appearance: none; width: 0.6em; height: 1.2em; border-radius: 2px; background: var(--light-solid); border: 1px solid var(--dark-solid); cursor: pointer }
  #stateBudgetForm input.share[type="range"]::-moz-range-thumb { width: 0.5em; height: 1.1em; border-radius: 2px; background: var(--light-solid); border: 1px solid var(--dark-solid); cursor: pointer }
  #stateBudgetForm input.share[type="range"]::-moz-range-track { background: transparent }
  #stateBudgetForm input.subsidy[type="range"] { width: 100%; margin: 0; vertical-align: middle }
  #stateBudgetForm select { width: 100%; margin: 0 }
  #stateBudgetForm .scroll { max-height: 13em; overflow-y: auto }
  #stateBudgetForm .pick { width: 100%; text-align: left; overflow: hidden; text-overflow: ellipsis }
  #stateBudgetForm td.wrap { white-space: normal; font-size: 0.88em; line-height: 1.35; padding: 0.2em 0 0.35em }
`;

const SUBSIDY_LABELS: Record<SubsidySector, () => string> = {
  rural: () => t("Rural Subsidy"),
  craft: () => t("Craft Subsidy"),
  trade: () => t("Trade Subsidy")
};

const SUBSIDY_TIPS: Record<SubsidySector, () => string> = {
  rural: () => t("Share of collected taxes spent subsidizing rural estates and resource extraction"),
  craft: () => t("Share of collected taxes spent subsidizing urban workshops and manufacturing"),
  trade: () => t("Share of collected taxes spent subsidizing merchants, caravans, and market hubs")
};

const dialogId = "stateBudgetEditor";

let stateId = 0;
let onApplied: (() => void) | undefined;
let edit: {
  doctrine: EconomicDoctrineId | undefined;
  budget: StateBudget;
  subsidies: StateSubsidies;
  mintingRate: number;
  rules: TariffRule[];
  adjustments: StateFinance["adjustments"];
  collected: number; // the taxes collected in the last run, before adjustments
}; // what the form holds, read on Apply

/** Opens the state's budget; Apply sets the changes and offers the economy regeneration */
function open(id: number, onApply?: () => void): void {
  const state = pack.states[id];
  if (!id || !state || state.removed) return;
  stateId = id;
  onApplied = onApply;

  renderDialog();
  addListeners();
  render();

  Dialog.open(dialogId, {
    title: t("Budget: {{- state}}", { state: state.name }),
    width: "34em",
    position: { my: "center", at: "center", of: "svg" },
    footer: economyWikiButton("stateTaxesWiki"),
    buttons: [
      { label: t("Apply"), tip: t("Set the changes"), onClick: apply },
      { label: t("Close"), onClick: () => Dialog.close(dialogId) }
    ],
    onClose: cleanup
  });
  bindEconomyWiki("stateTaxesWiki");
}

function renderDialog(): void {
  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog"><style>${STYLE}</style><div id="statePolicyPreview"></div><div id="stateBudgetForm"></div></div>`
  );
}

function addListeners(): void {
  const form = ensureEl("stateBudgetForm");
  form.addEventListener("input", onInput);
  form.addEventListener("change", onChange);
  form.addEventListener("click", onClick);
  ensureEl("statePolicyPreview").addEventListener("click", event => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-sbp-export]");
    if (!btn) return;
    if (btn.dataset.sbpExport === "csv") exportPolicyCsv();
    else if (btn.dataset.sbpExport === "pdf") exportPolicyPdf();
  });
}

/** Fills the form from the state, dropping unapplied edits */
function render(): void {
  Dialog.close("tariffSelectorDialog"); // its rule is about to be replaced
  const state = pack.states[stateId];
  const taxes = Accounts.getBudget(stateId);
  edit = {
    doctrine: state.economy.doctrine,
    budget: { ...state.economy.budget },
    subsidies: { ...noSubsidies(), ...state.economy.subsidies },
    mintingRate: state.economy.mintingRate || 0,
    rules: copyRules(state.economy.tariffs),
    adjustments: [...state.economy.adjustments],
    collected:
      taxes.salesTax +
      taxes.exportDuties +
      taxes.tariffs +
      taxes.landTax +
      taxes.transitTolls +
      taxes.pollTax +
      taxes.marketFees
  };
  ensureEl("stateBudgetForm").innerHTML = renderForm(state);
  mountAdjustments(ensureEl("stateAdjustments"), edit.adjustments, EconomyTerms.adjustments(), adjustments => {
    edit.adjustments = adjustments;
    drawCollected();
    drawPolicyPreview();
  });
  drawDoctrine();
  drawCollected();
  drawBudget();
  drawRules();
  drawPolicyPreview();
}

function apply(): void {
  const state = pack.states[stateId];
  const read = (id: string) => ensureEl<HTMLInputElement>(id).valueAsNumber;
  const sales = minmax(read("stateSalesTax") / 100, 0, 1);
  const land = minmax(read("stateLandTax") / 100, 0, MAX_LAND_TAX);
  const exportDuty = minmax(read("stateExportDuty") / 100, 0, MAX_EXPORT_DUTY);
  const transitToll = minmax(read("stateTransitToll") / 100, 0, MAX_TRANSIT_TOLL);
  const poll = Math.max(0, read("statePollTax"));
  const fee = Math.max(0, read("stateMarketFee"));
  if (edit.doctrine) States.setDoctrine(stateId, edit.doctrine);
  States.setTaxes(
    stateId,
    Number.isFinite(sales) ? sales : state.economy.salesTax,
    Number.isFinite(poll) ? poll : state.economy.pollTax
  );
  if (Number.isFinite(land)) States.setLandTax(stateId, land);
  if (Number.isFinite(exportDuty)) States.setExportDuty(stateId, exportDuty);
  if (Number.isFinite(transitToll)) States.setTransitToll(stateId, transitToll);
  if (Number.isFinite(fee)) States.setMarketFee(stateId, fee);
  const { corruption, ...expenses } = edit.budget;
  States.setCorruption(stateId, corruption);
  States.setBudget(stateId, expenses);
  States.setSubsidies(stateId, edit.subsidies);
  States.setMintingRate(stateId, edit.mintingRate);
  States.setTariffs(stateId, edit.rules);
  States.setAdjustments(stateId, edit.adjustments);

  if (findEl("statesEditor")) void Controllers.StatesEditor.refresh();
  onApplied?.();
  render();
  App.openEconomyRegeneration(["production"]);
}

function cleanup(): void {
  Dialog.destroy("tariffSelectorDialog");
  Dialog.destroy(dialogId);
  stateId = 0;
  onApplied = undefined;
  edit = null!;
}

const amount = (value: number, tone = "", tipText = "", id = "") =>
  `<td ${id ? `id="${id}"` : ""} class="amount ${tone}" data-tip="${tipText}">${formatPrice(value)}</td>`;

/** The form's markup: revenue with adjustments, expenses and what they achieved, then tariffs */
function renderForm(state: State): string {
  const {
    salesTax,
    exportDuties,
    tariffs,
    landTax,
    transitTolls,
    pollTax,
    pollTaxOwed,
    marketFees,
    markets,
    corruption,
    subsidies
  } = Accounts.getBudget(state.i);
  const { budget, doctrine } = state.economy;
  const union = TradeDiplomacy.getStateUnion(state.i);
  const currentSubsidies = { ...noSubsidies(), ...state.economy.subsidies };
  const totalSubsidyPct = getTotalSubsidyShare(currentSubsidies);
  const totalCollected = salesTax + exportDuties + tariffs + landTax + transitTolls + pollTax + marketFees;
  const percent = (id: string, value: number, step = 1, max = 100) =>
    `<td><input id="${id}" type="number" min="0" max="${max}" step="${step}" value="${value}"/> %</td>`;
  const shareRow = (key: Expense | "corruption", label: string, tipText: string, value: number, last: string) =>
    `<tr class="${key === "corruption" ? "minor" : ""}"><td data-tip="${tipText}">${label}</td>
      <td><input class="share" data-key="${key}" type="range" min="0" max="100" step="1" value="${value}"/></td>
      <td><input class="share" data-key="${key}" type="number" min="0" max="100" step="1" value="${value}"/> %</td>${last}</tr>`;
  const subsidyRow = (sector: SubsidySector) => {
    const shareVal = currentSubsidies[sector];
    const spentVal = totalSubsidyPct > 0 ? rn((subsidies * shareVal) / totalSubsidyPct, 2) : 0;
    const boostPct = rn(
      (getSubsidyBoost({ ...state, economy: { ...state.economy, doctrine, subsidies: currentSubsidies } }, sector) -
        1) *
        100,
      1
    );
    const tipText = `${SUBSIDY_TIPS[sector]()} (${t("Current boost: +{{boost}}%", { boost: boostPct })})`;
    return `<tr><td data-tip="${tipText}">${SUBSIDY_LABELS[sector]()}</td>
      <td><input class="subsidy" data-sector="${sector}" type="range" min="0" max="${MAX_SUBSIDY_SHARE}" step="1" value="${shareVal}"/></td>
      <td><input class="subsidy" data-sector="${sector}" type="number" min="0" max="${MAX_SUBSIDY_SHARE}" step="1" value="${shareVal}"/> %</td>${amount(-spentVal, "negative")}</tr>`;
  };
  const doctrineOptions = [
    ...(!doctrine ? [`<option value="" selected>${t("Balanced (Legacy)")}</option>`] : []),
    ...ECONOMIC_DOCTRINE_IDS.map(
      id => `<option value="${id}" ${doctrine === id ? "selected" : ""}>${ECONOMIC_DOCTRINES[id].name()}</option>`
    )
  ].join("");
  const columns = `<colgroup><col style="width: 8.5em"/><col/><col style="width: 5.2em"/><col style="width: 6.5em"/></colgroup>`;
  const effect = (label: string, value: string, tipText: string) =>
    `<tr><td colspan="3" data-tip="${tipText}">${label}</td><td class="amount" data-tip="${tipText}">${value}</td></tr>`;
  const share = (value: number) => `${rn(value * 100)}%`;
  const curbed = rn(Corruption.ofState(state, state.economy.collected));
  const uncurbed = rn(Corruption.getStateTendency(state)); // the setting as the expenses' districts weigh it
  const infra = Infrastructure.getStateSummary(state.i);
  const infraTip = t("Funded infrastructure boosts rural output, craft workshops, road carriage, and port loading");
  const infraBonuses =
    infra.level > 0
      ? t("Rural +{{rural}}% · Craft +{{craft}}% · Roads -{{road}}%", {
          rural: infra.ruralBonusPct,
          craft: infra.craftBonusPct,
          road: infra.roadCostReductionPct
        })
      : t("None (fund infrastructure)");
  const reserve = state.economy.treasuryReserve || 0;
  const debt = state.economy.debt || 0;
  const inflPct = rn((state.economy.inflation || 0) * 100, 1);
  const mintPct = Math.round((state.economy.mintingRate || 0) * 100);
  const seigniorage = rn(
    state.economy.seigniorage ??
      Math.max(0, state.economy.collected || totalCollected) * (state.economy.mintingRate || 0) * 0.6,
    2
  );
  const welfareSpent = state.economy.welfareSpent || 0;
  const institutionSpent = state.economy.institutionSpent ?? Taxes.getInstitutionDailyUpkeep(state);
  const armyPayroll = state.economy.armyPayroll ?? Taxes.getArmyDailyPayroll(state);
  const monthlyReserveFlow = rn((state.economy.treasury || 0) * DAYS_PER_MONTH, 2);
  const accGdp = Accounts.ofState(state.i)?.product || 0;
  const debtRatioPct = accGdp > 0 ? rn((debt / Math.max(accGdp * ANNUAL_GDP_DAYS, 10)) * 100, 1) : 0;
  const lenderLabel =
    debt > 0
      ? state.economy.lenderStateId
        ? pack.states?.[state.economy.lenderStateId]?.name || t("Foreign Hub")
        : t("Domestic Guilds")
      : t("Debt-free");

  return /* html */ `<table>${columns}
      <tbody>
        <tr><th colspan="3" data-tip="${t("Overarching economic strategy shaping rural output, urban workshops, and trade")}">${t("Economic Doctrine")}</th><th class="actions"><button id="stateDoctrineDefaults" type="button" class="icon-arrows-cw" data-tip="${t("Apply default land tax, export duty, and subsidies for this doctrine")}">${t("Defaults")}</button></th></tr>
        <tr><td>${t("Doctrine")}</td><td colspan="3"><select id="stateDoctrine">${doctrineOptions}</select></td></tr>
        <tr><td colspan="4" id="stateDoctrineSummary" class="wrap muted"></td></tr>
        <tr><td>${t("Customs Union")}</td><td colspan="2" class="muted">${union ? escapeHtml(union.name) : `<i>${t("None")}</i>`}</td><td class="actions amount"><button id="stateOpenTradeDiplomacy" type="button" class="icon-bank" data-tip="${t("Manage customs unions, trade pacts, and chokepoints")}">${t("Trade Blocs")}</button></td></tr>
      </tbody>
      <tbody>
        <tr><th colspan="4" data-tip="${t("State taxes. Changes apply on regeneration")}">${t("Revenue")}</th></tr>
        <tr><td>${t("Sales Tax")}</td><td></td>${percent("stateSalesTax", rn(state.economy.salesTax * 100, 2), 0.5)}${amount(salesTax, "positive")}</tr>
        <tr><td data-tip="${t("Tax levied on rural produce earnings sold at markets")}">${t("Land Tax")}</td><td></td>${percent("stateLandTax", rn((state.economy.landTax || 0) * 100, 2), 0.5, MAX_LAND_TAX * 100)}${amount(landTax, "positive")}</tr>
        <tr><td data-tip="${t("Duty charged on goods exported to foreign states")}">${t("Export Duty")}</td><td></td>${percent("stateExportDuty", rn((state.economy.exportDuty || 0) * 100, 2), 0.5, MAX_EXPORT_DUTY * 100)}${amount(exportDuties, "positive")}</tr>
        <tr><td data-tip="${t("Toll levied on third-party trade crossing this state's territory or straits")}">${t("Transit Toll")}</td><td></td>${percent("stateTransitToll", rn((state.economy.transitToll || 0) * 100, 2), 0.5, MAX_TRANSIT_TOLL * 100)}${amount(transitTolls, "positive")}</tr>
        <tr><td>${t("Poll Tax")}</td><td></td><td><input id="statePollTax" type="number" min="0" max="10" step="0.01" value="${state.economy.pollTax}"/></td>${amount(pollTax, "positive", pollTaxOwed ? EconomyTerms.collected(pollTax, pollTaxOwed) : "")}</tr>
        <tr><td data-tip="${t("Paid a day by each market centered in the state, from its margin")}">${t("Market License")}</td><td class="muted">${t("Markets: {{markets}}", { markets })}</td><td><input id="stateMarketFee" type="number" min="0" step="1" value="${state.economy.marketFee || 0}"/></td>${amount(marketFees, "positive")}</tr>
        <tr><td>${t("Import Tariffs")}</td><td></td><td></td>${amount(tariffs, "positive")}</tr>
        <tr><td colspan="4" id="stateAdjustments"></td></tr>
        <tr class="total"><td colspan="3">${t("Collected")}</td>${amount(totalCollected, "", "", "stateCollected")}</tr>
      </tbody>
      <tbody id="stateBudget">
        <tr><th colspan="3" data-tip="${EconomyTerms.budget()}">${t("Expenses & Subsidies")}</th><th class="actions"><button id="stateBudgetReset" type="button" class="icon-arrows-cw" data-tip="${t("Reset the budget and subsidies to defaults")}">${t("Reset")}</button></th></tr>
        ${EXPENSES.map(expense => shareRow(expense, EXPENSE_LABELS[expense], EconomyTerms.expenseTip(expense), budget[expense], amount(-state.economy.spent[expense], "negative"))).join("")}
        ${SUBSIDY_SECTORS.map(subsidyRow).join("")}
        ${welfareSpent > 0 ? `<tr><td colspan="3" data-tip="${t("Statutory poor relief funded by current welfare law")}">${t("Statutory Poor Relief")}</td>${amount(-welfareSpent, "negative")}</tr>` : ""}
        ${institutionSpent > 0 ? `<tr><td colspan="3" data-tip="${t("Daily maintenance for upgraded State Institutions")}">${t("Institution Upkeep")}</td>${amount(-institutionSpent, "negative")}</tr>` : ""}
        ${armyPayroll > 0 ? `<tr><td colspan="3" data-tip="${t("Standing army & wartime mobilization payroll")}">${t("Army Payroll")}</td>${amount(-armyPayroll, "negative")}</tr>` : ""}
        <tr class="total"><td data-tip="${EconomyTerms.stateTreasury()}">${t("Day Balance")}</td><td></td><td id="stateBudgetBalance"></td>${amount(state.economy.treasury, tone(state.economy.treasury), EconomyTerms.stateTreasury())}</tr>
        <tr><td colspan="3" class="muted" data-tip="${t("Net daily fiscal flow scaled by 30 days/month before debt interest")}">${t("Est. Monthly Flow (×30d)")}</td>${amount(monthlyReserveFlow, tone(monthlyReserveFlow))}</tr>
        ${shareRow("corruption", t("Corruption"), EconomyTerms.corruption(), budget.corruption, amount(-corruption, "negative"))}
      </tbody>
      <tbody>
        <tr><th colspan="4" data-tip="${t("What the state's expenses achieved in the last run")}">${t("Effects")}</th></tr>
        ${effect(t("Army upkeep"), share(Military.getUpkeep(state.i)), EconomyTerms.upkeep())}
        ${effect(t("Corruption curbed"), `${uncurbed}% → ${curbed}%`, EconomyTerms.expenseTip("administration"))}
        ${effect(t("Infrastructure served"), share(StateOrders.getProvision(state, "infrastructure")), EconomyTerms.expenseTip("infrastructure"))}
        <tr><td data-tip="${infraTip}">${t("Infrastructure bonuses")}</td><td colspan="3" class="amount" data-tip="${infraTip}">${infraBonuses}</td></tr>
        ${effect(t("Court and clergy served"), share(StateOrders.getProvision(state, "court")), EconomyTerms.expenseTip("court"))}
      </tbody>
      <tbody id="stateMonetary">
        <tr><th colspan="4" data-tip="${t("Minting revenue, reserves, debt, and inflation across multi-cycle simulations")}">${t("Monetary Policy & Sovereign Credit")}</th></tr>
        <tr>
          <td data-tip="${t("Coin debasement raises short-term seigniorage while driving up domestic inflation and eroding real wages")}">${t("Minting / Debasement")}</td>
          <td><input class="minting" type="range" min="0" max="${MAX_MINTING_RATE * 100}" step="1" value="${mintPct}"/></td>
          <td><input class="minting" type="number" min="0" max="${MAX_MINTING_RATE * 100}" step="1" value="${mintPct}"/> %</td>
          ${amount(seigniorage, seigniorage > 0 ? "positive" : "", t("Estimated daily seigniorage revenue"), "stateSeigniorage")}
        </tr>
        ${effect(t("Treasury Reserve"), formatPrice(reserve), t("Accumulated sovereign surplus across simulated months"))}
        <tr><td colspan="2" data-tip="${t("Cumulative sovereign debt and interest rate")}">${t("Sovereign Debt")}</td><td class="muted">${escapeHtml(lenderLabel)}${debt > 0 ? ` · ${debtRatioPct}% GDP` : ""}</td>${amount(debt > 0 ? -debt : 0, debt > 0 ? "negative" : "")}</tr>
        ${effect(t("Domestic Inflation"), `${inflPct}%`, t("Erodes real wages, prosperity, and export competitiveness"))}
        ${effect(t("Fiscal Status"), state.economy.fiscalCrisis ? `<span class="negative">${t("Fiscal Crisis / Default")}</span>` : `<span class="positive">${t("Solvent")}</span>`, t("Crossing 300% Debt-to-GDP triggers default, forced austerity, and halved upkeep"))}
      </tbody>
    </table>
    <table>
      <colgroup><col/><col/><col style="width: 6.5em"/><col style="width: 5.2em"/><col style="width: 1.4em"/></colgroup>
      <tbody><tr><th colspan="2" data-tip="${t("Specific rules override general ones")}">${t("Tariffs and Embargoes")}</th><th class="actions" colspan="3"><button id="stateTariffReset" type="button" class="icon-arrows-cw" data-tip="${t("Reset tariffs based on current diplomatic relations")}">${t("Reset")}</button> <button id="stateTariffAdd" type="button" class="icon-plus" data-tip="${t("Add tariff or embargo rule")}">${t("Add")}</button></th></tr></tbody>
    </table>
    <div class="scroll"><table><colgroup><col/><col/><col style="width: 6.5em"/><col style="width: 5.2em"/><col style="width: 1.4em"/></colgroup><tbody id="stateTariffRules"></tbody></table></div>`;
}

function drawDoctrine(): void {
  const el = ensureEl("stateDoctrineSummary");
  if (!edit.doctrine) {
    el.innerHTML = escapeHtml(t("No active doctrine (neutral 1.0× modifiers). Select a doctrine to enable bonuses."));
    return;
  }
  const d = ECONOMIC_DOCTRINES[edit.doctrine];
  const effects = formatDoctrineEffects(edit.doctrine);
  el.innerHTML = `${escapeHtml(d.summary())}${effects ? `<br><b>${t("Modifiers")}:</b> ${escapeHtml(effects)}` : ""}`;
}

/** Adjustments: the user's own lines, added to what the state collects */
function drawCollected(): void {
  ensureEl("stateCollected").innerHTML = formatPrice(edit.collected + sum(edit.adjustments, line => line.value));
}

/** Expenses & subsidies: each a share of the taxes, officials' part grayed; the balance is left or lacking */
function drawBudget(): void {
  const { economy } = pack.states[stateId];
  const set = economy.budget.corruption;
  const taken = set ? Corruption.ofState(pack.states[stateId], economy.collected) / set : 1; // the last run's take per point set
  for (const input of ensureEl("stateBudget").querySelectorAll<HTMLInputElement>("input.share")) {
    const key = input.dataset.key as keyof StateBudget;
    input.value = String(edit.budget[key]);
    if (input.type === "range")
      input.style.background = budgetBackground(
        edit.budget[key],
        key === "corruption" ? 100 : edit.budget.corruption * taken
      );
  }
  for (const input of ensureEl("stateBudget").querySelectorAll<HTMLInputElement>("input.subsidy")) {
    const sector = input.dataset.sector as SubsidySector;
    input.value = String(edit.subsidies[sector]);
  }
  const balance = 100 - sum(EXPENSES.map(expense => edit.budget[expense])) - getTotalSubsidyShare(edit.subsidies);
  ensureEl("stateBudgetBalance").innerHTML = `<span class="${tone(balance)}">${balance}%</span>`;
}

/** Tariffs: rules by states and goods, the most specific winning */
function drawRules(): void {
  ensureEl("stateTariffRules").innerHTML =
    edit.rules
      .map((rule, index) => {
        const states = listLabel(rule.states, id => pack.states[id]?.name, t("All states"));
        const goods = listLabel(rule.goods, id => Goods.get(id)?.name, t("All goods"));
        const isEmbargo = rule.rate === "embargo";
        const rate = rn((rule.rate === "embargo" ? 0.1 : rule.rate) * 100, 2);
        return `<tr data-index="${index}">
          <td><button type="button" class="pick states" data-tip="${sentences(escapeHtml(states.tip), t("Click to select"))}">${escapeHtml(states.label)}</button></td>
          <td><button type="button" class="pick goods" data-tip="${sentences(escapeHtml(goods.tip), t("Click to select"))}">${escapeHtml(goods.label)}</button></td>
          <td><select class="policy"><option value="tariff" ${isEmbargo ? "" : "selected"}>${t("Tariff")}</option><option value="embargo" ${isEmbargo ? "selected" : ""}>${t("Embargo")}</option></select></td>
          <td>${isEmbargo ? "" : `<input class="rate" type="number" min="0" max="1000" step="1" value="${rate}" data-tip="${t("Import tariff rate")}"/> %`}</td>
          <td><span class="icon-trash-empty pointer remove" data-tip="${t("Remove rule")}"></span></td></tr>`;
      })
      .join("") || `<tr><td colspan="5" class="muted"><i>${t("None")}</i></td></tr>`;
}

const ruleRow = (target: HTMLElement) => target.closest<HTMLElement>("#stateTariffRules tr[data-index]");

function onInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.matches("#stateBudget input.share")) {
    edit.budget[input.dataset.key as keyof StateBudget] = minmax(Math.round(input.valueAsNumber || 0), 0, 100);
    drawBudget();
  } else if (input.matches("#stateBudget input.subsidy")) {
    const sector = input.dataset.sector as SubsidySector;
    edit.subsidies[sector] = minmax(Math.round(input.valueAsNumber || 0), 0, MAX_SUBSIDY_SHARE);
    drawBudget();
  } else if (input.matches("#stateMonetary input.minting")) {
    const pct = minmax(Math.round(input.valueAsNumber || 0), 0, MAX_MINTING_RATE * 100);
    edit.mintingRate = rn(pct / 100, 4);
    for (const el of ensureEl("stateMonetary").querySelectorAll<HTMLInputElement>("input.minting")) {
      el.value = String(pct);
    }
    const baseCollected = Math.max(0, edit.collected + sum(edit.adjustments, line => line.value));
    const est = rn(baseCollected * edit.mintingRate * 0.6, 2);
    const cell = findEl("stateSeigniorage");
    if (cell) {
      cell.className = `amount ${est > 0 ? "positive" : ""}`;
      cell.innerHTML = formatPrice(est);
    }
  }
  drawPolicyPreview();
}

function onChange(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.id === "stateDoctrine") {
    const val = (target as HTMLSelectElement).value;
    edit.doctrine = isEconomicDoctrine(val) ? val : undefined;
    drawDoctrine();
    drawPolicyPreview();
    return;
  }
  const row = ruleRow(target);
  const rule = row && edit.rules[+row.dataset.index!];
  if (!rule) {
    drawPolicyPreview();
    return;
  }
  const rate = row.querySelector<HTMLInputElement>("input.rate")?.valueAsNumber;
  const embargo = row.querySelector<HTMLSelectElement>("select.policy")!.value === "embargo";
  rule.rate = embargo ? "embargo" : minmax(Number.isFinite(rate) ? rn(rate! / 100, 4) : 0.1, 0, 10);
  drawRules();
  drawPolicyPreview();
}

function onClick(event: MouseEvent): void {
  const target = event.target as HTMLElement;
  const state = pack.states[stateId];
  if (target.closest("#stateOpenTradeDiplomacy")) {
    void Controllers.TradeDiplomacyOverview.open(stateId, "unions");
  } else if (target.closest("#stateDoctrineDefaults")) {
    const doctrine = edit.doctrine ?? States.defineDoctrine(state);
    edit.doctrine = doctrine;
    const doctrineSelect = ensureEl<HTMLSelectElement>("stateDoctrine");
    doctrineSelect.value = doctrine;
    const fiscal = States.defineFiscalPolicy(state, doctrine);
    ensureEl<HTMLInputElement>("stateLandTax").value = String(rn(fiscal.landTax * 100, 2));
    ensureEl<HTMLInputElement>("stateExportDuty").value = String(rn(fiscal.exportDuty * 100, 2));
    edit.subsidies = { ...fiscal.subsidies };
    drawDoctrine();
    drawBudget();
  } else if (target.closest("#stateBudgetReset")) {
    edit.budget = { ...States.defineExpenses(state), corruption: States.defineCorruption(state) };
    edit.subsidies = { ...States.defineFiscalPolicy(state, edit.doctrine).subsidies };
    drawBudget();
  } else if (target.closest("#stateTariffAdd")) {
    edit.rules.push({ states: "all", goods: "all", rate: 0.1 });
    drawRules();
  } else if (target.closest("#stateTariffReset")) {
    Dialog.close("tariffSelectorDialog");
    edit.rules = copyRules(States.defineTariffs(state));
    drawRules();
  } else {
    const row = ruleRow(target);
    const rule = row && edit.rules[+row.dataset.index!];
    if (!rule) return;
    if (target.classList.contains("remove")) {
      Dialog.close("tariffSelectorDialog");
      edit.rules.splice(+row.dataset.index!, 1);
      drawRules();
    } else if (target.classList.contains("states")) pickStates(rule);
    else if (target.classList.contains("goods")) pickGoods(rule);
  }
  drawPolicyPreview();
}

const copyRules = (rules: TariffRule[]): TariffRule[] =>
  (rules ?? []).map(rule => ({ ...rule, states: copy(rule.states), goods: copy(rule.goods) }));

const copy = <T>(list: T[] | "all"): T[] | "all" => (Array.isArray(list) ? [...list] : "all");

/** A short label for a list of states or goods, and all of them for the tip */
function listLabel(ids: number[] | "all", name: (id: number) => string | undefined, allLabel: string) {
  if (!Array.isArray(ids)) return { label: allLabel, tip: allLabel };
  const names = ids.map(id => name(id) || String(id));
  const label = names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
  return { label: label || t("None"), tip: names.join(", ") || t("None") };
}

function pickStates(rule: TariffRule): void {
  const foreign = pack.states.filter(s => s.i && !s.removed && s.i !== stateId);
  const isAll = rule.states === "all";
  const selected = new Set(Array.isArray(rule.states) ? rule.states : []);
  openChecklist({
    title: t("Select States"),
    allLabel: t("All states"),
    isAll,
    items: foreign.map(s => ({
      id: s.i,
      name: s.name,
      badgeHtml: `<fill-box fill="${s.color || "#ccc"}" size=".8em" disabled></fill-box>`,
      checked: isAll || selected.has(s.i)
    })),
    emptyWarning: t("Select at least one state"),
    onSave: result => {
      rule.states = result;
      drawRules();
      drawPolicyPreview();
    }
  });
}

function pickGoods(rule: TariffRule): void {
  const goods = options.map.goods;
  const isAll = rule.goods === "all";
  const selected = new Set(Array.isArray(rule.goods) ? rule.goods : []);
  openChecklist({
    title: t("Select Goods"),
    allLabel: t("All goods"),
    isAll,
    items: goods.map(g => ({
      id: g.i,
      name: g.name,
      badgeHtml: g.icon
        ? `<svg width="1.2em" height="1.2em" class="goodIcon" style="min-width: 1.2em; min-height: 1.2em; flex-shrink: 0;">${goodBadge(g)}</svg>`
        : `<fill-box fill="${g.color || "#ccc"}" size=".8em" disabled></fill-box>`,
      checked: isAll || selected.has(g.i)
    })),
    emptyWarning: t("Select at least one good"),
    onSave: result => {
      rule.goods = result;
      drawRules();
      drawPolicyPreview();
    }
  });
}

function readDraft(): PolicyDraft {
  const state = pack.states[stateId];
  const readNum = (id: string, fallback: number) => {
    const v = findEl<HTMLInputElement>(id)?.valueAsNumber;
    return Number.isFinite(v) ? v! : fallback;
  };
  return {
    doctrine: edit.doctrine,
    salesTax: minmax(readNum("stateSalesTax", state.economy.salesTax * 100) / 100, 0, 1),
    landTax: minmax(readNum("stateLandTax", (state.economy.landTax || 0) * 100) / 100, 0, MAX_LAND_TAX),
    exportDuty: minmax(readNum("stateExportDuty", (state.economy.exportDuty || 0) * 100) / 100, 0, MAX_EXPORT_DUTY),
    transitToll: minmax(readNum("stateTransitToll", (state.economy.transitToll || 0) * 100) / 100, 0, MAX_TRANSIT_TOLL),
    pollTax: Math.max(0, readNum("statePollTax", state.economy.pollTax)),
    marketFee: Math.max(0, readNum("stateMarketFee", state.economy.marketFee || 0)),
    budget: { ...edit.budget },
    subsidies: { ...edit.subsidies },
    mintingRate: edit.mintingRate,
    rules: copyRules(edit.rules),
    adjustments: [...edit.adjustments]
  };
}

function formatDeltaBadge(
  label: string,
  delta: number,
  unit: "" | "%",
  tipText: string,
  invertPolarity = false
): string {
  const isZero = Math.abs(delta) < 0.05;
  const cls = isZero ? "flat" : (invertPolarity ? delta < 0 : delta > 0) ? "pos" : "neg";
  const sign = delta > 0 ? "+" : "";
  const valStr = unit === "%" ? `${sign}${rn(delta, 1)}%` : `${sign}${rn(delta, 1)}`;
  return `<span class="sbp-badge ${cls}" data-tip="${tipText}">${label} ${valStr}</span>`;
}

function drawPolicyPreview(): void {
  const host = findEl("statePolicyPreview");
  if (!host || !stateId || !pack.states[stateId]) return;

  const draft = readDraft();
  const proj: PolicyProjection = projectStatePolicy(stateId, draft);
  const { baseline, projected, deltas } = proj;

  const pol = proj.politics;
  const polBadge = pol
    ? formatDeltaBadge(
        t("Legitimacy"),
        pol.legitimacyDelta,
        "",
        t("Legitimacy: {{from}} → {{to}}", { from: pol.baselineLegitimacy, to: pol.projectedLegitimacy })
      )
    : "";
  const movedEstates = (pol?.estateDeltas ?? []).filter(e => Math.abs(e.delta) >= 2);
  const estateRow =
    movedEstates.length || pol?.crisisWarning
      ? `<div class="sbp-badges" style="margin-top:4px;font-size:11px;gap:6px">
          ${movedEstates
            .map(
              e =>
                `<span class="sbp-badge ${e.delta > 0 ? "pos" : "neg"}">${e.shortLabel} ${e.delta > 0 ? "+" : ""}${e.delta}</span>`
            )
            .join("")}
          ${pol?.crisisWarning ? `<span class="sbp-badge neg">⚠ ${pol.crisisWarning}</span>` : ""}
        </div>`
      : "";

  host.innerHTML = /* html */ `
    <div class="sbp-head">
      <span data-tip="${t("Estimated immediate & next-cycle effects of unapplied budget, tax, tariff, or doctrine changes")}">${t("What-If Policy Preview")}${proj.hasChanges ? "" : ` <span class="muted">(${t("No changes")})</span>`}</span>
      <span class="sbp-actions">
        <button type="button" data-sbp-export="csv" class="icon-download" data-tip="${t("Export current vs. proposed policy & preview as CSV")}">${t("CSV")}</button>
        <button type="button" data-sbp-export="pdf" class="icon-doc-text-inv" data-tip="${t("Export Fiscal & Policy Proposal as PDF Report")}">${t("PDF")}</button>
      </span>
    </div>
    <div class="sbp-badges">
      ${formatDeltaBadge(t("Treasury"), deltas.treasury, "", t("Treasury: {{from}} → {{to}}", { from: formatPrice(baseline.treasury), to: formatPrice(projected.treasury) }))}
      ${formatDeltaBadge(t("Prosperity"), deltas.prosperityPct, "%", t("Prosperity: {{from}}% → {{to}}%", { from: rn(baseline.prosperityPct, 1), to: rn(projected.prosperityPct, 1) }))}
      ${formatDeltaBadge(t("Trade Balance"), deltas.tradeBalance, "", t("Trade Balance: {{from}} → {{to}}", { from: formatPrice(baseline.tradeBalance), to: formatPrice(projected.tradeBalance) }))}
      ${formatDeltaBadge(t("Inflation"), deltas.inflationPct, "%", t("Projected Inflation: {{from}}% → {{to}}%", { from: rn(baseline.inflationPct, 1), to: rn(projected.inflationPct, 1) }), true)}
      ${formatDeltaBadge(t("Stability"), deltas.stabilityPct, "%", t("Projected Stability: {{from}}% → {{to}}%", { from: rn(baseline.stabilityPct, 1), to: rn(projected.stabilityPct, 1) }))}
      ${polBadge}
    </div>
    ${estateRow}
  `;
}

function exportPolicyCsv(): void {
  const state = pack.states[stateId];
  if (!state) return;
  const draft = readDraft();
  const proj = projectStatePolicy(stateId, draft);
  const e = state.economy;
  const sub = { ...noSubsidies(), ...e.subsidies };
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const docName = (id?: EconomicDoctrineId) => (id ? ECONOMIC_DOCTRINES[id].name() : t("Balanced (Legacy)"));

  const rows: (string | number)[][] = [
    ["Section", "Metric / Lever", "Current", "Proposed", "Delta"],
    ["Preview", "Day Treasury Balance", proj.baseline.treasury, proj.projected.treasury, proj.deltas.treasury],
    ["Preview", "Prosperity %", proj.baseline.prosperityPct, proj.projected.prosperityPct, proj.deltas.prosperityPct],
    ["Preview", "Trade Balance", proj.baseline.tradeBalance, proj.projected.tradeBalance, proj.deltas.tradeBalance],
    ["Preview", "Inflation %", proj.baseline.inflationPct, proj.projected.inflationPct, proj.deltas.inflationPct],
    ["Preview", "Stability %", proj.baseline.stabilityPct, proj.projected.stabilityPct, proj.deltas.stabilityPct],
    ...(proj.politics
      ? [
          [
            "Preview",
            "Legitimacy",
            proj.politics.baselineLegitimacy,
            proj.politics.projectedLegitimacy,
            proj.politics.legitimacyDelta
          ]
        ]
      : []),
    [
      "Preview",
      "Tax Revenue Collected",
      proj.baseline.collected,
      proj.projected.collected,
      rn(proj.projected.collected - proj.baseline.collected, 2)
    ],
    [
      "Preview",
      "Seigniorage",
      proj.baseline.seigniorage,
      proj.projected.seigniorage,
      rn(proj.projected.seigniorage - proj.baseline.seigniorage, 2)
    ],
    ["Policy", "Doctrine", docName(e.doctrine), docName(draft.doctrine), ""],
    [
      "Taxes",
      "Sales Tax %",
      rn(e.salesTax * 100, 2),
      rn(draft.salesTax * 100, 2),
      rn((draft.salesTax - e.salesTax) * 100, 2)
    ],
    [
      "Taxes",
      "Land Tax %",
      rn((e.landTax || 0) * 100, 2),
      rn(draft.landTax * 100, 2),
      rn((draft.landTax - (e.landTax || 0)) * 100, 2)
    ],
    [
      "Taxes",
      "Export Duty %",
      rn((e.exportDuty || 0) * 100, 2),
      rn(draft.exportDuty * 100, 2),
      rn((draft.exportDuty - (e.exportDuty || 0)) * 100, 2)
    ],
    [
      "Taxes",
      "Transit Toll %",
      rn((e.transitToll || 0) * 100, 2),
      rn(draft.transitToll * 100, 2),
      rn((draft.transitToll - (e.transitToll || 0)) * 100, 2)
    ],
    ["Taxes", "Poll Tax", e.pollTax || 0, draft.pollTax, rn(draft.pollTax - (e.pollTax || 0), 2)],
    ["Taxes", "Market License Fee", e.marketFee || 0, draft.marketFee, rn(draft.marketFee - (e.marketFee || 0), 2)],
    [
      "Monetary",
      "Minting / Debasement %",
      rn((e.mintingRate || 0) * 100, 1),
      rn(draft.mintingRate * 100, 1),
      rn((draft.mintingRate - (e.mintingRate || 0)) * 100, 1)
    ],
    ...EXPENSES.map(k => [
      "Budget",
      EXPENSE_LABELS[k],
      `${e.budget[k]}%`,
      `${draft.budget[k]}%`,
      `${draft.budget[k] - e.budget[k]}%`
    ]),
    [
      "Budget",
      "Corruption %",
      `${e.budget.corruption}%`,
      `${draft.budget.corruption}%`,
      `${draft.budget.corruption - e.budget.corruption}%`
    ],
    ...SUBSIDY_SECTORS.map(s => [
      "Subsidies",
      SUBSIDY_LABELS[s](),
      `${sub[s]}%`,
      `${draft.subsidies[s]}%`,
      `${draft.subsidies[s] - sub[s]}%`
    ])
  ];

  const csv = rows.map(r => r.map(esc).join(",")).join("\r\n");
  downloadFile(csv, `${getFileName(`Policy-Preview-${state.name}`)}.csv`, "text/csv;charset=utf-8");
  tip(t("Exported policy CSV"), false, "success", 2200);
}

function exportPolicyPdf(): void {
  const state = pack.states[stateId];
  if (!state) return;
  const draft = readDraft();
  const proj = projectStatePolicy(stateId, draft);
  const e = state.economy;
  const docName = (id?: EconomicDoctrineId) => (id ? ECONOMIC_DOCTRINES[id].name() : t("Balanced (Legacy)"));
  const fmtDelta = (d: number, unit = "") => `${d > 0 ? "+" : ""}${rn(d, 1)}${unit}`;

  const doc: PdfReportDocument = {
    title: t("Fiscal & Policy Proposal: {{- state}}", { state: state.fullName || state.name }),
    kicker: t("State Budget & What-If Projection"),
    subtitle: `${t("Doctrine")}: ${docName(draft.doctrine)}`,
    metaRight: proj.hasChanges ? t("Draft Proposal") : t("Current Baseline"),
    accentColor: state.color || "#6e2c2b",
    orientation: "portrait",
    footerLeft: `${state.fullName || state.name} — ${t("Policy Simulation Report")}`,
    blocks: [
      {
        type: "kpis",
        items: [
          {
            label: t("Projected Treasury"),
            value: formatPrice(proj.projected.treasury),
            note: `${t("Delta")}: ${fmtDelta(proj.deltas.treasury)} (${t("was")} ${formatPrice(proj.baseline.treasury)})`,
            tone: proj.deltas.treasury >= 0 ? "positive" : "negative"
          },
          {
            label: t("Projected Prosperity"),
            value: `${rn(proj.projected.prosperityPct, 1)}%`,
            note: `${t("Delta")}: ${fmtDelta(proj.deltas.prosperityPct, "%")}`,
            tone: proj.deltas.prosperityPct >= 0 ? "positive" : "negative"
          },
          {
            label: t("Projected Trade Bal."),
            value: formatPrice(proj.projected.tradeBalance),
            note: `${t("Delta")}: ${fmtDelta(proj.deltas.tradeBalance)}`,
            tone: proj.deltas.tradeBalance >= 0 ? "positive" : "negative"
          },
          {
            label: t("Projected Inflation"),
            value: `${rn(proj.projected.inflationPct, 1)}%`,
            note: `${t("Delta")}: ${fmtDelta(proj.deltas.inflationPct, "%")}`,
            tone: proj.deltas.inflationPct > 0 ? "negative" : "neutral"
          },
          {
            label: t("Projected Stability"),
            value: `${rn(proj.projected.stabilityPct, 1)}%`,
            note: `${t("Delta")}: ${fmtDelta(proj.deltas.stabilityPct, "%")}`,
            tone: proj.deltas.stabilityPct >= 0 ? "positive" : "negative"
          },
          ...(proj.politics
            ? [
                {
                  label: t("Projected Legitimacy"),
                  value: `${proj.politics.projectedLegitimacy}/100`,
                  note: `${t("Delta")}: ${fmtDelta(proj.politics.legitimacyDelta)}`,
                  tone: (proj.politics.legitimacyDelta >= 0 ? "positive" : "negative") as "positive" | "negative"
                }
              ]
            : [])
        ]
      },
      {
        type: "keyValue",
        title: t("Proposed Tax & Monetary Levers"),
        columns: 3,
        items: [
          {
            label: t("Sales Tax"),
            value: `${rn(draft.salesTax * 100, 1)}%`,
            note: `${t("was")} ${rn(e.salesTax * 100, 1)}%`
          },
          {
            label: t("Land Tax"),
            value: `${rn(draft.landTax * 100, 1)}%`,
            note: `${t("was")} ${rn((e.landTax || 0) * 100, 1)}%`
          },
          {
            label: t("Export Duty"),
            value: `${rn(draft.exportDuty * 100, 1)}%`,
            note: `${t("was")} ${rn((e.exportDuty || 0) * 100, 1)}%`
          },
          {
            label: t("Transit Toll"),
            value: `${rn(draft.transitToll * 100, 1)}%`,
            note: `${t("was")} ${rn((e.transitToll || 0) * 100, 1)}%`
          },
          { label: t("Poll Tax"), value: `${draft.pollTax}`, note: `${t("was")} ${e.pollTax || 0}` },
          {
            label: t("Minting Rate"),
            value: `${rn(draft.mintingRate * 100, 1)}%`,
            note: `${t("Seigniorage")}: ${formatPrice(proj.projected.seigniorage)}`
          }
        ]
      },
      {
        type: "bars",
        title: t("Proposed Budget & Subsidies (% of Collected Taxes)"),
        items: [
          ...EXPENSES.map(k => ({
            label: EXPENSE_LABELS[k],
            valueText: `${draft.budget[k]}%`,
            share: draft.budget[k] / 100,
            color: "#3b6e8c"
          })),
          ...SUBSIDY_SECTORS.map(s => ({
            label: SUBSIDY_LABELS[s](),
            valueText: `${draft.subsidies[s]}%`,
            share: draft.subsidies[s] / 100,
            color: "#6b8e23"
          }))
        ]
      },
      {
        type: "table",
        title: t("Tariff & Embargo Rules"),
        columns: [
          { label: t("States"), weight: 2 },
          { label: t("Goods"), weight: 2 },
          { label: t("Policy"), weight: 1, align: "right" }
        ],
        rows: draft.rules.map(r => [
          listLabel(r.states, id => pack.states[id]?.name, t("All states")).label,
          listLabel(r.goods, id => Goods.get(id)?.name, t("All goods")).label,
          r.rate === "embargo" ? t("Embargo") : `${rn(r.rate * 100, 1)}%`
        ]),
        emptyText: t("No tariff rules configured")
      }
    ]
  };

  downloadReportPdf(`Policy Preview ${state.name}`, doc);
  tip(t("Exported policy PDF report"), false, "success", 2200);
}

function openChecklist({
  title,
  allLabel,
  isAll,
  items,
  emptyWarning,
  onSave
}: {
  title: string;
  allLabel: string;
  isAll: boolean;
  items: { id: number; name: string; badgeHtml?: string; checked: boolean }[];
  emptyWarning: string;
  onSave: (value: number[] | "all") => void;
}): void {
  Dialog.destroy("tariffSelectorDialog");
  const itemsHtml = items
    .map(
      item =>
        `<label style="display: flex; align-items: center; column-gap: 0.35em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;"><input type="checkbox" class="native tariffItemCheck" value="${item.id}" ${item.checked ? "checked" : ""} />${item.badgeHtml ?? ""}<span>${escapeHtml(item.name)}</span></label>`
    )
    .join("");
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="tariffSelectorDialog" class="dialog">
      <div style="margin-bottom: 0.4em; padding-bottom: 0.3em; border-bottom: 1px solid #ccc;">
        <label style="display: flex; align-items: center; column-gap: 0.3em;">
          <input id="tariffAllCheck" type="checkbox" class="native" ${isAll ? "checked" : ""} />
          <b>${allLabel}</b>
        </label>
      </div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.25em 0.5em; max-height: 16em; overflow-y: auto;">
        ${itemsHtml}
      </div>
    </div>`
  );

  const dialogEl = ensureEl("tariffSelectorDialog");
  const allCheck = ensureEl<HTMLInputElement>("tariffAllCheck");
  const itemChecks = Array.from(dialogEl.querySelectorAll<HTMLInputElement>(".tariffItemCheck"));
  allCheck.addEventListener("change", () => {
    for (const check of itemChecks) check.checked = allCheck.checked;
  });
  dialogEl.addEventListener("change", event => {
    const target = event.target as HTMLInputElement;
    if (!target.classList.contains("tariffItemCheck")) return;
    allCheck.checked = itemChecks.length > 0 && itemChecks.every(c => c.checked);
  });

  const close = () => Dialog.close("tariffSelectorDialog");
  Dialog.open("tariffSelectorDialog", {
    resizable: false,
    title,
    width: "24em",
    onClose: () => Dialog.destroy("tariffSelectorDialog"),
    buttons: [
      {
        label: t("Apply"),
        onClick: () => {
          if (allCheck.checked) {
            onSave("all");
            return close();
          }
          const checkedIds = itemChecks.filter(c => c.checked).map(c => +c.value);
          if (!checkedIds.length) return tip(emptyWarning, false, "error");
          onSave(checkedIds.length === itemChecks.length ? "all" : checkedIds);
          close();
        }
      },
      { label: t("Cancel"), onClick: close }
    ]
  });
}

export const StateBudgetEditor = { open };

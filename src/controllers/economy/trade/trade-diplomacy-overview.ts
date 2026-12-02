import { Controllers } from "@/controllers";
import { RELATIONS } from "@/data/diplomacy";
import { Accounts } from "@/model/economy/accounts";
import { CHOKEPOINT_KIND_LABELS, Chokepoints } from "@/model/economy/chokepoints";
import { TradeDependency } from "@/model/economy/trade-dependency";
import {
  isTradePact,
  MAX_EXTERNAL_TARIFF,
  MAX_TRANSIT_TOLL,
  TRADE_PACT_LABELS,
  TRADE_PACT_TYPES,
  TradeDiplomacy
} from "@/model/economy/trade-diplomacy";
import { type State, States } from "@/model/political/states-generator";
import { formatPrice } from "@/model/units";
import { App } from "@/ui/app-commands";
import { Dialog } from "@/ui/dialog/dialog";
import { EconomyTerms } from "@/ui/economy-view";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { t } from "@/utils/i18n";
import { ensureEl, findEl } from "@/utils/node-utils";
import { minmax, rn } from "@/utils/number-utils";
import { escapeHtml } from "@/utils/string-utils";

export type TradeDiplomacyTab = "unions" | "pacts" | "chokepoints" | "dependency";

const dialogId = "tradeDiplomacyOverview";

const STYLE = /* css */ `
  #${dialogId}Body { max-height: 70vh; overflow: auto; display: flex; flex-direction: column; gap: 0.65em; }
  #${dialogId} .td-tabs { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4em; border-bottom: 1px solid var(--ui-border, #ccc); padding-bottom: 0.4em; }
  #${dialogId} .td-tab-group { display: flex; flex-wrap: wrap; gap: 0.3em; }
  #${dialogId} .td-tab.active { background: var(--header); color: var(--header-color, #fff); font-weight: 600; }
  #${dialogId} .td-panel { border: 1px solid var(--ui-border, #ccc); border-radius: 4px; padding: 0.55em 0.65em; background: var(--ui-surface-elevated, transparent); }
  #${dialogId} .td-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.45em; }
  #${dialogId} .td-table { width: 100%; border-collapse: collapse; font-size: 0.92em; }
  #${dialogId} .td-table th, #${dialogId} .td-table td { padding: 0.28em 0.4em; border-bottom: 1px solid var(--ui-notch-dark, rgba(0,0,0,0.08)); text-align: left; vertical-align: middle; }
  #${dialogId} .td-table th.right, #${dialogId} .td-table td.right { text-align: right; font-variant-numeric: tabular-nums; }
  #${dialogId} .td-swatch { display: inline-block; width: 0.72em; height: 0.72em; border-radius: 2px; border: 1px solid rgba(0,0,0,0.28); margin-right: 0.3em; vertical-align: middle; }
  #${dialogId} .td-chip { display: inline-flex; align-items: center; gap: 0.25em; padding: 0.1em 0.4em; margin: 0.12em; border-radius: 999px; background: var(--ui-surface-subtle, #eaeaea); font-size: 0.86em; }
  #${dialogId} .td-chip button { border: none; background: transparent; cursor: pointer; padding: 0 0.15em; font-weight: bold; }
  #${dialogId} .td-badge { display: inline-block; padding: 0.1em 0.45em; border-radius: 4px; font-size: 0.84em; background: var(--ui-surface-subtle, #eaeaea); }
  #${dialogId} .td-badge.accent { background: #dcebfa; color: #1b4d7e; }
  #${dialogId} .td-badge.warn { background: #f8d7da; color: #842029; }
  #${dialogId} .td-muted { color: var(--ui-text-muted, #666); font-style: italic; }
  #${dialogId} .td-grid-checks { display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5em, 1fr)); gap: 0.25em 0.5em; max-height: 7em; overflow: auto; margin: 0.35em 0; }
`;

let activeTab: TradeDiplomacyTab = "unions";
let selectedStateId = 0;

function livingStates(): State[] {
  return (pack.states ?? []).filter(s => s?.i && !s.removed).sort((a, b) => a.name.localeCompare(b.name));
}

function open(stateId = 0, tab: TradeDiplomacyTab = "unions"): void {
  const states = livingStates();
  if (!states.length) {
    tip(t("There are no states to manage"), false, "warn");
    return;
  }
  activeTab = tab;
  selectedStateId = stateId && pack.states?.[stateId] && !pack.states[stateId].removed ? stateId : states[0].i;

  Dialog.destroy(dialogId);
  ensureEl("dialogs").insertAdjacentHTML(
    "beforeend",
    /* html */ `<div id="${dialogId}" class="dialog stable"><style>${STYLE}</style><div id="${dialogId}Body"></div></div>`
  );
  bindEvents();
  render();

  Dialog.open(dialogId, {
    title: t("Trade Diplomacy, Customs Unions & Chokepoints"),
    width: "min(56em, calc(100vw - 24px))",
    maxHeight: window.innerHeight - 24,
    resizable: true,
    position: { my: "center", at: "center", of: "svg" },
    onClose: () => Dialog.destroy(dialogId)
  });
}

function refresh(): void {
  if (findEl(dialogId)) render();
}

function bindEvents(): void {
  const body = ensureEl(`${dialogId}Body`);

  body.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    const tabBtn = target.closest<HTMLElement>("[data-td-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.tdTab as TradeDiplomacyTab;
      render();
      return;
    }

    const actionEl = target.closest<HTMLElement>("[data-td-action]");
    if (!actionEl) return;
    const action = actionEl.dataset.tdAction;

    if (action === "refresh") {
      render();
      return;
    }
    if (action === "regenEconomy") {
      App.openEconomyRegeneration(["production"]);
      return;
    }
    if (action === "createUnion") {
      const nameInput = ensureEl<HTMLInputElement>("tdNewUnionName");
      const tariffInput = ensureEl<HTMLInputElement>("tdNewUnionTariff");
      const name = nameInput.value.trim();
      if (!name) {
        tip(t("Enter a customs union name"), false, "error");
        return;
      }
      const tariff = minmax((tariffInput.valueAsNumber || 0) / 100, 0, MAX_EXTERNAL_TARIFF);
      const memberIds = Array.from(body.querySelectorAll<HTMLInputElement>(".tdNewMember:checked")).map(
        el => +el.value
      );
      TradeDiplomacy.createUnion(name, tariff, memberIds);
      render();
      return;
    }
    if (action === "deleteUnion" && actionEl.dataset.id) {
      TradeDiplomacy.deleteUnion(actionEl.dataset.id);
      render();
      return;
    }
    if (action === "removeMember" && actionEl.dataset.state) {
      TradeDiplomacy.setStateUnion(+actionEl.dataset.state, undefined);
      render();
      return;
    }
    if (action === "addMember" && actionEl.dataset.id) {
      const select = body.querySelector<HTMLSelectElement>(
        `select.tdAddMemberSelect[data-id="${CSS.escape(actionEl.dataset.id)}"]`
      );
      if (select && +select.value) {
        TradeDiplomacy.setStateUnion(+select.value, actionEl.dataset.id);
        render();
      }
      return;
    }
    if (action === "selectState" && actionEl.dataset.state) {
      selectedStateId = +actionEl.dataset.state;
      activeTab = "pacts";
      render();
      return;
    }
    if (action === "inspectState" && actionEl.dataset.state) {
      void Controllers.StateOverview.open(+actionEl.dataset.state);
      return;
    }
    if (action === "zoomChokepoint") {
      const x = Number(actionEl.dataset.x);
      const y = Number(actionEl.dataset.y);
      if (Number.isFinite(x) && Number.isFinite(y)) zoomTo(x, y, 5, 1000);
    }
  });

  body.addEventListener("change", event => {
    const target = event.target as HTMLElement;
    if (target.id === "tdPactState") {
      selectedStateId = +(target as HTMLSelectElement).value;
      render();
      return;
    }
    if (target.id === "tdStateUnionSelect") {
      const unionId = (target as HTMLSelectElement).value || undefined;
      TradeDiplomacy.setStateUnion(selectedStateId, unionId);
      render();
      return;
    }
    if (target.id === "tdStateTransitToll") {
      const val = minmax(((target as HTMLInputElement).valueAsNumber || 0) / 100, 0, MAX_TRANSIT_TOLL);
      States.setTransitToll(selectedStateId, val);
      render();
      return;
    }
    if (target.classList.contains("tdUnionTariffInput") && target.dataset.id) {
      const val = minmax(((target as HTMLInputElement).valueAsNumber || 0) / 100, 0, MAX_EXTERNAL_TARIFF);
      TradeDiplomacy.updateUnion(target.dataset.id, { externalTariff: val });
      render();
      return;
    }
    if (target.classList.contains("tdUnionNameInput") && target.dataset.id) {
      const val = (target as HTMLInputElement).value.trim();
      if (val) TradeDiplomacy.updateUnion(target.dataset.id, { name: val });
      render();
      return;
    }
    if (target.classList.contains("tdPactSelect") && target.dataset.partner) {
      const partnerId = +target.dataset.partner;
      const val = (target as HTMLSelectElement).value;
      TradeDiplomacy.setTradePact(selectedStateId, partnerId, isTradePact(val) ? val : null);
      render();
    }
  });
}

function render(): void {
  const body = ensureEl(`${dialogId}Body`);
  const tabsHtml = `
    <div class="td-tabs">
      <div class="td-tab-group">
        <button type="button" class="td-tab ${activeTab === "unions" ? "active" : ""}" data-td-tab="unions">${t("Customs Unions")}</button>
        <button type="button" class="td-tab ${activeTab === "pacts" ? "active" : ""}" data-td-tab="pacts">${t("Trade Pacts & Sanctions")}</button>
        <button type="button" class="td-tab ${activeTab === "chokepoints" ? "active" : ""}" data-td-tab="chokepoints">${t("Strategic Chokepoints")}</button>
        <button type="button" class="td-tab ${activeTab === "dependency" ? "active" : ""}" data-td-tab="dependency">${t("Trade Dependency")}</button>
      </div>
      <div>
        <button type="button" id="tradeDiplomacyRefresh" class="icon-cw" data-td-action="refresh" data-tip="${t("Refresh")}"></button>
        <button type="button" class="icon-retweet" data-td-action="regenEconomy" data-tip="${t("Apply trade diplomacy and transit toll changes to the economy")}">${t("Regenerate Economy")}</button>
      </div>
    </div>`;

  let contentHtml = "";
  if (activeTab === "unions") contentHtml = renderUnionsTab();
  else if (activeTab === "pacts") contentHtml = renderPactsTab();
  else if (activeTab === "chokepoints") contentHtml = renderChokepointsTab();
  else contentHtml = renderDependencyTab();

  body.innerHTML = tabsHtml + contentHtml;
}

function renderUnionsTab(): string {
  const states = livingStates();
  const unions = TradeDiplomacy.getUnions();
  const rows = unions
    .map(union => {
      const members = TradeDiplomacy.getUnionMembers(union.id);
      const gdp = members.reduce((sumGdp, id) => sumGdp + (Accounts.ofState(id)?.product || 0), 0);
      const memberChips =
        members
          .map(id => {
            const st = pack.states[id];
            return `<span class="td-chip"><i class="td-swatch" style="background: ${escapeHtml(st?.color || "#ccc")}"></i>${escapeHtml(st?.name || `#${id}`)}<button type="button" data-td-action="removeMember" data-state="${id}" data-tip="${t("Remove from union")}">×</button></span>`;
          })
          .join("") || `<span class="td-muted">${t("No members")}</span>`;
      const candidates = states.filter(s => s.form !== "Anarchy" && s.economy?.customsUnion !== union.id);
      const addControl = candidates.length
        ? `<div class="td-row" style="margin-top: 0.25em"><select class="tdAddMemberSelect" data-id="${escapeHtml(union.id)}">${candidates.map(s => `<option value="${s.i}">${escapeHtml(s.name)}</option>`).join("")}</select><button type="button" class="icon-plus" data-td-action="addMember" data-id="${escapeHtml(union.id)}">${t("Add")}</button></div>`
        : "";
      return `<tr>
        <td><span class="td-swatch" style="background: ${escapeHtml(union.color || "#888")}"></span><input class="tdUnionNameInput" data-id="${escapeHtml(union.id)}" type="text" value="${escapeHtml(union.name)}" style="width: 13em"/></td>
        <td><input class="tdUnionTariffInput" data-id="${escapeHtml(union.id)}" type="number" min="0" max="${MAX_EXTERNAL_TARIFF * 100}" step="1" value="${rn(union.externalTariff * 100, 1)}" style="width: 4em"/> %</td>
        <td style="white-space: normal">${memberChips}${addControl}</td>
        <td class="right">${gdp > 0 ? formatPrice(gdp) : "—"}</td>
        <td class="right"><button type="button" class="icon-trash-empty" data-td-action="deleteUnion" data-id="${escapeHtml(union.id)}" data-tip="${t("Dissolve customs union")}"></button></td>
      </tr>`;
    })
    .join("");

  const memberChecks = states
    .filter(s => s.form !== "Anarchy")
    .map(
      s =>
        `<label><input type="checkbox" class="native tdNewMember" value="${s.i}" /> <i class="td-swatch" style="background:${escapeHtml(s.color || "#ccc")}"></i>${escapeHtml(s.name)}</label>`
    )
    .join("");

  return /* html */ `
    <div class="td-panel">
      <div class="td-muted" style="font-style: normal; margin-bottom: 0.45em">${t("Members of a customs union trade duty-free with domestic-level carriage and share a common external tariff floor against outsiders.")}</div>
      <table class="td-table">
        <thead><tr>
          <th>${t("Customs Union")}</th>
          <th data-tip="${t("Minimum tariff charged on non-member imports unless overridden by a bilateral rule")}">${t("External Tariff")}</th>
          <th>${t("Members")}</th>
          <th class="right">${t("Union GDP")}</th>
          <th></th>
        </tr></thead>
        <tbody>${rows || `<tr><td colspan="5" class="td-muted">${t("No active customs unions")}</td></tr>`}</tbody>
      </table>
    </div>
    <div class="td-panel">
      <b>${t("Create Customs Union")}</b>
      <div class="td-row" style="margin-top: 0.4em">
        <label>${t("Name")} <input id="tdNewUnionName" type="text" placeholder="${t("e.g. Northern Trade League")}" style="width: 14em"/></label>
        <label>${t("External Tariff")} <input id="tdNewUnionTariff" type="number" min="0" max="${MAX_EXTERNAL_TARIFF * 100}" step="1" value="12" style="width: 4em"/> %</label>
        <button type="button" class="icon-plus" data-td-action="createUnion">${t("Create")}</button>
      </div>
      <div class="td-grid-checks">${memberChecks}</div>
    </div>`;
}

function renderPactsTab(): string {
  const states = livingStates();
  const current = pack.states[selectedStateId] ?? states[0];
  selectedStateId = current.i;
  const unions = TradeDiplomacy.getUnions();
  const stateOptions = states
    .map(
      s => `<option value="${s.i}" ${s.i === current.i ? "selected" : ""}>${escapeHtml(s.fullName || s.name)}</option>`
    )
    .join("");
  const unionOptions = [
    `<option value="">${t("None")}</option>`,
    ...unions.map(
      u =>
        `<option value="${escapeHtml(u.id)}" ${current.economy?.customsUnion === u.id ? "selected" : ""}>${escapeHtml(u.name)}</option>`
    )
  ].join("");

  const others = states.filter(s => s.i !== current.i);
  const rows = others
    .map(other => {
      const rel = current.diplomacy?.[other.i] || "Neutral";
      const relLabel = RELATIONS[rel]?.label || rel;
      const sameUnion = TradeDiplomacy.sameCustomsUnion(current.i, other.i);
      const pact = TradeDiplomacy.getTradePact(current.i, other.i);
      const statusBadge =
        rel === "Enemy"
          ? `<span class="td-badge warn">${t("War Embargo")}</span>`
          : pact === "sanctions"
            ? `<span class="td-badge warn">${t("Sanctions Active")}</span>`
            : sameUnion
              ? `<span class="td-badge accent">${t("Customs Union")}</span>`
              : `<span class="td-muted">—</span>`;
      const optionsHtml = [
        `<option value="" ${!pact ? "selected" : ""}>${t("None")}</option>`,
        ...TRADE_PACT_TYPES.map(
          type =>
            `<option value="${type}" ${pact === type ? "selected" : ""}>${escapeHtml(TRADE_PACT_LABELS[type]())}</option>`
        )
      ].join("");
      return `<tr>
        <td><i class="td-swatch" style="background: ${escapeHtml(other.color || "#ccc")}"></i><button type="button" class="icon-right-open" data-td-action="selectState" data-state="${other.i}" style="border:none;background:none;cursor:pointer;padding:0;font:inherit">${escapeHtml(other.fullName || other.name)}</button></td>
        <td>${escapeHtml(relLabel)}</td>
        <td>${statusBadge}</td>
        <td><select class="tdPactSelect" data-partner="${other.i}">${optionsHtml}</select></td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="td-panel">
      <div class="td-row" style="justify-content: space-between">
        <label><b>${t("State")}</b> <select id="tdPactState">${stateOptions}</select></label>
        <label>${t("Customs Union")} <select id="tdStateUnionSelect">${unionOptions}</select></label>
        <label data-tip="${t("Toll levied on third-party trade crossing this state's territory or straits")}">${t("Transit Toll")} <input id="tdStateTransitToll" type="number" min="0" max="${MAX_TRANSIT_TOLL * 100}" step="0.5" value="${rn((current.economy?.transitToll || 0) * 100, 1)}" style="width: 4em"/> %</label>
      </div>
    </div>
    <div class="td-panel">
      <table class="td-table">
        <thead><tr>
          <th>${t("Partner State")}</th>
          <th>${t("Relation")}</th>
          <th>${t("Trade Status")}</th>
          <th>${t("Bilateral Pact")}</th>
        </tr></thead>
        <tbody>${rows || `<tr><td colspan="4" class="td-muted">${t("No other states")}</td></tr>`}</tbody>
      </table>
    </div>`;
}

function renderChokepointsTab(): string {
  const list = Chokepoints.getAll(25);
  if (!list.length) {
    return `<div class="td-panel"><div class="td-muted">${EconomyTerms.noData()}</div></div>`;
  }

  const rows = list
    .map(cp => {
      const controller = cp.controllerStateId ? pack.states?.[cp.controllerStateId] : undefined;
      const controllerHtml = controller
        ? `<span class="td-swatch" style="background: ${escapeHtml(controller.color || "#ccc")}"></span><button type="button" data-td-action="inspectState" data-state="${controller.i}" style="border:none;background:none;cursor:pointer;padding:0;font:inherit;text-decoration:underline dotted">${escapeHtml(controller.name)}</button>`
        : `<span class="td-muted">${t("Unclaimed")}</span>`;
      const goodsStr = cp.topGoods.map(g => g.name).join(", ") || "—";
      return `<tr>
        <td><b>${escapeHtml(cp.name)}</b></td>
        <td><span class="td-badge">${escapeHtml(CHOKEPOINT_KIND_LABELS[cp.kind]())}</span></td>
        <td>${controllerHtml}</td>
        <td class="right">${formatPrice(cp.tradeValue)}</td>
        <td class="right">${cp.worldShare}%</td>
        <td class="right">${cp.transitTollRevenue > 0 ? formatPrice(cp.transitTollRevenue) : "—"}</td>
        <td>${escapeHtml(goodsStr)}</td>
        <td class="right"><button type="button" data-td-action="zoomChokepoint" data-x="${cp.x}" data-y="${cp.y}" data-tip="${t("Locate on map")}">${t("Locate")}</button></td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="td-panel">
      <div class="td-muted" style="font-style: normal; margin-bottom: 0.45em">${t("Strategic straits, mountain passes, river crossings, ports, and border gates carrying the highest daily trade volume.")}</div>
      <table class="td-table">
        <thead><tr>
          <th>${t("Chokepoint")}</th>
          <th>${t("Type")}</th>
          <th>${t("Controller")}</th>
          <th class="right">${t("Daily Flow")}</th>
          <th class="right">${t("World Share")}</th>
          <th class="right">${t("Toll Revenue")}</th>
          <th>${t("Key Goods")}</th>
          <th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

function renderDependencyTab(): string {
  const rankings = TradeDependency.getWorldRankings();
  if (!rankings.length) {
    return `<div class="td-panel"><div class="td-muted">${EconomyTerms.noData()}</div></div>`;
  }

  const stateBtn = (id: number, name: string, color: string) =>
    `<span class="td-swatch" style="background: ${escapeHtml(color || "#ccc")}"></span><button type="button" data-td-action="inspectState" data-state="${id}" style="border:none;background:none;cursor:pointer;padding:0;font:inherit;text-decoration:underline dotted">${escapeHtml(name)}</button>`;

  const rows = rankings
    .map(dep => {
      const state = pack.states?.[dep.stateId];
      if (!state) return "";
      const holder = dep.topLeveragePartner;
      const holderHtml = holder
        ? `${stateBtn(holder.partnerId, holder.name, holder.color)} <span class="td-badge">${holder.leverageScore}</span>`
        : `<span class="td-muted">—</span>`;
      const criticalStr = dep.criticalImports
        .slice(0, 3)
        .map(ci => `${ci.name} (${rn(ci.importShare * 100)}%)`)
        .join(", ");

      return `<tr class="${dep.stateId === selectedStateId ? "td-highlight" : ""}">
        <td>${stateBtn(state.i, state.name, state.color || "#ccc")}</td>
        <td class="right"><b>${dep.index}</b> / 100</td>
        <td><span class="td-badge">${escapeHtml(dep.tierLabel)}</span></td>
        <td class="right">${rn(dep.openness * 100, 1)}%</td>
        <td class="right">${rn(dep.concentration * 100, 1)}%</td>
        <td>${holderHtml}</td>
        <td>${criticalStr ? escapeHtml(criticalStr) : `<span class="td-muted">—</span>`}</td>
      </tr>`;
    })
    .join("");

  return /* html */ `
    <div class="td-panel">
      <div class="td-muted" style="font-style: normal; margin-bottom: 0.45em">${t("Measures how exposed each state is to foreign trade, partner concentration, and critical food, military, construction, or utility imports.")}</div>
      <table class="td-table">
        <thead><tr>
          <th>${t("State")}</th>
          <th class="right">${t("Index")}</th>
          <th>${t("Tier")}</th>
          <th class="right">${t("Trade / GDP")}</th>
          <th class="right">${t("HHI Conc.")}</th>
          <th>${t("Top Leverage Holder")}</th>
          <th>${t("Critical Imports")}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

export const TradeDiplomacyOverview = { open, refresh };

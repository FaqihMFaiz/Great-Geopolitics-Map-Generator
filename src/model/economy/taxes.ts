import { sum } from "d3";
import { getTotalSubsidyShare } from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import {
  computeLawModifiers,
  getTaxLawChannelMultipliers,
  getWelfareLawEffects
} from "@/model/political/law-modifiers";
import { getDiplomaticTradeDiscount, getPoliticalTaxEfficiency } from "@/model/political/political-modifiers";
import type { State } from "@/model/political/states-generator";
import { getStateReligionEffects } from "@/model/society/religion-modifiers";
import type { Deal } from "@/types/economy";
import { rn } from "@/utils/number-utils";
import { Corruption } from "./corruption";
import { DEAL_KINDS } from "./deals";
import { Markets } from "./markets-generator";
import { TradeDiplomacy } from "./trade-diplomacy";
import { TradeTraffic } from "./trade-traffic";

export type TariffRate = number | "embargo";

/** What states charge, from their settings, and what they collected in the last run */
class TaxesModule {
  /** Adds up the deals' taxes, poll tax, land tax, fees and adjustments, into each state's accounts and treasury */
  collect(): void {
    const { states } = pack;
    if (!states?.length) return;
    const { salesTax, tariffs, exportDuties } = this.getTaxesByState();

    const pollTax = this.getPollTax().paid;
    const landTax = this.getLandTax();
    const transitTolls = this.getTransitTolls();
    const marketFees = this.getMarketFees();
    for (const state of states) {
      if (!state.i || state.removed) continue;
      const { budget, adjustments, subsidies } = state.economy;
      const chan = getTaxLawChannelMultipliers(state);
      const rawBase =
        (salesTax[state.i] || 0) * chan.sales +
        (exportDuties?.[state.i] || 0) +
        (tariffs[state.i] || 0) * chan.tariffs +
        (landTax[state.i] || 0) * chan.land +
        (transitTolls[state.i] || 0) +
        (pollTax[state.i] || 0) * chan.poll +
        (marketFees[state.i] || 0) * chan.marketFees;
      const rawTaxes = rawBase + (chan.incomeLevy > 0 ? rn(rawBase * chan.incomeLevy * 1.4, 2) : 0);
      const collected = rn(rawTaxes * getPoliticalTaxEfficiency(state) + sum(adjustments, line => line.value), 2);
      const expenses = sum(EXPENSES.map(expense => budget[expense]));
      const corruption = Corruption.ofState(state, collected);
      const pocketed = rn((Math.max(0, collected) * expenses * corruption) / 10000, 2); // officials' cut of each expense
      const subsidyShare = getTotalSubsidyShare(subsidies);
      const subsidySpent = subsidyShare ? rn((Math.max(0, collected) * subsidyShare) / 100, 2) : 0;
      const welfareEffects = getWelfareLawEffects(state);
      const welfareSpent = welfareEffects.upkeepShare ? rn(Math.max(0, collected) * welfareEffects.upkeepShare, 2) : 0;
      const titheShare = getStateReligionEffects(state).titheShare;
      const titheSpent = titheShare > 0 ? rn(Math.max(0, collected) * titheShare, 2) : 0;
      const seigniorage = rn(Math.max(0, collected) * (state.economy.mintingRate || 0) * 0.6, 2);
      const institutionSpent = this.getInstitutionDailyUpkeep(state, collected);
      const armyPayroll = this.getArmyDailyPayroll(state);
      state.economy.collected = collected;
      state.economy.pocketed = pocketed;
      state.economy.subsidySpent = subsidySpent;
      state.economy.welfareSpent = welfareSpent;
      state.economy.titheSpent = titheSpent;
      state.economy.seigniorage = seigniorage;
      state.economy.institutionSpent = institutionSpent;
      state.economy.armyPayroll = armyPayroll;
      state.economy.treasury = rn(
        collected +
          seigniorage -
          pocketed -
          sum(Object.values(state.economy.spent)) -
          subsidySpent -
          welfareSpent -
          titheSpent -
          institutionSpent -
          armyPayroll,
        2
      );
    }
  }

  getInstitutionDailyUpkeep(state: State | undefined, collected = state?.economy?.collected || 0): number {
    const inst = state?.politics?.institutions;
    if (!inst) return 0;
    const totalTiers = Object.values(inst).reduce((acc, tier) => acc + Math.max(0, tier || 0), 0);
    if (totalTiers <= 0) return 0;
    const posCol = Math.max(0, collected);
    return rn(Math.min(Math.max(totalTiers * 0.4, posCol * 0.25), totalTiers * (0.4 + posCol * 0.008)), 2);
  }

  getArmyDailyPayroll(state: State | undefined): number {
    if (!state?.i || state.removed || !state.military?.length) return 0;
    let troops = 0;
    for (const reg of state.military) troops += reg?.a || 0;
    if (troops <= 0) return 0;
    const milLawMult = Math.max(0.65, 1 + (computeLawModifiers(state).militaryUpkeepMod || 0));
    const warMult = state.diplomacy?.includes("Enemy") ? 1.4 : 1;
    return rn((troops / 1000) * 1.2 * milLawMult * warMult, 2);
  }

  getTaxesByState(): { salesTax: number[]; tariffs: number[]; exportDuties?: number[] } {
    const salesTax: number[] = [];
    const tariffs: number[] = [];
    const exportDuties: number[] = [];
    for (const deal of pack.deals) {
      const [, , , , , , tax, tariff] = deal;
      const { taxState, tariffState } = this.getTaxStates(deal);
      if (tax) {
        const { own, market } = this.getMarketStates(deal);
        const otherState = taxState === own ? market : own;
        const exportRate = this.isForeign(own, market) ? this.getEffectiveExportDuty(taxState, otherState) : 0;
        if (exportRate > 0) {
          const salesRate = pack.states?.[taxState]?.economy.salesTax ?? 0;
          const totalRate = salesRate + exportRate;
          const exportShare = totalRate > 0 ? (tax * exportRate) / totalRate : 0;
          salesTax[taxState] = (salesTax[taxState] || 0) + (tax - exportShare);
          exportDuties[taxState] = (exportDuties[taxState] || 0) + exportShare;
        } else {
          salesTax[taxState] = (salesTax[taxState] || 0) + tax;
        }
      }
      if (tariff) tariffs[tariffState] = (tariffs[tariffState] || 0) + tariff;
    }
    return { salesTax, tariffs, exportDuties };
  }

  /** Land tax paid in the last run on rural produce earnings, by state */
  getLandTax(): number[] {
    const paid: number[] = [];
    for (const market of pack.markets ?? [])
      for (const [stateId, amount] of market?.rural?.landTax ?? []) paid[stateId] = (paid[stateId] || 0) + amount;
    return paid;
  }

  /** Poll tax owed and paid last run, by state: rural people pay as far as their money goes */
  getPollTax(): { owed: number[]; paid: number[] } {
    const owed: number[] = [];
    const paid: number[] = [];
    const add = (stateId: number, owes: number, pays: number) => {
      owed[stateId] = (owed[stateId] || 0) + owes;
      paid[stateId] = (paid[stateId] || 0) + pays;
    };
    for (const burg of pack.burgs ?? [])
      if (burg?.i && !burg.removed && burg.pollTaxPaid) add(burg.state || 0, burg.pollTaxPaid, burg.pollTaxPaid);
    for (const market of pack.markets ?? [])
      for (const [stateId, owes, pays] of market?.rural?.pollTax ?? []) add(stateId, owes, pays);
    return { owed, paid };
  }

  /** Market fees paid in the last run, by the state of each market's center */
  getMarketFees(): number[] {
    const paid: number[] = [];
    for (const market of pack.markets ?? []) {
      if (!market?.feePaid) continue;
      const stateId = Markets.getState(market);
      paid[stateId] = (paid[stateId] || 0) + market.feePaid;
    }
    return paid;
  }

  /** The states a deal's sales tax and tariff go to: the seller's, and the importer's market's */
  getTaxStates(deal: Deal): { taxState: number; tariffState: number } {
    const [burgId, , , kind] = deal;
    const { own, market } = this.getMarketStates(deal);
    return kind === DEAL_KINDS.sale
      ? { taxState: pack.burgs[burgId]?.state || 0, tariffState: market }
      : { taxState: market, tariffState: own };
  }

  /** Only an import may pay a tariff */
  isImport(deal: Deal): boolean {
    const { own, market } = this.getMarketStates(deal);
    return deal[7] > 0 || this.isForeign(own, market);
  }

  /** The rate of the deal's tariff: the importer's on goods from the other market's state */
  getDealTariffRate(deal: Deal): number {
    const [, , goodId, kind] = deal;
    const { own, market } = this.getMarketStates(deal);
    return kind === DEAL_KINDS.sale ? this.getTariffRate(market, own, goodId) : this.getTariffRate(own, market, goodId);
  }

  getSalesTax(burg?: { state?: number }): number {
    const stateId = burg?.state || 0;
    if (!stateId) return 0;
    return pack.states?.[stateId]?.economy.salesTax ?? 0;
  }

  getLandTaxRate(stateId: number): number {
    const state = pack.states?.[stateId];
    return stateId && state && !state.removed ? state.economy.landTax || 0 : 0;
  }

  getExportDuty(stateId: number): number {
    const state = pack.states?.[stateId];
    return stateId && state && !state.removed ? state.economy.exportDuty || 0 : 0;
  }

  getEffectiveExportDuty(exporterStateId: number, importerStateId: number): number {
    return TradeDiplomacy.getEffectiveExportDuty(exporterStateId, importerStateId, this.getExportDuty(exporterStateId));
  }

  getTransitTollRate(stateId: number): number {
    const state = pack.states?.[stateId];
    return stateId && state && !state.removed ? state.economy.transitToll || 0 : 0;
  }

  /** Daily transit toll revenue earned by states on third-party trade */
  getTransitTolls(): number[] {
    if (!(pack.states ?? []).some(s => s?.i && !s.removed && (s.economy?.transitToll || 0) > 0)) return [];
    return TradeTraffic.getTransitRevenueByState();
  }

  /** The poll tax a state charges people at its rate; neutrals charge none */
  getPollTaxDue(stateId: number, people: number): number {
    const state = pack.states?.[stateId];
    return stateId && state && !state.removed ? (state.economy.pollTax || 0) * people : 0;
  }

  /** Trade between two states; neutral lands are no state: no tariff, embargo or import carriage */
  isForeign(stateA: number, stateB: number): boolean {
    return Boolean(stateA && stateB && stateA !== stateB);
  }

  /** The importer state's rate on the good from the exporter state, 0 under an embargo */
  getTariffRate(importerStateId: number, exporterStateId: number, goodId: number): number {
    const rate = this.findTariff(importerStateId, exporterStateId, goodId);
    return rate === "embargo" ? 0 : rate;
  }

  /** Any matching embargo or sanctions, customs union / FTA exemption, else most specific tariff and CET floor */
  findTariff(importerStateId: number, exporterStateId: number, goodId: number): TariffRate {
    const importer = pack.states[importerStateId];
    if (!this.isForeign(importerStateId, exporterStateId) || !importer || importer.removed) return 0;
    if (TradeDiplomacy.isBlocked(importerStateId, exporterStateId)) return "embargo";
    if (TradeDiplomacy.sameCustomsUnion(importerStateId, exporterStateId)) return 0;
    const pact = TradeDiplomacy.getTradePact(importerStateId, exporterStateId);
    if (pact === "freeTrade") return 0;

    let rate = 0;
    let rank = -1;
    for (const { states, goods, rate: ruleRate } of importer.economy.tariffs) {
      if (states !== "all" && !states.includes(exporterStateId)) continue;
      if (goods !== "all" && !goods.includes(goodId)) continue;
      if (ruleRate === "embargo") return "embargo";
      const ruleRank = (states === "all" ? 0 : 2) + (goods === "all" ? 0 : 1);
      if (ruleRank >= rank) [rate, rank] = [ruleRate, ruleRank];
    }

    if (rank <= 1) {
      const union = TradeDiplomacy.getStateUnion(importerStateId);
      if (union) rate = Math.max(rate, union.externalTariff);
    }
    if (pact === "preferential") rate = rn(rate * 0.5, 4);
    if (rate > 0) {
      const polDiscount = getDiplomaticTradeDiscount(importerStateId, exporterStateId);
      if (polDiscount > 0) rate = rn(rate * (1 - polDiscount), 4);
    }
    return rate;
  }

  /** A burg that lost its market since the run stays in its own state until the next one */
  private getMarketStates([burgId, marketId]: Deal): { own: number; market: number } {
    const burg = pack.burgs[burgId];
    const own = burg && Markets.ofBurg(burg);
    return {
      own: own ? Markets.getState(own) : burg?.state || 0,
      market: Markets.getState(Markets.get(marketId))
    };
  }
}

export const Taxes = new TaxesModule();

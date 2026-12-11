import { getTotalSubsidyShare, noSubsidies } from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Goods } from "@/model/economy/goods-generator";
import { Output } from "@/model/economy/output";
import { Production } from "@/model/economy/production-generator";
import { StateOrders } from "@/model/economy/state-orders";
import { Taxes } from "@/model/economy/taxes";
import { Pack } from "@/model/graph/pack-generator";
import { Autonomy } from "@/model/political/autonomy";
import { advanceSubjectIntegrations } from "@/model/political/devolution";
import { Diplomacy } from "@/model/political/diplomacy";
import { computeLawModifiers, getPolicingShockMitigation, getWelfareLawEffects } from "@/model/political/law-modifiers";
import { advanceMilitaryRecruitment } from "@/model/political/military-recruitment";
import { Politics } from "@/model/political/politics";
import { Regions } from "@/model/political/regions";
import { Stability } from "@/model/political/stability";
import { levies, MAX_MINTING_RATE, type State } from "@/model/political/states-generator";
import { LivingReligions } from "@/model/society/living-religions";
import { getOfficialReligionId, getReligionById, getStateReligionEffects } from "@/model/society/religion-modifiers";
import type { BankingHubRank, EconomicShock, MarketCarryOver, StateEconomySnapshot } from "@/types/economy";
import type { SecessionRecord } from "@/types/politics";
import { t } from "@/utils/i18n";
import { minmax, rn } from "@/utils/number-utils";
import { advanceStateInvestments } from "./state-investment";

export const DAYS_PER_MONTH = 30;
export const ANNUAL_GDP_DAYS = 360;
export const DEBT_CEILING_RATIO = 3.0;
export const DEBT_RECOVERY_RATIO = 2.4;
export const DEBT_RESTRUCTURE_RATIO = 4.2;
export const MAX_HISTORY_POINTS = 24;

export type SimulationPhaseId = "economy" | "fiscal" | "demographics" | "politics" | "diplomacy" | "render";

export const SIMULATION_PHASES: readonly { id: SimulationPhaseId; label: () => string }[] = [
  { id: "economy", label: () => t("Simulating production, markets & trade") },
  { id: "fiscal", label: () => t("Settling banking, sovereign debt & inflation") },
  { id: "demographics", label: () => t("Updating demographics & world shocks") },
  { id: "politics", label: () => t("Advancing internal politics, estates & unrest") },
  { id: "diplomacy", label: () => t("Resolving diplomacy, wars & military clashes") },
  { id: "render", label: () => t("Refreshing map layers & ledgers") }
];

export type SimulationProgress = {
  stepIndex: number;
  totalSteps: number;
  monthsPerStep: number;
  cycleNumber: number;
  phase: SimulationPhaseId;
  phaseLabel: string;
  percent: number;
};

export type SimulationStepResult = {
  cyclesRun: number;
  monthsAdvanced: number;
  spawnedShocks: EconomicShock[];
  defaults: number[];
  restructurings: number[];
  repudiations: number[];
  unlockedDeposits: number;
  prospectedDeposits?: number;
  expandedProvinces?: number;
  recruitedStates?: number;
  recruitedTroops?: number;
  integratedSubjects?: number;
  politicalCrises: number[];
  secessions: SecessionRecord[];
};

export type SimulationStepOptions = {
  monthsPerStep?: number;
  rollShocks?: boolean;
  rng?: () => number;
};

export type SimulationAsyncOptions = SimulationStepOptions & {
  onProgress?: (progress: SimulationProgress) => void | Promise<void>;
};

type StepTrackers = {
  spawnedShocks: EconomicShock[];
  defaultSet: Set<number>;
  restructureSet: Set<number>;
  repudiationSet: Set<number>;
  crisisSet: Set<number>;
  secessions: SecessionRecord[];
  unlockedDeposits: number;
  prospectedDeposits: number;
  expandedProvinces: number;
  recruitedStates: number;
  recruitedTroops: number;
  integratedSubjects: number;
};

class EconomySimulationModule {
  private devAcc = new WeakMap<object, Float32Array>();
  getClock(): { cycle: number; months: number } {
    const root = pack.states?.[0]?.economy;
    return { cycle: root?.simCycle || 0, months: root?.simMonths || 0 };
  }

  isAutoShocks(): boolean {
    return pack.states?.[0]?.economy?.autoShocks !== false;
  }

  setAutoShocks(enabled: boolean): void {
    const root = pack.states?.[0]?.economy;
    if (!root) return;
    root.autoShocks = enabled;
    Pack.markChanged();
  }

  getBankingHubs(cache?: {
    stabilityByState?: Map<number, number>;
    corruptionByState?: Map<number, number>;
  }): BankingHubRank[] {
    const debtorsByLender = new Map<number, number[]>();
    for (const other of pack.states ?? []) {
      const lender = other?.economy?.lenderStateId;
      if (!other?.i || other.removed || !lender || (other.economy?.debt || 0) <= 0) continue;
      let list = debtorsByLender.get(lender);
      if (!list) {
        list = [];
        debtorsByLender.set(lender, list);
      }
      list.push(other.i);
    }

    const candidates: {
      state: State;
      liquidity: number;
      stability: number;
      corruption: number;
      debtors: number[];
    }[] = [];

    for (const state of pack.states ?? []) {
      if (!state || !levies(state) || state.economy.fiscalCrisis) continue;
      let corruption = cache?.corruptionByState?.get(state.i);
      if (corruption === undefined) {
        corruption = Corruption.ofState(state, state.economy.collected || 0);
        cache?.corruptionByState?.set(state.i, corruption);
      }
      if (corruption > 30) continue;
      const acc = Accounts.ofState(state.i);
      const liquidity = acc?.strata?.bankingLiquidity ?? acc?.trade ?? 0;
      if (liquidity <= 0) continue;
      let stability = cache?.stabilityByState?.get(state.i);
      if (stability === undefined) {
        stability = Stability.get(state.i)?.stability ?? 0.5;
        cache?.stabilityByState?.set(state.i, stability);
      }
      const debtors = debtorsByLender.get(state.i) ?? [];
      candidates.push({ state, liquidity, stability, corruption, debtors });
    }

    const maxLiquidity = Math.max(1, ...candidates.map(c => c.liquidity));
    return candidates
      .map(c => {
        const liqShare = c.liquidity / maxLiquidity;
        const corrScore = minmax(1 - c.corruption / 30, 0, 1);
        const score = rn((liqShare * 0.55 + c.stability * 0.25 + corrScore * 0.2) * 100, 1);
        return {
          stateId: c.state.i,
          stateName: c.state.fullName || c.state.name,
          color: c.state.color || "#ccc",
          score,
          bankingLiquidity: rn(c.liquidity, 2),
          interestEarned: rn(c.state.economy.interestEarned || 0, 2),
          debtorCount: c.debtors.length,
          debtorStates: c.debtors
        };
      })
      .sort((a, b) => b.score - a.score || b.bankingLiquidity - a.bankingLiquidity);
  }

  computeBorrowingRate(
    stateId: number,
    debtToGdp: number,
    cachedStability?: number,
    cachedCorruption?: number
  ): number {
    const state = pack.states?.[stateId];
    if (!state) return 0.08;
    const stab = cachedStability ?? Stability.get(stateId)?.stability ?? 0.5;
    const corr = cachedCorruption ?? Corruption.ofState(state, state.economy.collected || 0);
    const penalty = state.economy.creditPenalty || 0;
    const polPrem = Politics.getPoliticalBorrowingPremium(state);
    return minmax(
      0.04 + (1 - stab) * 0.08 + (corr / 100) * 0.08 + Math.min(0.15, debtToGdp * 0.04) + penalty + polPrem,
      0.03,
      0.42
    );
  }

  simulateMonth(opts?: SimulationStepOptions): SimulationStepResult {
    return this.step(1, { monthsPerStep: 1, ...opts });
  }

  simulateYear(opts?: SimulationStepOptions): SimulationStepResult {
    return this.step(4, { monthsPerStep: 3, ...opts });
  }

  simulateFiveYears(opts?: SimulationStepOptions): SimulationStepResult {
    return this.step(10, { monthsPerStep: 6, ...opts });
  }

  simulateMonthAsync(opts?: SimulationAsyncOptions): Promise<SimulationStepResult> {
    return this.stepAsync(1, { monthsPerStep: 1, ...opts });
  }

  simulateYearAsync(opts?: SimulationAsyncOptions): Promise<SimulationStepResult> {
    return this.stepAsync(4, { monthsPerStep: 3, ...opts });
  }

  simulateFiveYearsAsync(opts?: SimulationAsyncOptions): Promise<SimulationStepResult> {
    return this.stepAsync(10, { monthsPerStep: 6, ...opts });
  }

  private runEconomyPhase(): void {
    const carryOver = this.snapshotMarketGoods();
    pack.deals = [];
    for (const market of pack.markets ?? []) if (market) market.goods = {};

    Production.produce({ carryOver, reuseRoutes: true });
    Taxes.collect();
  }

  private runFiscalPhase(monthsPerStep: number, nextCycle: number, trackers: StepTrackers): void {
    const root = pack.states?.[0]?.economy;
    const stabilityByState = new Map<number, number>();
    const corruptionByState = new Map<number, number>();
    for (const state of pack.states ?? []) {
      if (!state || !levies(state)) continue;
      corruptionByState.set(state.i, Corruption.ofState(state, state.economy.collected || 0));
      stabilityByState.set(state.i, Stability.get(state.i)?.stability ?? 0.5);
    }

    const hubs = this.getBankingHubs({ stabilityByState, corruptionByState });
    const eligibleHubs = hubs.filter(h => h.score >= 35);
    const hubScoreById = new Map(hubs.map(h => [h.stateId, h.score]));

    for (const state of pack.states ?? []) {
      if (!state || !levies(state)) continue;
      state.economy.interestEarned = 0;
      state.economy.interestPaid = 0;
    }

    for (const state of pack.states ?? []) {
      if (!state || !levies(state)) continue;
      const acc = Accounts.ofState(state.i);
      const trade = Accounts.getTrade(state.i);
      const gdp = acc?.product || 0;
      const prevReserve = state.economy.treasuryReserve ?? 0;
      const prevDebt = state.economy.debt ?? 0;
      let prevLender = state.economy.lenderStateId || 0;
      const annualGdp = Math.max(gdp * ANNUAL_GDP_DAYS, 10);
      const prevRatio = prevDebt / annualGdp;
      const annualRate = this.computeBorrowingRate(
        state.i,
        prevRatio,
        stabilityByState.get(state.i),
        corruptionByState.get(state.i)
      );
      let interestDue = prevDebt * annualRate * (monthsPerStep / 12);

      // War against your foreign creditor repudiates debt service and breaks credit ties
      if (prevDebt > 0 && prevLender > 0 && state.diplomacy?.[prevLender] === "Enemy") {
        const creditorName = pack.states?.[prevLender]?.name || `#${prevLender}`;
        EconomicShocks.logEvent(
          nextCycle,
          "plagueStrike",
          t("Debt Repudiation: {{debtor}}", { debtor: state.name }),
          t("Suspended vs {{creditor}}", { creditor: creditorName })
        );
        prevLender = 0;
        interestDue = 0;
        trackers.repudiationSet.add(state.i);
      }

      const collected = Math.max(0, state.economy.collected || 0);
      const prevMintRate = minmax(state.economy.mintingRate || 0, 0, MAX_MINTING_RATE);
      const includedSeig = state.economy.seigniorage ?? rn(collected * prevMintRate * 0.6, 2);
      const nonMintTreasury = (state.economy.treasury || 0) - includedSeig;
      const baseFlow = nonMintTreasury * DAYS_PER_MONTH * monthsPerStep - interestDue;

      let mintingRate = prevMintRate;
      if (!state.economy.manualMinting && !state.lock) {
        if (prevReserve <= 0 && baseFlow < 0 && (prevDebt > 0 || Math.abs(baseFlow) > annualGdp * 0.02)) {
          const deficitRatio = Math.min(
            1,
            Math.abs(baseFlow) / Math.max(1, collected * DAYS_PER_MONTH * monthsPerStep)
          );
          const targetMint = rn(
            minmax(0.03 + deficitRatio * 0.12 + (state.economy.fiscalCrisis ? 0.1 : 0), 0.03, 0.25),
            2
          );
          mintingRate = rn(minmax(mintingRate + (targetMint - mintingRate) * 0.5, 0, MAX_MINTING_RATE), 2);
        } else if (prevReserve + baseFlow > 0 && mintingRate > 0) {
          mintingRate = rn(Math.max(0, mintingRate - 0.04 * monthsPerStep), 2);
        }
        state.economy.mintingRate = mintingRate;
      }

      const seigniorage = collected * mintingRate * 0.6 * DAYS_PER_MONTH * monthsPerStep;
      const dailySeig = rn(collected * mintingRate * 0.6, 2);
      state.economy.seigniorage = dailySeig;
      const netFlow = baseFlow + seigniorage;

      let reserve = prevReserve;
      let debt = prevDebt;
      if (prevReserve + netFlow >= 0) {
        const avail = prevReserve + netFlow;
        const repay = debt > 0 ? Math.min(debt, avail * 0.5) : 0;
        debt = rn(debt - repay, 2);
        reserve = rn(avail - repay, 2);
      } else {
        const borrowed = -(prevReserve + netFlow);
        debt = rn(debt + borrowed, 2);
        reserve = 0;
      }

      let lenderStateId = 0;
      if (debt > 0) {
        const domLiq = acc?.strata?.bankingLiquidity ?? 0;
        const existingHub = prevLender ? pack.states?.[prevLender] : undefined;
        const keepStickyHub = Boolean(
          prevLender > 0 &&
            existingHub &&
            !existingHub.removed &&
            !existingHub.economy?.fiscalCrisis &&
            state.diplomacy?.[prevLender] !== "Enemy" &&
            (hubScoreById.get(prevLender) ?? 0) >= 25
        );

        if (keepStickyHub && existingHub) {
          lenderStateId = prevLender;
          existingHub.economy.interestEarned = rn((existingHub.economy.interestEarned || 0) + interestDue, 2);
          existingHub.economy.treasuryReserve = rn((existingHub.economy.treasuryReserve || 0) + interestDue, 2);
        } else if (domLiq >= debt * 0.5 && !state.economy.fiscalCrisis) {
          lenderStateId = 0;
        } else {
          const foreignHub = eligibleHubs.find(h => h.stateId !== state.i && state.diplomacy?.[h.stateId] !== "Enemy");
          if (foreignHub) {
            lenderStateId = foreignHub.stateId;
            const lenderState = pack.states[lenderStateId];
            if (lenderState) {
              lenderState.economy.interestEarned = rn((lenderState.economy.interestEarned || 0) + interestDue, 2);
              lenderState.economy.treasuryReserve = rn((lenderState.economy.treasuryReserve || 0) + interestDue, 2);
            }
          }
        }
      }

      let creditPenalty = Math.max(0, (state.economy.creditPenalty || 0) - 0.004 * monthsPerStep);
      let defaultCycles = state.economy.defaultCycles || 0;
      let debtToGdp = debt / annualGdp;
      let fiscalCrisis = Boolean(state.economy.fiscalCrisis);
      if (debtToGdp >= DEBT_CEILING_RATIO) {
        fiscalCrisis = true;
        defaultCycles++;
        trackers.defaultSet.add(state.i);
        this.enforceAusterity(state);

        // Debt restructuring relief prevents permanent mathematical lock-in
        const trapUnpayable =
          defaultCycles >= 3 && interestDue > Math.max(0, nonMintTreasury + dailySeig) * DAYS_PER_MONTH * monthsPerStep;
        if (debtToGdp >= DEBT_RESTRUCTURE_RATIO || trapUnpayable) {
          const haircut = rn(debt * 0.45, 2);
          debt = rn(debt - haircut, 2);
          debtToGdp = debt / annualGdp;
          creditPenalty = rn(Math.min(0.16, creditPenalty + 0.08), 4);
          defaultCycles = 0;
          if (lenderStateId > 0 && pack.states?.[lenderStateId]) {
            const lender = pack.states[lenderStateId];
            const writeDown = rn(Math.min((lender.economy.treasuryReserve || 0) * 0.3, haircut * 0.25), 2);
            if (writeDown > 0)
              lender.economy.treasuryReserve = rn((lender.economy.treasuryReserve || 0) - writeDown, 2);
          }
          trackers.restructureSet.add(state.i);
          EconomicShocks.logEvent(
            nextCycle,
            "plagueStrike",
            t("Debt Restructuring: {{state}}", { state: state.name }),
            t("-45% principal (-{{cut}})", { cut: haircut })
          );
        }
      } else if (fiscalCrisis && debtToGdp < DEBT_RECOVERY_RATIO && netFlow >= 0) {
        fiscalCrisis = false;
        defaultCycles = 0;
      } else if (!fiscalCrisis) {
        defaultCycles = 0;
      }

      const prevInfl = state.economy.inflation ?? 0;
      const debtInfl = debtToGdp > 0.15 ? Math.min(0.08, (debtToGdp - 0.15) * 0.03) : 0;
      let shockInfl = 0;
      for (const shock of EconomicShocks.getForState(state.i)) {
        if (shock.type === "harvestBlight" || shock.type === "plagueStrike" || shock.type === "mineralRush")
          shockInfl += 0.02 * shock.severity;
        else if (shock.type === "bumperHarvest") shockInfl -= 0.015 * shock.severity;
      }
      shockInfl = minmax(shockInfl, -0.03, 0.06);
      const targetInfl = Math.max(0, mintingRate * 0.85 + (fiscalCrisis ? 0.08 : 0) + debtInfl + shockInfl);
      const decay = 0.88 ** monthsPerStep;
      const inflation = rn(
        minmax(prevInfl * decay + targetInfl * (1 - decay) + mintingRate * 0.08 * monthsPerStep, 0, 1),
        4
      );

      state.economy.treasuryReserve = reserve;
      state.economy.debt = debt;
      state.economy.interestRate = rn(annualRate, 4);
      state.economy.interestPaid = rn(interestDue, 2);
      state.economy.lenderStateId = lenderStateId;
      state.economy.fiscalCrisis = fiscalCrisis;
      state.economy.defaultCycles = defaultCycles;
      state.economy.creditPenalty = rn(creditPenalty, 4);
      state.economy.inflation = inflation;
      this.adjustAiFiscalPolicy(state, annualGdp, debtToGdp, nonMintTreasury + dailySeig, monthsPerStep);

      const snapshot: StateEconomySnapshot = {
        cycle: nextCycle,
        gdp: rn(gdp, 2),
        treasuryReserve: reserve,
        debt,
        tradeBalance: rn(trade.exports - trade.imports, 2),
        inflation,
        prosperity: rn((acc?.prosperity ?? 0) * 100, 1)
      };
      state.economy.history ??= [];
      state.economy.history.push(snapshot);
      if (state.economy.history.length > MAX_HISTORY_POINTS) {
        state.economy.history = state.economy.history.slice(-MAX_HISTORY_POINTS);
      }
    }

    if (root) {
      root.simCycle = nextCycle;
      root.simMonths = (root.simMonths || 0) + monthsPerStep;
    }
  }

  private runDemographicsAndShocksPhase(
    monthsPerStep: number,
    nextCycle: number,
    shouldRoll: boolean,
    rng: () => number,
    trackers: StepTrackers
  ): void {
    EconomicShocks.applyStepEffects(monthsPerStep);
    trackers.unlockedDeposits += this.applyDemographicAndDevelopmentDrift(monthsPerStep);
    const inv = advanceStateInvestments(monthsPerStep, nextCycle, rng);
    trackers.prospectedDeposits += inv.prospectedDeposits;
    trackers.expandedProvinces += inv.expandedProvinces;
    EconomicShocks.tick(monthsPerStep);
    const rollChance = Math.min(0.65, 0.2 + monthsPerStep * 0.12);
    if (shouldRoll && rng() < rollChance) {
      const spawned = EconomicShocks.rollRandom(nextCycle, rng);
      if (spawned) trackers.spawnedShocks.push(spawned);
    }
  }

  private runPoliticsPhase(monthsPerStep: number, nextCycle: number, rng: () => number, trackers: StepTrackers): void {
    // Remit confessional tithes to Spiritual Head's seat reserve before advancing living religions
    for (const st of pack.states ?? []) {
      if (!st?.i || st.removed || !st.economy?.titheSpent) continue;
      const offId = getOfficialReligionId(st);
      const seatId = getReligionById(offId)?.living?.headOfFaith?.seatStateId;
      if (!seatId || seatId === st.i) continue;
      const seatState = pack.states?.[seatId];
      if (!seatState?.i || seatState.removed) continue;
      const remittance = rn(Math.min(500, st.economy.titheSpent * 0.4 * monthsPerStep * 30), 2);
      if (remittance > 0) {
        seatState.economy.treasuryReserve = rn((seatState.economy.treasuryReserve || 0) + remittance, 2);
      }
    }
    LivingReligions.advanceCycle(monthsPerStep, nextCycle, rng);
    const polRes = Politics.advanceCycle(monthsPerStep, nextCycle, rng);
    for (const c of polRes.crises) trackers.crisisSet.add(c);
    trackers.secessions.push(...polRes.secessions);
  }

  private runDiplomacyPhase(monthsPerStep: number, nextCycle: number, rng: () => number, trackers: StepTrackers): void {
    Diplomacy.advanceCycle(monthsPerStep, nextCycle, rng);
    const integ = advanceSubjectIntegrations(monthsPerStep, nextCycle);
    trackers.integratedSubjects += integ.completed.length;
    const rec = advanceMilitaryRecruitment(monthsPerStep, nextCycle, rng);
    trackers.recruitedStates += rec.recruitedStates;
    trackers.recruitedTroops += rec.recruitedTroops;
    Pack.markChanged();
  }

  private finalizeTrackers(count: number, monthsPerStep: number, trackers: StepTrackers): SimulationStepResult {
    return {
      cyclesRun: count,
      monthsAdvanced: count * monthsPerStep,
      spawnedShocks: trackers.spawnedShocks,
      defaults: Array.from(trackers.defaultSet),
      restructurings: Array.from(trackers.restructureSet),
      repudiations: Array.from(trackers.repudiationSet),
      unlockedDeposits: trackers.unlockedDeposits,
      prospectedDeposits: trackers.prospectedDeposits,
      expandedProvinces: trackers.expandedProvinces,
      recruitedStates: trackers.recruitedStates,
      recruitedTroops: trackers.recruitedTroops,
      integratedSubjects: trackers.integratedSubjects,
      politicalCrises: Array.from(trackers.crisisSet),
      secessions: trackers.secessions
    };
  }

  step(steps: number, opts?: SimulationStepOptions): SimulationStepResult {
    const count = Math.max(1, Math.round(steps));
    const monthsPerStep = Math.max(1, opts?.monthsPerStep ?? 1);
    const shouldRoll = opts?.rollShocks ?? this.isAutoShocks();
    const rng = opts?.rng ?? Math.random;
    const trackers: StepTrackers = {
      spawnedShocks: [],
      defaultSet: new Set(),
      restructureSet: new Set(),
      repudiationSet: new Set(),
      crisisSet: new Set(),
      secessions: [],
      unlockedDeposits: 0,
      prospectedDeposits: 0,
      expandedProvinces: 0,
      recruitedStates: 0,
      recruitedTroops: 0,
      integratedSubjects: 0
    };
    const root = pack.states?.[0]?.economy;

    for (let s = 0; s < count; s++) {
      const nextCycle = (root?.simCycle || 0) + 1;
      this.runEconomyPhase();
      this.runFiscalPhase(monthsPerStep, nextCycle, trackers);
      this.runDemographicsAndShocksPhase(monthsPerStep, nextCycle, shouldRoll, rng, trackers);
      this.runPoliticsPhase(monthsPerStep, nextCycle, rng, trackers);
      this.runDiplomacyPhase(monthsPerStep, nextCycle, rng, trackers);
    }

    return this.finalizeTrackers(count, monthsPerStep, trackers);
  }

  async stepAsync(steps: number, opts?: SimulationAsyncOptions): Promise<SimulationStepResult> {
    const count = Math.max(1, Math.round(steps));
    const monthsPerStep = Math.max(1, opts?.monthsPerStep ?? 1);
    const shouldRoll = opts?.rollShocks ?? this.isAutoShocks();
    const rng = opts?.rng ?? Math.random;
    const onProgress = opts?.onProgress;
    const trackers: StepTrackers = {
      spawnedShocks: [],
      defaultSet: new Set(),
      restructureSet: new Set(),
      repudiationSet: new Set(),
      crisisSet: new Set(),
      secessions: [],
      unlockedDeposits: 0,
      prospectedDeposits: 0,
      expandedProvinces: 0,
      recruitedStates: 0,
      recruitedTroops: 0,
      integratedSubjects: 0
    };
    const root = pack.states?.[0]?.economy;
    const totalSubSteps = count * 5;

    const emit = async (stepIndex: number, cycleNumber: number, subIndex: number, phaseIdx: number) => {
      if (!onProgress) return;
      const desc = SIMULATION_PHASES[phaseIdx];
      await onProgress({
        stepIndex,
        totalSteps: count,
        monthsPerStep,
        cycleNumber,
        phase: desc.id,
        phaseLabel: desc.label(),
        percent: Math.min(94, Math.round((subIndex / totalSubSteps) * 94))
      });
    };

    for (let s = 0; s < count; s++) {
      const nextCycle = (root?.simCycle || 0) + 1;
      const base = s * 5;
      await emit(s + 1, nextCycle, base, 0);
      this.runEconomyPhase();

      await emit(s + 1, nextCycle, base + 1, 1);
      this.runFiscalPhase(monthsPerStep, nextCycle, trackers);

      await emit(s + 1, nextCycle, base + 2, 2);
      this.runDemographicsAndShocksPhase(monthsPerStep, nextCycle, shouldRoll, rng, trackers);

      await emit(s + 1, nextCycle, base + 3, 3);
      this.runPoliticsPhase(monthsPerStep, nextCycle, rng, trackers);

      await emit(s + 1, nextCycle, base + 4, 4);
      this.runDiplomacyPhase(monthsPerStep, nextCycle, rng, trackers);
    }

    return this.finalizeTrackers(count, monthsPerStep, trackers);
  }

  resetHistory(): void {
    const root = pack.states?.[0]?.economy;
    if (root) {
      root.simCycle = 0;
      root.simMonths = 0;
      delete root.shocks;
      delete root.shockLog;
    }
    const polRoot = pack.states?.[0]?.politics;
    if (polRoot) {
      delete polRoot.politicalLog;
      delete polRoot.worldHistory;
    }
    const dipRoot = pack.states?.[0]?.worldDiplomacy;
    const removedCoalitionIds = new Set<string>();
    if (dipRoot) {
      dipRoot.log = [];
      dipRoot.wars = [];
      dipRoot.crises = [];
      dipRoot.worldHistory = [];
      dipRoot.warHistory = [];
      dipRoot.crisisHistory = [];
      dipRoot.cycle = 0;
      if (dipRoot.blocs) {
        for (const b of dipRoot.blocs) {
          if (b.kind === "coalition") removedCoalitionIds.add(b.id);
        }
        dipRoot.blocs = dipRoot.blocs.filter(b => b.kind !== "coalition");
      }
    }
    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed) continue;
      for (const reg of state.military ?? []) {
        if (reg.bx !== undefined) reg.x = reg.bx;
        if (reg.by !== undefined) reg.y = reg.by;
      }
      if (state.diplomacyMeta) {
        state.diplomacyMeta.infamy = 0;
        state.diplomacyMeta.warExhaustion = 0;
        if (state.diplomacyMeta.blocId && removedCoalitionIds.has(state.diplomacyMeta.blocId)) {
          delete state.diplomacyMeta.blocId;
        }
      }
      if (!state.economy) continue;
      delete state.economy.treasuryReserve;
      delete state.economy.debt;
      delete state.economy.interestRate;
      delete state.economy.interestPaid;
      delete state.economy.interestEarned;
      delete state.economy.lenderStateId;
      delete state.economy.fiscalCrisis;
      delete state.economy.defaultCycles;
      delete state.economy.creditPenalty;
      delete state.economy.inflation;
      delete state.economy.welfareSpent;
      delete state.economy.seigniorage;
      delete state.economy.institutionSpent;
      delete state.economy.armyPayroll;
      delete state.economy.lastMigrationNet;
      delete state.economy.lastUrbanizationNet;
      delete state.economy.history;
      if (!state.economy.manualMinting) delete state.economy.mintingRate;
    }
    Pack.markChanged();
  }

  /** Evolves population from prosperity/food/shocks and inches infrastructure-funded cell development forward */
  private applyDemographicAndDevelopmentDrift(monthsPerStep: number): number {
    const cells = pack.cells;
    if (!cells?.i?.length) return 0;

    const states = pack.states ?? [];
    const activeShocks = EconomicShocks.getActive();
    const stateRates = new Map<number, { urbanGrowth: number; ruralGrowth: number; devRate: number }>();

    for (const state of states) {
      if (!state?.i || state.removed) continue;
      const acc = Accounts.ofState(state.i);
      const pros = acc?.prosperity ?? 0.35;
      const afford = acc?.strata?.stapleAffordability ?? 0.85;
      const infra = StateOrders.getProvision(state, "infrastructure");
      const mfgShare = acc?.product ? (acc.manufacturing || 0) / acc.product : 0;
      const stateShocks = activeShocks.filter(s => !s.stateId || s.stateId === state.i);
      const shockMit = Math.min(0.55, getWelfareLawEffects(state).shockMitigation + getPolicingShockMitigation(state));
      let shockDrag = 0;
      for (const s of stateShocks) {
        if (s.type === "plagueStrike") shockDrag += 0.004 * s.severity * (1 - shockMit);
        else if (s.type === "harvestBlight") shockDrag += 0.0025 * s.severity * (1 - shockMit);
        else if (s.type === "bumperHarvest") shockDrag -= 0.0015 * s.severity;
      }

      const lawMods = computeLawModifiers(state);
      const relDevMod = getStateReligionEffects(state).devRateMod;
      const laborLaw = state.politics?.laws?.labor_land;
      const urbanFactor = laborLaw === "wage_factory_act" ? 1.35 : laborLaw === "serfdom" ? 0.85 : 1.15;
      const annualPopDelta = minmax(
        (pros - 0.35) * 0.025 +
          (afford - 0.7) * 0.015 -
          (state.economy.fiscalCrisis ? 0.006 : 0) -
          shockDrag +
          lawMods.popGrowthMod,
        -0.035,
        0.024
      );
      const stepFactor = monthsPerStep / 12;
      const ruralGrowth = annualPopDelta * stepFactor;
      const urbanGrowth = annualPopDelta * urbanFactor * stepFactor;
      const devRate =
        state.economy.fiscalCrisis || !cells.development
          ? 0
          : minmax(
              (infra * 0.45 + pros * 0.3 + mfgShare * 0.25) * 0.85 * Math.max(0.65, 1 + lawMods.devRateMod + relDevMod),
              0,
              1.15
            ) * stepFactor;
      stateRates.set(state.i, { urbanGrowth, ruralGrowth, devRate });
    }

    // Cross-border migration & refugee flow driven by migration, citizenship, serfdom & war
    const migScores = new Map<number, { pull: number; push: number; atWar: boolean; devGain: number }>();
    for (const state of states) {
      if (!state?.i || state.removed || state.form === "Anarchy") continue;
      const laws = state.politics?.laws;
      const acc = Accounts.ofState(state.i);
      const pros = acc?.prosperity ?? 0.35;
      const atWar = Boolean(state.diplomacy?.some(rel => rel === "Enemy"));
      let pull = (pros - 0.35) * 40;
      if (laws?.migration === "open_asylum") pull += 25;
      else if (laws?.migration === "chartered_settlement") pull += 6;
      else if (laws?.migration === "closed_borders") pull -= 45;
      if (laws?.citizenship === "multicultural_charter") pull += 14;
      if (laws?.press_speech === "free_press") pull += 6;

      let push = 0;
      if (atWar) push += 24;
      if (state.politics?.activeCrisis) push += 16;
      if (laws?.labor_land === "serfdom") push += 16;
      if (laws?.citizenship === "core_exclusivity") push += 10;
      if (state.economy.fiscalCrisis) push += 12;
      migScores.set(state.i, { pull, push, atWar, devGain: 0 });
    }

    const migNetDelta = new Map<number, number>();
    const stepFrac = monthsPerStep / 12;
    for (const donor of states) {
      if (!donor?.i || donor.removed) continue;
      if (donor.politics?.laws?.migration === "closed_borders") continue;
      const dScore = migScores.get(donor.i);
      if (!dScore || dScore.push < 14) continue;
      const eligibleNeighbors = (donor.neighbors ?? [])
        .map(id => states[id])
        .filter((n): n is NonNullable<typeof n> => {
          if (!n?.i || n.removed || n.politics?.laws?.migration === "closed_borders") return false;
          const nScore = migScores.get(n.i);
          return Boolean(nScore && nScore.pull - nScore.push > dScore.pull - dScore.push + 8);
        });
      if (!eligibleNeighbors.length) continue;

      const bestTarget = eligibleNeighbors.sort((a, b) => {
        const sb = migScores.get(b.i)!;
        const sa = migScores.get(a.i)!;
        return sb.pull - sb.push - (sa.pull - sa.push);
      })[0];
      const flow = minmax(dScore.push * 0.00025 * stepFrac, 0.001 * stepFrac, 0.012 * stepFrac);
      migNetDelta.set(donor.i, (migNetDelta.get(donor.i) || 0) - flow);
      migNetDelta.set(bestTarget.i, (migNetDelta.get(bestTarget.i) || 0) + flow);
      if (
        dScore.atWar &&
        bestTarget.politics?.laws?.migration === "open_asylum" &&
        bestTarget.politics?.laws?.press_speech === "free_press"
      ) {
        const tScore = migScores.get(bestTarget.i);
        if (tScore) tScore.devGain += 0.08 * stepFrac;
      }
    }

    for (const state of states) {
      if (!state?.i || state.removed) continue;
      const rates = stateRates.get(state.i);
      const delta = migNetDelta.get(state.i) || 0;
      const devGain = migScores.get(state.i)?.devGain || 0;
      if (rates && delta !== 0) {
        rates.ruralGrowth = rn(rates.ruralGrowth + delta * 0.85, 5);
        rates.urbanGrowth = rn(rates.urbanGrowth + delta * 1.15, 5);
      }
      if (rates && devGain > 0) rates.devRate += devGain;
      if (state.economy) state.economy.lastMigrationNet = rn(delta * 100, 3);
    }

    for (const state of states) {
      if (!state?.i || state.removed) continue;
      state.rural = 0;
      state.urban = 0;
    }
    const provinces = pack.provinces ?? [];
    for (const prov of provinces) {
      if (!prov?.i || prov.removed) continue;
      prov.rural = 0;
      prov.urban = 0;
    }

    for (const burg of pack.burgs ?? []) {
      if (!burg?.i || burg.removed) continue;
      const sId = burg.state || 0;
      if (sId) {
        const rates = stateRates.get(sId);
        if (rates && Math.abs(rates.urbanGrowth) >= 1e-5) {
          burg.population = rn(Math.max(0.2, (burg.population || 0.2) * (1 + rates.urbanGrowth)), 3);
        }
        const sObj = states[sId];
        if (sObj && !sObj.removed) {
          sObj.urban = (sObj.urban || 0) + (burg.population || 0);
          if ((burg.workingCapital || 0) > 0) {
            const atWar = Boolean(sObj.diplomacy?.some(rel => rel === "Enemy"));
            const infl = sObj.economy?.inflation || 0;
            const wcDecay = Math.min(0.25, (0.012 + (atWar ? 0.025 : 0) + infl * 0.04) * (monthsPerStep / 12));
            burg.workingCapital = rn(burg.workingCapital! * (1 - wcDecay), 2);
          }
        }
      }
      const pId = cells.province?.[burg.cell] || 0;
      const pObj = pId ? provinces[pId] : undefined;
      if (pObj && !pObj.removed) pObj.urban = (pObj.urban || 0) + (burg.population || 0);
    }

    let unlockedDeposits = 0;
    const devArr = cells.development;
    const popArr = cells.pop;
    let accArr = devArr ? this.devAcc.get(cells) : undefined;
    if (devArr && !accArr) {
      accArr = new Float32Array(cells.i.length);
      this.devAcc.set(cells, accArr);
    }

    for (const c of cells.i) {
      if ((cells.h?.[c] ?? 0) < 20) continue;
      const sId = cells.state?.[c] || 0;
      const rates = sId ? stateRates.get(sId) : undefined;
      let pop = popArr ? popArr[c] || 0 : 0;

      if (rates) {
        if (popArr && pop > 0 && Math.abs(rates.ruralGrowth) >= 1e-5) {
          pop = rn(Math.max(0.1, pop * (1 + rates.ruralGrowth)), 2);
          popArr[c] = pop;
        }

        if (devArr && accArr && rates.devRate > 0 && devArr[c] > 0 && devArr[c] < 100) {
          const burgBonus = cells.burg?.[c] ? 1.45 : 0.85;
          const devProvId = cells.province?.[c] || 0;
          const devProv = devProvId ? provinces[devProvId] : undefined;
          const devAutoMult = devProv ? Autonomy.getProvinceModifiers(devProv, states[sId]).devRateMult : 1;
          const devRegionMult = devProv
            ? Math.max(0.75, 1 + Regions.getProvinceModifiers(devProv, states[sId]).devRateMod)
            : 1;
          const nextAcc = accArr[c] + rates.devRate * burgBonus * devAutoMult * devRegionMult;
          if (nextAcc >= 1) {
            const stepUp = Math.floor(nextAcc);
            accArr[c] = nextAcc - stepUp;
            const prevDev = devArr[c];
            const newDev = Math.min(100, prevDev + stepUp);
            devArr[c] = newDev;
            const goodId = cells.good?.[c] || 0;
            const good = goodId ? Goods.get(goodId) : undefined;
            if (good?.discoveryThreshold && prevDev < good.discoveryThreshold && newDev >= good.discoveryThreshold) {
              if (!Output.isDepositDormant(good, c)) unlockedDeposits++;
            }
          } else {
            accArr[c] = nextAcc;
          }
        }
      }

      if (popArr && pop > 0) {
        const sObj = sId ? states[sId] : undefined;
        if (sObj && !sObj.removed) sObj.rural = (sObj.rural || 0) + pop;
        const pId = cells.province?.[c] || 0;
        const pObj = pId ? provinces[pId] : undefined;
        if (pObj && !pObj.removed) pObj.rural = (pObj.rural || 0) + pop;
      }
    }

    for (const state of states) {
      if (!state?.i || state.removed) continue;
      state.rural = rn(state.rural || 0, 2);
      state.urban = rn(state.urban || 0, 2);
    }
    for (const prov of provinces) {
      if (!prov?.i || prov.removed) continue;
      prov.rural = rn(prov.rural || 0, 2);
      prov.urban = rn(prov.urban || 0, 2);
    }

    this.applyInternalUrbanization(monthsPerStep);

    return unlockedDeposits;
  }

  /** Moves rural and urban workers internally in response to real artisan vs peasant wages */
  private applyInternalUrbanization(monthsPerStep: number): void {
    const cells = pack.cells;
    const states = pack.states ?? [];
    const provinces = pack.provinces ?? [];
    const popArr = cells?.pop;
    if (!popArr) return;

    const burgsByState = new Map<number, NonNullable<typeof pack.burgs>[number][]>();
    for (const burg of pack.burgs ?? []) {
      if (!burg?.i || burg.removed || !burg.state) continue;
      let list = burgsByState.get(burg.state);
      if (!list) {
        list = [];
        burgsByState.set(burg.state, list);
      }
      list.push(burg);
    }

    const cellsByState = new Map<number, number[]>();
    for (const c of cells.i ?? []) {
      if ((cells.h?.[c] ?? 0) < 20 || (popArr[c] || 0) <= 0.1) continue;
      const sId = cells.state?.[c] || 0;
      if (!sId) continue;
      let list = cellsByState.get(sId);
      if (!list) {
        list = [];
        cellsByState.set(sId, list);
      }
      list.push(c);
    }

    for (const state of states) {
      if (!state?.i || state.removed || !state.economy) continue;
      state.economy.lastUrbanizationNet = 0;
      const stateBurgs = burgsByState.get(state.i);
      const stateCells = cellsByState.get(state.i);
      if (!stateBurgs?.length || !stateCells?.length || (state.rural || 0) <= 1 || (state.urban || 0) <= 0.5) continue;

      const acc = Accounts.ofState(state.i);
      const artisanWage = acc?.strata?.strata?.artisans?.wage ?? 0;
      const peasantWage = acc?.strata?.strata?.peasants?.wage ?? 0;
      if (artisanWage <= 0 || peasantWage <= 0) continue;

      const wageGap = minmax((artisanWage - peasantWage) / Math.max(0.15, peasantWage), -0.45, 0.85);
      const laborLaw = state.politics?.laws?.labor_land;
      const mobility =
        laborLaw === "serfdom"
          ? 0.15
          : laborLaw === "wage_factory_act"
            ? 1.55
            : laborLaw === "guild_charter"
              ? 1.15
              : 1;
      const stateRural = state.rural || 0;
      const stateUrban = state.urban || 0;
      const totalPop = stateRural + stateUrban;
      const rawDelta = totalPop * wageGap * mobility * (monthsPerStep / 12) * 0.018;
      const targetDelta =
        rawDelta > 0
          ? Math.min(rawDelta, stateRural * 0.15, totalPop * 0.0035 * monthsPerStep)
          : Math.max(rawDelta, -stateUrban * 0.15, -totalPop * 0.0035 * monthsPerStep);
      if (Math.abs(targetDelta) < 0.01) continue;

      let actualMoved = 0;
      if (targetDelta > 0) {
        const totalRural = stateCells.reduce((s, c) => s + Math.max(0, popArr[c] - 0.1), 0);
        if (totalRural < 0.01) continue;
        const move = Math.min(targetDelta, totalRural);
        for (const c of stateCells) {
          const slack = Math.max(0, popArr[c] - 0.1);
          const part = move * (slack / totalRural);
          if (part <= 0) continue;
          popArr[c] = rn(popArr[c] - part, 3);
          const pObj = provinces[cells.province?.[c] || 0];
          if (pObj && !pObj.removed) pObj.rural = rn(Math.max(0, (pObj.rural || 0) - part), 2);
          actualMoved += part;
        }
        const weights = stateBurgs.map(b => Math.max(1, (b.workingCapital || 0) + (b.population || 0)));
        const wSum = weights.reduce((s, w) => s + w, 0) || 1;
        stateBurgs.forEach((b, k) => {
          const part = actualMoved * (weights[k] / wSum);
          b.population = rn((b.population || 0) + part, 3);
          const pObj = provinces[cells.province?.[b.cell] || 0];
          if (pObj && !pObj.removed) pObj.urban = rn((pObj.urban || 0) + part, 2);
        });
        state.rural = rn(Math.max(0, stateRural - actualMoved), 2);
        state.urban = rn(stateUrban + actualMoved, 2);
        state.economy.lastUrbanizationNet = rn((actualMoved / totalPop) * 100, 3);
      } else {
        const totalUrban = stateBurgs.reduce((s, b) => s + Math.max(0, (b.population || 0) - 0.2), 0);
        if (totalUrban < 0.01) continue;
        const move = Math.min(-targetDelta, totalUrban);
        for (const b of stateBurgs) {
          const slack = Math.max(0, (b.population || 0) - 0.2);
          const part = move * (slack / totalUrban);
          if (part <= 0) continue;
          b.population = rn((b.population || 0) - part, 3);
          const pObj = provinces[cells.province?.[b.cell] || 0];
          if (pObj && !pObj.removed) pObj.urban = rn(Math.max(0, (pObj.urban || 0) - part), 2);
          actualMoved += part;
        }
        const weights = stateCells.map(c => Math.max(0.1, popArr[c]));
        const wSum = weights.reduce((s, w) => s + w, 0) || 1;
        stateCells.forEach((c, k) => {
          const part = actualMoved * (weights[k] / wSum);
          popArr[c] = rn(popArr[c] + part, 3);
          const pObj = provinces[cells.province?.[c] || 0];
          if (pObj && !pObj.removed) pObj.rural = rn((pObj.rural || 0) + part, 2);
        });
        state.urban = rn(Math.max(0, stateUrban - actualMoved), 2);
        state.rural = rn(stateRural + actualMoved, 2);
        state.economy.lastUrbanizationNet = rn((-actualMoved / totalPop) * 100, 3);
      }
    }
  }

  private adjustAiFiscalPolicy(
    state: State,
    annualGdp: number,
    debtToGdp: number,
    dailyTreasury: number,
    monthsPerStep: number
  ): void {
    if (state.lock || state.economy.fiscalCrisis) return;
    const { budget } = state.economy;
    const reserve = state.economy.treasuryReserve ?? 0;
    const atWar = Boolean(state.diplomacy?.some(rel => rel === "Enemy"));
    const step = Math.min(2, Math.max(1, Math.round(monthsPerStep * 0.5)));

    if (debtToGdp > 0.6 || (reserve <= 0 && dailyTreasury < 0)) {
      const subs = state.economy.subsidies;
      if (subs) {
        for (const sec of ["rural", "craft", "trade"] as const) {
          if ((subs[sec] || 0) > 0) subs[sec] = Math.max(0, subs[sec] - step);
        }
      }
      if (budget.court > 10) budget.court = Math.max(8, budget.court - step);
      if (!atWar && budget.military > 22) budget.military = Math.max(18, budget.military - step);
      if (budget.infrastructure > 10) budget.infrastructure = Math.max(8, budget.infrastructure - 1);
      if (state.economy.salesTax < 0.22)
        state.economy.salesTax = rn(Math.min(0.22, state.economy.salesTax + 0.005 * step), 4);
      if ((state.economy.landTax || 0) < 0.14)
        state.economy.landTax = rn(Math.min(0.14, (state.economy.landTax || 0) + 0.005 * step), 4);
      if (
        !state.economy.manualMinting &&
        (state.economy.inflation || 0) > 0.14 &&
        (state.economy.mintingRate || 0) > 0.02
      ) {
        state.economy.mintingRate = rn(Math.max(0, (state.economy.mintingRate || 0) - 0.01 * step), 4);
      }
    } else if (atWar && budget.military < 42) {
      budget.military = Math.min(45, budget.military + step * 2);
    } else if ((state.economy.debt || 0) === 0 && reserve > annualGdp * 0.25 && dailyTreasury > 0) {
      if (state.economy.salesTax > 0.11) state.economy.salesTax = rn(Math.max(0.1, state.economy.salesTax - 0.005), 4);
      if ((state.economy.landTax || 0) > 0.07)
        state.economy.landTax = rn(Math.max(0.06, (state.economy.landTax || 0) - 0.005), 4);
      if (budget.infrastructure < 22) budget.infrastructure = Math.min(24, budget.infrastructure + 1);
      if (budget.administration < 24) budget.administration = Math.min(26, budget.administration + 1);
    }
  }

  private snapshotMarketGoods(): MarketCarryOver | undefined {
    const map: MarketCarryOver = new Map();
    for (const market of pack.markets ?? []) {
      if (!market?.i || !market.goods) continue;
      const entries = Object.entries(market.goods);
      if (!entries.length) continue;
      const copy: Record<number, { stock: number; price: number }> = {};
      for (const [goodId, row] of entries) {
        copy[+goodId] = { stock: row.stock || 0, price: row.price || 0 };
      }
      map.set(market.i, copy);
    }
    return map.size ? map : undefined;
  }

  private enforceAusterity(state: State): void {
    const { budget, subsidies } = state.economy;
    const subShare = getTotalSubsidyShare(subsidies);
    const expTotal = EXPENSES.reduce((sum, exp) => sum + (budget[exp] || 0), 0);
    if (expTotal + subShare <= 95) return;

    if (subShare > 0) state.economy.subsidies = noSubsidies();
    if (expTotal > 90) {
      const scale = 90 / expTotal;
      for (const exp of EXPENSES) budget[exp] = Math.round((budget[exp] || 0) * scale);
    }
  }
}

export const EconomySimulation = new EconomySimulationModule();

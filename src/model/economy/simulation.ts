import { getTotalSubsidyShare, noSubsidies } from "@/data/economic-doctrines";
import { EXPENSES } from "@/data/expenses";
import { Accounts } from "@/model/economy/accounts";
import { Corruption } from "@/model/economy/corruption";
import { EconomicShocks } from "@/model/economy/economic-shocks";
import { Production } from "@/model/economy/production-generator";
import { Taxes } from "@/model/economy/taxes";
import { Pack } from "@/model/graph/pack-generator";
import { Stability } from "@/model/political/stability";
import { levies, MAX_MINTING_RATE, type State } from "@/model/political/states-generator";
import type { BankingHubRank, EconomicShock, MarketCarryOver, StateEconomySnapshot } from "@/types/economy";
import { minmax, rn } from "@/utils/number-utils";

export const DEBT_CEILING_RATIO = 3.0;
export const DEBT_RECOVERY_RATIO = 2.4;
export const MAX_HISTORY_POINTS = 24;

export type SimulationStepResult = {
  cyclesRun: number;
  monthsAdvanced: number;
  spawnedShocks: EconomicShock[];
  defaults: number[];
};

class EconomySimulationModule {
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

  getBankingHubs(): BankingHubRank[] {
    const candidates: {
      state: State;
      liquidity: number;
      stability: number;
      corruption: number;
      debtors: number[];
    }[] = [];

    for (const state of pack.states ?? []) {
      if (!state || !levies(state) || state.economy.fiscalCrisis) continue;
      const corruption = Corruption.ofState(state, state.economy.collected || 0);
      if (corruption > 30) continue;
      const acc = Accounts.ofState(state.i);
      const liquidity = acc?.strata?.bankingLiquidity ?? acc?.trade ?? 0;
      if (liquidity <= 0) continue;
      const stability = Stability.get(state.i)?.stability ?? 0.5;
      const debtors = (pack.states ?? [])
        .filter(
          other =>
            other?.i && !other.removed && (other.economy?.debt || 0) > 0 && other.economy?.lenderStateId === state.i
        )
        .map(other => other.i);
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

  computeBorrowingRate(stateId: number, debtToGdp: number): number {
    const state = pack.states?.[stateId];
    if (!state) return 0.08;
    const stab = Stability.get(stateId)?.stability ?? 0.5;
    const corr = Corruption.ofState(state, state.economy.collected || 0);
    return minmax(0.04 + (1 - stab) * 0.08 + (corr / 100) * 0.08 + Math.min(0.15, debtToGdp * 0.04), 0.03, 0.35);
  }

  simulateMonth(opts?: { rollShocks?: boolean; rng?: () => number }): SimulationStepResult {
    return this.step(1, { monthsPerStep: 1, ...opts });
  }

  simulateYear(opts?: { rollShocks?: boolean; rng?: () => number }): SimulationStepResult {
    return this.step(4, { monthsPerStep: 3, ...opts });
  }

  simulateFiveYears(opts?: { rollShocks?: boolean; rng?: () => number }): SimulationStepResult {
    return this.step(10, { monthsPerStep: 6, ...opts });
  }

  step(
    steps: number,
    opts?: { monthsPerStep?: number; rollShocks?: boolean; rng?: () => number }
  ): SimulationStepResult {
    const count = Math.max(1, Math.round(steps));
    const monthsPerStep = Math.max(1, opts?.monthsPerStep ?? 1);
    const shouldRoll = opts?.rollShocks ?? this.isAutoShocks();
    const rng = opts?.rng ?? Math.random;
    const spawnedShocks: EconomicShock[] = [];
    const defaultSet = new Set<number>();

    const root = pack.states?.[0]?.economy;

    for (let s = 0; s < count; s++) {
      const carryOver = this.snapshotMarketGoods();
      pack.deals = [];
      for (const market of pack.markets ?? []) if (market) market.goods = {};

      Production.produce({ carryOver });
      Taxes.collect();
      Pack.markChanged();

      const hubs = this.getBankingHubs().filter(h => h.score >= 35);
      const nextCycle = (root?.simCycle || 0) + 1;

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
        const annualGdp = Math.max(gdp * 12, 10);
        const prevRatio = prevDebt / annualGdp;
        const annualRate = this.computeBorrowingRate(state.i, prevRatio);
        const interestDue = prevDebt * annualRate * (monthsPerStep / 12);
        const baseFlow = (state.economy.treasury || 0) * monthsPerStep - interestDue;

        let mintingRate = minmax(state.economy.mintingRate || 0, 0, MAX_MINTING_RATE);
        if (!state.economy.manualMinting) {
          if (prevReserve <= 0 && baseFlow < 0 && (prevDebt > 0 || Math.abs(baseFlow) > annualGdp * 0.02)) {
            const deficitRatio = Math.min(
              1,
              Math.abs(baseFlow) / Math.max(1, (state.economy.collected || 1) * monthsPerStep)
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

        const seigniorage = Math.max(0, state.economy.collected || 0) * mintingRate * 0.6 * monthsPerStep;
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
          if (domLiq >= debt * 0.5 && !state.economy.fiscalCrisis) {
            lenderStateId = 0;
          } else {
            const foreignHub = hubs.find(h => h.stateId !== state.i && state.diplomacy?.[h.stateId] !== "Enemy");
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

        const debtToGdp = debt / annualGdp;
        let fiscalCrisis = Boolean(state.economy.fiscalCrisis);
        if (debtToGdp >= DEBT_CEILING_RATIO) {
          fiscalCrisis = true;
          defaultSet.add(state.i);
          this.enforceAusterity(state);
        } else if (fiscalCrisis && debtToGdp < DEBT_RECOVERY_RATIO && netFlow >= 0) {
          fiscalCrisis = false;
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
        state.economy.inflation = inflation;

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

      EconomicShocks.applyStepEffects(monthsPerStep);
      EconomicShocks.tick(monthsPerStep);
      const rollChance = Math.min(0.65, 0.2 + monthsPerStep * 0.12);
      if (shouldRoll && rng() < rollChance) {
        const spawned = EconomicShocks.rollRandom(nextCycle, rng);
        if (spawned) spawnedShocks.push(spawned);
      }
      Pack.markChanged();
    }

    return {
      cyclesRun: count,
      monthsAdvanced: count * monthsPerStep,
      spawnedShocks,
      defaults: Array.from(defaultSet)
    };
  }

  resetHistory(): void {
    const root = pack.states?.[0]?.economy;
    if (root) {
      root.simCycle = 0;
      root.simMonths = 0;
      delete root.shocks;
      delete root.shockLog;
    }
    for (const state of pack.states ?? []) {
      if (!state?.i || state.removed) continue;
      delete state.economy.treasuryReserve;
      delete state.economy.debt;
      delete state.economy.interestRate;
      delete state.economy.interestPaid;
      delete state.economy.interestEarned;
      delete state.economy.lenderStateId;
      delete state.economy.fiscalCrisis;
      delete state.economy.inflation;
      delete state.economy.history;
      if (!state.economy.manualMinting) delete state.economy.mintingRate;
    }
    Pack.markChanged();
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

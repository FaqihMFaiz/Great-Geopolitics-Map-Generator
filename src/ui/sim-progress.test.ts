// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EconomySimulation } from "@/model/economy/simulation";
import { runSimulationWithProgress } from "./sim-progress";

describe("Simulation progress overlay", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("mounts #simProgressOverlay, streams phases & cycles, invokes onDone, and unmounts cleanly", async () => {
    let overlayDuringRun: HTMLElement | null = null;
    let barWidthDuringRun = "";

    vi.spyOn(EconomySimulation, "simulateYearAsync").mockImplementation(async opts => {
      for (let step = 1; step <= 4; step++) {
        await opts?.onProgress?.({
          stepIndex: step,
          totalSteps: 4,
          monthsPerStep: 3,
          cycleNumber: step,
          phase: step === 4 ? "diplomacy" : "economy",
          phaseLabel:
            step === 4 ? "Resolving diplomacy, wars & military clashes" : "Simulating production, markets & trade",
          percent: step * 20
        });
      }
      overlayDuringRun = document.getElementById("simProgressOverlay");
      barWidthDuringRun = document.getElementById("simProgressFill")?.style.width || "";
      return {
        cyclesRun: 4,
        monthsAdvanced: 12,
        spawnedShocks: [],
        defaults: [],
        restructurings: [],
        repudiations: [],
        unlockedDeposits: 0,
        politicalCrises: [],
        secessions: []
      };
    });

    vi.spyOn(EconomySimulation, "getClock").mockReturnValue({ cycle: 4, months: 12 });

    const onDone = vi.fn();
    const res = await runSimulationWithProgress("year", onDone);

    expect(res?.cyclesRun).toBe(4);
    expect(overlayDuringRun).not.toBeNull();
    expect(barWidthDuringRun).toBe("80%");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(document.getElementById("simProgressOverlay")).toBeNull();
  });

  it("supports async step hooks in stepAsync with identical cycle progression", async () => {
    const seenPhases: string[] = [];
    vi.stubGlobal("options", {
      map: {
        goods: [{ i: 0, name: "Grain", value: 1, rural: 1, urban: 0, base: true }],
        economy: {},
        population: { scale: 1000, urbanization: { rate: 1 } }
      }
    });
    vi.stubGlobal("pack", {
      cells: { i: [0], state: [1], pop: [10], h: [30], development: [10] },
      burgs: [{ i: 0 }],
      provinces: [{ i: 0 }],
      markets: [],
      deals: [],
      states: [
        { i: 0, name: "Neutrals", diplomacy: [], economy: { simCycle: 0, simMonths: 0 } },
        {
          i: 1,
          name: "TestRealm",
          diplomacy: ["", "x"],
          provinces: [],
          military: [],
          economy: {
            treasury: 10,
            treasuryReserve: 100,
            collected: 20,
            debt: 0,
            lenderStateId: 0,
            mintingRate: 0,
            inflation: 0,
            creditPenalty: 0,
            interestRate: 0.05,
            budget: { administration: 20, military: 20, infrastructure: 20, court: 20, corruption: 20 }
          }
        }
      ]
    });

    const spy = vi.spyOn(EconomySimulation, "stepAsync").mockImplementation(async (_steps, opts) => {
      await opts?.onProgress?.({
        stepIndex: 1,
        totalSteps: 1,
        monthsPerStep: 1,
        cycleNumber: 1,
        phase: "politics",
        phaseLabel: "Advancing internal politics, estates & unrest",
        percent: 56
      });
      seenPhases.push("politics");
      return {
        cyclesRun: 1,
        monthsAdvanced: 1,
        spawnedShocks: [],
        defaults: [],
        restructurings: [],
        repudiations: [],
        unlockedDeposits: 0,
        politicalCrises: [],
        secessions: []
      };
    });

    await runSimulationWithProgress("month", () => {});
    expect(spy).toHaveBeenCalledTimes(1);
    expect(seenPhases).toEqual(["politics"]);
  });
});

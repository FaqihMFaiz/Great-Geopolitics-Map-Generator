# v0.5 — Laws, Regions & Autonomy Architecture

This document defines the 4-phase rollout of the **v0.5 Laws, Regions & Autonomy Update** for **Great Geopolitics Map Generator**, preserving backwards-compatible `.map` serialization and clean modular separation from `Politics` (v0.3) and `Diplomacy` (v0.4).

## Release Phases

| Phase | Scope | Key Modules |
| --- | --- | --- |
| **v0.5.0** | **12-Category Statutory Law Code & Legislation** | `src/types/laws.ts`, `src/data/laws.ts`, `src/model/political/law-modifiers.ts`, `src/model/political/laws.ts`, `src/controllers/political/state-laws-tab.ts` |
| **v0.5.1** | **Multi-Tier Provincial Autonomy & Special Charters** | Continuous `0–100%` local autonomy, 5 statuses (*Crown Core*, *Integrated*, *Free City*, *Frontier March*, *Autonomous Territory*), and province charters (*Free Port*, *Tax Immunity*, *Local Diet*, *Martial Law*, *Development Grant*) |
| **v0.5.2** | **Macro-Regions, Governors, Devolution & Integration** | Contiguous editable Macro-Regions with named Governors, structure-driven centralization, **Devolve Region** into v0.4 Subjects, and multi-cycle **Integrate Subject** |
| **v0.5.3** | **Governance Lenses, Global Ledger & Reports** | 4 Governance Map Lenses (*Local Autonomy*, *Macro-Regions & Viceroyalties*, *World Legal Landscape*, *Administrative Reach*) and dedicated Global Laws & Governance Ledger with CSV/PDF exports |

## v0.5.0: Statutory Law Code & Cross-System Modifiers

### Separation from Constitution, Doctrine, Privileges & Cultural Policy
- **Constitution (`v0.3`):** Defines *who rules and how power is structured* (5 pillars).
- **Economic Doctrine (`v0.2`):** Sets macro commercial stance (*Mercantilist*, *Free Trade*, etc.).
- **Estate Privileges (`v0.3`):** Targeted concessions granted to individual Estates.
- **12-Category Law Code (`v0.5.0`):** Concrete statutes grouped under **Governance & Rights** (`legal_system`, `bureaucracy`, `press_speech`, `citizenship`), **Economy & Labor** (`labor_land`, `taxation`, `welfare`, `migration`), and **Society & Order** (`church_state`, `education`, `policing`, `military_service`).
- **Citizenship Sync:** Enacting `citizenship` laws bidirectionally syncs `state.politics.culturalPolicy` (`core_exclusivity` ↔ `assimilationist`, `kin_favored` ↔ `kin_preference`, `civic_equality` / `multicultural_charter` ↔ `pluralist`).

### Legislative Bill Pipeline
- **Instant Sandbox:** Laws apply immediately without transition delay.
- **Reform / Bill Mode:** States enact one `ActiveLegislativeBill` at a time (`0–100%` progress).
  - Weighted **Estate Clout** (`supportPct`, `opposePct`, `neutralPct`) drives monthly advancement inside `advanceCycle()`.
  - Excessive opposition (`opposePct > supportPct + 25`) risks stalls; `3` stalls cancel the bill.
  - Inline actions: **Compromise** (`+24%` progress, `+4` reform penalty, max 2 per bill), **Push Through** (`progress >= 35%` or non-parliamentary regime, `+10` reform penalty), and **Abandon**.
  - Bounded AI reforms advance up to 2 states per cycle when `allowAiLawReforms` is enabled.

### Cross-System Integration Hooks
1. **Economy (`output.ts`, `production-generator.ts`, `simulation.ts`):** Applies bounded rural/craft output multipliers plus cell development & population growth drift modifiers.
2. **Fiscal & Admin (`political-modifiers.ts`, `politics.ts`, `unrest.ts`):** Modifies tax efficiency, court/admin cost multiplier, administrative capacity, corruption tendency, legitimacy, provincial unrest, and Estate approval/clout.
3. **Military (`military-generator.ts`):** Scales upkeep need and state battle power.
4. **Diplomacy (`diplomacy.ts`):** Adds a bounded ideological law alignment score (`-12..+12`) to bilateral opinion and scales active war exhaustion buildup.

## v0.5.1: Multi-Tier Provincial Autonomy & Special Charters

### Status Tiers & Continuous Autonomy (`0–100%`)
Each `Province` (`src/model/political/provinces-generator.ts`, `src/data/autonomy.ts`, `src/model/political/autonomy.ts`) tracks continuous `autonomy` (`0–100`), a `ProvinceStatusId` tier, and up to `2` active `ProvinceCharterId` charters:
- **Crown Core (`crown_core`)**: Capital province only (`0–15%` cap, `0%` target, `0.75x` sprawl, `1.05x` tax, `-6` unrest, `+15%` defense).
- **Integrated (`integrated`)**: Standard province (`0–70%`, `1.0x` sprawl, baseline output & defense).
- **Free City (`free_city`)**: Urban/port commercial charter (`35–85%`, `0.7x` sprawl, `0.88x` tax, `+14%` craft, `+15%` dev drift, `-5` unrest).
- **Frontier March (`frontier_march`)**: Fortified borderland (`20–75%`, `0.75x` sprawl, `0.85x` tax, `-3` unrest, `+35%` war defense).
- **Autonomous Territory (`autonomous_territory`)**: Home-rule charter (`50–100%`, `0.55x` sprawl, `0.78x` tax, `-14` unrest, `0.55x` separatism growth), bidirectionally synced with legacy `state.politics.autonomousProvinces`.

### Special Charters (`MAX_PROVINCE_CHARTERS = 2`)
- **Free Port Charter (`free_port`)**: `+10%` Craft, `+10%` Dev growth, `-6%` tax retention, `-8%` Expand cost, `+6%` autonomy floor.
- **Fiscal Immunity Writ (`tax_immunity`)**: `-20%` tax retention, `-7` unrest, `0.8x` separatism growth, `+10%` autonomy floor/target.
- **Provincial Diet (`local_diet`)**: `-18%` sprawl weight, `-8` unrest, `0.75x` separatism growth, `+12%` autonomy floor/target.
- **Martial Law Garrison (`martial_law`)**: `-20%` autonomy target, `+25%` war defense, `-6` unrest, `-12%` Rural & Craft output, `+15%` sprawl weight.
- **Chartered Development Grant (`development_grant`)**: `+22%` Dev growth, `-15%` provincial `Expand` industrial cost, `-8%` tax retention.

### Equilibrium Drift & Cross-System Integration
- **Equilibrium Target & Drift (`Autonomy.advanceCycle`)**: Non-core autonomy drifts monthly toward an equilibrium set by Constitution `structure`, Bureaucracy law (`merit_civil_service` vs. `hereditary_offices` vs. `local_self_gov`), province remoteness, active charters, and war/crisis pressure.
- **Cross-System Hooks**: Feeds into Admin Sprawl (`politics.ts`), tax efficiency (`political-modifiers.ts`), unrest & separatism (`unrest.ts`), rural output (`output.ts`), craft output (`production-generator.ts`), cell development drift (`simulation.ts`), industrial upgrade cost (`state-overview.ts`), and frontier war occupation resistance (`warfare.ts`).

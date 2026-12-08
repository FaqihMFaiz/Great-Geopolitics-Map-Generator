# Contributing to Great Geopolitics Map Generator

Thank you for your interest in contributing to **Great Geopolitics Map Generator**! Whether you are fixing a bug, expanding geopolitical/economic simulation mechanics, or improving documentation, your help is appreciated.

The short version: **a PR should do one thing, preserve `.map` compatibility, pass all automated checks, be tested manually in the browser, and be understood by its author.**

## 1. Lineage & Credits

**Great Geopolitics Map Generator** (`FaqihMFaiz/Fantasy-Map-Generator`, maintained by **Faqih Muhammad Faiz**) is a geopolitical worldbuilding fork of [Baazgar's Fantasy Map Generator](https://github.com/barrulus/Fantasy-Map-Generator) (by `barrulus`), which is a fork of [Azgaar's Fantasy Map Generator](https://github.com/Azgaar/Fantasy-Map-Generator) (created by Max Haniyeu / `Azgaar`).

Keep all changes compatible with the internal `.map` `v1.157.0` serialization and auto-update pipeline so maps remain interoperable with both parent projects.

## 2. Before You Begin

- Search open issues and pull requests at <https://github.com/FaqihMFaiz/Fantasy-Map-Generator> before starting large changes.
- **Bug fixes need a reproduction:** describe the seed, heightmap template, options, and steps that trigger the issue.
- **Keep scope tight:** one pull request should address one focused feature or fix.

## 3. Code Quality & AI Usage Policy

Regardless of whether you write code by hand or with coding assistants, every submission must meet these criteria:

1. **Manually test** your changes in the browser (`npm run dev`). Automated tests complement but do not replace manual verification.
2. **Keep pull requests focused.** Do not bundle unrelated refactors or formatting churn in unrelated files.
3. **Read and understand your diff.** You should be able to explain every change and its performance impact.

## 4. Technical Standards

Before opening a pull request, ensure all of the following pass:

- Follow formatting and lint rules in [`biome.json`](./biome.json) (`npx biome check --write <your-files>`).
- Consult the [`Software Development Document`](./docs/software-development-document.md), [`docs/architecture`](./docs/architecture), and [`CONTEXT.md`](./CONTEXT.md) before modifying core data structures, simulation phases, or generators.
- Protect hot paths (heightmap generation, cell BFS expansion, editor table rendering, and economy/goods indexing).
- Type-check cleanly (`npx tsc --noEmit`).
- Extract and validate localization keys if you add `t(...)` UI strings (`node scripts/extract-strings.mjs` and `node scripts/extract-strings.mjs --check`).
- Pass unit tests (`npm test`) and production build (`npm run build`).
- Add a concise entry for user-facing changes under the active version in [`CHANGELOG.md`](./CHANGELOG.md) and [`docs/wiki/Changelog.md`](./docs/wiki/Changelog.md).

## 5. Simulation Development Methodology

Because Economy, Politics, Laws, Autonomy, Diplomacy, and Warfare form tight emergent feedback loops, new simulation features should follow **Iterative Vertical-Slice Development** backed by **Data-Driven, Invariant-Tested Simulation Engineering**:

- **Iterative Vertical Slices & Risk Spikes:** Build features as complete slices (`src/types/` → `src/data/` → `src/model/` → `simulation.ts` → `src/controllers/` → tests). For risky or mathematically coupled mechanics (e.g., trade routing, debt spirals, migrations, AI warfare), prototype and balance the core logic headlessly in Vitest before building UI.
- **Data-Driven Design:** Keep domain rules, weights, and catalogs declarative in `src/data/` (e.g., laws, provincial statuses/charters, economic doctrines) and separate from evaluator/engine logic in `src/model/`. Reuse those exact helpers in both simulation ticks and UI cost/preview calculations.
- **Layered, Leaf-Safe Architecture:** Maintain a one-way dependency flow (`src/types/` → `src/data/` → leaf evaluators such as `autonomy.ts` / `law-modifiers.ts` → domain engines → `simulation.ts` orchestrator → `src/controllers/` & `src/renderers/`) so simulation modules stay DOM-free and free of circular imports.
- **Deterministic Discrete-Time Pipeline:** Thread an injectable `rng: () => number` through every randomized roll so `EconomySimulation.step()` and `stepAsync()` remain deterministic from a seed, and explicitly invalidate caches (`Goods.sync()`, `Pack.markChanged()`, `Politics.clearCache()`) whenever shared arrays or structures mutate.
- **Invariant, Soak & Telemetry-Driven Testing:** Pair focused unit tests with multi-year headless soak/performance tests (see [`simulation-perf.test.ts`](./src/model/economy/simulation-perf.test.ts)) asserting global invariants—no `NaN`/`Infinity`, values strictly bounded, no permanent fiscal/warfare deadlocks, and runtime within step budgets—and verify balance trends across multiple seeds using ledger snapshots and CSV exports.
- **Standard Feature Loop:**
  1. Specify invariants, bounds, and failure modes.
  2. Add types, declarative catalog entries, and pure leaf math.
  3. Hook into the appropriate `EconomySimulation` phase with deterministic `rng`.
  4. Verify multi-year stability and performance in headless Vitest tests.
  5. Build UI controls, map lenses, and CSV/PDF exports on top of the shared model helpers.

## 6. Review & Attribution

- Pull requests are reviewed by the fork maintainer (**Faqih Muhammad Faiz**).
- Merged contributions remain attributed in the repository's Git commit history and GitHub Contributors page.

_Thank you for helping build Great Geopolitics Map Generator!_

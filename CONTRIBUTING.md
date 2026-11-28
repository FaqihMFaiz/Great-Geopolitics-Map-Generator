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
- Consult [`docs/architecture`](./docs/architecture) and [`CONTEXT.md`](./CONTEXT.md) before modifying core data structures or generators.
- Protect hot paths (heightmap generation, cell BFS expansion, editor table rendering, and economy/goods indexing).
- Type-check cleanly (`npx tsc --noEmit`).
- Extract and validate localization keys if you add `t(...)` UI strings (`node scripts/extract-strings.mjs` and `node scripts/extract-strings.mjs --check`).
- Pass unit tests (`npm test`) and production build (`npm run build`).
- Add a concise entry for user-facing changes under the active version in [`CHANGELOG.md`](./CHANGELOG.md) and [`docs/wiki/Changelog.md`](./docs/wiki/Changelog.md).

## 5. Review & Attribution

- Pull requests are reviewed by the fork maintainer (**Faqih Muhammad Faiz**).
- Merged contributions remain attributed in the repository's Git commit history and GitHub Contributors page.

_Thank you for helping build Great Geopolitics Map Generator!_

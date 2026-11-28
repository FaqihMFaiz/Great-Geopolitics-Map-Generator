// The window shown on every new update and on F1: release changelog and links

import { Services } from "@/services";
import { parseChangelog, type ReleaseImage, renderChanges } from "@/services/changelog";
import { compareVersions, DISPLAY_VERSION, VERSION } from "@/services/versioning";
import { Dialog } from "@/ui/dialog/dialog";
import { Catalog, sentences, t } from "@/utils/i18n";
import { escapeHtml } from "@/utils/string-utils";
import changelog from "../../docs/wiki/Changelog.md?raw";

const BUNDLED_IMAGES = import.meta.glob<string>("../../docs/images/*.{jpg,jpeg,png,webp}", {
  eager: true,
  query: "?url",
  import: "default"
});
const IMAGE_BY_NAME = new Map(
  Object.entries(BUNDLED_IMAGES).map(([path, url]) => [path.split("/").pop() || path, url])
);

const REPOSITORY = "https://github.com/FaqihMFaiz/Fantasy-Map-Generator";
const BAAZGAR_REPOSITORY = "https://github.com/barrulus/Fantasy-Map-Generator";
const UPSTREAM_REPOSITORY = "https://github.com/Azgaar/Fantasy-Map-Generator";
const WIKI = `${UPSTREAM_REPOSITORY}/wiki`;
const RELEASES_SHOWN = 5;

const STYLE = /* html */ `<style>
  #releaseNotes .dialog-message { max-width: none; } /* the dialog's own width already fits the screen */
  .releaseNotes { --rule: color-mix(in srgb, var(--bg-main) 30%, transparent); display: grid; gap: 1em; padding: .4em 0 .2em; }
  .releaseNotes h3 { margin: 0; font: normal 1.75em/1.1 var(--serif); color: var(--dark-solid); }
  .releaseNotes header p { margin: .35em 0 0; color: #666; }
  .releaseNotes .releases { height: 24em; overflow-y: auto; scrollbar-width: thin; padding-right: .5em; display: grid; gap: 1em; align-content: start; }
  .releaseNotes .releases.more { mask-image: linear-gradient(#000 75%, transparent); }
  .releaseNotes .releases h4 { margin: 0 0 .3em; display: flex; justify-content: space-between; align-items: baseline; gap: 1em; font-size: 1em; color: var(--dark-solid); }
  .releaseNotes .releases h4 span { font-weight: normal; color: #888; font-size: .9em; }
  .releaseNotes .releases ul { margin: 0; padding: 0; list-style: none; display: grid; gap: .25em; }
  .releaseNotes .releases li { position: relative; padding-left: 1.1em; line-height: 1.35; }
  .releaseNotes .releases li::before { content: "–"; position: absolute; left: .1em; color: var(--header); }
  .releaseNotes .releases li a, .releaseNotes .releases > a { color: var(--dark-solid); }
  .releaseNotes .releases > a { justify-self: start; }
  .releaseNotes .releaseImages { display: grid; gap: .45em; margin: .4em 0 .55em; }
  .releaseNotes .releaseImages img { width: 100%; height: auto; border-radius: 4px; border: 1px solid var(--rule); display: block; }
  .releaseNotesLinks { float: left; display: flex; flex-wrap: wrap; gap: 0 .9em; margin: .95em 0 .4em .6em; }
  .releaseNotesLinks a { color: #666; text-decoration: none; }
  .releaseNotesLinks a:hover { color: var(--dark-solid); text-decoration: underline; text-underline-offset: .2em; }
</style>`;

// the button bar holds the links, left of the buttons
const LINKS = /* html */ `<nav class="releaseNotesLinks">
  <a href="${REPOSITORY}/blob/main/CHANGELOG.md" target="_blank">${t("Changelog")}</a>
  <a href="${WIKI}/Quick-Start-Tutorial" target="_blank">${t("Tutorial")}</a>
  <a href="${WIKI}/Hotkeys" target="_blank">${t("Hotkeys")}</a>
  <a href="${REPOSITORY}" target="_blank">GitHub</a>
  <a href="${BAAZGAR_REPOSITORY}" target="_blank">${t("Baazgar's fork")}</a>
  <a href="${UPSTREAM_REPOSITORY}" target="_blank">${t("Azgaar's upstream")}</a>
</nav>`;

/** `afterUpdate` adds the F1 hint: the window opens automatically whenever a new update launches */
function open({ afterUpdate = false } = {}): void {
  const content = document.createElement("div");
  content.className = "releaseNotes";
  content.innerHTML = STYLE + render(afterUpdate);

  Dialog.message({
    id: "releaseNotes",
    title: t("Generator update"),
    message: content,
    width: "min(42em, calc(100vw - 32px))", // a 16px gutter on phones
    footer: LINKS,
    buttons: [{ label: t("Interactive Tour"), onClick: () => void Services.UiTour.start() }, { label: t("Close") }]
  });

  const releases = content.querySelector<HTMLElement>(".releases")!;
  const fade = () =>
    releases.classList.toggle("more", releases.scrollTop + releases.clientHeight < releases.scrollHeight - 2);
  releases.addEventListener("scroll", fade);
  fade();
}

function renderImages(images?: ReleaseImage[]): string {
  if (!images?.length) return "";
  const items = images
    .map(({ alt, src }) => {
      const name = src.split("/").pop() || src;
      const url = IMAGE_BY_NAME.get(name);
      if (!url) return "";
      return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy" />`;
    })
    .filter(Boolean);
  return items.length ? `<div class="releaseImages">${items.join("")}</div>` : "";
}

function render(afterUpdate: boolean): string {
  const all = parseChangelog(changelog);
  const releases = all.filter(({ version }) => !compareVersions(version, VERSION).isNewer).slice(0, RELEASES_SHOWN);
  const note = t("Older maps remain compatible and are updated automatically when loaded");

  return /* html */ `
    <header>
      <h3>${t("Great Geopolitics Map Generator")} v${DISPLAY_VERSION}</h3>
      <p>${afterUpdate ? sentences(note, t("Press F1 to open this again")) : note}</p>
    </header>
    <div class="releases">
      ${releases
        .map(
          ({ version, date, changes, images }) => /* html */ `<section>
            <h4>v${version}${date ? `<span>${formatDate(date)}</span>` : ""}</h4>
            ${renderImages(images)}
            ${renderChanges(changes)}
          </section>`
        )
        .join("")}
      <a href="${REPOSITORY}/blob/main/CHANGELOG.md" target="_blank">${t("Full changelog")}</a>
    </div>`;
}

const formatDate = (date: string): string =>
  new Date(date).toLocaleDateString(Catalog.language, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });

export const ReleaseNotes = { open };

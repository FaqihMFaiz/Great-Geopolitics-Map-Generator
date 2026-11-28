// About tab: project info, fork lineage credits, and quick links

import { Services } from "@/services";
import { DISPLAY_VERSION } from "@/services/versioning";
import { link } from "@/utils/common-utils";
import { sentences, t } from "@/utils/i18n";
import { ensureEl } from "@/utils/node-utils";

const REPOSITORY = "https://github.com/FaqihMFaiz/Fantasy-Map-Generator";
const BAAZGAR_REPOSITORY = "https://github.com/barrulus/Fantasy-Map-Generator";
const UPSTREAM_REPOSITORY = "https://github.com/Azgaar/Fantasy-Map-Generator";
const WIKI = `${UPSTREAM_REPOSITORY}/wiki`;

const TEMPLATE = /* html */ `
  <div class="aboutActions">
    <button
      id="startTourButton"
      data-tip="${t("Take an interactive tour of the map generator")}"
      style="flex: 1; border: 1px solid var(--header);"
    >
      ${t("Interactive Tour")}
    </button>
    <button
      id="aboutChangelogButton"
      data-tip="${t("View release notes and changelog")}"
      style="flex: 1; border: 1px solid var(--header);"
    >
      ${t("Changelog")}
    </button>
    <button
      id="getAppButton"
      data-tip="${t("Install the Generator on your computer")}"
      style="flex: 1; border: 1px solid var(--header);"
    >
      ${t("Desktop App")}
    </button>
  </div>
  <p>
    ${sentences(
      t(
        "{{- generator}} v{{version}} is an {{- openSource}} geopolitical fantasy map generator by Faqih Muhammad Faiz.",
        {
          generator: link(REPOSITORY, t("Great Geopolitics Map Generator")),
          version: DISPLAY_VERSION,
          openSource: link(`${REPOSITORY}/blob/main/LICENSE`, t("open source"))
        }
      ),
      t("It is a fork of {{- baazgar}}, which is a fork of {{- azgaar}}.", {
        baazgar: link(BAAZGAR_REPOSITORY, t("Baazgar's Fantasy Map Generator")),
        azgaar: link(UPSTREAM_REPOSITORY, t("Azgaar's Fantasy Map Generator"))
      })
    )}
  </p>
  <p>
    ${sentences(
      t(
        "You may use created maps as they are, edit them, export detailed PDF/CSV reports, or build a world from scratch — including for commercial purposes."
      ),
      t("For core map basics, check out the {{- quickStart}}, {{- qaa}}, {{- video}} and {{- hotkeys}}.", {
        quickStart: link(`${WIKI}/Quick-Start-Tutorial`, t("Quick start tutorial")),
        qaa: link(`${WIKI}/Q&A`, t("Q&A page")),
        video: link("https://youtube.com/playlist?list=PLtgiuDC8iVR2gIG8zMTRn7T_L0arl9h1C", t("Video tutorial")),
        hotkeys: link(`${WIKI}/Hotkeys`, t("hotkeys"))
      })
    )}
  </p>
  <p>
    ${sentences(
      t("See the {{- changelog}} for v{{version}} updates and differences from the parent forks.", {
        changelog: link(`${REPOSITORY}/blob/main/CHANGELOG.md`, t("changelog")),
        version: DISPLAY_VERSION
      }),
      t("Please report bugs or suggest geopolitical features {{- here}}.", {
        here: link(`${REPOSITORY}/issues`, t("here"))
      })
    )}
  </p>
  <div style="text-align: left">
    <p>${t("Lineage & companion tools")}:</p>
    <div>• ${link(REPOSITORY, t("Great Geopolitics Map Generator"))} (${t("Faqih Muhammad Faiz")})</div>
    <div>• ${link(BAAZGAR_REPOSITORY, t("Baazgar's Fantasy Map Generator"))} (${t("parent fork")})</div>
    <div>• ${link(UPSTREAM_REPOSITORY, t("Azgaar's Fantasy Map Generator"))} (${t("original project")})</div>
    <div>• <a href="https://azgaar.github.io/Armoria" target="_blank">Armoria</a>: ${t("a tool for creating coats of arms")}</div>
  </div>
`;

ensureEl("aboutContent").innerHTML = TEMPLATE;

ensureEl("startTourButton").addEventListener("click", () => Services.UiTour.start());
ensureEl("aboutChangelogButton").addEventListener("click", () => Services.ReleaseNotes.open());
ensureEl("getAppButton").addEventListener("click", () => Services.AppOffer.open());

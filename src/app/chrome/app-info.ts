// The "About" dialog: what the generator is, fork lineage, and where to view docs/code.
// A component, not a controller — it is opened over the map but knows nothing about it

import { Dialog } from "@/ui/dialog/dialog";
import { link } from "@/utils/common-utils";
import { t } from "@/utils/i18n";

const FORK_REPOSITORY = "https://github.com/FaqihMFaiz/Fantasy-Map-Generator";
const BAAZGAR_REPOSITORY = "https://github.com/barrulus/Fantasy-Map-Generator";
const UPSTREAM_REPOSITORY = "https://github.com/Azgaar/Fantasy-Map-Generator";
const WIKI = `${UPSTREAM_REPOSITORY}/wiki`;

const GUIDES = {
  quickStart: link(`${WIKI}/Quick-Start-Tutorial`, t("Quick start tutorial")),
  qaa: link(`${WIKI}/Q&A`, t("Q&A page")),
  video: link("https://youtube.com/playlist?list=PLtgiuDC8iVR2gIG8zMTRn7T_L0arl9h1C", t("Video tutorial"))
};

const LINKS = [
  link(FORK_REPOSITORY, t("GitHub repository")),
  link(`${FORK_REPOSITORY}/blob/main/CHANGELOG.md`, t("Changelog")),
  link(`${FORK_REPOSITORY}/blob/main/LICENSE`, t("License")),
  link(`${FORK_REPOSITORY}/issues`, t("Report an issue")),
  link(`${WIKI}/Hotkeys`, t("Hotkeys")),
  link(BAAZGAR_REPOSITORY, t("Baazgar's fork")),
  link(UPSTREAM_REPOSITORY, t("Azgaar's upstream"))
];

function render(): string {
  return /* html */ `${t("Great Geopolitics Map Generator is a free open-source application maintained by Faqih Muhammad Faiz. It is a fork of {{- baazgar}}, which in turn is a fork of {{- azgaar}}. You own all created maps and can use them as you wish.", { baazgar: link(BAAZGAR_REPOSITORY, t("Baazgar's Fantasy Map Generator")), azgaar: link(UPSTREAM_REPOSITORY, t("Azgaar's Fantasy Map Generator")) })}

    <p>
      ${t("For core generator basics, check out the {{- quickStart}}, the {{- qaa}}, and {{- video}}.", GUIDES)}
    </p>

    <ul style="columns:2">${LINKS.map(item => `<li>${item}</li>`).join("")}</ul>`;
}

/** Show info about the generator in a popup */
export function showInfo(): void {
  Dialog.message({ message: render(), title: document.title, width: "28em" });
}

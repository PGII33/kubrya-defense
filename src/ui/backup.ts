import { decodeProfile, encodeProfile } from "../core/backup";
import type { Profile } from "../core/profile";
import type { Catalog } from "../core/types";
import { closeSheet, openSheet } from "./sheet";

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;
const summary = (title: string, { cleared, units, prismes, colle, endless }: Profile) => `<h2>${title}</h2>
  <dl><dt>Niveaux gagnés</dt><dd>${Object.keys(cleared).length}</dd><dt>Personnages</dt><dd>${Object.keys(units).length}</dd>
    <dt>Prismes</dt><dd>${prismes}</dd><dt>Colle</dt><dd>${colle}</dd><dt>Record infini</dt><dd>${endless ? plural(endless, "vague") : "Aucun"}</dd></dl>`;

/** Copier la progression, ou la remplacer par une autre. replace : le joueur a confirmé. */
export function showBackup(catalog: Catalog, profile: Profile, replace: (next: Profile) => void) {
  const code = encodeProfile(profile);
  openSheet(`<h1 id="screen-title">Sauvegarde</h1><p>Pour changer d'appareil, ou la garder en lieu sûr.${profile.player ? " Garde ton code pour toi : il donne aussi accès à ton pseudo du classement." : ""}</p>
    <h2><label for="backup-code">Ton code</label></h2>
    <textarea id="backup-code" rows="3" readonly>${code}</textarea>
    <div class="two"><button class="btn go" data-id="copy">Copier</button><button class="btn" data-id="file">Fichier</button></div>
    <h2><label for="backup-paste">Reprendre une sauvegarde</label></h2>
    <textarea id="backup-paste" rows="3" placeholder="Colle un code ici" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
    <input id="backup-file" type="file" accept=".txt,text/plain" hidden />
    <div class="two"><button class="btn" data-id="check">Vérifier</button><button class="btn" data-id="open">Ouvrir un fichier</button></div>
    <p id="backup-status" class="note" role="status"></p>
    <button class="btn flat" data-id="close">Fermer</button>`, {
    close: closeSheet,
    copy: () => void copy(),
    file: () => download(code),
    check: () => check(paste.value),
    open: () => picker.click(),
  });
  const own = document.querySelector<HTMLTextAreaElement>("#backup-code")!;
  const paste = document.querySelector<HTMLTextAreaElement>("#backup-paste")!;
  const picker = document.querySelector<HTMLInputElement>("#backup-file")!;
  const status = document.querySelector<HTMLElement>("#backup-status")!;
  const say = (text: string) => {
    status.textContent = text;
    status.scrollIntoView({ block: "nearest" });
  };
  own.addEventListener("focus", () => own.select());
  picker.addEventListener("change", () => {
    void picker.files?.[0]?.text().then(check, () => say("Impossible de lire ce fichier."));
    picker.value = "";
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      say("Code copié.");
    } catch {
      // Hors HTTPS, ou refusé par le navigateur : le joueur copie lui-même.
      own.focus();
      own.select();
      say("Ton navigateur bloque la copie. Le code est sélectionné : copie-le à la main.");
    }
  }
  function check(text: string) {
    const next = decodeProfile(catalog, text);
    if (!next) return say(text.trim() ? "Code incomplet ou incorrect. Rien n'a changé." : "Colle d'abord un code.");
    openSheet(`<h1 id="screen-title">Remplacer ta progression ?</h1><p>La progression de cet appareil sera perdue. Copie d'abord son code si tu veux la garder.</p>
      ${summary("Sauvegarde à reprendre", next)}${summary("Sur cet appareil", profile)}
      <div class="two"><button class="btn" data-id="close">Retour</button><button class="btn go" data-id="replace">Remplacer</button></div>`, {
      close: () => showBackup(catalog, profile, replace), replace: () => replace(next),
    });
  }
}

function download(code: string) {
  const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `kubrya-sauvegarde-${new Date().toISOString().slice(0, 10)}.txt` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

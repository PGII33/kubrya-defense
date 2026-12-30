import { online } from "../account";
import { PASSWORD_MAX, PASSWORD_MIN, isPassword, type Refusal } from "../core/account";
import { cleanName, NAME_MAX } from "../core/player";
import type { Profile } from "../core/profile";
import { loadRun } from "../save";
import { WHY } from "./labels";
import { escape } from "./room";
import { closeSheet, openSheet } from "./sheet";

const field = (id: string) => document.querySelector<HTMLInputElement>(`#${id}`)!;
const say = (text: string) => { const box = document.querySelector("#account-status"); if (box) box.textContent = text; };
const status = (text = "") => `<p class="note" id="account-status" role="status">${text}</p>`;
const nameField = (value: string) => `<h2><label for="account-name">Pseudo</label></h2><input id="account-name" class="field" type="text" maxlength="${NAME_MAX}" value="${escape(value)}" autocomplete="username" autocapitalize="off" spellcheck="false" />`;
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M4 4l16 16"/></svg>';
const passField = (label: string, kind: "new" | "current") => `<h2><label for="account-pass">${label}</label></h2><div class="pass"><input id="account-pass" class="field" type="password" maxlength="${PASSWORD_MAX}" autocomplete="${kind}-password" autocapitalize="off" autocorrect="off" spellcheck="false" /><button type="button" class="eye" data-id="eye" aria-label="Afficher le mot de passe" aria-pressed="false">${EYE}</button></div>`;
/** Montre ou masque le mot de passe saisi. Le champ garde le focus et le curseur. */
function toggleEye() {
  const input = field("account-pass");
  const eye = document.querySelector<HTMLButtonElement>(".pass .eye")!;
  const show = input.type === "password";
  const { selectionStart, selectionEnd } = input;
  input.type = show ? "text" : "password";
  eye.setAttribute("aria-pressed", String(show));
  eye.setAttribute("aria-label", `${show ? "Masquer" : "Afficher"} le mot de passe`);
  input.focus();
  input.setSelectionRange(selectionStart, selectionEnd);
}
/** L'appui sur l'œil ne doit pas retirer le focus au champ, ni fermer le clavier du téléphone. */
const keepFocus = () => document.querySelector(".pass .eye")!.addEventListener("pointerdown", (event) => event.preventDefault());

export interface AccountActions {
  /** Crée le compte avec la progression de l'appareil. */
  create(name: string, password: string | null): Promise<Refusal | null>;
  login(name: string, password: string): Promise<Refusal | null>;
  logout(): Promise<void>;
  /** Le compte a changé : les menus sont à redessiner. */
  done(): void;
}

let busy = false;
/** Une demande au serveur. ok : ce qui suit si elle passe. */
async function send(job: () => Promise<Refusal | null>, ok: () => void) {
  if (busy) return;
  busy = true;
  say("Un instant…");
  const refused = await job().catch((): Refusal => "reseau");
  busy = false;
  // La fenêtre a pu se fermer entre-temps.
  if (!document.querySelector("#screen:not([hidden]) #account-status")) return;
  if (refused) say(WHY[refused]);
  else ok();
}

export function showAccount(profile: Profile, actions: AccountActions, text = "") {
  const { info } = online;
  if (!info) return showCreate(profile, actions);
  if (info.lost) return showLogin(profile, actions);
  openSheet(`<h1 id="screen-title">${escape(info.name)}</h1><p>Le serveur garde ta progression et vérifie tes parties et tes invocations.</p>
    ${info.waiting ? `<p class="note">${info.waiting} partie${info.waiting > 1 ? "s" : ""} à vérifier, dès que le serveur répond.</p>` : ""}${status(text)}
    ${nameField(info.name)}<button class="btn" data-id="rename">Changer de pseudo</button>
    ${passField(info.secured ? "Nouveau mot de passe" : "Mot de passe", "new")}<button class="btn${info.secured ? "" : " go"}" data-id="protect">${info.secured ? "Changer de mot de passe" : "Ajouter un mot de passe"}</button>
    <p class="note">${info.secured ? "En changer déconnecte tes autres appareils." : "Sans mot de passe, ton compte n'existe que sur cet appareil : si tu effaces les données du navigateur, il est perdu."} ${PASSWORD_MIN} caractères au moins.</p>
    ${info.secured ? `<button class="btn" data-id="logout">Se déconnecter<small>De cet appareil seulement</small></button>` : ""}
    <button class="btn go" data-id="close">Fermer</button>`, {
    close: closeSheet,
    eye: toggleEye,
    rename: () => {
      const name = cleanName(field("account-name").value);
      if (!name) return say(WHY.pseudo);
      void send(() => online.rename(name), () => { actions.done(); showAccount(profile, actions, "C'est noté : on t'appellera comme ça partout."); });
    },
    protect: () => {
      const password = field("account-pass").value;
      if (!isPassword(password)) return say(WHY["mot-de-passe"]);
      void send(() => online.protect(password), () => { actions.done(); showAccount(profile, actions, "Mot de passe enregistré. Ton pseudo et lui ouvrent ton compte partout."); });
    },
    logout: () => openSheet(`<h1 id="screen-title">Se déconnecter ?</h1><p>Ta progression reste sur ton compte. Cet appareil repartira de zéro jusqu'à ta prochaine connexion.${info.waiting ? " Des parties attendent encore d'être vérifiées : elles seront perdues si le serveur ne répond pas." : ""}</p>${status()}
      <div class="two"><button class="btn" data-id="close">Retour</button><button class="btn go" data-id="yes">Se déconnecter</button></div>`, {
      close: () => showAccount(profile, actions),
      yes: () => void send(async () => { await actions.logout(); return null; }, closeSheet),
    }),
  });
  keepFocus();
}

function showCreate(profile: Profile, actions: AccountActions) {
  openSheet(`<h1 id="screen-title">Crée ton compte</h1><p>Ta progression actuelle y entre, et te suit sur tous tes appareils. Il ouvre aussi les classements, la coop et les duels.</p>
    ${nameField(profile.player?.name ?? "")}${passField("Mot de passe (facultatif)", "new")}
    <p class="note">${PASSWORD_MIN} caractères au moins. Il sert à te connecter ailleurs. N'en prends pas un que tu utilises déjà. Ton pseudo, tes équipes et tes scores sont visibles par tous.</p>
    ${loadRun() ? `<p class="note">Ta partie infinie en cours s'arrêtera là, et tu garderas ses gains.</p>` : ""}${status()}
    <button class="btn go" data-id="create">Créer mon compte</button>
    <button class="btn" data-id="login">J'ai déjà un compte</button><button class="btn flat" data-id="close">Plus tard</button>`, {
    close: closeSheet,
    eye: toggleEye,
    login: () => showLogin(profile, actions),
    create: () => {
      const name = cleanName(field("account-name").value);
      const password = field("account-pass").value;
      if (!name) return say(WHY.pseudo);
      if (password && !isPassword(password)) return say(WHY["mot-de-passe"]);
      void send(() => actions.create(name, password || null), () => { actions.done(); showAccount(profile, actions, "Ton compte est prêt."); });
    },
  });
  keepFocus();
}

function showLogin(profile: Profile, actions: AccountActions) {
  const lost = online.info;
  const played = Object.keys(profile.cleared).length;
  openSheet(`<h1 id="screen-title">Connexion</h1><p>${lost ? "Ton mot de passe a changé, ou cet appareil a été déconnecté. Reconnecte-toi pour continuer." : played ? `La progression de cet appareil (${played} niveau${played > 1 ? "x" : ""}) sera remplacée par celle de ton compte.` : "Ta progression arrive avec toi."}</p>
    ${nameField(lost?.name ?? profile.player?.name ?? "")}${passField("Mot de passe", "current")}${status()}
    <button class="btn go" data-id="login">Se connecter</button><button class="btn flat" data-id="close">${lost ? "Plus tard" : "Retour"}</button>`, {
    close: () => (lost ? closeSheet() : showCreate(profile, actions)),
    eye: toggleEye,
    login: () => {
      const name = cleanName(field("account-name").value);
      const password = field("account-pass").value;
      if (!name || !isPassword(password)) return say(WHY.identifiants);
      void send(() => actions.login(name, password), () => { closeSheet(); actions.done(); });
    },
  });
  keepFocus();
}

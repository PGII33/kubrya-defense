import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { version } from "./package.json";

/** Écrit sw.js avec la liste des fichiers du jeu. Son contenu change à chaque publication, ce qui déclenche la mise à jour. */
const serviceWorker = (): Plugin => ({
  name: "service-worker",
  apply: "build",
  generateBundle(_, bundle) {
    const files = ["./", "manifest.webmanifest", ...readdirSync("public/icons").map((file) => `icons/${file}`), ...Object.keys(bundle).filter((file) => file !== "index.html")].sort();
    const hash = createHash("sha256");
    for (const [name, file] of Object.entries(bundle).sort(([a], [b]) => (a < b ? -1 : 1))) hash.update(name).update(file.type === "chunk" ? file.code : file.source);
    for (const file of files) if (file.startsWith("icons/") || file.startsWith("manifest")) hash.update(readFileSync(`public/${file}`));
    const source = readFileSync("src/sw.js", "utf8").replace("__FILES__", JSON.stringify(files)).replace("__VERSION__", `${version}-${hash.digest("hex").slice(0, 10)}`);
    this.emitFile({ type: "asset", fileName: "sw.js", source });
  },
});

export default defineConfig({
  // Chemins relatifs : le jeu fonctionne aussi dans un sous-dossier, comme sur GitHub Pages.
  base: "./",
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [serviceWorker()],
  // Des robots jouent des parties entières : c'est long sur une machine chargée.
  test: { testTimeout: 60_000 },
});

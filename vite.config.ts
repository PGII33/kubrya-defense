import { defineConfig } from "vite";
import { version } from "./package.json";

export default defineConfig({
  // Chemins relatifs : le jeu fonctionne aussi dans un sous-dossier, comme sur GitHub Pages.
  base: "./",
  define: { __VERSION__: JSON.stringify(version) },
});

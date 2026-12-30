import { describe, expect, it } from "vitest";
import { CATALOG, contentOf } from "../src/content";
import { BLOCK, endlessContent } from "../src/core/endless";
import { WAVE_INCOME, waveIncome } from "../src/core/rules";
import { applyCommands, createGame } from "../src/core/sim";
import { threatsOf } from "../src/core/threats";
import type { WaveDef } from "../src/core/types";

const team = (...ids: string[]) => ids.map((id) => ({ id, evolved: false }));
const threat = (waves: WaveDef[], ids: string[], id: string) => threatsOf(CATALOG, waves, team(...ids)).find((t) => t.id === id);

describe("vagues spéciales", () => {
  it("changent leurs ennemis, jamais le catalogue ni les boss", () => {
    const before = JSON.stringify(CATALOG);
    for (const level of CATALOG.levels) {
      const { waves, enemies } = contentOf(level.id);
      waves.forEach((wave, i) => {
        const special = level.waves[i]!.special;
        expect(wave.special).toBe(special);
        for (const group of wave.groups) {
          const def = enemies[group.enemy]!;
          expect(def.special).toBe(def.boss ? undefined : special);
        }
      });
    }
    expect(JSON.stringify(CATALOG)).toBe(before);
  });
  it("chacune a son effet et rapporte plus", () => {
    const { enemies } = contentOf("2-3");
    const [plain, armored, fast] = [enemies.theiere!, enemies["theiere~cuirasse"]!, enemies["parapluie~ruee"]!];
    expect(armored.armor).toBeGreaterThan(plain.armor);
    expect(armored.reward).toBeGreaterThan(plain.reward);
    expect(fast.speed).toBeGreaterThan(enemies.parapluie!.speed);
    expect(contentOf("2-4").enemies["theiere~savon"] ?? contentOf("3-2").enemies["botte~savon"]).toMatchObject({ slowResist: 1 });
    expect(contentOf("2-2").enemies["chandelle~trempee"]).toMatchObject({ fireproof: true });
  });
  it("restent en Indigeste ; aucune avant le premier boss", () => {
    expect(contentOf("1-4+").waves[7]!.special).toBe("cuirasse");
    for (const id of ["1-1", "1-2", "1-3"]) expect(contentOf(id).waves.some((w) => w.special)).toBe(false);
    for (const level of CATALOG.levels.slice(3)) expect(level.waves.some((w) => w.special), level.id).toBe(true);
  });
  it("en mode infini, une juste avant chaque boss sauf le premier", () => {
    const themes = CATALOG.themes.map((t) => t.id);
    const { waves } = endlessContent(CATALOG, team("pip"), { seed: 4, relics: [], themes });
    waves.forEach((wave, i) => expect(!!wave.special, `vague ${i + 1}`).toBe(i >= BLOCK && i % BLOCK === BLOCK - 2));
  });
});

describe("revenu de vague", () => {
  it("arrive au lancement de chaque vague sauf la première, et grandit", () => {
    const content = contentOf("1-1");
    const launch = (wave: number) => applyCommands(content, { ...createGame(content, team("pip"), 1), wave }, [{ type: "lancerVague" }]);
    expect(launch(0).gravats).toBe(content.map.startGravats);
    expect(launch(1)).toMatchObject({ gravats: content.map.startGravats + waveIncome(2), events: [{ type: "vague", wave: 2, income: waveIncome(2) }] });
    expect(waveIncome(5) - waveIncome(4)).toBe(WAVE_INCOME.step);
  });
});

describe("dangers à prévoir", () => {
  const { waves } = CATALOG.levels.find((l) => l.id === "2-3")!;
  it("donne les vagues concernées", () => {
    expect(threat(waves, ["pip"], "cuirasse")!.waves).toEqual([6]);
    expect(threat(waves, ["pip"], "ruee")!.waves).toEqual([10]);
    expect(threat(waves, ["pip"], "volants")!.waves).toContain(1);
    expect(threatsOf(CATALOG, CATALOG.levels[0]!.waves, team("pip"))).toEqual([]);
  });
  it("dit qui sait y répondre", () => {
    expect(threat(waves, ["pip", "mousso", "boulon"], "volants")!.answers).toEqual(["pip"]);
    expect(threat(waves, ["pip", "botte", "chandelle"], "cuirasse")!.answers).toEqual(["botte", "chandelle"]);
    expect(threat(waves, ["pip", "mousso", "boulon"], "ruee")!.answers).toEqual(["mousso"]);
    expect(threat(waves, ["boulon"], "cuirasse")!.answers).toEqual([]);
  });
  it("Mirette ralentit une ruée et tient une foule, La Dernière Seconde frappe les groupes, volants compris", () => {
    const pair = ["mirette", "seconde"];
    expect(threat(waves, pair, "ruee")!.answers).toEqual(["mirette"]);
    expect(threat(waves, pair, "volants")!.answers).toEqual(["seconde"]);
    const all = CATALOG.levels.flatMap((l) => threatsOf(CATALOG, l.waves, team(...pair)));
    for (const id of ["foule", "soigneurs"]) expect(all.find((t) => t.id === id)!.answers).toEqual(pair);
    // Se serrer autour d'un meneur n'aide pas ; figer tout le monde, si.
    expect(all.find((t) => t.id === "meneurs")!.answers).toEqual([]);
    const evolved = CATALOG.levels.flatMap((l) => threatsOf(CATALOG, l.waves, [{ id: "mirette", evolved: true }]));
    expect(evolved.find((t) => t.id === "meneurs")!.answers).toEqual(["mirette"]);
  });
  it("tient compte de l'évolution", () => {
    const at = (evolved: boolean) => threatsOf(CATALOG, waves, [{ id: "pip", evolved }]).find((t) => t.id === "cuirasse")!.answers;
    expect(at(false)).toEqual([]);
    expect(at(true)).toEqual(["pip"]);
  });
  it("chaque danger de l'Histoire a au moins une réponse parmi les monstres capturables", () => {
    const captured = Object.values(CATALOG.towers).filter((t) => t.sources.includes("histoire")).map((t) => t.id);
    for (const level of CATALOG.levels) for (const { id, answers } of threatsOf(CATALOG, level.waves, team(...captured))) expect(answers.length, `${level.id} ${id}`).toBeGreaterThan(0);
  });
});

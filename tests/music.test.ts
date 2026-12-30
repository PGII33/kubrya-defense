import { beforeEach, expect, it, vi } from "vitest";

/** Un faux navigateur : on avance le temps, et on note ce qui est joué et ce qui reste branché. */
const fake = vi.hoisted(() => {
  const played: { bus: unknown; at: number; type?: string }[] = [];
  const plugged = new Set<unknown>();
  const ctx = {
    state: "running", currentTime: 0,
    createGain() {
      const node = { faded: false, gain: { value: 1, setTargetAtTime: (to: number) => { node.faded = to === 0; } }, connect: () => { plugged.add(node); }, disconnect: () => { plugged.delete(node); } };
      return node;
    },
  };
  return { played, plugged, ctx, ready: [] as (() => void)[] };
});
vi.mock("../src/settings", () => ({ musicVolume: () => 0.5 }));
vi.mock("../src/audio", () => ({
  audioOut: () => ({ ctx: fake.ctx, node: {} }),
  onWake: (ready: () => void) => fake.ready.push(ready),
  kitOf: (ctx: typeof fake.ctx, bus: unknown) => {
    const play = (sound: { at: number; type?: string }) => fake.played.push({ bus, at: ctx.currentTime + sound.at, type: sound.type });
    return { tone: play, noise: play };
  },
}));

function advance(seconds: number) {
  for (let i = 0; i < seconds / 0.06; i++) {
    fake.ctx.currentTime += 0.06;
    vi.advanceTimersByTime(60);
  }
}
let setMusic: typeof import("../src/music").setMusic;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { hidden: false });
  vi.resetModules();
  fake.ready.length = fake.played.length = 0;
  fake.plugged.clear();
  ({ setMusic } = await import("../src/music"));
  fake.ready.forEach((ready) => ready());
});

it("la musique de boss entre avec le boss, et l'ancienne s'efface sans rester branchée", () => {
  setMusic("mer", 1);
  advance(5);
  const before = fake.played.at(-1)!.bus as { faded: boolean };
  setMusic("mer", 2);
  const entry = fake.ctx.currentTime;
  const count = fake.played.length;
  advance(0.06);
  const boss = fake.played.slice(count);
  // La basse de boss, sur le premier temps.
  expect(boss.some((n) => n.type === "sawtooth" && n.at - entry < 0.15)).toBe(true);
  expect(boss.every((n) => n.bus !== before)).toBe(true);
  expect(before.faded).toBe(true);
  advance(1.2);
  // Il ne reste que le volume et la sortie en cours.
  expect(fake.plugged.size).toBe(2);
});
it("entre le calme et la vague, la phrase continue", () => {
  setMusic("gare", 0);
  advance(3);
  const before = fake.played.at(-1)!.bus;
  setMusic("gare", 1);
  advance(3);
  expect(fake.played.at(-1)!.bus).toBe(before);
});
it("ne rattrape pas les notes manquées pendant que l'audio était suspendu", () => {
  setMusic("ile", 1);
  advance(2);
  const count = fake.played.length;
  Object.assign(document, { hidden: true });
  advance(30);
  expect(fake.played.length).toBe(count);
  Object.assign(document, { hidden: false });
  advance(0.06);
  expect(fake.played.slice(count).every((n) => n.at >= fake.ctx.currentTime)).toBe(true);
  expect(fake.played.length - count).toBeLessThan(20);
});

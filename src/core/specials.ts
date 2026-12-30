import type { Catalog, Content, EnemyDef, SpecialWave } from "./types";

/** Vagues spéciales que le hasard peut tirer. Celles des événements n'y sont pas. */
export const usualSpecials = ({ specials }: Pick<Catalog, "specials">): SpecialWave[] => specials.filter((s) => !s.event);

/** Gravats en plus pour chaque ennemi d'une vague spéciale. */
const BONUS = 1.25;
/** Une élite encaisse déjà beaucoup : sa cuirasse est deux fois plus fine. */
const ELITE_ARMOR = 0.5;

function changed(def: EnemyDef, special: SpecialWave): EnemyDef {
  const armor = (special.armor ?? 0) * (def.coreDamage > 1 ? ELITE_ARMOR : 1);
  return {
    ...def, special: special.id,
    hp: Math.round(def.hp * (special.hp ?? 1)), speed: def.speed * (special.speed ?? 1), reward: Math.round(def.reward * BONUS),
    armor: def.armor + armor, slowResist: Math.max(def.slowResist, special.slowResist ?? 0), ...(special.fireproof && { fireproof: true }), ...(special.burst && { burst: special.burst }),
  };
}

/**
 * Les ennemis d'une vague spéciale sont des variantes, ajoutées au contenu sous le nom « ennemi~vague » : la simulation n'a rien d'autre à savoir.
 * Un boss ne change jamais.
 */
export function withSpecials(catalog: Pick<Catalog, "specials">, content: Content): Content {
  const enemies = { ...content.enemies };
  const waves = content.waves.map((wave) => {
    const special = catalog.specials.find((s) => s.id === wave.special);
    if (!special) return wave;
    return { ...wave, groups: wave.groups.map((group) => {
      const def = content.enemies[group.enemy]!;
      if (def.boss) return group;
      const id = `${group.enemy}~${special.id}`;
      enemies[id] = changed(def, special);
      return { ...group, enemy: id };
    }) };
  });
  return { ...content, enemies, waves };
}

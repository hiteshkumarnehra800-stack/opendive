// The full mob registry — every mob from Minecraft's roster (2026 list):
// passive, neutral, hostile, and the two bosses. Pure data; behavior code
// lives in mobs.js, models in mobModels.js.

// Helper: fill defaults, then apply overrides (extra may replace spawn wholly).
function m(key, name, cat, behavior, model, extra = {}) {
  return {
    key,
    name,
    cat,
    behavior,
    model,
    hp: 10,
    speed: 1.6,
    w: 0.6,
    h: 1.9,
    scale: 1,
    dmg: 2,                 // contact/melee damage
    groans: false,
    spawn: {
      dim: 'overworld', where: 'grass', when: 'day',
      pack: [1, 3], cap: 3, weight: 1, biome: null,
    },
    ...extra,
  };
}

const P = (body, extra = {}) => ({ body, ...extra });

export const MOB_LIST = [
  // ------------------------------------------------------------------ PASSIVE
  m('allay', 'Allay', 'passive', 'fly', {
    plan: 'bird', palette: P('#3aa8e0', { belly: '#8fd8ff', accent: '#2a7ab0' }), opts: { scale: 0.5 },
  }, { hp: 4, speed: 2.2, w: 0.4, h: 0.8, scale: 0.55, spawn: { dim: 'overworld', where: 'air', when: 'day', pack: [1, 1], cap: 1, weight: 1 } }),

  m('armadillo', 'Armadillo', 'passive', 'flee', {
    plan: 'quad', palette: P('#8a6a4a', { limb: '#6a4f36', accent: '#5a4632' }), opts: { bw: 0.55, bl: 0.8, bh: 0.4, lh: 0.22, hs: 0.34, ears: 'round', tail: false },
  }, { hp: 6, speed: 2.0, w: 0.6, h: 0.6, scale: 1, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 2, weight: 1 } }),

  m('axolotl', 'Axolotl', 'passive', 'swim', {
    plan: 'fish', palette: P('#f8b8d0', { belly: '#ffe0ec', accent: '#ff9ec4' }), opts: { scale: 0.7, axolotl: true, bl: 0.7 },
  }, { hp: 6, speed: 1.4, w: 0.5, h: 0.5, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 2], cap: 2, weight: 1 } }),

  m('bat', 'Bat', 'passive', 'fly', {
    plan: 'bird', palette: P('#5a4636', { belly: '#3a2e24', accent: '#3a2e24' }), opts: { scale: 0.45, lh: 0.1 },
  }, { hp: 4, speed: 2.4, w: 0.4, h: 0.6, scale: 0.5, groans: false, spawn: { dim: 'overworld', where: 'cave', when: 'any', pack: [1, 3], cap: 3, weight: 2 } }),

  m('camel', 'Camel', 'passive', 'flee', {
    plan: 'quad', palette: P('#d9b878', { limb: '#b89a5e', accent: '#c4a468' }), opts: { bw: 0.9, bl: 1.5, bh: 0.7, lh: 1.1, hs: 0.5, snout: true, hump: true, tail: false },
  }, { hp: 20, speed: 2.0, w: 1.0, h: 2.2, scale: 1, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 1, biome: 'desert', weight: 2 } }),

  m('camel_husk', 'Camel Husk', 'passive', 'flee', {
    plan: 'quad', palette: P('#c9a86a', { limb: '#a88a52', accent: '#b89a5e' }), opts: { bw: 0.9, bl: 1.5, bh: 0.7, lh: 1.1, hs: 0.5, snout: true, hump: true, tail: false },
  }, { hp: 18, speed: 1.8, w: 1.0, h: 2.2, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 1], cap: 1, biome: 'desert', weight: 2 } }),

  m('cat', 'Cat', 'passive', 'flee', {
    plan: 'quad', palette: P('#e8a33c', { limb: '#c98a2e', accent: '#8a5a1e' }), opts: { bw: 0.4, bl: 0.8, bh: 0.34, lh: 0.34, hs: 0.32, ears: 'pointy', snout: true },
  }, { hp: 6, speed: 2.6, w: 0.5, h: 0.7, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, weight: 2 } }),

  m('chicken', 'Chicken', 'passive', 'flee', {
    plan: 'bird', palette: P('#f2f2ee', { belly: '#e8e8e2', accent: '#e8483c' }), opts: { scale: 0.75, lh: 0.35 },
  }, { hp: 4, speed: 2.0, w: 0.5, h: 0.8, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 4, weight: 3 } }),

  m('cod', 'Cod', 'passive', 'swim', {
    plan: 'fish', palette: P('#c9a06a', { belly: '#e8d8b0', accent: '#a8844e' }), opts: { scale: 0.7 },
  }, { hp: 4, speed: 1.4, w: 0.5, h: 0.4, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [3, 6], cap: 8, weight: 4 } }),

  m('copper_golem', 'Copper Golem', 'passive', 'wander', {
    plan: 'golem', palette: P('#c87a48', { limb: '#a8623a', accent: '#7ab87a', head: '#d8925e' }),
  }, { hp: 16, speed: 1.2, w: 0.9, h: 2.4, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 1], cap: 1, weight: 1 } }),

  m('cow', 'Cow', 'passive', 'flee', {
    plan: 'quad', palette: P('#6b4a32', { limb: '#4a3526', belly: '#d9c9a8', accent: '#3a2a1e' }), opts: { bw: 0.8, bl: 1.2, bh: 0.6, lh: 0.55, hs: 0.5, snout: true, ears: 'pointy' },
  }, { hp: 10, speed: 1.8, w: 0.9, h: 1.4, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 5, weight: 4 } }),

  m('donkey', 'Donkey', 'passive', 'flee', {
    plan: 'quad', palette: P('#9a8878', { limb: '#7a6a5c', accent: '#4a4038' }), opts: { bw: 0.7, bl: 1.3, bh: 0.6, lh: 0.8, hs: 0.46, snout: true, ears: 'pointy', mane: true },
  }, { hp: 14, speed: 2.4, w: 0.8, h: 1.7, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, weight: 2 } }),

  m('frog', 'Frog', 'passive', 'flee', {
    plan: 'quad', palette: P('#7ab84a', { belly: '#d8e8a0', accent: '#5a9030' }), opts: { bw: 0.5, bl: 0.6, bh: 0.36, lh: 0.24, hs: 0.36, ears: 'round', tail: false },
  }, { hp: 6, speed: 2.2, w: 0.5, h: 0.6, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 3, weight: 2 } }),

  m('glow_squid', 'Glow Squid', 'passive', 'swim', {
    plan: 'squid', palette: P('#2a9ca0', { limb: '#1a7a80' }), opts: { scale: 0.9, glow: true },
  }, { hp: 8, speed: 1.4, w: 0.7, h: 1.1, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 3], cap: 3, weight: 2 } }),

  m('happy_ghast', 'Happy Ghast', 'passive', 'fly', {
    plan: 'ghast', palette: P('#8fc8f0', { limb: '#6aa8d8' }), opts: { scale: 0.75, happy: true },
  }, { hp: 12, speed: 1.8, w: 1.6, h: 1.6, scale: 0.8, spawn: { dim: 'overworld', where: 'air', when: 'day', pack: [1, 1], cap: 1, weight: 1 } }),

  m('horse', 'Horse', 'passive', 'flee', {
    plan: 'quad', palette: P('#a8763e', { limb: '#8a5f30', accent: '#3a2a1a' }), opts: { bw: 0.75, bl: 1.4, bh: 0.65, lh: 0.9, hs: 0.48, snout: true, ears: 'pointy', mane: true },
  }, { hp: 16, speed: 3.0, w: 0.9, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 4, weight: 3 } }),

  m('mooshroom', 'Mooshroom', 'passive', 'flee', {
    plan: 'quad', palette: P('#c93030', { limb: '#a02424', belly: '#e8d8c0', accent: '#f2f2f2' }), opts: { bw: 0.8, bl: 1.2, bh: 0.6, lh: 0.55, hs: 0.5, snout: true, ears: 'pointy' },
  }, { hp: 10, speed: 1.8, w: 0.9, h: 1.4, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 3], cap: 2, weight: 1 } }),

  m('mule', 'Mule', 'passive', 'flee', {
    plan: 'quad', palette: P('#7a5a42', { limb: '#5e4534', accent: '#3a2c20' }), opts: { bw: 0.72, bl: 1.35, bh: 0.62, lh: 0.85, hs: 0.47, snout: true, ears: 'pointy', mane: true },
  }, { hp: 14, speed: 2.4, w: 0.8, h: 1.8, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, weight: 2 } }),

  m('ocelot', 'Ocelot', 'passive', 'flee', {
    plan: 'quad', palette: P('#d9b44a', { limb: '#b8953a', accent: '#5a4a20' }), opts: { bw: 0.4, bl: 0.85, bh: 0.34, lh: 0.36, hs: 0.32, ears: 'pointy', snout: true },
  }, { hp: 6, speed: 2.8, w: 0.5, h: 0.7, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, biome: 'forest', weight: 2 } }),

  m('parrot', 'Parrot', 'passive', 'fly', {
    plan: 'bird', palette: P('#e03030', { belly: '#3050d0', accent: '#e8d030' }), opts: { scale: 0.55, lh: 0.3 },
  }, { hp: 4, speed: 2.6, w: 0.4, h: 0.7, scale: 0.6, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 3, biome: 'forest', weight: 2 } }),

  m('pig', 'Pig', 'passive', 'flee', {
    plan: 'quad', palette: P('#f0a8b8', { limb: '#d88a9c', belly: '#f8c8d2', accent: '#e88a9c' }), opts: { bw: 0.7, bl: 1.0, bh: 0.55, lh: 0.35, hs: 0.46, snout: true, ears: 'pointy', tail: false },
  }, { hp: 8, speed: 1.8, w: 0.8, h: 1.0, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 5, weight: 4 } }),

  m('rabbit', 'Rabbit', 'passive', 'flee', {
    plan: 'quad', palette: P('#c9a882', { limb: '#a88a66', belly: '#e8d8c0' }), opts: { bw: 0.34, bl: 0.5, bh: 0.32, lh: 0.28, hs: 0.3, ears: 'pointy', tail: false },
  }, { hp: 4, speed: 2.8, w: 0.4, h: 0.6, scale: 0.85, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 4, weight: 3 } }),

  m('salmon', 'Salmon', 'passive', 'swim', {
    plan: 'fish', palette: P('#b8c4cc', { belly: '#e8eef2', accent: '#d06a5a' }), opts: { scale: 0.75 },
  }, { hp: 4, speed: 1.6, w: 0.5, h: 0.4, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [3, 6], cap: 8, weight: 4 } }),

  m('sheep', 'Sheep', 'passive', 'flee', {
    plan: 'quad', palette: P('#e8e8e4', { limb: '#c9c9c4', belly: '#f2f2ee', accent: '#d8b89a' }), opts: { bw: 0.75, bl: 1.1, bh: 0.62, lh: 0.45, hs: 0.44, snout: true, ears: 'pointy' },
  }, { hp: 8, speed: 1.8, w: 0.8, h: 1.3, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 5, weight: 4 } }),

  m('skeleton_horse', 'Skeleton Horse', 'passive', 'flee', {
    plan: 'quad', palette: P('#c9c9c0', { limb: '#a8a8a0', accent: '#8a8a82' }), opts: { bw: 0.75, bl: 1.4, bh: 0.6, lh: 0.9, hs: 0.48, snout: true, ears: 'pointy', mane: true },
  }, { hp: 14, speed: 2.8, w: 0.9, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('sniffer', 'Sniffer', 'passive', 'wander', {
    plan: 'quad', palette: P('#6a9a4a', { limb: '#4a7a34', belly: '#d8c890', accent: '#c96a4a' }), opts: { bw: 1.1, bl: 1.7, bh: 0.8, lh: 0.55, hs: 0.7, snout: true, tail: false },
  }, { hp: 14, speed: 1.0, w: 1.2, h: 1.7, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 1], cap: 1, weight: 1 } }),

  m('snow_golem', 'Snow Golem', 'passive', 'flee', {
    plan: 'biped', palette: P('#f2f6fa', { limb: '#e0e8f0', belly: '#ffffff', head: '#f8a020', accent: '#f8a020' }), opts: { scale: 0.95 },
  }, { hp: 8, speed: 1.4, w: 0.7, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 1], cap: 1, biome: 'cold', weight: 1 } }),

  m('squid', 'Squid', 'passive', 'swim', {
    plan: 'squid', palette: P('#3a6a9c', { limb: '#2a4a70' }), opts: { scale: 0.95 },
  }, { hp: 10, speed: 1.3, w: 0.8, h: 1.2, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 3], cap: 4, weight: 3 } }),

  m('strider', 'Strider', 'passive', 'flee', {
    plan: 'quad', palette: P('#c94a4a', { limb: '#8a6a9a', belly: '#e88a8a', accent: '#f2f2f2' }), opts: { bw: 0.7, bl: 1.0, bh: 0.6, lh: 1.0, hs: 0.5, snout: true, ears: 'pointy', tail: false },
  }, { hp: 10, speed: 1.5, w: 0.8, h: 2.0, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 3], cap: 4, weight: 4 } }),

  m('tadpole', 'Tadpole', 'passive', 'swim', {
    plan: 'fish', palette: P('#5a4a3a', { belly: '#7a6a52' }), opts: { scale: 0.4, tadpole: true, bl: 0.5, bh: 0.24 },
  }, { hp: 2, speed: 1.0, w: 0.3, h: 0.3, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [2, 5], cap: 6, weight: 3 } }),

  m('tropical_fish', 'Tropical Fish', 'passive', 'swim', {
    plan: 'fish', palette: P('#f08030', { belly: '#f8f0e0', accent: '#3050d0' }), opts: { scale: 0.55 },
  }, { hp: 4, speed: 1.5, w: 0.4, h: 0.35, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [3, 6], cap: 8, weight: 4 } }),

  m('turtle', 'Turtle', 'passive', 'flee', {
    plan: 'quad', palette: P('#4a9a5a', { limb: '#3a7a48', belly: '#c9b878', accent: '#2e6a3a' }), opts: { bw: 0.8, bl: 1.1, bh: 0.4, lh: 0.24, hs: 0.4, snout: true, shell: true, tail: false },
  }, { hp: 10, speed: 1.0, w: 0.9, h: 0.7, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 3, weight: 2 } }),

  m('villager', 'Villager', 'passive', 'flee', {
    plan: 'biped', palette: P('#8a6a4a', { limb: '#6a4f36', belly: '#a8845e', head: '#c9a07a', accent: '#8a5a3a' }), opts: { nose: true, hat: false },
  }, { hp: 20, speed: 1.6, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, weight: 1 } }),

  m('wandering_trader', 'Wandering Trader', 'passive', 'flee', {
    plan: 'biped', palette: P('#3a5a8a', { limb: '#2a4066', belly: '#4a6aa8', head: '#c9a07a', accent: '#2a4066' }), opts: { nose: true },
  }, { hp: 20, speed: 1.6, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 1], cap: 1, weight: 1 } }),

  m('zombie_horse', 'Zombie Horse', 'passive', 'flee', {
    plan: 'quad', palette: P('#5a7a4a', { limb: '#46603a', accent: '#3a4a30' }), opts: { bw: 0.75, bl: 1.4, bh: 0.6, lh: 0.9, hs: 0.48, snout: true, ears: 'pointy', mane: true },
  }, { hp: 14, speed: 2.6, w: 0.9, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('nautilus', 'Nautilus', 'passive', 'swim', {
    plan: 'fish', palette: P('#d9c9a0', { belly: '#f0e8d0', accent: '#a88a5a' }), opts: { scale: 0.7, snout: true },
  }, { hp: 6, speed: 1.3, w: 0.5, h: 0.5, scale: 0.9, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 3], cap: 3, weight: 2 } }),

  // ------------------------------------------------------------------ NEUTRAL
  m('bee', 'Bee', 'neutral', 'fly', {
    plan: 'bug', palette: P('#e8b820', { limb: '#3a2a14', belly: '#3a2a14', accent: '#f8e8a0' }), opts: { scale: 0.5, bw: 0.4, bl: 0.5, bh: 0.34, legs: 6, wings: true },
  }, { hp: 10, speed: 2.6, w: 0.5, h: 0.5, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 3, weight: 2 } }),

  m('cave_spider', 'Cave Spider', 'neutral', 'spider', {
    plan: 'bug', palette: P('#2a4a6a', { limb: '#1a3048', belly: '#3a6a90' }), opts: { scale: 0.6, bw: 0.5, bl: 0.7, bh: 0.28, legs: 8, spider: true },
  }, { hp: 8, speed: 2.2, w: 0.7, h: 0.6, scale: 0.9, dmg: 2, spawn: { dim: 'overworld', where: 'cave', when: 'any', pack: [1, 3], cap: 3, weight: 2 } }),

  m('dolphin', 'Dolphin', 'neutral', 'neutral', {
    plan: 'fish', palette: P('#7a8a98', { belly: '#c9d4dc', accent: '#5a6a78' }), opts: { scale: 1.1, snout: true, dorsal: true, flukes: true, bl: 1.2 },
  }, { hp: 10, speed: 3.0, w: 0.8, h: 0.7, neverAnger: true, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 3], cap: 3, biome: 'ocean', weight: 2 } }),

  m('drowned', 'Drowned', 'neutral', 'drowned', {
    plan: 'biped', palette: P('#3a7a78', { limb: '#2a5a58', belly: '#4a9a94', head: '#4a8a86', accent: '#78b8b0' }), opts: { nose: false },
  }, { hp: 20, speed: 1.7, groans: true, spawn: { dim: 'overworld', where: 'water', when: 'night', pack: [1, 2], cap: 3, weight: 2 } }),

  m('enderman', 'Enderman', 'neutral', 'enderman', {
    plan: 'biped', palette: P('#1a1a20', { limb: '#14141a', head: '#22222a' }), opts: { thin: true, scale: 1.15, legH: 1.1, torsoH: 0.75, armL: 1.3, headS: 0.45, eyeColor: '#d870ff' },
  }, { hp: 40, speed: 2.6, w: 0.7, h: 2.9, scale: 1, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 1], cap: 2, weight: 2 } }),

  m('fox', 'Fox', 'neutral', 'neutral', {
    plan: 'quad', palette: P('#e87830', { limb: '#c9621e', belly: '#f2f2ee', accent: '#f2f2ee' }), opts: { bw: 0.42, bl: 0.9, bh: 0.36, lh: 0.34, hs: 0.34, snout: true, ears: 'pointy', tailL: 0.45 },
  }, { hp: 8, speed: 2.6, w: 0.5, h: 0.7, scale: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'night', pack: [1, 2], cap: 2, biome: 'forest', weight: 2 } }),

  m('goat', 'Goat', 'neutral', 'neutral', {
    plan: 'quad', palette: P('#d9d4c8', { limb: '#b8b2a4', belly: '#e8e4da', accent: '#8a7a5a' }), opts: { bw: 0.6, bl: 1.0, bh: 0.55, lh: 0.6, hs: 0.44, snout: true, ears: 'pointy', horn: true, tail: false },
  }, { hp: 10, speed: 2.4, w: 0.7, h: 1.4, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 3], cap: 3, weight: 2 } }),

  m('iron_golem', 'Iron Golem', 'neutral', 'neutral', {
    plan: 'golem', palette: P('#c8c4b8', { limb: '#a8a49a', accent: '#5a7a3a', head: '#d4d0c4' }),
  }, { hp: 60, speed: 1.4, w: 1.0, h: 2.6, dmg: 6, spawn: { dim: 'overworld', where: 'grass', when: 'any', pack: [1, 1], cap: 1, weight: 1 } }),

  m('llama', 'Llama', 'neutral', 'llama', {
    plan: 'quad', palette: P('#d9c9a8', { limb: '#b8a888', belly: '#e8dcc4', accent: '#8a7a5a' }), opts: { bw: 0.65, bl: 1.1, bh: 0.6, lh: 0.85, hs: 0.42, snout: true, ears: 'pointy', headUp: 0.45, mane: true },
  }, { hp: 12, speed: 2.2, w: 0.8, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [2, 4], cap: 4, weight: 2 } }),

  m('panda', 'Panda', 'neutral', 'neutral', {
    plan: 'quad', palette: P('#f2f2ee', { limb: '#1a1a1e', belly: '#ffffff', accent: '#1a1a1e', head: '#f2f2ee' }), opts: { bw: 0.8, bl: 1.1, bh: 0.6, lh: 0.45, hs: 0.5, ears: 'round', snout: true, tail: false },
  }, { hp: 20, speed: 1.8, w: 0.9, h: 1.3, dmg: 4, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, biome: 'forest', weight: 1 } }),

  m('piglin', 'Piglin', 'neutral', 'neutral', {
    plan: 'biped', palette: P('#d9a08a', { limb: '#b8826e', belly: '#e8b8a4', head: '#e8b098', accent: '#8a5a3a' }), opts: { nose: true },
  }, { hp: 16, speed: 1.8, w: 0.6, h: 1.9, groans: true, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [2, 4], cap: 5, weight: 4 } }),

  m('polar_bear', 'Polar Bear', 'neutral', 'neutral', {
    plan: 'quad', palette: P('#eef0ee', { limb: '#d0d4d2', belly: '#ffffff', accent: '#c9cdcb' }), opts: { bw: 0.9, bl: 1.4, bh: 0.7, lh: 0.5, hs: 0.55, snout: true, ears: 'round', tail: false },
  }, { hp: 24, speed: 2.4, w: 1.0, h: 1.5, dmg: 5, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 2, biome: 'cold', weight: 2 } }),

  m('pufferfish', 'Pufferfish', 'neutral', 'puffer', {
    plan: 'fish', palette: P('#e8c830', { belly: '#f8e880', accent: '#c9a010' }), opts: { scale: 0.55, bl: 0.5, bh: 0.4 },
  }, { hp: 6, speed: 1.0, w: 0.5, h: 0.5, dmg: 3, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 2], cap: 3, weight: 2 } }),

  m('spider', 'Spider', 'neutral', 'spider', {
    plan: 'bug', palette: P('#3a2a33', { limb: '#241a20', belly: '#4a3840' }), opts: { scale: 0.9, bw: 0.7, bl: 0.9, bh: 0.34, legs: 8, spider: true },
  }, { hp: 12, speed: 2.4, w: 1.0, h: 0.7, dmg: 2, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 3], cap: 4, weight: 3 } }),

  m('trader_llama', 'Trader Llama', 'neutral', 'llama', {
    plan: 'quad', palette: P('#e8e4da', { limb: '#c9c4b8', belly: '#f2efe8', accent: '#3a5a8a' }), opts: { bw: 0.65, bl: 1.1, bh: 0.6, lh: 0.85, hs: 0.42, snout: true, ears: 'pointy', headUp: 0.45, mane: true },
  }, { hp: 12, speed: 2.2, w: 0.8, h: 1.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 2], cap: 1, weight: 1 } }),

  m('wolf', 'Wolf', 'neutral', 'neutral', {
    plan: 'quad', palette: P('#b8b4ae', { limb: '#98948e', belly: '#d9d6d0', accent: '#78746e' }), opts: { bw: 0.45, bl: 0.9, bh: 0.4, lh: 0.4, hs: 0.36, snout: true, ears: 'pointy', tailL: 0.4 },
  }, { hp: 10, speed: 2.8, w: 0.6, h: 0.9, spawn: { dim: 'overworld', where: 'grass', when: 'day', pack: [1, 4], cap: 4, weight: 3 } }),

  m('zombie_nautilus', 'Zombie Nautilus', 'neutral', 'drowned', {
    plan: 'fish', palette: P('#4a6a58', { belly: '#5a7a66', accent: '#3a4a40' }), opts: { scale: 0.85, snout: true },
  }, { hp: 16, speed: 1.5, w: 0.6, h: 0.6, groans: true, spawn: { dim: 'overworld', where: 'water', when: 'night', pack: [1, 2], cap: 2, weight: 2 } }),

  m('zombified_piglin', 'Zombified Piglin', 'neutral', 'neutral', {
    plan: 'biped', palette: P('#d9a0a0', { limb: '#b8828a', belly: '#e8b8b0', head: '#7aa05a', accent: '#5a7a4a' }), opts: { nose: true },
  }, { hp: 20, speed: 1.8, w: 0.6, h: 1.9, groans: true, packAnger: true, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [2, 4], cap: 6, weight: 5 } }),

  // ------------------------------------------------------------------ HOSTILE
  m('blaze', 'Blaze', 'hostile', 'flier', {
    plan: 'blaze', palette: P('#ff9a10', { accent: '#ffd23a', head: '#ffb830' }),
  }, { hp: 20, speed: 2.0, w: 0.7, h: 1.6, dmg: 4, fly: true, attack: { type: 'fireball', range: 20, cd: 2.4, dmg: 4 }, spawn: { dim: 'nether', where: 'fortress', when: 'any', pack: [1, 2], cap: 3, weight: 3 } }),

  m('bogged', 'Bogged', 'hostile', 'ranged', {
    plan: 'biped', palette: P('#8a9a78', { limb: '#6a7a5c', belly: '#9aaa88', head: '#a8b898', accent: '#5a6a4a' }), opts: { scale: 0.98 },
  }, { hp: 16, speed: 1.7, groans: false, attack: { type: 'arrow', range: 14, cd: 2.0, dmg: 3 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 2, weight: 2 } }),

  m('breeze', 'Breeze', 'hostile', 'flier', {
    plan: 'blaze', palette: P('#6a8af0', { accent: '#a8c0ff', head: '#8aa4f8' }),
  }, { hp: 18, speed: 2.4, w: 0.7, h: 1.5, fly: true, attack: { type: 'wind', range: 16, cd: 2.6, dmg: 3 }, spawn: { dim: 'overworld', where: 'air', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('creaking', 'Creaking', 'hostile', 'creaking', {
    plan: 'biped', palette: P('#4a3a2a', { limb: '#3a2e20', belly: '#5a4836', head: '#5a4836', accent: '#2a2018' }), opts: { thin: true, legH: 0.9, armL: 0.9 },
  }, { hp: 20, speed: 1.6, w: 0.7, h: 2.3, dmg: 5, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('creeper', 'Creeper', 'hostile', 'creeper', {
    plan: 'creeper', palette: P('#5ad15a', { limb: '#48b048', head: '#62dd62' }),
  }, { hp: 12, speed: 1.9, w: 0.6, h: 1.7, dmg: 0, attack: { type: 'explode', range: 2.6, cd: 3.0, dmg: 8 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 4, weight: 4 } }),

  m('elder_guardian', 'Elder Guardian', 'hostile', 'guardian', {
    plan: 'guardian', palette: P('#a8a090', { accent: '#8a8272', belly: '#c9c0b0' }), opts: { scale: 1.5, elder: true },
  }, { hp: 40, speed: 1.2, w: 1.4, h: 1.4, scale: 1.4, dmg: 4, attack: { type: 'beam', range: 15, cd: 2.4, dmg: 4 }, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 1], cap: 1, biome: 'ocean', weight: 1 } }),

  m('endermite', 'Endermite', 'hostile', 'hostile', {
    plan: 'bug', palette: P('#7a5a9a', { limb: '#5a3e78', belly: '#9a7aba' }), opts: { scale: 0.5, bw: 0.4, bl: 0.55, bh: 0.3, legs: 6, silverfish: true },
  }, { hp: 8, speed: 2.4, w: 0.5, h: 0.5, scale: 0.9, dmg: 2, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 2, weight: 1 } }),

  m('evoker', 'Evoker', 'hostile', 'evoker', {
    plan: 'biped', palette: P('#6a6a72', { limb: '#4e4e56', belly: '#7a7a82', head: '#c9a07a', accent: '#3a3a42' }), opts: { nose: true, hat: true },
  }, { hp: 24, speed: 1.7, w: 0.6, h: 1.9, dmg: 3, attack: { type: 'magic', range: 14, cd: 2.8, dmg: 4 }, summon: { key: 'vex', cd: 9, max: 3 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('ghast', 'Ghast', 'hostile', 'flier', {
    plan: 'ghast', palette: P('#e8e4e0', { limb: '#cfcac4' }), opts: { scale: 1.4 },
  }, { hp: 10, speed: 2.2, w: 2.2, h: 2.2, scale: 1.3, fly: true, dmg: 4, attack: { type: 'fireball', range: 26, cd: 3.0, dmg: 6, explode: 1.6 }, groans: true, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 1], cap: 2, weight: 2 } }),

  m('guardian', 'Guardian', 'hostile', 'guardian', {
    plan: 'guardian', palette: P('#5a9ca0', { accent: '#d8c060', belly: '#7ab4b8' }),
  }, { hp: 20, speed: 1.6, w: 0.9, h: 0.9, dmg: 3, attack: { type: 'beam', range: 14, cd: 2.2, dmg: 3 }, spawn: { dim: 'overworld', where: 'water', when: 'any', pack: [1, 3], cap: 4, biome: 'ocean', weight: 3 } }),

  m('hoglin', 'Hoglin', 'hostile', 'hostile', {
    plan: 'quad', palette: P('#c98a78', { limb: '#a86e5e', belly: '#e8b0a0', accent: '#f2f2ee' }), opts: { bw: 0.9, bl: 1.4, bh: 0.75, lh: 0.5, hs: 0.6, snout: true, ears: 'pointy', horn: true, tail: false },
  }, { hp: 24, speed: 2.2, w: 1.1, h: 1.6, dmg: 4, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 3], cap: 4, weight: 4 } }),

  m('husk', 'Husk', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#c9a878', { limb: '#a88a5e', belly: '#d9bc90', head: '#b89a6a' }),
  }, { hp: 20, speed: 1.7, groans: true, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 3, biome: 'desert', weight: 3 } }),

  m('magma_cube', 'Magma Cube', 'hostile', 'splitter', {
    plan: 'blob', palette: P('#3a1a14', { }), opts: { size: 2, magma: true },
  }, { hp: 16, speed: 1.6, w: 1.2, h: 1.2, dmg: 4, hop: true, split: true, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 2], cap: 3, weight: 3 } }),

  m('parched', 'Parched', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#d9c9a0', { limb: '#b8a882', belly: '#e8dcc0', head: '#c9b890' }),
  }, { hp: 18, speed: 1.9, groans: true, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 3], cap: 4, biome: 'desert', weight: 3 } }),

  m('phantom', 'Phantom', 'hostile', 'phantom', {
    plan: 'phantom', palette: P('#3a6a5a', { accent: '#2a4a3a', head: '#4a7a68' }),
  }, { hp: 20, speed: 3.0, w: 1.4, h: 1.0, fly: true, dmg: 5, spawn: { dim: 'overworld', where: 'air', when: 'night', pack: [1, 2], cap: 2, weight: 1 } }),

  m('piglin_brute', 'Piglin Brute', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#d9a08a', { limb: '#b8826e', belly: '#8a6a20', head: '#e8b098', accent: '#c9a020' }), opts: { nose: true },
  }, { hp: 30, speed: 2.0, w: 0.7, h: 2.0, dmg: 6, groans: true, spawn: { dim: 'nether', where: 'fortress', when: 'any', pack: [1, 1], cap: 1, weight: 2 } }),

  m('pillager', 'Pillager', 'hostile', 'ranged', {
    plan: 'biped', palette: P('#7a7a82', { limb: '#5e5e66', belly: '#8a8a92', head: '#9a9aa2', accent: '#4a4a52' }),
  }, { hp: 20, speed: 1.8, w: 0.6, h: 1.95, dmg: 3, attack: { type: 'arrow', range: 16, cd: 1.9, dmg: 4 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 3], cap: 3, weight: 2 } }),

  m('ravager', 'Ravager', 'hostile', 'hostile', {
    plan: 'quad', palette: P('#6a5a50', { limb: '#4e423a', belly: '#8a7a6e', accent: '#c9c4b8' }), opts: { bw: 1.2, bl: 1.9, bh: 1.0, lh: 0.6, hs: 0.8, snout: true, ears: 'pointy', horn: true, tail: false },
  }, { hp: 40, speed: 2.6, w: 1.4, h: 1.8, dmg: 6, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('shulker', 'Shulker', 'hostile', 'stationary', {
    plan: 'blob', palette: P('#8a6a9a', { }), opts: { size: 0.9, scale: 0.9 },
  }, { hp: 24, speed: 0, w: 1.0, h: 1.0, dmg: 0, attack: { type: 'bullet', range: 16, cd: 2.6, dmg: 4 }, spawn: { dim: 'end', where: 'island', when: 'any', pack: [1, 3], cap: 5, weight: 4 } }),

  m('silverfish', 'Silverfish', 'hostile', 'hostile', {
    plan: 'bug', palette: P('#9a9aa2', { limb: '#7a7a82', accent: '#6a6a72' }), opts: { scale: 0.5, bw: 0.36, bl: 0.6, bh: 0.26, legs: 8, silverfish: true },
  }, { hp: 8, speed: 2.6, w: 0.5, h: 0.4, scale: 0.9, dmg: 2, spawn: { dim: 'overworld', where: 'cave', when: 'any', pack: [2, 4], cap: 4, weight: 3 } }),

  m('skeleton', 'Skeleton', 'hostile', 'ranged', {
    plan: 'biped', palette: P('#c9c9c4', { limb: '#a8a8a2', belly: '#d9d9d4', head: '#d4d4ce' }),
  }, { hp: 16, speed: 1.8, w: 0.6, h: 1.95, dmg: 2, attack: { type: 'arrow', range: 16, cd: 1.8, dmg: 3 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 3], cap: 4, weight: 4 } }),

  m('slime', 'Slime', 'hostile', 'splitter', {
    plan: 'blob', palette: P('#6ad16a', { }), opts: { size: 2 },
  }, { hp: 12, speed: 1.5, w: 1.2, h: 1.2, dmg: 3, hop: true, split: true, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 2], cap: 3, weight: 2 } }),

  m('stray', 'Stray', 'hostile', 'ranged', {
    plan: 'biped', palette: P('#a8b8c0', { limb: '#8a98a0', belly: '#c9d4da', head: '#b8c8d0' }),
  }, { hp: 16, speed: 1.8, w: 0.6, h: 1.95, attack: { type: 'arrow', range: 15, cd: 1.9, dmg: 3, slow: true }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 3, biome: 'cold', weight: 3 } }),

  m('vex', 'Vex', 'hostile', 'flier', {
    plan: 'bird', palette: P('#8a9ab8', { belly: '#a8b8d0', accent: '#6a7a98' }), opts: { scale: 0.4, lh: 0.15 },
  }, { hp: 8, speed: 3.2, w: 0.4, h: 0.6, scale: 0.5, fly: true, dmg: 3, transient: true, spawn: { dim: 'overworld', where: 'air', when: 'night', pack: [1, 1], cap: 0, weight: 0 } }),

  m('vindicator', 'Vindicator', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#5a5a62', { limb: '#46464e', belly: '#6a6a72', head: '#9a8a7a', accent: '#3a3a42' }), opts: { nose: true },
  }, { hp: 24, speed: 2.6, w: 0.6, h: 1.95, dmg: 5, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 2, weight: 1 } }),

  m('warden', 'Warden', 'hostile', 'warden', {
    plan: 'biped', palette: P('#1a4a52', { limb: '#123840', belly: '#2a6a72', head: '#1a4a52', accent: '#40c8d8' }), opts: { scale: 1.25, torsoW: 0.62, torsoH: 0.8 },
  }, { hp: 150, speed: 1.3, w: 0.9, h: 2.5, dmg: 8, attack: { type: 'melee', range: 2.0, cd: 1.6, dmg: 8 }, sonic: { range: 18, cd: 6, dmg: 5 }, spawn: { dim: 'overworld', where: 'cave', when: 'any', pack: [1, 1], cap: 1, weight: 1 } }),

  m('witch', 'Witch', 'hostile', 'ranged', {
    plan: 'biped', palette: P('#4a3a5a', { limb: '#3a2e48', belly: '#5a4a6a', head: '#c9a07a', accent: '#2a7a4a' }), opts: { nose: true, hat: true },
  }, { hp: 26, speed: 1.7, w: 0.6, h: 1.95, dmg: 2, attack: { type: 'potion', range: 14, cd: 3.0, dmg: 4 }, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 1], cap: 1, weight: 1 } }),

  m('wither_skeleton', 'Wither Skeleton', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#2e2e33', { limb: '#24242a', belly: '#3a3a40', head: '#3a3a40' }), opts: { scale: 1.35, thin: true, legH: 0.85, armL: 0.9 },
  }, { hp: 24, speed: 2.0, w: 0.7, h: 2.5, dmg: 5, witherHit: true, drops: [{ id: 'wither_skull', chance: 0.22 }], spawn: { dim: 'nether', where: 'fortress', when: 'any', pack: [1, 2], cap: 3, weight: 3 } }),

  m('zoglin', 'Zoglin', 'hostile', 'hostile', {
    plan: 'quad', palette: P('#d9c4b8', { limb: '#b8a49a', belly: '#e8d4c8', accent: '#f2f2ee' }), opts: { bw: 0.9, bl: 1.4, bh: 0.75, lh: 0.5, hs: 0.6, snout: true, ears: 'pointy', horn: true, tail: false },
  }, { hp: 24, speed: 2.2, w: 1.1, h: 1.6, dmg: 5, spawn: { dim: 'nether', where: 'surface', when: 'any', pack: [1, 2], cap: 2, weight: 2 } }),

  m('zombie', 'Zombie', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#3e5f8a', { limb: '#3a4a6a', belly: '#4a6a98', head: '#4a8f3f' }), opts: { nose: false },
  }, { hp: 20, speed: 1.9, groans: true, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 3], cap: 6, weight: 5 } }),

  m('zombie_villager', 'Zombie Villager', 'hostile', 'hostile', {
    plan: 'biped', palette: P('#6a8a4a', { limb: '#4a6a38', belly: '#7a9a5a', head: '#5a9a4a', accent: '#8a6a4a' }), opts: { nose: true },
  }, { hp: 20, speed: 1.7, groans: true, spawn: { dim: 'overworld', where: 'surface', when: 'night', pack: [1, 2], cap: 3, weight: 3 } }),

  // ------------------------------------------------------------------ BOSSES
  m('ender_dragon', 'Ender Dragon', 'boss', 'dragon', {
    plan: 'dragon', palette: P('#2a2733', { accent: '#1a1820', limb: '#22202a', head: '#322e3d' }),
  }, { hp: 200, speed: 6, w: 3.0, h: 3.0, scale: 1.6, dmg: 6, boss: true, spawn: { dim: 'end', where: 'none', when: 'any', pack: [0, 0], cap: 1, weight: 0 } }),

  m('wither', 'Wither', 'boss', 'wither', {
    plan: 'wither', palette: P('#2e2e33', { head: '#3a3a40', limb: '#24242a' }),
  }, { hp: 300, speed: 2.6, w: 1.6, h: 2.2, scale: 1.5, dmg: 5, boss: true, fly: true, attack: { type: 'fireball', range: 22, cd: 3.4, dmg: 5, explode: 1.4 }, groans: true, spawn: { dim: 'overworld', where: 'none', when: 'any', pack: [0, 0], cap: 1, weight: 0 } }),
];

export const MOBS = new Map(MOB_LIST.map((d) => [d.key, d]));

export function getMob(key) {
  return MOBS.get(key);
}

/** All spawnable (non-boss, non-summoned) mob keys for a dimension. */
export function spawnableKeys(dim) {
  return MOB_LIST
    .filter((d) => d.spawn.weight > 0 && (d.spawn.dim === dim))
    .map((d) => d.key);
}

// Block registry: ids, textures (atlas tiles), physics/gameplay properties.

export const AIR = 0;

// Atlas tile indices (see gfx/textures.js for the painter of each tile)
export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  LOG_SIDE: 5,
  LOG_TOP: 6,
  LEAVES: 7,
  PLANKS: 8,
  COBBLE: 9,
  GRAVEL: 10,
  SNOW: 11,
  WATER: 12,
  COAL_ORE: 13,
  IRON_ORE: 14,
  GOLD_ORE: 15,
  BEDROCK: 16,
  SANDSTONE: 17,
  GLASS: 18,
  BRICK: 19,
  OBSIDIAN: 20,
  MOSSY: 21,
  CACTUS_SIDE: 22,
  CACTUS_TOP: 23,
  TALLGRASS: 24,
  POPPY: 25,
  DANDELION: 26,
  SNOW_SIDE: 27,
  STONE_BRICK: 28,
  DEAD_BUSH: 29,
  // Nether / items
  NETHERRACK: 30,
  LAVA: 31,
  GLOWSTONE: 32,
  SOUL_SAND: 33,
  BASALT: 34,
  NETHER_BRICK: 35,
  NETHER_WART: 36,
  QUARTZ_ORE: 37,
  PORTAL: 38,
  FLINT_STEEL: 39,
  // End / boss
  END_STONE: 40,
  END_PORTAL: 41,
  WITHER_SKULL: 42,
  END_CRYSTAL: 43,
};

export const BLOCK = {
  AIR: 0,
  STONE: 1,
  DIRT: 2,
  GRASS: 3,
  SAND: 4,
  LOG: 5,
  LEAVES: 6,
  PLANKS: 7,
  COBBLE: 8,
  GRAVEL: 9,
  SNOW: 10,
  WATER: 11,
  COAL_ORE: 12,
  IRON_ORE: 13,
  GOLD_ORE: 14,
  BEDROCK: 15,
  SANDSTONE: 16,
  GLASS: 17,
  BRICK: 18,
  OBSIDIAN: 19,
  MOSSY: 20,
  CACTUS: 21,
  TALLGRASS: 22,
  POPPY: 23,
  DANDELION: 24,
  STONE_BRICK: 25,
  DEAD_BUSH: 26,
  // Nether / items
  NETHERRACK: 27,
  LAVA: 28,
  GLOWSTONE: 29,
  SOUL_SAND: 30,
  BASALT: 31,
  NETHER_BRICK: 32,
  NETHER_WART: 33,
  QUARTZ_ORE: 34,
  PORTAL: 35,
  FLINT_STEEL: 36,
  // End / boss
  END_STONE: 37,
  END_PORTAL: 38,
  WITHER_SKULL: 39,
  END_CRYSTAL: 40,
};

// kind: 'solid' | 'cutout' | 'plant' | 'fluid' | 'portal' | 'item' | 'air'
// faces: [top, bottom, side] tiles
// hardness: seconds to mine bare-handed; drop: item id given when mined
export const BLOCK_DEFS = {
  [BLOCK.AIR]: { name: 'Air', kind: 'air' },

  [BLOCK.STONE]: {
    name: 'Stone', kind: 'solid', hardness: 1.6, drop: BLOCK.COBBLE,
    faces: [TILE.STONE, TILE.STONE, TILE.STONE], sound: 'stone',
  },
  [BLOCK.DIRT]: {
    name: 'Dirt', kind: 'solid', hardness: 0.55, drop: BLOCK.DIRT,
    faces: [TILE.DIRT, TILE.DIRT, TILE.DIRT], sound: 'dirt',
  },
  [BLOCK.GRASS]: {
    name: 'Grass Block', kind: 'solid', hardness: 0.7, drop: BLOCK.DIRT,
    faces: [TILE.GRASS_TOP, TILE.DIRT, TILE.GRASS_SIDE], sound: 'grass',
  },
  [BLOCK.SAND]: {
    name: 'Sand', kind: 'solid', hardness: 0.5, drop: BLOCK.SAND,
    faces: [TILE.SAND, TILE.SAND, TILE.SAND], sound: 'sand',
  },
  [BLOCK.LOG]: {
    name: 'Oak Log', kind: 'solid', hardness: 1.1, drop: BLOCK.LOG,
    faces: [TILE.LOG_TOP, TILE.LOG_TOP, TILE.LOG_SIDE], sound: 'wood',
  },
  [BLOCK.LEAVES]: {
    name: 'Oak Leaves', kind: 'cutout', hardness: 0.3, drop: BLOCK.LEAVES,
    faces: [TILE.LEAVES, TILE.LEAVES, TILE.LEAVES], sound: 'leaves',
  },
  [BLOCK.PLANKS]: {
    name: 'Oak Planks', kind: 'solid', hardness: 0.9, drop: BLOCK.PLANKS,
    faces: [TILE.PLANKS, TILE.PLANKS, TILE.PLANKS], sound: 'wood',
  },
  [BLOCK.COBBLE]: {
    name: 'Cobblestone', kind: 'solid', hardness: 1.7, drop: BLOCK.COBBLE,
    faces: [TILE.COBBLE, TILE.COBBLE, TILE.COBBLE], sound: 'stone',
  },
  [BLOCK.GRAVEL]: {
    name: 'Gravel', kind: 'solid', hardness: 0.6, drop: BLOCK.GRAVEL,
    faces: [TILE.GRAVEL, TILE.GRAVEL, TILE.GRAVEL], sound: 'dirt',
  },
  [BLOCK.SNOW]: {
    name: 'Snow Block', kind: 'solid', hardness: 0.4, drop: BLOCK.SNOW,
    faces: [TILE.SNOW, TILE.SNOW, TILE.SNOW], sound: 'snow',
  },
  [BLOCK.WATER]: {
    name: 'Water', kind: 'fluid', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.WATER, TILE.WATER, TILE.WATER], sound: 'water',
  },
  [BLOCK.COAL_ORE]: {
    name: 'Coal Ore', kind: 'solid', hardness: 2.0, drop: BLOCK.COAL_ORE,
    faces: [TILE.COAL_ORE, TILE.COAL_ORE, TILE.COAL_ORE], sound: 'stone',
  },
  [BLOCK.IRON_ORE]: {
    name: 'Iron Ore', kind: 'solid', hardness: 2.4, drop: BLOCK.IRON_ORE,
    faces: [TILE.IRON_ORE, TILE.IRON_ORE, TILE.IRON_ORE], sound: 'stone',
  },
  [BLOCK.GOLD_ORE]: {
    name: 'Gold Ore', kind: 'solid', hardness: 2.6, drop: BLOCK.GOLD_ORE,
    faces: [TILE.GOLD_ORE, TILE.GOLD_ORE, TILE.GOLD_ORE], sound: 'stone',
  },
  [BLOCK.BEDROCK]: {
    name: 'Bedrock', kind: 'solid', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.BEDROCK, TILE.BEDROCK, TILE.BEDROCK], sound: 'stone',
  },
  [BLOCK.SANDSTONE]: {
    name: 'Sandstone', kind: 'solid', hardness: 1.2, drop: BLOCK.SANDSTONE,
    faces: [TILE.SANDSTONE, TILE.SANDSTONE, TILE.SANDSTONE], sound: 'stone',
  },
  [BLOCK.GLASS]: {
    name: 'Glass', kind: 'cutout', hardness: 0.5, drop: BLOCK.GLASS,
    faces: [TILE.GLASS, TILE.GLASS, TILE.GLASS], sound: 'glass',
  },
  [BLOCK.BRICK]: {
    name: 'Bricks', kind: 'solid', hardness: 1.6, drop: BLOCK.BRICK,
    faces: [TILE.BRICK, TILE.BRICK, TILE.BRICK], sound: 'stone',
  },
  [BLOCK.OBSIDIAN]: {
    name: 'Obsidian', kind: 'solid', hardness: 4.5, drop: BLOCK.OBSIDIAN,
    faces: [TILE.OBSIDIAN, TILE.OBSIDIAN, TILE.OBSIDIAN], sound: 'stone',
  },
  [BLOCK.MOSSY]: {
    name: 'Mossy Cobblestone', kind: 'solid', hardness: 1.7, drop: BLOCK.MOSSY,
    faces: [TILE.MOSSY, TILE.MOSSY, TILE.MOSSY], sound: 'stone',
  },
  [BLOCK.CACTUS]: {
    name: 'Cactus', kind: 'solid', hardness: 0.6, drop: BLOCK.CACTUS,
    faces: [TILE.CACTUS_TOP, TILE.CACTUS_TOP, TILE.CACTUS_SIDE], sound: 'leaves',
  },
  [BLOCK.TALLGRASS]: {
    name: 'Tall Grass', kind: 'plant', hardness: 0.08, drop: BLOCK.TALLGRASS,
    faces: [TILE.TALLGRASS, TILE.TALLGRASS, TILE.TALLGRASS], sound: 'grass',
  },
  [BLOCK.POPPY]: {
    name: 'Poppy', kind: 'plant', hardness: 0.08, drop: BLOCK.POPPY,
    faces: [TILE.POPPY, TILE.POPPY, TILE.POPPY], sound: 'grass',
  },
  [BLOCK.DANDELION]: {
    name: 'Dandelion', kind: 'plant', hardness: 0.08, drop: BLOCK.DANDELION,
    faces: [TILE.DANDELION, TILE.DANDELION, TILE.DANDELION], sound: 'grass',
  },
  [BLOCK.STONE_BRICK]: {
    name: 'Stone Bricks', kind: 'solid', hardness: 1.6, drop: BLOCK.STONE_BRICK,
    faces: [TILE.STONE_BRICK, TILE.STONE_BRICK, TILE.STONE_BRICK], sound: 'stone',
  },
  [BLOCK.DEAD_BUSH]: {
    name: 'Dead Bush', kind: 'plant', hardness: 0.08, drop: BLOCK.DEAD_BUSH,
    faces: [TILE.DEAD_BUSH, TILE.DEAD_BUSH, TILE.DEAD_BUSH], sound: 'leaves',
  },

  // ---- Nether ----
  [BLOCK.NETHERRACK]: {
    name: 'Netherrack', kind: 'solid', hardness: 0.9, drop: BLOCK.NETHERRACK,
    faces: [TILE.NETHERRACK, TILE.NETHERRACK, TILE.NETHERRACK], sound: 'stone',
  },
  [BLOCK.LAVA]: {
    name: 'Lava', kind: 'fluid', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.LAVA, TILE.LAVA, TILE.LAVA], sound: 'water', emissive: true,
  },
  [BLOCK.GLOWSTONE]: {
    name: 'Glowstone', kind: 'solid', hardness: 0.6, drop: BLOCK.GLOWSTONE,
    faces: [TILE.GLOWSTONE, TILE.GLOWSTONE, TILE.GLOWSTONE], sound: 'glass',
    emissive: true,
  },
  [BLOCK.SOUL_SAND]: {
    name: 'Soul Sand', kind: 'solid', hardness: 0.7, drop: BLOCK.SOUL_SAND,
    faces: [TILE.SOUL_SAND, TILE.SOUL_SAND, TILE.SOUL_SAND], sound: 'dirt',
  },
  [BLOCK.BASALT]: {
    name: 'Basalt', kind: 'solid', hardness: 1.4, drop: BLOCK.BASALT,
    faces: [TILE.BASALT, TILE.BASALT, TILE.BASALT], sound: 'stone',
  },
  [BLOCK.NETHER_BRICK]: {
    name: 'Nether Bricks', kind: 'solid', hardness: 1.8, drop: BLOCK.NETHER_BRICK,
    faces: [TILE.NETHER_BRICK, TILE.NETHER_BRICK, TILE.NETHER_BRICK], sound: 'stone',
  },
  [BLOCK.NETHER_WART]: {
    name: 'Nether Wart', kind: 'plant', hardness: 0.1, drop: BLOCK.NETHER_WART,
    faces: [TILE.NETHER_WART, TILE.NETHER_WART, TILE.NETHER_WART], sound: 'grass',
  },
  [BLOCK.QUARTZ_ORE]: {
    name: 'Nether Quartz Ore', kind: 'solid', hardness: 2.0, drop: BLOCK.QUARTZ_ORE,
    faces: [TILE.QUARTZ_ORE, TILE.QUARTZ_ORE, TILE.QUARTZ_ORE], sound: 'stone',
  },
  [BLOCK.PORTAL]: {
    name: 'Nether Portal', kind: 'portal', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.PORTAL, TILE.PORTAL, TILE.PORTAL], sound: 'glass', emissive: true,
  },
  [BLOCK.FLINT_STEEL]: {
    name: 'Flint and Steel', kind: 'item', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.FLINT_STEEL, TILE.FLINT_STEEL, TILE.FLINT_STEEL], sound: 'stone',
  },

  // ---- End / boss ----
  [BLOCK.END_STONE]: {
    name: 'End Stone', kind: 'solid', hardness: 1.1, drop: BLOCK.END_STONE,
    faces: [TILE.END_STONE, TILE.END_STONE, TILE.END_STONE], sound: 'stone',
  },
  [BLOCK.END_PORTAL]: {
    name: 'End Portal', kind: 'portal', hardness: Infinity, drop: BLOCK.AIR,
    faces: [TILE.END_PORTAL, TILE.END_PORTAL, TILE.END_PORTAL], sound: 'glass',
    emissive: true,
  },
  [BLOCK.WITHER_SKULL]: {
    name: 'Wither Skeleton Skull', kind: 'solid', hardness: 0.6, drop: BLOCK.WITHER_SKULL,
    faces: [TILE.WITHER_SKULL, TILE.WITHER_SKULL, TILE.WITHER_SKULL], sound: 'stone',
  },
  [BLOCK.END_CRYSTAL]: {
    name: 'End Crystal', kind: 'solid', hardness: 0.8, drop: BLOCK.END_CRYSTAL,
    faces: [TILE.END_CRYSTAL, TILE.END_CRYSTAL, TILE.END_CRYSTAL], sound: 'glass',
    emissive: true,
  },
};

export function isOpaque(id) {
  const def = BLOCK_DEFS[id];
  return !!def && def.kind === 'solid';
}

export function isAir(id) { return id === BLOCK.AIR; }

export function isFluid(id) {
  return id === BLOCK.WATER || id === BLOCK.LAVA;
}

export function isWater(id) { return id === BLOCK.WATER; }
export function isLava(id) { return id === BLOCK.LAVA; }

export function isPlant(id) {
  const def = BLOCK_DEFS[id];
  return !!def && def.kind === 'plant';
}

export function isPortal(id) {
  const def = BLOCK_DEFS[id];
  return !!def && def.kind === 'portal';
}

export function isSolidForPhysics(id) {
  const def = BLOCK_DEFS[id];
  return !!def && (def.kind === 'solid' || def.kind === 'cutout');
}

export function isEmissive(id) {
  const def = BLOCK_DEFS[id];
  return !!def && !!def.emissive;
}

// Should a face of block `a` facing block `b` be emitted?
export function faceVisible(a, b) {
  if (b === BLOCK.AIR) return true;
  if (isFluid(b)) return a !== b;
  if (isPortal(b)) return a !== b && !isFluid(a);
  if (isPlant(b)) return true;
  if (isOpaque(b)) return false;
  // b is cutout (leaves/glass): hide only faces between identical blocks
  return a !== b;
}

// Can this id be placed from the hotbar?
export function placeRule(id) {
  const def = BLOCK_DEFS[id];
  if (!def || def.kind === 'air' || def.kind === 'fluid' ||
      def.kind === 'portal' || def.kind === 'item') return false;
  return true;
}

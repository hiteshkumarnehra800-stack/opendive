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
  // 30..63 reserved / filled with stone by the atlas builder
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
};

// kind: 'solid' (full opaque), 'cutout' (alpha tested), 'plant' (cross billboard), 'fluid'
// faces: [top, bottom, side] tiles — or per-face {+x,-x,+y,-y,+z,-z}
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
};

export function isOpaque(id) {
  const def = BLOCK_DEFS[id];
  return !!def && def.kind === 'solid';
}

export function isAir(id) { return id === BLOCK.AIR; }
export function isWater(id) { return id === BLOCK.WATER; }
export function isPlant(id) {
  const def = BLOCK_DEFS[id];
  return !!def && def.kind === 'plant';
}
export function isSolidForPhysics(id) {
  const def = BLOCK_DEFS[id];
  return !!def && (def.kind === 'solid' || def.kind === 'cutout');
}

// Should a face of block `a` facing block `b` be emitted?
export function faceVisible(a, b) {
  if (b === BLOCK.AIR) return true;
  if (b === BLOCK.WATER) return a !== BLOCK.WATER;
  if (isPlant(b)) return true;
  if (isOpaque(b)) return false; // fully occluded by opaque neighbor
  // b is cutout (leaves/glass): hide only faces between identical blocks
  return a !== b;
}

// Which of the player's hotbar slots / inventory is placeable etc.
export function placeRule(id) {
  const def = BLOCK_DEFS[id];
  if (!def || def.kind === 'air' || def.kind === 'fluid') return false;
  return true;
}

// Procedural terrain generation: continents, hills, ridged mountains, biomes,
// caves, ores, trees and vegetation. All functions are pure in world coords,
// so any chunk can be generated independently (including tree overhang).

import { Noise, hash2, hash3, smoothstep } from '../core/noise.js';
import { BLOCK } from '../core/blocks.js';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 96;
export const SEA_LEVEL = 32;

export class Generator {
  constructor(seed = 1337) {
    this.seed = seed | 0;
    this.hills = new Noise(seed ^ 0x11);
    this.continents = new Noise(seed ^ 0x22);
    this.mountains = new Noise(seed ^ 0x33);
    this.temp = new Noise(seed ^ 0x44);
    this.moist = new Noise(seed ^ 0x55);
    this.caves = new Noise(seed ^ 0x66);
    this.ores = new Noise(seed ^ 0x77);
    this.detail = new Noise(seed ^ 0x88);
  }

  // Continuous field height (for generation + spawn)
  surfaceHeight(x, z) {
    const c = this.continents.fbm2(x * 0.0016, z * 0.0016, 4);
    const h = this.hills.fbm2(x * 0.009, z * 0.009, 4);
    const mMask = smoothstep(0.08, 0.5, this.temp.fbm2(x * 0.002 + 500, z * 0.002 + 500, 3));
    const r = this.mountains.ridged2(x * 0.0045, z * 0.0045, 5);
    const micro = this.detail.fbm2(x * 0.06, z * 0.06, 3);
    let height = SEA_LEVEL + 2 + c * 24 + h * 8 + (r - 0.35) * 62 * mMask + micro * 1.6;
    // oceans: strongly depress low continent values
    if (c < -0.18) height -= (-c - 0.18) * 70;
    return Math.max(4, Math.min(CHUNK_HEIGHT - 10, Math.round(height)));
  }

  biomeAt(x, z) {
    const h = this.surfaceHeight(x, z);
    const t = this.temp.fbm2(x * 0.0022 + 21, z * 0.0022 + 21, 3);
    const m = this.moist.fbm2(x * 0.0026 + 42, z * 0.0026 + 42, 3);
    if (h <= SEA_LEVEL - 1) return 'ocean';
    if (h >= 66) return 'snowy peaks';
    if (t > 0.22 && m < 0.02) return 'desert';
    if (h <= SEA_LEVEL + 2) return 'beach';
    if (m > 0.1) return 'forest';
    if (t < -0.25 && h > 48) return 'snowy tundra';
    return 'plains';
  }

  // Full column data for one chunk; returns { blocks: Uint8Array }
  generateChunk(cx, cz) {
    const SIZE = CHUNK_SIZE;
    const blocks = new Uint8Array(SIZE * SIZE * CHUNK_HEIGHT);
    const baseX = cx * SIZE;
    const baseZ = cz * SIZE;

    const idx = (lx, y, lz) => (y * SIZE + lz) * SIZE + lx;

    // --- terrain column ---
    for (let lz = 0; lz < SIZE; lz++) {
      for (let lx = 0; lx < SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const h = this.surfaceHeight(wx, wz);
        const t = this.temp.fbm2(wx * 0.0022 + 21, wz * 0.0022 + 21, 3);
        const m = this.moist.fbm2(wx * 0.0026 + 42, wz * 0.0026 + 42, 3);
        const isDesert = t > 0.22 && m < 0.02 && h > SEA_LEVEL;
        const isBeach = h <= SEA_LEVEL + 2 && h > SEA_LEVEL - 4 && !isDesert;
        const isOceanFloor = h <= SEA_LEVEL - 4;
        const snowy = h >= 58 || (t < -0.28 && h > 46);

        // slope (for cliffs)
        const hX = this.surfaceHeight(wx + 2, wz);
        const hZ = this.surfaceHeight(wx, wz + 2);
        const slope = Math.max(Math.abs(hX - h), Math.abs(hZ - h));
        const steep = slope >= 3 && h > SEA_LEVEL + 3;

        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) id = BLOCK.BEDROCK;
          else if (y <= 2 && hash3(wx, y, wz, this.seed) < 0.5) id = BLOCK.BEDROCK;
          else if (y < h - 4) {
            id = BLOCK.STONE;
            // ores
            if (y < 46) {
              const o = this.ores.noise3(wx * 0.16, y * 0.16, wz * 0.16);
              if (y < 34 && o > 0.62) id = BLOCK.COAL_ORE;
              else if (y < 26 && o < -0.6) id = BLOCK.IRON_ORE;
              else if (y < 16 && o > 0.7) id = BLOCK.GOLD_ORE;
            }
          } else if (y < h) {
            if (isOceanFloor || isBeach) id = BLOCK.SAND;
            else if (isDesert) id = BLOCK.SAND;
            else id = BLOCK.DIRT;
          } else {
            // surface block
            if (h < SEA_LEVEL - 1) id = BLOCK.SAND;
            else if (isBeach) id = BLOCK.SAND;
            else if (isDesert) id = BLOCK.SAND;
            else if (steep) id = h > 64 ? BLOCK.SNOW : BLOCK.STONE;
            else if (snowy) id = BLOCK.SNOW;
            else if (h >= 62) id = BLOCK.STONE;
            else id = BLOCK.GRASS;
          }

          // desert: sandstone under sand
          if (isDesert && id === BLOCK.SAND && y < h - 2) id = BLOCK.SANDSTONE;
          if (isBeach && id === BLOCK.SAND && y < h - 3) id = BLOCK.SANDSTONE;

          // caves
          if (y > 1 && y < h - 1 && id !== BLOCK.BEDROCK) {
            const cave = this.caves.fbm3(wx * 0.045, y * 0.07, wz * 0.045, 3);
            const cave2 = this.caves.noise3(wx * 0.026 + 40, y * 0.05, wz * 0.026 + 40);
            if (cave > 0.52 || (cave2 > 0.62 && y < 40)) {
              id = BLOCK.AIR;
            }
          }

          blocks[idx(lx, y, lz)] = id;
        }

        // water fill
        for (let y = h + 1; y <= SEA_LEVEL; y++) {
          blocks[idx(lx, y, lz)] = BLOCK.WATER;
        }
      }
    }

    // --- decorations (deterministic; may overhang into neighbor chunks) ---
    const MARGIN = 4;
    for (let lz = -MARGIN; lz < SIZE + MARGIN; lz++) {
      for (let lx = -MARGIN; lx < SIZE + MARGIN; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const h = this.surfaceHeight(wx, wz);
        if (h <= SEA_LEVEL || h >= CHUNK_HEIGHT - 8) continue;

        const surface = this.columnTopBlock(blocks, baseX, baseZ, lx, lz, h);
        if (surface === undefined) continue; // outside this chunk's own columns

        const r = hash2(wx, wz, this.seed ^ 0xABC);
        const t = this.temp.fbm2(wx * 0.0022 + 21, wz * 0.0022 + 21, 3);
        const m = this.moist.fbm2(wx * 0.0026 + 42, wz * 0.0026 + 42, 3);
        const isDesert = t > 0.22 && m < 0.02;

        if (surface === BLOCK.GRASS) {
          const forest = this.moist.fbm2(wx * 0.01 + 9, wz * 0.01 + 9, 3);
          const treeChance = forest > 0.12 ? 0.05 : 0.008;
          if (r < treeChance) {
            this.placeTree(blocks, baseX, baseZ, lx, lz, wx, wz, h);
          } else if (r > 0.9) {
            const r2 = hash2(wx + 7, wz - 3, this.seed);
            const plant = r2 < 0.55 ? BLOCK.TALLGRASS
              : r2 < 0.78 ? BLOCK.POPPY
              : BLOCK.DANDELION;
            if (lx >= 0 && lx < SIZE && lz >= 0 && lz < SIZE) {
              const top = h + 1;
              if (top < CHUNK_HEIGHT && blocks[idx(lx, top, lz)] === BLOCK.AIR) {
                blocks[idx(lx, top, lz)] = plant;
              }
            }
          }
        } else if (isDesert && surface === BLOCK.SAND) {
          if (r < 0.012) {
            // cactus
            const ch = 2 + Math.floor(hash2(wx, wz, this.seed ^ 0x555) * 3);
            for (let i = 1; i <= ch; i++) {
              this.setWorldInChunk(blocks, baseX, baseZ, lx, h + i, lz, BLOCK.CACTUS);
            }
          } else if (r > 0.97) {
            this.setWorldInChunk(blocks, baseX, baseZ, lx, h + 1, lz, BLOCK.DEAD_BUSH);
          }
        } else if (surface === BLOCK.SAND && h > SEA_LEVEL) {
          if (r > 0.985) this.setWorldInChunk(blocks, baseX, baseZ, lx, h + 1, lz, BLOCK.DEAD_BUSH);
        } else if (surface === BLOCK.SNOW) {
          if (r > 0.94 && r < 0.97) {
            this.setWorldInChunk(blocks, baseX, baseZ, lx, h + 1, lz, BLOCK.TALLGRASS);
          }
        }
      }
    }

    return blocks;
  }

  // Returns the surface block of an external column if it lies inside this chunk, else undefined
  columnTopBlock(blocks, baseX, baseZ, lx, lz, h) {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return undefined;
    const idx = (x, y, z) => (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;
    // find topmost non-air, non-plant block (may be under vegetation)
    for (let y = Math.min(h + 4, CHUNK_HEIGHT - 1); y >= 0; y--) {
      const id = blocks[idx(lx, y, lz)];
      if (id === BLOCK.AIR || id === BLOCK.WATER) continue;
      if (id === BLOCK.TALLGRASS || id === BLOCK.POPPY || id === BLOCK.DANDELION || id === BLOCK.DEAD_BUSH) continue;
      return id;
    }
    return undefined;
  }

  setWorldInChunk(blocks, baseX, baseZ, lx, y, lz, id) {
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    const idx = (x, yy, z) => (yy * CHUNK_SIZE + z) * CHUNK_SIZE + x;
    const cur = blocks[idx(lx, y, lz)];
    // don't overwrite solid terrain with plants; don't replace air with nothing
    if (id === BLOCK.AIR) return;
    if (cur !== BLOCK.AIR && cur !== BLOCK.WATER &&
        cur !== BLOCK.TALLGRASS && cur !== BLOCK.POPPY &&
        cur !== BLOCK.DANDELION && cur !== BLOCK.DEAD_BUSH) return;
    blocks[idx(lx, y, lz)] = id;
  }

  placeTree(blocks, baseX, baseZ, lx, lz, wx, wz, h) {
    const rndSeed = hash2(wx, wz, this.seed ^ 0x7EE5);
    const trunkH = 4 + Math.floor(rndSeed * 3); // 4..6
    const topY = h + trunkH;

    // trunk
    for (let i = 1; i <= trunkH; i++) {
      this.setWorldInChunk(blocks, baseX, baseZ, lx, h + i, lz, BLOCK.LOG);
    }

    // leaves: layered blob
    const layers = [
      { y: topY - 1, r: 2.6 },
      { y: topY, r: 2.4 },
      { y: topY + 1, r: 1.7 },
      { y: topY + 2, r: 0.9 },
    ];
    for (const layer of layers) {
      const rad = Math.ceil(layer.r);
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const d = Math.sqrt(dx * dx + dz * dz);
          // ragged edge
          const jitter = hash3(wx + dx, layer.y, wz + dz, this.seed ^ 0x321) * 0.7;
          if (d > layer.r - 0.4 + jitter) continue;
          // skip the trunk column at lower layers? trunk continues through topY-1..topY
          const yy = layer.y;
          if (yy === layer.y && dx === 0 && dz === 0 && yy <= h + trunkH) continue;
          this.setWorldInChunk(blocks, baseX, baseZ, lx + dx, yy, lz + dz, BLOCK.LEAVES);
        }
      }
    }
  }
}

export function findSpawn(gen) {
  // spiral out from origin until a grassy land column above sea level
  for (let radius = 0; radius < 128; radius++) {
    for (let a = 0; a < Math.max(1, radius * 8); a++) {
      const ang = (a / Math.max(1, radius * 8)) * Math.PI * 2;
      const x = Math.round(Math.cos(ang) * radius * 4);
      const z = Math.round(Math.sin(ang) * radius * 4);
      const h = gen.surfaceHeight(x, z);
      if (h > SEA_LEVEL + 1 && h < 56) {
        const biome = gen.biomeAt(x, z);
        if (biome === 'plains' || biome === 'forest' || biome === 'beach') {
          return { x: x + 0.5, y: h + 1.2, z: z + 0.5 };
        }
      }
    }
  }
  const h = gen.surfaceHeight(0, 0);
  return { x: 0.5, y: Math.max(h, SEA_LEVEL) + 2, z: 0.5 };
}

// Nether dimension generation: lava sea, netherrack caverns, glowstone,
// soul sand basins, quartz ore, and nether fortresses (corridor grid).

import { Noise, hash2, hash3, smoothstep } from '../core/noise.js';
import { BLOCK } from '../core/blocks.js';
import { CHUNK_SIZE, CHUNK_HEIGHT } from './generator.js';

export const NETHER_LAVA_LEVEL = 12;
export const NETHER_CEILING = 88; // solid ceiling begins here

// Fortress corridor spacing (world blocks) — corridors run along X and Z
export const FORT_SPACING = 32;
export const FORT_DECK_Y = 28;      // top walkable surface of the corridor floor
const FORT_FLOOR_TOP = 28;          // inclusive top of floor slab
const FORT_FLOOR_BOTTOM = 27;
const FORT_CEIL_BOTTOM = 35;        // inclusive bottom of ceiling slab
const FORT_CEIL_TOP = 36;
const FORT_WALL_TOP = 34;
const FORT_HALF_W = 2;              // corridor half width (5 wide total)

export class NetherGenerator {
  constructor(seed = 1337) {
    this.seed = seed | 0;
    this.terrain = new Noise(seed ^ 0x100);
    this.detail = new Noise(seed ^ 0x200);
    this.caves = new Noise(seed ^ 0x300);
    this.ore = new Noise(seed ^ 0x400);
    this.biome = new Noise(seed ^ 0x500);
  }

  // Is a corridor line active along X at world z-line index n?
  lineActive(axis, n) {
    return hash2(axis === 'x' ? -991 : n, axis === 'x' ? n : -991, this.seed ^ 0xF0F) < 0.42;
  }

  lineCoord(axis, n) {
    return n * FORT_SPACING + 8 + ((hash2(n, axis === 'x' ? 17 : 31, this.seed ^ 0x515) * 9) | 0);
  }

  generateChunk(cx, cz) {
    const SIZE = CHUNK_SIZE;
    const H = CHUNK_HEIGHT;
    const blocks = new Uint8Array(SIZE * SIZE * H);
    const baseX = cx * SIZE;
    const baseZ = cz * SIZE;
    const idx = (lx, y, lz) => (y * SIZE + lz) * SIZE + lx;

    const set = (lx, y, lz, id, onlyAir = false) => {
      if (lx < 0 || lx >= SIZE || lz < 0 || lz >= SIZE || y < 0 || y >= H) return;
      const i = idx(lx, y, lz);
      if (onlyAir && blocks[i] !== BLOCK.AIR && blocks[i] !== BLOCK.LAVA) return;
      blocks[i] = id;
    };
    const setWorld = (x, y, z, id, onlyAir = false) =>
      set(x - baseX, y, z - baseZ, id, onlyAir);

    // ---- terrain ----
    for (let lz = 0; lz < SIZE; lz++) {
      for (let lx = 0; lx < SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;

        // floor mass height
        const floorH = 18 + this.terrain.fbm2(wx * 0.02, wz * 0.02, 4) * 16
          + this.detail.fbm2(wx * 0.06, wz * 0.06, 3) * 5;
        // ceiling dips
        const ceilY = NETHER_CEILING + this.terrain.fbm2(wx * 0.017 + 40, wz * 0.017 + 40, 3) * 8;

        for (let y = 0; y < H; y++) {
          let id = BLOCK.AIR;

          if (y <= 2 || y >= Math.floor(ceilY) - 1) {
            id = BLOCK.BEDROCK;
          } else if (y <= NETHER_LAVA_LEVEL) {
            // deep floor
            id = y <= floorH ? BLOCK.NETHERRACK : BLOCK.LAVA;
          } else if (y <= floorH) {
            id = BLOCK.NETHERRACK;
          } else if (y >= Math.floor(ceilY)) {
            id = BLOCK.NETHERRACK;
          } else {
            // open cavern: carve pockets with 3D noise
            const carve = this.caves.fbm3(wx * 0.045, y * 0.06, wz * 0.045, 3);
            const tunnel = this.caves.noise3(wx * 0.024 + 70, y * 0.04, wz * 0.024 + 70);
            id = (carve > 0.12 || tunnel > 0.45) ? BLOCK.AIR : BLOCK.NETHERRACK;
          }

          // ores / basalt / soul sand
          if (id === BLOCK.NETHERRACK) {
            if (y > 4 && y < 70) {
              const o = this.ore.noise3(wx * 0.14, y * 0.14, wz * 0.14);
              if (o > 0.66) id = BLOCK.QUARTZ_ORE;
            }
            if (y <= NETHER_LAVA_LEVEL + 6) {
              const b = this.ore.noise3(wx * 0.08 + 300, y * 0.08, wz * 0.08);
              if (b > 0.55) id = BLOCK.BASALT;
            }
            // soul sand basins near the lava sea
            if (y > NETHER_LAVA_LEVEL && y < floorH + 3) {
              const s = this.biome.fbm2(wx * 0.014 + 90, wz * 0.014 + 90, 3);
              if (s > 0.34) id = BLOCK.SOUL_SAND;
            }
          }

          blocks[idx(lx, y, lz)] = id;
        }

        // glowstone hanging from ceiling
        if (hash2(wx, wz, this.seed ^ 0x610) < 0.02) {
          const top = Math.min(H - 4, Math.floor(ceilY));
          // find first air below ceiling
          for (let y = top; y > top - 14 && y > NETHER_LAVA_LEVEL; y--) {
            if (blocks[idx(lx, y, lz)] === BLOCK.AIR &&
                blocks[idx(lx, y + 1, lz)] !== BLOCK.AIR) {
              const size = 1 + (hash2(wx, wz, this.seed ^ 0x620) * 3 | 0);
              for (let dy = 0; dy <= size; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  for (let dz = -1; dz <= 1; dz++) {
                    if (Math.abs(dx) + Math.abs(dz) + dy > size + 1) continue;
                    if (hash3(wx + dx, y - dy, wz + dz, this.seed ^ 0x630) < 0.35) continue;
                    set(lx + dx, y - dy, lz + dz, BLOCK.GLOWSTONE, true);
                  }
                }
              }
              break;
            }
          }
        }
      }
    }

    // ---- fortresses ----
    this._buildFortresses(blocks, baseX, baseZ, setWorld);

    return blocks;
  }

  // Deterministic corridor grid: lines every FORT_SPACING blocks in each axis.
  _buildFortresses(blocks, baseX, baseZ, setWorld) {
    const SIZE = CHUNK_SIZE;
    const idx = (lx, y, lz) => (y * SIZE + lz) * SIZE + lx;
    const inChunk = (x, z) =>
      x >= baseX && x < baseX + SIZE && z >= baseZ && z < baseZ + SIZE;

    const nMinX = Math.floor((baseX - 8) / FORT_SPACING) - 1;
    const nMaxX = Math.floor((baseX + SIZE + 8) / FORT_SPACING) + 1;
    const nMinZ = Math.floor((baseZ - 8) / FORT_SPACING) - 1;
    const nMaxZ = Math.floor((baseZ + SIZE + 8) / FORT_SPACING) + 1;

    const place = (x, y, z, id, overwrite = false) => {
      if (!inChunk(x, z)) return;
      setWorld(x, y, z, id, !overwrite);
    };
    const force = (x, y, z, id) => {
      if (!inChunk(x, z)) return;
      const lx = x - baseX, lz = z - baseZ;
      if (y < 0 || y >= CHUNK_HEIGHT) return;
      blocks[idx(lx, y, lz)] = id;
    };

    // --- corridors along X (constant z) ---
    for (let n = nMinZ; n <= nMaxZ; n++) {
      if (!this.lineActive('z', n)) continue;
      const z = this.lineCoord('z', n);
      const x0 = baseX - 4, x1 = baseX + SIZE + 4;
      for (let x = x0; x < x1; x++) {
        this._corridorX(blocks, x, z, place, force, inChunk);
      }
    }
    // --- corridors along Z (constant x) ---
    for (let n = nMinX; n <= nMaxX; n++) {
      if (!this.lineActive('x', n)) continue;
      const x = this.lineCoord('x', n);
      const z0 = baseZ - 4, z1 = baseZ + SIZE + 4;
      for (let z = z0; z < z1; z++) {
        this._corridorZ(blocks, z, x, place, force, inChunk);
      }
    }

    // --- nether wart farms at line intersections ---
    for (let nz = nMinZ; nz <= nMaxZ; nz++) {
      if (!this.lineActive('z', nz)) continue;
      const z = this.lineCoord('z', nz);
      for (let nx = nMinX; nx <= nMaxX; nx++) {
        if (!this.lineActive('x', nx)) continue;
        const x = this.lineCoord('x', nx);
        this._wartFarm(x, z, place, force, inChunk);
      }
    }
  }

  _corridorX(blocks, x, z, place, force, inChunk) {
    for (let dz = -FORT_HALF_W; dz <= FORT_HALF_W; dz++) {
      // floor + ceiling
      force(x, FORT_FLOOR_TOP, z + dz, BLOCK.NETHER_BRICK);
      force(x, FORT_FLOOR_BOTTOM, z + dz, BLOCK.NETHER_BRICK);
      force(x, FORT_CEIL_BOTTOM, z + dz, BLOCK.NETHER_BRICK);
      force(x, FORT_CEIL_TOP, z + dz, BLOCK.NETHER_BRICK);
      // interior air
      for (let y = FORT_FLOOR_TOP + 1; y < FORT_CEIL_BOTTOM; y++) {
        force(x, y, z + dz, BLOCK.AIR);
      }
      // support columns every 8 blocks on the edges
      if ((x & 7) === 0 && (Math.abs(dz) === FORT_HALF_W)) {
        for (let y = NETHER_LAVA_LEVEL; y < FORT_FLOOR_BOTTOM; y++) {
          force(x, y, z + dz, BLOCK.NETHER_BRICK);
        }
      }
    }
    // walls with window slits
    for (const side of [-1, 1]) {
      const wz = z + side * (FORT_HALF_W + 1);
      const window = (x & 7) >= 3 && (x & 7) <= 4;
      for (let y = FORT_FLOOR_TOP + 1; y <= FORT_WALL_TOP; y++) {
        if (window && (y === FORT_FLOOR_TOP + 2 || y === FORT_FLOOR_TOP + 3)) {
          force(x, y, wz, BLOCK.AIR); // slit
        } else {
          force(x, y, wz, BLOCK.NETHER_BRICK);
        }
      }
    }
  }

  _corridorZ(blocks, z, x, place, force, inChunk) {
    for (let dx = -FORT_HALF_W; dx <= FORT_HALF_W; dx++) {
      force(x + dx, FORT_FLOOR_TOP, z, BLOCK.NETHER_BRICK);
      force(x + dx, FORT_FLOOR_BOTTOM, z, BLOCK.NETHER_BRICK);
      force(x + dx, FORT_CEIL_BOTTOM, z, BLOCK.NETHER_BRICK);
      force(x + dx, FORT_CEIL_TOP, z, BLOCK.NETHER_BRICK);
      for (let y = FORT_FLOOR_TOP + 1; y < FORT_CEIL_BOTTOM; y++) {
        force(x + dx, y, z, BLOCK.AIR);
      }
      if ((z & 7) === 0 && Math.abs(dx) === FORT_HALF_W) {
        for (let y = NETHER_LAVA_LEVEL; y < FORT_FLOOR_BOTTOM; y++) {
          force(x + dx, y, z, BLOCK.NETHER_BRICK);
        }
      }
    }
    for (const side of [-1, 1]) {
      const wx = x + side * (FORT_HALF_W + 1);
      const window = (z & 7) >= 3 && (z & 7) <= 4;
      for (let y = FORT_FLOOR_TOP + 1; y <= FORT_WALL_TOP; y++) {
        if (window && (y === FORT_FLOOR_TOP + 2 || y === FORT_FLOOR_TOP + 3)) {
          force(wx, y, z, BLOCK.AIR);
        } else {
          force(wx, y, z, BLOCK.NETHER_BRICK);
        }
      }
    }
  }

  // Soul-sand strip with nether wart where two corridors cross
  _wartFarm(cx, cz, place, force, inChunk) {
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (Math.abs(dx) > 3 || Math.abs(dz) > 1) continue;
        const x = cx + dx, z = cz + dz;
        if (!inChunk(x, z)) continue;
        force(x, FORT_FLOOR_TOP, z, BLOCK.SOUL_SAND);
        if (Math.abs(dx) <= 2 && (dx & 1) === 0 &&
            hash2(x, z, this.seed ^ 0x777) < 0.8) {
          force(x, FORT_FLOOR_TOP + 1, z, BLOCK.NETHER_WART);
        }
      }
    }
  }
}

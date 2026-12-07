// The End: a floating end-stone island around (0,0) surrounded by the void,
// with obsidian pillars topped by end crystals.

import { Noise, hash2 } from '../core/noise.js';
import { BLOCK } from '../core/blocks.js';
import { CHUNK_SIZE, CHUNK_HEIGHT } from './generator.js';

export const ISLAND_RADIUS = 80;

export class EndGenerator {
  constructor(seed = 1337) {
    this.seed = seed | 0;
    this.terrain = new Noise(seed ^ 0xe1);
    this.detail = new Noise(seed ^ 0xe2);
    // 10 pillars arranged around the central island
    this.pillars = [];
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + hash2(i, 7, this.seed) * 0.5;
      const r = 22 + hash2(i, 13, this.seed) * 16;
      this.pillars.push({
        x: Math.cos(ang) * r,
        z: Math.sin(ang) * r,
        rad: 2.2 + hash2(i, 19, this.seed) * 1.8,
        top: 66 + Math.floor(hash2(i, 23, this.seed) * 14), // pillar top y
      });
    }
  }

  /** Island top surface height at world (x,z) — only meaningful inside radius. */
  surfaceTop(x, z) {
    const r = Math.hypot(x, z);
    const edge = Math.max(0, Math.min(1, (ISLAND_RADIUS - r) / 22));
    if (r > ISLAND_RADIUS + 4) return null;
    const n = this.terrain.fbm2(x * 0.03, z * 0.03, 4) * 5;
    const m = this.detail.fbm2(x * 0.09, z * 0.09, 3) * 2;
    return Math.floor(28 + edge * 24 + n + m);
  }

  generateChunk(cx, cz) {
    const SIZE = CHUNK_SIZE;
    const H = CHUNK_HEIGHT;
    const blocks = new Uint8Array(SIZE * SIZE * H);
    const baseX = cx * SIZE;
    const baseZ = cz * SIZE;
    const idx = (lx, y, lz) => (y * SIZE + lz) * SIZE + lx;

    for (let lz = 0; lz < SIZE; lz++) {
      for (let lx = 0; lx < SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const r = Math.hypot(wx, wz);

        if (r <= ISLAND_RADIUS + 4) {
          const top = this.surfaceTop(wx, wz);
          if (top != null) {
            const edge = Math.max(0, Math.min(1, (ISLAND_RADIUS - r) / 22));
            const thickness = 8 + edge * 18;
            const bottom = Math.max(4, top - thickness);
            for (let y = bottom; y <= top; y++) {
              blocks[idx(lx, y, lz)] = BLOCK.END_STONE;
            }
          }
        }

        // obsidian pillars + crystals
        for (const p of this.pillars) {
          const dx = wx - p.x, dz = wz - p.z;
          const d2 = dx * dx + dz * dz;
          if (d2 > p.rad * p.rad) continue;
          const base = 12;
          for (let y = base; y <= p.top; y++) {
            blocks[idx(lx, y, lz)] = BLOCK.OBSIDIAN;
          }
          if (d2 < 1.4 && p.top + 1 < H) {
            blocks[idx(lx, p.top + 1, lz)] = BLOCK.END_CRYSTAL;
          }
        }
      }
    }

    return blocks;
  }
}

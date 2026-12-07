// World: chunk storage, block access, player edits persistence.

import { Generator, CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL } from './generator.js';
import { BLOCK } from '../core/blocks.js';

const SAVE_KEY = 'terraforge_world_v1';

export class World {
  constructor(seed = 1337) {
    this.seed = seed;
    this.gen = new Generator(seed);
    this.chunks = new Map();   // "cx,cz" -> Uint8Array
    this.edits = new Map();    // "x,y,z" -> block id (player modifications)
    this.dirty = new Set();    // chunk keys needing remesh
    this.loadEdits();
  }

  key(cx, cz) { return cx + ',' + cz; }
  editKey(x, y, z) { return x + ',' + y + ',' + z; }

  getChunk(cx, cz, create = true) {
    const k = this.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      if (!create) return null;
      c = this.gen.generateChunk(cx, cz);
      // apply saved edits for this chunk
      const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;
      for (const [ek, id] of this.edits) {
        const parts = ek.split(',');
        const x = +parts[0], y = +parts[1], z = +parts[2];
        if (x >= baseX && x < baseX + CHUNK_SIZE &&
            z >= baseZ && z < baseZ + CHUNK_SIZE &&
            y >= 0 && y < CHUNK_HEIGHT) {
          const lx = x - baseX, lz = z - baseZ;
          c[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] = id;
        }
      }
      this.chunks.set(k, c);
    }
    return c;
  }

  hasChunk(cx, cz) { return this.chunks.has(this.key(cx, cz)); }

  getBlock(x, y, z) {
    if (y < 0 || y >= CHUNK_HEIGHT) return BLOCK.AIR;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const c = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    return c[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx];
  }

  setBlock(x, y, z, id, recordEdit = true) {
    if (y < 1 || y >= CHUNK_HEIGHT) return false; // keep bedrock layer safe (y0)
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const c = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    const i = (y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx;
    if (c[i] === id) return false;
    c[i] = id;

    if (recordEdit) {
      this.edits.set(this.editKey(x, y, z), id);
      this.scheduleSave();
    }

    // mark dirty: this chunk and neighbors if on border
    this.dirty.add(this.key(cx, cz));
    if (lx === 0) this.dirty.add(this.key(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirty.add(this.key(cx + 1, cz));
    if (lz === 0) this.dirty.add(this.key(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirty.add(this.key(cx, cz + 1));
    // vertical neighbors don't matter (chunks are full height)
    return true;
  }

  scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveEdits();
    }, 1500);
  }

  saveEdits() {
    try {
      const obj = {};
      for (const [k, v] of this.edits) obj[k] = v;
      localStorage.setItem(SAVE_KEY, JSON.stringify({ seed: this.seed, edits: obj }));
    } catch (e) {
      // storage full or unavailable — ignore
      console.warn('save failed', e);
    }
  }

  loadEdits() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.seed !== this.seed) return; // different world
      for (const [k, v] of Object.entries(data.edits || {})) {
        this.edits.set(k, v);
      }
    } catch (e) {
      console.warn('load failed', e);
    }
  }

  clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  }

  surfaceY(x, z) {
    // topmost non-air/non-water/non-plant block
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const id = this.getBlock(x, y, z);
      if (id !== BLOCK.AIR && id !== BLOCK.WATER) {
        const defKind = id;
        // skip plants for standing position
        if (id === BLOCK.TALLGRASS || id === BLOCK.POPPY || id === BLOCK.DANDELION || id === BLOCK.DEAD_BUSH) continue;
        return y;
      }
    }
    return 0;
  }
}

export { CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL };

// World: dual-dimension chunk storage (overworld + nether), block access,
// player edits persistence per world save.

import { Generator, CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL } from './generator.js';
import { NetherGenerator } from './nether.js';
import { EndGenerator } from './end.js';
import { BLOCK } from '../core/blocks.js';
import { loadSave, writeSave } from './store.js';

export const DIM = { OVERWORLD: 'overworld', NETHER: 'nether', END: 'end' };

export class World {
  constructor(seed = 1337, worldId = null) {
    this.seed = seed;
    this.worldId = worldId;
    this.dimension = DIM.OVERWORLD;
    this.gen = new Generator(seed);
    this.netherGen = new NetherGenerator(seed);
    this.endGen = new EndGenerator(seed);
    this.dims = {
      [DIM.OVERWORLD]: { chunks: new Map(), edits: new Map() },
      [DIM.NETHER]: { chunks: new Map(), edits: new Map() },
      [DIM.END]: { chunks: new Map(), edits: new Map() },
    };
    this.endDragonDead = false; // persisted via save flags
    this.dirty = new Set(); // chunk keys needing remesh (current dimension)
    this.loadSaves();
  }

  get dim() { return this.dims[this.dimension]; }
  get chunks() { return this.dim.chunks; }
  get edits() { return this.dim.edits; }

  key(cx, cz) { return cx + ',' + cz; }
  editKey(x, y, z) { return x + ',' + y + ',' + z; }

  generator(dim = this.dimension) {
    if (dim === DIM.NETHER) return this.netherGen;
    if (dim === DIM.END) return this.endGen;
    return this.gen;
  }

  loadSaves() {
    if (!this.worldId) return;
    const save = loadSave(this.worldId);
    for (const dim of [DIM.OVERWORLD, DIM.NETHER, DIM.END]) {
      const src = save[dim] || {};
      for (const [k, v] of Object.entries(src)) {
        this.dims[dim].edits.set(k, v);
      }
    }
    this.endDragonDead = !!(save.flags && save.flags.endDragonDead);
  }

  saveEdits() {
    if (!this.worldId) return;
    const data = {};
    for (const dim of [DIM.OVERWORLD, DIM.NETHER, DIM.END]) {
      const obj = {};
      for (const [k, v] of this.dims[dim].edits) obj[k] = v;
      data[dim] = obj;
    }
    data.flags = { endDragonDead: !!this.endDragonDead };
    writeSave(this.worldId, data);
  }

  scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveEdits();
    }, 1200);
  }

  // Switch dimension; caller must rebuild meshes.
  setDimension(dim) {
    if (dim === this.dimension) return false;
    this.dimension = dim;
    this.dirty.clear();
    return true;
  }

  getChunk(cx, cz, create = true) {
    const k = this.key(cx, cz);
    let c = this.chunks.get(k);
    if (!c) {
      if (!create) return null;
      c = this.generator().generateChunk(cx, cz);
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
    if (y < 0 || y >= CHUNK_HEIGHT) return false;
    // bedrock layer is protected in the overworld only
    if (this.dimension === DIM.OVERWORLD && y < 1) return false;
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

    this.dirty.add(this.key(cx, cz));
    if (lx === 0) this.dirty.add(this.key(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirty.add(this.key(cx + 1, cz));
    if (lz === 0) this.dirty.add(this.key(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirty.add(this.key(cx, cz + 1));
    return true;
  }

  surfaceY(x, z) {
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const id = this.getBlock(x, y, z);
      if (id !== BLOCK.AIR && id !== BLOCK.WATER &&
          id !== BLOCK.TALLGRASS && id !== BLOCK.POPPY &&
          id !== BLOCK.DANDELION && id !== BLOCK.DEAD_BUSH &&
          id !== BLOCK.NETHER_WART && id !== BLOCK.PORTAL) {
        return y;
      }
    }
    return 0;
  }
}

export { CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL };

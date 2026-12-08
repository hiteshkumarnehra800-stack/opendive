// Node-based logic tests: noise, world generation, meshing correctness.
// Run: npm test

import assert from 'node:assert';
import { Noise, hash2, smoothstep } from '../src/core/noise.js';
import { BLOCK, BLOCK_DEFS, faceVisible, isOpaque } from '../src/core/blocks.js';
import { Generator, CHUNK_SIZE, CHUNK_HEIGHT, SEA_LEVEL, findSpawn } from '../src/world/generator.js';
import { World } from '../src/world/world.js';
import { moveAxis } from '../src/core/input.js';
import { buildChunkGeometry } from '../src/world/mesher.js';
import { raycastVoxel } from '../src/core/raycast.js';
import { NetherGenerator, NETHER_LAVA_LEVEL, FORT_SPACING } from '../src/world/nether.js';
import { DIM } from '../src/world/world.js';
import { stringToSeed } from '../src/world/store.js';
import { Interaction } from '../src/systems/interaction.js';
import * as RealThree from 'three';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`FAIL  ${name}`);
    console.error(e);
    process.exitCode = 1;
  }
}

// Minimal THREE stub (only what the mesher needs)
const THREE = {
  BufferGeometry: class BufferGeometry {
    constructor() { this.attributes = {}; this.index = null; }
    setAttribute(name, attr) { this.attributes[name] = attr; }
    setIndex(idx) { this.index = idx; }
    computeBoundingSphere() {}
  },
  Float32BufferAttribute: class Float32BufferAttribute {
    constructor(array, itemSize) {
      this.array = array; this.itemSize = itemSize;
      this.count = array.length / itemSize;
    }
  },
};

// ---------------------------------------------------------------------------
console.log('noise');
test('noise2 range and determinism', () => {
  const a = new Noise(42), b = new Noise(42);
  for (let i = 0; i < 500; i++) {
    const x = Math.sin(i * 1.7) * 100, y = Math.cos(i * 2.3) * 100;
    const v = a.noise2(x, y);
    assert.ok(v >= -1.5 && v <= 1.5, `out of range: ${v}`);
    assert.strictEqual(v, b.noise2(x, y), 'not deterministic');
  }
});
test('fbm2 smooth-ish (nearby samples similar)', () => {
  const n = new Noise(7);
  let diff = 0;
  for (let i = 0; i < 100; i++) {
    const x = i * 0.37;
    diff += Math.abs(n.fbm2(x, 5, 4) - n.fbm2(x + 0.01, 5, 4));
  }
  assert.ok(diff / 100 < 0.05, `avg diff too high: ${diff / 100}`);
});
test('hash2 uniform-ish', () => {
  let sum = 0;
  for (let i = 0; i < 2000; i++) sum += hash2(i, i * 7 + 3, 9);
  const mean = sum / 2000;
  assert.ok(mean > 0.4 && mean < 0.6, `mean=${mean}`);
});

// ---------------------------------------------------------------------------
console.log('blocks');
test('faceVisible rules', () => {
  assert.strictEqual(faceVisible(BLOCK.STONE, BLOCK.AIR), true);
  assert.strictEqual(faceVisible(BLOCK.STONE, BLOCK.STONE), false);
  assert.strictEqual(faceVisible(BLOCK.STONE, BLOCK.WATER), true);
  assert.strictEqual(faceVisible(BLOCK.STONE, BLOCK.LEAVES), true); // leaves are see-through
  assert.strictEqual(faceVisible(BLOCK.LEAVES, BLOCK.STONE), false); // stone occludes
  assert.strictEqual(faceVisible(BLOCK.LEAVES, BLOCK.LEAVES), false);
  assert.strictEqual(faceVisible(BLOCK.GLASS, BLOCK.GLASS), false);
  assert.strictEqual(faceVisible(BLOCK.WATER, BLOCK.STONE), false);
  assert.strictEqual(faceVisible(BLOCK.STONE, BLOCK.TALLGRASS), true);
  assert.strictEqual(isOpaque(BLOCK.LEAVES), false);
  assert.strictEqual(isOpaque(BLOCK.STONE), true);
});
test('all block defs well-formed', () => {
  for (const [id, def] of Object.entries(BLOCK_DEFS)) {
    if (def.kind === 'air') continue;
    assert.ok(Array.isArray(def.faces) && def.faces.length === 3, `id ${id} faces`);
    for (const t of def.faces) assert.ok(t >= 0 && t < 64, `tile ${t}`);
    assert.ok(typeof def.name === 'string');
  }
});

// ---------------------------------------------------------------------------
console.log('generator');
const gen = new Generator(12345);
test('surface height in bounds', () => {
  for (let i = 0; i < 400; i++) {
    const x = (i * 61) % 2000 - 1000;
    const z = (i * 37) % 2000 - 1000;
    const h = gen.surfaceHeight(x, z);
    assert.ok(h >= 4 && h <= CHUNK_HEIGHT - 10, `h=${h} at ${x},${z}`);
  }
});
test('chunk generation contains bedrock at y0 and water rules', () => {
  const blocks = gen.generateChunk(0, 0);
  assert.strictEqual(blocks.length, CHUNK_SIZE * CHUNK_SIZE * CHUNK_HEIGHT);
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      assert.strictEqual(blocks[lx], BLOCK.BEDROCK, 'y0 bedrock');
    }
  }
});
test('generated chunk has surface variety', () => {
  const blocks = gen.generateChunk(3, -7);
  const kinds = new Set(blocks);
  assert.ok(kinds.size > 4, `kinds=${kinds.size}`);
  assert.ok(kinds.has(BLOCK.STONE));
});
test('spawn finder above sea level', () => {
  const s = findSpawn(gen);
  const h = gen.surfaceHeight(Math.floor(s.x), Math.floor(s.z));
  assert.ok(h > SEA_LEVEL, `h=${h}`);
  assert.ok(s.y > h, 'spawn y above surface');
});

// ---------------------------------------------------------------------------
console.log('world');
test('world get/set and edits', () => {
  const w = new World(999);
  // avoid localStorage in node
  w.scheduleSave = () => {};
  const h = w.surfaceY(5, 5);
  const above = h + 1;
  const before = w.getBlock(5, above, 5);
  w.setBlock(5, above, 5, BLOCK.BRICK);
  assert.strictEqual(w.getBlock(5, above, 5), BLOCK.BRICK);
  assert.notStrictEqual(before, BLOCK.BRICK);
  // neighbor chunk border set
  w.setBlock(CHUNK_SIZE, 10, 5, BLOCK.STONE);
  assert.strictEqual(w.getBlock(CHUNK_SIZE, 10, 5), BLOCK.STONE);
  assert.strictEqual(w.getBlock(CHUNK_SIZE - 1, 10, 5) !== undefined, true);
});
test('dirty flags on borders', () => {
  const w = new World(1000);
  w.scheduleSave = () => {};
  w.dirty.clear();
  const h = w.surfaceY(0, 5);
  w.setBlock(0, h + 3, 5, BLOCK.BRICK); // air above surface → real change
  assert.ok(w.dirty.has('0,0') && w.dirty.has('-1,0'), [...w.dirty].join(','));
});

// ---------------------------------------------------------------------------
console.log('mesher');
const mworld = new World(4242);
mworld.scheduleSave = () => {};
test('mesh geometry valid', () => {
  const { solid, water } = buildChunkGeometry(mworld, 0, 0, THREE);
  assert.ok(solid, 'solid geometry exists');
  for (const name of ['position', 'normal', 'uv', 'color', 'aSway']) {
    assert.ok(solid.attributes[name], `missing ${name}`);
  }
  const pos = solid.attributes.position.array;
  const norm = solid.attributes.normal.array;
  const uv = solid.attributes.uv.array;
  const col = solid.attributes.color.array;
  const sway = solid.attributes.aSway.array;
  const idx = solid.index;
  assert.strictEqual(pos.length % 3, 0);
  assert.strictEqual(uv.length / 2, pos.length / 3);
  assert.strictEqual(col.length / 3, pos.length / 3);
  assert.strictEqual(sway.length, pos.length / 3);
  for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i]), `pos ${i}`);
  for (let i = 0; i < norm.length; i++) assert.ok(Number.isFinite(norm[i]));
  for (let i = 0; i < uv.length; i++) {
    assert.ok(uv[i] >= 0 && uv[i] <= 1, `uv ${i}=${uv[i]}`);
  }
  for (let i = 0; i < col.length; i++) {
    assert.ok(col[i] >= 0.4 && col[i] <= 1.001, `ao ${i}=${col[i]}`);
  }
  for (let i = 0; i < idx.length; i++) {
    assert.ok(idx[i] >= 0 && idx[i] < pos.length / 3, `idx ${i}`);
  }
  assert.strictEqual(idx.length % 3, 0);
  assert.ok(solid.attributes.position.count > 100, 'has geometry');
});
test('winding matches normals', () => {
  const { solid } = buildChunkGeometry(mworld, 1, 1, THREE);
  const pos = solid.attributes.position.array;
  const norm = solid.attributes.normal.array;
  const idx = solid.index;
  let checked = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const i0 = idx[t] * 3, i1 = idx[t + 1] * 3, i2 = idx[t + 2] * 3;
    const ax = pos[i1] - pos[i0], ay = pos[i1 + 1] - pos[i0 + 1], az = pos[i1 + 2] - pos[i0 + 2];
    const bx = pos[i2] - pos[i0], by = pos[i2 + 1] - pos[i0 + 1], bz = pos[i2 + 2] - pos[i0 + 2];
    const cx = ay * bz - az * by;
    const cy = az * bx - ax * bz;
    const cz = ax * by - ay * bx;
    const len = Math.hypot(cx, cy, cz);
    if (len < 1e-9) continue;
    const dot = (cx * norm[i0] + cy * norm[i0 + 1] + cz * norm[i0 + 2]) / len;
    assert.ok(dot > 0.9, `winding dot=${dot}`);
    checked++;
  }
  assert.ok(checked > 50, `checked=${checked}`);
});
test('plant sway attribute set', () => {
  // find a chunk with plants by scanning a few
  let found = false;
  for (let cx = -4; cx <= 4 && !found; cx++) {
    for (let cz = -4; cz <= 4 && !found; cz++) {
      const { solid } = buildChunkGeometry(mworld, cx, cz, THREE);
      if (!solid) continue;
      const sway = solid.attributes.aSway.array;
      for (let i = 0; i < sway.length; i++) {
        if (sway[i] > 0.5) { found = true; break; }
      }
    }
  }
  assert.ok(found, 'no sway found (plants missing?)');
});
test('edits affect mesh UV/block presence', () => {
  const w = new World(777);
  w.scheduleSave = () => {};
  const h = w.surfaceY(8, 8);
  w.setBlock(8, h + 1, 8, BLOCK.BRICK);
  const { solid } = buildChunkGeometry(w, 0, 0, THREE);
  const pos = solid.attributes.position.array;
  let found = false;
  for (let i = 0; i < pos.length; i += 3) {
    if (Math.abs(pos[i] - 8.5) < 0.01 && Math.abs(pos[i + 1] - (h + 1.5)) < 0.01 &&
        Math.abs(pos[i + 2] - 8.5) < 0.01) { found = true; break; }
    // any vertex of that block's faces (positions are corners)
    if (pos[i] >= 8 && pos[i] <= 9 && pos[i + 1] >= h + 1 && pos[i + 1] <= h + 2 &&
        pos[i + 2] >= 8 && pos[i + 2] <= 9) { found = true; break; }
  }
  assert.ok(found, 'brick block missing from mesh');
});

// ---------------------------------------------------------------------------
console.log('raycast');
test('raycast hits block in front', () => {
  const w = new World(555);
  w.scheduleSave = () => {};
  const h = w.surfaceY(0, 0);
  const hit = raycastVoxel(w, 0.5, h + 5, 0.5, 0, -1, 0, 10);
  assert.ok(hit, 'no hit');
  assert.strictEqual(hit.ny, 1, 'hit top face');
  assert.ok(hit.y <= h, `hit y=${hit.y} surface=${h}`);
});
test('raycast misses into sky', () => {
  const w = new World(555);
  w.scheduleSave = () => {};
  const hit = raycastVoxel(w, 0.5, CHUNK_HEIGHT - 2, 0.5, 0, 1, 0, 10);
  assert.strictEqual(hit, null);
});


// ---------------------------------------------------------------------------
console.log('nether generator');
const nidx = (lx, y, lz) => (y * 16 + lz) * 16 + lx;
test('nether: bedrock floor & ceiling, lava sea, open caverns', () => {
  const g = new NetherGenerator(42);
  const c = g.generateChunk(0, 0);
  // solid bedrock at the very bottom and very top
  for (let lz = 0; lz < 16; lz++) {
    for (let lx = 0; lx < 16; lx++) {
      assert.strictEqual(c[nidx(lx, 0, lz)], BLOCK.BEDROCK, 'y0 bedrock');
      assert.strictEqual(c[nidx(lx, 95, lz)], BLOCK.BEDROCK, 'y95 bedrock');
    }
  }
  // some lava at or below the lava level, some open air above it
  let lava = 0, air = 0, netherrack = 0;
  for (let i = 0; i < c.length; i++) {
    if (c[i] === BLOCK.LAVA) lava++;
    else if (c[i] === BLOCK.AIR) air++;
    else if (c[i] === BLOCK.NETHERRACK) netherrack++;
  }
  assert.ok(lava + netherrack > 500, 'floor mass missing');
  assert.ok(air > 200, 'cavern air missing');
});

test('nether: fortress bricks appear within a small region', () => {
  const g = new NetherGenerator(42);
  let found = false;
  for (let cx = -3; cx <= 3 && !found; cx++) {
    for (let cz = -3; cz <= 3 && !found; cz++) {
      const c = g.generateChunk(cx, cz);
      for (let i = 0; i < c.length; i++) {
        if (c[i] === BLOCK.NETHER_BRICK) { found = true; break; }
      }
    }
  }
  assert.ok(found, 'no nether brick in 7x7 chunks around origin');
});

test('nether: line coordinates are deterministic', () => {
  const a = new NetherGenerator(42);
  const b = new NetherGenerator(42);
  for (let n = -4; n <= 4; n++) {
    assert.strictEqual(a.lineActive('z', n), b.lineActive('z', n));
    assert.strictEqual(a.lineCoord('z', n), b.lineCoord('z', n));
    assert.ok(a.lineCoord('z', n) >= n * FORT_SPACING &&
              a.lineCoord('z', n) <= (n + 1) * FORT_SPACING + 16);
  }
});

// ---------------------------------------------------------------------------
console.log('dimensions & store');
test('world: per-dimension edits are isolated', () => {
  const w = new World(1);
  w.scheduleSave = () => {};
  w.setBlock(5, 40, 5, BLOCK.STONE);
  w.setDimension(DIM.NETHER);
  const inNether = w.getBlock(5, 40, 5);
  assert.notStrictEqual(inNether, BLOCK.STONE, 'overworld edit leaked into nether');
  w.setBlock(5, 40, 5, BLOCK.GLOWSTONE);
  w.setDimension(DIM.OVERWORLD);
  assert.strictEqual(w.getBlock(5, 40, 5), BLOCK.STONE, 'overworld edit lost');
  w.setDimension(DIM.NETHER);
  assert.strictEqual(w.getBlock(5, 40, 5), BLOCK.GLOWSTONE, 'nether edit lost');
});

test('store: stringToSeed is stable and numeric passthrough', () => {
  assert.strictEqual(stringToSeed('hello'), stringToSeed('  hello  '));
  assert.notStrictEqual(stringToSeed('hello'), stringToSeed('hellp'));
  assert.strictEqual(stringToSeed('1234'), 1234);
  assert.ok(Number.isInteger(stringToSeed('')));
});

test('raycast: passes through portal and lava to the block behind', () => {
  const w = new World(777);
  w.scheduleSave = () => {};
  w.setBlock(8, 70, 7, BLOCK.PORTAL);
  w.setBlock(8, 70, 6, BLOCK.STONE);
  w.setBlock(20, 70, 20, BLOCK.LAVA);
  w.setBlock(20, 70, 19, BLOCK.STONE);
  const hit1 = raycastVoxel(w, 8.5, 70.5, 10.5, 0, 0, -1, 8);
  assert.ok(hit1, 'portal ray missed');
  assert.strictEqual(hit1.id, BLOCK.STONE, 'ray stopped at portal');
  const hit2 = raycastVoxel(w, 20.5, 70.5, 24.5, 0, 0, -1, 8);
  assert.ok(hit2, 'lava ray missed');
  assert.strictEqual(hit2.id, BLOCK.STONE, 'ray stopped at lava');
});


// ---------------------------------------------------------------------------
console.log('portal ignition');
function makeInteraction(world) {
  return new Interaction(RealThree, {
    scene: { add() {}, remove() {} },
    world,
    camera: {},
    input: { consumeMouseButton: () => false, isDown: () => false, locked: false },
    hud: {}, sfx: {}, particles: {}, maps: { crack: null, albedo: null },
  });
}
function placeFrame(w, x0, y0, z, wIn = 3, hIn = 4) {
  // ring around interior [x0, x0+wIn-1] × [y0, y0+hIn-1] at plane z
  for (let dx = -1; dx <= wIn; dx++) {
    w.setBlock(x0 + dx, y0 - 1, z, BLOCK.OBSIDIAN);
    w.setBlock(x0 + dx, y0 + hIn, z, BLOCK.OBSIDIAN);
  }
  for (let dy = 0; dy < hIn; dy++) {
    w.setBlock(x0 - 1, y0 + dy, z, BLOCK.OBSIDIAN);
    w.setBlock(x0 + wIn, y0 + dy, z, BLOCK.OBSIDIAN);
  }
}

test('ignites a valid 3×4 obsidian frame', () => {
  const w = new World(9);
  w.scheduleSave = () => {};
  placeFrame(w, 0, 40, 5);
  const it = makeInteraction(w);
  // click the left pillar's front face
  const hit = { id: BLOCK.OBSIDIAN, x: -1, y: 41, z: 5, nx: 0, ny: 0, nz: 1 };
  assert.strictEqual(it.tryIgnite(hit), 'nether', 'frame not detected');
  for (let dx = 0; dx <= 2; dx++) {
    for (let dy = 0; dy <= 3; dy++) {
      assert.strictEqual(w.getBlock(dx, 40 + dy, 5), BLOCK.PORTAL,
        `interior ${dx},${40 + dy} not portal`);
    }
  }
  // ring untouched
  assert.strictEqual(w.getBlock(-1, 41, 5), BLOCK.OBSIDIAN, 'pillar overwritten');
  assert.strictEqual(w.getBlock(0, 39, 5), BLOCK.OBSIDIAN, 'bottom overwritten');
});

test('rejects an incomplete frame', () => {
  const w = new World(9);
  w.scheduleSave = () => {};
  placeFrame(w, 0, 40, 5);
  w.setBlock(3, 44, 5, BLOCK.AIR); // break the top-right corner of the ring
  const it = makeInteraction(w);
  const hit = { id: BLOCK.OBSIDIAN, x: -1, y: 41, z: 5, nx: 0, ny: 0, nz: 1 };
  assert.strictEqual(it.tryIgnite(hit), null, 'broken frame accepted');
  assert.notStrictEqual(w.getBlock(1, 41, 5), BLOCK.PORTAL, 'portal placed anyway');
});

test('ignites from the bottom face of the frame', () => {
  const w = new World(9);
  w.scheduleSave = () => {};
  placeFrame(w, 0, 40, 5);
  const it = makeInteraction(w);
  // click the bottom row (top face normal +Y toward camera above)
  const hit = { id: BLOCK.OBSIDIAN, x: 1, y: 39, z: 5, nx: 0, ny: 1, nz: 0 };
  assert.strictEqual(it.tryIgnite(hit), 'nether', 'frame not detected from bottom');
  assert.strictEqual(w.getBlock(1, 41, 5), BLOCK.PORTAL, 'interior empty');
});

test('touch joystick axis maps to movement', () => {
  const up = moveAxis(0, -1);
  assert.ok(up.forward && !up.back && !up.left && !up.right, 'full forward');
  const down = moveAxis(0, 1);
  assert.ok(down.back && !down.forward, 'full back');
  const left = moveAxis(-1, 0);
  assert.ok(left.left && !left.right, 'full left');
  const right = moveAxis(1, 0);
  assert.ok(right.right && !right.left, 'full right');
  const dead = moveAxis(0.15, -0.1);
  assert.ok(!dead.forward && !dead.left && !dead.right && !dead.back, 'dead zone');
  const diag = moveAxis(0.8, -0.9);
  assert.ok(diag.forward && diag.right, 'diagonal forward-right');
});

console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`);

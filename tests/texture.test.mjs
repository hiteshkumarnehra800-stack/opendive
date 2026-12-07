// Executes the full procedural texture pipeline in Node (via @napi-rs/canvas)
// and sanity-checks atlas content, normals, roughness, icons and crack strip.
// Run: node tests/texture.test.mjs

import { createCanvas } from '@napi-rs/canvas';
import * as THREE from 'three';

// minimal DOM shim — textures.js only uses document.createElement('canvas')
globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas') return createCanvas(1, 1);
    throw new Error(`unexpected createElement(${tag})`);
  },
};

const { buildAtlases, uvRect, ATLAS_SIZE, TILE } = await import('../src/gfx/textures.js');
const { TILE: T } = await import('../src/core/blocks.js');

let failures = 0;
function check(name, cond, extra = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name} ${extra}`); }
}

console.log('texture atlas');
const t0 = Date.now();
const maps = buildAtlases(THREE);
const ms = Date.now() - t0;
console.log(`  (build took ${ms} ms)`);

check('builds in reasonable time', ms < 30000, `${ms}ms`);
check('albedo texture created', !!maps.albedo && maps.albedo.isTexture);
check('normal texture created', !!maps.normal && maps.normal.isTexture);
check('rough texture created', !!maps.rough && maps.rough.isTexture);
check('crack texture created', !!maps.crack && maps.crack.isTexture);

// --- sample the albedo canvas ---
const ac = maps.canvas;
const actx = ac.getContext('2d');
check('albedo canvas is 2048²', ac.width === ATLAS_SIZE && ac.height === ATLAS_SIZE);

function readTile(tile) {
  const col = tile % 8;
  const row = Math.floor(tile / 8);
  return actx.getImageData(col * 256 + 8, row * 256 + 8, 240, 240).data;
}

function frac(tile, pred) {
  const d = readTile(tile);
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (pred(d[i], d[i + 1], d[i + 2], d[i + 3])) n++;
  return n / (d.length / 4);
}

check('stone tile mostly opaque gray',
  frac(T.STONE, (r, g, b, a) => a === 255 && Math.abs(r - g) < 40 && r > 60) > 0.9);
check('grass top mostly opaque green',
  frac(T.GRASS_TOP, (r, g, b, a) => a === 255 && g > r && g > b) > 0.85);
check('leaves tile is cutout (holes + foliage)',
  frac(T.LEAVES, (r, g, b, a) => a === 0) > 0.02 &&
  frac(T.LEAVES, (r, g, b, a) => a === 255 && g > r) > 0.4);
check('poppy has red flower pixels',
  frac(T.POPPY, (r, g, b, a) => a === 255 && r > 150 && g < 110) > 0.02,
  `${frac(T.POPPY, (r, g, b, a) => a === 255 && r > 150 && g < 110)}`);
check('planks mostly opaque wood',
  frac(T.PLANKS, (r, g, b, a) => a === 255 && r > g && g > b) > 0.85);
check('glass mostly transparent with frame',
  frac(T.GLASS, (r, g, b, a) => a === 0) > 0.5 &&
  frac(T.GLASS, (r, g, b, a) => a === 255) > 0.05);
check('water tile opaque blue',
  frac(T.WATER, (r, g, b, a) => a === 255 && b > r) > 0.9);

// --- normal atlas: expect ~ (128,128,255) on flat regions ---
const nctx = maps.normal.image.getContext('2d');
function sampleTile(tile, ctx, size = ATLAS_SIZE) {
  const rect = uvRect(tile);
  const x = Math.round(((rect.u0 + rect.u1) / 2) * size);
  const y = Math.round((1 - (rect.v0 + rect.v1) / 2) * size);
  return [...ctx.getImageData(x, y, 1, 1).data];
}
const [nr, ng, nb] = sampleTile(T.STONE, nctx);
check('normal map near-flat center', Math.abs(nr - 128) < 70 && Math.abs(ng - 128) < 70 && nb > 180,
  `rgb=${nr},${ng},${nb}`);

// --- rough/metal atlas: G channel should be > 0 everywhere we sample ---
const rctx = maps.rough.image.getContext('2d');
for (const tile of [T.STONE, T.GLASS, T.WATER, T.GOLD_ORE]) {
  const [, gch] = sampleTile(tile, rctx);
  check(`roughness channel present for tile ${tile}`, gch > 10, `G=${gch}`);
}
// gold ore metalness: scan whole tile for metallic pixels (blobs are random)
{
  const col = T.GOLD_ORE % 8, row = Math.floor(T.GOLD_ORE / 8);
  const rd = rctx.getImageData(col * 256 + 8, row * 256 + 8, 240, 240).data;
  let maxB = 0;
  for (let i = 0; i < rd.length; i += 4) maxB = Math.max(maxB, rd[i + 2]);
  check('gold ore has metallic pixels', maxB > 100, `maxB=${maxB}`);
}

// --- uvRect sanity ---
const r = uvRect(T.STONE);
check('uvRect in [0,1]', r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1, JSON.stringify(r));
check('uvRect has area', (r.u1 - r.u0) > 0.05 && (r.v1 - r.v0) > 0.05);
check('uvRect tile 0 sits at top-left (high v)', uvRect(0).v1 > 0.9, JSON.stringify(uvRect(0)));

// --- icons ---
const iconCount = Object.keys(maps.icons).length;
check('icons generated for all blocks', iconCount >= 25, `${iconCount}`);
const someIcon = Object.values(maps.icons)[0];
check('icon is a data URL', typeof someIcon === 'string' && someIcon.startsWith('data:image/png'), someIcon?.slice(0, 40));

// --- tileAvg ---
check('tileAvg has entries', Object.keys(maps.tileAvg).length >= 30);

// --- crack strip ---
const cc = maps.crack.image;
const cctx = cc.getContext('2d');
check('crack canvas is 640×128', cc.width === 640 && cc.height === 128, `${cc.width}x${cc.height}`);
let darkPixels = 0;
const cdata = cctx.getImageData(0, 0, cc.width, cc.height).data;
for (let i = 0; i < cdata.length; i += 4) {
  if (cdata[i + 3] > 128 && cdata[i] < 80) darkPixels++;
}
check('crack strip has visible cracks', darkPixels > 200, `${darkPixels}`);


// --- nether / item tiles ---
check('netherrack is opaque red-brown',
  frac(T.NETHERRACK, (r, g, b, a) => a === 255 && r > g && r > b && r > 70) > 0.85);
check('lava is opaque hot orange',
  frac(T.LAVA, (r, g, b, a) => a === 255 && r > 170 && g > 50 && r > g && g > b) > 0.8);
check('glowstone is opaque warm yellow',
  frac(T.GLOWSTONE, (r, g, b, a) => a === 255 && r > 150 && g > 100 && r >= b) > 0.8);
check('soul sand is opaque brown',
  frac(T.SOUL_SAND, (r, g, b, a) => a === 255 && r > g && g > b && b > 40) > 0.8);
check('basalt is opaque dark gray',
  frac(T.BASALT, (r, g, b, a) => a === 255 && r < 130 && Math.abs(r - b) < 40) > 0.8);
check('nether brick is opaque dark red',
  frac(T.NETHER_BRICK, (r, g, b, a) => a === 255 && r > g && r > b && r < 110) > 0.7);
check('quartz ore has bright crystals',
  frac(T.QUARTZ_ORE, (r, g, b, a) => a === 255 && r > 200 && g > 195 && b > 180) > 0.03);
check('portal is translucent violet',
  frac(T.PORTAL, (r, g, b, a) => a > 0 && a < 255 && b > r && r > g) > 0.6);
check('flint & steel icon has transparent background + content',
  frac(T.FLINT_STEEL, (r, g, b, a) => a === 0) > 0.5 &&
  frac(T.FLINT_STEEL, (r, g, b, a) => a === 255) > 0.02);

console.log(failures ? `\n${failures} texture failures` : '\nall texture checks passed');
process.exit(failures ? 1 : 0);

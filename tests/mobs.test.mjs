// Mob registry / models / End generation / Wither structure tests.
import assert from 'node:assert';
import { MOB_LIST, MOBS, getMob, spawnableKeys } from '../src/entities/mobTypes.js';
import { buildMobMesh } from '../src/entities/mobModels.js';
import { MobSystem, checkWitherStructure } from '../src/entities/mobs.js';
import { World, DIM } from '../src/world/world.js';
import { EndGenerator, ISLAND_RADIUS } from '../src/world/end.js';
import { BLOCK } from '../src/core/blocks.js';

let passed = 0;
function ok(cond, label) {
  assert.ok(cond, label);
  passed++;
  console.log(`  ok  ${label}`);
}

// ---------------------------------------------------------------------------
console.log('registry completeness');
ok(MOB_LIST.length === 87, `87 unique mobs (got ${MOB_LIST.length})`);

const REQUIRED_KEYS = [
  // passive
  'cow', 'pig', 'chicken', 'sheep', 'rabbit', 'llama', 'donkey', 'mooshroom',
  'panda', 'polar_bear', 'fox', 'goat', 'camel', 'frog', 'armadillo', 'axolotl',
  'dolphin', 'turtle', 'squid', 'glow_squid', 'cod', 'salmon', 'pufferfish',
  'tropical_fish', 'sniffer', 'creaking', 'copper_golem', 'iron_golem',
  'nautilus', 'allay', 'bat', 'villager', 'wandering_trader', 'horse', 'mule',
  'parrot', 'strider', 'tadpole', 'camel_husk', 'happy_ghast', 'zombie_nautilus',
  // neutral
  'wolf', 'ocelot', 'cat', 'bee', 'zombified_piglin', 'piglin', 'piglin_brute',
  'enderman', 'spider', 'cave_spider', 'slime', 'magma_cube', 'snow_golem',
  'zombie_horse', 'skeleton_horse', 'trader_llama',
  // hostile
  'zombie', 'drowned', 'husk', 'stray', 'skeleton', 'wither_skeleton', 'witch',
  'creeper', 'phantom', 'ghast', 'blaze', 'endermite', 'shulker', 'silverfish',
  'skeleton', 'vex', 'vindicator', 'pillager', 'ravager', 'evoker', 'warden',
  'guardian', 'elder_guardian', 'bogged', 'breeze', 'hoglin', 'zoglin',
  'parched', 'zombie_villager', 'zoglin',
  // bosses
  'ender_dragon', 'wither',
];
for (const key of new Set(REQUIRED_KEYS)) {
  ok(!!getMob(key), `mob registered: ${key}`);
}
ok(getMob('hoglin')?.cat === 'hostile', 'Hoglin is hostile');
ok(getMob('wither_skeleton')?.cat === 'hostile', 'Wither Skeleton is hostile');
ok(getMob('enderman')?.cat === 'neutral', 'Enderman is neutral');
ok(getMob('villager')?.cat === 'passive', 'Villager is passive');
ok(getMob('bee')?.cat === 'neutral', 'Bee is neutral');
ok(getMob('iron_golem')?.cat === 'neutral', 'Iron Golem is neutral');
ok(getMob('ender_dragon')?.cat === 'boss' && getMob('wither')?.cat === 'boss',
  'exactly the two bosses');
ok(MOB_LIST.filter((m) => m.cat === 'boss').length === 2, 'boss count = 2');
const cats = {};
for (const e of MOB_LIST) cats[e.cat] = (cats[e.cat] || 0) + 1;
ok(cats.passive === 36 && cats.neutral === 18 && cats.hostile === 31 && cats.boss === 2,
  `category split 36/18/31/2 (got ${cats.passive}/${cats.neutral}/${cats.hostile}/${cats.boss})`);
ok(spawnableKeys(DIM.OVERWORLD).length > 10, 'overworld spawns available');
ok(spawnableKeys(DIM.NETHER).length > 0, 'nether spawns available');
ok(spawnableKeys(DIM.END).length > 0, 'end spawns available');

// every registry entry has a buildable model
console.log('models');
let buildFails = 0;
for (const def of MOB_LIST) {
  try {
    const mesh = buildMobMesh(def);
    if (!mesh || !mesh.children.length) buildFails++;
  } catch (e) {
    buildFails++;
    console.error(`  model fail ${def.key}: ${e.message}`);
  }
}
ok(buildFails === 0, `all ${MOB_LIST.length} mob models build`);

// ---------------------------------------------------------------------------
console.log('End generation');
const gen = new EndGenerator(42);
const top = gen.surfaceTop(0, 0);
ok(top != null && top >= 20 && top <= 70, `island centre top y=${top}`);
const centerChunk = gen.generateChunk(0, 0);
let endStone = 0;
for (const b of centerChunk) if (b === BLOCK.END_STONE) endStone++;
ok(endStone > 500, `island chunk has end stone (${endStone} blocks)`);

// a pillar: find one that lands in a generated chunk
const pillar = gen.pillars[0];
const pcx = Math.floor(pillar.x / 16), pcz = Math.floor(pillar.z / 16);
const pChunk = gen.generateChunk(pcx, pcz);
let obsidian = 0, crystal = 0;
for (const b of pChunk) {
  if (b === BLOCK.OBSIDIAN) obsidian++;
  if (b === BLOCK.END_CRYSTAL) crystal++;
}
ok(obsidian > 50, `pillar has obsidian (${obsidian})`);
ok(crystal >= 1, 'pillar topped with an end crystal');

// void far from the island
const voidChunk = gen.generateChunk(Math.floor(ISLAND_RADIUS / 16) + 14, 0);
let any = 0;
for (const b of voidChunk) if (b) any++;
ok(any === 0, 'void beyond the island');

// ---------------------------------------------------------------------------
console.log('Wither structure');
const w = new World(99);
w.scheduleSave = () => {};
const SY = 50;
// T bodies: top row at SY-1, centre column below
for (const [x, y, z] of [
  [-1, SY - 1, 0], [0, SY - 1, 0], [1, SY - 1, 0],
  [0, SY - 2, 0], [0, SY - 3, 0],
]) w.setBlock(x, y, z, BLOCK.SOUL_SAND);
// skulls on top (last-placed at centre)
for (const x of [-1, 0, 1]) w.setBlock(x, SY, 0, BLOCK.WITHER_SKULL);

const struct = checkWitherStructure(w, 0, SY, 0);
ok(!!struct, 'T + 3 skulls detected');
ok(struct && struct.skulls.length === 3, 'three skulls found');
ok(struct && struct.center[0] === 0 && struct.center[1] === SY && struct.center[2] === 0,
  'centre reported correctly');

// detection from an arm skull too
const struct2 = checkWitherStructure(w, -1, SY, 0);
ok(!!struct2, 'detects when clicking an arm skull');

// axis variant (Z-aligned T)
const w2 = new World(98);
w2.scheduleSave = () => {};
for (const [x, y, z] of [
  [0, SY - 1, -1], [0, SY - 1, 0], [0, SY - 1, 1],
  [0, SY - 2, 0], [0, SY - 3, 0],
]) w2.setBlock(x, y, z, BLOCK.SOUL_SAND);
for (const z of [-1, 0, 1]) w2.setBlock(0, SY, z, BLOCK.WITHER_SKULL);
ok(!!checkWitherStructure(w2, 0, SY, 1), 'Z-aligned T detected');

// negatives
const w3 = new World(97);
w3.scheduleSave = () => {};
for (const [x, y, z] of [
  [-1, SY - 1, 0], [0, SY - 1, 0], [1, SY - 1, 0],
  [0, SY - 2, 0], [0, SY - 3, 0],
]) w3.setBlock(x, y, z, BLOCK.SOUL_SAND);
w3.setBlock(-1, SY, 0, BLOCK.WITHER_SKULL);
w3.setBlock(0, SY, 0, BLOCK.WITHER_SKULL); // only 2 skulls
ok(!checkWitherStructure(w3, 0, SY, 0), 'rejects 2-skull rows');

const w4 = new World(96);
w4.scheduleSave = () => {};
for (const [x, y, z] of [
  [-1, SY - 1, 0], [0, SY - 1, 0], [1, SY - 1, 0],
]) w4.setBlock(x, y, z, BLOCK.SOUL_SAND); // no centre column
for (const x of [-1, 0, 1]) w4.setBlock(x, SY, 0, BLOCK.WITHER_SKULL);
ok(!checkWitherStructure(w4, 0, SY, 0), 'rejects T without centre body');

// ---------------------------------------------------------------------------
console.log('MobSystem runtime');
const scene = { add() {}, remove() {} };
const world = new World(7);
world.scheduleSave = () => {};
const sys = new MobSystem(scene, world);
ok(sys.mobs.length === 0, 'starts empty');

const cow = sys.spawn('cow', 4, 80, 4);
ok(!!cow && cow.key === 'cow', 'spawn cow');
ok(sys.mobs.length === 1, 'cow registered');

// simulate frames
const playerPos = { x: 0, y: 70, z: 0 };
const ctx = {
  allowSpawn: false, playerInWater: false,
  eyePos: { x: 0, y: 71.6, z: 0 },
  lookDir: { x: 0, y: 0, z: -1 },
};
for (let i = 0; i < 30; i++) sys.update(0.05, playerPos, 1, ctx);
ok(Number.isFinite(cow.pos.x) && Number.isFinite(cow.pos.y), 'cow physics stable');
ok(sys.mobs.length >= 1, 'cow persists');

// wither spawn + boss bar
const wither = sys.spawnWither(0.5, 75, 0.5);
ok(!!wither, 'withers spawns');
const bar = sys.getBossBar();
ok(bar && bar.name === 'Wither' && bar.max === 300, `wither boss bar (${bar?.hp}/${bar?.max})`);

// dragon spawn + death sets the flag
sys.damageMob(wither, 999, wither.pos.clone()); // clear the wither first
const dragon = sys.spawnDragon();
ok(!!dragon, 'dragon spawns');
ok(sys.getBossBar()?.max === 200, 'dragon boss bar 200');
sys.damageMob(dragon, 250, dragon.pos.clone());
ok(world.endDragonDead === true, 'dragon death sets endDragonDead');
ok(!sys.getBossBar() || sys.getBossBar().name !== 'Ender Dragon', 'dragon gone from bar');

// damage + drops hook (wither skull chance 0.22 — retry)
sys.onDrop = () => { sys._dropFired = true; };
let died = false;
for (let i = 0; i < 40 && !sys._dropFired; i++) {
  const skelly = sys.spawn('wither_skeleton', 10, 80, 10);
  sys.damageMob(skelly, skelly.hp + 5, skelly.pos.clone());
  died = skelly.dead;
}
ok(died, 'wither skeleton dies');
ok(sys._dropFired === true, 'wither skull drop fired (40 tries)');

sys.dispose();
ok(sys.mobs.length === 0, 'dispose clears mobs');

console.log(`\n${passed} tests passed`);

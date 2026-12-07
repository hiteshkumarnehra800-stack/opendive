// TerraForge — main game bootstrap and loop.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import { BLOCK, BLOCK_DEFS, placeRule } from './core/blocks.js';
import { Input } from './core/input.js';
import { World, DIM, CHUNK_SIZE } from './world/world.js';
import { findSpawn } from './world/generator.js';
import { loadMeta, createWorld, selectWorld, deleteWorld } from './world/store.js';
import { buildChunkGeometry } from './world/mesher.js';
import { buildAtlases } from './gfx/textures.js';
import {
  createTerrainMaterial, createWaterMaterial, createGlowMaterial,
  createPortalMaterial, createEnvironment, sharedUniforms,
} from './gfx/materials.js';
import { SkySystem } from './gfx/sky.js';
import { Player } from './entities/player.js';
import { Particles } from './entities/particles.js';
import { MobSystem } from './entities/mobs.js';
import { Interaction } from './systems/interaction.js';
import { WeatherSystem } from './systems/weather.js';
import { HUD } from './ui/hud.js';
import { Sfx } from './audio/sfx.js';

const RENDER_RADIUS = 7;

// ---------------------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false; // accumulate across composer passes for debug HUD

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(
  76, window.innerWidth / window.innerHeight, 0.08, 1000
);
scene.add(camera);

// ---------------------------------------------------------------------------
// Post-processing
// ---------------------------------------------------------------------------
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.32, 0.7, 0.92
);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const fxaa = new ShaderPass(FXAAShader);
composer.addPass(fxaa);
function updateFxaa() {
  const pr = renderer.getPixelRatio();
  fxaa.material.uniforms.resolution.value.set(
    1 / (window.innerWidth * pr), 1 / (window.innerHeight * pr)
  );
}
updateFxaa();

window.addEventListener('resize', () => {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  updateFxaa();
});

// ---------------------------------------------------------------------------
// Loading UI helpers
// ---------------------------------------------------------------------------
const loadingEl = document.getElementById('loading');
const loadFill = document.getElementById('load-fill');
const loadLabel = document.getElementById('load-label');
const overlayEl = document.getElementById('overlay');
const playBtn = document.getElementById('play-btn');

function setProgress(p, label) {
  loadFill.style.width = `${Math.round(p * 100)}%`;
  if (label) loadLabel.textContent = label;
}

function nextFrame() {
  return new Promise((r) => requestAnimationFrame(() => r()));
}

// ---------------------------------------------------------------------------
// Boot sequence
// ---------------------------------------------------------------------------
async function boot() {
  setProgress(0.05, 'Generating textures…');
  await nextFrame();

  // --- textures ---
  const maps = buildAtlases(THREE);
  setProgress(0.35, 'Preparing engine…');
  await nextFrame();

  // --- materials / sky (world-independent) ---
  const terrainMat = createTerrainMaterial(THREE, maps);
  const waterMat = createWaterMaterial(THREE, maps);
  const glowMat = createGlowMaterial(THREE, maps);
  const portalMat = createPortalMaterial(THREE, maps, sharedUniforms);
  const sky = new SkySystem(THREE, scene, renderer);
  scene.environment = createEnvironment(THREE, renderer);

  // --- UI / input ---
  const hud = new HUD({ icons: maps.icons });
  const input = new Input(canvas);
  const sfx = new Sfx();
  const particles = new Particles(THREE, scene, maps.tileAvg);
  const weather = new WeatherSystem(scene);
  weather.onStateChange = (s) => {
    if (s === 'rain') hud.toast('Rain begins…', 2200);
    else if (s === 'storm') hud.toast('A storm is brewing…', 2200);
    else if (s === 'clear') hud.toast('The sky clears up', 2200);
  };

  // --- world state (set per selected world) ---
  let world = null;
  let player = null;
  let mobs = null;
  let gameStarted = false;
  let deathShown = false;
  let travelCd = 0;
  let portalCheckT = 0;

  // --- chunk meshes ---
  const chunkMeshes = new Map(); // key -> { solid?, glow?, water?, portal? }
  const meshQueue = [];
  const MESH_KEYS = ['solid', 'glow', 'water', 'portal'];

  function disposeChunkMesh(key) {
    const entry = chunkMeshes.get(key);
    if (!entry) return;
    for (const k of MESH_KEYS) {
      const m = entry[k];
      if (m) {
        scene.remove(m);
        m.geometry.dispose();
      }
    }
    chunkMeshes.delete(key);
  }

  function disposeAllMeshes() {
    for (const key of [...chunkMeshes.keys()]) disposeChunkMesh(key);
    meshQueue.length = 0;
  }

  // Rebuild meshes affected by an edit immediately (feels instant).
  function remeshAt(x, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const keys = new Set([world.key(cx, cz)]);
    for (const key of [...world.dirty]) {
      const parts = key.split(',');
      const dcx = +parts[0], dcz = +parts[1];
      if (Math.abs(dcx - cx) <= 1 && Math.abs(dcz - cz) <= 1) keys.add(key);
    }
    for (const key of keys) {
      world.dirty.delete(key);
      for (let i = meshQueue.length - 1; i >= 0; i--) {
        if (meshQueue[i].key === key) meshQueue.splice(i, 1);
      }
      if (chunkMeshes.has(key)) buildChunkMesh(key);
    }
  }

  function buildChunkMesh(key) {
    const [cx, cz] = key.split(',').map(Number);
    const old = chunkMeshes.get(key);
    if (old) {
      for (const k of MESH_KEYS) {
        if (old[k]) { scene.remove(old[k]); old[k].geometry.dispose(); }
      }
    }
    const { solid, glow, water, portal } = buildChunkGeometry(world, cx, cz, THREE);
    const entry = {};
    if (solid) {
      const mesh = new THREE.Mesh(solid, terrainMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      entry.solid = mesh;
    }
    if (glow) {
      const mesh = new THREE.Mesh(glow, glowMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      entry.glow = mesh;
    }
    if (water) {
      const mesh = new THREE.Mesh(water, waterMat);
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      mesh.renderOrder = 10;
      scene.add(mesh);
      entry.water = mesh;
    }
    if (portal) {
      const mesh = new THREE.Mesh(portal, portalMat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 11;
      scene.add(mesh);
      entry.portal = mesh;
    }
    chunkMeshes.set(key, entry);
  }

  function refreshQueue() {
    if (!world || !player) return;
    const pcx = Math.floor(player.pos.x / CHUNK_SIZE);
    const pcz = Math.floor(player.pos.z / CHUNK_SIZE);
    const wanted = new Set();
    meshQueue.length = 0;
    for (let dz = -RENDER_RADIUS; dz <= RENDER_RADIUS; dz++) {
      for (let dx = -RENDER_RADIUS; dx <= RENDER_RADIUS; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        const dist = dx * dx + dz * dz;
        if (dist > RENDER_RADIUS * RENDER_RADIUS + 2) continue;
        const key = world.key(cx, cz);
        wanted.add(key);
        const dirty = world.dirty.has(key);
        if (!chunkMeshes.has(key) || dirty) {
          meshQueue.push({ key, dist });
        }
      }
    }
    for (const key of [...chunkMeshes.keys()]) {
      if (!wanted.has(key)) disposeChunkMesh(key);
    }
    meshQueue.sort((a, b) => a.dist - b.dist);
  }

  // Generate + mesh a radius of chunks around (x,z) with progress UI.
  async function pregenAndMesh(x, z, radius, label) {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    const list = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > radius * radius + 1) continue;
        list.push([pcx + dx, pcz + dz]);
      }
    }
    loadingEl.classList.remove('hidden');
    for (let i = 0; i < list.length; i++) {
      world.getChunk(list[i][0], list[i][1]);
      if (i % 6 === 5) {
        setProgress(0.1 + 0.55 * (i / list.length), label || 'Generating terrain…');
        await nextFrame();
      }
    }
    for (let i = 0; i < list.length; i++) {
      const key = world.key(list[i][0], list[i][1]);
      buildChunkMesh(key);
      world.dirty.delete(key);
      if (i % 5 === 4) {
        setProgress(0.65 + 0.35 * (i / list.length), 'Building meshes…');
        await nextFrame();
      }
    }
    setProgress(1, 'Ready');
    loadingEl.classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // Dimensions & portal travel
  // ---------------------------------------------------------------------------

  // Build a safe arrival platform + lit portal frame at (x,z) in the target dim.
  function buildArrival(dim, x, z) {
    // find a standing Y
    let fy = null;
    if (dim === DIM.NETHER) {
      for (let y = 70; y >= 14; y--) {
        const id = world.getBlock(x, y, z);
        const def = BLOCK_DEFS[id];
        if (!def || def.kind !== 'block' || def.hardness < 0) continue;
        const a1 = world.getBlock(x, y + 1, z);
        const a2 = world.getBlock(x, y + 2, z);
        if (a1 === BLOCK.AIR && a2 === BLOCK.AIR) { fy = y + 1; break; }
      }
      if (fy == null) fy = 40;
    } else {
      fy = world.surfaceY(x, z) + 1;
      if (fy < 3) fy = 40;
      // don't build the platform under water — rise above the surface
      let guard = 0;
      while (guard++ < 40) {
        const below = world.getBlock(x, fy - 1, z);
        const def = BLOCK_DEFS[below];
        if (def && def.kind === 'fluid') fy++;
        else break;
      }
    }

    const platformMat = dim === DIM.NETHER ? BLOCK.NETHER_BRICK : BLOCK.COBBLE;
    // platform 5×5 (covers frame base + standing area)
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 3; dz++) {
        world.setBlock(x + dx, fy - 1, z + dz, platformMat);
      }
    }
    // clear standing space
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        world.setBlock(x + dx, fy, z + dz, BLOCK.AIR);
        world.setBlock(x + dx, fy + 1, z + dz, BLOCK.AIR);
      }
    }

    // obsidian frame: interior 3 wide × 4 tall at z+2, portal pre-lit
    const fz = z + 2;
    // ring: bottom & top rows
    for (let dx = -1; dx <= 1; dx++) {
      world.setBlock(x + dx, fy - 1, fz, BLOCK.OBSIDIAN);
      world.setBlock(x + dx, fy + 4, fz, BLOCK.OBSIDIAN);
    }
    // ring: side pillars
    for (let dy = 0; dy <= 3; dy++) {
      world.setBlock(x - 2, fy + dy, fz, BLOCK.OBSIDIAN);
      world.setBlock(x + 2, fy + dy, fz, BLOCK.OBSIDIAN);
    }
    // interior curtain
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = 0; dy <= 3; dy++) {
        world.setBlock(x + dx, fy + dy, fz, BLOCK.PORTAL);
      }
    }

    return { x: x + 0.5, y: fy, z: z + 0.5 };
  }

  async function switchDimension(dim, opts = {}) {
    if (!world || world.dimension === dim) return;
    disposeAllMeshes();
    world.setDimension(dim);
    sky.setDimension(dim);
    weather.suspended = dim === DIM.NETHER;

    if (opts.pos) {
      // explicit destination (respawn) — no arrival construction
      player.setPosition(opts.pos.x, opts.pos.y, opts.pos.z);
      player.fallStart = null;
    } else {
      const px = Math.floor(player.pos.x);
      const pz = Math.floor(player.pos.z);
      const arrival = buildArrival(dim, px, pz);
      player.setPosition(arrival.x, arrival.y, arrival.z);
      player.fallStart = null;
    }
    player.vel.x = player.vel.y = player.vel.z = 0;

    const dest = { x: player.pos.x, z: player.pos.z };
    await pregenAndMesh(dest.x, dest.z, 4,
      dim === DIM.NETHER ? 'Entering the Nether…' : 'Returning to the Overworld…');

    mobs?.clearNear(player.pos, 24);
    world.scheduleSave();
    refreshQueue();
  }

  async function tryTravel() {
    if (travelCd > 0 || !world || !player || deathShown) return;
    travelCd = 4;
    const target = world.dimension === DIM.NETHER ? DIM.OVERWORLD : DIM.NETHER;
    sfx.portal();
    hud.toast(target === DIM.NETHER ? 'Entering the Nether…' : 'Returning to the Overworld…', 2000);
    await switchDimension(target);
    if (target === DIM.NETHER) hud.toast('Entered the Nether', 2400);
    else hud.toast('Returned to the Overworld', 2400);
  }

  // ---------------------------------------------------------------------------
  // World selection & start
  // ---------------------------------------------------------------------------
  function showWorldMenu() {
    gameStarted = false;
    deathShown = false;
    hud.hideDeath?.();
    overlayEl.style.display = 'none';
    loadingEl.classList.add('hidden');
    playBtn.textContent = 'CLICK TO PLAY';
    const meta = loadMeta();
    hud.showWorldSelect({
      worlds: meta.worlds,
      activeId: meta.activeId,
      onPlay: (id) => {
        selectWorld(id);
        const m = loadMeta();
        const w = m.worlds.find((x) => x.id === id);
        if (w) startWorld(w);
      },
      onCreate: (name, seed) => {
        const w = createWorld(name || 'New World', seed || '');
        startWorld(w);
      },
      onDelete: (id) => {
        deleteWorld(id);
        showWorldMenu();
      },
    });
  }

  async function startWorld(wMeta) {
    hud.hideWorldSelect();
    loadingEl.classList.remove('hidden');
    setProgress(0.05, 'Building world…');
    await nextFrame();

    // teardown previous
    disposeAllMeshes();
    mobs?.dispose();
    world?.saveEdits();

    world = new World(wMeta.seed, wMeta.id);
    sky.setDimension(DIM.OVERWORLD);
    weather.suspended = false;
    interaction.world = world;

    const spawn = findSpawn(world.gen);
    if (!player) player = new Player(world, camera);
    player.world = world;
    player.setPosition(spawn.x, spawn.y, spawn.z);
    player.spawn = { ...player.pos };
    player.respawn();
    player.yaw = 0;
    player.pitch = 0;

    mobs = new MobSystem(scene, world);
    interaction.mobs = mobs;

    await pregenAndMesh(spawn.x, spawn.z, 4, 'Generating terrain…');

    gameStarted = false;
    deathShown = false;
    travelCd = 0;
    hud.show();
    hud.updateVitals(player.health, player.maxHealth, player.air);
    refreshHotbar();
    overlayEl.style.display = 'flex';
    playBtn.textContent = 'CLICK TO PLAY';
    loadLabel.textContent = 'Ready';
  }

  // ---------------------------------------------------------------------------
  // Hotbar / inventory
  // ---------------------------------------------------------------------------
  const hotbar = [
    BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.COBBLE, BLOCK.SAND,
    BLOCK.LOG, BLOCK.PLANKS, BLOCK.LEAVES, BLOCK.FLINT_STEEL,
  ];
  const inv = {
    [BLOCK.GRASS]: 64, [BLOCK.DIRT]: 64, [BLOCK.STONE]: 64, [BLOCK.COBBLE]: 64,
    [BLOCK.SAND]: 64, [BLOCK.LOG]: 64, [BLOCK.PLANKS]: 64, [BLOCK.LEAVES]: 64,
    [BLOCK.GLASS]: 32, [BLOCK.BRICK]: 32, [BLOCK.SANDSTONE]: 32, [BLOCK.GRAVEL]: 32,
    [BLOCK.SNOW]: 32, [BLOCK.OBSIDIAN]: 32, [BLOCK.COAL_ORE]: 16,
    [BLOCK.IRON_ORE]: 16, [BLOCK.GOLD_ORE]: 8, [BLOCK.STONE_BRICK]: 16,
    [BLOCK.MOSSY]: 16, [BLOCK.CACTUS]: 16, [BLOCK.FLINT_STEEL]: 1,
    [BLOCK.NETHER_BRICK]: 32, [BLOCK.GLOWSTONE]: 16, [BLOCK.NETHERRACK]: 64,
  };
  let activeSlot = 0;

  const interaction = new Interaction(THREE, {
    scene, world, camera, input, hud, sfx, particles, maps,
  });

  // underwater overlay
  const waterOverlay = document.createElement('div');
  waterOverlay.style.cssText =
    'position:absolute;inset:0;pointer-events:none;z-index:6;' +
    'background:radial-gradient(ellipse at center, rgba(24,90,150,0.28), rgba(10,40,80,0.5));' +
    'display:none;';
  document.getElementById('hud').appendChild(waterOverlay);

  function refreshHotbar() {
    hud.updateHotbar(hotbar, inv);
    hud.setActiveSlot(activeSlot);
    const id = hotbar[activeSlot];
    interaction.setHeldBlock(id ?? null);
  }
  function showHeldName() {
    const id = hotbar[activeSlot];
    if (id != null) hud.showItemName(BLOCK_DEFS[id].name);
  }

  hud.onSlotClick = (i) => { activeSlot = i; refreshHotbar(); showHeldName(); };
  hud.onInvAssign = (slot, itemId) => {
    hotbar[slot] = itemId;
    refreshHotbar();
    hud.toast(`Bound ${BLOCK_DEFS[itemId].name} to slot ${slot + 1}`);
  };

  input.onNumberKey = (i) => {
    if (hud.invOpen) return;
    activeSlot = i;
    refreshHotbar();
    showHeldName();
  };

  input.onDebugKey = () => {
    hud.toggleDebug(debugText());
  };

  input.onInventoryKey = () => {
    if (!gameStarted || !input.locked) return;
    const open = hud.toggleInventory(hotbar, inv);
    if (open) input.exitLock();
    else input.requestLock();
  };

  // Esc closes the inventory (browser Esc only exits pointer lock)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hud.invOpen) {
      hud.closeInventory();
      if (gameStarted) input.requestLock();
    }
  });

  input.onLockChange = (locked) => {
    if (locked) {
      overlayEl.style.display = 'none';
      hud.closeInventory();
    } else {
      // Esc pressed — pause menu unless inventory is open or player is dead
      if (!hud.invOpen && gameStarted && !player?.dead) {
        overlayEl.style.display = 'flex';
        playBtn.textContent = 'CLICK TO RESUME';
      }
    }
  };

  playBtn.addEventListener('click', () => {
    if (!world) return;
    sfx.ensure();
    gameStarted = true;
    input.requestLock();
    hud.show();
    refreshHotbar();
    showHeldName();
  });

  // title screen button (save & exit to world list)
  const titleBtn = document.createElement('button');
  titleBtn.id = 'title-btn';
  titleBtn.textContent = 'TITLE SCREEN';
  titleBtn.style.cssText =
    'display:block;margin:14px auto 0;font-size:12px;letter-spacing:2px;' +
    'padding:8px 22px;background:transparent;color:#8b98a5;' +
    'border:1px solid #3a4552;border-radius:6px;cursor:pointer;';
  titleBtn.addEventListener('click', () => {
    world?.saveEdits();
    showWorldMenu();
  });
  document.querySelector('.overlay-card').appendChild(titleBtn);

  // ---------------------------------------------------------------------------
  // Interaction callbacks
  // ---------------------------------------------------------------------------
  interaction.onMineComplete = (id, x, y, z) => {
    const def = BLOCK_DEFS[id];
    if (!def) return;
    world.setBlock(x, y, z, BLOCK.AIR);
    remeshAt(x, z);
    particles.burst(x, y, z, id, def.kind === 'plant' ? 6 : 14);
    sfx.breakBlock(def.sound || 'stone');
    const drop = def.drop;
    if (drop != null && drop !== BLOCK.AIR) {
      inv[drop] = (inv[drop] || 0) + 1;
      refreshHotbar();
      if (hotbar[activeSlot] === drop) hud.showItemName(BLOCK_DEFS[drop].name);
      else hud.toast(`+1 ${BLOCK_DEFS[drop].name}`);
      sfx.pickup();
    }
  };

  interaction.onPlace = (x, y, z) => {
    const id = hotbar[activeSlot];
    if (id == null) return false;
    const def = BLOCK_DEFS[id];
    if (!def) return false;
    if (!placeRule(id)) return false;
    if ((inv[id] || 0) <= 0) {
      hud.toast(`No ${def.name} left — mine some more`);
      sfx.deny();
      return false;
    }
    // plants need soil below
    if (def.kind === 'plant') {
      const below = world.getBlock(x, y - 1, z);
      if (below !== BLOCK.GRASS && below !== BLOCK.DIRT &&
          below !== BLOCK.SNOW && below !== BLOCK.SAND) {
        sfx.deny();
        return false;
      }
    }
    // don't place solid blocks inside the player
    if ((def.kind === 'solid' || def.kind === 'cutout') &&
        interaction.wouldIntersectPlayer(x, y, z, player)) {
      sfx.deny();
      return false;
    }
    if (world.setBlock(x, y, z, id)) {
      inv[id] -= 1;
      refreshHotbar();
      remeshAt(x, z);
      sfx.place(def.sound || 'stone');
      return true;
    }
    return false;
  };

  interaction.onIgnite = () => {
    hud.toast('Portal opened!', 2200);
  };

  // footstep material
  input.stateWithCallbacks = () => {
    const st = input.state();
    st.onJump = () => sfx.jump();
    st.onStep = (sprint) => {
      const below = world.getBlock(
        Math.floor(player.pos.x),
        Math.floor(player.pos.y - 0.25),
        Math.floor(player.pos.z)
      );
      const def = BLOCK_DEFS[below];
      sfx.step(def?.sound || 'dirt', sprint);
    };
    st.onFlyToggle = (flying) => hud.toast(flying ? 'Flight enabled' : 'Flight disabled');
    st.onFallDamage = () => sfx.hurt();
    return st;
  };

  let wasInWater = false;

  // ---------------------------------------------------------------------------
  // Debug text
  // ---------------------------------------------------------------------------
  let fps = 0;
  let fpsFrames = 0;
  let fpsTime = 0;
  function debugText() {
    const p = player.pos;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    let facing = 'south';
    if (Math.abs(dir.x) > Math.abs(dir.z)) facing = dir.x > 0 ? 'east' : 'west';
    else facing = dir.z > 0 ? 'south' : 'north';
    const tod = sky.time < 0.25 ? 'morning' : sky.time < 0.4 ? 'afternoon'
      : sky.time < 0.55 ? 'evening' : 'night';
    const dimName = world.dimension === DIM.NETHER ? 'nether' : 'overworld';
    return [
      `TerraForge  ${fps.toFixed(0)} fps`,
      `XYZ  ${p.x.toFixed(2)} / ${p.y.toFixed(2)} / ${p.z.toFixed(2)}`,
      `Chunk  ${Math.floor(p.x / CHUNK_SIZE)}, ${Math.floor(p.z / CHUNK_SIZE)}`,
      `Dim  ${dimName}   Weather  ${weather.state}`,
      `Facing  ${facing}`,
      `Biome  ${world.gen.biomeAt(Math.floor(p.x), Math.floor(p.z))}`,
      `Time  ${tod} (${(sky.time * 24 | 0)}h)`,
      `HP  ${player.health}/${player.maxHealth}   Air  ${player.air.toFixed(1)}`,
      `Meshes  ${chunkMeshes.size}  Tris  ${renderer.info.render.triangles}`,
      `Mode  ${player.flying ? 'fly' : player.inWater ? 'swim' : 'walk'}`,
    ].join('\n');
  }

  // ---------------------------------------------------------------------------
  // Death & respawn
  // ---------------------------------------------------------------------------
  async function respawnPlayer() {
    if (world.dimension !== DIM.NETHER) {
      player.setPosition(player.spawn.x, player.spawn.y, player.spawn.z);
      player.respawn();
    } else {
      // respawn in the overworld at the world spawn
      await switchDimension(DIM.OVERWORLD, {
        pos: { x: player.spawn.x, y: player.spawn.y, z: player.spawn.z },
      });
      player.setPosition(player.spawn.x, player.spawn.y, player.spawn.z);
      player.respawn();
    }
    deathShown = false;
    hud.hideDeath();
    world.scheduleSave();
    // show the resume overlay as a fallback; it hides again if the lock engages
    overlayEl.style.display = 'flex';
    playBtn.textContent = 'CLICK TO RESUME';
    input.requestLock();
  }

  function checkDeath() {
    if (player.dead && !deathShown) {
      deathShown = true;
      const reason = player.lastCause || 'died';
      hud.showDeath(reason, () => { respawnPlayer(); }, () => {
        deathShown = false;
        hud.hideDeath();
        world?.saveEdits();
        showWorldMenu();
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Game loop
  // ---------------------------------------------------------------------------
  const clock = new THREE.Clock();
  let lookDir = new THREE.Vector3(0, 0, -1);
  let queueTimer = 0;

  function animate() {
    requestAnimationFrame(animate);
    let dt = clock.getDelta();
    if (dt > 0.05) dt = 0.05;
    renderer.info.reset();

    // fps
    fpsFrames++;
    fpsTime += dt;
    if (fpsTime >= 0.5) {
      fps = fpsFrames / fpsTime;
      fpsFrames = 0;
      fpsTime = 0;
      if (hud.debugVisible) hud.setDebug(debugText());
    }

    const active = gameStarted && input.locked && !hud.invOpen && world && player;

    // mouse look
    if (input.locked) {
      const { dx, dy, wheel } = input.consumeMouse();
      if (active) {
        player.yaw -= dx * input.sensitivity;
        player.pitch -= dy * input.sensitivity;
        const lim = Math.PI / 2 - 0.001;
        player.pitch = Math.max(-lim, Math.min(lim, player.pitch));
        if (wheel !== 0) {
          activeSlot = ((activeSlot + wheel) % 9 + 9) % 9;
          refreshHotbar();
          showHeldName();
        }
      }
    } else {
      input.consumeMouse();
    }

    // player
    if (active) {
      player.update(dt, input.stateWithCallbacks());
      input.consumePressed();
    } else {
      input.consumePressed();
      if (player) {
        camera.position.set(player.pos.x, player.eyeY, player.pos.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;
      }
    }

    if (world && player) {
      // look direction for interaction
      camera.getWorldDirection(lookDir);

      // interaction (gated: only while actually playing)
      if (gameStarted && !hud.invOpen && !player.dead) {
        interaction.update(dt, lookDir);
      } else {
        // drain queued click edges so nothing fires on resume
        input.consumeMouseButton(0);
        input.consumeMouseButton(2);
      }

      // sky / time / fog
      sky.update(dt, camera.position, player.headInWater);
      const dayF = sky.dayFactor;
      const dimF = world.dimension === DIM.NETHER ? 0.35 : 1;
      terrainMat.envMapIntensity = (0.15 + 0.55 * dayF) * dimF;
      waterMat.envMapIntensity = (0.2 + 0.85 * dayF) * dimF;
      glowMat.envMapIntensity = 0.1 * dimF;
      waterOverlay.style.display = player.headInWater ? 'block' : 'none';

      // splash on entering water
      if (player.inWater && !wasInWater) sfx.splash();
      wasInWater = player.inWater;

      // weather (overworld only — suspended inside the Nether)
      const biome = world.gen.biomeAt(Math.floor(player.pos.x), Math.floor(player.pos.z));
      weather.setSnow(biome === 'snowy tundra' || biome === 'snowy peaks');
      weather.update(dt, camera.position, player.yaw, sfx, sky);

      // mobs
      if (mobs && active && !player.dead) {
        mobs.update(dt, player.pos, sky.dayFactor,
          (dmg) => {
            if (player.damage(dmg, 'was slain by a Zombie')) {
              sfx.hurt();
            }
          },
          (vol) => sfx.zombie(vol));
      }

      // vitals HUD
      hud.updateVitals(player.health, player.maxHealth, player.air);

      // death
      checkDeath();

      // portal travel check
      travelCd = Math.max(0, travelCd - dt);
      portalCheckT -= dt;
      if (portalCheckT <= 0 && travelCd <= 0 && gameStarted && !player.dead) {
        portalCheckT = 0.4;
        const bx = Math.floor(player.pos.x);
        const bz = Math.floor(player.pos.z);
        const feet = world.getBlock(bx, Math.floor(player.pos.y + 0.1), bz);
        const eye = world.getBlock(bx, Math.floor(player.eyeY), bz);
        if ((feet === BLOCK.PORTAL || eye === BLOCK.PORTAL) && !hud.invOpen) {
          tryTravel().catch((e) => console.error('travel failed', e));
        }
      }

      // particles
      particles.update(dt);

      // chunk streaming
      queueTimer += dt;
      if (queueTimer > 0.3) {
        queueTimer = 0;
        refreshQueue();
      }
      const t0 = performance.now();
      while (meshQueue.length && performance.now() - t0 < 7) {
        const item = meshQueue.shift();
        if (world.dirty.has(item.key)) world.dirty.delete(item.key);
        buildChunkMesh(item.key);
      }
    }

    composer.render();
  }

  // save on leave
  window.addEventListener('beforeunload', () => {
    world?.saveEdits();
  });

  refreshHotbar();
  animate();
  showWorldMenu();
}

boot().catch((err) => {
  console.error(err);
  loadLabel.textContent = `Error: ${err.message}`;
  loadLabel.style.color = '#ff7a7a';
});

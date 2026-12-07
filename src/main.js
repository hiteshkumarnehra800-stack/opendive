// TerraForge — main game bootstrap and loop.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import { BLOCK, BLOCK_DEFS, isPlant, placeRule } from './core/blocks.js';
import { Input } from './core/input.js';
import { World, CHUNK_SIZE, CHUNK_HEIGHT } from './world/world.js';
import { SEA_LEVEL, findSpawn } from './world/generator.js';
import { buildChunkGeometry } from './world/mesher.js';
import { buildAtlases } from './gfx/textures.js';
import { createTerrainMaterial, createWaterMaterial, createEnvironment, sharedUniforms } from './gfx/materials.js';
import { SkySystem } from './gfx/sky.js';
import { Player } from './entities/player.js';
import { Particles } from './entities/particles.js';
import { Interaction } from './systems/interaction.js';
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
  setProgress(0.35, 'Building world…');
  await nextFrame();

  // --- world ---
  const seed = pickSeed();
  const world = new World(seed);

  // spawn
  const spawn = findSpawn(world.gen);
  const player = new Player(world, camera);
  player.setPosition(spawn.x, spawn.y, spawn.z);
  player.spawn = { ...player.pos };

  // --- materials / sky ---
  const terrainMat = createTerrainMaterial(THREE, maps);
  const waterMat = createWaterMaterial(THREE, maps);
  const sky = new SkySystem(THREE, scene, renderer);
  scene.environment = createEnvironment(THREE, renderer);

  // --- chunk meshes ---
  const chunkMeshes = new Map(); // key -> { solid?, water? }
  const meshQueue = [];

  function disposeChunkMesh(key) {
    const entry = chunkMeshes.get(key);
    if (!entry) return;
    for (const m of [entry.solid, entry.water]) {
      if (m) {
        scene.remove(m);
        m.geometry.dispose();
      }
    }
    chunkMeshes.delete(key);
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
      // drop from pending queue to avoid duplicate work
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
      for (const m of [old.solid, old.water]) {
        if (m) { scene.remove(m); m.geometry.dispose(); }
      }
    }
    const { solid, water } = buildChunkGeometry(world, cx, cz, THREE);
    const entry = {};
    if (solid) {
      const mesh = new THREE.Mesh(solid, terrainMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      entry.solid = mesh;
    }
    if (water) {
      const mesh = new THREE.Mesh(water, waterMat);
      mesh.receiveShadow = false;
      mesh.castShadow = false;
      mesh.renderOrder = 10;
      scene.add(mesh);
      entry.water = mesh;
    }
    chunkMeshes.set(key, entry);
  }

  function refreshQueue() {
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
    // dirty flags are cleared when a chunk mesh is actually rebuilt
    // remove far meshes
    for (const key of [...chunkMeshes.keys()]) {
      if (!wanted.has(key)) disposeChunkMesh(key);
    }
    meshQueue.sort((a, b) => a.dist - b.dist);
  }

  // --- pre-generate spawn area with progress ---
  const preRadius = 4;
  const pcx = Math.floor(spawn.x / CHUNK_SIZE);
  const pcz = Math.floor(spawn.z / CHUNK_SIZE);
  const preList = [];
  for (let dz = -preRadius; dz <= preRadius; dz++) {
    for (let dx = -preRadius; dx <= preRadius; dx++) {
      if (dx * dx + dz * dz > preRadius * preRadius + 1) continue;
      preList.push([pcx + dx, pcz + dz]);
    }
  }
  for (let i = 0; i < preList.length; i++) {
    world.getChunk(preList[i][0], preList[i][1]);
    if (i % 6 === 5) {
      setProgress(0.35 + 0.4 * (i / preList.length), 'Generating terrain…');
      await nextFrame();
    }
  }

  // pre-mesh a few
  for (let i = 0; i < preList.length; i++) {
    buildChunkMesh(world.key(preList[i][0], preList[i][1]));
    if (i % 5 === 4) {
      setProgress(0.75 + 0.22 * (i / preList.length), 'Building meshes…');
      await nextFrame();
    }
  }

  setProgress(1, 'Ready');
  await nextFrame();
  loadingEl.classList.add('hidden');
  overlayEl.style.display = 'flex';

  // --- UI / input ---
  const hud = new HUD({ icons: maps.icons });
  const input = new Input(canvas);
  const sfx = new Sfx();
  const particles = new Particles(THREE, scene, maps.tileAvg);

  const hotbar = [
    BLOCK.GRASS, BLOCK.DIRT, BLOCK.STONE, BLOCK.COBBLE, BLOCK.SAND,
    BLOCK.LOG, BLOCK.PLANKS, BLOCK.LEAVES, BLOCK.GLASS,
  ];
  const inv = {
    [BLOCK.GRASS]: 64, [BLOCK.DIRT]: 64, [BLOCK.STONE]: 64, [BLOCK.COBBLE]: 64,
    [BLOCK.SAND]: 64, [BLOCK.LOG]: 64, [BLOCK.PLANKS]: 64, [BLOCK.LEAVES]: 64,
    [BLOCK.GLASS]: 32, [BLOCK.BRICK]: 32, [BLOCK.SANDSTONE]: 32, [BLOCK.GRAVEL]: 32,
    [BLOCK.SNOW]: 32, [BLOCK.OBSIDIAN]: 16, [BLOCK.COAL_ORE]: 16,
    [BLOCK.IRON_ORE]: 16, [BLOCK.GOLD_ORE]: 8, [BLOCK.STONE_BRICK]: 16,
    [BLOCK.MOSSY]: 16, [BLOCK.CACTUS]: 16,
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
      // Esc pressed — pause menu unless inventory is open
      if (!hud.invOpen && gameStarted) {
        overlayEl.style.display = 'flex';
        playBtn.textContent = 'CLICK TO RESUME';
      }
    }
  };

  playBtn.addEventListener('click', () => {
    sfx.ensure();
    gameStarted = true;
    input.requestLock();
    hud.show();
    refreshHotbar();
    showHeldName();
  });

  // new world button
  const newWorldBtn = document.createElement('button');
  newWorldBtn.id = 'new-world-btn';
  newWorldBtn.textContent = 'NEW WORLD';
  newWorldBtn.style.cssText =
    'display:block;margin:14px auto 0;font-size:12px;letter-spacing:2px;' +
    'padding:8px 22px;background:transparent;color:#8b98a5;' +
    'border:1px solid #3a4552;border-radius:6px;cursor:pointer;';
  newWorldBtn.addEventListener('click', () => {
    try { localStorage.removeItem('terraforge_world_v1'); } catch { /* */ }
    location.reload();
  });
  document.querySelector('.overlay-card').appendChild(newWorldBtn);

  // --- interaction callbacks ---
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
    return st;
  };

  let wasInWater = false;

  // --- debug text ---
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
    return [
      `TerraForge  ${fps.toFixed(0)} fps`,
      `XYZ  ${p.x.toFixed(2)} / ${p.y.toFixed(2)} / ${p.z.toFixed(2)}`,
      `Chunk  ${Math.floor(p.x / CHUNK_SIZE)}, ${Math.floor(p.z / CHUNK_SIZE)}`,
      `Facing  ${facing}`,
      `Biome  ${world.gen.biomeAt(Math.floor(p.x), Math.floor(p.z))}`,
      `Time  ${tod} (${(sky.time * 24 | 0)}h)`,
      `Meshes  ${chunkMeshes.size}  Tris  ${renderer.info.render.triangles}`,
      `Mode  ${player.flying ? 'fly' : player.inWater ? 'swim' : 'walk'}`,
    ].join('\n');
  }

  // --- chunk streaming during play ---
  let queueTimer = 0;

  // ---------------------------------------------------------------------------
  // Game loop
  // ---------------------------------------------------------------------------
  let gameStarted = false;
  const clock = new THREE.Clock();
  let lookDir = new THREE.Vector3(0, 0, -1);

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

    const active = gameStarted && input.locked && !hud.invOpen;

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
      // keep camera aligned even when paused
      camera.position.set(player.pos.x, player.eyeY, player.pos.z);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;
    }

    // look direction for interaction
    camera.getWorldDirection(lookDir);

    // interaction
    interaction.update(dt, lookDir);

    // sky / time / fog
    sky.update(dt, camera.position, player.headInWater);
    // dim environment reflections at night (env map itself is a static day probe)
    const dayF = sky.dayFactor;
    terrainMat.envMapIntensity = 0.15 + 0.55 * dayF;
    waterMat.envMapIntensity = 0.2 + 0.85 * dayF;
    waterOverlay.style.display = player.headInWater ? 'block' : 'none';

    // splash on entering water
    if (player.inWater && !wasInWater) sfx.splash();
    wasInWater = player.inWater;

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

    composer.render();
  }

  refreshHotbar();
  animate();
}

function pickSeed() {
  try {
    const raw = localStorage.getItem('terraforge_world_v1');
    if (raw) {
      const data = JSON.parse(raw);
      if (typeof data.seed === 'number') return data.seed;
    }
  } catch { /* */ }
  return (Math.random() * 0x7fffffff) | 0;
}

boot().catch((err) => {
  console.error(err);
  loadLabel.textContent = `Error: ${err.message}`;
  loadLabel.style.color = '#ff7a7a';
});

// Mobs: blocky zombies that spawn at night, chase the player, and attack.
// They use gravity + step-up physics against the voxel world.

import * as THREE from 'three';
import { BLOCK, BLOCK_DEFS } from '../core/blocks.js';
import { CHUNK_SIZE } from '../world/generator.js';

const MAX_ZOMBIES = 10;
const W = 0.6, H = 1.9;
const SPEED = 1.9;
const AGGRO = 16;
const ATTACK_RANGE = 1.55;
const ATTACK_COOLDOWN = 1.1;
const SPAWN_INTERVAL = 4;
const HEALTH = 10;

// ---- procedural zombie texture (128x128 per face layout) ----
function buildZombieTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3e5f8a'; // shirt
  ctx.fillRect(0, 0, size, size);
  // mottled shading
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, y, 3 + Math.random() * 6, 3 + Math.random() * 6);
  }
  // head strip (top rows = face)
  ctx.fillStyle = '#4a8f3f';
  ctx.fillRect(0, 0, size, 32);
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(Math.random() * size, Math.random() * 32, 4, 4);
  }
  // eyes + mouth
  ctx.fillStyle = '#101018';
  ctx.fillRect(30, 12, 14, 8);
  ctx.fillRect(84, 12, 14, 8);
  ctx.fillStyle = '#6fdc6f';
  ctx.fillRect(33, 14, 8, 4);
  ctx.fillRect(87, 14, 8, 4);
  ctx.fillStyle = '#182018';
  ctx.fillRect(44, 24, 40, 5);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let zombieMat = null;
function getZombieMaterial() {
  if (!zombieMat) {
    zombieMat = new THREE.MeshLambertMaterial({ map: buildZombieTexture() });
  }
  return zombieMat;
}

class Zombie {
  constructor(x, y, z) {
    this.pos = new THREE.Vector3(x, y, z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.onGround = false;
    this.health = HEALTH;
    this.attackCd = 0;
    this.hurtT = 0;
    this.wanderT = 0;
    this.dead = false;
    this.groanT = 3 + Math.random() * 6;
    this.mesh = buildZombieMesh();
  }

  update(dt, world, target, onAttack, onGroan) {
    if (this.dead) return;
    this.attackCd -= dt;
    this.hurtT = Math.max(0, this.hurtT - dt);

    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const distSq = dx * dx + dz * dz;
    const dist = Math.sqrt(distSq);

    // occasional groans
    this.groanT -= dt;
    if (this.groanT <= 0) {
      this.groanT = 5 + Math.random() * 9;
      if (dist < 26) onGroan?.(Math.max(0.25, 1 - dist / 26));
    }

    let chase = dist < AGGRO;
    let moveX = 0, moveZ = 0;

    if (chase) {
      const inv = dist > 0.001 ? 1 / dist : 0;
      moveX = dx * inv;
      moveZ = dz * inv;
      this.yaw = Math.atan2(moveX, moveZ);

      // attack
      if (dist < ATTACK_RANGE && Math.abs(target.y - this.pos.y) < 1.6) {
        if (this.attackCd <= 0) {
          this.attackCd = ATTACK_COOLDOWN;
          this.swingT = 0.3;
          if (onAttack) onAttack(this);
        }
      }
    } else {
      // wander
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = 1.5 + Math.random() * 2.5;
        this.wanderYaw = Math.random() * Math.PI * 2;
      }
      moveX = Math.sin(this.wanderYaw || 0) * 0.45;
      moveZ = Math.cos(this.wanderYaw || 0) * 0.45;
      this.yaw = Math.atan2(moveX, moveZ);
    }

    // physics
    const half = W / 2;
    const stepSpeed = chase ? SPEED : SPEED * 0.5;

    // horizontal
    const nx = this.pos.x + moveX * stepSpeed * dt;
    if (this._open(world, nx, this.pos.y, this.pos.z, half)) {
      this.pos.x = nx;
    } else if (this.onGround && this._open(world, nx, this.pos.y + 1.05, this.pos.z, half) &&
               !this._solid(world, nx, this.pos.y + 1.9, this.pos.z, half)) {
      // step up a block
      this.pos.x = nx;
      this.pos.y += 1.0;
    } else {
      this.wanderT = 0;
    }

    const nz = this.pos.z + moveZ * stepSpeed * dt;
    if (this._open(world, this.pos.x, this.pos.y, nz, half)) {
      this.pos.z = nz;
    } else if (this.onGround && this._open(world, this.pos.x, this.pos.y + 1.05, nz, half) &&
               !this._solid(world, this.pos.x, this.pos.y + 1.9, nz, half)) {
      this.pos.z = nz;
      this.pos.y += 1.0;
    } else {
      this.wanderT = 0;
    }

    // knockback impulses (decaying)
    if (this.kbX || this.kbZ) {
      const kx = this.pos.x + (this.kbX || 0) * dt;
      if (this._open(world, kx, this.pos.y, this.pos.z, half)) this.pos.x = kx;
      const kz = this.pos.z + (this.kbZ || 0) * dt;
      if (this._open(world, this.pos.x, this.pos.y, kz, half)) this.pos.z = kz;
      const damp = Math.max(0, 1 - dt * 5);
      this.kbX *= damp;
      this.kbZ *= damp;
      if (Math.abs(this.kbX) < 0.05) this.kbX = 0;
      if (Math.abs(this.kbZ) < 0.05) this.kbZ = 0;
    }

    // gravity
    this.vel.y -= 28 * dt;
    if (this.vel.y < -30) this.vel.y = -30;
    const ny = this.pos.y + this.vel.y * dt;
    if (this.vel.y <= 0) {
      if (this._solid(world, this.pos.x, ny, this.pos.z, half)) {
        // land
        const blockY = Math.floor(ny);
        this.pos.y = blockY + 1;
        this.vel.y = 0;
        this.onGround = true;
      } else {
        this.pos.y = ny;
        this.onGround = false;
      }
    } else {
      if (this._solid(world, this.pos.x, ny + H, this.pos.z, half)) {
        this.vel.y = 0;
      } else {
        this.pos.y = ny;
      }
    }

    // void guard
    if (this.pos.y < -8) this.dead = true;

    // animate mesh
    this.mesh.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.mesh.rotation.y = this.yaw;
    const walking = (moveX || moveZ) && this.onGround;
    const t = performance.now() * 0.001;
    const swing = walking ? Math.sin(t * 8) * 0.55 : 0;
    // arms (both reach forward like a zombie)
    const arms = this.mesh.userData.arms;
    if (arms) {
      const atk = this.swingT > 0 ? -1.2 : -1.35;
      this.swingT = Math.max(0, (this.swingT || 0) - dt);
      arms[0].rotation.x = atk + swing * 0.15;
      arms[1].rotation.x = atk - swing * 0.15;
    }
    const legs = this.mesh.userData.legs;
    if (legs) {
      legs[0].rotation.x = swing;
      legs[1].rotation.x = -swing;
    }
    // hurt flash
    const flash = this.hurtT > 0;
    this.mesh.traverse((o) => {
      if (o.isMesh && o.material && o.material.emissive) {
        o.material.emissive.setRGB(flash ? 0.6 : 0, 0, 0);
      }
    });
  }

  damage(n, knockback) {
    this.health -= n;
    this.hurtT = 0.25;
    if (knockback) {
      this.vel.y = Math.max(this.vel.y, 5.5);
      this.kbX = (this.kbX || 0) + knockback.x;
      this.kbZ = (this.kbZ || 0) + knockback.z;
    }
    if (this.health <= 0) this.dead = true;
  }

  _open(world, x, y, z, half) {
    // feet + torso must not intersect solid blocks
    return !this._solid(world, x, y + 0.1, z, half) &&
           !this._solid(world, x, y + 1.0, z, half);
  }

  _solid(world, x, y, z, half) {
    const x0 = Math.floor(x - half), x1 = Math.floor(x + half);
    const z0 = Math.floor(z - half), z1 = Math.floor(z + half);
    const y0 = Math.floor(y);
    for (let by = y0; by <= y0 + 1; by++) {
      for (let bx = x0; bx <= x1; bx++) {
        for (let bz = z0; bz <= z1; bz++) {
          const id = world.getBlock(bx, by, bz);
          if (id === BLOCK.AIR || id === BLOCK.WATER || id === BLOCK.LAVA ||
              id === BLOCK.PORTAL || id === BLOCK.TALLGRASS ||
              id === BLOCK.POPPY || id === BLOCK.DANDELION ||
              id === BLOCK.DEAD_BUSH || id === BLOCK.NETHER_WART) continue;
          const def = BLOCK_DEFS[id];
          if (def && def.kind !== 'plant' && def.kind !== 'fluid' && def.kind !== 'portal') {
            return true;
          }
        }
      }
    }
    return false;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.mesh.traverse((o) => {
      if (o.isMesh) o.geometry.dispose();
    });
    this.mesh.userData.material?.dispose();
  }
}

function buildZombieMesh() {
  // clone the shared material so hurt-flashes affect only this zombie
  const mat = getZombieMaterial().clone();
  const g = new THREE.Group();
  g.userData.material = mat;

  const part = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  part(0.5, 0.5, 0.5, 0, 1.65, 0);            // head
  part(0.5, 0.7, 0.28, 0, 1.05, 0);           // torso
  const armL = part(0.18, 0.65, 0.18, -0.34, 1.28, 0.0);
  const armR = part(0.18, 0.65, 0.18, 0.34, 1.28, 0.0);
  // pivot arms at the shoulder: shift geometry down
  armL.geometry.translate(0, -0.28, 0);
  armL.position.y = 1.36;
  armR.geometry.translate(0, -0.28, 0);
  armR.position.y = 1.36;
  const legL = part(0.2, 0.7, 0.2, -0.13, 0.7, 0);
  const legR = part(0.2, 0.7, 0.2, 0.13, 0.7, 0);
  legL.geometry.translate(0, -0.3, 0);
  legL.position.y = 0.72;
  legR.geometry.translate(0, -0.3, 0);
  legR.position.y = 0.72;

  g.userData.arms = [armL, armR];
  g.userData.legs = [legL, legR];
  return g;
}

export class MobSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.zombies = [];
    this.spawnT = SPAWN_INTERVAL;
    this.enabled = true;
  }

  /** Night spawn logic; called every frame with the player pos. */
  update(dt, playerPos, dayFactor, onPlayerHit, onGroan) {
    if (!this.enabled) return;

    // despawn far-away / dead
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const m = this.zombies[i];
      if (m.dead ||
          Math.abs(m.pos.x - playerPos.x) > 64 ||
          Math.abs(m.pos.z - playerPos.z) > 64) {
        m.dispose(this.scene);
        this.zombies.splice(i, 1);
      }
    }

    // only spawn at night (or in the nether)
    const night = dayFactor < 0.25;
    const nether = this.world.dimension === 'nether';
    if ((night || nether) && this.zombies.length < MAX_ZOMBIES) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = SPAWN_INTERVAL + Math.random() * 4;
        this._trySpawn(playerPos, night && !nether);
      }
    }

    for (const m of this.zombies) {
      m.update(dt, this.world, playerPos, () => {
        if (onPlayerHit) onPlayerHit(2); // 1 heart of contact damage
      }, onGroan);
    }
  }

  _trySpawn(playerPos, mustBeDark) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 24 + Math.random() * 20;
    const x = Math.floor(playerPos.x + Math.cos(angle) * dist);
    const z = Math.floor(playerPos.z + Math.sin(angle) * dist);

    const y = this.world.surfaceY(x, z);
    if (y <= 0) return;

    // nether: never spawn on the bedrock roof — stay in the habitable band
    if (this.world.dimension === 'nether') {
      if (y > 70 || y < 14) return;
    }
    // need two blocks of headroom
    const above1 = this.world.getBlock(x, y + 1, z);
    const above2 = this.world.getBlock(x, y + 2, z);
    const solidAbove = (id) => {
      const d = BLOCK_DEFS[id];
      return d && d.kind === 'block';
    };
    if (solidAbove(above1) || solidAbove(above2)) return;

    // darkness check (overworld): sky visible & night
    if (mustBeDark) {
      let sky = true;
      for (let yy = y + 2; yy < 96; yy++) {
        const id = this.world.getBlock(x, yy, z);
        if (id !== BLOCK.AIR && id !== BLOCK.WATER && id !== BLOCK.TALLGRASS &&
            id !== BLOCK.POPPY && id !== BLOCK.DANDELION) {
          sky = false;
          break;
        }
      }
      if (!sky) return;
    }

    // ground must be solid
    const ground = this.world.getBlock(x, y, z);
    const def = BLOCK_DEFS[ground];
    if (!def || def.kind !== 'block' || def.hardness < 0) return;

    const z0 = new Zombie(x + 0.5, y + 1, z + 0.5);
    this.scene.add(z0.mesh);
    this.zombies.push(z0);
  }

  /** Melee attack from the player: hits the nearest zombie in front (maxDist). */
  attackFrom(camera, damage = 3, maxDist = 3.4) {
    const origin = camera.position.clone();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    let best = null;
    let bestDist = maxDist;
    for (const m of this.zombies) {
      if (m.dead) continue;
      const c = m.pos.clone().add(new THREE.Vector3(0, 1.1, 0));
      const to = c.sub(origin);
      const d = to.length();
      if (d > bestDist) continue;
      if (to.normalize().dot(dir) < 0.55) continue; // must be roughly in front
      best = m;
      bestDist = d;
    }
    if (best) {
      const kb = new THREE.Vector3(
        best.pos.x - camera.position.x, 0,
        best.pos.z - camera.position.z
      ).normalize().multiplyScalar(5);
      best.damage(damage, kb);
      if (best.dead) {
        // poof particles
        return { killed: true, pos: best.pos.clone() };
      }
      return { killed: false, pos: best.pos.clone() };
    }
    return null;
  }

  /** Push zombies out of a player teleport. */
  clearNear(pos, radius = 6) {
    for (const m of this.zombies) {
      if (m.pos.distanceTo(pos) < radius) m.dead = true;
    }
  }

  dispose() {
    for (const m of this.zombies) m.dispose(this.scene);
    this.zombies.length = 0;
  }
}

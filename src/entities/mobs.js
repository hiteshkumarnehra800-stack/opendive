// Mob system: spawning, AI archetypes, projectiles, boss fights.
// Every mob from the registry behaves according to its `behavior` field:
//   flee | wander | fly | swim | neutral | spider | drowned | enderman |
//   puffer | llama | hostile | ranged | flier | creeper | creaking |
//   splitter | stationary | guardian | evoker | warden | phantom |
//   dragon | wither

import * as THREE from 'three';
import { BLOCK, BLOCK_DEFS } from '../core/blocks.js';
import { MOB_LIST, getMob } from './mobTypes.js';
import { buildMobMesh } from './mobModels.js';

const TOTAL_CAP = 44;
const DESPAWN_DIST = 78;
const SPAWN_INTERVAL = 0.7;
const GRAVITY = 27;

// ---------------------------------------------------------------------------
// Wither summon structure: 3 skulls in a row, 3 soul sand beneath, 1 more
// soul sand under the center (a T). Returns matched skulls or null.
// ---------------------------------------------------------------------------
export function checkWitherStructure(world, x, y, z) {
  for (const axis of ['x', 'z']) {
    for (let anchor = -1; anchor <= 1; anchor++) {
      const skull = [];
      let ok = true;
      for (let i = -1; i <= 1 && ok; i++) {
        const sx = axis === 'x' ? x + anchor + i : x;
        const sz = axis === 'x' ? z : z + anchor + i;
        if (world.getBlock(sx, y, sz) !== BLOCK.WITHER_SKULL) ok = false;
        else skull.push([sx, y, sz]);
        // middle row of soul sand
        if (world.getBlock(sx, y - 1, sz) !== BLOCK.SOUL_SAND) ok = false;
      }
      if (ok) {
        const cx = axis === 'x' ? x + anchor : x;
        const cz = axis === 'x' ? z : z + anchor;
        if (world.getBlock(cx, y - 2, cz) !== BLOCK.SOUL_SAND) ok = false;
      }
      if (ok) return { skulls: skull, center: [axis === 'x' ? x + anchor : x, y, axis === 'x' ? z : z + anchor] };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
class Mob {
  constructor(def, key, x, y, z, opts = {}) {
    this.def = def;
    this.key = key;
    this.pos = new THREE.Vector3(x, y, z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.hp = opts.hp ?? def.hp;
    this.maxHp = opts.hp ?? def.hp;
    this.size = opts.size ?? 0;
    this.onGround = false;
    this.dead = false;
    this.angered = false;
    this.angerT = 0;
    this.fleeT = 0;
    this.attackT = Math.random() * 0.8;
    this.summonT = 6;
    this.hopT = Math.random();
    this.fuse = -1;           // creeper
    this.teleportT = 3;
    this.groanT = 4 + Math.random() * 8;
    this.wanderT = 0;
    this.wanderYaw = Math.random() * Math.PI * 2;
    this.hurtT = 0;
    this.beamT = 0;
    this.ttl = opts.ttl ?? -1;
    this.summonedBy = opts.summonedBy || null;
    this.circleAng = Math.random() * Math.PI * 2;
    this.phaseT = 5;
    this.dive = false;
    this.baseScale = def.scale * (def.model.opts?.size ? (opts.size || def.model.opts.size) / def.model.opts.size : 1);
    this.mesh = buildMobMesh(def);
    this.mesh.scale.setScalar(this.baseScale);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
  }

  get aggro() {
    const a = this.def.attack;
    if (this.def.cat === 'hostile' || this.angered) {
      if (a && (a.type === 'arrow' || a.type === 'fireball' || a.type === 'potion' ||
                a.type === 'bullet' || a.type === 'wind' || a.type === 'magic' ||
                a.type === 'beam')) return Math.max(16, a.range + 4);
      return 18;
    }
    return 0;
  }
}

// ---------------------------------------------------------------------------
export class MobSystem {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.mobs = [];
    this.projectiles = [];
    this.spawnT = 1.5;
    this.enabled = true;
    // callbacks (set by main)
    this.onExplosion = null;   // (x, y, z, radius) => void
    this.onPlayerHit = null;   // (dmg, mobName) => void
    this.onDrop = null;        // (mobDef, x, y, z) => void
    this.onBoss = null;        // ({name, hp, max} | null) => void
  }

  // ---------------- spawning ----------------
  _count(key) {
    let n = 0;
    for (const m of this.mobs) if (m.key === key && !m.dead) n++;
    return n;
  }

  _skyVisible(x, y, z) {
    for (let yy = y + 1; yy < 96; yy++) {
      const d = BLOCK_DEFS[this.world.getBlock(x, yy, z)];
      if (d && (d.kind === 'solid' || d.kind === 'cutout')) return false;
    }
    return true;
  }

  _openAbove(x, y, z, n) {
    for (let yy = y + 1; yy <= y + n; yy++) {
      const d = BLOCK_DEFS[this.world.getBlock(x, yy, z)];
      if (d && (d.kind === 'solid' || d.kind === 'cutout')) return false;
    }
    return true;
  }

  _biomeOk(sp, x, z) {
    if (!sp.biome) return true;
    const b = this.world.gen.biomeAt(x, z);
    if (sp.biome === 'desert') return b === 'desert';
    if (sp.biome === 'cold') return b === 'snowy tundra' || b === 'snowy peaks';
    if (sp.biome === 'forest') return b === 'forest';
    if (sp.biome === 'ocean') return b === 'ocean';
    return true;
  }

  _findSpot(def, playerPos) {
    const sp = def.spawn;
    const dim = this.world.dimension;
    for (let t = 0; t < 8; t++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 26;
      const x = Math.floor(playerPos.x + Math.cos(ang) * dist);
      const z = Math.floor(playerPos.z + Math.sin(ang) * dist);

      if (sp.where === 'grass' || sp.where === 'surface') {
        const y = this.world.surfaceY(x, z);
        if (y <= 1) continue;
        const ground = this.world.getBlock(x, y, z);
        const gd = BLOCK_DEFS[ground];
        if (!gd || gd.kind !== 'solid') continue;
        if (sp.where === 'grass') {
          const okGround = [BLOCK.GRASS, BLOCK.DIRT, BLOCK.SNOW, BLOCK.SAND, BLOCK.PODZOL].includes(ground) ||
            (dim === 'nether' && (ground === BLOCK.NETHERRACK || ground === BLOCK.SOUL_SAND || ground === BLOCK.BASALT));
          if (!okGround) continue;
        }
        if (!this._biomeOk(sp, x, z)) continue;
        if (!this._openAbove(x, y, z, 3)) continue;
        if (dim === 'overworld' && !this._skyVisible(x, y, z)) continue;
        if (dim === 'nether' && !this._openAbove(x, y, z, 6)) continue;
        return { x: x + 0.5, y: y + 1, z: z + 0.5 };
      }

      if (sp.where === 'cave') {
        if (dim !== 'overworld') continue;
        const y = Math.floor(playerPos.y + (Math.random() * 20 - 14));
        if (y < 4 || y > 80) continue;
        const ground = this.world.getBlock(x, y, z);
        const gd = BLOCK_DEFS[ground];
        if (!gd || gd.kind !== 'solid') continue;
        if (!this._openAbove(x, y, z, 3)) continue;
        if (this._skyVisible(x, y, z)) continue;
        return { x: x + 0.5, y: y + 1, z: z + 0.5 };
      }

      if (sp.where === 'water') {
        if (dim !== 'overworld') continue;
        if (sp.biome === 'ocean' && this.world.gen.biomeAt(x, z) !== 'ocean') continue;
        // find water surface
        for (let y = 62; y > 8; y--) {
          if (this.world.getBlock(x, y, z) === BLOCK.WATER &&
              this.world.getBlock(x, y + 1, z) === BLOCK.AIR) {
            return { x: x + 0.5, y: y + 0.4, z: z + 0.5 };
          }
        }
        continue;
      }

      if (sp.where === 'air') {
        if (dim !== 'overworld') continue;
        const y = this.world.surfaceY(x, z) + 6 + Math.floor(Math.random() * 8);
        if (y > 90) continue;
        if (!this._openAbove(x, y, z, 3)) continue;
        if (!this._skyVisible(x, y, z)) continue;
        return { x: x + 0.5, y, z: z + 0.5 };
      }

      if (sp.where === 'fortress') {
        if (dim !== 'nether') continue;
        const y = 24 + Math.floor(Math.random() * 14);
        let near = false;
        outer:
        for (let dx = -4; dx <= 4 && !near; dx++) {
          for (let dy = -2; dy <= 3; dy++) {
            for (let dz = -4; dz <= 4; dz++) {
              if (this.world.getBlock(x + dx, y + dy, z + dz) === BLOCK.NETHER_BRICK) {
                near = true;
                break outer;
              }
            }
          }
        }
        if (!near) continue;
        if (!this._openAbove(x, y, z, 3)) continue;
        // stand on something
        const below = BLOCK_DEFS[this.world.getBlock(x, y - 1, z)];
        if (!below || below.kind !== 'solid') continue;
        return { x: x + 0.5, y: y, z: z + 0.5 };
      }

      if (sp.where === 'island') {
        if (dim !== 'end') continue;
        const r = Math.hypot(x, z);
        if (r > 80 || r < 6) continue;
        const y = this.world.surfaceY(x, z);
        if (y <= 1) continue;
        if (this.world.getBlock(x, y, z) !== BLOCK.END_STONE) continue;
        if (!this._openAbove(x, y, z, 3)) continue;
        return { x: x + 0.5, y: y + 1, z: z + 0.5 };
      }
    }
    return null;
  }

  _trySpawn(playerPos, dayFactor) {
    if (this.mobs.length >= TOTAL_CAP) return;
    const dim = this.world.dimension;
    const when = dayFactor > 0.4 ? 'day' : dayFactor < 0.3 ? 'night' : 'any';

    const cands = [];
    let totalW = 0;
    for (const def of MOB_LIST) {
      const sp = def.spawn;
      if (sp.weight <= 0 || sp.dim !== dim || sp.pack[1] <= 0) continue;
      if (sp.when !== 'any' && sp.when !== when) continue;
      if (this._count(def.key) >= sp.cap) continue;
      cands.push(def);
      totalW += sp.weight;
    }
    if (!cands.length || totalW <= 0) return;

    let roll = Math.random() * totalW;
    let def = cands[0];
    for (const c of cands) {
      roll -= c.spawn.weight;
      if (roll <= 0) { def = c; break; }
    }

    const spot = this._findSpot(def, playerPos);
    if (!spot) return;

    const [lo, hi] = def.spawn.pack;
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    for (let i = 0; i < n; i++) {
      if (this.mobs.length >= TOTAL_CAP) break;
      const ox = (Math.random() - 0.5) * 2.5;
      const oz = (Math.random() - 0.5) * 2.5;
      this.spawn(def.key, spot.x + ox, spot.y, spot.z + oz);
    }
  }

  spawn(key, x, y, z, opts = {}) {
    const def = getMob(key);
    if (!def) return null;
    const mob = new Mob(def, key, x, y, z, opts);
    this.scene.add(mob.mesh);
    this.mobs.push(mob);
    if (def.boss) this._bossChanged();
    return mob;
  }

  spawnWither(x, y, z) {
    const w = this.spawn('wither', x, y, z);
    if (w) {
      w.angered = true;
      w.angerT = 9999;
      this.onExplosion?.(x, y, z, 3);
    }
    return w;
  }

  spawnDragon() {
    const islandY = this.world.surfaceY(0, 0);
    const d = this.spawn('ender_dragon', 0, islandY + 22, 36);
    if (d) d.angered = true;
    return d;
  }

  // ---------------- damage / anger ----------------
  damageMob(m, n, fromPos) {
    if (m.dead) return false;
    m.hp -= n;
    m.hurtT = 0.18;
    // knockback
    if (fromPos) {
      const dx = m.pos.x - fromPos.x, dz = m.pos.z - fromPos.z;
      const l = Math.hypot(dx, dz) || 1;
      m.kbX = (m.kbX || 0) + (dx / l) * 5;
      m.kbZ = (m.kbZ || 0) + (dz / l) * 5;
      m.vel.y = Math.max(m.vel.y, 4.5);
    }
    const def = m.def;
    if (def.cat === 'neutral' && !m.angered && !def.neverAnger) {
      this._anger(m);
      if (def.packAnger) {
        for (const o of this.mobs) {
          if (o !== m && o.key === m.key && !o.angered) this._anger(o);
        }
      }
    }
    if (def.cat === 'passive') m.fleeT = 4.5;
    if (m.hp <= 0) this._kill(m);
    return m.dead;
  }

  _anger(m) {
    m.angered = true;
    m.angerT = 18;
  }

  _kill(m) {
    if (m.dead) return;
    m.dead = true;
    // drops (wither skeleton skull etc.)
    if (m.def.drops) {
      for (const d of m.def.drops) {
        if (Math.random() < d.chance) this.onDrop?.(m.def, m.pos.x, m.pos.y, m.pos.z, d.id);
      }
    }
    if (m.def.boss) {
      if (m.key === 'ender_dragon') {
        this.world.endDragonDead = true;
        this.world.saveEdits?.();
      }
      this.onExplosion?.(m.pos.x, m.pos.y + 1, m.pos.z, 3);
      this._bossChanged();
    }
    // slime split
    if (m.def.split && m.size > 1) {
      const half = m.size / 2;
      for (let i = 0; i < 2; i++) {
        const s = this.spawn(m.key, m.pos.x + (i ? 0.7 : -0.7), m.pos.y, m.pos.z,
          { size: half, hp: Math.max(3, m.maxHp / 2) });
        if (s) { s.angered = m.angered; s.vel.y = 5; }
      }
    }
  }

  _bossChanged() {
    const b = this.mobs.find((m) => m.def.boss && !m.dead);
    this.onBoss?.(b ? { name: b.def.name, hp: Math.max(0, b.hp), max: b.maxHp } : null);
  }

  // ---------------- player attack ----------------
  attackFrom(camera, damage = 3, maxDist = 3.4) {
    const origin = camera.position.clone();
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    let best = null;
    let bestDist = maxDist;
    for (const m of this.mobs) {
      if (m.dead) continue;
      const c = m.pos.clone();
      c.y += Math.min(1.2, (m.def.h || 1.9) * 0.55);
      const to = c.sub(origin);
      const d = to.length();
      if (d > bestDist) continue;
      if (to.normalize().dot(dir) < 0.55) continue;
      best = m;
      bestDist = d;
    }
    if (best) {
      this.damageMob(best, damage, origin);
      if (best.dead) return { killed: true, pos: best.pos.clone(), def: best.def };
      return { killed: false, pos: best.pos.clone(), def: best.def };
    }
    return null;
  }

  clearNear(pos, radius = 6) {
    for (const m of this.mobs) {
      if (m.def.boss) continue;
      if (m.pos.distanceTo(pos) < radius) m.dead = true;
    }
  }

  getBossBar() {
    const b = this.mobs.find((m) => m.def.boss && !m.dead);
    return b ? { name: b.def.name, hp: Math.max(0, b.hp), max: b.maxHp } : null;
  }

  // ---------------- physics ----------------
  _solidAt(x, y, z, half, height) {
    const x0 = Math.floor(x - half), x1 = Math.floor(x + half);
    const z0 = Math.floor(z - half), z1 = Math.floor(z + half);
    const y0 = Math.floor(y), y1 = Math.floor(y + height);
    for (let by = y0; by <= y1; by++) {
      for (let bx = x0; bx <= x1; bx++) {
        for (let bz = z0; bz <= z1; bz++) {
          const id = this.world.getBlock(bx, by, bz);
          const d = BLOCK_DEFS[id];
          if (!d) continue;
          if (d.kind === 'solid' || d.kind === 'cutout') return true;
        }
      }
    }
    return false;
  }

  _physics(dt, m) {
    const def = m.def;
    const half = def.w / 2;
    const height = def.h;
    const fly = !!def.fly;

    // knockback
    if (m.kbX || m.kbZ) {
      const nx = m.pos.x + m.kbX * dt;
      if (!this._solidAt(nx, m.pos.y, m.pos.z, half, height)) m.pos.x = nx;
      const nz = m.pos.z + m.kbZ * dt;
      if (!this._solidAt(m.pos.x, m.pos.y, nz, half, height)) m.pos.z = nz;
      const damp = Math.max(0, 1 - dt * 5);
      m.kbX *= damp; m.kbZ *= damp;
      if (Math.abs(m.kbX) < 0.05) m.kbX = 0;
      if (Math.abs(m.kbZ) < 0.05) m.kbZ = 0;
    }

    if (fly) {
      // full 3D movement from vel; no gravity
      const axes = [
        ['x', m.vel.x], ['z', m.vel.z], ['y', m.vel.y],
      ];
      for (const [axis, v] of axes) {
        if (Math.abs(v) < 1e-5) continue;
        const before = m.pos[axis];
        m.pos[axis] += v * dt;
        if (this._solidAt(m.pos.x, m.pos.y, m.pos.z, half, height)) {
          m.pos[axis] = before;
          if (axis === 'y') m.vel.y = 0;
        }
      }
      return;
    }

    const swim = def.behavior === 'swim' || def.behavior === 'guardian' ||
      def.behavior === 'drowned';
    const grav = swim ? GRAVITY * 0.18 : GRAVITY * (def.hop ? 1 : 1);

    // horizontal (with step-up)
    const tryMove = (axis, delta) => {
      if (Math.abs(delta) < 1e-6) return;
      const before = m.pos[axis];
      m.pos[axis] += delta;
      if (!this._solidAt(m.pos.x, m.pos.y, m.pos.z, half, height)) return;
      // step up one block
      if (m.onGround && !this._solidAt(m.pos.x, m.pos.y + 1.02, m.pos.z, half, height) &&
          !this._solidAt(m.pos.x, m.pos.y + 1.9, m.pos.z, half, height)) {
        m.pos.y += 1.0;
        if (!this._solidAt(m.pos.x, m.pos.y, m.pos.z, half, height)) return;
      }
      m.pos[axis] = before;
      m.blocked = true;
    };
    tryMove('x', m.vel.x * dt);
    tryMove('z', m.vel.z * dt);

    // vertical
    m.vel.y -= grav * dt;
    if (m.vel.y < -32) m.vel.y = -32;
    const ny = m.pos.y + m.vel.y * dt;
    if (m.vel.y <= 0) {
      if (this._solidAt(m.pos.x, ny, m.pos.z, half, height)) {
        m.pos.y = Math.floor(ny) + 1;
        m.vel.y = 0;
        m.onGround = true;
      } else {
        m.pos.y = ny;
        m.onGround = false;
      }
    } else {
      if (this._solidAt(m.pos.x, ny + height, m.pos.z, half, height)) {
        m.vel.y = 0;
      } else {
        m.pos.y = ny;
      }
    }

    // aquatic buoyancy
    if (swim) {
      const feet = this.world.getBlock(Math.floor(m.pos.x), Math.floor(m.pos.y + 0.2), Math.floor(m.pos.z));
      const isWater = feet === BLOCK.WATER;
      if (isWater) {
        m.vel.y *= 0.5;
        if (m.pos.y < (m.spawnY ?? m.pos.y)) m.vel.y += 8 * dt;
        if (Math.random() < 0.03) m.vel.y += 2;
      } else if (def.behavior === 'swim') {
        // flop
        m.vel.y *= 0.4;
      }
    }

    if (m.pos.y < -12) m.dead = true;
  }

  // ---------------- projectiles ----------------
  _projMesh(kind) {
    let geo, mat;
    switch (kind) {
      case 'arrow':
        geo = new THREE.BoxGeometry(0.08, 0.08, 0.5);
        mat = new THREE.MeshBasicMaterial({ color: 0xcfc9b8 });
        break;
      case 'fireball':
        geo = new THREE.SphereGeometry(0.22, 8, 6);
        mat = new THREE.MeshBasicMaterial({ color: 0xff7a20 });
        break;
      case 'ghastball':
        geo = new THREE.SphereGeometry(0.36, 8, 6);
        mat = new THREE.MeshBasicMaterial({ color: 0xffe8c0 });
        break;
      case 'potion':
        geo = new THREE.SphereGeometry(0.16, 8, 6);
        mat = new THREE.MeshBasicMaterial({ color: 0xc040ff });
        break;
      case 'bullet':
        geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
        mat = new THREE.MeshBasicMaterial({ color: 0xd870ff });
        break;
      case 'wind':
        geo = new THREE.SphereGeometry(0.24, 8, 6);
        mat = new THREE.MeshBasicMaterial({ color: 0x8fc8ff });
        break;
      case 'magic':
        geo = new THREE.SphereGeometry(0.18, 8, 6);
        mat = new THREE.MeshBasicMaterial({ color: 0x9a4aff });
        break;
      default:
        geo = new THREE.SphereGeometry(0.15, 6, 5);
        mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    return mesh;
  }

  _fireProjectile(m, playerPos, type, dmg, opts = {}) {
    const kind = type === 'fireball' ? (opts.ghast ? 'ghastball' : 'fireball') : type;
    const mesh = this._projMesh(kind);
    const origin = new THREE.Vector3(
      m.pos.x, m.pos.y + Math.min(1.4, m.def.h * 0.6), m.pos.z,
    );
    const target = new THREE.Vector3(playerPos.x, playerPos.y + 1.1, playerPos.z);
    const dir = target.sub(origin).normalize();
    // slight arc for potions
    const speed = opts.speed || 14;
    const vel = dir.multiplyScalar(speed);
    if (type === 'potion') vel.y += 3;
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.projectiles.push({
      mesh, pos: origin.clone(), vel,
      dmg, ttl: opts.ttl || 5, kind,
      explode: opts.explode || 0,
      homing: !!opts.homing,
    });
  }

  _updateProjectiles(dt, playerPos, ctx) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.ttl -= dt;
      if (p.homing) {
        const to = new THREE.Vector3(playerPos.x, playerPos.y + 1, playerPos.z).sub(p.pos);
        const d = to.length() || 1;
        p.vel.addScaledVector(to, (dt * 6) / d);
        if (p.vel.length() > 12) p.vel.setLength(12);
      }
      if (p.kind === 'fireball' || p.kind === 'ghastball' || p.kind === 'wind') {
        p.vel.y -= 1.5 * dt; // slight gravity arc
      }
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.x += dt * 6;

      let done = false;
      // block collision
      const bid = this.world.getBlock(Math.floor(p.pos.x), Math.floor(p.pos.y), Math.floor(p.pos.z));
      const bd = BLOCK_DEFS[bid];
      if (bd && (bd.kind === 'solid' || bd.kind === 'cutout')) done = true;
      // player hit
      const pd = Math.hypot(
        p.pos.x - playerPos.x, p.pos.y - (playerPos.y + 1), p.pos.z - playerPos.z,
      );
      if (pd < 0.8) {
        done = true;
        if (p.explode > 0) {
          this.onExplosion?.(p.pos.x, p.pos.y, p.pos.z, p.explode);
          const blast = Math.max(0, 1 - pd / (p.explode * 2.2));
          if (blast > 0.05) ctx.onPlayerHit?.(Math.ceil(p.dmg * blast), 'explosion');
        } else {
          ctx.onPlayerHit?.(p.dmg, 'projectile');
        }
      }
      if (p.ttl <= 0) done = true;

      if (done) {
        if (p.explode > 0 && !bd?.kind && p.ttl <= 0) {
          // expired in air — harmless
        }
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ---------------- per-mob behavior ----------------
  _moveToward(m, tx, tz, speedMul = 1) {
    const dx = tx - m.pos.x, dz = tz - m.pos.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.05) { m.vel.x *= 0.7; m.vel.z *= 0.7; return; }
    const sp = m.def.speed * speedMul;
    m.vel.x = (dx / l) * sp;
    m.vel.z = (dz / l) * sp;
    m.yaw = Math.atan2(m.vel.x, m.vel.z);
  }

  _wander(m, dt, speedMul = 0.5) {
    m.wanderT -= dt;
    if (m.wanderT <= 0 || m.blocked) {
      m.wanderT = 1.4 + Math.random() * 2.6;
      m.wanderYaw = Math.random() * Math.PI * 2;
      m.blocked = false;
    }
    m.vel.x = Math.sin(m.wanderYaw) * m.def.speed * speedMul;
    m.vel.z = Math.cos(m.wanderYaw) * m.def.speed * speedMul;
    m.yaw = Math.atan2(m.vel.x, m.vel.z);
  }

  _contactAttack(dt, m, playerPos, ctx) {
    m.attackT -= dt;
    const def = m.def;
    const dist = Math.hypot(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
    const dy = Math.abs(playerPos.y - m.pos.y);
    const range = def.attack?.range || 1.6;
    if (dist < range && dy < def.h + 0.4 && m.attackT <= 0) {
      m.attackT = def.attack?.cd || 1.1;
      const dmg = def.attack?.dmg ?? def.dmg;
      ctx.onPlayerHit?.(dmg, def.name);
      if (def.witherHit) ctx.onWither?.();
      return true;
    }
    return false;
  }

  _rangedAttack(dt, m, playerPos, ctx) {
    m.attackT -= dt;
    const a = m.def.attack;
    if (!a) return;
    const dist = Math.hypot(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
    if (dist <= a.range && m.attackT <= 0) {
      m.attackT = a.cd;
      const opts = { explode: a.explode || 0, ghast: m.key === 'ghast' };
      if (a.type === 'arrow') opts.speed = 18;
      if (a.type === 'bullet') opts.homing = true;
      if (a.type === 'magic') opts.speed = 12;
      this._fireProjectile(m, playerPos, a.type, a.dmg, opts);
      m.yaw = Math.atan2(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
    }
  }

  _lineOfSight(m, playerPos) {
    // coarse: sample6 points between mob eye and player eye
    const ax = m.pos.x, ay = m.pos.y + Math.min(1.4, m.def.h * 0.6), az = m.pos.z;
    const bx = playerPos.x, by = playerPos.y + 1.2, bz = playerPos.z;
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const id = this.world.getBlock(
        Math.floor(ax + (bx - ax) * t),
        Math.floor(ay + (by - ay) * t),
        Math.floor(az + (bz - az) * t),
      );
      const d = BLOCK_DEFS[id];
      if (d && (d.kind === 'solid' || d.kind === 'cutout')) return false;
    }
    return true;
  }

  _beamVisual(m, playerPos) {
    if (!m.beamMesh) {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const mat = new THREE.LineBasicMaterial({ color: 0x8fe8e0, transparent: true, opacity: 0.85 });
      m.beamMesh = new THREE.Line(geo, mat);
      m.beamMesh.frustumCulled = false;
      this.scene.add(m.beamMesh);
    }
    const pos = m.beamMesh.geometry.attributes.position;
    pos.setXYZ(0, m.pos.x, m.pos.y + Math.min(1.2, m.def.h * 0.5), m.pos.z);
    pos.setXYZ(1, playerPos.x, playerPos.y + 1.1, playerPos.z);
    pos.needsUpdate = true;
    m.beamMesh.visible = true;
    m.beamT = 0.35;
  }

  _think(dt, m, playerPos, ctx, dayFactor) {
    const def = m.def;
    m.blocked = false;
    if (m.hurtT > 0) m.hurtT -= dt;
    if (m.ttl > 0) {
      m.ttl -= dt;
      if (m.ttl <= 0) { m.dead = true; return; }
    }

    const dx = playerPos.x - m.pos.x;
    const dz = playerPos.z - m.pos.z;
    const dist = Math.hypot(dx, dz);
    const dy = Math.abs(playerPos.y - m.pos.y);

    // groans
    if (def.groans) {
      m.groanT -= dt;
      if (m.groanT <= 0) {
        m.groanT = 6 + Math.random() * 9;
        if (dist < 26) ctx.onGroan?.(Math.max(0.25, 1 - dist / 26));
      }
    }

    // passive: flee timer
    if (m.fleeT > 0) {
      m.fleeT -= dt;
      this._moveToward(m, m.pos.x - dx, m.pos.z - dz, 1.5);
      return;
    }

    // neutral anger decay
    if (m.angered && m.angerT < 9000) {
      m.angerT -= dt;
      if (m.angerT <= 0) m.angered = false;
    }

    const behavior = def.behavior;

    // ---- passive behaviors ----
    if (behavior === 'flee' || behavior === 'wander') {
      this._wander(m, dt, 0.55);
      // panic when player sprints close? keep simple
      return;
    }

    if (behavior === 'fly' && !(def.cat === 'neutral' && m.angered && !def.neverAnger)) {
      // passive flyer: bob around
      m.wanderT -= dt;
      if (m.wanderT <= 0) {
        m.wanderT = 2 + Math.random() * 3;
        m.wanderYaw = Math.random() * Math.PI * 2;
      }
      const surf = this.world.surfaceY(Math.floor(m.pos.x), Math.floor(m.pos.z));
      const targetY = surf + 5 + Math.sin(performance.now() * 0.0006 + m.circleAng) * 2;
      m.vel.x = Math.sin(m.wanderYaw) * def.speed;
      m.vel.z = Math.cos(m.wanderYaw) * def.speed;
      m.vel.y = Math.max(-3, Math.min(3, (targetY - m.pos.y) * 1.5));
      m.yaw = Math.atan2(m.vel.x, m.vel.z);
      return;
    }

    if (behavior === 'swim') {
      if (!m.spawnY) m.spawnY = m.pos.y;
      // keep near spawn depth
      const wantY = m.spawnY + Math.sin(performance.now() * 0.0008 + m.circleAng) * 1.5;
      if (m.pos.y > wantY + 1) m.vel.y -= 3 * dt;
      else m.vel.y += (Math.random() < 0.1 ? 2 : 0) * dt;
      this._wander(m, dt, 0.7);
      return;
    }

    if (behavior === 'puffer') {
      this._wander(m, dt, 0.4);
      m.attackT -= dt;
      if (dist < 2.0 && dy < 2 && m.attackT <= 0) {
        m.attackT = 1.4;
        ctx.onPlayerHit?.(def.dmg, def.name);
      }
      return;
    }

    if (behavior === 'drowned') {
      if (!m.angered && ctx.playerInWater) this._anger(m);
      if (!m.angered) { this._wander(m, dt, 0.5); return; }
      // combat below
    }

    if (behavior === 'spider') {
      const night = dayFactor < 0.3;
      if (!m.angered && night) this._anger(m);
      if (m.angered && !night && m.angerT < 9000) {
        // calm down at day (unless recently hit)
        if (m.angerT < 16) m.angered = false;
      }
      if (!m.angered) { this._wander(m, dt, 0.5); return; }
    }

    if (behavior === 'enderman') {
      // eye contact angers it
      if (!m.angered && ctx.eyePos && ctx.lookDir) {
        const ex = m.pos.x - ctx.eyePos.x;
        const ey = m.pos.y + 1.6 - ctx.eyePos.y;
        const ez = m.pos.z - ctx.eyePos.z;
        const l = Math.hypot(ex, ey, ez) || 1;
        const dot = (ex / l) * ctx.lookDir.x + (ey / l) * ctx.lookDir.y + (ez / l) * ctx.lookDir.z;
        if (dot > 0.985 && l < 28) this._anger(m);
      }
      if (m.angered) {
        m.teleportT -= dt;
        if (m.teleportT <= 0) {
          m.teleportT = 3 + Math.random() * 5;
          // teleport near the player (or away if far)
          const ang = Math.random() * Math.PI * 2;
          const r = 4 + Math.random() * 8;
          const tx = Math.floor(playerPos.x + Math.cos(ang) * r);
          const tz = Math.floor(playerPos.z + Math.sin(ang) * r);
          const ty = this.world.surfaceY(tx, tz) + 1;
          if (!this._solidAt(tx + 0.5, ty, tz + 0.5, 0.35, 1.9)) {
            m.pos.set(tx + 0.5, ty, tz + 0.5);
            m.vel.set(0, 0, 0);
          }
        }
      }
      // fall through to combat when angered
    }

    if (behavior === 'llama') {
      if (!m.angered) { this._wander(m, dt, 0.5); return; }
      m.attackT -= dt;
      if (dist < 10 && m.attackT <= 0) {
        m.attackT = 1.6;
        this._fireProjectile(m, playerPos, 'wind', 1, { speed: 13 });
      }
      if (dist > 6) this._moveToward(m, playerPos.x, playerPos.z, 0.8);
      else { m.vel.x *= 0.8; m.vel.z *= 0.8; }
      return;
    }

    // ---- hostile / angered combat ----
    const hostile = def.cat === 'hostile' || m.angered ||
      (behavior === 'spider' && m.angered);

    if (behavior === 'creaking') {
      // only advances while unobserved
      let looking = false;
      if (ctx.eyePos && ctx.lookDir) {
        const ex = m.pos.x - ctx.eyePos.x, ey = m.pos.y + 1 - ctx.eyePos.y, ez = m.pos.z - ctx.eyePos.z;
        const l = Math.hypot(ex, ey, ez) || 1;
        looking = ((ex / l) * ctx.lookDir.x + (ey / l) * ctx.lookDir.y + (ez / l) * ctx.lookDir.z) > 0.55 && l < 24;
      }
      if (dist < 24) {
        if (!looking) this._moveToward(m, playerPos.x, playerPos.z, 1);
        else { m.vel.x = 0; m.vel.z = 0; }
      } else this._wander(m, dt, 0.4);
      this._contactAttack(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'creeper') {
      if (dist < 30) this._moveToward(m, playerPos.x, playerPos.z, 1);
      else this._wander(m, dt, 0.4);
      const fuseRange = def.attack.range;
      if (m.fuse >= 0) {
        m.fuse -= dt;
        // freeze and flash
        m.vel.x = 0; m.vel.z = 0;
        const pulse = 1 + Math.sin(performance.now() * 0.03) * 0.08;
        m.mesh.scale.setScalar(m.baseScale * pulse);
        if (dist > 5) m.fuse = -1; // cancelled
        else if (m.fuse <= 0) {
          this.onExplosion?.(m.pos.x, m.pos.y + 0.5, m.pos.z, def.attack.dmg > 0 ? 2.6 : 2.6);
          const blast = Math.max(0, 1 - dist / 4.5);
          if (blast > 0.05) ctx.onPlayerHit?.(Math.ceil(9 * blast), 'Creeper');
          m.dead = true;
          m.mesh.scale.setScalar(m.baseScale);
        }
      } else {
        m.mesh.scale.setScalar(m.baseScale);
        if (dist < fuseRange && dy < 2.5) {
          m.fuse = 1.4;
          ctx.onHiss?.();
        }
      }
      return;
    }

    if (behavior === 'splitter') {
      // hop toward player when aggro, else hop around
      m.hopT -= dt;
      const chase = dist < 18 || m.angered;
      if (m.onGround && m.hopT <= 0) {
        m.hopT = 0.8 + Math.random() * 0.7;
        m.vel.y = 7;
        if (chase) {
          const l = dist || 1;
          m.vel.x = (dx / l) * m.def.speed;
          m.vel.z = (dz / l) * m.def.speed;
          m.yaw = Math.atan2(m.vel.x, m.vel.z);
        } else {
          const a = Math.random() * Math.PI * 2;
          m.vel.x = Math.sin(a) * m.def.speed * 0.7;
          m.vel.z = Math.cos(a) * m.def.speed * 0.7;
        }
      }
      if (m.onGround) { m.vel.x *= 0.9; m.vel.z *= 0.9; }
      this._contactAttack(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'stationary') {
      m.vel.x = 0; m.vel.z = 0;
      this._rangedAttack(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'guardian') {
      // bob in water, approach slowly
      if (m.onGround) m.vel.y = 3;
      if (dist > 6) this._moveToward(m, playerPos.x, playerPos.z, 0.7);
      else { m.vel.x *= 0.92; m.vel.z *= 0.92; }
      m.yaw = Math.atan2(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
      m.attackT -= dt;
      const a = def.attack;
      if (a && dist < a.range && m.attackT <= 0 && this._lineOfSight(m, playerPos)) {
        m.attackT = a.cd;
        ctx.onPlayerHit?.(a.dmg, def.name);
        this._beamVisual(m, playerPos);
      }
      return;
    }

    if (behavior === 'evoker') {
      if (dist > 9) this._moveToward(m, playerPos.x, playerPos.z, 0.8);
      else if (dist < 5) this._moveToward(m, m.pos.x - dx, m.pos.z - dz, 0.7);
      else { m.vel.x *= 0.85; m.vel.z *= 0.85; }
      m.yaw = Math.atan2(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
      this._rangedAttack(dt, m, playerPos, ctx);
      // summon vexes
      m.summonT -= dt;
      if (m.summonT <= 0) {
        m.summonT = def.summon.cd;
        let vexes = 0;
        for (const o of this.mobs) if (!o.dead && o.summonedBy === m) vexes++;
        if (vexes < def.summon.max) {
          for (let i = 0; i < 2; i++) {
            this.spawn(def.summon.key,
              m.pos.x + (Math.random() - 0.5) * 3,
              m.pos.y + 1.5,
              m.pos.z + (Math.random() - 0.5) * 3,
              { ttl: 26, summonedBy: m });
          }
        }
      }
      return;
    }

    if (behavior === 'warden') {
      if (dist < 30) this._moveToward(m, playerPos.x, playerPos.z, 1);
      else this._wander(m, dt, 0.3);
      // melee
      this._contactAttack(dt, m, playerPos, ctx);
      // sonic boom (ignores walls)
      if (def.sonic) {
        m.sonicT = (m.sonicT ?? 3) - dt;
        if (m.sonicT <= 0 && dist > 3.5 && dist < def.sonic.range) {
          m.sonicT = def.sonic.cd;
          ctx.onPlayerHit?.(def.sonic.dmg, def.name);
          ctx.onSonic?.(m.pos, playerPos);
        }
      }
      return;
    }

    if (behavior === 'phantom') {
      // circle then dive
      m.phaseT -= dt;
      if (m.phaseT <= 0) { m.phaseT = 4; m.dive = !m.dive; }
      if (m.dive) {
        const tx = playerPos.x, ty = playerPos.y + 1.5, tz = playerPos.z;
        const ddx = tx - m.pos.x, ddy = ty - m.pos.y, ddz = tz - m.pos.z;
        const l = Math.hypot(ddx, ddy, ddz) || 1;
        m.vel.set((ddx / l) * def.speed, (ddy / l) * def.speed, (ddz / l) * def.speed);
        m.yaw = Math.atan2(m.vel.x, m.vel.z);
      } else {
        m.circleAng += dt * 0.9;
        const surf = this.world.surfaceY(Math.floor(m.pos.x), Math.floor(m.pos.z));
        const tx = playerPos.x + Math.cos(m.circleAng) * 14;
        const tz = playerPos.z + Math.sin(m.circleAng) * 14;
        const ty = Math.max(surf + 8, playerPos.y + 9);
        m.vel.set((tx - m.pos.x) * 0.8, (ty - m.pos.y) * 0.8, (tz - m.pos.z) * 0.8);
        m.yaw = Math.atan2(m.vel.x, m.vel.z);
      }
      this._contactAttack(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'flier') {
      if (dist < m.aggro || m.angered) {
        const tx = playerPos.x, ty = playerPos.y + 1.4, tz = playerPos.z;
        const ddx = tx - m.pos.x, ddy = ty - m.pos.y, ddz = tz - m.pos.z;
        const l = Math.hypot(ddx, ddy, ddz) || 1;
        const stop = (def.attack?.range || 6) * 0.6;
        const mul = l > stop ? 1 : -0.3;
        m.vel.set((ddx / l) * def.speed * mul, (ddy / l) * def.speed * 0.7, (ddz / l) * def.speed * mul);
        m.yaw = Math.atan2(m.vel.x, m.vel.z);
        this._rangedAttack(dt, m, playerPos, ctx);
        if (!def.attack) this._contactAttack(dt, m, playerPos, ctx);
      } else {
        // hover drift
        m.wanderT -= dt;
        if (m.wanderT <= 0) { m.wanderT = 2 + Math.random() * 2; m.wanderYaw = Math.random() * Math.PI * 2; }
        m.vel.x = Math.sin(m.wanderYaw) * def.speed * 0.4;
        m.vel.z = Math.cos(m.wanderYaw) * def.speed * 0.4;
        const surf = this.world.surfaceY(Math.floor(m.pos.x), Math.floor(m.pos.z));
        m.vel.y = Math.max(-2, Math.min(2, (surf + 8 - m.pos.y) * 0.8));
        m.yaw = Math.atan2(m.vel.x, m.vel.z);
      }
      return;
    }

    if (behavior === 'ranged') {
      const a = def.attack;
      const ideal = a ? a.range * 0.7 : 8;
      if (dist > 30) { this._wander(m, dt, 0.4); return; }
      if (dist > ideal) this._moveToward(m, playerPos.x, playerPos.z, 1);
      else if (dist < ideal * 0.5) this._moveToward(m, m.pos.x - dx, m.pos.z - dz, 0.8);
      else { m.vel.x *= 0.85; m.vel.z *= 0.85; }
      m.yaw = Math.atan2(playerPos.x - m.pos.x, playerPos.z - m.pos.z);
      this._rangedAttack(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'dragon') {
      this._dragonAI(dt, m, playerPos, ctx);
      return;
    }

    if (behavior === 'wither') {
      this._witherAI(dt, m, playerPos, ctx);
      return;
    }

    // default: hostile melee / angry neutral
    if (hostile || def.cat === 'hostile') {
      if (dist < (m.aggro || 18) || m.angered) {
        if (def.attack && def.attack.type !== 'explode') {
          // has ranged kit?
          if (['arrow', 'fireball', 'potion', 'bullet', 'wind', 'magic'].includes(def.attack.type)) {
            this._rangedAttack(dt, m, playerPos, ctx);
            if (dist > (def.attack.range * 0.6)) this._moveToward(m, playerPos.x, playerPos.z, 1);
            else { m.vel.x *= 0.85; m.vel.z *= 0.85; }
            return;
          }
        }
        this._moveToward(m, playerPos.x, playerPos.z, 1);
        this._contactAttack(dt, m, playerPos, ctx);
      } else {
        this._wander(m, dt, 0.45);
      }
      return;
    }

    // neutral not angered
    this._wander(m, dt, 0.5);
  }

  _dragonAI(dt, m, playerPos, ctx) {
    m.phaseT -= dt;
    if (m.phaseT <= 0) {
      m.phaseT = 6;
      m.dive = !m.dive;
    }
    const islandY = this.world.surfaceY(0, 0);
    let tx, ty, tz;
    if (m.dive) {
      tx = playerPos.x; ty = playerPos.y + 3; tz = playerPos.z;
    } else {
      m.circleAng += dt * 0.22;
      tx = Math.cos(m.circleAng) * 38;
      tz = Math.sin(m.circleAng) * 38;
      ty = islandY + 20 + Math.sin(m.circleAng * 2) * 6;
    }
    const ddx = tx - m.pos.x, ddy = ty - m.pos.y, ddz = tz - m.pos.z;
    const l = Math.hypot(ddx, ddy, ddz) || 1;
    m.vel.set((ddx / l) * m.def.speed, (ddy / l) * m.def.speed, (ddz / l) * m.def.speed);
    if (l > 0.3) m.yaw = Math.atan2(m.vel.x, m.vel.z);

    // contact damage
    m.attackT -= dt;
    const pd = Math.hypot(playerPos.x - m.pos.x, playerPos.y - m.pos.y, playerPos.z - m.pos.z);
    if (pd < 4 && m.attackT <= 0) {
      m.attackT = 1.6;
      ctx.onPlayerHit?.(m.def.dmg, m.def.name);
    }
    // fireball
    m.fireT = (m.fireT ?? 3) - dt;
    if (m.fireT <= 0 && pd < 34) {
      m.fireT = 4.5;
      this._fireProjectile(m, playerPos, 'fireball', 5, { explode: 1.6, speed: 12, ttl: 6 });
    }
  }

  _witherAI(dt, m, playerPos, ctx) {
    const tx = playerPos.x, ty = playerPos.y + 3.5, tz = playerPos.z;
    const ddx = tx - m.pos.x, ddy = ty - m.pos.y, ddz = tz - m.pos.z;
    const l = Math.hypot(ddx, ddy, ddz) || 1;
    const stop = 7;
    const mul = l > stop ? 1 : 0.15;
    m.vel.set((ddx / l) * m.def.speed * mul, (ddy / l) * m.def.speed * 0.8, (ddz / l) * m.def.speed * mul);
    if (l > 0.3) m.yaw = Math.atan2(m.vel.x, m.vel.z);

    m.attackT -= dt;
    const pd = Math.hypot(playerPos.x - m.pos.x, playerPos.y - m.pos.y, playerPos.z - m.pos.z);
    if (pd < 3.4 && m.attackT <= 0) {
      m.attackT = 1.3;
      ctx.onPlayerHit?.(m.def.dmg, m.def.name);
    }
    // skull volley
    m.volleyT = (m.volleyT ?? 2) - dt;
    if (m.volleyT <= 0 && pd < 30) {
      m.volleyT = 3.4;
      for (let i = -1; i <= 1; i++) {
        const mesh = this._projMesh('fireball');
        const origin = new THREE.Vector3(m.pos.x, m.pos.y + 1.4, m.pos.z);
        const target = new THREE.Vector3(playerPos.x, playerPos.y + 1 + i * 0.6, playerPos.z);
        const dir = target.sub(origin).normalize();
        dir.x += i * 0.08;
        dir.normalize();
        mesh.position.copy(origin);
        this.scene.add(mesh);
        this.projectiles.push({
          mesh, pos: origin.clone(), vel: dir.multiplyScalar(11),
          dmg: 5, ttl: 5, kind: 'fireball', explode: 1.3, homing: false,
        });
      }
    }
  }

  // ---------------- main update ----------------
  update(dt, playerPos, dayFactor, ctx)  {
    // property callbacks double as ctx defaults (main.js sets them as properties)
    ctx = { onPlayerHit: this.onPlayerHit, onWither: this.onWither, ...ctx };
    if (!this.enabled) return;

    // spawns
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = SPAWN_INTERVAL;
      if (ctx.allowSpawn !== false) this._trySpawn(playerPos, dayFactor);
    }

    // mobs
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (m.dead) {
        this.scene.remove(m.mesh);
        if (m.beamMesh) { this.scene.remove(m.beamMesh); m.beamMesh.geometry.dispose(); m.beamMesh.material.dispose(); }
        this.mobs.splice(i, 1);
        if (m.def.boss) this._bossChanged();
        continue;
      }
      // despawn far away (not bosses, not summoned)
      if (!m.def.boss && m.ttl < 0 && !m.summonedBy) {
        if (Math.abs(m.pos.x - playerPos.x) > DESPAWN_DIST ||
            Math.abs(m.pos.z - playerPos.z) > DESPAWN_DIST) {
          m.dead = true;
          continue;
        }
      }

      this._think(dt, m, playerPos, ctx, dayFactor);
      if (m.dead) continue;
      this._physics(dt, m);

      // animate
      m.mesh.position.copy(m.pos);
      m.mesh.rotation.y = m.yaw;
      this._animate(dt, m);
    }

    this._updateProjectiles(dt, playerPos, ctx);
  }

  _animate(dt, m) {
    const ud = m.mesh.userData;
    const t = performance.now() * 0.001;
    const moving = Math.hypot(m.vel.x, m.vel.z) > 0.4;
    const walk = moving && (m.onGround || m.def.fly) ? Math.sin(t * 9) : 0;

    if (ud.legs) {
      if (ud.plan === 'bug' || ud.plan === 'quad') {
        // alternate pairs
        ud.legs.forEach((leg, i) => {
          if (!leg) return;
          const ph = i % 2 === 0 ? 1 : -1;
          leg.rotation.x = walk * 0.6 * ph;
        });
      } else {
        ud.legs.forEach((leg, i) => {
          if (!leg) return;
          leg.rotation.x = walk * (i % 2 === 0 ? 0.7 : -0.7);
        });
      }
    }
    if (ud.arms && ud.plan === 'biped') {
      const atk = m.attackT < 0.25 && (m.def.cat !== 'passive') ? -0.9 : 0;
      ud.arms.forEach((arm, i) => {
        if (!arm) return;
        arm.rotation.x = atk + walk * 0.35 * (i % 2 === 0 ? 1 : -1);
      });
    }
    if (ud.wings) {
      const flap = Math.sin(t * 14 + m.circleAng) * 0.7;
      ud.wings.forEach((w) => { if (w) w.rotation.z = (w.userData.side || Math.sign(w.position.x) || 1) * flap; });
    }
    if (ud.tentacles) {
      ud.tentacles.forEach((tt, i) => {
        if (!tt) return;
        tt.rotation.x = Math.sin(t * 3 + i) * 0.25;
      });
    }
    if (ud.tail) ud.tail.rotation.y = Math.sin(t * 4 + m.circleAng) * 0.3;
    if (ud.rods) {
      m.rodAng = (m.rodAng || 0) + dt * 1.4;
      ud.rods.forEach((r, i) => {
        if (!r) return;
        const a = m.rodAng + (i / ud.rods.length) * Math.PI * 2;
        r.position.x = Math.cos(a) * 0.55;
        r.position.z = Math.sin(a) * 0.55;
      });
    }
    if (ud.head && ud.plan === 'wither') {
      // no-op
    }
    // hurt flash via scale pulse
    if (m.hurtT > 0) {
      m.mesh.scale.setScalar(m.baseScale * 1.1);
    } else {
      m.mesh.scale.setScalar(m.baseScale);
    }
    // beam timer
    if (m.beamMesh) {
      m.beamT -= dt;
      if (m.beamT <= 0) m.beamMesh.visible = false;
    }
  }

  dispose() {
    for (const m of this.mobs) {
      this.scene.remove(m.mesh);
      if (m.beamMesh) this.scene.remove(m.beamMesh);
    }
    this.mobs.length = 0;
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.projectiles.length = 0;
  }
}

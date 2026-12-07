// First-person player: AABB collision physics, walking/sprinting/sneaking,
// swimming, creative-style flight, camera head-bob.

import { BLOCK, isSolidForPhysics, isWater, isPlant } from '../core/blocks.js';

const WIDTH = 0.6;
const HEIGHT = 1.8;
const EYE = 1.62;
const GRAVITY = 27;
const JUMP_SPEED = 8.6;
const WALK_SPEED = 4.4;
const SPRINT_SPEED = 6.4;
const SNEAK_SPEED = 1.9;
const FLY_SPEED = 11;
const SWIM_SPEED = 3.4;

export class Player {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.pos = { x: 8, y: 50, z: 8 }; // feet position (center of AABB)
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.flying = false;
    this.sneaking = false;
    this.sprinting = false;
    this.inWater = false;
    this.headInWater = false;
    this.bobPhase = 0;
    this.bobAmount = 0;
    this.stepDistance = 0;
    this.fallStart = null;
    this.lastSpaceTime = 0;
    this.spawn = { ...this.pos };
    // health / air
    this.health = 20;
    this.maxHealth = 20;
    this.air = 10;          // 10 bubbles
    this.dead = false;
    this.invulnT = 0;
    this._lavaT = 0;
    this._drownT = 0;
    this._regenT = 0;
    this.lastCause = null;
  }

  setPosition(x, y, z) {
    this.pos.x = x; this.pos.y = y; this.pos.z = z;
    this.vel.x = this.vel.y = this.vel.z = 0;
  }

  damage(n, cause) {
    if (this.dead || this.invulnT > 0 || n <= 0) return false;
    if (cause) this.lastCause = cause;
    this.health = Math.max(0, this.health - n);
    this.invulnT = 0.6;
    if (this.health <= 0) this.dead = true;
    return true;
  }

  heal(n) {
    if (this.dead) return;
    this.health = Math.min(this.maxHealth, this.health + n);
  }

  respawn() {
    this.pos.x = this.spawn.x;
    this.pos.y = this.spawn.y;
    this.pos.z = this.spawn.z;
    this.vel.x = this.vel.y = this.vel.z = 0;
    this.health = this.maxHealth;
    this.air = 10;
    this.dead = false;
    this.invulnT = 1.0;
    this.fallStart = null;
    this.lastCause = null;
    this._lavaT = this._drownT = 0;
  }

  get eyeY() { return this.pos.y + (this.sneaking ? EYE - 0.15 : EYE); }

  // input: { forward, back, left, right, jump, sneak, sprint }
  update(dt, input) {
    const w = this.world;

    // timers
    if (this.invulnT > 0) this.invulnT = Math.max(0, this.invulnT - dt);
    if (this.dead) {
      // still simulate gravity so the body settles
      this.vel.y -= GRAVITY * dt;
      this._move(dt);
      this.camera.position.set(this.pos.x, this.eyeY, this.pos.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
      this.camera.rotation.z = 0;
      return;
    }

    // --- environment ---
    const feetBlock = w.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.2), Math.floor(this.pos.z));
    const headBlock = w.getBlock(Math.floor(this.pos.x), Math.floor(this.eyeY), Math.floor(this.pos.z));
    this.inWater = isWater(feetBlock) || isWater(w.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.9), Math.floor(this.pos.z)));
    this.headInWater = isWater(headBlock);
    const inLava = feetBlock === BLOCK.LAVA ||
      w.getBlock(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.9), Math.floor(this.pos.z)) === BLOCK.LAVA;

    // --- damage over time: drowning, lava ---
    if (this.headInWater) {
      this.air = Math.max(0, this.air - dt);
      if (this.air <= 0) {
        this._drownT += dt;
        if (this._drownT >= 1) {
          this._drownT = 0;
          this.damage(2, 'drowned');
        }
      } else this._drownT = 0;
    } else {
      this.air = Math.min(10, this.air + dt * 3.5);
      this._drownT = 0;
    }
    if (inLava) {
      this._lavaT += dt;
      if (this._lavaT >= 0.5) {
        this._lavaT = 0;
        this.damage(4, 'burned to a crisp');
      }
    } else this._lavaT = 0;

    // slow natural regen above 6 HP (hunger-less casual regen)
    if (this.health > 0 && this.health < this.maxHealth - 1 && !inLava) {
      this._regenT += dt;
      if (this._regenT >= 8) {
        this._regenT = 0;
        this.heal(1);
      }
    }

    // --- desired horizontal movement ---
    let speed = WALK_SPEED;
    this.sneaking = !!input.sneak && !this.flying;
    this.sprinting = !!input.sprint && !this.sneaking && !!input.forward;
    if (this.flying) speed = FLY_SPEED;
    else if (this.inWater) speed = SWIM_SPEED;
    else if (this.sneaking) speed = SNEAK_SPEED;
    else if (this.sprinting) speed = SPRINT_SPEED;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // forward is -Z when yaw=0
    let mx = 0, mz = 0;
    if (input.forward) { mx -= sin; mz -= cos; }
    if (input.back) { mx += sin; mz += cos; }
    if (input.left) { mx -= cos; mz += sin; }
    if (input.right) { mx += cos; mz -= sin; }
    const ml = Math.hypot(mx, mz);
    if (ml > 0.0001) { mx = (mx / ml) * speed; mz = (mz / ml) * speed; }

    // --- double-space flight toggle ---
    if (input.jumpPressed) {
      const now = performance.now();
      if (now - this.lastSpaceTime < 300) {
        this.flying = !this.flying;
        this.vel.y = 0;
        input.onFlyToggle?.(this.flying);
      }
      this.lastSpaceTime = now;
    }

    if (this.flying) {
      this.vel.x = mx;
      this.vel.z = mz;
      let vy = 0;
      if (input.jump) vy += FLY_SPEED * 0.85;
      if (input.sneak) vy -= FLY_SPEED * 0.85;
      this.vel.y = vy;
      this.onGround = false;
      this._move(dt);
    } else if (this.inWater) {
      // water physics
      this.vel.x += (mx - this.vel.x) * Math.min(1, dt * 6);
      this.vel.z += (mz - this.vel.z) * Math.min(1, dt * 6);
      this.vel.y -= GRAVITY * 0.22 * dt;
      this.vel.y *= Math.pow(0.32, dt); // drag
      if (input.jump) this.vel.y = Math.min(this.vel.y + 30 * dt, 4.2);
      this.onGround = false;
      this._move(dt);
      this.fallStart = null;
    } else {
      // walking
      const accel = this.onGround ? 14 : 5;
      this.vel.x += (mx - this.vel.x) * Math.min(1, accel * dt);
      this.vel.z += (mz - this.vel.z) * Math.min(1, accel * dt);
      this.vel.y -= GRAVITY * dt;
      if (input.jump && this.onGround) {
        this.vel.y = JUMP_SPEED;
        this.onGround = false;
        input.onJump?.();
      }
      this.onGround = false;
      this._move(dt);
    }

    // fall damage tracking
    if (this.onGround) {
      if (this.fallStart !== null && !this.flying && !this.inWater) {
        const fallDist = this.fallStart - this.pos.y;
        if (fallDist > 3.2) {
          const dmg = Math.max(1, Math.floor(fallDist - 3));
          if (this.damage(dmg, 'hit the ground too hard')) input.onFallDamage?.(dmg, fallDist);
        }
      }
      this.fallStart = null;
    } else if (this.vel.y < -8 && this.fallStart === null) {
      this.fallStart = this.pos.y;
    }

    // --- head bob & footsteps ---
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && hSpeed > 0.6) {
      this.stepDistance += hSpeed * dt;
      const stride = this.sprinting ? 2.6 : 2.1;
      if (this.stepDistance > stride) {
        this.stepDistance = 0;
        input.onStep?.(this.sprinting);
      }
      this.bobPhase += hSpeed * dt * 1.7;
      this.bobAmount += (1 - this.bobAmount) * Math.min(1, dt * 8);
    } else {
      this.bobAmount += (0 - this.bobAmount) * Math.min(1, dt * 6);
    }

    // --- camera ---
    const bobY = Math.sin(this.bobPhase * 2) * 0.045 * this.bobAmount;
    const bobX = Math.cos(this.bobPhase) * 0.03 * this.bobAmount;
    const roll = Math.cos(this.bobPhase) * 0.006 * this.bobAmount;

    this.camera.position.set(
      this.pos.x + bobX * Math.cos(this.yaw),
      this.eyeY + bobY,
      this.pos.z - bobX * Math.sin(this.yaw)
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.camera.rotation.z = roll;
  }

  _move(dt) {
    const p = this.pos;
    // move axis by axis
    p.x += this.vel.x * dt;
    this._collide('x');
    p.z += this.vel.z * dt;
    this._collide('z');
    p.y += this.vel.y * dt;
    const wasFalling = this.vel.y < 0;
    this._collide('y');
    if (wasFalling && this.vel.y === 0) {
      this.onGround = true;
      this.vel.y = 0;
    }
  }

  _collide(axis) {
    const p = this.pos;
    const half = WIDTH / 2;
    const minX = Math.floor(p.x - half), maxX = Math.floor(p.x + half);
    const minY = Math.floor(p.y), maxY = Math.floor(p.y + HEIGHT);
    const minZ = Math.floor(p.z - half), maxZ = Math.floor(p.z + half);

    const eps = 0.0001;

    for (let y = minY; y <= maxY; y++) {
      // strict vertical overlap test
      if (!(p.y < y + 1 - eps && p.y + HEIGHT > y + eps)) continue;
      for (let z = minZ; z <= maxZ; z++) {
        if (!(p.z - half < z + 1 - eps && p.z + half > z + eps)) continue;
        for (let x = minX; x <= maxX; x++) {
          if (!(p.x - half < x + 1 - eps && p.x + half > x + eps)) continue;
          const id = this.world.getBlock(x, y, z);
          if (!this._blocked(id)) continue;
          if (axis === 'x') {
            if (this.vel.x > 0) {
              p.x = Math.min(p.x, x - half - eps);
              this.vel.x = 0;
            } else if (this.vel.x < 0) {
              p.x = Math.max(p.x, x + 1 + half + eps);
              this.vel.x = 0;
            }
          } else if (axis === 'z') {
            if (this.vel.z > 0) {
              p.z = Math.min(p.z, z - half - eps);
              this.vel.z = 0;
            } else if (this.vel.z < 0) {
              p.z = Math.max(p.z, z + 1 + half + eps);
              this.vel.z = 0;
            }
          } else {
            if (this.vel.y > 0) {
              p.y = Math.min(p.y, y - HEIGHT - eps);
              this.vel.y = 0;
            } else if (this.vel.y < 0) {
              p.y = Math.max(p.y, y + 1 + eps);
              this.vel.y = 0;
              this.onGround = true;
            }
          }
        }
      }
    }
  }

  _blocked(id) {
    if (id === BLOCK.AIR || id === BLOCK.WATER) return false;
    if (isPlant(id)) return false;
    return isSolidForPhysics(id);
  }

  // Check whether an AABB (block) would intersect the player
  intersectsBlock(bx, by, bz) {
    const half = WIDTH / 2;
    const p = this.pos;
    return (
      bx + 1 > p.x - half && bx < p.x + half &&
      by + 1 > p.y && by < p.y + HEIGHT &&
      bz + 1 > p.z - half && bz < p.z + half
    );
  }
}

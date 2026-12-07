// Interaction: block targeting outline, hold-to-mine with crack overlay,
// block placement rules, held-item viewmodel with swing animation.

import { BLOCK, BLOCK_DEFS, isPlant } from '../core/blocks.js';
import { raycastVoxel } from '../core/raycast.js';
import { uvRect } from '../gfx/textures.js';

export class Interaction {
  constructor(THREE, { scene, world, camera, input, hud, sfx, particles, maps }) {
    this.THREE = THREE;
    this.scene = scene;
    this.world = world;
    this.camera = camera;
    this.input = input;
    this.hud = hud;
    this.sfx = sfx;
    this.particles = particles;
    this.maps = maps;

    this.target = null;
    this.mining = false;
    this.mineProgress = 0;
    this.mineTarget = null; // {x,y,z}
    this.swing = 0;         // 0..1 viewmodel swing timer
    this.cooldown = 0;

    // --- outline ---
    const boxGeo = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    const edges = new THREE.EdgesGeometry(boxGeo);
    this.outline = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.55,
        depthTest: true,
      })
    );
    this.outline.visible = false;
    this.outline.renderOrder = 5;
    scene.add(this.outline);
    boxGeo.dispose();

    // --- crack overlay ---
    const crackGeo = new THREE.PlaneGeometry(1.004, 1.004);
    this.crackMat = new THREE.MeshBasicMaterial({
      map: maps.crack,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
    });
    this.crack = new THREE.Mesh(crackGeo, this.crackMat);
    this.crack.visible = false;
    this.crack.renderOrder = 6;
    scene.add(this.crack);

    // --- held block viewmodel ---
    this.viewModel = null;
    this.viewModelBlock = null;
    this._swinging = false;
    this._swingT = 0;

    // callbacks
    this.onMineComplete = null; // (blockId, x, y, z) => void
    this.onPlace = null;        // (blockId, x, y, z) => bool
    this.onIgnite = null;       // (x, y, z) => void  — portal ignited

    this.mobs = null;           // set by main: MobSystem (attack priority)
    this.heldBlock = null;
    this._attackCd = 0;
    this._igniteCd = 0;
  }

  /**
   * Fill a validated frame with a portal curtain.
   * @returns 'nether' | 'end' | null
   */
  tryIgnite(hit) {
    if (!hit || hit.id !== BLOCK.OBSIDIAN) return null;

    // Horizontal (flat) obsidian ring → End portal
    if (hit.ny !== 0) {
      const cells = this._findEndFrame(hit);
      if (cells) {
        for (const c of cells) this.world.setBlock(c[0], c[1], c[2], BLOCK.END_PORTAL);
        this.onIgnite?.('end');
        return 'end';
      }
    }

    // Vertical obsidian frame → nether portal
    const axes = [];
    if (hit.nz !== 0) axes.push('z');
    else if (hit.nx !== 0) axes.push('x');
    else { axes.push('z'); axes.push('x'); }
    for (const axis of axes) {
      const cells = this._findFrameOpening(hit, axis);
      if (cells) {
        for (const c of cells) {
          this.world.setBlock(c[0], c[1], c[2], BLOCK.PORTAL);
        }
        this.onIgnite?.('nether');
        return 'nether';
      }
    }
    return null;
  }

  /**
   * Flat 5×5 obsidian ring with a 3×3 air interior in the XZ plane
   * through the clicked block (the End portal frame).
   */
  _findEndFrame(hit) {
    const y = hit.y;
    for (let ix = hit.x - 3; ix <= hit.x + 1; ix++) {
      for (let iz = hit.z - 3; iz <= hit.z + 1; iz++) {
        let ok = true;
        // interior: all AIR
        for (let dx = 0; dx <= 2 && ok; dx++) {
          for (let dz = 0; dz <= 2 && ok; dz++) {
            if (this.world.getBlock(ix + dx, y, iz + dz) !== BLOCK.AIR) ok = false;
          }
        }
        // ring: all OBSIDIAN
        for (let dx = -1; dx <= 3 && ok; dx++) {
          for (let dz = -1; dz <= 3 && ok; dz++) {
            const inner = dx >= 0 && dx <= 2 && dz >= 0 && dz <= 2;
            if (inner) continue;
            if (this.world.getBlock(ix + dx, y, iz + dz) !== BLOCK.OBSIDIAN) ok = false;
          }
        }
        if (ok) {
          const cells = [];
          for (let dx = 0; dx <= 2; dx++) {
            for (let dz = 0; dz <= 2; dz++) cells.push([ix + dx, y, iz + dz]);
          }
          return cells;
        }
      }
    }
    return null;
  }

  /**
   * Search for a 3–5 × 4–6 opening of air ringed by obsidian in the plane
   * through the clicked obsidian block. Returns interior cells or null.
   */
  _findFrameOpening(hit, axis) {
    // in-plane axes: axis='z' → u=x, v=y; axis='x' → u=z, v=y
    const u0 = axis === 'z' ? hit.x : hit.z;
    const v0 = hit.y;
    const plane = axis === 'z' ? hit.z : hit.x;

    const setCoord = (u, v) => (axis === 'z' ? [u, v, plane] : [plane, v, u]);

    for (let w = 3; w <= 5; w++) {
      for (let h = 4; h <= 6; h++) {
        // anchor interior so the clicked obsidian sits on the ring
        const anchors = [];
        // clicked = left pillar
        anchors.push({ uA: u0 + 1, vB: null });        // vB ranges below
        // clicked = right pillar
        anchors.push({ uA: u0 - w, vB: null });
        // clicked = bottom
        anchors.push({ uA: null, vB: v0 + 1 });
        // clicked = top
        anchors.push({ uA: null, vB: v0 - h });

        for (const a of anchors) {
          const uAs = a.uA !== null ? [a.uA] : range(u0 - (w - 1), u0);
          const vBs = a.vB !== null ? [a.vB] : range(v0 - (h - 1), v0);
          for (const uA of uAs) {
            for (const vB of vBs) {
              const cells = this._checkFrame(uA, vB, w, h, setCoord);
              if (cells) return cells;
            }
          }
        }
      }
    }
    return null;
  }

  _checkFrame(uA, vB, w, h, setCoord) {
    // interior: all AIR
    const interior = [];
    for (let du = 0; du < w; du++) {
      for (let dv = 0; dv < h; dv++) {
        const [x, y, z] = setCoord(uA + du, vB + dv);
        if (y < 1 || y > 120) return null;
        const id = this.world.getBlock(x, y, z);
        if (id !== BLOCK.AIR) return null;
        interior.push([x, y, z]);
      }
    }
    // ring: all OBSIDIAN
    for (let du = -1; du <= w; du++) {
      for (const dv of [-1, h]) {
        const [x, y, z] = setCoord(uA + du, vB + dv);
        if (this.world.getBlock(x, y, z) !== BLOCK.OBSIDIAN) return null;
      }
    }
    for (let dv = 0; dv < h; dv++) {
      for (const du of [-1, w]) {
        const [x, y, z] = setCoord(uA + du, vB + dv);
        if (this.world.getBlock(x, y, z) !== BLOCK.OBSIDIAN) return null;
      }
    }
    return interior;
  }

  setHeldBlock(blockId) {
    this.heldBlock = blockId;
    if (this.viewModelBlock === blockId) return;
    this.viewModelBlock = blockId;
    if (this.viewModel) {
      this.camera.remove(this.viewModel);
      this.viewModel.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      this.viewModel = null;
    }
    if (blockId == null) return;
    const def = BLOCK_DEFS[blockId];
    if (!def) return;

    const THREE = this.THREE;
    const geo = new THREE.BoxGeometry(0.34, 0.34, 0.34);
    // remap box UVs (6 faces × 4 verts, groups: +X,-X,+Y,-Y,+Z,-Z)
    const tileForFace = [def.faces[2], def.faces[2], def.faces[0], def.faces[1], def.faces[2], def.faces[2]];
    const uv = geo.attributes.uv;
    for (let f = 0; f < 6; f++) {
      const rect = uvRect(tileForFace[f]);
      for (let i = 0; i < 4; i++) {
        const vi = f * 4 + i;
        const u = uv.getX(vi), v = uv.getY(vi);
        // BoxGeometry UVs are 0..1 per face
        uv.setXY(vi,
          rect.u0 + (rect.u1 - rect.u0) * u,
          rect.v0 + (rect.v1 - rect.v0) * v
        );
      }
    }
    uv.needsUpdate = true;

    const mat = this._vmMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(0.42, -0.36, -0.62);
    holder.rotation.set(0.1, -0.5, 0.08);
    this.camera.add(holder);
    this.viewModel = holder;
  }

  _vmMaterial() {
    if (!this._vmMat) {
      this._vmMat = new this.THREE.MeshStandardMaterial({
        map: this.maps.albedo,
        normalMap: this.maps.normal,
        roughnessMap: this.maps.rough,
        metalnessMap: this.maps.rough,
        roughness: 1,
        metalness: 1,
        alphaTest: 0.5,
      });
    }
    return this._vmMat;
  }

  swingArm() {
    this._swinging = true;
    this._swingT = 0;
  }

  update(dt, lookDir) {
    const THREE = this.THREE;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this._attackCd = Math.max(0, this._attackCd - dt);
    this._igniteCd = Math.max(0, this._igniteCd - dt);
    const rmbEdge = this.input.consumeMouseButton(2);

    // --- raycast target ---
    const o = this.camera.position;
    const hit = raycastVoxel(this.world, o.x, o.y, o.z, lookDir.x, lookDir.y, lookDir.z, 5.5);
    this.target = hit;

    if (hit) {
      this.outline.visible = true;
      this.outline.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.outline.visible = false;
    }

    // --- melee attack priority (LMB vs mobs) ---
    let attacked = false;
    if (this.mobs && this.input.isDown(0) && this.input.locked && this._attackCd <= 0) {
      const maxDist = hit ? hit.dist + 0.7 : 3.4;
      const res = this.mobs.attackFrom(this.camera, 3, maxDist);
      if (res) {
        attacked = true;
        this._attackCd = 0.55;
        this.swingArm();
        this.sfx.hurt();
        if (this.particles && res.pos) {
          this.particles.burst(res.pos.x, res.pos.y + 1, res.pos.z, BLOCK.NETHERRACK, 8);
        }
      }
    }

    // --- flint & steel: ignite a portal frame ---
    const heldId = this.heldBlock;
    const heldDef = heldId != null ? BLOCK_DEFS[heldId] : null;
    if (heldId === BLOCK.FLINT_STEEL && rmbEdge && this.input.locked &&
        this.cooldown <= 0 && this._igniteCd <= 0) {
      if (hit && this.tryIgnite(hit)) {
        this.cooldown = 0.6;
        this._igniteCd = 0.6;
        this.swingArm();
        this.sfx.portal();
      } else {
        this.cooldown = 0.35;
        this._igniteCd = 0.35;
        this.sfx.deny();
        this.swingArm();
      }
    }

    // --- mining ---
    const mining = !attacked && this.input.isDown(0) && !!hit && this.input.locked;
    if (mining) {
      const same = this.mineTarget &&
        this.mineTarget.x === hit.x && this.mineTarget.y === hit.y && this.mineTarget.z === hit.z;
      if (!same) {
        this.mineTarget = { x: hit.x, y: hit.y, z: hit.z };
        this.mineProgress = 0;
      }
      const def = BLOCK_DEFS[hit.id];
      const hardness = def?.hardness ?? 1;
      if (hardness === Infinity) {
        this.mineProgress = 0;
        this.crack.visible = false;
      } else {
        this.mineProgress += dt / hardness;
        // periodic dig sound
        this._digTimer = (this._digTimer || 0) + dt;
        if (this._digTimer > 0.22) {
          this._digTimer = 0;
          this.sfx.dig(def?.sound || 'stone');
        }
        if (this.mineProgress >= 1) {
          this.mineProgress = 0;
          this.crack.visible = false;
          this.onMineComplete?.(hit.id, hit.x, hit.y, hit.z);
          this.mineTarget = null;
          this.swingArm();
        } else {
          // crack stage
          this.crack.visible = true;
          const stage = Math.min(4, Math.floor(this.mineProgress * 5));
          this.crackMat.map.offset.x = stage * 0.2;
          // place on hit face
          this.crack.position.set(
            hit.x + 0.5 + hit.nx * 0.502,
            hit.y + 0.5 + hit.ny * 0.502,
            hit.z + 0.5 + hit.nz * 0.502
          );
          if (hit.ny === 1) this.crack.rotation.set(-Math.PI / 2, 0, 0);
          else if (hit.ny === -1) this.crack.rotation.set(Math.PI / 2, 0, 0);
          else if (hit.nx !== 0) this.crack.rotation.set(0, hit.nx > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
          else this.crack.rotation.set(0, hit.nz > 0 ? 0 : Math.PI, 0);
        }
      }
    } else {
      this.mineProgress = 0;
      this.mineTarget = null;
      this.crack.visible = false;
    }

    // --- placing (blocks only — items like flint & steel have their own use) ---
    const canPlace = heldDef && (heldDef.kind === 'block' || heldDef.kind === 'plant');
    if (canPlace && this.input.isDown(2) && hit && this.input.locked && this.cooldown <= 0) {
      const px = hit.x + hit.nx;
      const py = hit.y + hit.ny;
      const pz = hit.z + hit.nz;
      const current = this.world.getBlock(px, py, pz);
      const replaceable = current === BLOCK.AIR || current === BLOCK.WATER || isPlant(current);
      if (replaceable) {
        if (this.onPlace?.(px, py, pz)) {
          this.cooldown = 0.18;
          this.swingArm();
        } else {
          this.cooldown = 0.35; // denied (no blocks left, bad spot, …)
        }
      } else {
        this.cooldown = 0.25;
      }
    }

    // --- viewmodel swing + bob ---
    if (this.viewModel) {
      if (this._swinging) {
        this._swingT += dt * 6.5;
        if (this._swingT >= 1) {
          this._swingT = 0;
          this._swinging = false;
        }
      }
      const s = this._swinging ? Math.sin(this._swingT * Math.PI) : 0;
      this.viewModel.position.set(
        0.42 - s * 0.18,
        -0.36 - s * 0.22 + Math.sin(performance.now() * 0.004) * 0.004,
        -0.62 - s * 0.1
      );
      this.viewModel.rotation.set(
        0.1 + s * 0.9,
        -0.5 + s * 0.35,
        0.08 - s * 0.4
      );
    }
  }

  // Returns the block the player would collide with when placing at (x,y,z)
  wouldIntersectPlayer(x, y, z, player) {
    return player.intersectsBlock(x, y, z);
  }
}

function range(a, b) {
  const r = [];
  for (let i = a; i <= b; i++) r.push(i);
  return r;
}

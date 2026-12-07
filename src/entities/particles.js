// Block-break debris particles: pooled instanced cubes tinted by tile average color.

import { BLOCK_DEFS } from '../core/blocks.js';

const MAX = 240;

export class Particles {
  constructor(THREE, scene, tileAvg) {
    this.THREE = THREE;
    this.tileAvg = tileAvg;
    const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = MAX;
    scene.add(this.mesh);
    this.mesh.visible = false;

    this.items = [];
    for (let i = 0; i < MAX; i++) {
      this.items.push({
        alive: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0,
        size: 1,
        rot: 0,
        rv: 0,
      });
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this._e = new THREE.Euler();
    this.cursor = 0;
  }

  burst(x, y, z, blockId, count = 14) {
    const def = BLOCK_DEFS[blockId];
    if (!def) return;
    const tile = Array.isArray(def.faces) ? def.faces[2] : 0;
    const avg = this.tileAvg[tile] || [128, 128, 128];
    for (let i = 0; i < count; i++) {
      const p = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % MAX;
      p.alive = true;
      p.x = x + 0.15 + Math.random() * 0.7;
      p.y = y + 0.15 + Math.random() * 0.7;
      p.z = z + 0.15 + Math.random() * 0.7;
      p.vx = (Math.random() - 0.5) * 3.4;
      p.vy = Math.random() * 4.2 + 1.2;
      p.vz = (Math.random() - 0.5) * 3.4;
      p.life = 0.7 + Math.random() * 0.55;
      p.maxLife = p.life;
      p.size = 0.5 + Math.random() * 0.9;
      p.rot = Math.random() * Math.PI * 2;
      p.rv = (Math.random() - 0.5) * 12;
      const jitter = 0.85 + Math.random() * 0.3;
      this.mesh.setColorAt(this.cursor === 0 ? MAX - 1 : this.cursor - 1,
        this._c.setRGB(
          (avg[0] / 255) * jitter,
          (avg[1] / 255) * jitter,
          (avg[2] / 255) * jitter
        ));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(dt) {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      const p = this.items[i];
      if (!p.alive) {
        this._m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this._m);
        continue;
      }
      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this._m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this._m);
        continue;
      }
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.rv * dt;
      // cheap ground stop
      if (p.vy < 0 && p.y < Math.floor(p.y) + 0.05) {
        p.y = Math.floor(p.y) + 0.05;
        p.vy *= -0.35;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const fade = Math.min(1, p.life / 0.25);
      const s = p.size * fade;
      this._e.set(p.rot, p.rot * 0.7, p.rot * 0.4);
      this._q.setFromEuler(this._e);
      this._v.set(p.x, p.y, p.z);
      this._s.set(s, s, s);
      this._m.compose(this._v, this._q, this._s);
      this.mesh.setMatrixAt(i, this._m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}

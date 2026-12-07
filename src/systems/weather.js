// Weather: rain/snow streaks that follow the camera, storm flashes + thunder.

import * as THREE from 'three';

const RAIN_COUNT = 2400;
const SNOW_COUNT = 1400;
const AREA = 46;       // half-extent of the rain box around the player
const RAIN_SPEED = 34;
const SNOW_SPEED = 4.5;

export class WeatherSystem {
  constructor(scene) {
    this.scene = scene;
    this.intensity = 0;      // 0..1 target
    this.current = 0;        // smoothed
    this.state = 'clear';    // clear | rain | storm
    this.nextChange = 60 + Math.random() * 90;
    this.flashTimer = 0;
    this.thunderTimer = 0;
    this.biomeSnow = false;

    this.rain = this._makeStreaks(RAIN_COUNT, 0.55, 0.65, 0.75, 0.5);
    this.snow = this._makeFlakes(SNOW_COUNT);
    this.scene.add(this.rain);
    this.scene.add(this.snow);
    this.rain.visible = false;
    this.snow.visible = false;

    this._offsets = new Float32Array(RAIN_COUNT * 3); // per-drop phase offsets
    for (let i = 0; i < RAIN_COUNT * 3; i++) this._offsets[i] = Math.random();
    this._snowOffsets = new Float32Array(SNOW_COUNT * 3);
    for (let i = 0; i < SNOW_COUNT * 3; i++) this._snowOffsets[i] = Math.random();
  }

  _makeStreaks(count, r, g, b, opacity) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 6); // line segments
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(r, g, b),
      transparent: true,
      opacity,
      depthWrite: false,
      fog: true,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    return lines;
  }

  _makeFlakes(count) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.14,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    return pts;
  }

  /** Force a weather state ('clear' | 'rain' | 'storm'). */
  setState(state) {
    if (state === this.state) return;
    this.state = state;
    this.intensity = state === 'clear' ? 0 : state === 'rain' ? 0.55 : 1;
    this.nextChange = 45 + Math.random() * 90;
    this.onStateChange?.(state);
  }

  setSnow(biomeSnow) { this.biomeSnow = !!biomeSnow; }

  update(dt, cameraPos, cameraYaw, sfx, sky) {
    // suspended (e.g. inside the Nether): force everything off
    if (this.suspended) {
      this.current = 0;
      this.intensity = 0;
      this.rain.visible = false;
      this.snow.visible = false;
      if (sky) sky.setRain(0);
      if (sfx) sfx.setRain(false);
      return;
    }

    // weather state machine
    this.nextChange -= dt;
    if (this.nextChange <= 0) {
      const roll = Math.random();
      if (this.state === 'clear') {
        this.setState(roll < 0.55 ? 'rain' : 'storm');
      } else {
        this.setState('clear');
      }
    }

    this.current += (this.intensity - this.current) * Math.min(1, dt * 0.4);
    const on = this.current > 0.02;

    if (sky) sky.setRain(this.state === 'storm' ? this.current : this.current * 0.7);
    if (sfx) sfx.setRain(on, this.state === 'storm' ? 1 : 0.7);

    // thunder
    if (this.state === 'storm' && this.current > 0.4) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 4 + Math.random() * 9;
        if (sky) sky.flash(0.7 + Math.random() * 0.3);
        if (sfx) sfx.thunder(0.4 + Math.random() * 0.6);
      }
    }

    if (!on) {
      this.rain.visible = false;
      this.snow.visible = false;
      return;
    }

    const t = performance.now() * 0.001;
    const px = cameraPos.x, py = cameraPos.y, pz = cameraPos.z;
    const sin = Math.sin(cameraYaw), cos = Math.cos(cameraYaw);

    if (this.biomeSnow) {
      // snow: slow drifting points
      this.rain.visible = false;
      this.snow.visible = true;
      this.snow.material.opacity = 0.85 * this.current;
      const pos = this.snow.geometry.attributes.position.array;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const ox = this._snowOffsets[i * 3];
        const oy = this._snowOffsets[i * 3 + 1];
        const oz = this._snowOffsets[i * 3 + 2];
        const fall = ((oy - t * SNOW_SPEED * 0.06) % 1 + 1) % 1;
        const x = px + (ox * 2 - 1) * AREA + Math.sin(t * 0.8 + oz * 20) * 1.5;
        const y = py - 12 + (1 - fall) * 34;
        const z = pz + (oz * 2 - 1) * AREA + Math.cos(t * 0.7 + ox * 20) * 1.5;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
      return;
    }

    // rain: line streaks falling with a slight wind slant
    this.snow.visible = false;
    this.rain.visible = true;
    this.rain.material.opacity = 0.5 * this.current;
    const pos = this.rain.geometry.attributes.position.array;
    const slant = 0.35; // wind
    for (let i = 0; i < RAIN_COUNT; i++) {
      const ox = this._offsets[i * 3];
      const oy = this._offsets[i * 3 + 1];
      const oz = this._offsets[i * 3 + 2];
      const fall = ((oy - t * RAIN_SPEED / 48) % 1 + 1) % 1;
      // anchor around the camera, slightly rotated with view direction
      const lx = (ox * 2 - 1) * AREA;
      const lz = (oz * 2 - 1) * AREA;
      const x = px + lx * cos - lz * sin + fall * slant * 8;
      const y = py + 16 - fall * 40;
      const z = pz + lx * sin + lz * cos;
      const i6 = i * 6;
      pos[i6] = x;
      pos[i6 + 1] = y;
      pos[i6 + 2] = z;
      pos[i6 + 3] = x + slant;
      pos[i6 + 4] = y - 1.4;
      pos[i6 + 5] = z;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  get raining() { return this.current > 0.1; }

  dispose() {
    this.scene.remove(this.rain);
    this.scene.remove(this.snow);
    this.rain.geometry.dispose();
    this.rain.material.dispose();
    this.snow.geometry.dispose();
    this.snow.material.dispose();
  }
}

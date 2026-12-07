// Sky: shader dome with atmosphere gradient, sun disc, volumetric-ish clouds,
// stars and moon; drives sun light, ambient, and fog colors over a day cycle.

import { sharedUniforms } from './materials.js';

const DAY_LENGTH = 480; // seconds per full day cycle

export class SkySystem {
  constructor(THREE, scene, renderer) {
    this.THREE = THREE;
    this.scene = scene;
    this.time = 0.11; // 0..1, 0=sunrise, 0.25=noon, 0.5=sunset, 0.75=midnight
    this.paused = false;
    this.dim = 'overworld';
    this.rain = 0;
    this.flashT = 0;
    this._endApplied = false;

    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.sunColor = new THREE.Color(1, 1, 1);

    // --- sky dome ---
    this.uniforms = {
      uSunDir: { value: this.sunDir },
      uTime: { value: 0 },
      uDay: { value: 1 },
      uNether: { value: 0 },
      uEnd: { value: 0 },
      uRain: { value: 0 },
    };

    const geo = new THREE.SphereGeometry(480, 48, 32);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_Position.z = gl_Position.w; // push to far plane
        }
      `,
      fragmentShader: /* glsl */`
        varying vec3 vDir;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uDay;
        uniform float uNether;
        uniform float uEnd;
        uniform float uRain;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float hash31(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * vnoise(p);
            p = p * 2.02 + vec2(17.3, 9.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = dir.y;
          float sunDot = dot(dir, uSunDir);
          float elev = uSunDir.y; // sun elevation -1..1

          // ---- nether: dark red expanse with a molten glow near the horizon ----
          if (uNether > 0.5) {
            float glowLow = smoothstep(0.55, -0.35, h);
            float haze = fbm(dir.xz * 3.0 + uTime * 0.01) * 0.15;
            vec3 deep = vec3(0.055, 0.008, 0.006);
            vec3 hot  = vec3(0.45, 0.07, 0.03);
            vec3 sky = mix(deep, hot, glowLow * (0.65 + haze));
            // dim embers drifting upward
            float ember = step(0.9975, hash31(floor(dir * 220.0 + vec3(0.0, uTime * 2.0, 0.0))));
            sky += vec3(1.0, 0.45, 0.12) * ember * 0.5;
            gl_FragColor = vec4(sky, 1.0);
            #include <colorspace_fragment>
            return;
          }

          // ---- the End: void black with permanent stars & a violet haze ----
          if (uEnd > 0.5) {
            float h2 = dir.y;
            vec3 deep = vec3(0.008, 0.004, 0.016);
            vec3 haze = vec3(0.05, 0.02, 0.09);
            float glowE = smoothstep(0.6, -0.4, h2);
            vec3 sky = mix(deep, haze, glowE * 0.7);
            // permanent stars
            vec3 sp = dir * 200.0;
            vec3 ip = floor(sp);
            float star = hash31(ip);
            if (star > 0.996) {
              vec3 fp = fract(sp) - 0.5;
              float d = length(fp);
              float b = smoothstep(0.42, 0.0, d) * (star - 0.996) / 0.004;
              float tw = 0.7 + 0.3 * sin(uTime * 2.0 + star * 80.0);
              sky += vec3(0.9, 0.85, 1.0) * b * tw * 1.3;
            }
            // faint violet nebula bands
            float neb = fbm(dir.xz * 2.4 + vec2(40.0, 90.0));
            sky += vec3(0.06, 0.02, 0.1) * smoothstep(0.5, 0.8, neb) * (0.4 + glowE);
            gl_FragColor = vec4(sky, 1.0);
            #include <colorspace_fragment>
            return;
          }

          // ---- atmosphere gradient ----
          vec3 dayZenith  = vec3(0.18, 0.42, 0.86);
          vec3 dayHorizon = vec3(0.66, 0.80, 0.95);
          vec3 duskHorizon = vec3(1.00, 0.52, 0.28);
          vec3 duskZenith = vec3(0.20, 0.24, 0.52);
          vec3 nightZenith = vec3(0.012, 0.02, 0.055);
          vec3 nightHorizon = vec3(0.04, 0.06, 0.12);

          float dayAmt = smoothstep(-0.06, 0.16, elev);
          float duskAmt = (1.0 - abs(elev) * 4.0);
          duskAmt = clamp(duskAmt, 0.0, 1.0) * dayAmt;

          vec3 zenith = mix(nightZenith, dayZenith, dayAmt);
          vec3 horizon = mix(nightHorizon, dayHorizon, dayAmt);
          horizon = mix(horizon, duskHorizon, duskAmt * 0.85);
          zenith = mix(zenith, duskZenith, duskAmt * 0.5);

          float t = pow(clamp(1.0 - h, 0.0, 1.0), 2.2);
          vec3 sky = mix(zenith, horizon, t);
          if (h < 0.0) {
            sky = mix(horizon, mix(horizon, vec3(0.10, 0.13, 0.12), 0.6), clamp(-h * 4.0, 0.0, 1.0));
          }

          // ---- sun disc + glow ----
          float sunSize = 0.9993;
          float disc = smoothstep(sunSize, 0.9997, sunDot);
          float glow = pow(max(sunDot, 0.0), 350.0) * 1.2
                     + pow(max(sunDot, 0.0), 40.0) * 0.35
                     + pow(max(sunDot, 0.0), 8.0) * 0.14;
          vec3 sunTint = mix(vec3(1.0, 0.55, 0.28), vec3(1.0, 0.96, 0.88), smoothstep(0.0, 0.35, elev));
          sky += sunTint * glow * dayAmt;
          sky += vec3(1.0, 0.98, 0.92) * disc * 6.0 * smoothstep(-0.04, 0.06, elev);

          // ---- moon (opposite the sun) ----
          float moonDot = dot(dir, -uSunDir);
          float moonDisc = smoothstep(0.9995, 0.9998, moonDot);
          float moonGlow = pow(max(moonDot, 0.0), 200.0) * 0.2;
          float nightAmt = 1.0 - smoothstep(-0.1, 0.1, elev);
          sky += vec3(0.85, 0.9, 1.0) * moonDisc * 1.6 * nightAmt;
          sky += vec3(0.5, 0.6, 0.8) * moonGlow * nightAmt;

          // ---- stars ----
          if (nightAmt > 0.02 && h > -0.05) {
            vec3 sp = dir * 180.0;
            vec3 ip = floor(sp);
            float star = hash31(ip);
            if (star > 0.9965) {
              vec3 fp = fract(sp) - 0.5;
              float d = length(fp);
              float tw = 0.6 + 0.4 * sin(uTime * 3.0 + star * 90.0);
              float b = smoothstep(0.45, 0.0, d) * (star - 0.9965) / 0.0035;
              sky += vec3(0.9, 0.95, 1.0) * b * tw * nightAmt * 1.4;
            }
          }

          // ---- clouds (two layers projected on a plane) ----
          if (h > 0.015) {
            vec2 cp = dir.xz / (h + 0.12);
            float day = smoothstep(-0.1, 0.25, elev);

            // layer 1: soft cumulus
            vec2 p1 = cp * 1.4 + vec2(uTime * 0.006, uTime * 0.0025);
            float n1 = fbm(p1);
            float cov1 = smoothstep(0.52, 0.78, n1);
            // layer 2: high wisps
            vec2 p2 = cp * 3.2 + vec2(-uTime * 0.011, uTime * 0.004) + 40.0;
            float n2 = fbm(p2);
            float cov2 = smoothstep(0.60, 0.85, n2) * 0.55;

            float cov = clamp(cov1 + cov2, 0.0, 1.0);
            // fade clouds near horizon; storm thickens the cloud deck
            cov *= smoothstep(0.015, 0.12, h);
            cov *= 1.0 + uRain * 0.65;
            cov = clamp(cov, 0.0, 1.0);

            // shading: brighter toward the sun
            float lit = 0.55 + 0.45 * pow(max(sunDot, 0.0), 2.0);
            vec3 cloudDay = mix(vec3(0.62, 0.66, 0.72), vec3(1.04, 1.02, 1.0), lit);
            vec3 cloudDusk = mix(vec3(0.45, 0.34, 0.38), vec3(1.0, 0.62, 0.45), lit);
            vec3 cloudNight = vec3(0.05, 0.06, 0.10);
            vec3 cloudCol = mix(cloudNight, cloudDay, day);
            cloudCol = mix(cloudCol, cloudDusk, duskAmt * 0.8);

            sky = mix(sky, cloudCol, cov * (0.35 + 0.6 * day));
          }

          gl_FragColor = vec4(sky, 1.0);
          // rain dims and cools the whole sky
          gl_FragColor.rgb *= (1.0 - uRain * 0.45);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.33))), uRain * 0.25);
          #include <colorspace_fragment>
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);

    // ---- lighting ----
    this.sun = new THREE.DirectionalLight(0xffffff, 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.near = 1;
    sc.far = 260;
    sc.left = -70; sc.right = 70;
    sc.top = 70; sc.bottom = -70;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 0.7);
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.12);
    scene.add(this.ambient);

    // fog
    scene.fog = new THREE.FogExp2(0xbfd8f0, 0.0075);
    this.fog = scene.fog;

    sharedUniforms.uSunDir.value = this.sunDir;
    sharedUniforms.uSunColor.value = this.sunColor;

    this._horizonCol = new THREE.Color();
    this._zenithCol = new THREE.Color();
  }

  update(dt, cameraPos, inWater) {
    if (!this.paused && this.dim === 'overworld') {
      this.time = (this.time + dt / DAY_LENGTH) % 1;
    }
    const t = this.time;

    // sun direction: rises in +X, sets in -X, tilted toward +Z
    const ang = t * Math.PI * 2;
    this.sunDir.set(Math.cos(ang), Math.sin(ang), 0.28 * Math.cos(ang * 0.5)).normalize();

    const elev = this.sunDir.y;
    const dayAmt = smoothstep(-0.06, 0.16, elev);
    const duskAmt = clamp01(1 - Math.abs(elev) * 4) * dayAmt;
    const nightAmt = 1 - smoothstep(-0.1, 0.1, elev);

    // lightning flash decay
    if (this.flashT > 0) this.flashT = Math.max(0, this.flashT - dt * 3.5);

    if (this.dim === 'nether') {
      this._updateNether(dt, cameraPos);
      return;
    }
    if (this.dim === 'end') {
      this._updateEnd(dt, cameraPos);
      return;
    }

    // sun light color/intensity (storm dims the sun)
    const stormDim = 1 - this.rain * 0.75;
    const warm = new this.THREE.Color(1.0, 0.55, 0.3);
    const white = new this.THREE.Color(1.0, 0.97, 0.9);
    this.sunColor.copy(warm).lerp(white, smoothstep(0.0, 0.35, elev));
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = 3.4 * dayAmt * stormDim;
    if (this.flashT > 0) this.sun.intensity += this.flashT * 4.0;

    // moon light
    if (nightAmt > 0.02) {
      this.sun.intensity = Math.max(this.sun.intensity, 0.22 * nightAmt * stormDim);
      if (dayAmt < 0.15) {
        this.sun.color.setRGB(0.55, 0.65, 0.95);
        this.sunColor.setRGB(0.55, 0.65, 0.95);
      }
    }

    // shadow camera follows player — light comes from the sun by day,
    // from the moon (opposite direction) at night
    const focus = cameraPos;
    if (!this._lightDir) this._lightDir = this.sunDir.clone();
    if (elev > -0.02) this._lightDir.copy(this.sunDir);
    else this._lightDir.copy(this.sunDir).negate();
    this.sun.position.set(
      focus.x + this._lightDir.x * 120,
      focus.y + this._lightDir.y * 120,
      focus.z + this._lightDir.z * 120
    );
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();

    // ambient levels (storm darkens ambient too)
    this.hemi.intensity = (0.18 + 0.62 * dayAmt) * (1 - this.rain * 0.55);
    this.hemi.color.setRGB(
      0.55 + 0.25 * dayAmt + 0.2 * duskAmt,
      0.65 + 0.2 * dayAmt,
      0.85 + 0.15 * dayAmt - 0.2 * duskAmt
    );
    this.ambient.intensity = (0.05 + 0.1 * dayAmt) * (1 - this.rain * 0.5);
    if (this.flashT > 0) this.ambient.intensity += this.flashT * 0.5;

    // fog color ≈ horizon color; storms grey it out
    const fogDay = this._horizonCol.setRGB(0.66, 0.8, 0.95);
    const fogDusk = new this.THREE.Color(0.95, 0.55, 0.34);
    const fogNight = new this.THREE.Color(0.03, 0.045, 0.09);
    fogDay.lerp(fogDusk, duskAmt * 0.85).lerp(fogNight, nightAmt);
    if (this.rain > 0) {
      const grey = this._stormCol || (this._stormCol = new this.THREE.Color());
      grey.setRGB(0.35, 0.38, 0.44);
      fogDay.lerp(grey, this.rain * 0.85);
    }
    if (inWater) {
      this.fog.color.setRGB(0.05, 0.22, 0.35);
      this.fog.density = 0.055;
    } else {
      this.fog.color.copy(fogDay);
      this.fog.density = 0.0075 + this.rain * 0.004;
    }
    if (this.flashT > 0) {
      this.fog.color.lerp(this._flashCol || (this._flashCol = new this.THREE.Color(0.8, 0.85, 1)), this.flashT * 0.7);
    }

    // uniforms
    this.uniforms.uTime.value += dt;
    this.uniforms.uDay.value = dayAmt;
    this.uniforms.uRain.value = this.rain;
    sharedUniforms.uTime.value += dt;
    sharedUniforms.uDayFactor.value = Math.max(dayAmt, 0.08) * (1 - this.rain * 0.5);
    sharedUniforms.uSunColor.value.copy(this.sunColor);

    // sky dome follows camera horizontally (and vertically)
    this.mesh.position.copy(cameraPos);
  }

  _updateNether(dt, cameraPos) {
    // fixed dim red lighting; no day cycle
    this.sunDir.set(0.3, 0.8, 0.5).normalize();
    this.sun.color.setRGB(1.0, 0.45, 0.3);
    this.sunColor.setRGB(1.0, 0.45, 0.3);
    this.sun.intensity = 0.55;

    const focus = cameraPos;
    this.sun.position.set(focus.x + 60, focus.y + 120, focus.z + 40);
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();

    this.hemi.intensity = 0.5;
    this.hemi.color.setRGB(0.75, 0.22, 0.14);
    this.hemi.groundColor.setRGB(0.15, 0.03, 0.02);
    this.ambient.intensity = 0.3;
    this.ambient.color.setRGB(0.45, 0.12, 0.08);

    this.fog.color.setRGB(0.28, 0.05, 0.03);
    this.fog.density = 0.016;

    this.uniforms.uTime.value += dt;
    this.uniforms.uDay.value = 1;
    this.uniforms.uNether.value = 1;
    sharedUniforms.uTime.value += dt;
    sharedUniforms.uDayFactor.value = 0.85;
    sharedUniforms.uSunColor.value.copy(this.sunColor);

    this.mesh.position.copy(cameraPos);
  }

  _updateEnd(dt, cameraPos) {
    this.sunDir.set(0.3, 0.8, 0.5).normalize();
    this.sun.color.setRGB(0.55, 0.4, 0.8);
    this.sunColor.setRGB(0.55, 0.4, 0.8);
    this.sun.intensity = 0.35;

    const focus = cameraPos;
    this.sun.position.set(focus.x + 60, focus.y + 120, focus.z + 40);
    this.sun.target.position.copy(focus);
    this.sun.target.updateMatrixWorld();

    this.hemi.intensity = 0.32;
    this.hemi.color.setRGB(0.4, 0.3, 0.55);
    this.hemi.groundColor.setRGB(0.06, 0.04, 0.1);
    this.ambient.intensity = 0.22;
    this.ambient.color.setRGB(0.3, 0.22, 0.42);

    this.fog.color.setRGB(0.03, 0.015, 0.055);
    this.fog.density = 0.006;

    this.uniforms.uTime.value += dt;
    this.uniforms.uDay.value = 1;
    this.uniforms.uNether.value = 0;
    this.uniforms.uEnd.value = 1;
    sharedUniforms.uTime.value += dt;
    sharedUniforms.uDayFactor.value = 0.7;
    sharedUniforms.uSunColor.value.copy(this.sunColor);

    this.mesh.position.copy(cameraPos);
  }

  /** Switch between overworld / nether / end appearance. */
  setDimension(dim) {
    if (dim === this.dim) return;
    this.dim = dim;
    this.uniforms.uNether.value = dim === 'nether' ? 1 : 0;
    this.uniforms.uEnd.value = dim === 'end' ? 1 : 0;
    if (dim === 'overworld') {
      // restore hemisphere ground color (nether/end mutate it)
      this.hemi.groundColor.setRGB(0.353, 0.314, 0.251);
      this.fog.density = 0.0075;
      this.sun.shadow.autoUpdate = true;
    } else {
      this.sun.shadow.autoUpdate = false;
    }
  }

  /** Rain/storm intensity 0..1. */
  setRain(amount) {
    this.rain = clamp01(amount);
  }

  /** Trigger a lightning flash (0..1 strength). */
  flash(strength = 1) {
    this.flashT = Math.max(this.flashT, clamp01(strength));
  }

  // approximate sky color for ambient probes / HUD
  get dayFactor() {
    const elev = this.sunDir.y;
    return smoothstep(-0.06, 0.16, elev);
  }
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

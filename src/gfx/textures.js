// Procedural PBR texture atlas builder.
// Generates albedo, normal, and roughness/metalness atlases (2048x2048, 8x8 grid of
// 256px cells with 240px content + 8px extruded border to reduce mip bleeding),
// plus HUD icons, average colors for particles, and a crack-progress strip.

import { Noise, mulberry32 } from '../core/noise.js';
import { TILE, BLOCK_DEFS } from '../core/blocks.js';

export const ATLAS_SIZE = 2048;
export const CELL = 256;
export const PAD = 8;
export const CONTENT = 240;
export const TILES_PER_ROW = 8;

const nz = new Noise(90210);

// ---------------------------------------------------------------------------
// Tile buffer: albedo pixels + height (for normal gen) + rough/metal channels
// ---------------------------------------------------------------------------
class TileBuf {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CONTENT;
    this.canvas.height = CONTENT;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.img = this.ctx.createImageData(CONTENT, CONTENT);
    this.d = this.img.data;
    this.h = new Float32Array(CONTENT * CONTENT);
    this.rough = new Float32Array(CONTENT * CONTENT).fill(0.92);
    this.metal = new Float32Array(CONTENT * CONTENT);
  }

  px(x, y, r, g, b, a = 255, height = 0.5, rough = null, metal = null) {
    if (x < 0 || y < 0 || x >= CONTENT || y >= CONTENT) return;
    const i = (y * CONTENT + x);
    const p = i * 4;
    this.d[p] = r; this.d[p + 1] = g; this.d[p + 2] = b; this.d[p + 3] = a;
    this.h[i] = height;
    if (rough !== null) this.rough[i] = rough;
    if (metal !== null) this.metal[i] = metal;
  }

  get(x, y) {
    x = Math.max(0, Math.min(CONTENT - 1, x | 0));
    y = Math.max(0, Math.min(CONTENT - 1, y | 0));
    const p = (y * CONTENT + x) * 4;
    return [this.d[p], this.d[p + 1], this.d[p + 2], this.d[p + 3]];
  }
}

function makeRand(seed) { return mulberry32(seed); }
function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }

// ---------------------------------------------------------------------------
// Painters
// ---------------------------------------------------------------------------

function paintStone(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const base = nz.fbm2(x * 0.035, y * 0.035, 5);
      const crack = 1 - Math.abs(nz.fbm2(x * 0.05 + 40, y * 0.05 + 40, 4));
      let v = 118 + base * 34;
      let height = 0.5 + base * 0.25;
      if (crack > 0.93) {
        const c = (crack - 0.93) / 0.07;
        v -= c * 42;
        height -= c * 0.28;
      }
      const speck = nz.noise2(x * 0.7, y * 0.7);
      v += speck * 9;
      const bluish = base * 4;
      buf.px(x, y, clamp255(v - bluish * 0.4), clamp255(v), clamp255(v + bluish), 255, height);
    }
  }
}

function paintDirtInto(buf, seedOff = 0) {
  const rnd = makeRand(1234 + seedOff);
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.045 + seedOff, y * 0.045, 5);
      const n2 = nz.noise2(x * 0.22, y * 0.22);
      let r = 124 + n * 30 + n2 * 14;
      let g = 88 + n * 24 + n2 * 11;
      let b = 62 + n * 18 + n2 * 9;
      let height = 0.5 + n * 0.22 + n2 * 0.1;
      if (n < -0.34) { r *= 0.8; g *= 0.8; b *= 0.8; height -= 0.1; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height);
    }
  }
  for (let i = 0; i < 60; i++) {
    const cx = rnd() * CONTENT, cy = rnd() * CONTENT;
    const rad = 2 + rnd() * 5;
    const tone = 0.75 + rnd() * 0.55;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) {
      for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d > rad) continue;
        const [r, g, b, a] = buf.get(x, y);
        const edge = d > rad - 1 ? 0.7 : 1;
        const lift = 1 - (d / rad) * 0.25;
        buf.px(x, y,
          clamp255(r * tone * edge * lift + 14),
          clamp255(g * tone * edge * lift + 12),
          clamp255(b * tone * edge * lift + 10),
          a, 0.62 + (1 - d / rad) * 0.25);
      }
    }
  }
}

function paintGrassTop(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.05, y * 0.05, 5);
      const n2 = nz.noise2(x * 0.3, y * 0.3);
      let r = 74 + n * 26 + n2 * 16;
      let g = 132 + n * 34 + n2 * 22;
      let b = 52 + n * 18 + n2 * 10;
      let height = 0.5 + n * 0.2 + n2 * 0.12;
      if (n < -0.3) { r += 14; g -= 8; b += 4; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.88);
    }
  }
  const rnd = makeRand(777);
  for (let i = 0; i < 900; i++) {
    const x = rnd() * CONTENT;
    const y = rnd() * CONTENT;
    const len = 3 + rnd() * 6;
    const dx = (rnd() - 0.5) * 2.4;
    const tone = 0.72 + rnd() * 0.6;
    for (let s = 0; s < len; s++) {
      const px = Math.round(x + dx * (s / len));
      const py = Math.round(y + s);
      const [r, g, b, a] = buf.get(px, py);
      buf.px(px, py,
        clamp255(r * 0.55 + 30 * tone),
        clamp255(g * 0.55 + 70 * tone),
        clamp255(b * 0.55 + 22 * tone),
        a, 0.68, 0.85);
    }
  }
}

function paintGrassSide(buf) {
  paintDirtInto(buf, 5);
  for (let x = 0; x < CONTENT; x++) {
    const edge = 34 + nz.fbm2(x * 0.04, 3.7, 4) * 26;
    for (let y = 0; y < CONTENT; y++) {
      if (y > edge) continue;
      const n = nz.fbm2(x * 0.06, y * 0.06, 4);
      const depth = 1 - y / Math.max(edge, 1);
      let r = 70 + n * 24;
      let g = 128 + n * 32;
      let b = 50 + n * 16;
      if (y < 6) { r += 12; g += 22; b += 6; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.55 + depth * 0.18, 0.86);
    }
    const strands = Math.floor(nz.noise2(x * 0.3, 9.1) * 3 + 3);
    for (let s = 0; s < strands; s++) {
      if (nz.noise2(x * 0.5 + s * 13, 4.2) < 0.25) continue;
      const ext = 4 + Math.abs(nz.noise2(x * 0.2 + s, 17)) * 16;
      for (let y = edge; y < edge + ext; y++) {
        const fade = 1 - (y - edge) / ext;
        if (fade < 0.25) break;
        const yy = Math.round(y);
        const [r, g, b, a] = buf.get(x, yy);
        if (a < 10) continue;
        buf.px(x, yy,
          clamp255(r * (1 - fade) + 66 * fade),
          clamp255(g * (1 - fade) + 122 * fade),
          clamp255(b * (1 - fade) + 48 * fade),
          a, 0.6, 0.86);
      }
    }
  }
}

function paintSand(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const grain = nz.noise2(x * 0.9, y * 0.9);
      const dune = Math.sin((y + nz.fbm2(x * 0.02, y * 0.02, 3) * 30) * 0.09);
      const n = nz.fbm2(x * 0.03, y * 0.03, 4);
      let v = 216 + grain * 16 + dune * 8 + n * 10;
      let r = v, g = v - 14 + n * 6, b = v - 52 + n * 8;
      if (grain > 0.72) { r -= 30; g -= 26; b -= 18; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + grain * 0.16 + dune * 0.1, 0.95);
    }
  }
}

function paintLogSide(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const ridge = nz.fbm2(x * 0.14, y * 0.02, 4);
      const ridge2 = nz.noise2(x * 0.4, y * 0.05);
      const crack = 1 - Math.abs(nz.fbm2(x * 0.1 + 7, y * 0.015 + 3, 3));
      let r = 96 + ridge * 34 + ridge2 * 14;
      let g = 72 + ridge * 26 + ridge2 * 11;
      let b = 46 + ridge * 18 + ridge2 * 8;
      let height = 0.5 + ridge * 0.3 + ridge2 * 0.12;
      if (crack > 0.9) {
        const c = (crack - 0.9) / 0.1;
        r -= c * 55; g -= c * 44; b -= c * 30;
        height -= c * 0.3;
      }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.9);
    }
  }
}

function paintLogTop(buf) {
  const cx = CONTENT / 2, cy = CONTENT / 2;
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const dx = x - cx, dy = y - cy;
      const warp = nz.fbm2(x * 0.04, y * 0.04, 3) * 9;
      const d = Math.sqrt(dx * dx + dy * dy) + warp;
      const ring = Math.sin(d * 0.32);
      const grain = nz.noise2(x * 0.5, y * 0.5);
      let r = 178 + ring * 22 + grain * 12;
      let g = 142 + ring * 18 + grain * 10;
      let b = 92 + ring * 14 + grain * 8;
      let height = 0.55 + ring * 0.08;
      if (d > 104) {
        const ridge = nz.fbm2(x * 0.14, y * 0.14, 4);
        r = 92 + ridge * 34; g = 70 + ridge * 26; b = 44 + ridge * 18;
        height = 0.62 + ridge * 0.25;
      }
      const ang = Math.atan2(dy, dx);
      const spoke = Math.abs(Math.sin(ang * 3 + d * 0.02));
      if (d < 95 && spoke > 0.985 && d > 8) { r -= 40; g -= 34; b -= 24; height -= 0.2; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.88);
    }
  }
}

function paintLeaves(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const clump = nz.fbm2(x * 0.07, y * 0.07, 4);
      const fine = nz.noise2(x * 0.45, y * 0.45);
      const holes = nz.fbm2(x * 0.09 + 50, y * 0.09 + 50, 3);
      if (holes > 0.16 && clump < 0.34) {
        buf.px(x, y, 0, 0, 0, 0, 0.5, 0.9);
        continue;
      }
      let r = 44 + clump * 30 + fine * 22;
      let g = 104 + clump * 46 + fine * 34;
      let b = 40 + clump * 20 + fine * 14;
      if (fine > 0.55) { g += 36; r += 18; }
      if (Math.abs(clump) < 0.05) { r *= 0.75; g *= 0.7; b *= 0.75; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + clump * 0.3, 0.85);
    }
  }
}

function paintPlanks(buf) {
  const rnd = makeRand(4242);
  const boardH = 60;
  const seams = [];
  for (let b = 0; b < 4; b++) seams.push(60 + rnd() * 180);
  for (let y = 0; y < CONTENT; y++) {
    const board = Math.floor(y / boardH);
    const by = y % boardH;
    const tint = ((board * 37) % 21) - 10;
    for (let x = 0; x < CONTENT; x++) {
      const grain = nz.fbm2(x * 0.03 + board * 10, y * 0.22, 4);
      const fine = nz.noise2(x * 0.5, y * 0.35 + board * 7);
      let r = 168 + grain * 26 + tint + fine * 12;
      let g = 132 + grain * 22 + tint + fine * 10;
      let b = 84 + grain * 16 + tint * 0.6 + fine * 8;
      let height = 0.55 + grain * 0.14;
      if (by < 3 || by > boardH - 4) { r *= 0.55; g *= 0.55; b *= 0.55; height = 0.2; }
      const sx = (x + seams[board]) % 240;
      if (sx < 3) { r *= 0.6; g *= 0.6; b *= 0.6; height -= 0.2; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.82);
    }
  }
  for (let i = 0; i < 3; i++) {
    const kx = rnd() * CONTENT, ky = rnd() * CONTENT;
    const kr = 6 + rnd() * 7;
    for (let y = Math.floor(ky - kr); y <= ky + kr; y++) {
      for (let x = Math.floor(kx - kr * 1.6); x <= kx + kr * 1.6; x++) {
        const d = Math.hypot((x - kx) / 1.6, y - ky);
        if (d > kr) continue;
        const [r, g, b, a] = buf.get(x, y);
        const k = 1 - d / kr;
        buf.px(x, y,
          clamp255(r * (1 - k * 0.5) - 20 * k),
          clamp255(g * (1 - k * 0.5) - 16 * k),
          clamp255(b * (1 - k * 0.5) - 10 * k),
          a, 0.5 - k * 0.1, 0.8);
      }
    }
  }
}

function paintVoronoiStones(buf, count, seed, opts) {
  const rnd = makeRand(seed);
  const pts = [];
  for (let i = 0; i < count; i++) pts.push([rnd() * CONTENT, rnd() * CONTENT, rnd()]);
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      let d1 = 1e9, d2 = 1e9, id1 = 0;
      for (let i = 0; i < pts.length; i++) {
        let dx = Math.abs(x - pts[i][0]);
        let dy = Math.abs(y - pts[i][1]);
        if (dx > CONTENT / 2) dx = CONTENT - dx;
        if (dy > CONTENT / 2) dy = CONTENT - dy;
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; id1 = i; }
        else if (d < d2) { d2 = d; }
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const grain = nz.noise2(x * 0.6, y * 0.6);
      const n = nz.fbm2(x * 0.05, y * 0.05, 3);
      if (edge < opts.mortar) {
        const t = 1 - edge / opts.mortar;
        buf.px(x, y,
          clamp255(opts.mortarColor[0] + grain * 14 + n * 8),
          clamp255(opts.mortarColor[1] + grain * 14 + n * 8),
          clamp255(opts.mortarColor[2] + grain * 14 + n * 8),
          255, 0.3 + (1 - t) * 0.1, 0.97);
      } else {
        const s = pts[id1][2];
        const dome = Math.min(1, edge * 1.4);
        const base = opts.stone(s);
        buf.px(x, y,
          clamp255(base[0] + grain * 16 + n * 10),
          clamp255(base[1] + grain * 16 + n * 10),
          clamp255(base[2] + grain * 16 + n * 10),
          255, 0.42 + dome * 0.4 + grain * 0.08, 0.9);
      }
    }
  }
}

function paintCobble(buf) {
  paintVoronoiStones(buf, 24, 99, {
    mortar: 4.5,
    mortarColor: [78, 74, 70],
    stone: (s) => [118 + s * 46, 118 + s * 44, 120 + s * 42],
  });
}

function paintMossy(buf) {
  paintCobble(buf);
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const m = nz.fbm2(x * 0.03 + 90, y * 0.03, 4);
      if (m < 0.06) continue;
      const t = Math.min(1, (m - 0.06) * 3.2);
      const [r, g, b, a] = buf.get(x, y);
      const fine = nz.noise2(x * 0.5, y * 0.5);
      buf.px(x, y,
        clamp255(r * (1 - t) + (58 + fine * 24) * t),
        clamp255(g * (1 - t) + (108 + fine * 40) * t),
        clamp255(b * (1 - t) + (46 + fine * 18) * t),
        a, 0.62 + t * 0.12, 0.93 - t * 0.15);
    }
  }
}

function paintGravel(buf) {
  paintVoronoiStones(buf, 70, 555, {
    mortar: 2.5,
    mortarColor: [96, 88, 80],
    stone: (s) => {
      if (s < 0.3) return [130 + s * 60, 122 + s * 50, 112 + s * 40];
      if (s < 0.65) return [108 + s * 50, 100 + s * 46, 96 + s * 40];
      return [146 + s * 40, 138 + s * 36, 128 + s * 30];
    },
  });
}

function paintSnow(buf, side = false) {
  if (side) {
    paintDirtInto(buf, 9);
    for (let x = 0; x < CONTENT; x++) {
      const edge = 34 + nz.fbm2(x * 0.04, 8.8, 4) * 24;
      for (let y = 0; y < edge; y++) {
        const n = nz.fbm2(x * 0.05, y * 0.05, 4);
        buf.px(x, y,
          clamp255(236 + n * 14),
          clamp255(242 + n * 12),
          clamp255(250 + n * 8),
          255, 0.62 + n * 0.1, 0.75);
      }
    }
    return;
  }
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.04, y * 0.04, 5);
      const fine = nz.noise2(x * 0.7, y * 0.7);
      let r = 238 + n * 12 + fine * 8;
      let g = 244 + n * 10 + fine * 7;
      let b = 250 + n * 8 + fine * 6;
      if (n < -0.3) { r -= 16; g -= 12; b -= 4; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + n * 0.2 + fine * 0.1, 0.7);
      if (fine > 0.82) buf.px(x, y, 255, 255, 255, 255, 0.68, 0.4);
    }
  }
}

function paintWater(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.03, y * 0.03, 4);
      const n2 = nz.noise2(x * 0.12, y * 0.12);
      buf.px(x, y,
        clamp255(38 + n * 18 + n2 * 10),
        clamp255(112 + n * 26 + n2 * 14),
        clamp255(168 + n * 30 + n2 * 16),
        255, 0.5 + n * 0.35 + n2 * 0.15, 0.06, 0.0);
    }
  }
}

function paintOre(buf, veinColor, veinColor2, seed, metalV = 0.85, roughV = 0.38) {
  paintStone(buf);
  const rnd = makeRand(seed);
  const blobs = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < blobs; i++) {
    const cx = rnd() * CONTENT, cy = rnd() * CONTENT;
    const rad = 16 + rnd() * 22;
    for (let y = Math.floor(cy - rad - 4); y <= cy + rad + 4; y++) {
      for (let x = Math.floor(cx - rad - 4); x <= cx + rad + 4; x++) {
        const ang = Math.atan2(y - cy, x - cx);
        const wob = 0.72 + 0.4 * Math.abs(nz.noise2(Math.cos(ang) * 2 + i * 10, Math.sin(ang) * 2 + i * 10));
        const d = Math.hypot(x - cx, y - cy);
        if (d > rad * wob) continue;
        const k = 1 - d / (rad * wob);
        const shade = 0.65 + k * 0.5;
        const highlight = k > 0.72 ? 1.35 : 1;
        const grain = nz.noise2(x * 0.8, y * 0.8) * 18;
        const edgeTone = k < 0.22 ? 0.75 : 1;
        buf.px(x, y,
          clamp255((veinColor[0] * shade * highlight + grain) * edgeTone),
          clamp255((veinColor[1] * shade * highlight + grain) * edgeTone),
          clamp255((veinColor[2] * shade * highlight + grain) * edgeTone),
          255, 0.55 + k * 0.3, roughV + (1 - k) * 0.2, metalV * Math.min(1, k * 3));
        if (k > 0.4 && nz.noise2(x * 1.3, y * 1.3) > 0.62) {
          buf.px(x, y, veinColor2[0], veinColor2[1], veinColor2[2], 255,
            0.6 + k * 0.25, roughV * 0.8, metalV);
        }
      }
    }
  }
}

function paintBedrock(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.05, y * 0.05, 5);
      const n2 = Math.abs(nz.fbm2(x * 0.11 + 30, y * 0.11, 4));
      let v = 58 + n * 46;
      if (n2 > 0.55) v -= (n2 - 0.55) * 120;
      v = Math.max(14, v);
      buf.px(x, y, v * 0.96, v * 0.97, v, 255, 0.5 + n * 0.35, 0.95);
    }
  }
}

function paintSandstone(buf) {
  for (let y = 0; y < CONTENT; y++) {
    const band = Math.sin(y * 0.16) * 7 + Math.sin(y * 0.05) * 5;
    for (let x = 0; x < CONTENT; x++) {
      const grain = nz.noise2(x * 0.6, y * 0.6);
      const n = nz.fbm2(x * 0.03, y * 0.05, 4);
      let r = 214 + band + n * 14 + grain * 10;
      let g = 194 + band + n * 12 + grain * 9;
      let b = 148 + band * 0.6 + n * 10 + grain * 7;
      let height = 0.5 + band * 0.02 + n * 0.15;
      if (y < 10) { r += 8; g += 6; b += 4; height += 0.1; }
      if (y > CONTENT - 8) { r -= 16; g -= 14; b -= 10; height -= 0.1; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.92);
    }
  }
}

function paintGlass(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const border = 12;
      const inner = 16;
      if (x < border || y < border || x >= CONTENT - border || y >= CONTENT - border) {
        const n = nz.noise2(x * 0.4, y * 0.4);
        buf.px(x, y, 206 + n * 20, 232 + n * 14, 240 + n * 12, 255, 0.7, 0.12, 0.0);
      } else if (x < inner || y < inner || x >= CONTENT - inner || y >= CONTENT - inner) {
        buf.px(x, y, 176, 208, 220, 255, 0.6, 0.15, 0.0);
      } else {
        buf.px(x, y, 0, 0, 0, 0, 0.5, 0.1, 0.0);
      }
    }
  }
  const rnd = makeRand(31);
  for (let i = 0; i < 7; i++) {
    const x0 = 30 + rnd() * 170, y0 = 30 + rnd() * 170;
    const len = 14 + rnd() * 30;
    for (let s = 0; s < len; s++) {
      const x = Math.round(x0 + s * 0.8), y = Math.round(y0 + s * 0.45);
      if (x < 18 || y < 18 || x >= CONTENT - 18 || y >= CONTENT - 18) continue;
      buf.px(x, y, 235, 250, 255, 255, 0.62, 0.1, 0);
      if (x + 1 < CONTENT) buf.px(x + 1, y, 220, 240, 250, 255, 0.6, 0.1, 0);
    }
  }
}

function paintBrick(buf) {
  const rnd = makeRand(808);
  const bh = 40, bw = 82, mortar = 5;
  const brickTints = [];
  for (let i = 0; i < 40; i++) {
    brickTints.push([(rnd() - 0.5) * 30, (rnd() - 0.5) * 18, (rnd() - 0.5) * 14]);
  }
  for (let y = 0; y < CONTENT; y++) {
    const row = Math.floor(y / bh);
    const offset = (row % 2) * (bw / 2);
    const inRow = y % bh;
    for (let x = 0; x < CONTENT; x++) {
      const xr = (x + offset) % bw;
      const grain = nz.noise2(x * 0.5, y * 0.5);
      const n = nz.fbm2(x * 0.04, y * 0.04, 3);
      if (xr >= mortar && inRow >= mortar) {
        const bi = Math.floor((x + offset) / bw) + row * 13;
        const t = brickTints[((bi % 40) + 40) % 40];
        let r = 152 + t[0] + n * 16 + grain * 14;
        let g = 74 + t[1] + n * 12 + grain * 11;
        let b = 60 + t[2] + n * 10 + grain * 9;
        const ex = Math.min(xr - mortar, bw - 1 - xr);
        const ey = Math.min(inRow - mortar, bh - 1 - inRow);
        const edge = Math.min(ex, ey);
        if (edge < 4) { const k = 1 - edge / 4; r -= 26 * k; g -= 16 * k; b -= 12 * k; }
        buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.58 + grain * 0.1 + n * 0.08, 0.88);
      } else {
        buf.px(x, y, 148 + grain * 16, 144 + grain * 16, 138 + grain * 14, 255, 0.34 + grain * 0.1, 0.96);
      }
    }
  }
}

function paintObsidian(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.04, y * 0.04, 5);
      const sheen = nz.fbm2(x * 0.02 + 60, y * 0.02, 3);
      let r = 22 + n * 14;
      let g = 16 + n * 12;
      let b = 34 + n * 20;
      if (sheen > 0.25) {
        const t = (sheen - 0.25) * 1.6;
        r += 44 * t; g += 26 * t; b += 78 * t;
      }
      const glint = nz.noise2(x * 0.9, y * 0.9);
      if (glint > 0.86) { r += 60; g += 50; b += 80; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + n * 0.3, 0.16, 0.12);
    }
  }
}

function paintStoneBrick(buf) {
  const bw = 116, bh = 116, mortar = 7;
  for (let y = 0; y < CONTENT; y++) {
    const inRow = y % bh;
    for (let x = 0; x < CONTENT; x++) {
      const xr = x % bw;
      const grain = nz.noise2(x * 0.5, y * 0.5);
      const n = nz.fbm2(x * 0.05, y * 0.05, 4);
      const inB = xr >= mortar && inRow >= mortar;
      if (!inB) {
        buf.px(x, y, 96 + grain * 12, 96 + grain * 12, 98 + grain * 12, 255, 0.34, 0.95);
      } else {
        let v = 128 + n * 30 + grain * 14;
        const ex = Math.min(xr - mortar, bw - 1 - xr);
        const ey = Math.min(inRow - mortar, bh - 1 - inRow);
        const edge = Math.min(ex, ey);
        let height = 0.55 + n * 0.18;
        if (edge < 6) {
          const k = 1 - edge / 6;
          if (edge < 2.5) { v -= 34 * k; height -= 0.22 * k; }
          else { v += 22 * k; height += 0.12 * k; }
        }
        buf.px(x, y, v * 0.99, v, v * 1.02, 255, height, 0.9);
      }
    }
  }
}

function paintCactusSide(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const rib = Math.sin(x * 0.28) * 0.5 + 0.5;
      const n = nz.fbm2(x * 0.06, y * 0.06, 4);
      let r = 52 + rib * 18 + n * 16;
      let g = 112 + rib * 30 + n * 26;
      let b = 48 + rib * 14 + n * 14;
      let height = 0.4 + rib * 0.4 + n * 0.1;
      if (rib > 0.92 && (y % 26) < 4 && nz.noise2(x * 2, y * 2) > 0.3) {
        r = 220; g = 230; b = 190; height += 0.15;
      }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.85);
    }
  }
}

function paintCactusTop(buf) {
  const cx = CONTENT / 2, cy = CONTENT / 2;
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const dx = x - cx, dy = y - cy;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const rib = Math.sin(ang * 8) * 0.5 + 0.5;
      const n = nz.fbm2(x * 0.07, y * 0.07, 4);
      let r = 58 + rib * 20 + n * 14;
      let g = 118 + rib * 26 + n * 22;
      let b = 52 + rib * 12 + n * 12;
      let height = 0.5 + rib * 0.15 + n * 0.1;
      if (d < 14) { r -= 12; g -= 24; b -= 8; height -= 0.12; }
      if (d > 106) { r = 46 + n * 12; g = 96 + n * 18; b = 42 + n * 10; height = 0.62; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.85);
    }
  }
}

function paintTallGrass(buf) {
  const rnd = makeRand(2024);
  for (let i = 0; i < 22; i++) {
    const x0 = 30 + rnd() * 180;
    const lean = (rnd() - 0.5) * 40;
    const h = 90 + rnd() * 130;
    const w = 3 + rnd() * 3;
    const tone = 0.65 + rnd() * 0.6;
    const steps = Math.floor(h);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = x0 + lean * t * t;
      const y = CONTENT - 6 - s;
      const halfW = Math.max(0.5, (w / 2) * (1 - t * 0.85));
      for (let ox = -halfW; ox <= halfW; ox += 1) {
        const px = Math.round(x + ox);
        const py = Math.round(y);
        const shade = 0.75 + (1 - Math.abs(ox) / (halfW + 0.01)) * 0.35;
        buf.px(px, py,
          clamp255((60 + tone * 40) * shade),
          clamp255((120 + tone * 70) * shade),
          clamp255((44 + tone * 30) * shade),
          255, 0.5 + t * 0.3, 0.85);
      }
    }
  }
}

function paintPoppy(buf) {
  const cx = 120;
  for (let y = CONTENT - 4; y > 96; y--) {
    const t = (CONTENT - 4 - y) / (CONTENT - 100);
    const x = cx + Math.sin(t * 2.4) * 8;
    buf.px(Math.round(x), y, 58, 118, 48, 255, 0.5, 0.85);
    buf.px(Math.round(x) + 1, y, 50, 104, 42, 255, 0.5, 0.85);
    if (y === CONTENT - 60 || y === CONTENT - 62) {
      for (let lx = 0; lx < 22; lx++) {
        buf.px(Math.round(x + lx), Math.round(y - lx * 0.35), 56 + lx, 116 + lx, 46, 255, 0.5, 0.85);
        buf.px(Math.round(x - lx), Math.round(y - lx * 0.3), 56 + lx, 116 + lx, 46, 255, 0.5, 0.85);
      }
    }
  }
  const fy = 84;
  for (let y = fy - 44; y <= fy + 22; y++) {
    for (let x = cx - 40; x <= cx + 40; x++) {
      const dx = (x - cx) / 38, dy = (y - fy) / 32;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const petal = 0.78 + 0.22 * Math.abs(Math.sin(ang * 4));
      if (d > petal) continue;
      const k = 1 - d / petal;
      let r = 196 + k * 50, g = 30 + k * 30, b = 26 + k * 20;
      if (d < 0.3 && dy > -0.1) { r = 34; g = 28; b = 20; }
      const n = nz.noise2(x * 0.5, y * 0.5) * 20;
      buf.px(x, y, clamp255(r + n), clamp255(g + n * 0.5), clamp255(b + n * 0.5), 255, 0.5 + k * 0.3, 0.8);
    }
  }
}

function paintDandelion(buf) {
  const cx = 122;
  for (let y = CONTENT - 4; y > 100; y--) {
    const t = (CONTENT - 4 - y) / (CONTENT - 104);
    const x = cx + Math.sin(t * 3.1) * 7;
    buf.px(Math.round(x), y, 56, 116, 46, 255, 0.5, 0.85);
    buf.px(Math.round(x) + 1, y, 48, 102, 40, 255, 0.5, 0.85);
    if (y === CONTENT - 46 || y === CONTENT - 48) {
      for (let lx = 0; lx < 20; lx++) {
        buf.px(Math.round(x + lx), Math.round(y - lx * 0.4), 54 + lx, 112 + lx, 44, 255, 0.5, 0.85);
        buf.px(Math.round(x - lx), Math.round(y - lx * 0.36), 54 + lx, 112 + lx, 44, 255, 0.5, 0.85);
      }
    }
  }
  const fy = 92;
  for (let y = fy - 34; y <= fy + 30; y++) {
    for (let x = cx - 34; x <= cx + 34; x++) {
      const dx = (x - cx) / 32, dy = (y - fy) / 30;
      const d = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const petal = 0.8 + 0.2 * Math.sin(ang * 9);
      if (d > petal) continue;
      const k = 1 - d / petal;
      const n = nz.noise2(x * 0.6, y * 0.6);
      buf.px(x, y,
        clamp255(248 + k * 8 + n * 8),
        clamp255(214 + k * 30 + n * 14),
        clamp255(48 + k * 40 + n * 12),
        255, 0.5 + k * 0.3, 0.75);
    }
  }
}

// ---- Nether & items ----

function paintNetherrack(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.05, y * 0.05, 5);
      const n2 = nz.noise2(x * 0.35, y * 0.35);
      const pits = 1 - Math.abs(nz.fbm2(x * 0.08 + 20, y * 0.08, 4));
      let r = 128 + n * 40 + n2 * 18;
      let g = 44 + n * 22 + n2 * 10;
      let b = 38 + n * 20 + n2 * 9;
      let height = 0.5 + n * 0.3 + n2 * 0.1;
      if (pits > 0.88) { r -= 45; g -= 18; b -= 14; height -= 0.2; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.95);
    }
  }
}

function paintLava(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const flow = nz.fbm2(x * 0.03, y * 0.03 + Math.sin(x * 0.04) * 0.6, 5);
      const hot = nz.fbm2(x * 0.07 + 60, y * 0.07, 4);
      let r = 235 + flow * 20;
      let g = 90 + flow * 70 + hot * 50;
      let b = 10 + flow * 20 + hot * 30;
      if (hot > 0.4) { g += 60; r += 15; } // yellow-white hot veins
      if (flow < -0.35) { r *= 0.75; g *= 0.55; b *= 0.7; } // dark crust
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + flow * 0.3, 0.55, 0.0);
    }
  }
}

function paintGlowstone(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.06, y * 0.06, 5);
      const crystal = Math.abs(nz.noise2(x * 0.3, y * 0.3));
      const hot = nz.fbm2(x * 0.1 + 9, y * 0.1, 4);
      let r = 220 + n * 30;
      let g = 170 + n * 50 + crystal * 30;
      let b = 70 + n * 40;
      if (crystal > 0.6) { r += 25; g += 40; b += 50; } // sparkle facets
      if (hot > 0.35) { r = 255; g = 235; b = 140; }
      let height = 0.5 + n * 0.3 + crystal * 0.2;
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.4, 0.0);
    }
  }
}

function paintSoulSand(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.05, y * 0.05, 5);
      const n2 = nz.noise2(x * 0.4, y * 0.4);
      let r = 148 + n * 30 + n2 * 14;
      let g = 112 + n * 24 + n2 * 12;
      let b = 82 + n * 18 + n2 * 10;
      let height = 0.5 + n * 0.25;
      // faint pressed faces
      const face = nz.fbm2(x * 0.02 + 7, y * 0.02 + 7, 3);
      if (face > 0.4) { r -= 30; g -= 24; b -= 16; height -= 0.12; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.96);
    }
  }
}

function paintBasalt(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const col = Math.sin(x * 0.22) * 0.5 + 0.5;
      const n = nz.fbm2(x * 0.08, y * 0.04, 4);
      const grain = nz.noise2(x * 0.5, y * 0.5);
      let v = 58 + col * 26 + n * 22 + grain * 12;
      let r = v * 0.95, g = v * 0.97, b = v * 1.05;
      // column cracks
      const crack = Math.abs(Math.sin(x * 0.22 + 1.57));
      if (crack < 0.12) { r *= 0.55; g *= 0.55; b *= 0.6; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + col * 0.25, 0.9);
    }
  }
}

function paintNetherBrick(buf) {
  const bh = 32, bw = 64, mortar = 4;
  const rnd = makeRand(6161);
  const tints = [];
  for (let i = 0; i < 30; i++) tints.push([(rnd() - 0.5) * 18, (rnd() - 0.5) * 10, (rnd() - 0.5) * 8]);
  for (let y = 0; y < CONTENT; y++) {
    const row = Math.floor(y / bh);
    const offset = (row % 2) * (bw / 2);
    const inRow = y % bh;
    for (let x = 0; x < CONTENT; x++) {
      const xr = (x + offset) % bw;
      const grain = nz.noise2(x * 0.5, y * 0.5);
      if (xr >= mortar && inRow >= mortar) {
        const bi = (Math.floor((x + offset) / bw) + row * 7) % 30;
        const t = tints[bi];
        let r = 54 + t[0] + grain * 14;
        let g = 20 + t[1] + grain * 8;
        let b = 26 + t[2] + grain * 10;
        const ex = Math.min(xr - mortar, bw - 1 - xr);
        const ey = Math.min(inRow - mortar, bh - 1 - inRow);
        const edge = Math.min(ex, ey);
        if (edge < 3) { const k = 1 - edge / 3; r -= 18 * k; g -= 8 * k; b -= 10 * k; }
        buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.56 + grain * 0.1, 0.85);
      } else {
        buf.px(x, y, 30 + grain * 8, 14 + grain * 5, 18 + grain * 6, 255, 0.34, 0.95);
      }
    }
  }
}

function paintNetherWart(buf) {
  // clustered red bulbs on short stalks (plant, transparent background)
  const rnd = makeRand(7171);
  for (let i = 0; i < 5; i++) {
    const cx = 60 + rnd() * 120;
    const cy = 120 + rnd() * 70;
    const rad = 26 + rnd() * 34;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) {
      for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
        const d = Math.hypot(x - cx, y - cy);
        const wob = 0.8 + 0.25 * nz.noise2(x * 0.1 + i * 5, y * 0.1);
        if (d > rad * wob) continue;
        const k = 1 - d / (rad * wob);
        const n = nz.noise2(x * 0.5, y * 0.5);
        let r = 150 + k * 80 + n * 25;
        let g = 30 + k * 40 + n * 15;
        let b = 40 + k * 30 + n * 12;
        if (k > 0.75) { r += 40; g += 30; }
        buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.5 + k * 0.3, 0.75);
      }
    }
  }
  // stalks
  for (let i = 0; i < 6; i++) {
    const x0 = 70 + rnd() * 100;
    for (let y = CONTENT - 4; y > 150; y--) {
      buf.px(Math.round(x0 + Math.sin(y * 0.1 + i) * 3), y, 120, 40, 50, 255, 0.5, 0.8);
    }
  }
}

function paintQuartzOre(buf) {
  // netherrack base with pale quartz crystals
  paintNetherrack(buf);
  const rnd = makeRand(8181);
  const blobs = 5 + Math.floor(rnd() * 3);
  for (let i = 0; i < blobs; i++) {
    const cx = rnd() * CONTENT, cy = rnd() * CONTENT;
    const rad = 14 + rnd() * 20;
    for (let y = Math.floor(cy - rad - 3); y <= cy + rad + 3; y++) {
      for (let x = Math.floor(cx - rad - 3); x <= cx + rad + 3; x++) {
        const ang = Math.atan2(y - cy, x - cx);
        const wob = 0.7 + 0.4 * Math.abs(nz.noise2(Math.cos(ang) * 3 + i * 7, Math.sin(ang) * 3));
        const d = Math.hypot(x - cx, y - cy);
        if (d > rad * wob) continue;
        const k = 1 - d / (rad * wob);
        const shard = nz.noise2(x * 0.9, y * 0.9);
        let r = 225 + k * 30, g = 220 + k * 30, b = 205 + k * 35;
        if (shard > 0.4) { r = 255; g = 250; b = 235; }
        buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.55 + k * 0.3, 0.35, 0.15);
      }
    }
  }
}

function paintPortal(buf) {
  // swirling violet curtain with transparency
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const swirl = nz.fbm2(x * 0.04 + Math.sin(y * 0.05) * 1.5, y * 0.04, 5);
      const fine = nz.noise2(x * 0.3, y * 0.3);
      const bright = 0.55 + swirl * 0.45 + fine * 0.2;
      let r = 120 + bright * 135;
      let g = 40 + bright * 90;
      let b = 220 + bright * 35;
      // alpha: mostly translucent, denser swirls
      const a = clamp255(90 + bright * 150);
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), a, 0.5 + swirl * 0.3, 0.2, 0.0);
    }
  }
}

function paintEndStone(buf) {
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.fbm2(x * 0.05, y * 0.05, 5);
      const n2 = nz.noise2(x * 0.4, y * 0.4);
      const pits = nz.fbm2(x * 0.12 + 40, y * 0.12, 4);
      let r = 214 + n * 26 + n2 * 12;
      let g = 216 + n * 24 + n2 * 12;
      let b = 170 + n * 30 + n2 * 14;
      let height = 0.5 + n * 0.3 + n2 * 0.1;
      if (pits > 0.5) { r -= 26; g -= 24; b -= 14; height -= 0.12; } // crater speckles
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, height, 0.9);
    }
  }
}

function paintEndPortal(buf) {
  // dark violet void with drifting star specks — heavily transparent
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const swirl = nz.fbm2(x * 0.035 + 3, y * 0.035 + 9, 5);
      const deep = nz.noise2(x * 0.2, y * 0.2);
      let r = 30 + swirl * 60 + deep * 20;
      let g = 8 + swirl * 25;
      let b = 60 + swirl * 120 + deep * 40;
      // stars
      let a = 120 + swirl * 110;
      if (nz.noise2(x * 0.9 + 7, y * 0.9 + 7) > 0.78) { r += 150; g += 140; b += 160; a = 255; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), clamp255(a), 0.5 + swirl * 0.3, 0.2, 0.0);
    }
  }
}

function paintWitherSkull(buf) {
  // charcoal skull face on transparent-ish block (full block cube w/ face)
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.noise2(x * 0.5, y * 0.5);
      let v = 44 + n * 16;
      buf.px(x, y, v, v, v + 4, 255, 0.5 + n * 0.2, 0.85);
    }
  }
  // eye sockets + nose + teeth
  const eye = (cx, cy) => {
    for (let y = cy; y < cy + 22; y++) {
      for (let x = cx; x < cx + 26; x++) {
        if (x < 0 || y < 0 || x >= CONTENT || y >= CONTENT) continue;
        buf.px(x, y, 8, 6, 12, 255, 0.3, 0.9);
      }
    }
  };
  eye(44, 84);
  eye(150, 84);
  for (let y = 108; y < 130; y++) {
    for (let x = 106; x < 122; x++) buf.px(x, y, 10, 8, 14, 255, 0.3, 0.9);
  }
  for (let x = 70; x < 150; x += 8) {
    for (let y = 148; y < 172; y++) {
      if (((x / 8) | 0) % 2 === 0) buf.px(x, y, 22, 20, 26, 255, 0.4, 0.9);
      else buf.px(x, y, 70, 66, 76, 255, 0.5, 0.85);
    }
  }
}

function paintEndCrystal(buf) {
  // glowing magenta crystal on a dark mount
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      const n = nz.noise2(x * 0.3, y * 0.3);
      buf.px(x, y, 34 + n * 10, 18 + n * 8, 44 + n * 12, 255, 0.5, 0.8);
    }
  }
  const cx = 118, cy = 112;
  for (let y = 20; y < CONTENT - 10; y++) {
    for (let x = 30; x < 210; x++) {
      const dx = Math.abs(x - cx), dy = Math.abs(y - cy);
      // diamond shape
      const d = dx / 70 + dy / 95;
      if (d > 1) continue;
      const k = 1 - d;
      const facet = nz.noise2(x * 0.25, y * 0.25);
      let r = 230 + k * 25, g = 60 + k * 90, b = 235 + k * 20;
      if (facet > 0.35) { r = 255; g = 160; b = 255; }
      if (k > 0.8) { r = 255; g = 220; b = 255; }
      buf.px(x, y, clamp255(r), clamp255(g), clamp255(b), 255, 0.55 + k * 0.3, 0.15, 0.0);
    }
  }
}

function paintFlintSteel(buf) {
  // simple icon: steel C-shape + flint shard on transparent bg
  for (let y = 0; y < CONTENT; y++) {
    for (let x = 0; x < CONTENT; x++) {
      buf.px(x, y, 0, 0, 0, 0, 0.5, 0.9);
    }
  }
  // steel striker arc
  for (let a = -0.4; a < 3.6; a += 0.01) {
    const cx = 130, cy = 120, rad = 62;
    const px = Math.round(cx + Math.cos(a) * rad);
    const py = Math.round(cy + Math.sin(a) * rad * 0.8);
    for (let w = -7; w <= 7; w++) {
      const nx = Math.round(px + Math.cos(a + 1.57) * w * 0.2);
      const ny = Math.round(py + Math.sin(a + 1.57) * w * 0.2);
      const shade = 160 + (7 - Math.abs(w)) * 12;
      buf.px(nx, ny, shade, shade + 6, shade + 12, 255, 0.6, 0.35, 0.85);
    }
  }
  // flint shard
  for (let y = 70; y < 150; y++) {
    for (let x = 40; x < 95; x++) {
      const inShard = (x - 40) / 55 + (y - 70) / 80 < 1.0 && y - 70 < 60 && x - 40 > (y - 70) * 0.3;
      if (!inShard) continue;
      const n = nz.noise2(x * 0.5, y * 0.5);
      buf.px(x, y, 55 + n * 25, 52 + n * 22, 58 + n * 25, 255, 0.55, 0.6, 0.1);
    }
  }
}

function paintDeadBush(buf) {
  const rnd = makeRand(4321);
  function branch(x, y, ang, len, depth) {
    if (depth <= 0 || len < 4) return;
    const steps = Math.floor(len);
    for (let s = 0; s < steps; s++) {
      const px = Math.round(x + Math.cos(ang) * s);
      const py = Math.round(y + Math.sin(ang) * s);
      const shade = 0.7 + (depth / 4) * 0.3;
      buf.px(px, py, 128 * shade, 96 * shade, 60 * shade, 255, 0.55, 0.9);
      if (depth >= 3 && s % 6 === 0) {
        buf.px(px + 1, py, 110 * shade, 82 * shade, 52 * shade, 255, 0.5, 0.9);
      }
    }
    const ex = x + Math.cos(ang) * steps;
    const ey = y + Math.sin(ang) * steps;
    const n = depth > 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      branch(ex, ey, ang + (rnd() - 0.5) * 1.5, len * (0.55 + rnd() * 0.3), depth - 1);
    }
  }
  branch(120, CONTENT - 6, -Math.PI / 2, 70, 4);
}

// ---------------------------------------------------------------------------
// Painters table
// ---------------------------------------------------------------------------
const PAINTERS = {
  [TILE.GRASS_TOP]: paintGrassTop,
  [TILE.GRASS_SIDE]: paintGrassSide,
  [TILE.DIRT]: (b) => paintDirtInto(b, 0),
  [TILE.STONE]: paintStone,
  [TILE.SAND]: paintSand,
  [TILE.LOG_SIDE]: paintLogSide,
  [TILE.LOG_TOP]: paintLogTop,
  [TILE.LEAVES]: paintLeaves,
  [TILE.PLANKS]: paintPlanks,
  [TILE.COBBLE]: paintCobble,
  [TILE.GRAVEL]: paintGravel,
  [TILE.SNOW]: (b) => paintSnow(b, false),
  [TILE.WATER]: paintWater,
  [TILE.COAL_ORE]: (b) => paintOre(b, [42, 42, 46], [78, 78, 84], 11, 0.55, 0.5),
  [TILE.IRON_ORE]: (b) => paintOre(b, [206, 160, 128], [236, 196, 164], 22, 0.8, 0.42),
  [TILE.GOLD_ORE]: (b) => paintOre(b, [246, 198, 64], [255, 232, 140], 33, 0.92, 0.3),
  [TILE.BEDROCK]: paintBedrock,
  [TILE.SANDSTONE]: paintSandstone,
  [TILE.GLASS]: paintGlass,
  [TILE.BRICK]: paintBrick,
  [TILE.OBSIDIAN]: paintObsidian,
  [TILE.MOSSY]: paintMossy,
  [TILE.CACTUS_SIDE]: paintCactusSide,
  [TILE.CACTUS_TOP]: paintCactusTop,
  [TILE.TALLGRASS]: paintTallGrass,
  [TILE.POPPY]: paintPoppy,
  [TILE.DANDELION]: paintDandelion,
  [TILE.SNOW_SIDE]: (b) => paintSnow(b, true),
  [TILE.STONE_BRICK]: paintStoneBrick,
  [TILE.DEAD_BUSH]: paintDeadBush,
  [TILE.NETHERRACK]: paintNetherrack,
  [TILE.LAVA]: paintLava,
  [TILE.GLOWSTONE]: paintGlowstone,
  [TILE.SOUL_SAND]: paintSoulSand,
  [TILE.BASALT]: paintBasalt,
  [TILE.NETHER_BRICK]: paintNetherBrick,
  [TILE.NETHER_WART]: paintNetherWart,
  [TILE.QUARTZ_ORE]: paintQuartzOre,
  [TILE.PORTAL]: paintPortal,
  [TILE.FLINT_STEEL]: paintFlintSteel,
  [TILE.END_STONE]: paintEndStone,
  [TILE.END_PORTAL]: paintEndPortal,
  [TILE.WITHER_SKULL]: paintWitherSkull,
  [TILE.END_CRYSTAL]: paintEndCrystal,
};

export function uvRect(tile) {
  const col = tile % TILES_PER_ROW;
  const row = Math.floor(tile / TILES_PER_ROW);
  const x0 = (col * CELL + PAD) / ATLAS_SIZE;
  const x1 = (col * CELL + PAD + CONTENT) / ATLAS_SIZE;
  const yTop = (row * CELL + PAD) / ATLAS_SIZE;
  const yBot = (row * CELL + PAD + CONTENT) / ATLAS_SIZE;
  return { u0: x0, u1: x1, v0: 1 - yBot, v1: 1 - yTop };
}

// Draw a small canvas into an atlas cell, extruding a PAD border from its edges.
function drawCellExtruded(targetCtx, src, ox, oy) {
  targetCtx.drawImage(src, ox + PAD, oy + PAD);
  targetCtx.drawImage(src, 0, 0, CONTENT, 2, ox + PAD, oy, CONTENT, PAD);
  targetCtx.drawImage(src, 0, CONTENT - 2, CONTENT, 2, ox + PAD, oy + PAD + CONTENT, CONTENT, PAD);
  targetCtx.drawImage(src, 0, 0, 2, CONTENT, ox, oy + PAD, PAD, CONTENT);
  targetCtx.drawImage(src, CONTENT - 2, 0, 2, CONTENT, ox + PAD + CONTENT, oy + PAD, PAD, CONTENT);
  targetCtx.drawImage(src, 0, 0, 2, 2, ox, oy, PAD, PAD);
  targetCtx.drawImage(src, CONTENT - 2, 0, 2, 2, ox + PAD + CONTENT, oy, PAD, PAD);
  targetCtx.drawImage(src, 0, CONTENT - 2, 2, 2, ox, oy + PAD + CONTENT, PAD, PAD);
  targetCtx.drawImage(src, CONTENT - 2, CONTENT - 2, 2, 2, ox + PAD + CONTENT, oy + PAD + CONTENT, PAD, PAD);
}

export function buildAtlases(THREE) {
  const nTiles = TILES_PER_ROW * TILES_PER_ROW;
  const tiles = [];
  for (let i = 0; i < nTiles; i++) {
    const buf = new TileBuf();
    if (PAINTERS[i]) PAINTERS[i](buf);
    tiles.push(buf);
  }

  const albedo = document.createElement('canvas');
  albedo.width = albedo.height = ATLAS_SIZE;
  const aCtx = albedo.getContext('2d');

  const normal = document.createElement('canvas');
  normal.width = normal.height = ATLAS_SIZE;
  const nCtx = normal.getContext('2d');

  const rough = document.createElement('canvas');
  rough.width = rough.height = ATLAS_SIZE;
  const rCtx = rough.getContext('2d');

  const tileAvg = {};

  const nTile = document.createElement('canvas');
  nTile.width = nTile.height = CONTENT;
  const nTCtx = nTile.getContext('2d');
  const nTImg = nTCtx.createImageData(CONTENT, CONTENT);

  const rTile = document.createElement('canvas');
  rTile.width = rTile.height = CONTENT;
  const rTCtx = rTile.getContext('2d');
  const rTImg = rTCtx.createImageData(CONTENT, CONTENT);

  for (let t = 0; t < nTiles; t++) {
    const buf = tiles[t];
    const col = t % TILES_PER_ROW;
    const row = Math.floor(t / TILES_PER_ROW);
    const ox = col * CELL;
    const oy = row * CELL;

    // flush pixel data to the tile canvas, then draw with extruded pad
    buf.ctx.putImageData(buf.img, 0, 0);
    drawCellExtruded(aCtx, buf.canvas, ox, oy);

    // normal from height field
    const H = buf.h;
    const getH = (x, y) =>
      H[Math.max(0, Math.min(CONTENT - 1, y)) * CONTENT + Math.max(0, Math.min(CONTENT - 1, x))];
    const strength = 2.4;
    for (let y = 0; y < CONTENT; y++) {
      for (let x = 0; x < CONTENT; x++) {
        const dx = (getH(x + 1, y) - getH(x - 1, y)) * strength;
        const dy = (getH(x, y + 1) - getH(x, y - 1)) * strength;
        const nx = -dx, ny = -dy, nzv = 1;
        const len = Math.sqrt(nx * nx + ny * ny + nzv * nzv);
        const p = (y * CONTENT + x) * 4;
        nTImg.data[p] = ((nx / len) * 0.5 + 0.5) * 255;
        nTImg.data[p + 1] = ((ny / len) * 0.5 + 0.5) * 255;
        nTImg.data[p + 2] = ((nzv / len) * 0.5 + 0.5) * 255;
        nTImg.data[p + 3] = 255;
      }
    }
    nTCtx.putImageData(nTImg, 0, 0);
    drawCellExtruded(nCtx, nTile, ox, oy);

    // roughness (G) + metalness (B)
    for (let i = 0; i < CONTENT * CONTENT; i++) {
      const p = i * 4;
      rTImg.data[p] = 0;
      rTImg.data[p + 1] = Math.max(0, Math.min(255, Math.round(buf.rough[i] * 255)));
      rTImg.data[p + 2] = Math.max(0, Math.min(255, Math.round(buf.metal[i] * 255)));
      rTImg.data[p + 3] = 255;
    }
    rTCtx.putImageData(rTImg, 0, 0);
    drawCellExtruded(rCtx, rTile, ox, oy);

    // average color for break particles (ignore transparent pixels)
    let ar = 0, ag = 0, ab = 0, an = 0;
    for (let i = 0; i < CONTENT * CONTENT; i++) {
      if (buf.d[i * 4 + 3] < 128) continue;
      ar += buf.d[i * 4]; ag += buf.d[i * 4 + 1]; ab += buf.d[i * 4 + 2]; an++;
    }
    tileAvg[t] = an > 0 ? [ar / an, ag / an, ab / an] : [128, 128, 128];
  }

  const albedoTex = new THREE.CanvasTexture(albedo);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = 8;
  albedoTex.wrapS = albedoTex.wrapT = THREE.ClampToEdgeWrapping;

  const normalTex = new THREE.CanvasTexture(normal);
  normalTex.anisotropy = 8;
  normalTex.wrapS = normalTex.wrapT = THREE.ClampToEdgeWrapping;

  const roughTex = new THREE.CanvasTexture(rough);
  roughTex.anisotropy = 4;
  roughTex.wrapS = roughTex.wrapT = THREE.ClampToEdgeWrapping;

  // HUD icons from each block's side tile
  const iconCache = {};
  function iconForTile(tile) {
    if (iconCache[tile]) return iconCache[tile];
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const col = tile % TILES_PER_ROW;
    const row = Math.floor(tile / TILES_PER_ROW);
    ctx.drawImage(albedo, col * CELL + PAD, row * CELL + PAD, CONTENT, CONTENT, 0, 0, 64, 64);
    const url = c.toDataURL();
    iconCache[tile] = url;
    return url;
  }
  const icons = {};
  for (const [id, def] of Object.entries(BLOCK_DEFS)) {
    if (def.kind === 'air') continue;
    const sideTile = Array.isArray(def.faces) ? def.faces[2] : def.faces.side;
    icons[id] = iconForTile(sideTile);
  }

  // Crack progress strip (5 stages)
  const frames = 5, fsize = 128;
  const crackCanvas = document.createElement('canvas');
  crackCanvas.width = fsize * frames;
  crackCanvas.height = fsize;
  const cctx = crackCanvas.getContext('2d');
  const crnd = makeRand(9182);
  const segments = [];
  (function crack(x, y, ang, len, depth) {
    if (depth > 4 || len < 6) return;
    let cx2 = x, cy2 = y, a = ang;
    const steps = Math.floor(len / 6);
    for (let i = 0; i < steps; i++) {
      a += (crnd() - 0.5) * 0.9;
      const nx2 = cx2 + Math.cos(a) * 6;
      const ny2 = cy2 + Math.sin(a) * 6;
      segments.push([cx2, cy2, nx2, ny2, depth]);
      cx2 = nx2; cy2 = ny2;
      if (crnd() < 0.3 && depth < 4) {
        crack(cx2, cy2, a + (crnd() - 0.5) * 2.2, len * 0.5, depth + 1);
      }
    }
  })(fsize / 2, fsize / 2, 0, 70, 0);
  for (let i = 0; i < 6; i++) {
    const cx0 = fsize / 2 + (crnd() - 0.5) * 40;
    const cy0 = fsize / 2 + (crnd() - 0.5) * 40;
    let x = cx0, y = cy0, a = crnd() * Math.PI * 2;
    const len = 60 + crnd() * 50;
    const steps = Math.floor(len / 6);
    for (let s = 0; s < steps; s++) {
      a += (crnd() - 0.5) * 0.9;
      const nx2 = x + Math.cos(a) * 6;
      const ny2 = y + Math.sin(a) * 6;
      segments.push([x, y, nx2, ny2, 0]);
      x = nx2; y = ny2;
      if (crnd() < 0.25) {
        // small branch
        let bx = x, by = y, ba = a + (crnd() - 0.5) * 2.4;
        for (let bs = 0; bs < 4; bs++) {
          ba += (crnd() - 0.5) * 0.8;
          const nbx = bx + Math.cos(ba) * 6;
          const nby = by + Math.sin(ba) * 6;
          segments.push([bx, by, nbx, nby, 2]);
          bx = nbx; by = nby;
        }
      }
    }
  }
  for (let f = 0; f < frames; f++) {
    const count = Math.floor(segments.length * ((f + 1) / frames));
    cctx.save();
    cctx.translate(f * fsize, 0);
    for (let i = 0; i < count; i++) {
      const [x1, y1, x2, y2, depth] = segments[i];
      cctx.strokeStyle = 'rgba(50,46,42,0.4)';
      cctx.lineWidth = depth < 2 ? 5 : 3;
      cctx.beginPath(); cctx.moveTo(x1, y1); cctx.lineTo(x2, y2); cctx.stroke();
      cctx.strokeStyle = 'rgba(6,6,8,0.85)';
      cctx.lineWidth = depth < 2 ? 3.2 : 2;
      cctx.beginPath(); cctx.moveTo(x1, y1); cctx.lineTo(x2, y2); cctx.stroke();
    }
    cctx.restore();
  }
  const crackTex = new THREE.CanvasTexture(crackCanvas);
  crackTex.wrapS = crackTex.wrapT = THREE.RepeatWrapping;
  crackTex.repeat.set(1 / frames, 1);

  return {
    albedo: albedoTex,
    normal: normalTex,
    rough: roughTex,
    crack: crackTex,
    icons,
    tileAvg,
    uvRect,
    waterTile: TILE.WATER,
    canvas: albedo,
  };
}

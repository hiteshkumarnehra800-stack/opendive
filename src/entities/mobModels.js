// Parametric blocky mob models. Every mob in the registry is described by a
// body "plan" + palette; templates are built once per type and cloned per
// instance (geometry/materials are shared).

import * as THREE from 'three';

const matCache = new Map();
let skinTex = null;

function getSkin() {
  if (skinTex !== null) return skinTex;
  if (typeof document === 'undefined') { skinTex = false; return skinTex; }
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(64, 64);
  for (let i = 0; i < 64 * 64; i++) {
    const v = 205 + Math.floor(Math.random() * 50);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  skinTex = new THREE.CanvasTexture(c);
  skinTex.magFilter = THREE.NearestFilter;
  skinTex.minFilter = THREE.NearestFilter;
  return skinTex;
}

function mat(color) {
  const key = color;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    const skin = getSkin();
    if (skin) m.map = skin;
    matCache.set(key, m);
  }
  return m;
}

const BLACK = '#101014';
const WHITE = '#f2f2f2';

function box(w, h, d, x, y, z, color) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

// pivot helper: shift geometry so rotation happens at the joint
function pivot(mesh, axis, offset) {
  mesh.geometry.translate(
    axis === 'x' ? offset : 0,
    axis === 'y' ? offset : 0,
    axis === 'z' ? offset : 0,
  );
  return mesh;
}

function eyes(group, y, z, spread, size = 0.1, color = BLACK) {
  group.add(box(size, size, 0.04, -spread, y, z, color));
  group.add(box(size, size, 0.04, spread, y, z, color));
}

// ---------------------------------------------------------------------------
// Plans — each returns the group (origin = feet center, faces +Z)
// ---------------------------------------------------------------------------

function planBiped(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const thin = o.thin ? 0.6 : 1;
  const legH = (o.legH || 0.7) * s;
  const torsoH = (o.torsoH || 0.7) * s;
  const torsoW = (o.torsoW || 0.5) * s * thin;
  const torsoD = (o.torsoD || 0.28) * s;
  const headS = (o.headS || 0.5) * s;
  const armL = (o.armL || 0.65) * s;

  const hipY = legH;
  const torsoY = hipY + torsoH / 2;
  const shoulderY = hipY + torsoH - 0.06 * s;
  const headY = hipY + torsoH + headS / 2 + 0.03 * s;

  // legs (pivot at hip)
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = box(torsoW * 0.38, legH, torsoD * 0.85, sx * torsoW * 0.25, hipY, 0, P.limb);
    pivot(leg, 'y', -legH / 2);
    leg.position.y = hipY;
    g.add(leg);
    legs.push(leg);
  }

  // torso
  const torso = box(torsoW, torsoH, torsoD, 0, torsoY, 0, P.body);
  g.add(torso);
  if (P.belly) {
    g.add(box(torsoW * 0.7, torsoH * 0.7, 0.04, 0, torsoY, torsoD / 2 + 0.02, P.belly));
  }

  // arms (pivot at shoulder)
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = box(torsoW * 0.26 * thin, armL, torsoD * 0.8, sx * (torsoW / 2 + torsoW * 0.14 * thin), shoulderY, 0, P.limb || P.body);
    pivot(arm, 'y', -armL / 2);
    arm.position.set(sx * (torsoW / 2 + torsoW * 0.14 * thin), shoulderY, 0);
    g.add(arm);
    arms.push(arm);
  }

  // head
  const head = box(headS, headS, headS, 0, headY, 0, P.head || P.body);
  g.add(head);
  eyes(g, headY + headS * 0.1, headS / 2 + 0.02, headS * 0.22, headS * 0.18, o.eyeColor || BLACK);

  if (o.nose) {
    g.add(box(headS * 0.18, headS * 0.34, 0.12 * s, 0, headY - headS * 0.05, headS / 2 + 0.06 * s, P.accent || '#c9a07a'));
  }
  if (o.beak) {
    g.add(box(headS * 0.3, headS * 0.18, 0.16 * s, 0, headY - headS * 0.1, headS / 2 + 0.08 * s, P.accent || '#e8a33c'));
  }
  if (o.hat) {
    g.add(box(headS * 1.04, headS * 0.3, headS * 1.04, 0, headY + headS * 0.4, 0, P.accent || '#555'));
  }

  g.userData = { legs, arms, head, plan: 'biped' };
  return g;
}

function planQuad(P, o = {}) {
  const g = new THREE.Group();
  const bw = o.bw || 0.7;   // width (x)
  const bl = o.bl || 1.1;   // length (z)
  const bh = o.bh || 0.55;  // body height
  const lh = o.lh || 0.5;   // leg height
  const hs = o.hs || 0.45;  // head size

  const bodyY = lh + bh / 2;
  const g0 = new THREE.Group(); // whole body can sit at legs
  g.add(g0);

  // legs
  const legs = [];
  const lx = bw / 2 - 0.09;
  const lz = bl / 2 - 0.14;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = box(0.16, lh, 0.16, sx * lx, lh, sz * lz, P.limb || P.body);
      pivot(leg, 'y', -lh / 2);
      leg.position.y = lh;
      g0.add(leg);
      legs.push(leg);
    }
  }

  // body
  g0.add(box(bw, bh, bl, 0, bodyY, 0, P.body));
  if (P.belly) g0.add(box(bw * 0.7, bh * 0.55, bl * 0.7, 0, bodyY - bh * 0.2, 0, P.belly));

  if (o.hump) g0.add(box(bw * 0.55, bh * 0.55, bl * 0.5, 0, bodyY + bh / 2 + bh * 0.2, -bl * 0.05, P.accent || P.body));
  if (o.shell) {
    g0.add(box(bw * 1.06, bh * 0.7, bl * 0.8, 0, bodyY + bh * 0.3, -bl * 0.06, P.accent || '#3d7a34'));
  }

  // head at +Z
  const headY = bodyY + (o.headUp || 0.1);
  const headZ = bl / 2 + hs * 0.35;
  const head = box(hs, hs, hs * (o.snout ? 1.25 : 1), 0, headY, headZ, P.head || P.body);
  g0.add(head);
  eyes(g0, headY + hs * 0.12, headZ + (o.snout ? hs * 0.66 : hs / 2 + 0.02), hs * 0.26, hs * 0.16);
  if (o.snout) {
    g0.add(box(hs * 0.5, hs * 0.36, 0.1, 0, headY - hs * 0.14, headZ + hs * 0.66, P.accent || P.body));
    // nostrils
    g0.add(box(0.05, 0.05, 0.02, -0.08, headY - hs * 0.1, headZ + hs * 0.72, BLACK));
    g0.add(box(0.05, 0.05, 0.02, 0.08, headY - hs * 0.1, headZ + hs * 0.72, BLACK));
  }
  if (o.ears === 'pointy') {
    g0.add(box(0.1, 0.18, 0.06, -hs * 0.3, headY + hs / 2 + 0.08, headZ, P.limb || P.body));
    g0.add(box(0.1, 0.18, 0.06, hs * 0.3, headY + hs / 2 + 0.08, headZ, P.limb || P.body));
  } else if (o.ears === 'round') {
    g0.add(box(0.12, 0.14, 0.06, -hs * 0.34, headY + hs / 2 + 0.05, headZ, P.limb || P.body));
    g0.add(box(0.12, 0.14, 0.06, hs * 0.34, headY + hs / 2 + 0.05, headZ, P.limb || P.body));
  }
  if (o.horn) {
    g0.add(box(0.07, 0.22, 0.07, -hs * 0.25, headY + hs / 2 + 0.1, headZ, P.accent || '#ddd'));
    g0.add(box(0.07, 0.22, 0.07, hs * 0.25, headY + hs / 2 + 0.1, headZ, P.accent || '#ddd'));
  }
  if (o.mane) {
    g0.add(box(0.1, bh * 0.8, 0.08, -bw * 0.2, bodyY + bh * 0.2, headZ - hs * 0.6, P.accent || '#3a2a1a'));
  }

  // tail
  let tail = null;
  if (o.tail !== false) {
    tail = box(0.1, 0.1, o.tailL || 0.3, 0, bodyY + bh * 0.2, -bl / 2 - (o.tailL || 0.3) / 2, P.accent || P.body);
    g0.add(tail);
  }

  g.userData = { legs, head, tail, plan: 'quad' };
  return g;
}

function planBird(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const bodyW = 0.5 * s, bodyH = 0.45 * s, bodyL = 0.6 * s;
  const bodyY = (o.lh || 0.3 * s) + bodyH / 2;

  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = box(0.07 * s, 0.3 * s, 0.07 * s, sx * 0.12 * s, 0.3 * s, 0, P.accent || '#e8a33c');
    pivot(leg, 'y', -0.15 * s);
    leg.position.y = 0.3 * s;
    g.add(leg);
    legs.push(leg);
  }

  g.add(box(bodyW, bodyH, bodyL, 0, bodyY, 0, P.body));
  if (P.belly) g.add(box(bodyW * 0.7, bodyH * 0.6, bodyL * 0.7, 0, bodyY - bodyH * 0.15, 0, P.belly));

  const headY = bodyY + bodyH / 2 + 0.18 * s;
  const head = box(0.34 * s, 0.34 * s, 0.34 * s, 0, headY, bodyL / 2 - 0.05 * s, P.head || P.body);
  g.add(head);
  eyes(g, headY + 0.05 * s, bodyL / 2 + 0.13 * s, 0.09 * s, 0.08 * s);
  // beak
  g.add(box(0.12 * s, 0.09 * s, 0.16 * s, 0, headY - 0.03 * s, bodyL / 2 + 0.2 * s, P.accent || '#e8a33c'));

  // wings
  const wings = [];
  for (const sx of [-1, 1]) {
    const wing = box(0.08 * s, bodyH * 0.8, bodyL * 0.8, sx * (bodyW / 2 + 0.04 * s), bodyY, -0.05 * s, P.accent || P.body);
    wing.userData.side = sx;
    g.add(wing);
    wings.push(wing);
  }

  // tail feathers
  g.add(box(0.2 * s, 0.06 * s, 0.3 * s, 0, bodyY + 0.05 * s, -bodyL / 2 - 0.12 * s, P.accent || P.body));

  g.userData = { legs, wings, head, plan: 'bird' };
  return g;
}

function planFish(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const bl = (o.bl || 0.7) * s, bh = (o.bh || 0.3) * s, bw = (o.bw || 0.28) * s;

  const body = box(bw, bh, bl, 0, 0, 0, P.body);
  g.add(body);
  if (P.belly) g.add(box(bw * 0.7, bh * 0.4, bl * 0.8, 0, -bh * 0.28, 0, P.belly));

  // eyes on sides
  for (const sx of [-1, 1]) {
    g.add(box(0.05 * s, 0.06 * s, 0.06 * s, sx * (bw / 2 + 0.01), bh * 0.18, bl * 0.3, BLACK));
  }

  // tail fin
  const tail = box(0.05 * s, bh * 0.9, 0.22 * s, 0, 0, -bl / 2 - 0.1 * s, P.accent || P.body);
  g.add(tail);
  // dorsal fin
  g.add(box(0.05 * s, 0.16 * s, bl * 0.4, 0, bh / 2 + 0.06 * s, -bl * 0.1, P.accent || P.body));

  if (o.snout) {
    g.add(box(bw * 0.5, bh * 0.5, 0.18 * s, 0, 0, bl / 2 + 0.08 * s, P.body));
  }
  if (o.dorsal) {
    // dolphin-style dorsal fin (angled)
    const fin = box(0.05 * s, 0.22 * s, 0.26 * s, 0, bh / 2 + 0.1 * s, -bl * 0.15, P.accent || P.body);
    fin.rotation.x = -0.5;
    g.add(fin);
  }
  if (o.flukes) {
    const f = box(0.3 * s, 0.05 * s, 0.18 * s, 0, 0.04 * s, -bl / 2 - 0.1 * s, P.accent || P.body);
    g.add(f);
  }
  if (o.axolotl) {
    // gill frills
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        g.add(box(0.05 * s, 0.05 * s, 0.14 * s,
          sx * (bw / 2 + 0.05 * s), bh * 0.2 + i * 0.06 * s - 0.06 * s, -bl * 0.25,
          P.accent || '#ff9ec4'));
      }
    }
    // legs
    const legs = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = box(0.05 * s, 0.16 * s, 0.05 * s, sx * bw * 0.4, -bh / 2 - 0.08 * s, sz * bl * 0.3, P.limb || P.body);
        g.add(leg);
        legs.push(leg);
      }
    }
    g.userData = { legs, tail, plan: 'fish' };
    return g;
  }
  if (o.tadpole) {
    // tail becomes a long paddle
    tail.scale.set(1, 1.6, 2.4);
  }

  g.userData = { tail, plan: 'fish' };
  return g;
}

function planBug(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const bw = (o.bw || 0.5) * s, bl = (o.bl || 0.7) * s, bh = (o.bh || 0.3) * s;
  const legN = o.legs || 6;
  const y = (o.lh || 0.16) * s;

  const body = box(bw, bh, bl, 0, y + bh / 2, 0, P.body);
  g.add(body);

  // head
  const headS = (o.headS || 0.3) * s;
  const head = box(headS, headS * 0.85, headS, 0, y + bh / 2 + 0.02, bl / 2 + headS / 2 - 0.02, P.head || P.body);
  g.add(head);
  eyes(g, y + bh / 2 + 0.08 * s, bl / 2 + headS + 0.01, headS * 0.28, headS * 0.22);

  // legs
  const legs = [];
  for (let i = 0; i < legN; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const t = Math.floor(i / 2) / Math.max(1, Math.ceil(legN / 2) - 1 || 1);
    const lz = (bl / 2 - 0.1) - t * (bl - 0.2);
    const leg = box(0.06 * s, 0.05 * s, 0.3 * s, side * (bw / 2 + 0.12 * s), y + 0.04, lz, P.limb || P.body);
    leg.rotation.z = side * 0.5;
    g.add(leg);
    legs.push(leg);
  }

  if (o.spider) {
    // flat abdomen raised a bit + fangs
    g.add(box(bw * 1.1, bh * 0.9, bl * 0.5, 0, y + bh / 2 + 0.05, -bl * 0.3, P.belly || P.body));
    g.add(box(0.06 * s, 0.12 * s, 0.06 * s, -0.08 * s, y + bh * 0.2, bl / 2 + headS, P.accent || '#222'));
    g.add(box(0.06 * s, 0.12 * s, 0.06 * s, 0.08 * s, y + bh * 0.2, bl / 2 + headS, P.accent || '#222'));
    // multiple eyes row
    for (let e = 0; e < 4; e++) {
      g.add(box(0.05 * s, 0.05 * s, 0.03, -0.12 * s + e * 0.08 * s, y + bh / 2 + 0.12 * s, bl / 2 + headS + 0.02, BLACK));
    }
  }
  let bugWings = null;
  if (o.wings) {
    bugWings = [];
    for (const sx of [-1, 1]) {
      const wing = box(0.3 * s, 0.04, 0.34 * s, sx * (bw / 2 + 0.14 * s), y + bh + 0.1, -0.05, '#cfe8ff');
      wing.geometry.translate(sx * 0.14, 0, 0);
      wing.position.x = sx * bw / 2;
      g.add(wing);
      bugWings.push(wing);
    }
  }
  if (o.silverfish) {
    // segmented ridges
    for (let i = 0; i < 3; i++) {
      g.add(box(bw * 1.04, bh * 1.04, 0.06, 0, y + bh / 2, -bl * 0.2 + i * 0.16 * s, P.accent || P.body));
    }
    // antennae
    g.add(box(0.03, 0.03, 0.24, -0.06 * s, y + bh + 0.06, bl / 2 + headS + 0.1, P.limb || P.body));
    g.add(box(0.03, 0.03, 0.24, 0.06 * s, y + bh + 0.06, bl / 2 + headS + 0.1, P.limb || P.body));
  }

  g.userData = { legs, head, wings: bugWings || undefined, plan: 'bug' };
  return g;
}

function planBlob(P, o = {}) {
  const g = new THREE.Group();
  const s = (o.size || 1) * (o.scale || 1);
  const w = 0.8 * s;
  const body = box(w, w, w, 0, w / 2, 0, P.body);
  g.add(body);
  // face on +Z
  g.add(box(0.14 * s, 0.14 * s, 0.03, -0.16 * s, w * 0.62, w / 2 + 0.02, BLACK));
  g.add(box(0.14 * s, 0.14 * s, 0.03, 0.16 * s, w * 0.62, w / 2 + 0.02, BLACK));
  g.add(box(0.3 * s, 0.1 * s, 0.03, 0, w * 0.34, w / 2 + 0.02, BLACK));
  if (o.magma) {
    // glowing cracks
    g.add(box(w * 0.9, 0.06 * s, 0.02, 0, w * 0.5, w / 2 + 0.03, '#ffb020'));
    g.add(box(0.06 * s, w * 0.8, 0.02, -w * 0.2, w / 2, w / 2 + 0.03, '#ff7a10'));
  }
  g.userData = { body, plan: 'blob' };
  return g;
}

function planSquid(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const mantle = box(0.5 * s, 0.6 * s, 0.5 * s, 0, 0.8 * s, 0, P.body);
  mantle.rotation.x = 0.15;
  g.add(mantle);
  eyes(g, 0.9 * s, 0.27 * s, 0.14 * s, 0.11 * s, WHITE);
  g.add(box(0.05 * s, 0.05 * s, 0.03, -0.14 * s, 0.9 * s, 0.28 * s, BLACK));
  g.add(box(0.05 * s, 0.05 * s, 0.03, 0.14 * s, 0.9 * s, 0.28 * s, BLACK));

  const tentacles = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tx = Math.cos(a) * 0.17 * s;
    const tz = Math.sin(a) * 0.17 * s;
    const t = box(0.09 * s, 0.55 * s, 0.09 * s, tx, 0.3 * s, tz, P.limb || P.body);
    pivot(t, 'y', -0.25 * s);
    t.position.set(tx, 0.55 * s, tz);
    g.add(t);
    tentacles.push(t);
  }
  if (o.glow) {
    // lighter spots
    g.add(box(0.2 * s, 0.2 * s, 0.02, 0, 0.85 * s, -0.26 * s, '#7dfcff'));
  }
  g.userData = { tentacles, plan: 'squid' };
  return g;
}

function planGhast(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const w = 1.6 * s;
  g.add(box(w, w * 0.8, w, 0, 1.4 * s, 0, P.body));
  // face
  const eyeY = 1.5 * s;
  if (o.happy) {
    g.add(box(0.18 * s, 0.1 * s, 0.03, -0.3 * s, eyeY, w / 2 + 0.02, BLACK));
    g.add(box(0.18 * s, 0.1 * s, 0.03, 0.3 * s, eyeY, w / 2 + 0.02, BLACK));
    g.add(box(0.3 * s, 0.12 * s, 0.03, 0, eyeY - 0.3 * s, w / 2 + 0.02, BLACK)); // smile
  } else {
    g.add(box(0.2 * s, 0.16 * s, 0.03, -0.3 * s, eyeY, w / 2 + 0.02, BLACK));
    g.add(box(0.2 * s, 0.16 * s, 0.03, 0.3 * s, eyeY, w / 2 + 0.02, BLACK));
    g.add(box(0.24 * s, 0.1 * s, 0.03, 0, eyeY - 0.34 * s, w / 2 + 0.02, BLACK));
  }

  const tentacles = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tx = Math.cos(a) * 0.5 * s;
    const tz = Math.sin(a) * 0.5 * s;
    const len = (0.7 + (i % 3) * 0.25) * s;
    const t = box(0.16 * s, len, 0.16 * s, tx, 1.0 * s - len / 2, tz, P.limb || P.body);
    g.add(t);
    tentacles.push(t);
  }
  g.userData = { tentacles, plan: 'ghast' };
  return g;
}

function planGuardian(P, o = {}) {
  const g = new THREE.Group();
  const s = o.scale || 1;
  const bl = 1.1 * s, bh = 0.8 * s, bw = 0.7 * s;
  g.add(box(bw, bh, bl, 0, 0, 0, P.body));
  // big central eye
  g.add(box(0.26 * s, 0.26 * s, 0.06, 0, 0.08 * s, bl / 2 + 0.03, WHITE));
  g.add(box(0.12 * s, 0.12 * s, 0.04, 0, 0.08 * s, bl / 2 + 0.06, '#c8302a'));
  // spikes
  const spikes = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sp = box(0.08 * s, 0.08 * s, 0.3 * s,
      Math.cos(a) * bw * 0.55, Math.sin(a) * bh * 0.55, -bl * 0.1, P.accent || '#d8c060');
    sp.lookAt(0, 0, -bl);
    sp.rotation.z = a;
    g.add(sp);
    spikes.push(sp);
  }
  // tail
  const tail = box(0.1 * s, 0.5 * s, 0.3 * s, 0, 0, -bl / 2 - 0.12 * s, P.accent || P.body);
  g.add(tail);
  if (o.elder) {
    g.add(box(bw * 1.05, bh * 1.05, bl * 0.5, 0, bh * 0.3, -bl * 0.2, P.accent || P.body));
    // bushy eyebrows
    g.add(box(0.3 * s, 0.08 * s, 0.08, 0, 0.3 * s, bl / 2, P.accent || '#d8c060'));
  }
  g.userData = { tail, spikes, plan: 'guardian' };
  return g;
}

function planCreeper(P) {
  const g = new THREE.Group();
  const headS = 0.5;
  const bodyH = 0.75;
  const legs = [];
  //4 stubby legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = box(0.22, 0.3, 0.22, sx * 0.16, 0.3, sz * 0.2, P.limb || P.body);
      pivot(leg, 'y', -0.15);
      leg.position.y = 0.3;
      g.add(leg);
      legs.push(leg);
    }
  }
  g.add(box(0.5, bodyH, 0.32, 0, 0.3 + bodyH / 2, 0, P.body));
  const headY = 0.3 + bodyH + headS / 2;
  const head = box(headS, headS, headS, 0, headY, 0, P.head || P.body);
  g.add(head);
  // classic face
  const fz = headS / 2 + 0.02;
  g.add(box(0.14, 0.14, 0.03, -0.13, headY + 0.08, fz, BLACK));
  g.add(box(0.14, 0.14, 0.03, 0.13, headY + 0.08, fz, BLACK));
  g.add(box(0.1, 0.16, 0.03, 0, headY - 0.02, fz, BLACK));
  g.add(box(0.3, 0.1, 0.03, 0, headY - 0.16, fz, BLACK));
  g.add(box(0.08, 0.1, 0.03, -0.11, headY - 0.2, fz, BLACK));
  g.add(box(0.08, 0.1, 0.03, 0.11, headY - 0.2, fz, BLACK));
  g.userData = { legs, head, plan: 'creeper' };
  return g;
}

function planGolem(P) {
  const g = new THREE.Group();
  const legH = 0.6, torsoH = 1.0, torsoW = 0.9, torsoD = 0.5;
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = box(0.34, legH, 0.4, sx * 0.26, legH, 0, P.limb || P.body);
    pivot(leg, 'y', -legH / 2);
    leg.position.y = legH;
    g.add(leg);
    legs.push(leg);
  }
  g.add(box(torsoW, torsoH, torsoD, 0, legH + torsoH / 2, 0, P.body));
  // vine markings
  g.add(box(0.08, torsoH * 0.8, 0.03, -0.2, legH + torsoH / 2, torsoD / 2 + 0.02, P.accent || '#5a7a3a'));
  g.add(box(0.08, torsoH * 0.5, 0.03, 0.25, legH + torsoH * 0.4, torsoD / 2 + 0.02, P.accent || '#5a7a3a'));

  const shoulderY = legH + torsoH - 0.1;
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = box(0.3, 1.1, 0.34, sx * (torsoW / 2 + 0.18), shoulderY, 0, P.limb || P.body);
    pivot(arm, 'y', -0.55);
    arm.position.set(sx * (torsoW / 2 + 0.18), shoulderY, 0);
    g.add(arm);
    arms.push(arm);
  }
  const headY = legH + torsoH + 0.22;
  const head = box(0.45, 0.44, 0.45, 0, headY, 0, P.head || P.body);
  g.add(head);
  g.add(box(0.1, 0.1, 0.04, -0.11, headY + 0.05, 0.24, BLACK));
  g.add(box(0.1, 0.1, 0.04, 0.11, headY + 0.05, 0.24, BLACK));
  g.add(box(0.2, 0.06, 0.04, 0, headY - 0.1, 0.24, BLACK)); // unibrow-ish mouth line
  g.userData = { legs, arms, head, plan: 'biped' };
  return g;
}

function planWither(P) {
  const g = new THREE.Group();
  const bodyY = 1.1;
  // ribbed floating body
  for (let i = 0; i < 4; i++) {
    g.add(box(0.7 - i * 0.08, 0.2, 0.4 - i * 0.04, 0, bodyY - i * 0.22, 0, P.body));
  }
  // three heads
  const heads = [];
  for (const sx of [-1, 0, 1]) {
    const head = box(0.42, 0.42, 0.42, sx * 0.5, bodyY + 0.45, 0, P.head || P.body);
    g.add(head);
    heads.push(head);
    // eye sockets glow
    g.add(box(0.1, 0.08, 0.03, sx * 0.5 - 0.1, bodyY + 0.5, 0.23, '#ff2a2a'));
    g.add(box(0.1, 0.08, 0.03, sx * 0.5 + 0.1, bodyY + 0.5, 0.23, '#ff2a2a'));
  }
  // small arms
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = box(0.16, 0.5, 0.16, sx * 0.42, bodyY - 0.3, 0, P.limb || P.body);
    pivot(arm, 'y', -0.25);
    arm.position.set(sx * 0.42, bodyY - 0.1, 0);
    g.add(arm);
    arms.push(arm);
  }
  g.userData = { heads, arms, plan: 'wither', floatY: bodyY };
  return g;
}

function planDragon(P) {
  const g = new THREE.Group();
  // body
  const body = box(1.6, 1.4, 3.2, 0, 2.4, 0, P.body);
  g.add(body);
  // neck + head
  g.add(box(0.8, 0.8, 1.2, 0, 2.7, 2.0, P.body));
  const head = box(1.1, 0.9, 1.3, 0, 2.8, 3.1, P.head || P.body);
  g.add(head);
  g.add(box(0.16, 0.16, 0.05, -0.3, 2.95, 3.78, '#ffdd33'));
  g.add(box(0.16, 0.16, 0.05, 0.3, 2.95, 3.78, '#ffdd33'));
  // horns
  g.add(box(0.14, 0.5, 0.14, -0.4, 3.4, 2.9, P.accent || '#2a2a33'));
  g.add(box(0.14, 0.5, 0.14, 0.4, 3.4, 2.9, P.accent || '#2a2a33'));
  // tail
  const tail = box(0.6, 0.6, 1.6, 0, 2.3, -2.2, P.body);
  g.add(tail);
  g.add(box(0.4, 0.4, 1.2, 0, 2.2, -3.4, P.body));
  // wings (pivot at shoulders)
  const wings = [];
  for (const sx of [-1, 1]) {
    const wing = box(3.4, 0.18, 2.4, sx * 2.2, 3.0, -0.2, P.accent || P.body);
    wing.position.set(sx * 0.8, 3.0, -0.2);
    wing.geometry.translate(sx * 1.7, 0, 0);
    g.add(wing);
    wings.push(wing);
    // wing membrane ribs
    const rib = box(3.0, 0.1, 0.2, sx * 2.4, 3.0, -1.0, P.body);
    rib.position.set(sx * 0.8, 3.0, -1.0);
    rib.geometry.translate(sx * 1.5, 0, 0);
    g.add(rib);
    wings.push(rib);
  }
  // legs
  for (const sx of [-1, 1]) {
    g.add(box(0.4, 1.0, 0.5, sx * 0.7, 1.4, 0.7, P.limb || P.body));
    g.add(box(0.4, 1.0, 0.5, sx * 0.7, 1.4, -1.0, P.limb || P.body));
  }
  g.userData = { wings, head, tail, plan: 'dragon' };
  return g;
}

function planBlaze(P, o = {}) {
  const g = new THREE.Group();
  // core
  const head = box(0.5, 0.5, 0.5, 0, 1.5, 0, P.head || P.body);
  g.add(head);
  g.add(box(0.6, 0.7, 0.6, 0, 0.9, 0, P.body));
  eyes(g, 1.55, 0.27, 0.12, 0.12);
  // floating rods
  const rods = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const r = 0.55;
    const rod = box(0.1, 0.5, 0.1, Math.cos(a) * r, 0.9 + (i % 2) * 0.5, Math.sin(a) * r, P.accent || '#ffb020');
    g.add(rod);
    rods.push(rod);
  }
  g.userData = { rods, head, plan: 'blaze', floatBase: 1.0 };
  return g;
}

function planPhantom(P) {
  const g = new THREE.Group();
  g.add(box(0.7, 0.4, 1.2, 0, 1.2, 0, P.body));
  const head = box(0.5, 0.4, 0.5, 0, 1.25, 0.8, P.head || P.body);
  g.add(head);
  eyes(g, 1.3, 1.07, 0.14, 0.14, '#ffd23a');
  // ribs
  for (let i = 0; i < 3; i++) {
    g.add(box(0.5, 0.08, 0.08, 0, 1.0, -0.3 - i * 0.25, P.accent || '#3a6a5a'));
  }
  const wings = [];
  for (const sx of [-1, 1]) {
    const wing = box(2.2, 0.14, 1.4, sx * 0.5, 1.3, -0.1, P.accent || P.body);
    wing.geometry.translate(sx * 1.1, 0, 0);
    g.add(wing);
    wings.push(wing);
  }
  // tail barb
  g.add(box(0.12, 0.12, 0.5, 0, 1.1, -0.9, P.accent || P.body));
  g.userData = { wings, head, plan: 'phantom', floatBase: 1.2 };
  return g;
}

const PLANS = {
  biped: planBiped,
  quad: planQuad,
  bird: planBird,
  fish: planFish,
  bug: planBug,
  blob: planBlob,
  squid: planSquid,
  ghast: planGhast,
  guardian: planGuardian,
  creeper: planCreeper,
  golem: planGolem,
  wither: planWither,
  dragon: planDragon,
  blaze: planBlaze,
  phantom: planPhantom,
};

const templateCache = new Map();
// Live part references (meshes) live OUTSIDE userData: three's Object3D.clone
// JSON-serializes userData, which would throw on circular mesh references.
const templateParts = new WeakMap();

/** Build (once) and return the shared template group for a mob def. */
export function getTemplate(def) {
  let tpl = templateCache.get(def.name);
  if (tpl) return tpl;
  const planFn = PLANS[def.model.plan];
  if (!planFn) throw new Error(`unknown mob plan: ${def.model.plan}`);
  tpl = planFn(def.model.palette, def.model.opts || {});
  templateParts.set(tpl, tpl.userData);
  tpl.userData = { plan: tpl.userData.plan }; // JSON-safe
  templateCache.set(def.name, tpl);
  return tpl;
}

/** Instance clone — shares geometry/materials with the template. */
export function buildMobMesh(def) {
  const tpl = getTemplate(def);
  const srcParts = templateParts.get(tpl);
  const mesh = tpl.clone(true);

  // clone() preserves child order — map template nodes to clone nodes by index
  const srcChildren = [];
  tpl.traverse((o) => srcChildren.push(o));
  const cloneChildren = [];
  mesh.traverse((o) => cloneChildren.push(o));
  const map = new Map();
  for (let i = 0; i < srcChildren.length; i++) map.set(srcChildren[i], cloneChildren[i]);

  const ud = { plan: srcParts.plan };
  for (const [k, v] of Object.entries(srcParts)) {
    if (k === 'plan') continue;
    if (Array.isArray(v)) ud[k] = v.map((m) => map.get(m)).filter(Boolean);
    else if (v && v.isObject3D) ud[k] = map.get(v);
    else ud[k] = v;
  }
  mesh.userData = ud;
  return mesh;
}

/** Dispose cached templates (world teardown — rarely needed). */
export function clearModelCache() {
  templateCache.clear();
}

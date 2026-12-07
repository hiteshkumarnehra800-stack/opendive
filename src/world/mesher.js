// Chunk mesher: builds render geometry from voxel data with face culling,
// per-vertex ambient occlusion, atlas UVs, and a sway attribute for plants.
// Two geometries per chunk: opaque/cutout (with alpha-tested material) and water.

import { BLOCK, BLOCK_DEFS, faceVisible, isPlant } from '../core/blocks.js';
import { CHUNK_SIZE, CHUNK_HEIGHT } from './generator.js';
import { uvRect } from '../gfx/textures.js';

// Face tables — vertex orders verified so cross(v1-v0, v2-v0) matches the normal.
// corners: 4 positions; uvC: corresponding [u,v] in tile space; aoC: neighbor offsets.
const FACES = [
  { // +X
    dir: [1, 0, 0],
    corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [0, 1, 0], t2: [0, 0, 1],
  },
  { // -X
    dir: [-1, 0, 0],
    corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [0, 1, 0], t2: [0, 0, 1],
  },
  { // +Y
    dir: [0, 1, 0],
    corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [1, 0, 0], t2: [0, 0, 1],
  },
  { // -Y
    dir: [0, -1, 0],
    corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [1, 0, 0], t2: [0, 0, 1],
  },
  { // +Z
    dir: [0, 0, 1],
    corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [1, 0, 0], t2: [0, 1, 0],
  },
  { // -Z
    dir: [0, 0, -1],
    corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
    uvs: [[0, 0], [0, 1], [1, 1], [1, 0]],
    t1: [1, 0, 0], t2: [0, 1, 0],
  },
];

const AO_LEVELS = [0.55, 0.72, 0.87, 1.0];

class GeoBuf {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.col = [];
    this.sway = [];
    this.idx = [];
    this.count = 0;
  }
  get empty() { return this.count === 0; }
}

// Build one quad for a face.
function pushQuad(buf, base, face, tile, nx, ny, nz, ao, swayTop) {
  const rect = uvRect(tile);
  const { corners, uvs } = face;
  const start = buf.count;
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    buf.pos.push(base[0] + c[0], base[1] + c[1], base[2] + c[2]);
    buf.norm.push(nx, ny, nz);
    const u = uvs[i][0];
    const v = uvs[i][1];
    buf.uv.push(
      rect.u0 + (rect.u1 - rect.u0) * u,
      rect.v0 + (rect.v1 - rect.v0) * v
    );
    const a = ao[i];
    buf.col.push(a, a, a);
    buf.sway.push(swayTop ? (c[1] === 1 ? 1 : 0) : 0);
  }
  // flip quad if AO gradient would look wrong (standard fix)
  if (ao[0] + ao[2] > ao[1] + ao[3]) {
    buf.idx.push(start + 1, start + 2, start + 3, start + 1, start + 3, start + 0);
  } else {
    buf.idx.push(start + 0, start + 1, start + 2, start + 0, start + 2, start + 3);
  }
  buf.count += 4;
}

function computeAO(getBlock, wx, wy, wz, face, cornerIdx) {
  const n = face.dir;
  const t1 = face.t1;
  const t2 = face.t2;
  const c = face.corners[cornerIdx];
  // tangent sign: corner component along each tangent is 0 or 1
  // find how corner maps onto tangents:
  // corner = normal component + t1 component + t2 component
  const nComp = n[0] !== 0 ? c[0] : n[1] !== 0 ? c[1] : c[2];
  const t1Comp = t1[0] !== 0 ? c[0] : t1[1] !== 0 ? c[1] : c[2];
  const t2Comp = t2[0] !== 0 ? c[0] : t2[1] !== 0 ? c[1] : c[2];
  void nComp;
  const s1 = t1Comp === 1 ? 1 : -1;
  const s2 = t2Comp === 1 ? 1 : -1;
  // base cell = block + normal
  const bx = wx + n[0], by = wy + n[1], bz = wz + n[2];
  const occ = (x, y, z) => {
    const id = getBlock(x, y, z);
    return id !== BLOCK.AIR && id !== BLOCK.WATER && !isPlant(id) && id !== BLOCK.LEAVES && id !== BLOCK.GLASS ? 1 : 0;
  };
  const side1 = occ(bx + t1[0] * s1, by + t1[1] * s1, bz + t1[2] * s1);
  const side2 = occ(bx + t2[0] * s2, by + t2[1] * s2, bz + t2[2] * s2);
  const diag = occ(
    bx + t1[0] * s1 + t2[0] * s2,
    by + t1[1] * s1 + t2[1] * s2,
    bz + t1[2] * s1 + t2[2] * s2
  );
  let level;
  if (side1 && side2) level = 0;
  else level = 3 - (side1 + side2 + diag);
  return AO_LEVELS[Math.max(0, Math.min(3, level))];
}

function tileForFace(def, faceIdx) {
  // faces: [top, bottom, side]
  if (faceIdx === 2) return def.faces[0]; // +Y top
  if (faceIdx === 3) return def.faces[1]; // -Y bottom
  return def.faces[2]; // sides
}

// Cross-quad plants: two diagonal quads (each double-sided = 2 windings)
function pushPlant(buf, wx, wy, wz, tile) {
  const rect = uvRect(tile);
  const y0 = wy, y1 = wy + 1;
  const x0 = wx + 0.15, x1 = wx + 0.85;
  const z0 = wz + 0.15, z1 = wz + 0.85;

  const quads = [
    // diagonal 1: (x0,z0) -> (x1,z1)
    {
      pts: [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]],
      n: [-Math.SQRT1_2, 0, Math.SQRT1_2],
    },
    // diagonal 2: (x1,z0) -> (x0,z1)
    {
      pts: [[x1, y0, z0], [x0, y0, z1], [x0, y1, z1], [x1, y1, z0]],
      n: [-Math.SQRT1_2, 0, -Math.SQRT1_2],
    },
  ];

  for (const quad of quads) {
    const q = quad.pts;
    for (const flip of [false, true]) {
      const start = buf.count;
      const nrm = flip ? [-quad.n[0], -quad.n[1], -quad.n[2]] : quad.n;
      for (let i = 0; i < 4; i++) {
        const p = q[i];
        buf.pos.push(p[0], p[1], p[2]);
        buf.norm.push(nrm[0], nrm[1], nrm[2]);
        const u = i === 0 || i === 3 ? 0 : 1;
        const v = i < 2 ? 0 : 1;
        buf.uv.push(
          rect.u0 + (rect.u1 - rect.u0) * u,
          rect.v0 + (rect.v1 - rect.v0) * v
        );
        buf.col.push(1, 1, 1);
        buf.sway.push(p[1] === y1 ? 1 : 0.15);
      }
      if (flip) {
        // reverse winding of the same two triangles (0,3,2) + (0,2,1)
        buf.idx.push(start + 0, start + 3, start + 2, start + 0, start + 2, start + 1);
      } else {
        buf.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
      buf.count += 4;
    }
  }
}

function toGeometry(buf, THREE) {
  if (buf.empty) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(buf.sway, 1));
  g.setIndex(buf.idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Build geometries for one chunk.
 * @param world must expose getChunk(cx, cz)
 * @param cx,cz chunk coords
 * @returns {{ solid, glow, water, portal }} BufferGeometry|null entries
 */
export function buildChunkGeometry(world, cx, cz, THREE) {
  const solid = new GeoBuf();
  const glow = new GeoBuf();
  const water = new GeoBuf();
  const portal = new GeoBuf();
  const endPortal = new GeoBuf();
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const SIZE = CHUNK_SIZE;
  const H = CHUNK_HEIGHT;

  // Cache the 3x3 neighborhood of chunk arrays — direct indexing, no string keys.
  const nb = new Array(9);
  for (let oz = -1; oz <= 1; oz++) {
    for (let ox = -1; ox <= 1; ox++) {
      nb[(oz + 1) * 3 + (ox + 1)] = world.getChunk(cx + ox, cz + oz);
    }
  }
  const get = (x, y, z) => {
    if (y < 0 || y >= H) return BLOCK.AIR;
    const lx = x - baseX, lz = z - baseZ;
    const ox = lx < 0 ? -1 : lx >= SIZE ? 1 : 0;
    const oz = lz < 0 ? -1 : lz >= SIZE ? 1 : 0;
    const arr = nb[(oz + 1) * 3 + (ox + 1)];
    return arr[(y * SIZE + (lz - oz * SIZE)) * SIZE + (lx - ox * SIZE)];
  };

  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const id = get(wx, y, wz);
        if (id === BLOCK.AIR) continue;
        const def = BLOCK_DEFS[id];
        if (!def || def.kind === 'air') continue;

        if (def.kind === 'plant') {
          pushPlant(solid, wx, y, wz, def.faces[0]);
          continue;
        }

        // route to the right buffer
        let target;
        let lower = false;
        if (id === BLOCK.END_PORTAL) {
          target = endPortal;
        } else if (def.kind === 'portal') {
          target = portal;
        } else if (def.kind === 'fluid') {
          if (id === BLOCK.WATER) { target = water; }
          else { target = glow; } // lava: opaque + emissive
          lower = true;
        } else if (def.emissive) {
          target = glow;
        } else {
          target = solid;
        }

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];
          const nId = get(nx, ny, nz);
          if (!faceVisible(id, nId)) continue;

          const tile = tileForFace(def, f);

          if (def.kind === 'fluid') {
            // fluid faces only render against open air
            if (nId !== BLOCK.AIR) continue;
            const base = [wx, y, wz];
            const corners = face.corners.map((c) => [
              c[0], Math.min(c[1], 0.875), c[2],
            ]);
            pushFluidQuad(target, base, face, corners, tile, face.dir[0], face.dir[1], face.dir[2]);
            continue;
          }

          if (def.kind === 'portal') {
            const base = [wx, y, wz];
            const corners = face.corners;
            pushFluidQuad(target, base, face, corners, tile, face.dir[0], face.dir[1], face.dir[2]);
            continue;
          }

          const ao = [0, 0, 0, 0];
          for (let ci = 0; ci < 4; ci++) {
            ao[ci] = computeAO(get, wx, y, wz, face, ci);
          }
          const base = [wx, y, wz];
          pushQuad(target, base, face, tile, face.dir[0], face.dir[1], face.dir[2], ao, false);
        }
      }
    }
  }

  return {
    solid: toGeometry(solid, THREE),
    glow: toGeometry(glow, THREE),
    water: toGeometry(water, THREE),
    portal: toGeometry(portal, THREE),
    endPortal: toGeometry(endPortal, THREE),
  };
}

function pushFluidQuad(buf, base, face, corners, tile, nx, ny, nz) {
  const rect = uvRect(tile);
  const uvs = face.uvs;
  const start = buf.count;
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    buf.pos.push(base[0] + c[0], base[1] + c[1], base[2] + c[2]);
    buf.norm.push(nx, ny, nz);
    const u = uvs[i][0];
    const v = uvs[i][1];
    buf.uv.push(
      rect.u0 + (rect.u1 - rect.u0) * u,
      rect.v0 + (rect.v1 - rect.v0) * v
    );
    buf.col.push(1, 1, 1);
    buf.sway.push(0);
  }
  buf.idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
  buf.count += 4;
}


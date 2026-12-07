// Validates custom GLSL: runs onBeforeCompile injections against three's real
// shader chunks, resolves includes, and parses the result with a GLSL parser.
// Run: node tests/shader.test.mjs

import * as THREE from 'three';
import { parser } from '@shaderfrog/glsl-parser';
import { createTerrainMaterial, createWaterMaterial } from '../src/gfx/materials.js';
import { SkySystem } from '../src/gfx/sky.js';

let failures = 0;

function resolveIncludes(src) {
  return src.replace(/#include <([a-zA-Z0-9_]+)>/g, (m, name) => {
    const chunk = THREE.ShaderChunk[name];
    if (chunk === undefined) throw new Error(`unknown include: ${name}`);
    return resolveIncludes(chunk);
  });
}

// The parser's preprocessor support is limited (three's own shaders fail on
// #if/#else structure), so strip conditional structure before syntax checking.
// Both branches of conditionals remain, which is syntactically fine; #define
// lines are kept so macro calls still parse as function-like tokens.
function stripDirectives(src) {
  return src
    .split('\n')
    .filter((l) => !/^\s*#(if|ifdef|ifndef|else|elif|endif)/.test(l))
    .join('\n')
    // three shares one function body between two signatures via #if — after
    // stripping, that leaves a nested function definition. Keep one signature.
    .replace(/void computeMultiscatteringIridescence\s*\([^)]*\)\s*\{/g, '')
    // three-way #if/#elif/#else inside a call's argument list leaves the three
    // candidate args concatenated without commas — keep the first.
    .replace(/vNormalMapUv\s+vClearcoatNormalMapUv\s+vUv/g, 'vNormalMapUv');
}

function runMaterial(name, mat, kind) {
  const base = THREE.ShaderLib[kind] || THREE.ShaderLib.physical;
  const shader = {
    uniforms: THREE.UniformsUtils.clone(base.uniforms),
    vertexShader: base.vertexShader,
    fragmentShader: base.fragmentShader,
  };
  mat.onBeforeCompile(shader);

  const vs = resolveIncludes(shader.vertexShader);
  const fs = resolveIncludes(shader.fragmentShader);

  try {
    parser.parse(stripDirectives(vs));
    console.log(`  ok  ${name} vertex (${vs.length} chars)`);
  } catch (e) {
    failures++;
    console.error(`FAIL  ${name} vertex: ${e.message}`);
  }
  try {
    parser.parse(stripDirectives(fs));
    console.log(`  ok  ${name} fragment (${fs.length} chars)`);
  } catch (e) {
    failures++;
    console.error(`FAIL  ${name} fragment: ${e.message}`);
  }

  // ensure injections actually landed
  return { vs, fs };
}

// --- terrain material ---
const fakeMaps = {
  albedo: { isTexture: true },
  normal: { isTexture: true },
  rough: { isTexture: true },
  crack: { isTexture: true },
  waterTile: 12,
  uvRect: () => ({ u0: 0.1, v0: 0.1, u1: 0.2, v1: 0.2 }),
};

const terrain = createTerrainMaterial(THREE, fakeMaps);
const t = runMaterial('terrain', terrain, 'meshphysical');
if (!t.vs.includes('aSway')) { failures++; console.error('FAIL  terrain sway injection missing'); }
else console.log('  ok  terrain sway injection present');

const water = createWaterMaterial(THREE, fakeMaps);
const w = runMaterial('water', water, 'meshphysical');
for (const marker of ['uWaterRect', 'vWPos', 'tbnW', 'uSunDir']) {
  if (!w.vs.includes(marker) && !w.fs.includes(marker)) {
    failures++; console.error(`FAIL  water injection missing: ${marker}`);
  } else {
    console.log(`  ok  water injection present: ${marker}`);
  }
}

// --- sky shader ---
const scene = new THREE.Scene();
const sky = new SkySystem(THREE, scene, null);
const skyMat = sky.mesh.material;
try {
  const svs = resolveIncludes(skyMat.vertexShader);
  const sfs = resolveIncludes(skyMat.fragmentShader);
  parser.parse(stripDirectives(svs));
  parser.parse(stripDirectives(sfs));
  console.log('  ok  sky vertex + fragment');
} catch (e) {
  failures++;
  console.error(`FAIL  sky: ${e.message}`);
}

console.log(failures ? `\n${failures} shader failures` : '\nall shaders parsed OK');
process.exit(failures ? 1 : 0);

// Materials: PBR terrain material (atlas + vertex AO + plant wind) and animated water.

import { uvRect } from './textures.js';
import { TILE } from '../core/blocks.js';

export const sharedUniforms = {
  uTime: { value: 0 },
  uSunDir: { value: null },      // THREE.Vector3, set by sky
  uSunColor: { value: null },    // THREE.Color
  uDayFactor: { value: 1 },      // 0 night … 1 day
};

export function createTerrainMaterial(THREE, maps) {
  const mat = new THREE.MeshStandardMaterial({
    map: maps.albedo,
    normalMap: maps.normal,
    roughnessMap: maps.rough,
    metalnessMap: maps.rough,
    roughness: 1.0,
    metalness: 1.0,
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.FrontSide,
    envMapIntensity: 0.65,
    normalScale: new THREE.Vector2(1.1, 1.1),
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aSway;
         uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         if (aSway > 0.001) {
           vec4 wp = modelMatrix * vec4(position, 1.0);
           float ph = wp.x * 0.9 + wp.z * 0.7;
           transformed.x += sin(uTime * 1.7 + ph) * 0.055 * aSway;
           transformed.z += cos(uTime * 1.35 + ph * 1.3) * 0.045 * aSway;
           transformed.y += sin(uTime * 2.1 + ph * 0.6) * 0.012 * aSway;
         }`
      );
  };
  mat.customProgramCacheKey = () => 'terrain-sway';
  return mat;
}

export function createWaterMaterial(THREE, maps) {
  if (!sharedUniforms.uSunDir.value) {
    sharedUniforms.uSunDir.value = new THREE.Vector3(0.6, 0.8, 0.3);
    sharedUniforms.uSunColor.value = new THREE.Color(1.0, 0.95, 0.85);
  }
  const rect = maps.uvRect(maps.waterTile);
  const waterRect = new THREE.Vector4(rect.u0, rect.v0, rect.u1 - rect.u0, rect.v1 - rect.v0);

  const mat = new THREE.MeshStandardMaterial({
    map: maps.albedo,
    normalMap: maps.normal,
    color: new THREE.Color(0x4d93cf),
    transparent: true,
    opacity: 0.76,
    roughness: 0.06,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.0,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;
    shader.uniforms.uDayFactor = sharedUniforms.uDayFactor;
    shader.uniforms.uWaterRect = { value: waterRect };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         varying vec3 vWPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         {
           vec4 wp4 = modelMatrix * vec4(position, 1.0);
           float w = sin(wp4.x * 0.7 + uTime * 1.4) * 0.035
                   + sin(wp4.z * 0.55 - uTime * 1.1) * 0.035
                   + sin((wp4.x + wp4.z) * 0.35 + uTime * 0.8) * 0.02;
           transformed.y += w;
           vWPos = wp4.xyz;
         }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;
         uniform vec3 uSunDir;
         uniform vec3 uSunColor;
         uniform float uDayFactor;
         uniform vec4 uWaterRect;
         varying vec3 vWPos;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `{
           // dual-layer scrolling normals, sampled inside the water atlas tile
           vec2 uv1 = uWaterRect.xy + fract(vWPos.xz * 0.11 + vec2(uTime * 0.020, uTime * 0.013)) * uWaterRect.zw;
           vec2 uv2 = uWaterRect.xy + fract(vWPos.xz * 0.063 + vec2(-uTime * 0.015, uTime * 0.019)) * uWaterRect.zw;
           vec3 mapN1 = texture2D(normalMap, uv1).xyz * 2.0 - 1.0;
           vec3 mapN2 = texture2D(normalMap, uv2).xyz * 2.0 - 1.0;
           vec3 mapN = normalize(mapN1 + mapN2 * 0.85);
           mapN.xy *= normalScale * 0.85;
           mapN = normalize(mapN);
           // tangent frame from world-position derivatives (matches custom UVs)
           vec3 dpx = dFdx(vWPos);
           vec3 dpy = dFdy(vWPos);
           vec2 dux = dFdx(uv1);
           vec2 duy = dFdy(uv1);
           vec3 dp2perp = cross(dpy, normal);
           vec3 dp1perp = cross(normal, dpx);
           vec3 T = dp2perp * dux.x + dp1perp * duy.x;
           vec3 B = dp2perp * dux.y + dp1perp * duy.y;
           float invmax = inversesqrt(max(dot(T, T), dot(B, B)));
           mat3 tbnW = mat3(T * invmax, B * invmax, normal);
           normal = normalize(tbnW * mapN);
         }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         {
           vec3 viewDirW = normalize(cameraPosition - vWPos);
           vec3 nW = normalize(normal);
           vec3 h = normalize(uSunDir + viewDirW);
           float spec = pow(max(dot(nW, h), 0.0), 420.0);
           totalEmissiveRadiance += uSunColor * spec * 2.6 * uDayFactor;
           float fres = pow(1.0 - max(dot(nW, viewDirW), 0.0), 3.0);
           totalEmissiveRadiance += vec3(0.05, 0.11, 0.15) * fres * uDayFactor;
         }`
      );
  };
  mat.customProgramCacheKey = () => 'water-anim';
  return mat;
}

// Simple sky-tinted environment for PBR reflections (static gradient is fine)
export function createEnvironment(THREE, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const scene = new THREE.Scene();

  const geo = new THREE.SphereGeometry(50, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
      fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 horizon = vec3(0.72, 0.84, 0.95);
        vec3 zenith = vec3(0.22, 0.45, 0.85);
        vec3 ground = vec3(0.25, 0.24, 0.2);
        vec3 col = vDir.y >= 0.0
          ? mix(horizon, zenith, pow(clamp(vDir.y, 0.0, 1.0), 0.55))
          : mix(horizon, ground, clamp(-vDir.y * 3.0, 0.0, 1.0));
        // warm sun patch for speculars
        float sun = pow(max(dot(normalize(vDir), normalize(vec3(0.5, 0.6, 0.3))), 0.0), 24.0);
        col += vec3(1.0, 0.9, 0.7) * sun * 2.0;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);
  const rt = pmrem.fromScene(scene, 0.04);
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  return rt.texture;
}

/**
 * Emissive material for glowstone, lava and other light-emitting blocks.
 * Uses the albedo as its emissive map so glowing blocks bloom at night.
 */
export function createGlowMaterial(THREE, maps) {
  const mat = new THREE.MeshStandardMaterial({
    map: maps.albedo,
    normalMap: maps.normal,
    roughnessMap: maps.rough,
    metalnessMap: maps.metal,
    vertexColors: true,
    roughness: 1.0,
    metalness: 1.0,
    alphaTest: 0.5,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: maps.albedo,
    emissiveIntensity: 1.15,
  });
  mat.name = 'glow';
  return mat;
}

/**
 * Nether portal curtain — bright, animated, translucent.
 */
export function createPortalMaterial(THREE, maps, sharedUniforms, tile = TILE.PORTAL) {
  const mat = new THREE.MeshBasicMaterial({
    map: maps.albedo, // required: the shader below samples `map`
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
    color: new THREE.Color(1.35, 0.85, 1.7), // HDR tint → picks up bloom
  });
  mat.name = 'portal';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedUniforms.uTime;
    const pr = uvRect(tile);
    shader.uniforms.uPortalRect = {
      value: new THREE.Vector4(pr.u0, pr.v0, pr.u1 - pr.u0, pr.v1 - pr.v0),
    };
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPortalPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPortalPos = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        uniform vec4 uPortalRect;
        varying vec2 vPortalPos;`)
      .replace('#include <map_fragment>', `
        vec2 pLocal = (vPortalPos - uPortalRect.xy) / uPortalRect.zw;
        vec2 pUv = uPortalRect.xy + fract(pLocal + vec2(0.0, uTime * 0.35)) * uPortalRect.zw;
        vec4 sampledDiffuseColor = texture2D(map, pUv);
        diffuseColor *= sampledDiffuseColor;`);
  };
  mat.customProgramCacheKey = () => `terraforge-portal-${tile}`;
  return mat;
}

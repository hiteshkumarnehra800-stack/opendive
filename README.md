# TerraForge

A browser-based voxel sandbox with **Minecraft-style mechanics** and **realistic PBR graphics** — built with [Three.js](https://threejs.org) and Vite.

![status](https://img.shields.io/badge/status-playable-green)

## Play

```bash
npm install
npm run dev
```

Open the printed URL (default `http://localhost:5173`), click **CLICK TO PLAY**, and you're in.

## What's inside

### Realistic graphics
- **Procedural PBR texture atlas** — every block's albedo, normal map, roughness and metalness maps are generated at startup from multi-octave noise (no external assets): cracked stone, bark rings, voronoi cobblestone, layered sandstone, metallic ore veins, cutout foliage, …
- **Physically-based lighting** — ACES filmic tone mapping, sun + hemisphere lighting, PCF soft shadows that follow the player, environment probe for reflections (ore veins and water actually shine).
- **Shader sky dome** — atmosphere gradient, sun disc with bloom glow, two layers of drifting procedural clouds, stars, moon, and a full **day/night cycle** (8 minutes) that drives light color, fog and ambient.
- **Animated water** — dual scrolling normal maps, wave vertex displacement, fresnel rim, sun glitter, underwater fog/tint.
- **Post-processing** — subtle HDR bloom + FXAA.
- **Details** — per-vertex ambient occlusion, wind sway on grass/flowers, break particles tinted per block, hold-to-mine crack stages, first-person held-block viewmodel with swing animation.

### Minecraft-like gameplay
- Infinite procedural world: continents, hills, ridged mountains, beaches, oceans, deserts, snowy peaks, forests, caves, ore veins (coal/iron/gold), trees, cacti, flowers.
- Walk / **double-tap W to sprint** / sneak / jump, AABB physics and collision, swimming, **double-tap Space to fly** (creative style).
- Mine blocks (hold LMB, hardness-based timing) and place them (RMB) — mined blocks go to your inventory, placing consumes them.
- 9-slot hotbar (keys `1–9` or mouse wheel) + inventory screen (`E`) to rebind slots.
- Chunk-based world streaming around the player, block edits **saved to browser storage** (seed included), `NEW WORLD` button on the title screen.

## Controls

| Input | Action |
|---|---|
| `W A S D` | Move |
| `Space` | Jump / swim up / fly up |
| `Double Space` | Toggle flight |
| `Shift` | Sneak / fly down |
| `Double W` | Sprint |
| `LMB` (hold) | Mine block |
| `RMB` | Place block |
| `1–9` / wheel | Select hotbar slot |
| `E` | Inventory |
| `F3` | Debug overlay |
| `Esc` | Pause / release mouse |

## Development

```bash
npm test        # engine logic tests + GLSL injection parse checks
npm run build   # production bundle in dist/
```

Layout:

```
src/
  core/       noise, block registry, input, voxel raycast
  world/      terrain generator, chunk storage + save, mesher (AO, culling)
  gfx/        procedural PBR atlas, materials, sky, post-processing
  entities/   player physics, break particles
  systems/    mining/placing interaction, viewmodel
  ui/         HUD, hotbar, inventory
  audio/      procedural WebAudio sound effects
```

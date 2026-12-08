# TerraForge

A browser-based voxel sandbox with **Minecraft-style mechanics** and **realistic PBR graphics** — built with [Three.js](https://threejs.org) and Vite.

![status](https://img.shields.io/badge/status-playable-green)

## Play

```bash
npm install
npm run dev
```

Open the printed URL (default `http://localhost:5173`), create or pick a **world** (name + optional seed), then click **CLICK TO PLAY**.

## What's inside

### Realistic graphics
- **Procedural PBR texture atlas** — every block's albedo, normal map, roughness and metalness maps are generated at startup from multi-octave noise (no external assets): cracked stone, bark rings, voronoi cobblestone, layered sandstone, metallic ore veins, cutout foliage, …
- **Physically-based lighting** — ACES filmic tone mapping, sun + hemisphere lighting, PCF soft shadows that follow the player, environment probe for reflections (ore veins and water actually shine).
- **Shader sky dome** — atmosphere gradient, sun disc with bloom glow, two layers of drifting procedural clouds, stars, moon, and a full **day/night cycle** (8 minutes) that drives light color, fog and ambient.
- **Animated water** — dual scrolling normal maps, wave vertex displacement, fresnel rim, sun glitter, underwater fog/tint.
- **Post-processing** — subtle HDR bloom + FXAA.
- **Details** — per-vertex ambient occlusion, wind sway on grass/flowers, break particles tinted per block, hold-to-mine crack stages, first-person held-block viewmodel with swing animation.

### Minecraft-like gameplay
- **Multiple worlds** — world-selection screen with named worlds, optional seeds, per-world saves, play/delete, and migration of the original single-world save.
- Infinite procedural world: continents, hills, ridged mountains, beaches, oceans, deserts, snowy peaks, forests, caves, ore veins (coal/iron/gold), trees, cacti, flowers.
- **Weather** — dynamic rain and thunderstorms with falling streaks, storm-dimmed sun/sky, lightning flashes, rolling thunder, and snowfall on snowy biomes (suspended in the Nether).
- **The Nether** — build a 3×4 obsidian frame and light it with **flint & steel**; lava sea, netherrack caverns, glowstone, soul sand, quartz ore, basalt, and a bedrock ceiling. Same X/Z travel with an arrival platform + lit return portal. Red sky/fog, no weather.
- **Nether fortresses** — corridor grid of nether-brick halls with window slits, support pillars over the lava, and soul-sand **nether wart** farms at the intersections.
- **Health** — hearts, drowning air bubbles, fall damage, lava burn, mob attacks, explosions, natural regen, a death screen with the actual cause of death, and respawn (back at the world spawn, in the overworld).
- **87 mobs** — every mob from the roster is in the game with its own blocky model, category and spawn rules:
  - *Passive* (36): cow, pig, chicken, sheep, rabbit, llama, donkey, mooshroom, panda, polar bear, fox, goat, camel, frog, armadillo, axolotl, dolphin, turtle, squid, glow squid, cod, salmon, pufferfish, tropical fish, sniffer, nautilus, allay, bat, villager, wandering trader, horse, mule, parrot, strider, tadpole, camel husk, happy ghast, zombie nautilus, …
  - *Neutral* (18): wolf, ocelot, cat, bee, iron golem, enderman, spider, cave spider, slime, magma cube, piglin, piglin brute, zombified piglin, snow golem, zombie/skeleton horse, trader llama, drowned — most fight back when provoked.
  - *Hostile* (31): zombie, husk, drowned, stray, skeleton, wither skeleton, witch, creeper (hisses, then explodes and breaks blocks), phantom, ghast, blaze, endermite, shulker, silverfish, vex, vindicator, pillager, ravager, evoker, warden (sonic boom), guardian, elder guardian, hoglin, zoglin, parched, breeze, bogged, creaking, zombie villager, …
  - *Bosses* (2) with health bars — see below.
- **AI behaviors** — flocking wanderers, flee-on-hit animals, pack hunters, flyers, swimmers, spider leap-attacks, enderman teleport-anger, llama spitting, ranged skeleton/witch volleys, evoker fangs, warden sonics, splitter slimes, and projectiles (arrows, fireballs, ghast fireballs, potions, homing bullets, wind charges, magic).
- **The Wither** — build the vanilla soul-sand **T**, place three wither skull blocks on top; the structure is detected on placement and the Wither is summoned with a birth explosion. 300 HP, hovering skull volleys, block-breaking explosions, boss bar; drops a wither skull (22%).
- **The End** — a third dimension: build a flat 5×5 obsidian ring with a 3×3 hole and light it with flint & steel (top/bottom face) to open the **End portal**. Floating end-stone island, obsidian pillars topped with end crystals, void sky with permanent stars, pre-lit return portal home (remembers where you entered).
- **Ender Dragon** — circles the island, dives at you, breathes exploding fireballs; 200 HP boss bar, and killing it marks the world (the dragon does not respawn).
- Walk / **double-tap W to sprint** / sneak / jump, AABB physics and collision, swimming, **double-tap Space to fly** (creative style).
- Mine blocks (hold LMB, hardness-based timing) and place them (RMB) — mined blocks go to your inventory, placing consumes them.
- 9-slot hotbar (keys `1–9` or mouse wheel) + inventory screen (`E`) to rebind slots (flint & steel included).
- Chunk-based world streaming around the player, block edits **saved to browser storage** per world and dimension.

## Controls

| Input | Action |
|---|---|
| `W A S D` | Move |
| `Space` | Jump / swim up / fly up |
| `Double Space` | Toggle flight |
| `Shift` | Sneak / fly down |
| `Double W` | Sprint |
| `LMB` (hold) | Mine block / attack mobs |
| `RMB` | Place block / use flint & steel (ignite portal) |
| `1–9` / wheel | Select hotbar slot |
| `E` | Inventory |
| `F3` | Debug overlay |
| `Esc` | Pause / release mouse |

**Mobile (touch):** on phones/tablets a touch layout appears automatically —
left virtual joystick to move, drag anywhere to look, right-side buttons to
mine/attack (hold), place, jump (double-tap to fly), sneak/descend and sprint
(hold), plus inventory / debug / pause buttons top-right. Tap the hotbar to
switch items; the inventory has an ✕ close button.

## Development

```bash
npm test        # logic + texture atlas + GLSL parse + mob/end/wither tests
npm run build   # production bundle in dist/
```

Layout:

```
src/
  core/       noise, block registry, input, voxel raycast
  world/      terrain + nether + End generators, world store (multi-world saves),
              tri-dimension chunk storage, mesher (AO, culling, glow/portal/End portal)
  gfx/        procedural PBR atlas, materials, sky (day/night + nether + End), post-processing
  entities/   player physics + health, break particles, 87-mob registry,
              blocky mob models, mob AI + bosses
  systems/    mining/placing/portal interaction, weather (rain/storm/snow)
  ui/         HUD, hotbar, inventory, hearts, world select, death screen
  audio/      procedural WebAudio sound effects (weather, thunder, mobs, portal)
```

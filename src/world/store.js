// World list + per-world save persistence (localStorage).
// Meta:  terraforge_meta_v2 -> { activeId, worlds: [{id, name, seed, created}] }
// Saves: terraforge_save_<id> -> { overworld: {edits}, nether: {edits} }

const META_KEY = 'terraforge_meta_v2';
const SAVE_PREFIX = 'terraforge_save_';
const LEGACY_KEY = 'terraforge_world_v1';

export function stringToSeed(str) {
  str = String(str).trim();
  if (str === '') return (Math.random() * 0x7fffffff) | 0;
  if (/^-?\d+$/.test(str)) return (parseInt(str, 10) | 0) || 1;
  // string seed → stable hash
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) & 0x7fffffff;
}

export function loadMeta() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const m = JSON.parse(raw);
      if (m && Array.isArray(m.worlds)) return m;
    }
  } catch { /* corrupted */ }
  return migrateLegacy();
}

function migrateLegacy() {
  // v1 single-world save -> one world entry
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      const id = 'w' + Date.now();
      const meta = {
        activeId: id,
        worlds: [{ id, name: 'World', seed: data.seed | 0, created: Date.now() }],
      };
      localStorage.setItem(SAVE_PREFIX + id, JSON.stringify({
        overworld: data.edits || {},
        nether: {},
        end: {},
        flags: {},
      }));
      saveMeta(meta);
      localStorage.removeItem(LEGACY_KEY);
      return meta;
    }
  } catch { /* ignore */ }
  return { activeId: null, worlds: [] };
}

export function saveMeta(meta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch (e) {
    console.warn('meta save failed', e);
  }
}

export function getActiveWorld(meta) {
  if (!meta || !meta.activeId) return null;
  return meta.worlds.find((w) => w.id === meta.activeId) || null;
}

export function createWorld(name, seedInput) {
  const meta = loadMeta();
  const world = {
    id: 'w' + Date.now() + Math.floor(Math.random() * 1000),
    name: (name || 'New World').slice(0, 32),
    seed: stringToSeed(seedInput ?? ''),
    created: Date.now(),
  };
  meta.worlds.push(world);
  meta.activeId = world.id;
  saveMeta(meta);
  return world;
}

export function selectWorld(id) {
  const meta = loadMeta();
  if (meta.worlds.some((w) => w.id === id)) {
    meta.activeId = id;
    saveMeta(meta);
  }
}

export function deleteWorld(id) {
  const meta = loadMeta();
  meta.worlds = meta.worlds.filter((w) => w.id !== id);
  if (meta.activeId === id) meta.activeId = null;
  saveMeta(meta);
  try { localStorage.removeItem(SAVE_PREFIX + id); } catch { /* */ }
}

export function clearActive() {
  const meta = loadMeta();
  meta.activeId = null;
  saveMeta(meta);
}

export function loadSave(worldId) {
  try {
    const raw = localStorage.getItem(SAVE_PREFIX + worldId);
    if (raw) {
      const data = JSON.parse(raw);
      return {
        overworld: data.overworld || {},
        nether: data.nether || {},
        end: data.end || {},
        flags: data.flags || {},
      };
    }
  } catch { /* */ }
  return { overworld: {}, nether: {}, end: {}, flags: {} };
}

export function writeSave(worldId, data) {
  try {
    localStorage.setItem(SAVE_PREFIX + worldId, JSON.stringify(data));
    return true;
  } catch (e) {
    console.warn('world save failed', e);
    return false;
  }
}

// ============================================================================
//  Sauvegarde locale versionnee de La Guerre des Forts.
//  Preferences (difficulte, terrain, son) et statistiques de bataille ;
//  toute donnee abimee ou d'une autre forme retombe sur les valeurs par defaut.
// ============================================================================
import { DIFFICULTY_ORDER, MAPS } from './constants.js';
import { QUALITY_ORDER } from './quality.js';

export const STORAGE_KEY = 'guerre-des-forts-v1';

const MAP_IDS = new Set(MAPS.map((m) => m.id));
const count = (value, fallback = 0) => (Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback);

const emptyStats = () => ({ matches: 0, wins: 0, losses: 0, draws: 0, shots: 0, hits: 0 });
const unitRange = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback);

export const DEFAULT_SAVE = Object.freeze({
  version: 1,
  difficulty: 'normal',
  mapId: MAPS[0].id,
  muted: false,
  music: 0.7,
  sfx: 0.85,
  quality: 'auto',
  stats: Object.freeze(emptyStats()),
});

function normalizeStats(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const shots = count(src.shots);
  return {
    matches: count(src.matches),
    wins: count(src.wins),
    losses: count(src.losses),
    draws: count(src.draws),
    shots,
    hits: Math.min(count(src.hits), shots),
  };
}

export function normalizeSave(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    version: 1,
    difficulty: DIFFICULTY_ORDER.includes(src.difficulty) ? src.difficulty : DEFAULT_SAVE.difficulty,
    mapId: MAP_IDS.has(src.mapId) ? src.mapId : DEFAULT_SAVE.mapId,
    muted: typeof src.muted === 'boolean' ? src.muted : false,
    music: unitRange(src.music, DEFAULT_SAVE.music),
    sfx: unitRange(src.sfx, DEFAULT_SAVE.sfx),
    quality: QUALITY_ORDER.includes(src.quality) ? src.quality : DEFAULT_SAVE.quality,
    stats: normalizeStats(src.stats),
  };
}

export function readSave(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return normalizeSave(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeSave(null);
  }
}

export function writeSave(save, storage = globalThis.localStorage) {
  const clean = normalizeSave(save);
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* stockage indisponible : la partie continue sans persistance */
  }
  return clean;
}

export function recordResult(save, { winner = -1, shots = 0, hits = 0 } = {}) {
  const clean = normalizeSave(save);
  const s = clean.stats;
  const playedShots = count(shots);
  clean.stats = {
    matches: s.matches + 1,
    wins: s.wins + (winner === 0 ? 1 : 0),
    losses: s.losses + (winner === 1 ? 1 : 0),
    draws: s.draws + (winner < 0 ? 1 : 0),
    shots: s.shots + playedShots,
    hits: s.hits + Math.min(count(hits), playedShots),
  };
  return clean;
}

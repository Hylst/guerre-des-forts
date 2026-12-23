// ============================================================================
//  LA GUERRE DES FORTS — constantes, données de jeu et utilitaires partagés
// ============================================================================

export const GRID_W = 24;
export const GRID_D = 18;
export const MAX_STACK = 4;
export const GRAVITY = 18;
export const WIND_ACCEL = 0.14; // accélération (u/s²) par km/h de vent
export const PA_PER_TURN = 2;
export const MAX_WIND = 24;

export const STATE = {
  TITLE: 'TITLE',
  PLAYER_SELECT: 'PLAYER_SELECT',
  PLAYER_MOVE: 'PLAYER_MOVE',
  PLAYER_BUILD: 'PLAYER_BUILD',
  PLAYER_AIM: 'PLAYER_AIM',
  ANIMATING: 'ANIMATING',
  PROJECTILE_FLIGHT: 'PROJECTILE_FLIGHT',
  AI_TURN: 'AI_TURN',
  VICTORY_SCREEN: 'VICTORY_SCREEN',
};

export const TEAMS = [
  {
    id: 0,
    name: 'Bonnets Rouges',
    banner: 'TOUR DES BONNETS ROUGES',
    short: 'BONNETS ROUGES',
    color: 0xe0352e,
    dark: 0x8f1d1a,
    css: '#ff4a40',
  },
  {
    id: 1,
    name: 'Écharpes Bleues',
    banner: 'TOUR DES ÉCHARPES BLEUES',
    short: 'ÉCHARPES BLEUES',
    color: 0x2d6fe8,
    dark: 0x173f8f,
    css: '#3d8bff',
  },
];

export const CLASSES = {
  tank: {
    id: 'tank',
    name: 'Artilleur Lourd',
    role: 'Tank',
    icon: '🛡️',
    hp: 130,
    moveRange: 3,
    speedMul: 0.95,
    scatter: 0.012,
    windErr: 3,
    scale: 1.12,
    walk: 4.2,
    names: ['Gaspard', 'Baptiste'],
    desc: 'Doudoune épaisse, 130 PV, Boules Géantes',
  },
  sniper: {
    id: 'sniper',
    name: "Tireur d'Élite",
    role: 'Sniper',
    icon: '🎯',
    hp: 100,
    moveRange: 4,
    speedMul: 1.12,
    scatter: 0.002,
    windErr: 0.3,
    scale: 1.0,
    walk: 5,
    names: ['Camille', 'Inès'],
    desc: 'Visée ultra-précise, critiques à longue portée',
  },
  builder: {
    id: 'builder',
    name: 'Bâtisseur',
    role: 'Ingénieur',
    icon: '🛠️',
    hp: 100,
    moveRange: 4,
    buildRange: 5,
    speedMul: 1.0,
    scatter: 0.018,
    windErr: 5,
    scale: 1.0,
    walk: 5,
    names: ['Théo', 'Lucas'],
    desc: 'Construit et répare des murs de neige à distance',
  },
  scout: {
    id: 'scout',
    name: 'Lanceur Rapide',
    role: 'Éclaireur',
    icon: '⚡',
    hp: 100,
    moveRange: 6,
    speedMul: 1.0,
    scatter: 0.016,
    windErr: 4,
    scale: 0.92,
    walk: 8,
    names: ['Zoé', 'Nino'],
    desc: '6 cases par PA, lance deux petites boules',
  },
};

export const CLASS_ORDER = ['tank', 'sniper', 'builder', 'scout'];

export const AMMO = {
  classic: {
    key: 'classic',
    slot: '1',
    name: 'Boule Classique',
    short: 'Classique',
    damage: 30,
    speedMax: 21,
    gravMul: 1,
    windFactor: 1,
    radius: 0.17,
    color: 0xffffff,
    charges: Infinity,
    icon: '❄️',
    desc: '30 PV · repousse · ébrèche un bloc',
  },
  ice: {
    key: 'ice',
    slot: '2',
    name: 'Boule de Glace',
    short: 'Glace',
    damage: 25,
    speedMax: 21,
    gravMul: 1,
    windFactor: 0.85,
    radius: 0.19,
    color: 0x7fe3ff,
    charges: 2,
    icon: '💎',
    desc: '25 PV · gèle (−1 PA au prochain tour)',
  },
  giant: {
    key: 'giant',
    slot: '3',
    name: 'Boule Géante',
    short: 'Géante',
    damage: 40,
    blastRadius: 2.5,
    speedMax: 21.5,
    gravMul: 1.3,
    windFactor: 0.45,
    radius: 0.5,
    color: 0xf4f8ff,
    charges: 2,
    tankOnly: true,
    icon: '⛄',
    desc: 'Rayon 2.5 · pulvérise les forts (Artilleur)',
  },
  avalanche: {
    key: 'avalanche',
    slot: '4',
    name: 'Appel d’Avalanche',
    short: 'Avalanche',
    damage: 45,
    zone: 4,
    speedMax: 22,
    gravMul: 0.85,
    windFactor: 0.6,
    radius: 0.16,
    color: 0xff3b30,
    charges: 1,
    icon: '🚨',
    desc: 'Fusée : avalanche 4×4 au tour suivant',
  },
};

export const AMMO_KEYS = ['classic', 'ice', 'giant', 'avalanche'];

export const MAPS = [
  {
    id: 'schoolyard',
    name: 'La Cour d’École',
    icon: '🏫',
    desc: 'Terrain plat, forts symétriques et murets au centre. Idéal pour apprendre.',
    diff: '★☆☆',
  },
  {
    id: 'pines',
    name: 'Le Parc aux Sapins',
    icon: '🌲',
    desc: 'Sapins infranchissables, forts compacts. Les angles de tir sont étroits.',
    diff: '★★☆',
  },
  {
    id: 'glacier',
    name: 'La Colline Glacée',
    icon: '🧊',
    desc: 'Colline centrale, murs de glace résistants. L’altitude fait la différence.',
    diff: '★★★',
  },
];

export const DIFFICULTIES = {
  easy: {
    id: 'easy',
    name: 'Recrue',
    desc: 'IA lente et imprécise, idéale pour découvrir la cour.',
    aimMul: 3.2,
    powerErr: 0.09,
    windErr: 0.16,
    minScore: 6,
  },
  normal: {
    id: 'normal',
    name: 'Confirmé',
    desc: 'IA heuristique équilibrée, le réglage de référence.',
    aimMul: 1,
    powerErr: 0.022,
    windErr: 0.06,
    minScore: 2.5,
  },
  hard: {
    id: 'hard',
    name: 'Vétéran',
    desc: 'IA précise et opportuniste, sans cadeau.',
    aimMul: 0.45,
    powerErr: 0.01,
    windErr: 0.03,
    minScore: 1.4,
  },
};

export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];

export const DIRS8 = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

export const COMPASS = [
  'Nord',
  'Nord-Est',
  'Est',
  'Sud-Est',
  'Sud',
  'Sud-Ouest',
  'Ouest',
  'Nord-Ouest',
];

// ---------------------------------------------------------------------------
//  Helpers
// ---------------------------------------------------------------------------
export const cellToWorldX = (cx) => cx - GRID_W / 2 + 0.5;
export const cellToWorldZ = (cz) => cz - GRID_D / 2 + 0.5;
export const worldToCellX = (x) => Math.floor(x + GRID_W / 2);
export const worldToCellZ = (z) => Math.floor(z + GRID_D / 2);
export const inBounds = (cx, cz) => cx >= 0 && cz >= 0 && cx < GRID_W && cz < GRID_D;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInCubic = (t) => t * t * t;
export const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const damp = (k, dt) => 1 - Math.exp(-k * dt);

export function dirIndex(dx, dz) {
  const a = Math.atan2(dz, dx);
  return (Math.round(a / (Math.PI / 4)) + 8) % 8;
}

export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng = Math.random) {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** Nom français de la direction d'où vient le vent (bearing: 0 = Nord, horaire). */
export function bearingName(bearing) {
  const t = (Math.round(bearing / (Math.PI / 4)) + 8) % 8;
  return COMPASS[t];
}

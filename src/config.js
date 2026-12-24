// Moto Rush — shared tuning, content and save data.
// World units are "pixels" at zoom 1. y points UP in the world.

export const PHYS = {
  gravity: 1900,
  jumpVel: 860,
  doubleJumpVel: 720,
  baseMaxSpeed: 400,
  boostMaxSpeed: 680,
  accel: 460,
  brake: 720,
  coast: 90,
  airDrag: 40,
  minSpeed: 120,
  flipSpeed: 7.6, // rad/s while holding lean in the air
  coyote: 0.12,
  buffer: 0.12,
  invincible: 1.5,
  padBoostTime: 2.4,
  manualBoostTime: 1.3,
  mudSlow: 0.55,
};

export const PX_PER_METER = 10;

export const BIOME_LENGTH = 12000; // world units per biome (~1200 m)
export const BIOME_BLEND = 2200;

export const BIOMES = [
  {
    id: 'foothills', name: 'Sunny Foothills',
    skyTop: '#3f9df0', skyBottom: '#ffe39a', sun: '#fff4b0',
    far: '#9fb6d8', mid: '#7fa77a', near: '#6a9a55',
    dirt: '#9a6336', dirtDark: '#6f4522', rim: '#5faa3c', rimDark: '#3f7f2a',
  },
  {
    id: 'canyon', name: 'Red Rock Canyon',
    skyTop: '#ff8a5c', skyBottom: '#ffd9a8', sun: '#fff0c2',
    far: '#c9745a', mid: '#b5563c', near: '#9c4630',
    dirt: '#b5623a', dirtDark: '#7e3d22', rim: '#d98a4e', rimDark: '#a85a30',
  },
  {
    id: 'snow', name: 'Snowy Summit',
    skyTop: '#3f86d8', skyBottom: '#dff1ff', sun: '#ffffff',
    far: '#b9cbe3', mid: '#8fa9c9', near: '#6f8fb5',
    dirt: '#7d6a5a', dirtDark: '#55463a', rim: '#f4f9ff', rimDark: '#c9dcf0',
  },
];

export const BIKES = [
  { id: 'spark', name: 'Trail Spark', price: 0, desc: 'Free starter bike. Balanced and friendly.',
    body: '#f23b3b', bodyDark: '#a81f1f', accent: '#ffd23f', speed: 1.0, jump: 1.0, boost: 1.0, land: 1.0, flame: ['#ffd23f', '#ff7a1a'] },
  { id: 'viper', name: 'Canyon Viper', price: 350, desc: 'Fast! Higher top speed on every track.',
    body: '#7b3ff2', bodyDark: '#4b1fa8', accent: '#3ff2d2', speed: 1.12, jump: 1.0, boost: 1.0, land: 1.0, flame: ['#3ff2d2', '#7b3ff2'] },
  { id: 'blaze', name: 'Turbo Blaze', price: 750, desc: 'Stronger boost and a longer flame!',
    body: '#ff8a1a', bodyDark: '#b8530a', accent: '#fff04a', speed: 1.03, jump: 1.0, boost: 1.3, land: 1.0, flame: ['#fff04a', '#ff3b1a'] },
  { id: 'hopper', name: 'Cloud Hopper', price: 1100, desc: 'Extra jump height, air hop and smooth landings!',
    body: '#2fb7ff', bodyDark: '#1568b8', accent: '#ffffff', speed: 1.0, jump: 1.14, boost: 1.0, land: 1.35, flame: ['#ffffff', '#2fb7ff'] },
];

export const UPGRADES = [
  { id: 'engine', name: 'Engine Speed', icon: '🏁', desc: 'Go faster', perLevel: 0.05 },
  { id: 'jump', name: 'Jump Springs', icon: '🌀', desc: 'Jump higher (air hop at Lv 3)', perLevel: 0.04 },
  { id: 'boost', name: 'Boost Tank', icon: '⚡', desc: 'Longer boosts', perLevel: 0.12 },
];
export const MAX_LEVEL = 5;
export function upgradeCost(level) {
  // cost to go from `level` to level+1
  return [0, 120, 240, 420, 650][level] ?? Infinity;
}

export const REWARDS = { flip: 50, smash: 10, finish: 100 };

export const STAGE_LENGTHS = [800, 1100, 1400, 1700, 2000]; // meters
export function stageLength(stage) {
  return STAGE_LENGTHS[Math.min(STAGE_LENGTHS.length - 1, Math.max(0, stage - 1))];
}

const SAVE_KEY = 'motoRushSave_v1';

export function defaultSave() {
  return {
    coins: 0,
    owned: ['spark'],
    selected: 'spark',
    upgrades: { engine: 1, jump: 1, boost: 1 },
    best: { endless: 0, checkpoint: 0 },
    stage: 1,
    muted: false,
  };
}

export function loadSave(storage) {
  const s = defaultSave();
  try {
    const raw = storage && storage.getItem(SAVE_KEY);
    if (!raw) return s;
    const d = JSON.parse(raw);
    if (Number.isFinite(d.coins)) s.coins = Math.max(0, Math.floor(d.coins));
    if (Array.isArray(d.owned)) s.owned = Array.from(new Set(['spark', ...d.owned.filter((b) => BIKES.some((x) => x.id === b))]));
    if (typeof d.selected === 'string' && s.owned.includes(d.selected)) s.selected = d.selected;
    for (const u of UPGRADES) {
      const v = d.upgrades && d.upgrades[u.id];
      if (Number.isFinite(v)) s.upgrades[u.id] = Math.min(MAX_LEVEL, Math.max(1, Math.floor(v)));
    }
    if (d.best) {
      if (Number.isFinite(d.best.endless)) s.best.endless = Math.max(0, d.best.endless);
      if (Number.isFinite(d.best.checkpoint)) s.best.checkpoint = Math.max(0, d.best.checkpoint);
    }
    if (Number.isFinite(d.stage)) s.stage = Math.max(1, Math.floor(d.stage));
    s.muted = !!d.muted;
  } catch (e) {
    /* corrupt save: start fresh */
  }
  return s;
}

export function writeSave(storage, save) {
  try { storage && storage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ }
}

export function bikeById(id) {
  return BIKES.find((b) => b.id === id) || BIKES[0];
}

// Final stats for the chosen bike + upgrades.
export function computeStats(save) {
  const bike = bikeById(save.selected);
  const up = save.upgrades;
  const eng = 1 + (up.engine - 1) * UPGRADES[0].perLevel;
  const jmp = 1 + (up.jump - 1) * UPGRADES[1].perLevel;
  const bst = 1 + (up.boost - 1) * UPGRADES[2].perLevel;
  return {
    bike,
    maxSpeed: PHYS.baseMaxSpeed * bike.speed * eng,
    boostMaxSpeed: PHYS.boostMaxSpeed * (1 + (bike.speed - 1) * 0.5) * eng,
    jumpVel: PHYS.jumpVel * bike.jump * jmp,
    doubleJumpVel: PHYS.doubleJumpVel * bike.jump * jmp,
    boostMul: bike.boost * bst,
    landForgive: bike.land,
    canDoubleJump: bike.id === 'hopper' || up.jump >= 3,
  };
}

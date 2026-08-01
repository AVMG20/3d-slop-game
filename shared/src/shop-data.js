// ============================================================================
// VOIDBORN — shared game data
// This module is the single source of truth for the shop, economy & balance.
// It is imported by BOTH the client (Three.js game) and the server (Drizzle API)
// so that server-side purchase validation always matches the in-game store.
// ============================================================================

export const GAME = {
  playerBaseHp: 100,
  playerBaseSpeed: 9,
  pickupMagnetRadius: 6,
  moneyDropBase: 4,
  floorBonusBase: 20,
  killComboTime: 2500,
};

// ---------------------------------------------------------------------------
// DIFFICULTIES — pick before a run. Higher difficulty = better rewards.
// ---------------------------------------------------------------------------
export const DIFFICULTIES = {
  easy: { label: 'EASY',     hp: 0.7,  dmg: 0.7,  count: 0.75, speed: 0.95, reward: 0.6,  color: '#4ecb71', desc: '50% less enemies\nrewards x0.6' },
  normal: { label: 'NORMAL',hp: 1.0,  dmg: 1.0,  count: 1.0,  speed: 1.0,  reward: 1.0,  color: '#6ac5ff', desc: 'The intended experience\nrewards x1' },
  hard: { label: 'HARD',    hp: 1.55, dmg: 1.3,  count: 1.25, speed: 1.1,  reward: 1.85, color: '#ffb347', desc: 'Tougher, meaner foes\nrewards x1.85' },
  insane: { label: 'INSANE',hp: 2.3,  dmg: 1.7,  count: 1.6,  speed: 1.22, reward: 3.2,  color: '#ff5d5d', desc: 'Ruthless hordes\nrewards x3.2' },
  nightmare: { label: 'NIGHTMARE', hp: 3.4, dmg: 2.3, count: 2.1, speed: 1.35, reward: 6, color: '#c96bff', desc: 'Do you dare?\nrewards x6' },
};

export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard', 'insane', 'nightmare'];

// ---------------------------------------------------------------------------
// WEAPONS — pistol is free; the rest are purchasable unlocks (switch anytime).
// ---------------------------------------------------------------------------
export const WEAPONS = {
  pistol: {
    id: 'pistol', name: 'PULSE PISTOL', price: 0, unlockText: 'Starter',
    damage: 11, fireRate: 260, pellets: 1, spread: 0.012, speed: 75, range: 60,
    color: 0x9fc3ff, glow: 0x5aa7ff, tagline: 'Reliable. Free. Yours.',
  },
  smg: {
    id: 'smg', name: 'RIPPER SMG', price: 400, unlockText: 'Buy 400',
    damage: 7, fireRate: 88, pellets: 1, spread: 0.035, speed: 85, range: 50,
    color: 0x3dffd6, glow: 0x0fe8c0, tagline: 'Rapid bursts of crackling bolts.',
  },
  shotgun: {
    id: 'shotgun', name: 'PURGE SCATTERGUN', price: 750, unlockText: 'Buy 750',
    damage: 13, fireRate: 720, pellets: 7, spread: 0.17, speed: 60, range: 40,
    color: 0xffd24a, glow: 0xffaa00, tagline: '7 blazing shells at once.',
  },
  rifle: {
    id: 'rifle', name: 'VOID LANCE', price: 1400, unlockText: 'Buy 1400',
    damage: 34, fireRate: 310, pellets: 1, spread: 0.006, speed: 130, range: 110,
    color: 0xff6af6, glow: 0xff2fe0, tagline: 'A lethal beam that pierces the dark.',
  },
};
export const WEAPON_ORDER = ['pistol', 'smg', 'shotgun', 'rifle'];

// ---------------------------------------------------------------------------
// ABILITIES — right-click power. Shockwave is free; others purchasable.
// ---------------------------------------------------------------------------
export const ABILITIES = {
  shockwave: {
    id: 'shockwave', name: 'SHOCKWAVE', price: 0, unlockText: 'Starter',
    cooldown: 5200, radius: 9, damage: 26,
    color: 0xffe14d, desc: 'A ring of force that blasts everything around you and knocks it back.',
  },
  missiles: {
    id: 'missiles', name: 'HOMING MISSILES', price: 650, unlockText: 'Buy 650',
    cooldown: 8000, count: 6, damage: 18, radius: 4,
    color: 0xff9a3d, desc: 'Launches a volley of self-guided missiles at the nearest threats.',
  },
  timestop: {
    id: 'timestop', name: 'TIME CAGE', price: 1100, unlockText: 'Buy 1100',
    cooldown: 14000, radius: 12, duration: 4, slow: 0.18,
    color: 0x9a8cff, desc: 'Slows everything caught in a violet bubble for a few seconds.',
  },
};
export const ABILITY_ORDER = ['shockwave', 'missiles', 'timestop'];

// ---------------------------------------------------------------------------
// UPGRADES — permanent stat boosts. Each level costs more.
// ---------------------------------------------------------------------------
export const UPGRADES = {
  damage: {
    id: 'damage', name: 'REACTOR CORE', stat: 'damage multiplier',
    base: 220, growth: 1.65, max: 8, perk: 8, perkWithout: '+8% damage / level',
    perkUnit: 0.08, desc: 'Increases all weapon damage by 8% per level.',
  },
  firerate: {
    id: 'firerate', name: 'OVERCLOCK', stat: 'fire rate',
    base: 260, growth: 1.65, max: 8, perk: 6, perkUnit: 0.06,
    desc: 'Increases weapon fire rate by 6% per level.',
  },
  health: {
    id: 'health', name: 'DURACORE PLATING', stat: 'max health',
    base: 200, growth: 1.55, max: 8, perk: 25, perkUnit: 25,
    desc: '+25 max health per level.', tags: ['raw'],
  },
  speed: {
    id: 'speed', name: 'ION THRUSTERS', stat: 'move speed',
    base: 300, growth: 1.6, max: 5, perk: 6, perkUnit: 0.06,
    desc: '+6% movement speed per level.',
  },
  magnet: {
    id: 'magnet', name: 'TRAITOR COIL', stat: 'loot magnet',
    base: 150, growth: 1.6, max: 5, perk: 1.8, perkUnit: 1.8,
    desc: 'Pulls money and pickups toward you from further away.',
  },
  loot: {
    id: 'loot', name: 'HARVESTER', stat: 'reward luck',
    base: 420, growth: 1.7, max: 5, perk: 10, perkUnit: 0.1,
    desc: '+10% money from every kill and floor bonus.',
  },
};
export const UPGRADE_ORDER = ['damage', 'firerate', 'health', 'speed', 'magnet', 'loot'];

// maps each upgrade id to the persisted player column
export const UPGRADE_LEVEL_FIELD = {
  damage: 'damageLvl',
  firerate: 'fireRateLvl',
  health: 'maxHealthLvl',
  speed: 'speedLvl',
  magnet: 'magnetLvl',
  loot: 'lootLvl',
};

// cost for the Nth level of an upgrade (1-indexed),
// where level 0 -> buying level 1 costs base
export function upgradeCost(def, currentLevel) {
  const next = Math.min(currentLevel + 1, def.max);
  if (next > def.max) return null;
  return Math.round(def.base * Math.pow(def.growth, currentLevel));
}

export function upgradeMax(def) {
  return def.max;
}

export function smallFmt(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'k';
  return String(n);
}

export function getWeaponStack(id) {
  const w = WEAPONS[id];
  return w ? { ...w } : null;
}

export function getAbility(id) {
  const a = ABILITIES[id];
  return a ? { ...a } : null;
}

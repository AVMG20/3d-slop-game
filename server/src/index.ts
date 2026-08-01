import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { eq, asc } from 'drizzle-orm';
import { db, schema } from './db/client.js';
import { WEAPONS, ABILITIES, UPGRADES, upgradeCost } from '../../shared/src/shop-data.js';

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? '*' }));
app.use(express.json());

const PORT = Number(process.env.PORT ?? 4000);

function ok(res, data) {
  res.json({ ok: true, ...data });
}
function fail(res, status, message) {
  res.status(status).json({ ok: false, message });
}

function validName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9 _-]{1,24}$/.test(name);
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    money: p.money,
    totalEarned: p.totalEarned,
    kills: p.kills,
    bestFloor: p.bestFloor,
    maxHealthLvl: p.maxHealthLvl,
    damageLvl: p.damageLvl,
    fireRateLvl: p.fireRateLvl,
    speedLvl: p.speedLvl,
    magnetLvl: p.magnetLvl,
    lootLvl: p.lootLvl,
    weapons: p.weapons,
    abilities: p.abilities,
    selectedWeapon: p.selectedWeapon,
    selectedAbility: p.selectedAbility,
    createdAt: p.createdAt,
  };
}

async function getPlayerByName(name) {
  const [row] = await db.select().from(schema.players).where(eq(schema.players.name, name)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => ok(res, { status: 'up', time: Date.now() }));

// ---------------------------------------------------------------------------
// Leaderboard (top earners)
// ---------------------------------------------------------------------------
app.get('/api/leaderboard', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(schema.players)
      .orderBy(asc(schema.players.money), asc(schema.players.totalEarned))
      .limit(50);
    // order by money descending: we want highest first
    const sorted = rows.sort((a, b) => {
      return b.totalEarned - a.totalEarned;
    });
    res.json({ ok: true, players: sorted.slice(0, 20).map(publicPlayer) });
  } catch (e) {
    fail(res, 500, 'leaderboard error');
  }
});

// ---------------------------------------------------------------------------
// Create player
// ---------------------------------------------------------------------------
app.post('/api/player', async (req, res) => {
  try {
    const { name } = req.body ?? {};
    if (!validName(name)) return fail(res, 400, 'Name must be 1-24 chars: letters, numbers, spaces, _ or -');
    const existing = await getPlayerByName(name);
    if (existing) return fail(res, 409, 'That callsign is already registered');
    const [row] = await db
      .insert(schema.players)
      .values({ name, weapons: ['pistol'], abilities: ['shockwave'] })
      .returning();
    ok(res, { player: publicPlayer(row) });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Failed to create player');
  }
});

// ---------------------------------------------------------------------------
// Get player
// ---------------------------------------------------------------------------
app.get('/api/player/:name', async (req, res) => {
  try {
    const row = await getPlayerByName(req.params.name);
    if (!row) return fail(res, 404, 'Pilot not found');
    ok(res, { player: publicPlayer(row) });
  } catch (e) {
    fail(res, 500, 'Failed to load player');
  }
});

// ---------------------------------------------------------------------------
// Purchase a weapon or ability
// ---------------------------------------------------------------------------
app.post('/api/player/:name/purchase', async (req, res) => {
  try {
    const { type, id } = req.body ?? {};
    const row = await getPlayerByName(req.params.name);
    if (!row) return fail(res, 404, 'Pilot not found');

    let def;
    if (type === 'weapon') def = WEAPONS[id];
    else if (type === 'ability') def = ABILITIES[id];
    else return fail(res, 400, 'type must be weapon|ability');

    if (!def) return fail(res, 400, 'Unknown item');
    if (def.price <= 0) return fail(res, 400, 'This item is already unlocked');

    const owned = type === 'weapon' ? row.weapons : row.abilities;
    if (owned.includes(id)) return fail(res, 400, 'Already owned');
    if (row.money < def.price) return fail(res, 400, 'Not enough credits');

    const nextOwned = [...owned, id];
    const [updated] = await db
      .update(schema.players)
      .set({
        money: row.money - def.price,
        ...(type === 'weapon' ? { weapons: nextOwned } : { abilities: nextOwned }),
        updatedAt: new Date(),
      })
      .where(eq(schema.players.id, row.id))
      .returning();

    ok(res, { player: publicPlayer(updated), purchased: id });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Purchase failed');
  }
});

// ---------------------------------------------------------------------------
// Equip a selected weapon / ability (must be owned)
// ---------------------------------------------------------------------------
app.post('/api/player/:name/equip', async (req, res) => {
  try {
    const { slot, id } = req.body ?? {};
    const row = await getPlayerByName(req.params.name);
    if (!row) return fail(res, 404, 'Pilot not found');

    if (slot === 'weapon') {
      if (!WEAPONS[id]) return fail(res, 400, 'Unknown weapon');
      if (!row.weapons.includes(id)) return fail(res, 400, 'Weapon not owned');
      const [updated] = await db
        .update(schema.players)
        .set({ selectedWeapon: id, updatedAt: new Date() })
        .where(eq(schema.players.id, row.id))
        .returning();
      ok(res, { player: publicPlayer(updated) });
    } else if (slot === 'ability') {
      if (!ABILITIES[id]) return fail(res, 400, 'Unknown ability');
      if (!row.abilities.includes(id)) return fail(res, 400, 'Ability not owned');
      const [updated] = await db
        .update(schema.players)
        .set({ selectedAbility: id, updatedAt: new Date() })
        .where(eq(schema.players.id, row.id))
        .returning();
      ok(res, { player: publicPlayer(updated) });
    } else {
      fail(res, 400, 'slot must be weapon|ability');
    }
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Equip failed');
  }
});

// ---------------------------------------------------------------------------
// Buy an upgrade level
// ---------------------------------------------------------------------------
app.post('/api/player/:name/upgrade', async (req, res) => {
  try {
    const { id } = req.body ?? {};
    const row = await getPlayerByName(req.params.name);
    if (!row) return fail(res, 404, 'Pilot not found');

    const def = UPGRADES[id];
    if (!def) return fail(res, 400, 'Unknown upgrade');

    const levelKeyByUpgrade = {
      damage: 'damageLvl',
      firerate: 'fireRateLvl',
      health: 'maxHealthLvl',
      speed: 'speedLvl',
      magnet: 'magnetLvl',
      loot: 'lootLvl',
    };
    const key = levelKeyByUpgrade[id];
    const current = row[key];
    if (current >= def.max) return fail(res, 400, 'Upgrade is maxed');

    const cost = upgradeCost(def, current);
    if (cost === null) return fail(res, 400, 'Upgrade is maxed');
    if (row.money < cost) return fail(res, 400, 'Not enough credits');

    const [updated] = await db
      .update(schema.players)
      .set({ money: row.money - cost, [key]: current + 1, updatedAt: new Date() })
      .where(eq(schema.players.id, row.id))
      .returning();

    ok(res, { player: publicPlayer(updated), cost });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Upgrade failed');
  }
});

// ---------------------------------------------------------------------------
// Save a run's spoils
// ---------------------------------------------------------------------------
app.post('/api/player/:name/run', async (req, res) => {
  try {
    const { money, floor, kills, earned } = req.body ?? {};
    const row = await getPlayerByName(req.params.name);
    if (!row) return fail(res, 404, 'Pilot not found');

    const earnedNum = Math.max(0, Math.round(Number(earned) || 0));
    const newMoney = (row.money || 0) + Math.max(0, Math.round(Number(money) || 0));
    const killsNum = (row.kills || 0) + Math.max(0, Math.round(Number(kills) || 0));
    const bestFloor = Math.max(row.bestFloor || 0, Math.floor(Number(floor) || 0));

    const [updated] = await db
      .update(schema.players)
      .set({
        money: newMoney,
        totalEarned: (row.totalEarned || 0) + earnedNum,
        kills: killsNum,
        bestFloor,
        updatedAt: new Date(),
      })
      .where(eq(schema.players.id, row.id))
      .returning();

    ok(res, { player: publicPlayer(updated) });
  } catch (e) {
    console.error(e);
    fail(res, 500, 'Failed to save run');
  }
});

app.listen(PORT, () => {
  console.log(`[server] VOIDBORN API listening on http://localhost:${PORT}`);
  console.log(`[server] DB: ${process.env.DATABASE_URL?.replace(/:\/\/[^@]+@/, '://***@')}`);
});

import { pgTable, serial, text, integer, bigint, timestamp } from 'drizzle-orm/pg-core';

export const players = pgTable('players', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  money: bigint('money', { mode: 'number' }).notNull().default(100),
  totalEarned: bigint('total_earned', { mode: 'number' }).notNull().default(0),
  kills: bigint('kills', { mode: 'number' }).notNull().default(0),
  bestFloor: integer('best_floor').notNull().default(0),

  maxHealthLvl: integer('max_health_lvl').notNull().default(0),
  damageLvl: integer('damage_lvl').notNull().default(0),
  fireRateLvl: integer('fire_rate_lvl').notNull().default(0),
  speedLvl: integer('speed_lvl').notNull().default(0),
  magnetLvl: integer('magnet_lvl').notNull().default(0),
  lootLvl: integer('loot_lvl').notNull().default(0),

  weapons: text('weapons').array().notNull().default(['pistol']),
  abilities: text('abilities').array().notNull().default(['shockwave']),
  selectedWeapon: text('selected_weapon').notNull().default('pistol'),
  selectedAbility: text('selected_ability').notNull().default('shockwave'),

  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;

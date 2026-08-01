# VOIDBORN — a neon descent shooter

A 3D web shooter built with **Three.js**, a persistent **Drizzle + Postgres** backend and Docker Compose for the database. Descend a semi-random dungeon that grows deadlier (and richer) with depth, earn credits, buy guns & abilities, and stack permanent upgrades.

## Features

- **Semi-random dungeons** — rooms + corridors regenerated every floor; the palette shifts from cold teal shallows to the burning red heart of the void as you go deeper.
- **Depth = difficulty & rewards** — enemy HP/damage/count scale with floor; money per kill and floor bonuses scale too. Every 5th floor is a **boss**.
- **Right-click abilities** — start with a Shockwave; unlock **Homing Missiles** and a **Time Cage**.
- **4 weapons** — Pulse Pistol → **Ripper SMG**, **Purge Scattergun**, **Void Lance** (more damage, higher cost).
- **Shop / Arsenal** — 6 permanent upgrades (damage, fire rate, health, speed, loot magnet, +reward luck), all persisted.
- **Difficulty gate** — pick Easy→Nightmare before launching; higher risk = bigger payout multiplier.
- **Money & economy** — enemies drop credits, magnet pulls them in, run credits bank to your pilot on death.
- **Go-all-out presentation** — bloom + ACES post-processing, particle explosions, laser bolts, floating damage numbers, hit-markers, screen shake, procedural SFX for every gun/ability and a generative synthwave soundtrack that gets heavier as you descend. Zero audio asset files.

## Tech

- `client/` — Vite + Three.js (includes post-processing)
- `server/` — Express + Drizzle ORM (Postgres), validates all purchases/upgrades
- `shared/` — single source of truth for game balance (weapons, abilities, upgrades, difficulties)
- `docker-compose.yml` — Postgres 16

## Run it

```bash
# 1. Start the database
docker compose up -d

# 2. Install
npm install

# 3. Push the Drizzle schema
npm run db:push

# 4. Run (server on :4000, client on :5173)
npm run dev
```

Open **http://localhost:5173**, name your pilot, pick a difficulty and descend.

### Other scripts

| command | what it does |
| --- | --- |
| `npm run dev` | server + client (concurrently) |
| `npm run build` | production build of the client |
| `npm run db:push` | apply schema to Postgres |
| `npm run db:studio` | Drizzle Studio to poke at the data |
| `npm run start` | run only the API server |

## Controls

- **WASD / arrows** — move
- **Mouse** — aim · **LMB** — fire · **RMB** — ability
- **1–4** — switch weapons (owned)
- **Tab or Esc** — Arsenal (pauses the run; buys spend banked credits)
- **F** — enter the portal once a floor is cleared

## Config

Default DB connection is `postgres://voidborn:voidborn@localhost:5433/voidborn` (see `.env.example` / `server/.env`). The port is `5433` to avoid clashing with a local Postgres.

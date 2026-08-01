// ============================================================================
// Procedural dungeon generation.
// Rooms + L-corridors on a cell grid, decorated with crates, pillars and
// glowing crystals. The palette shifts from cold teal shallows down to the
// burning red heart of the void as you descend.
// ============================================================================

export const TILE = 3;

function key(x, y, g) { return y * g + x; }

function themeLerp(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

const AMBIENT_LOW = { r: 0.25, g: 0.28, b: 0.5 };
const AMBIENT_HIGH = { r: 0.5, g: 0.16, b: 0.2 };

function themeFor(floor) {
  // keyframes along the descent
  const K = [
    { at: 1, floor: { r: 0.08, g: 0.12, b: 0.16 }, wall: { r: 0.11, g: 0.13, b: 0.24 }, track: { r: 0.16, g: 0.8, b: 0.95 }, glow: { r: 0.35, g: 0.9, b: 1.0 }, fog: { r: 0.022, g: 0.034, b: 0.09 } },
    { at: 4, floor: { r: 0.1, g: 0.09, b: 0.18 }, wall: { r: 0.14, g: 0.08, b: 0.27 }, track: { r: 0.66, g: 0.44, b: 1.0 }, glow: { r: 0.8, g: 0.6, b: 1.0 }, fog: { r: 0.03, g: 0.024, b: 0.09 } },
    { at: 7, floor: { r: 0.16, g: 0.07, b: 0.1 }, wall: { r: 0.28, g: 0.08, b: 0.1 }, track: { r: 1.0, g: 0.38, b: 0.3 }, glow: { r: 1.0, g: 0.55, b: 0.35 }, fog: { r: 0.085, g: 0.025, b: 0.05 } },
  ];
  let a = K[0], b = K[1], t = 0;
  for (let i = 0; i < K.length - 1; i++) {
    if (floor >= K[i].at && floor <= K[i + 1].at) { a = K[i]; b = K[i + 1]; t = (floor - a.at) / (b.at - a.at); break; }
    if (floor > K[K.length - 1].at) { a = K[K.length - 2]; b = K[K.length - 1]; t = 1; }
  }
  const name = floor <= 3 ? 'THE SHALLOWS' : floor <= 6 ? 'THE UNDERCYPT' : floor <= 9 ? 'THE HOLLOW' : 'HEART OF THE VOID';
  const amb = themeLerp(AMBIENT_LOW, AMBIENT_HIGH, Math.min(1, (floor - 1) / 8));
  return {
    name,
    floor: themeLerp(a.floor, b.floor, t),
    wall: themeLerp(a.wall, b.wall, t),
    track: themeLerp(a.track, b.track, t),
    glow: themeLerp(a.glow, b.glow, t),
    fog: themeLerp(a.fog, b.fog, t),
    amb,
    floorNum: floor,
  };
}

export function generateFloor(floor) {
  const g = 24;
  const cells = new Uint8Array(g * g); // 0 = wall, 1 = floor
  const rooms = [];

  const carveRect = (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) cells[key(xx, yy, g)] = 1;
  };

  const carveCorridor = (x1, y1, x2, y2) => {
    let cx = x1, cy = y1;
    while (cx !== x2) { cells[key(cx, cy, g)] = 1; cx += Math.sign(x2 - cx); }
    while (cy !== y2) { cells[key(cx, cy, g)] = 1; cy += Math.sign(y2 - cy); }
    cells[key(cx, cy, g)] = 1;
  };

  const overlap = (x, y, w, h, pad) => rooms.some(r => !(x + w + pad <= r.x || x >= r.x + r.w + pad || y + h + pad <= r.y || y >= r.y + r.h + pad));

  const maxRooms = 6 + Math.min(3, Math.floor(floor / 3));
  let attempts = 0;
  while (rooms.length < maxRooms && attempts < 500) {
    attempts++;
    const w = 3 + Math.floor(Math.random() * 4);
    const h = 3 + Math.floor(Math.random() * 4);
    const x = 1 + Math.floor(Math.random() * (g - w - 2));
    const y = 1 + Math.floor(Math.random() * (g - h - 2));
    if (overlap(x, y, w, h, 1)) continue;
    rooms.push({ x, y, w, h, cx: Math.floor(x + w / 2), cy: Math.floor(y + h / 2) });
  }
  rooms.forEach(r => carveRect(r.x, r.y, r.w, r.h));

  // guarantee at least 2 connecting rooms
  if (rooms.length < 2) {
    let cx = 2, cy = 2;
    let ok = false;
    for (let tries = 0; tries < 200 && !ok; tries++) {
      const x = 4 + Math.floor(Math.random() * (g - 10));
      const y = 4 + Math.floor(Math.random() * (g - 10));
      if (!overlap(x, y, 5, 5, 1)) { rooms.push({ x, y, w: 5, h: 5, cx: x + 2, cy: y + 2 }); carveRect(x, y, 5, 5); ok = true; }
    }
    void cx; void cy;
  }

  // connect rooms (Hamiltonian-ish chain, plus a couple of extra loops)
  for (let i = 0; i < rooms.length - 1; i++) {
    carveCorridor(rooms[i].cx, rooms[i].cy, rooms[i + 1].cx, rooms[i + 1].cy);
  }
  const extra = Math.min(rooms.length - 1, 2);
  for (let k = 0; k < extra; k++) {
    const a = Math.floor(Math.random() * rooms.length);
    let b = Math.floor(Math.random() * rooms.length);
    if (b === a) b = (b + 1) % rooms.length;
    carveCorridor(rooms[a].cx, rooms[a].cy, rooms[b].cx, rooms[b].cy);
  }

  // spawn room = furthest from the portal room
  let portalRoom = rooms[0];
  let spawnRoom = rooms[1] || rooms[0];
  let bestDist = -1;
  for (const r of rooms) {
    if (r === portalRoom) continue;
    const d = (r.cx - portalRoom.cx) ** 2 + (r.cy - portalRoom.cy) ** 2;
    if (d > bestDist) { bestDist = d; spawnRoom = r; }
  }

  const cellToWorld = (cx, cy) => ({ x: (cx - g / 2 + 0.5) * TILE, z: (cy - g / 2 + 0.5) * TILE });

  const spawn = cellToWorld(spawnRoom.cx, spawnRoom.cy);
  const portal = cellToWorld(portalRoom.cx, portalRoom.cy);

  // ---- decorations (avoid spawn/portal room cells and corridors width) ----
  const decor = [];
  const inRoom = (cx, cy) => rooms.some(r => cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h);
  const nearSpecial = (wx, wz, dist) => Math.hypot(wx - spawn.x, wz - spawn.z) < dist || Math.hypot(wx - portal.x, wz - portal.z) < dist;

  const solidDecor = [];
  const randTile = () => Math.floor(Math.random() * g);

  for (let i = 0; i < 90; i++) {
    const cx = randTile(), cy = randTile();
    if (cells[key(cx, cy, g)] !== 1) continue;
    if (!inRoom(cx, cy)) continue;
    const { x, z } = cellToWorld(cx, cy);
    if (nearSpecial(x, z, 5)) continue;
    // avoid stacking
    if (solidDecor.some(d => Math.hypot(d.x - x, d.z - z) < 2)) continue;
    const kindR = Math.random();
    const isSolid = kindR < 0.85;
    if (isSolid) {
      const kind = kindR < 0.42 ? 'crate' : kindR < 0.72 ? 'pillar' : 'runestone';
      const d = {
        type: kind,
        x, z,
        r: kind === 'crate' ? 0.55 : 0.42,
        h: kind === 'crate' ? 0.9 : kind === 'pillar' ? 2.2 : 1.6,
      };
      decor.push(d); solidDecor.push(d);
    } else {
      decor.push({ type: 'crystal', x, z, r: 0.3, h: 0.8 + Math.random() * 0.9 });
    }
  }
  // a handful of crystals in corridors for ambience (non solid)
  for (let i = 0; i < 26; i++) {
    const cx = randTile(), cy = randTile();
    if (cells[key(cx, cy, g)] !== 1) continue;
    if (inRoom(cx, cy)) continue;
    const { x, z } = cellToWorld(cx, cy);
    if (nearSpecial(x, z, 4)) continue;
    decor.push({ type: 'crystal', x, z, r: 0.25, h: 0.5 + Math.random() * 0.5, ghost: true });
  }

  const solid = (wx, wz) => {
    const cx = Math.floor(wx / TILE + g / 2);
    const cz = Math.floor(wz / TILE + g / 2);
    if (cx < 0 || cz < 0 || cx >= g || cz >= g) return true;
    return cells[key(cx, cz, g)] === 0 || solidDecor.some(d => Math.hypot(d.x - wx, d.z - wz) < d.r);
  };

  const walkableCells = [];
  for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) if (cells[key(x, y, g)] === 1) walkableCells.push({ cx: x, cy: y });

  const randomWalkable = (minDistFromSpawn = 0) => {
    for (let i = 0; i < 60; i++) {
      const c = walkableCells[Math.floor(Math.random() * walkableCells.length)];
      const { x, z } = cellToWorld(c.cx, c.cy);
      if (Math.hypot(x - spawn.x, z - spawn.z) >= minDistFromSpawn) return { x, z };
    }
    return { ...spawn };
  };

  const theme = themeFor(floor);

  return {
    floor, g, cells, rooms, theme, TILE,
    spawn, portal,
    decor, solidDecor, solid, randomWalkable, cellToWorld,
    // colors as CSS/hex for acceptable use in decorations
  };
}

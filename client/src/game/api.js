// Thin fetch wrapper around the VOIDBORN API (proxied via Vite -> server)
const BASE = '/api';

async function req(path, opts = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  let body = null;
  try { body = await res.json(); } catch { /* noop */ }
  if (!res.ok || !body || !body.ok) {
    const msg = body?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return body;
}

export const api = {
  health: () => req('/health'),
  createPlayer: (name) => req('/player', { method: 'POST', body: JSON.stringify({ name }) }),
  getPlayer: (name) => req(`/player/${encodeURIComponent(name)}`),
  purchase: (name, type, id) =>
    req(`/player/${encodeURIComponent(name)}/purchase`, { method: 'POST', body: JSON.stringify({ type, id }) }),
  equip: (name, slot, id) =>
    req(`/player/${encodeURIComponent(name)}/equip`, { method: 'POST', body: JSON.stringify({ slot, id }) }),
  upgrade: (name, id) =>
    req(`/player/${encodeURIComponent(name)}/upgrade`, { method: 'POST', body: JSON.stringify({ id }) }),
  saveRun: (name, { money, floor, kills, earned }) =>
    req(`/player/${encodeURIComponent(name)}/run`, { method: 'POST', body: JSON.stringify({ money, floor, kills, earned }) }),
  leaderboard: () => req('/leaderboard'),
};

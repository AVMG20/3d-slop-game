import './styles.css';
import { UI } from './game/UI.js';
import { Game } from './game/Game.js';
import { api } from './game/api.js';
import { SFX } from './audio/sfx.js';
import { DIFFICULTIES } from '../../shared/src/shop-data.js';

const root = document.getElementById('app');
const ui = new UI(root);
const sfx = new SFX();

// unlock audio on the very first interaction anywhere
const unlockOnce = () => {
  sfx.unlock();
  window.removeEventListener('pointerdown', unlockOnce);
  window.removeEventListener('keydown', unlockOnce);
};
window.addEventListener('pointerdown', unlockOnce);
window.addEventListener('keydown', unlockOnce);

ui.sfx = sfx;

let pilot = null;            // live server player object
let difficulty = 'normal';
let game = null;
let inRun = false;

const getPilot = () => pilot;

function setPilot(p) {
  pilot = p;
}

// ---------------------------------------------------------------------------
async function enterVoid(name) {
  if (!name) { ui.setSplashError('Name your pilot first.'); return; }
  ui.screens.splash.innerHTML = '<div class="loading">OPENING THE VOID-SOCKET...</div>';
  try {
    const existing = await api.getPlayer(name).catch(() => null);
    if (existing) {
      setPilot(existing.player);
    } else {
      const created = await api.createPlayer(name);
      setPilot(created.player);
    }
    showMenu();
  } catch (e) {
    console.log('[flow] enterVoid error', e.message);
    ui.setSplashError(e.message);
  }
}

async function refreshPilot() {
  try {
    const r = await api.getPlayer(pilot.name);
    setPilot(r.player);
  } catch { /* keep stale */ }
}

// ---------------------------------------------------------------------------
function showMenu() {
  ui.showScreen('menu');
  ui.renderMenu({
    pilot,
    difficulty,
    onDifficulty: (id) => { difficulty = id; showMenu(); },
    onLaunch: launchRun,
    onShop: openStoreFromMenu,
    onLeaderboard: loadLeaderboard,
  });
}

async function loadLeaderboard() {
  try {
    const r = await api.leaderboard();
    const rows = r.players.sort((a, b) => b.totalEarned - a.totalEarned);
    ui.renderLeaderboard(rows, pilot.name);
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
function launchRun() {
  if (!pilot) return;
  ui.setMenuError('');
  inRun = true;
  ui.showScreen('run');
  if (game) game.stop();
  game = new Game({
    container: root,
    pilot,
    difficultyId: difficulty,
    onHUD: (s) => { ui.updateHUD(s); ui.setLowHp(s.hp / s.maxHp < 0.3); },
    onGameOver: showSummary,
    onToggleStore: toggleStore,
    getPilot,
    visible: true,
    sfx,
  });
  game.onFlash = (b, s, ms) => ui.banner(b, s, ms ?? 2000);
  game.onHit = () => ui.hit();
  game.onCursorMove = (x, y) => ui.updateCrosshair(x, y);
  game.start();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
function toggleStore() {
  if (!game || game.phase !== 'playing') return;
  if (storeOpen()) { closeStore(); return; }
  openStore();
}

function storeOpen() {
  return !ui.storeEl.classList.contains('hidden');
}

function openStore() {
  game.setPaused(true);
  sfx.ui();
  renderStore('weapons');
}

function closeStore() {
  ui.storeEl.classList.add('hidden');
  if (game) game.setPaused(false);
}

// ---------------------------------------------------------------------------
// Bank any pending run credits to the server, then return the updated pilot.
async function bankPending() {
  if (!game || game.runMoney <= 0) return;
  const pending = game.runMoney;
  const r = await api.saveRun(pilot.name, {
    money: pending,
    floor: game.floor,
    kills: game.kills,
    earned: pending,
  });
  game.runMoney = 0;
  setPilot(r.player);
}

function renderStore(tab) {
  ui.openStore({ pilot, tab }, {
    onTab: renderStore,
    onClose: closeStore,
    buy: async (id) => await doPurchase('weapon', id, tab),
    equip: async (id) => await doPurchase('equipWeapon', id, tab),
    upgrade: async (id) => await doPurchase('upgrade', id, tab),
  }, null, game ? game.runMoney : 0);
}

// tabs: weapon buy/equip and upgrade actions all flow through this
async function doPurchase(action, id, tab) {
  if (!pilot) return;
  // bank pending run credits first so purchases are server-authoritative
  try {
    if (game && game.runMoney > 0 && action !== 'equipWeapon') await bankPending();
    let r;
    if (action === 'weapon' || action === 'ability') {
      // abilities tab uses buy too; infer type from the tab context
      const type = tab === 'abilities' ? 'ability' : 'weapon';
      r = await api.purchase(pilot.name, type, id);
    } else if (action === 'equipWeapon') {
      const slot = tab === 'abilities' ? 'ability' : 'weapon';
      const pl = await api.equip(pilot.name, slot, id);
      r = { player: pl.player };
    } else if (action === 'upgrade') {
      r = await api.upgrade(pilot.name, id);
    }
    setPilot(r.player);
    sfx.buy();
    renderStore(tab);
    if (game) game.computeStats();
  } catch (e) {
    sfx.buyFail();
    alert(e.message);
  }
}

function openStoreFromMenu() {
  if (game && game.phase === 'playing') { openStore(); return; }
  renderStore('weapons');
}

// ---------------------------------------------------------------------------
function showSummary(summary) {
  inRun = false;
  ui.showScreen('summary');
  sfx.uiBack();
  ui.renderSummary(summary);
  ui.screens.summary.querySelector('#bankBtn').onclick = async () => {
    sfx.ui();
    try {
      const r = await api.saveRun(pilot.name, {
        money: summary.earned,
        floor: summary.floor,
        kills: summary.kills,
        earned: summary.earned,
      });
      setPilot(r.player);
      if (game) { game.stop(); game = null; }
      showMenu();
    } catch (e) {
      ui.screens.summary.querySelector('#summaryErr').textContent = e.message;
    }
  };
  ui.screens.summary.querySelector('#rerunBtn').onclick = async () => {
    sfx.ui();
    try {
      const r = await api.saveRun(pilot.name, {
        money: summary.earned,
        floor: summary.floor,
        kills: summary.kills,
        earned: summary.earned,
      });
      setPilot(r.player);
      if (game) { game.stop(); game = null; }
      showMenu();
    } catch (e) {
      ui.screens.summary.querySelector('#summaryErr').textContent = e.message;
    }
  };
}

// ---------------------------------------------------------------------------
let rafId = null;
function loop() {
  if (game && game.visible) game.update();
  rafId = requestAnimationFrame(loop);
}

// pause button in the HUD
ui.hud.querySelector('#togglePause').addEventListener('click', () => toggleStore());

// ---------------------------------------------------------------------------
ui.renderSplash(enterVoid);
ui.setSplashError('');
ui.showScreen('splash');

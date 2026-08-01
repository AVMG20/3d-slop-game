import { WEAPONS, ABILITIES, UPGRADES, WEAPON_ORDER, ABILITY_ORDER, UPGRADE_ORDER, DIFFICULTIES, DIFFICULTY_ORDER, upgradeCost, smallFmt, UPGRADE_LEVEL_FIELD } from '../../../shared/src/shop-data.js';

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

export class UI {
  constructor(root) {
    this.root = root;
    this.sfx = null; // set by main
    this._buildHud();
    this._buildScreens();
    this._buildStore();
    this.currentScreen = null;
  }

  _buildHud() {
    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.id = 'hud';
    hud.innerHTML = `
      <button id="togglePause" class="btn small">⏸ PAUSE</button>
      <div class="top-left">
        <div class="floor-num"><span class="lbl">DEPTH</span><span id="hudFloor">1</span></div>
        <div class="killcount" id="hudKills">0 KILLS · 0 HOSTILES</div>
      </div>
      <div class="top-right">
        <div class="weapon-name" id="hudWeapon">PULSE PISTOL</div>
        <div class="ability-name"><span id="hudAbility">SHOCKWAVE</span><span id="hudCd"></span></div>
      </div>
      <div class="center">
        <div class="hitmark" id="hitmark"></div>
      </div>
      <div class="cursor-xhair" id="cursorXhair"><span class="dot"></span></div>
      <div class="health-wrap">
        <div class="bar-label"><span>INTEGRITY</span><span id="hudHpText">100/100</span></div>
        <div class="bar health"><i id="hudHp"></i></div>
        <div class="bar-label" style="margin-top:10px"><span id="hudCdLabel">ABILITY</span><span></span></div>
        <div class="bar cd"><i id="hudCdBar"></i></div>
      </div>
      <div class="money-readout">
        <div class="runmoney" id="hudMoney">0</div>
        <div class="bankmoney" id="hudBank">BANK 0</div>
      </div>
      <div class="damage-vignette" id="damageVig"></div>
      <div class="lowhp" id="lowhp"></div>
      <div class="flash-banner" id="flashBanner"><div class="big"></div><div class="sma"></div></div>
      <div class="objective" id="objective">FLOOR CLEAR — ENTER THE PORTAL [F]</div>
      <div class="store-hint"><b>ESC / TAB</b> — ARSENAL<br/><b>1-4</b> — SWITCH WEAPON<br/><b>RMB</b> — ABILITY · <b>LMB</b> — FIRE</div>
      <div class="bar-label" style="position:absolute;top:74px;right:24px;font-size:11px;letter-spacing:.12em;color:var(--c-dim);width:300px;text-align:right"><span id="hudDiff"></span></div>
    `;
    this.root.appendChild(hud);
    this.hud = hud;
    this._bannerTimeout = null;
  }

  _buildScreens() {
    const make = (id) => {
      const d = document.createElement('div');
      d.className = 'screen hidden';
      d.id = id;
      return d;
    };
    for (const id of ['splash', 'menu', 'summary']) this.root.appendChild(make(id));
    this.screens = {
      splash: this.root.querySelector('#splash'),
      menu: this.root.querySelector('#menu'),
      summary: this.root.querySelector('#summary'),
    };
  }

  _buildStore() {
    const s = document.createElement('div');
    s.className = 'store hidden';
    s.id = 'store';
    s.innerHTML = `
      <div class="store-panel">
        <div class="store-head">
          <h2>⛁ ARSENAL & PRISONER'S MARKET</h2>
          <div class="wallet" id="storeWallet">¥ 0</div>
        </div>
        <div class="store-tabs" id="storeTabs"></div>
        <div class="store-body" id="storeBody"></div>
        <div class="store-foot">
          <div class="topup-note" id="storeNote"></div>
          <button class="btn" id="storeClose">CLOSE</button>
        </div>
      </div>`;
    this.root.appendChild(s);
    this.store = s;
    this.storeEl = s;
    this.storeCloseBtn = s.querySelector('#storeClose');
  }

  // ------------------------------------------------------------------ show/hide
  showScreen(name) {
    for (const k in this.screens) this.screens[k].classList.toggle('hidden', k !== name);
    this.currentScreen = name;
    this.hud.classList.toggle('visible', name === 'run');
    this.root.querySelectorAll('.store').forEach(x => x.classList.add('hidden'));
  }

  // ------------------------------------------------------------------ HUD
  updateHUD(s) {
    const q = (id) => this.root.querySelector('#' + id);
    q('hudFloor').textContent = s.floor;
    q('hudKills').textContent = `${s.kills} KILLS · ${s.enemiesLeft} HOSTILES`;
    q('hudWeapon').textContent = s.weaponName;
    q('hudAbility').textContent = s.abilityName;
    q('hudMoney').textContent = smallFmt(s.runMoney);
    q('hudBank').textContent = 'DEPTH ' + s.floor + ' · ' + s.difficulty;
    const hpPct = Math.max(0, s.hp / s.maxHp) * 100;
    q('hudHp').style.width = hpPct + '%';
    q('hudHp').style.background = hpPct > 50 ? 'linear-gradient(90deg,#3ae08c,#7affc4)' : hpPct > 25 ? 'linear-gradient(90deg,#ffb347,#ffd24a)' : 'linear-gradient(90deg,#ff4d6d,#ff7b8b)';
    q('hudHpText').textContent = `${Math.max(0, Math.round(s.hp))}/${s.maxHp}`;
    q('hudCdBar').style.width = (1 - s.abilityCd) * 100 + '%';
    q('hudCd').textContent = s.abilityCd > 0 ? ` (${Math.ceil(s.abilityCd)}s)` : ' READY';
    q('objective').style.opacity = s.portalActive ? 1 : 0;
    if (s.boss) {
      const bw = q('hudCdBar');
      // hijack nothing; separate boss bar is handled via banner + enemy scale. Keep simple.
    }
  }

  banner(big, small, ms = 2000) {
    const b = this.root.querySelector('#flashBanner');
    const bigEl = b.querySelector('.big');
    const smaEl = b.querySelector('.sma');
    bigEl.textContent = big;
    smaEl.textContent = small || '';
    b.classList.add('show');
    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => b.classList.remove('show'), ms);
  }

  hit() {
    const h = this.root.querySelector('#hitmark');
    h.classList.remove('show');
    void h.offsetWidth;
    h.classList.add('show');
  }

  updateCrosshair(x, y) {
    const c = this.root.querySelector('#cursorXhair');
    if (c) c.style.transform = `translate(${x}px, ${y}px)`;
  }

  damageFlash() {
    const v = this.root.querySelector('#damageVig');
    v.style.opacity = 1;
    setTimeout(() => (v.style.opacity = 0), 500);
  }

  setLowHp(on) {
    this.root.querySelector('#lowhp').style.opacity = on ? 1 : 0;
  }

  // ------------------------------------------------------------------ screens
  renderSplash(onEnter) {
    const s = this.screens.splash;
    s.innerHTML = `
      <div class="title"><span class="small">A DEEP-SECTION DESCENT</span>VOIDBORN</div>
      <p class="subtitle">Descend the shifting void. Slay the horde. Harvest credits. Upgrade your arsenal.<br>Right-click for your ability. The deeper you go, the deadlier — and richer — it gets.</p>
      <div class="panel col">
        <input class="input" id="pilotName" maxlength="24" placeholder="YOUR CALLSIGN" autocomplete="off" value="" />
        <button class="btn primary" id="enterBtn">ENTER THE VOID</button>
      </div>
      <div class="err" id="splashErr"></div>
      <div class="hint">Progress & loadout are saved to the void-database.</div>
    `;
    const input = s.querySelector('#pilotName');
    const btn = s.querySelector('#enterBtn');
    const submit = () => { this.sfx && this.sfx.ui(); onEnter(input.value.trim()); };
    btn.onclick = submit;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    input.focus();
  }

  setSplashError(msg) {
    const el = this.screens.splash.querySelector('#splashErr');
    if (el) el.textContent = msg || '';
  }

  renderMenu(state) {
    const s = this.screens.menu;
    const p = state.pilot;
    const diff = DIFFICULTIES[state.difficulty];
    s.innerHTML = `
      <div class="title" style="font-size:clamp(22px,4vw,40px)"><span class="small">REQUISITIONS OFFICE</span>${esc(p.name)}</div>
      <div class="res-grid">
        <div class="res-cell gold"><div class="v">${smallFmt(p.money)}</div><div class="k">Banked ¥</div></div>
        <div class="res-cell"><div class="v">${p.bestFloor}</div><div class="k">Best Depth</div></div>
        <div class="res-cell"><div class="v">${p.kills}</div><div class="k">Total Kills</div></div>
      </div>
      <div class="panel" style="max-width:820px;width:100%">
        <div style="font-family:var(--font-display);letter-spacing:.18em;font-size:13px;margin-bottom:12px;color:var(--c-dim)">SELECT DIFFICULTY — HIGHER RISK = HIGHER REWARDS</div>
        <div class="diff-grid" id="diffGrid">
          ${DIFFICULTY_ORDER.map((id, i) => `
            <div class="diff-card ${state.difficulty === id ? 'selected' : ''}" data-diff="${id}">
              <div class="name" style="color:${DIFFICULTIES[id].color}">${DIFFICULTIES[id].label}</div>
              <div class="desc">${DIFFICULTIES[id].desc}</div>
              ${i > 0 ? `<div class="req">${i <= 2 ? '' : ''}</div>` : ''}
            </div>`).join('')}
        </div>
      </div>
      <div class="row">
        <button class="btn primary" id="launchBtn">⬇ LAUNCH DESCENT</button>
        <button class="btn gold" id="shopBtn">⛁ ARSENAL / UPGRADES</button>
      </div>
      <div class="panel lb" id="leaderboard"><div class="loading">UPLINK...</div></div>
      <div class="err" id="menuErr"></div>
      <div class="hint">WASD — move · LMB — fire · RMB — ability · Tab — arsenal (pauses) · F — portal</div>
    `;
    s.querySelector('#diffGrid').querySelectorAll('.diff-card').forEach(card => {
      card.onclick = () => {
        this.sfx && this.sfx.ui();
        state.onDifficulty(card.dataset.diff);
      };
    });
    s.querySelector('#launchBtn').onclick = () => { this.sfx && this.sfx.ui(); state.onLaunch(); };
    s.querySelector('#shopBtn').onclick = () => { this.sfx && this.sfx.ui(); state.onShop(); };
    if (state.onLeaderboard) state.onLeaderboard();
  }

  setMenuError(msg) {
    this.screens.menu.querySelector('#menuErr').textContent = msg || '';
  }

  renderLeaderboard(rows, myName) {
    const lb = this.screens.menu.querySelector('#leaderboard');
    if (!lb) return;
    if (!rows || rows.length === 0) { lb.innerHTML = '<div class="hint">No rival pilots yet.</div>'; return; }
    lb.innerHTML = '<div style="font-family:var(--font-display);letter-spacing:.18em;font-size:12px;color:var(--c-dim);margin-bottom:8px">TOP PILOTS BY LIFETIME EARNINGS</div>' +
      rows.map((r, i) => `
        <div class="lb-row ${r.name === myName ? 'lb-me' : ''}">
          <span class="rank">#${i + 1}</span>
          <span class="nm">${esc(r.name)}</span>
          <span class="pts">${smallFmt(r.totalEarned)}</span>
        </div>`).join('');
  }

  renderSummary(sum) {
    const s = this.screens.summary;
    s.innerHTML = `
      <div class="title" style="font-size:clamp(26px,5vw,52px)">${sum.newRecord ? 'NEW RECORD' : 'YOU FALL'}</div>
      <div class="res-grid">
        <div class="res-cell"><div class="v">${sum.floor}</div><div class="k">Depth Reached</div></div>
        <div class="res-cell"><div class="v">${sum.kills}</div><div class="k">Kills</div></div>
        <div class="res-cell gold ${sum.newRecord ? 'new' : ''}"><div class="v">+${smallFmt(sum.earned)}</div><div class="k">Credits Banked</div></div>
      </div>
      <div class="row">
        <button class="btn primary" id="bankBtn">DOCK & SAVE</button>
        <button class="btn" id="rerunBtn">DESCEND AGAIN</button>
      </div>
      <div class="err" id="summaryErr"></div>
    `;
  }

  // ------------------------------------------------------------------ store
  openStore(state, handlers, saving, pending) {
    const visibleTab = state.tab || 'weapons';
    this.storeEl.classList.remove('hidden');
    this.storeWallet = this.storeEl.querySelector('#storeWallet');
    this._renderStoreTabs(visibleTab, handlers);
    this._renderStoreBody(visibleTab, state, handlers);
    this.storeEl.querySelector('#storeClose').onclick = () => {
      this.sfx && this.sfx.uiBack();
      handlers.onClose();
    };
    this.storeEl.querySelector('#storeNote').textContent = pending > 0
      ? `Run credits pending: ¥${smallFmt(pending)} — spent first on purchases.`
      : 'Purchases are withdrawn from your banked credits.';
    this._updateStoreWallet(state.pilot.money);
  }

  _updateStoreWallet(money) {
    if (this.storeWallet) this.storeWallet.textContent = '¥ ' + smallFmt(money);
  }

  _renderStoreTabs(tab, handlers) {
    const tabs = this.storeEl.querySelector('#storeTabs');
    const defs = [['weapons', 'WEAPONS'], ['abilities', 'ABILITIES'], ['upgrades', 'UPGRADES']];
    tabs.innerHTML = defs.map(([id, label]) => `<div class="store-tab ${tab === id ? 'active' : ''}" data-tab="${id}">${label}</div>`).join('');
    tabs.querySelectorAll('.store-tab').forEach(t => {
      t.onclick = () => { this.sfx && this.sfx.ui(); handlers.onTab(t.dataset.tab); };
    });
  }

  _renderStoreBody(tab, state, handlers) {
    const body = this.storeEl.querySelector('#storeBody');
    const p = state.pilot;
    const cards = [];

    if (tab === 'weapons') {
      for (const id of WEAPON_ORDER) {
        const w = WEAPONS[id];
        const owned = p.weapons.includes(id);
        const equipped = p.selectedWeapon === id;
        const canAfford = p.money >= w.price;
        cards.push(`
          <div class="item-card ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''}">
            <div class="item-name" style="color:${'#' + w.glow.toString(16).padStart(6, '0')}">${w.name}</div>
            <div class="item-stats">
              DMG <b>${w.damage}</b> · RPM <b>${Math.round(60000 / w.fireRate)}</b><br/>
              PELLETS <b>${w.pellets}</b> · RANGE <b>${w.range}</b>
            </div>
            <div class="item-desc">${w.tagline}</div>
            <div class="item-actions">
              ${owned
                ? (equipped
                    ? '<span class="item-tag">EQUIPPED</span>'
                    : `<button class="btn small" data-act="equip" data-id="${id}">EQUIP</button>`)
                : `<button class="btn small ${canAfford ? 'gold' : ''}" data-act="buy" data-id="${id}">${w.unlockText}</button>`}
            </div>
          </div>`);
      }
    } else if (tab === 'abilities') {
      for (const id of ABILITY_ORDER) {
        const a = ABILITIES[id];
        const owned = p.abilities.includes(id);
        const equipped = p.selectedAbility === id;
        const canAfford = p.money >= a.price;
        cards.push(`
          <div class="item-card ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''}">
            <div class="item-name" style="color:${'#' + a.color.toString(16).padStart(6, '0')}">${a.name}</div>
            <div class="item-stats">COOLDOWN <b>${(a.cooldown / 1000).toFixed(1)}s</b> · RADIUS <b>${a.radius ?? a.count ?? ''}</b></div>
            <div class="item-desc">${a.desc}</div>
            <div class="item-actions">
              ${owned
                ? (equipped
                    ? '<span class="item-tag">EQUIPPED</span>'
                    : `<button class="btn small" data-act="equip" data-id="${id}">EQUIP</button>`)
                : `<button class="btn small ${canAfford ? 'gold' : ''}" data-act="buy" data-id="${id}">${a.unlockText}</button>`}
            </div>
          </div>`);
      }
    } else if (tab === 'upgrades') {
      for (const id of UPGRADE_ORDER) {
        const u = UPGRADES[id];
        const lvl = p[UPGRADE_LEVEL_FIELD[id]] ?? 0;
        const max = u.max;
        const cost = lvl >= max ? null : upgradeCost(u, lvl);
        const canAfford = cost !== null && p.money >= cost;
        cards.push(`
          <div class="item-card ${lvl >= max ? 'owned' : ''}">
            <div class="item-name">${u.name}</div>
            <div class="item-stats"><b>LVL ${lvl}/${max}</b> · ${u.desc}</div>
            <div class="item-tag">
              ${cost === null ? 'MAXED' : `NEXT ¥${smallFmt(cost)}`}
            </div>
            <div class="item-actions">
              ${cost === null ? '<span class="item-tag">MAXED OUT</span>' : `<button class="btn small ${canAfford ? 'gold' : ''}" data-act="upgrade" data-id="${id}">BUY LVL ${lvl + 1}</button>`}
            </div>
          </div>`);
      }
    }

    body.innerHTML = cards.join('');
    body.querySelectorAll('[data-act]').forEach(btn => {
      btn.onclick = () => {
        const act = btn.dataset.act, id = btn.dataset.id;
        this.sfx && this.sfx.ui();
        handlers[act](id);
      };
    });
  }
}

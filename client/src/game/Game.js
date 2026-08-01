import * as THREE from 'three';
import { World } from './World.js';
import { Player } from './Player.js';
import { Particles } from './Particles.js';
import { generateFloor } from './MapGen.js';
import { makeEnemy, updateEnemies, damageEnemy, explodeEnemy, ENEMY_TYPES } from './Enemies.js';
import { spawnMissile, spawnEnemyShot, updateBullets } from './Bullets.js';
import { spawnCoin, updatePickups } from './Pickups.js';
import { WEAPONS, ABILITIES, DIFFICULTIES, GAME, UPGRADES } from '../../../shared/src/shop-data.js';
import { SFX } from '../audio/sfx.js';
import { Music } from '../audio/music.js';

export class Game {
  constructor({ container, pilot, difficultyId, onHUD, onGameOver, onToggleStore, getPilot, visible, sfx }) {
    this.container = container;
    this.getPilot = getPilot; // returns latest server player object
    this.pilot = pilot;
    this.difficultyId = difficultyId;
    this.difficulty = DIFFICULTIES[difficultyId] || DIFFICULTIES.normal;
    this.onHUD = onHUD;
    this.onGameOver = onGameOver;
    this.onToggleStore = onToggleStore; // main toggles the store overlay
    this.visible = visible;

    this.sfx = sfx || new SFX();
    this.world = new World(container);
    this.particles = new Particles(this.world.scene, 2200);
    this.music = null;
    this.player = new Player(this.world.scene, this.currentWeaponColor());

    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.timeScale = 1;
    this.shake = 0;
    this.phase = 'idle';

    this.paused = false;
    this.input = { w: false, s: false, a: false, d: false, fire: false, ability: false };
    this.ndc = { x: 0, y: 0 };
    this.aimPoint = new THREE.Vector3(0, 0, -10);
    this.lastShot = 0;
    this.lastAbility = -9999;
    this.mouse = { x: 0, y: 0 };

    this.bullets = [];
    this.enemies = [];
    this.pickups = [];
    this.lasers = [];
    this.thisRoom = null;
    this.map = null;

    this.floor = 1;
    this.runMoney = 0;
    this.floorBonus = 0;
    this.kills = 0;
    this.maxHp = GAME.playerBaseHp;
    this.hp = this.maxHp;
    this.invuln = 0;
    this.portalActive = false;

    this.selectedWeapon = pilot.selectedWeapon || 'pistol';
    this.selectedAbility = pilot.selectedAbility || 'shockwave';

    this._raycaster = new THREE.Raycaster();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._hit = new THREE.Vector3();
    this.screenMouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    this.aimRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.5, 26),
      new THREE.MeshBasicMaterial({ color: 0x33e6ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false })
    );
    this.aimRing.rotation.x = -Math.PI / 2;
    this.aimRing.position.y = 0.09;
    this.aimRing.renderOrder = 20;
    this.aimRing.visible = false;
    this.world.scene.add(this.aimRing);

    this._hudTimer = 0;

    if (typeof window !== 'undefined') window.__vb = this; // dev/debug handle

    this.computeStats();
    this._bindInput();
  }

  currentWeaponColor() {
    const w = WEAPONS[this.pilot.selectedWeapon] || WEAPONS.pistol;
    return w.glow;
  }

  computeStats() {
    const pilot = this.getPilot();
    this.maxHp = GAME.playerBaseHp + pilot.maxHealthLvl * UPGRADES.health.perk;
    this.damageMult = 1 + pilot.damageLvl * UPGRADES.damage.perkUnit;
    this.fireRateMult = Math.max(0.4, 1 - pilot.fireRateLvl * UPGRADES.firerate.perkUnit);
    this.moveSpeed = GAME.playerBaseSpeed * (1 + pilot.speedLvl * UPGRADES.speed.perkUnit) * 1.05;
    this.magnetRadius = GAME.pickupMagnetRadius + pilot.magnetLvl * UPGRADES.magnet.perkUnit;
    this.lootMult = 1 + pilot.lootLvl * UPGRADES.loot.perkUnit;
  }

  _bindInput() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('contextmenu', this._onCtx);
  }

  _onCtx = (e) => e.preventDefault();

  _onKeyDown = (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') this.input.w = true;
    if (k === 's' || k === 'arrowdown') this.input.s = true;
    if (k === 'a' || k === 'arrowleft') this.input.a = true;
    if (k === 'd' || k === 'arrowright') this.input.d = true;
    if (k === 'f' && this.portalActive && this.phase === 'playing') { this._descend(); }
    if (k === 'escape' || k === 'tab') {
      e.preventDefault();
      if (this.onToggleStore && this.phase === 'playing') this.onToggleStore();
    }
    if (k >= '1' && k <= '9') {
      const order = ['pistol', 'smg', 'shotgun', 'rifle'];
      const id = order[Number(k) - 1];
      if (id) this._trySwitchWeapon(id);
    }
  };

  _onKeyUp = (e) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') this.input.w = false;
    if (k === 's' || k === 'arrowdown') this.input.s = false;
    if (k === 'a' || k === 'arrowleft') this.input.a = false;
    if (k === 'd' || k === 'arrowright') this.input.d = false;
  };

  _onMouseDown = (e) => {
    if (e.button === 0) this.input.fire = true;
    if (e.button === 2) {
      this.input.ability = true;
      this._useAbility();
    }
  };
  _onMouseUp = (e) => {
    if (e.button === 0) this.input.fire = false;
    if (e.button === 2) this.input.ability = false;
  };
  _onMouseMove = (e) => {
    this.ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.screenMouse.x = e.clientX;
    this.screenMouse.y = e.clientY;
    if (this.onCursorMove) this.onCursorMove(e.clientX, e.clientY);
  };

  _trySwitchWeapon(id) {
    if (!WEAPONS[id]) return;
    const owned = this.getPilot().weapons;
    if (!owned.includes(id)) return;
    if (this.selectedWeapon !== id) {
      this.selectedWeapon = id;
      this.sfx.weaponSwitch();
      this.flashBanner(WEAPONS[id].name, WEAPONS[id].tagline, 1.2);
      this.player.setWeaponColor(WEAPONS[id].glow);
    }
  }

  // -------------------------------------------------------------------------
  start() {
    this.sfx.unlock();
    this.music = new Music(this.sfx.ctx);
    this.music.start(0.15);
    this.phase = 'playing';
    this.aimRing.visible = true;
    this.spawnFloor(1);
    this.flashBanner('FLOOR 1', 'THE SHALLOWS — FUNNEL!', 2.2);
  }

  stop() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('contextmenu', this._onCtx);
    if (this.music) this.music.stop();
    this.paused = true;
  }

  setVisible(v) {
    this.visible = v;
    this.world.renderer.domElement.style.display = v ? 'block' : 'none';
  }

  // -------------------------------------------------------------------------
  enemyStats() {
    const fl = this.floor;
    const d = this.difficulty;
    return {
      hpMult: d.hp * (1 + (fl - 1) * 0.32),
      dmgMult: d.dmg * (1 + (fl - 1) * 0.12),
      speedMult: d.speed,
      rewardMult: (1 + (fl - 1) * 0.22) * d.reward * this.lootMult,
    };
  }

  spawnFloor(floor) {
    this.floor = floor;
    this.map = generateFloor(this.floor);
    this.world.rebuild(this.map);
    this.player.setPosition(this.map.spawn.x, this.map.spawn.z);
    this.aimPoint.set(this.map.portal.x, 0, this.map.portal.z);
    this.portalActive = false;
    this.enemies = [];
    this.bullets = [];
    this.pickups = [];
    this.world.setPortalActive(false);
    this.music.setIntensity(Math.min(1, 0.15 + floor * 0.08));
    this.floorBonus = Math.round(GAME.floorBonusBase * floor * this.difficulty.reward * this.lootMult);

    const stats = this.enemyStats();
    const isBoss = floor % 5 === 0;

    if (isBoss) {
      const boss = makeEnemy(this.world.scene, 'boss', this.map.portal.x + 6, this.map.portal.z + 6, stats);
      boss.id = ++this._enemySeq;
      boss.spawnTime = this.elapsed;
      boss.damage = boss.dmg;
      this.enemies.push(boss);
      for (let i = 0; i < 4; i++) {
        const p = this.map.randomWalkable(16);
        const e = makeEnemy(this.world.scene, 'chaser', p.x, p.z, stats);
        e.id = ++this._enemySeq; e.spawnTime = this.elapsed;
        this.enemies.push(e);
      }
      this.flashBanner('FLOOR ' + floor, 'THE VOID TYRANT AWAKENS', 3);
      this.sfx.bossWarn();
    } else {
      const types = ['chaser', 'shooter', 'brute', 'runner', 'splitter'].filter((t, i) => {
        const unlock = [1, 2, 3, 4, 5][i];
        return floor >= unlock;
      });
      const count = Math.round((5 + floor * 2.1 + Math.random() * 3) * this.difficulty.count);
      for (let i = 0; i < count; i++) {
        const t = types[Math.floor(Math.random() * types.length)];
        const p = this.map.randomWalkable(18);
        const e = makeEnemy(this.world.scene, t, p.x, p.z, stats);
        e.id = ++this._enemySeq;
        e.spawnTime = this.elapsed;
        this.enemies.push(e);
      }
      this.flashBanner('FLOOR ' + floor, this.map.theme.name, 2);
    }
    this._enemySeq = this._enemySeq || 0;
  }

  _enemySeq = 0;

  // -------------------------------------------------------------------------
  updateAim() {
    this._raycaster.setFromCamera(this.ndc, this.world.camera);
    if (this._raycaster.ray.intersectPlane(this._plane, this._hit)) {
      this.aimPoint.set(this._hit.x, 0, this._hit.z);
    }
    // ground aim ring + subtle pulse
    this.aimRing.position.x = this.aimPoint.x;
    this.aimRing.position.z = this.aimPoint.z;
    this.aimRing.material.opacity = 0.38 + Math.sin(this.elapsed * 6) * 0.12;
  }

  // -------------------------------------------------------------------------
  _tryFire() {
    const weapon = WEAPONS[this.selectedWeapon] || WEAPONS.pistol;
    const now = performance.now();
    const rate = weapon.fireRate * this.fireRateMult;
    if (now - this.lastShot < rate) return;
    this.lastShot = now;

    const origin = this.player.getMuzzle();
    for (let i = 0; i < weapon.pellets; i++) {
      const baseAngle = Math.atan2(
        this.aimPoint.x - this.player.pos.x,
        this.aimPoint.z - this.player.pos.z
      );
      const a = baseAngle + (Math.random() - 0.5) * weapon.spread * 2;
      const dir = { x: Math.sin(a), z: Math.cos(a) };
      this._shootRay(origin, dir, weapon);
    }
    this.player.flashMuzzle(weapon.glow);
    this.particles.spawnBurst(origin.x, origin.y, origin.z, weapon.glow, { count: 4, speed: 1.6, life: 0.13, size: 0.35 });
    this.sfx.gun(this.selectedWeapon);
    this.shake = Math.max(this.shake, this.selectedWeapon === 'shotgun' ? 0.55 : this.selectedWeapon === 'rifle' ? 0.34 : 0.16);
    if (this.onHit) this.onHit();
  }

  // resolve a single hitscan ray: damage is applied instantly, visuals are
  // a cosmetic laser bolt — no per-frame bullet collision required.
  _shootRay(origin, dir, weapon) {
    const range = weapon.range;
    const dmg = Math.round(weapon.damage * this.damageMult);

    // nearest enemy whose centre is within lateral reach of the ray
    let hitE = null;
    let hitDist = 1e9;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const ex = e.pos.x - origin.x;
      const ez = e.pos.z - origin.z;
      const proj = ex * dir.x + ez * dir.z;
      if (proj < -0.5) continue;
      const perp2 = ex * ex + ez * ez - proj * proj;
      const rr = e.radius + 0.18;
      if (perp2 <= rr * rr && proj <= range && proj < hitDist) {
        hitDist = proj;
        hitE = e;
      }
    }

    // wall occlusion
    let wallDist = range;
    for (let d = 0.7; d <= range; d += 0.35) {
      if (this.map.solid(origin.x + dir.x * d, origin.z + dir.z * d)) { wallDist = d; break; }
    }

    if (hitE && hitDist <= wallDist) {
      const ex = hitE.pos.x - origin.x, ez = hitE.pos.z - origin.z;
      const elen = Math.hypot(ex, ez) || 1;
      const killed = damageEnemy(hitE, dmg, { x: (ex / elen) * 0.3, z: (ez / elen) * 0.3 }, this);
      this.particles.spawnImpact(hitE.pos.x, hitE.pos.y + 0.5, hitE.pos.z, hitE.def.color);
      this._spawnLaser(origin.x, origin.z, hitE.pos.x, hitE.pos.z, weapon.glow);
      this.particles.spawnFloatText(hitE.pos.x, hitE.pos.y + hitE.radius + 0.7, hitE.pos.z, String(dmg), hitE.def.color, 0.8);
      this.hudHits = (this.hudHits || 0) + 1;
      if (killed) this.cleanupEnemy(hitE, true);
    } else {
      const ix = origin.x + dir.x * wallDist;
      const iz = origin.z + dir.z * wallDist;
      this._spawnLaser(origin.x, origin.z, ix, iz, weapon.glow);
      this.particles.spawnImpact(ix, 0.7, iz, 0xffffff);
    }
  }

  _spawnLaser(ox, oz, tx, tz, color) {
    const dx = tx - ox, dz = tz - oz;
    const len = Math.hypot(dx, dz);
    if (len < 0.3) return;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color), transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, len), mat);
    mesh.position.set((ox + tx) / 2, 0.9, (oz + tz) / 2);
    mesh.lookAt(tx, 0.9, tz);
    this.world.scene.add(mesh);
    this.lasers.push({ mesh, mat, life: 0, maxLife: 0.095 });
  }

  _useAbility() {
    const now = performance.now();
    const def = ABILITIES[this.selectedAbility];
    if (!def) return;
    if (now - this.lastAbility < def.cooldown) return;
    const av = this.getPilot().abilities;
    if (!av.includes(this.selectedAbility)) return;

    this.lastAbility = now;

    if (this.selectedAbility === 'shockwave') {
      const radius = def.radius;
      const dmg = def.damage * this.damageMult;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z);
        if (d < radius + e.radius) {
          const nx = e.pos.x - this.player.pos.x, nz = e.pos.z - this.player.pos.z;
          const nl = Math.hypot(nx, nz) || 1;
          const killed = damageEnemy(e, Math.round(dmg), { x: (nx / nl) * 2.2, z: (nz / nl) * 2.2 }, this);
          if (killed) this.cleanupEnemy(e, true);
          else this.particles.spawnImpact(e.pos.x, e.pos.y + 0.6, e.pos.z, e.def.color);
        }
      }
      this.particles.spawnRing(this.player.pos.x, this.player.pos.z, { radius: 1, speed: 30, life: 0.6, color: def.color });
      this.particles.spawnBurst(this.player.pos.x, 1, this.player.pos.z, def.color, { count: 40, speed: 12, life: 0.5, size: 0.5 });
      this.sfx.shockwave();
      this.shake = 0.9;
    } else if (this.selectedAbility === 'missiles') {
      const targets = this.enemies
        .filter(e => e.alive)
        .map(e => ({ e, d: Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, def.count);
      const origin = this.player.getMuzzle();
      for (const t of targets) {
        const m = spawnMissile(this.world.scene, origin, t.e, def.color);
        m.damage = def.damage;
        this.bullets.push(m);
      }
      this.sfx.missiles();
      this.shake = 0.4;
    } else if (this.selectedAbility === 'timestop') {
      const dur = def.duration;
      for (const e of this.enemies) {
        const d = Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z);
        if (d < def.radius) e.slowedUntil = this.elapsed + dur;
      }
      this.particles.spawnRing(this.player.pos.x, this.player.pos.z, { radius: 1, speed: 18, life: def.duration * 0.5, color: def.color });
      this.player.root.traverse(o => {
        if (o.material && o.material.emissive) o.material.emissive.setHex(def.color);
      });
      this.sfx.timestop();
    }
  }

  // -------------------------------------------------------------------------
  cleanupEnemy(e, emitFx = true) {
    if (!e.group) return;
    if (emitFx) explodeEnemy(e, this);
    this.world.scene.remove(e.group);
    e.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); } });

    // drops
    const x = e.pos.x, z = e.pos.z;
    if (e.type === 'boss') {
      const each = Math.max(1, Math.round(e.coins / 6));
      for (let i = 0; i < 6; i++) this.pickups.push(spawnCoin(this.world.scene, x + (Math.random() - 0.5) * 2, z + (Math.random() - 0.5) * 2, each, true));
      for (let i = 0; i < 4; i++) this.pickups.push(spawnCoin(this.world.scene, x + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3, Math.max(1, Math.round(e.coins / 10))));
    } else {
      const n = e.type === 'brute' ? 3 : e.type === 'splitter' ? 2 : 1;
      const each = Math.max(1, Math.round(e.coins / n));
      for (let i = 0; i < n; i++) this.pickups.push(spawnCoin(this.world.scene, x + (Math.random() - 0.5) * 0.8, z + (Math.random() - 0.5) * 0.8, each));
    }

    this.kills++;
    if (e.type === 'splitter' && e.def.splits) {
      for (let i = 0; i < e.def.splits; i++) {
        const s = makeEnemy(this.world.scene, 'shard', x + (Math.random() - 0.5) * 1.2, z + (Math.random() - 0.5) * 1.2, this.enemyStats());
        s.id = ++this._enemySeq;
        s.spawnTime = this.elapsed;
        this.enemies.push(s);
      }
    }
    this._checkFloorClear();
  }

  _checkFloorClear() {
    if (this.phase !== 'playing') return;
    const anyAlive = this.enemies.some(e => e.alive);
    if (!anyAlive) {
      this.portalActive = true;
      this.world.setPortalActive(true);
      this.sfx.floorClear();
      this.flashBanner('FLOOR CLEAR', 'ENTER THE PORTAL  [F]', 3);
    }
  }

  // -------------------------------------------------------------------------
  collectCoin(p) {
    this.runMoney += p.value;
    this.sfx.coin(this._coinStreak++);
    this.particles.spawnCoinSparkle(p.x, p.y, p.z);
  }
  coinMagnet(p, dist) {
    void p; void dist;
  }
  _coinStreak = 0;

  // -------------------------------------------------------------------------
  playerTakeDamage(amount, knockDir) {
    if (this.invuln > 0 || this.phase !== 'playing') return;
    this.hp -= Math.round(amount);
    this.sfx.playerHurt();
    this.shake = 0.6;
    if (knockDir) {
      const nx = this.player.pos.x + knockDir.x * 0.6;
      const nz = this.player.pos.z + knockDir.z * 0.6;
      if (!this.player._circleHits(this.map, nx, this.player.pos.z)) this.player.pos.x = nx;
      if (!this.player._circleHits(this.map, this.player.pos.x, nz)) this.player.pos.z = nz;
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this._die();
    }
  }

  _die() {
    this.phase = 'dead';
    this.sfx.gameOver();
    this.timeScale = 0.22;
    this.shake = 1.4;
    setTimeout(() => {
      this.timeScale = 1;
      if (this.onGameOver) {
        this.onGameOver({
          floor: this.floor,
          kills: this.kills,
          earned: Math.round(this.runMoney),
          newRecord: this.floor > this.getPilot().bestFloor,
        });
      }
    }, 1400);
  }

  // -------------------------------------------------------------------------
  _descend() {
    this.sfx.descend();
    this.timeScale = 0.6;
    const next = this.floor + 1;
    this.flashBanner('DEPTH ' + next, 'CLEARING...', 2.4);
    setTimeout(() => {
      this.timeScale = 1;
      this.spawnFloor(next);
    }, 260);
  }

  flashBanner(big, small, duration) {
    if (this.onFlash) this.onFlash(big, small, duration);
  }

  // -------------------------------------------------------------------------
  // ctx bridge used by Enemies/Bullets/Pickups
  fireEnemyShot = (x, z, dir, speed, dmg, color) => {
    this.bullets.push(spawnEnemyShot(this.world.scene, x, z, dir, speed, dmg, color));
  };
  addEnemy = (type, x, z) => {
    const e = makeEnemy(this.world.scene, type, x, z, this.enemyStats());
    e.id = ++this._enemySeq;
    e.spawnTime = this.elapsed;
    this.enemies.push(e);
    return e;
  };
  handleKill = (e) => { if (e.id === undefined) e.id = ++this._enemySeq; this.cleanupEnemy(e, true); };

  // -------------------------------------------------------------------------
  setPaused(p) {
    this.paused = p;
    if (!p) this.sfx.unlock();
  }

  // -------------------------------------------------------------------------
  update() {
    const dtRaw = Math.min(0.05, this.clock.getDelta());
    const dt = dtRaw * this.timeScale;
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 2.2);

    this.updateAim();
    const camF = new THREE.Vector3();
    this.world.camera.getWorldDirection(camF);
    const fl = Math.hypot(camF.x, camF.z) || 1;
    const camForward = { x: camF.x / fl, z: camF.z / fl };
    this.lastCamForward = camForward;
    this.player.update(dt, this.input, this.aimPoint, this.map, { moveSpeed: this.moveSpeed, camForward }, this.world.camera);

    this.world.updateLightsToPlayer(this.player.pos);
    this.world.update(dtRaw, this.elapsed, this.player.pos);

    if (this.phase === 'playing' && !this.paused) {
      if (this.input.fire) this._tryFire();
      // poll pilot for loadout changes made in store
      const pilot = this.getPilot();
      if (pilot.selectedWeapon !== this.selectedWeapon && pilot.weapons.includes(pilot.selectedWeapon)) {
        this.selectedWeapon = pilot.selectedWeapon;
        this.player.setWeaponColor(WEAPONS[pilot.selectedWeapon].glow);
      }
      if (pilot.selectedAbility !== this.selectedAbility) this.selectedAbility = pilot.selectedAbility;

      updateEnemies(dt, this.elapsed, this.ctx);
      updateBullets(dt, this.ctx);
      updatePickups(dt, this.ctx);

      if (this.invuln > 0) this.invuln -= dt;

      // portal proximity
      if (this.portalActive) {
        const d = Math.hypot(this.player.pos.x - this.map.portal.x, this.player.pos.z - this.map.portal.z);
        if (d < 2.2) this._descend();
      }
    }

    this.particles.update(dt);

    // laser bolts (cosmetic) fade out
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.life += dtRaw;
      const k = 1 - l.life / l.maxLife;
      if (l.mat) l.mat.opacity = Math.max(0, k) * 0.95;
      if (l.life >= l.maxLife) {
        this.lasers.splice(i, 1);
        if (l.mesh.parent) l.mesh.parent.remove(l.mesh);
        l.mesh.geometry.dispose();
        l.mat.dispose();
      }
    }

    // camera
    const cam = this.world.camera;
    const baseX = this.player.pos.x, baseZ = this.player.pos.z;
    const shX = (Math.random() - 0.5) * this.shake;
    const shZ = (Math.random() - 0.5) * this.shake;
    cam.position.x = baseX + (-6) + shX * 0.3;
    cam.position.y = 16 + shX;
    cam.position.z = baseZ - 9 + shZ * 0.3;
    const lookX = this.player.pos.x;
    const lookZ = this.player.pos.z + 5;
    cam.lookAt(lookX, 0, lookZ);

    // HUD
    this._hudTimer -= dtRaw;
    if (this._hudTimer <= 0) {
      this._hudTimer = 0.08;
      if (this.onHUD) this.onHUD(this._hudSnapshot());
    }

    this.world.composer.render();
  }

  _hudSnapshot() {
    const weapon = WEAPONS[this.selectedWeapon] || WEAPONS.pistol;
    const ability = ABILITIES[this.selectedAbility];
    const cdLeft = Math.max(0, ability.cooldown - (performance.now() - this.lastAbility)) / ability.cooldown;
    let boss = null;
    const bossE = this.enemies.find(e => e.type === 'boss' && e.alive);
    if (bossE) boss = { name: 'VOID TYRANT', hp: Math.max(0, bossE.hp), max: bossE.maxHp };
    return {
      hp: Math.max(0, this.hp),
      maxHp: this.maxHp,
      runMoney: Math.floor(this.runMoney),
      floor: this.floor,
      kills: this.kills,
      weaponName: weapon.name,
      abilityName: ability.name,
      abilityCd: cdLeft,
      enemiesLeft: this.enemies.filter(e => e.alive).length,
      portalActive: this.portalActive,
      boss,
      difficulty: this.difficulty.label,
    };
  }

  get ctx() {
    return {
      enemies: this.enemies,
      bullets: this.bullets,
      pickups: this.pickups,
      map: this.map,
      player: this.player,
      particles: this.particles,
      sfx: this.sfx,
      damageMult: this.damageMult,
      magnetRadius: this.magnetRadius,
      time: this.elapsed,
      game: this,
      playerTakeDamage: (amount, dir) => this.playerTakeDamage(amount, dir),
      collectCoin: (p) => this.collectCoin(p),
      coinMagnet: () => {},
      cleanupEnemy: (e, fx) => this.cleanupEnemy(e, fx),
      handleKill: this.handleKill,
      fireEnemyShot: this.fireEnemyShot,
      addEnemy: this.addEnemy,
    };
  }
}

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Enemy roster. `coins` is the raw base before difficulty/loot scaling.
// ---------------------------------------------------------------------------
export const ENEMY_TYPES = {
  chaser:   { radius: 0.55, hp: 26,  speed: 4.6, dmg: 10, coins: 9,  color: 0xff5d7a, melee: 1.5, body: 0x2a0f1c,   shape: 'capsule' },
  runner:   { radius: 0.4,  hp: 15,  speed: 7.8, dmg: 7,  coins: 7,  color: 0xffe14d, melee: 1.3, body: 0x2a220a,   shape: 'cone' },
  shooter:  { radius: 0.6,  hp: 24,  speed: 3.8, dmg: 9,  coins: 14, color: 0x8a7bff, melee: 1.0, body: 0x1c1438,   shape: 'spike', prefRange: 15, shootRate: 2300, projSpeed: 13 },
  brute:    { radius: 0.95, hp: 95,  speed: 2.5, dmg: 24, coins: 30, color: 0xff7b2e, melee: 1.9, body: 0x2a150a,   shape: 'box' },
  splitter: { radius: 0.6,  hp: 38,  speed: 3.5, dmg: 14, coins: 22, color: 0x3dffd6, melee: 1.4, body: 0x0a2a22,   shape: 'gem', splits: 2, shardLife: 10 },
  shard:    { radius: 0.32, hp: 9,   speed: 6.8, dmg: 9,  coins: 3,  color: 0x3dffd6, melee: 1.2, body: 0x0a2a22,   shape: 'tetra', life: 8 },
  boss:     { radius: 1.9,  hp: 950, speed: 2.7, dmg: 34, coins: 600, color: 0xff2244, melee: 2.3, body: 0x2a0508,   shape: 'boss', prefRange: 14, shootRate: 1100, projSpeed: 16, addRate: 3400, addCap: 4 },
};

const geoCache = {};

function getGeo(shape) {
  if (geoCache[shape]) return geoCache[shape];
  let geo;
  switch (shape) {
    case 'capsule': geo = new THREE.CapsuleGeometry(0.34, 0.5, 6, 12); break;
    case 'cone': geo = new THREE.ConeGeometry(0.4, 1.1, 8); break;
    case 'spike': geo = new THREE.OctahedronGeometry(0.55, 0); break;
    case 'box': geo = new THREE.BoxGeometry(1.3, 1.3, 1.3); break;
    case 'gem': geo = new THREE.OctahedronGeometry(0.6, 1); break;
    case 'tetra': geo = new THREE.TetrahedronGeometry(0.4, 0); break;
    case 'boss': geo = new THREE.IcosahedronGeometry(1.6, 1); break;
    default: geo = new THREE.SphereGeometry(0.5, 12, 10);
  }
  geoCache[shape] = geo;
  return geo;
}

export function makeEnemy(scene, type, x, z, stats) {
  const def = ENEMY_TYPES[type];
  const hp = Math.round(def.hp * stats.hpMult);
  const dmg = Math.round(def.dmg * stats.dmgMult);
  const speed = def.speed * stats.speedMult * (0.9 + Math.random() * 0.2);
  const coins = Math.max(1, Math.round(def.coins * stats.rewardMult));

  const group = new THREE.Group();
  const primary = new THREE.Mesh(
    getGeo(def.shape),
    new THREE.MeshStandardMaterial({ color: def.body, roughness: 0.4, metalness: 0.5 })
  );
  primary.position.y = def.radius * 0.9;
  group.add(primary);

  const eyeMat = new THREE.MeshBasicMaterial({ color: def.color });
  let eye;
  if (def.shape === 'boss') {
    eye = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), eyeMat);
    eye.position.set(0, 1.5, 1.5);
  } else {
    eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), eyeMat);
    eye.position.set(0, def.radius * 1.5, def.radius * 0.7);
  }
  group.add(eye);
  if (def.shape === 'boss') {
    const eye2 = eye.clone(); eye2.position.x = 0.5; group.add(eye2);
    const eye3 = eye.clone(); eye3.position.x = -0.5; group.add(eye3);
    const horns = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.5, 6), new THREE.MeshStandardMaterial({ color: 0x1c0a10, roughness: 0.6 }));
    horns.position.set(0.7, 1.9, 0); horns.rotation.z = -0.5; group.add(horns);
    const horns2 = horns.clone(); horns2.position.x = -0.7; horns2.rotation.z = 0.5; group.add(horns2);
  }
  if (def.shape === 'gem' || def.shape === 'tetra') {
    primary.material.transparent = true;
    primary.material.opacity = 0.9;
  }

  const blob = new THREE.Mesh(new THREE.CircleGeometry(def.radius, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02;
  group.add(blob);

  group.position.set(x, 0, z);
  scene.add(group);

  const e = {
    type, def, group, primary, eye, eyeMat,
    pos: new THREE.Vector3(x, 0, z),
    hp, maxHp: hp, dmg, speedMut: def.speed, speed, coins,
    radius: def.radius, alive: true, flash: 0, hitFlash: 0,
    angle: Math.random() * Math.PI * 2,
    attackCd: 0.5 + Math.random() * 0.5,
    shootCd: (Math.random() * 0.7 * def.shootRate || 2000),
    addCd: 2000,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    strafeT: Math.random() * 2,
    life: def.life ?? Infinity,
    scalePulse: 1,
    slowedUntil: 0,
    shake: 0,
  };
  if (def.shape === 'boss') {
    e.scalePulse = 1 + Math.random() * 0.2;
    e.hp = e.maxHp;
  }
  return e;
}

function circleHits(map, x, z, r) {
  const pts = [[x - r, z - r], [x + r, z - r], [x - r, z + r], [x + r, z + r], [x, z]];
  for (const [px, pz] of pts) if (map.solid(px, pz)) return true;
  return false;
}

function slowFactor(e, now) {
  if (e.slowedUntil > now) return 0.22;
  return 1;
}

// Updates every enemy. `ctx` carries everything the AI needs.
export function updateEnemies(dt, now, ctx) {
  const { enemies, map, player, time } = ctx;
  const subDt = dt;

  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e.alive) { enemies.splice(i, 1); continue; }

    if (e.life && now - (e.spawnTime ?? now) > e.life) {
      e.alive = false;
      ctx.cleanupEnemy(e, false);
      continue;
    }

    const dx = player.pos.x - e.pos.x;
    const dz = player.pos.z - e.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nxx = dx / dist, nzz = dz / dist;
    const sp = e.speed * slowFactor(e, now);

    e.attackCd -= subDt;
    e.shootCd -= subDt;
    e.strafeT -= subDt;

    let mvx = 0, mvz = 0;
    const def = e.def;

    if (dist > def.melee + 0.6 && (def.prefRange === undefined || def.prefRange === null)) {
      mvx = nxx * sp; mvz = nzz * sp;
    } else if (def.prefRange !== undefined) {
      // ranged: keep preferred range
      if (dist > def.prefRange + 2) { mvx = nxx * sp; mvz = nzz * sp; }
      else if (dist < def.prefRange - 3) { mvx = -nxx * sp * 0.7; mvz = -nzz * sp * 0.7; }
      else {
        if (e.strafeT <= 0) { e.strafeT = 1.2 + Math.random() * 1.5; e.strafeDir *= -1; }
        mvx = -nzz * sp * 0.85 * e.strafeDir;
        mvz = nxx * sp * 0.85 * e.strafeDir;
      }
    }

    // separation from other enemies
    for (const o of enemies) {
      if (o === e) continue;
      const sx = e.pos.x - o.pos.x, sz = e.pos.z - o.pos.z;
      const sd = Math.hypot(sx, sz);
      const min = e.radius + o.radius + 0.1;
      if (sd < min && sd > 0.001) {
        const push = (min - sd) * 0.6;
        mvx += (sx / sd) * push * 12;
        mvz += (sz / sd) * push * 12;
      }
    }

    // apply movement with collision
    let nx = e.pos.x + mvx * dt;
    if (!circleHits(map, nx, e.pos.z, e.radius)) e.pos.x = nx;
    let nz = e.pos.z + mvz * dt;
    if (!circleHits(map, e.pos.x, nz, e.radius)) e.pos.z = nz;

    // unwall: if fully blocked, drift sideways randomly
    if (circleHits(map, e.pos.x + Math.cos(e.angle) * 0.5, e.pos.z + Math.sin(e.angle) * 0.5, e.radius) &&
        circleHits(map, e.pos.x - Math.cos(e.angle) * 0.5, e.pos.z - Math.sin(e.angle) * 0.5, e.radius)) {
      e.pos.x += Math.cos(e.angle + Math.PI / 2) * sp * dt * 0.6;
      e.pos.z += Math.sin(e.angle + Math.PI / 2) * sp * dt * 0.6;
      e.pos.x -= Math.cos(e.angle - Math.PI / 2) * sp * dt * 0.3;
      e.pos.z -= Math.sin(e.angle - Math.PI / 2) * sp * dt * 0.3;
    }

    e.angle = Math.atan2(dx, dz);
    e.group.position.set(e.pos.x, 0, e.pos.z);
    e.group.rotation.y = e.angle;

    if (e.def.shape === 'boss') {
      e.group.rotation.z = Math.sin(time * 1.5) * 0.06;
      e.group.rotation.x = Math.sin(time * 1.5 + 1) * 0.04;
    }

    // melee attack
    if (e.attackCd <= 0 && dist < def.melee + player.radius + 0.2) {
      e.attackCd = 0.8 + Math.random() * 0.4;
      ctx.playerTakeDamage(e.dmg, { x: nxx, z: nzz }, e);
    }
    // ranged attack
    if (def.shootRate && e.shootCd <= 0 && dist < 40 && dist > 3) {
      e.shootCd = def.shootRate * (0.8 + Math.random() * 0.5);
      const shots = e.type === 'boss' ? 3 : 1;
      for (let s = 0; s < shots; s++) {
        const off = s === 0 ? 0 : (s === 1 ? 0.12 : -0.12);
        ctx.fireEnemyShot(
          e.pos.x + nxx * 1.4 + (s === 1 ? -nzz : 0) * 0.6,
          e.pos.z + nzz * 1.4 - (s === 1 ? 0 : 0) * (s === 2 ? 1 : 0),
          { x: Math.cos(Math.atan2(dx, dz) + off), z: Math.sin(Math.atan2(dx, dz) + off) },
          def.projSpeed,
          Math.round(e.dmg * 0.7),
          e.def.color
        );
      }
      ctx.sfx ? ctx.sfx.enemyHit(0.2) : null;
    }
    // boss adds
    if (e.type === 'boss') {
      e.addCd -= subDt;
      if (e.addCd <= 0) {
        e.addCd = def.addRate * (0.8 + Math.random() * 0.5);
        const aliveAdds = enemies.filter(en => en.type === 'chaser' && en !== e).length;
        if (aliveAdds < def.addCap) {
          const ang = Math.random() * Math.PI * 2;
          ctx.addEnemy('chaser', e.pos.x + Math.cos(ang) * 3, e.pos.z + Math.sin(ang) * 3);
        }
      }
    }

    // boss hp bar pulse & flash handling
    if (e.hitFlash > 0) {
      e.hitFlash -= dt;
      const m = e.primary.material;
      if (Array.isArray(m)) m.forEach(x => x.emissive && x.emissive.setHex(0xffffff) && (x.emissiveIntensity = 0.9));
      else if (m.emissive) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 0.9; }
    } else {
      const m = e.primary.material;
      if (Array.isArray(m)) m.forEach(x => x.emissive && (x.emissiveIntensity = 0));
      else if (m.emissive) { m.emissive.setHex(0x000000); m.emissiveIntensity = 0; }
    }
  }

  // cull far / y-bounds just in case (paranoia, mostly not needed)
}

export function damageEnemy(e, amount, knockDir, ctx) {
  if (!e.alive) return false;
  e.hp -= amount;
  e.hitFlash = 0.1;
  if (knockDir) {
    e.pos.x += knockDir.x * 0.4;
    e.pos.z += knockDir.z * 0.4;
  }
  if (e.hp <= 0) {
    e.alive = false;
    return true;
  }
  return false;
}

export function explodeEnemy(e, ctx) {
  ctx.particles.spawnBurst(e.pos.x, 0.8, e.pos.z, e.def.color, { count: e.type === 'boss' ? 60 : e.type === 'brute' ? 26 : 16, speed: e.type === 'boss' ? 12 : 7, life: 0.6, size: 0.4 });
  ctx.particles.spawnRing(e.pos.x, e.pos.z, { radius: 0.5, speed: e.type === 'boss' ? 26 : 16, life: 0.4, color: e.def.color });
  ctx.sfx && ctx.sfx.enemyDeath(e.type === 'boss' || e.type === 'brute');
}

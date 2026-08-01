import * as THREE from 'three';

const tracerGeo = new THREE.BoxGeometry(0.12, 0.12, 1);
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const eProjGeo = new THREE.SphereGeometry(0.22, 10, 8);
let eProjMat = null;
const missileGeo = new THREE.ConeGeometry(0.24, 0.7, 8);
let missileMat = null;

function bulletColor(hex) {
  const c = new THREE.Color(hex);
  // stick a base mat clone so tracers can individually tint
  return tracerMat.clone();
}

// ---------------------------------------------------------------------------
// Player tracer round
// ---------------------------------------------------------------------------
export function spawnTracer(scene, origin, angle, speed, range, color, damage) {
  const mat = bulletColor(color);
  const mesh = new THREE.Mesh(tracerGeo, mat);
  mesh.rotation.x = Math.PI / 2;
  mesh.rotation.y = -Math.PI / 2;
  mesh.rotation.z = 0;
  mesh.position.copy(origin);
  scene.add(mesh);
  const dir = { x: Math.sin(angle), z: Math.cos(angle) };
  return {
    kind: 'tracer', owner: 'player', mesh, mat,
    pos: origin.clone(),
    dir,
    speed, range, traveled: 0,
    color, damage,
    active: true,
  };
}

// ---------------------------------------------------------------------------
// Homing missile (from the missile-barrage ability)
// ---------------------------------------------------------------------------
export function spawnMissile(scene, origin, target, color = 0xff9a3d) {
  if (!missileMat) missileMat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
  const mesh = new THREE.Mesh(missileGeo, missileMat);
  const mat = missileMat;
  mesh.position.copy(origin);
  scene.add(mesh);
  // muzzle smoke
  return {
    kind: 'missile', owner: 'player', mesh,
    pos: origin.clone(),
    target, targetId: target && target.id,
    speed: 24, turn: 5.5, life: 4, traveled: 0,
    color,
    active: true,
    mat,
  };
}

// ---------------------------------------------------------------------------
// Enemy projectile
// ---------------------------------------------------------------------------
export function spawnEnemyShot(scene, x, z, dir, speed, dmg, color) {
  if (!eProjMat) eProjMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 1, blending: THREE.AdditiveBlending });
  const mat = eProjMat.clone();
  mat.color.setHex(color);
  const mesh = new THREE.Mesh(eProjGeo, mat);
  mesh.position.set(x, 0.8, z);
  scene.add(mesh);
  return {
    kind: 'eproj', owner: 'enemy', mesh, mat,
    pos: new THREE.Vector3(x, 0.8, z),
    dir, speed, dmg, life: 8,
    active: true,
  };
}

function explodeMissile(ctx, b, hitX, hitZ) {
  const radius = 4.2;
  const boom = ctx.particles.spawnBurst(hitX, 1, hitZ, b.color, { count: 34, speed: 11, life: 0.5, size: 0.5 });
  ctx.particles.spawnRing(hitX, hitZ, { radius: 1, speed: 24, life: 0.45, color: b.color });
  ctx.sfx && ctx.sfx.explosion();
  for (const e of ctx.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.pos.x - hitX, e.pos.z - hitZ);
    if (d < radius + e.radius) {
      const fall = 1 - d / (radius + e.radius);
      const dmg = Math.round(b.damage * (0.5 + fall * 0.5));
      const nx = e.pos.x - hitX, nz = e.pos.z - hitZ;
      const nl = Math.hypot(nx, nz) || 1;
      damageEnemyWrap(e, dmg, { x: (nx / nl) * 1.5, z: (nz / nl) * 1.5 }, ctx);
    }
  }
}

import { damageEnemy } from './Enemies.js';
function damageEnemyWrap(e, dmg, knock, ctx) {
  if (damageEnemy(e, dmg, knock, ctx)) {
    ctx.handleKill(e);
  } else {
    ctx.particles.spawnImpact(e.pos.x, e.pos.y + 0.6, e.pos.z, e.def.color);
  }
}

export function updateBullets(dt, ctx) {
  const { bullets, enemies, map, player, particles, sfx } = ctx;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    if (!b.active) { removeBullet(b, ctx); bullets.splice(i, 1); continue; }

    if (b.kind === 'tracer') {
      b.traveled += b.speed * dt;
      if (b.traveled >= b.range) { b.active = false; continue; }
      b.pos.x += b.dir.x * b.speed * dt;
      b.pos.z += b.dir.z * b.speed * dt;
      b.mesh.position.copy(b.pos);

      if (map.solid(b.pos.x, b.pos.z)) {
        particles.spawnImpact(b.pos.x, 0.7, b.pos.z, 0xffffff);
        b.active = false; continue;
      }
      // hit enemy?
      for (const e of enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
        if (d < e.radius + 0.2) {
          if (damageEnemyWrapTrigger(b, e, ctx)) { /* handled */ }
          if (!b.active) break;
        }
      }
    } else if (b.kind === 'missile') {
      b.life -= dt;
      b.traveled += b.speed * dt;
      let target = null;
      if (b.targetId) {
        target = enemies.find(e => e.id === b.targetId && e.alive);
      }
      if (!target) {
        // retarget nearest
        let best = null, bd = 1e9;
        for (const e of enemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
          if (d < bd) { bd = d; best = e; }
        }
        target = best;
        if (target) { b.targetId = target.id; }
      }
      let wantAngle = Math.atan2(target.pos.x - b.pos.x, target.pos.z - b.pos.z);
      let curAngle = b.mesh.rotation.y;
      // lerp angle
      let diff = wantAngle - curAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      curAngle += diff * Math.min(1, b.turn * dt);
      b.mesh.rotation.y = curAngle;
      b.pos.x += Math.sin(curAngle) * b.speed * dt;
      b.pos.z += Math.cos(curAngle) * b.speed * dt;
      b.mesh.position.copy(b.pos);
      // trail
      if (Math.random() < 0.8) {
        particles.spawnDirected(b.pos.x - Math.sin(curAngle) * 0.3, 0.5, b.pos.z - Math.cos(curAngle) * 0.3, b.color, { vx: 0, vy: 0.2, vz: 0, life: 0.25, size: 0.4 });
      }
      const hitDist = target ? Math.hypot(target.pos.x - b.pos.x, target.pos.z - b.pos.z) : 1e9;
      if (hitDist < target.radius + 0.4 || b.life <= 0 || map.solid(b.pos.x, b.pos.z)) {
        explodeMissile(ctx, b, b.pos.x, b.pos.z);
        b.active = false;
        continue;
      }
    } else if (b.kind === 'eproj') {
      b.life -= dt;
      b.pos.x += b.dir.x * b.speed * dt;
      b.pos.z += b.dir.z * b.speed * dt;
      b.mesh.position.copy(b.pos);
      if (b.life <= 0 || map.solid(b.pos.x, b.pos.z) || Math.hypot(b.pos.x, b.pos.z) > 80) {
        particles.spawnImpact(b.pos.x, b.pos.y, b.pos.z, b.mat.color ? b.mat.color.getHex() : 0xff4d6d);
        b.active = false; continue;
      }
      const d = Math.hypot(player.pos.x - b.pos.x, player.pos.z - b.pos.z);
      if (d < player.radius + 0.3) {
        ctx.playerTakeDamage(b.dmg, b.dir, b);
        particles.spawnBurst(b.pos.x, 0.8, b.pos.z, 0xff4d6d, { count: 8, speed: 5, life: 0.35 });
        b.active = false; continue;
      }
    }
  }
}

function damageEnemyWrapTrigger(b, e, ctx) {
  const mul = ctx.damageMult;
  const dmg = Math.round(b.damage * mul);
  const dir = b.dir || { x: 0, z: 0 };
  const killed = damageEnemy(e, dmg, { x: dir.x * 0.3, z: dir.z * 0.3 }, ctx);
  ctx.particles.spawnImpact(b.pos.x, e.pos.y + 0.5, b.pos.z, e.def.color);
  ctx.particles.spawnFloatText(b.pos.x, e.pos.y + 1.2, b.pos.z, String(dmg), e.def.color, 0.8);
  ctx.sfx && ctx.sfx.enemyHit(0.5);
  if (killed) ctx.handleKill(e);
  b.active = false;
  return true;
}

function removeBullet(b, ctx) {
  if (b.mesh && b.mesh.parent) b.mesh.parent.remove(b.mesh);
  if (b.mat) b.mat.dispose();
  b.mesh = null;
}

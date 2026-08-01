import * as THREE from 'three';

const coinGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.07, 24);
const coinMat = new THREE.MeshStandardMaterial({ color: 0xe9b93b, metalness: 0.85, roughness: 0.28, emissive: 0x8a6216, emissiveIntensity: 0.5 });
const coreGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.09, 24);
const coreMat = new THREE.MeshStandardMaterial({ color: 0xd8b4ff, metalness: 0.75, roughness: 0.22, emissive: 0x7a2fe0, emissiveIntensity: 0.8 });
const emblemGeo = new THREE.TorusGeometry(0.18, 0.035, 8, 20);
const emblemMat = new THREE.MeshBasicMaterial({ color: 0xffe684, transparent: true, opacity: 0.9 });
const blobGeo = new THREE.CircleGeometry(0.42, 20);
const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 });

export function spawnCoin(scene, x, z, value, isCore = false) {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(isCore ? coreGeo : coinGeo, isCore ? coreMat : coinMat);
  disc.rotation.x = Math.PI / 2;
  const emblem = new THREE.Mesh(emblemGeo, emblemMat);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.y = 0.045;
  const emblem2 = emblem.clone();
  emblem2.rotation.z = Math.PI / 3;
  emblem.add(emblem2);
  const blob = new THREE.Mesh(blobGeo, blobMat);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = -0.02;
  group.add(disc, emblem, blob);
  const baseY = 0.55 + Math.random() * 0.15;
  group.position.set(x, baseY, z);
  scene.add(group);
  return {
    kind: 'coin', group, value, isCore,
    x, y: baseY, z,
    baseY, phase: Math.random() * Math.PI * 2,
    alive: true, toPlayer: false,
  };
}

export function updatePickups(dt, ctx) {
  const { pickups, player, particles, sfx } = ctx;
  const magnet = ctx.magnetRadius;
  const t = performance.now() * 0.001;
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i];
    if (!p.alive) { removeCoin(ctx, p); pickups.splice(i, 1); continue; }
    const dx = player.pos.x - p.x;
    const dz = player.pos.z - p.z;
    const dist = Math.hypot(dx, dz);

    // hover around baseY — set, never accumulate upward
    p.y = p.baseY + Math.sin(t * 2.4 + p.phase) * 0.1;

    if (dist < magnet) p.toPlayer = true;
    if (p.toPlayer) {
      const sp = 8 + (1 - Math.min(1, dist / magnet)) * 16;
      const nl = dist || 1;
      p.x += (dx / nl) * sp * dt;
      p.z += (dz / nl) * sp * dt;
      // rise toward the player's body height while flying in
      p.y += (1.05 - p.y) * Math.min(1, dt * 7);
      p.group.position.y = p.y;
    }
    p.group.position.x = p.x;
    p.group.position.z = p.z;
    p.group.rotation.y += dt * (p.toPlayer ? 12 : 4);
    const spin = (p.toPlayer ? 0.5 : 0.2) * dt;
    p.group.rotation.z = Math.sin(t * 2 + p.phase) * 0.12;
    void spin;

    if (dist < player.radius + 0.65) {
      ctx.collectCoin(p);
      p.alive = false;
      pickups.splice(i, 1);
    }
  }
}

function removeCoin(ctx, p) {
  if (p.group && p.group.parent) {
    p.group.parent.remove(p.group);
  }
  void ctx;
}

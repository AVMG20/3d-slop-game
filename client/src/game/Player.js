import * as THREE from 'three';

// Stylised hero rig: a little mech-frame with thruster glow, a headlight and a
// shoulder accent whose colour matches your currently equipped weapon.
export class Player {
  constructor(scene, weaponColor) {
    this.radius = 0.55;
    this.pos = new THREE.Vector3(0, 0, 0);
    this.angle = 0;
    this.vel = new THREE.Vector3();
    this.moving = false;
    this.invuln = 0;
    this.flash = 0;

    const group = new THREE.Group();
    this.root = group;

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3d9eff, roughness: 0.35, metalness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1f3a, roughness: 0.5, metalness: 0.5 });
    const glowMat = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(weaponColor) });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.55, 6, 14), bodyMat);
    torso.position.y = 0.85;
    torso.rotation.x = Math.PI / 2;
    group.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), darkMat);
    head.position.y = 1.42;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), glowMat());
    visor.position.set(0, 1.46, 0.16);
    group.add(visor);

    // gun
    this.gun = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.75), darkMat);
    barrel.position.set(0, 1.0, 0.55);
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.1), glowMat());
    muzzle.position.set(0, 1.0, 0.98);
    this.gun.add(barrel, muzzle);
    group.add(this.gun);

    // shoulder thruster glow
    this.thrusterL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glowMat());
    this.thrusterL.position.set(-0.42, 0.95, -0.25);
    this.thrusterR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glowMat());
    this.thrusterR.position.set(0.42, 0.95, -0.25);
    group.add(this.thrusterL, this.thrusterR);

    // soft shadow blob
    const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 });
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.02;
    group.add(blob);

    // gun muzzle point (world) helper
    this.muzzleWorld = new THREE.Object3D();
    this.gun.add(this.muzzleWorld);
    this.muzzleWorld.position.set(0, 0, 1.05);

    // muzzle flash light
    this.flashLight = new THREE.PointLight(new THREE.Color(weaponColor), 0, 14, 2);
    this.flashLight.position.set(0, 1, 1.3);
    group.add(this.flashLight);

    scene.add(group);
  }

  setPosition(x, z) {
    this.pos.set(x, 0, z);
  }

  getMuzzleWorld() {
    this.muzzleWorld.getWorldPosition(new THREE.Vector3());
    return new THREE.Vector3(this.muzzleWorld.x, this.muzzleWorld.y, this.muzzleWorld.z);
  }

  // Deterministic muzzle position from pos + facing — no matrix-update required.
  getMuzzle() {
    return {
      x: this.pos.x + Math.sin(this.angle) * 1.15,
      y: 0.9,
      z: this.pos.z + Math.cos(this.angle) * 1.15,
    };
  }

  update(dt, input, aimPoint, map, stats, camera) {
    // Camera-relative movement: W always steps "up" the screen, D "right",
    // regardless of the fixed isometric camera angle.
    let fw = { x: 0, z: -1 };
    if (camera) {
      fw = stats.camForward || fw;
    } else {
      fw = { x: 0, z: -1 };
    }
    const right = { x: -fw.z, z: fw.x };
    let dx = 0, dz = 0;
    if (input.w) { dx += fw.x; dz += fw.z; }
    if (input.s) { dx -= fw.x; dz -= fw.z; }
    if (input.d) { dx += right.x; dz += right.z; }
    if (input.a) { dx -= right.x; dz -= right.z; }
    const len = Math.hypot(dx, dz);
    this.moving = len > 0;
    if (len > 0) { dx /= len; dz /= len; }

    const speed = stats.moveSpeed;
    this.vel.x = dx * speed;
    this.vel.z = dz * speed;

    // resolve axis-separated collision
    const nx = this.pos.x + this.vel.x * dt;
    if (!this._circleHits(map, nx, this.pos.z)) this.pos.x = nx;
    const nz = this.pos.z + this.vel.z * dt;
    if (!this._circleHits(map, this.pos.x, nz)) this.pos.z = nz;

    // aim
    this.angle = Math.atan2(aimPoint.x - this.pos.x, aimPoint.z - this.pos.z);
    this.root.rotation.y = this.angle;

    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 60);
    if (this.flashLight.intensity < 0.01) this.flashLight.intensity = 0;

    if (this.invuln > 0) {
      this.invuln -= dt;
      this.root.visible = Math.sin(this.invuln * 40) > -0.4;
    } else if (!this.root.visible) {
      this.root.visible = true;
    }

    // hop when moving
    if (this.moving) {
      this.root.position.y = Math.abs(Math.sin(performance.now() * 0.014)) * 0.12;
    } else {
      this.root.position.y = 0;
    }
  }

  _circleHits(map, x, z) {
    const g = map.g;
    const r = this.radius;
    const pts = [
      [x - r, z - r], [x + r, z - r], [x - r, z + r], [x + r, z + r], [x, z],
    ];
    for (const [px, pz] of pts) {
      if (map.solid(px, pz)) return true;
    }
    return false;
  }

  flashMuzzle(color) {
    this.flashLight.color.set(color);
    this.flashLight.intensity = 6;
  }

  setWeaponColor(hex) {
    const col = new THREE.Color(hex);
    const set = (m) => { if (m && m.color) m.color.copy(col); };
    this.flashLight.color.copy(col);
  }
}

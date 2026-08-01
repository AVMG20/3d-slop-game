import * as THREE from 'three';
import { makeGlowTexture, makeRingTexture, makeCircleTexture } from './textures.js';

const VERT = `
  attribute float size;
  attribute vec4 color;
  varying vec4 vColor;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (180.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = `
  uniform sampler2D uTex;
  varying vec4 vColor;
  void main() {
    vec4 col = texture2D(uTex, gl_PointCoord) * vColor;
    gl_FragColor = col;
  }
`;

export class Particles {
  constructor(scene, capacity = 1800) {
    this.capacity = capacity;
    this.texture = makeGlowTexture();
    this.ringTexture = makeRingTexture();
    this.circleTexture = makeCircleTexture();

    this.posArr = new Float32Array(capacity * 3);
    this.colArr = new Float32Array(capacity * 4);
    this.sizeArr = new Float32Array(capacity);
    this.pool = [];
    for (let i = 0; i < capacity; i++) this.pool.push({ active: false, life: 0, maxLife: 1 });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colArr, 4));
    geo.setAttribute('size', new THREE.BufferAttribute(this.sizeArr, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: this.texture } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);

    // expanding rings
    this.rings = [];

    // floating damage text
    this.floaters = [];
    this.floaterPool = [];
    for (let i = 0; i < 40; i++) {
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 64;
      this.floaterPool.push({ cv, ctx: cv.getContext('2d'), sprite: null, life: 0, maxLife: 1, used: false });
    }
    this.floaterRoot = new THREE.Group();
    scene.add(this.floaterRoot);
  }

  spawn(p) {
    let slot = null;
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) { slot = i; break; }
    }
    if (slot === null) return;
    const s = this.pool[slot];
    s.active = true;
    s.x = p.x; s.y = p.y; s.z = p.z;
    s.vx = p.vx || 0; s.vy = p.vy || 0; s.vz = p.vz || 0;
    s.life = 0;
    s.maxLife = p.life ?? 0.5;
    s.size = p.size ?? 0.5;
    s.gravity = p.gravity ?? 0;
    s.drag = p.drag ?? 0;
    const col = new THREE.Color(p.color ?? 0xffffff);
    s.r = col.r; s.g = col.g; s.b = col.b;
  }

  spawnBurst(x, y, z, color, { count = 10, speed = 6, life = 0.5, size = 0.3, gravity = 0, spread = 1, up = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      const vx = Math.cos(a) * r;
      const vz = Math.sin(a) * r;
      const vy = (Math.random() - 0.5) * speed * 0.6 + up;
      this.spawn({
        x: x + (Math.random() - 0.5) * spread,
        y: y + Math.random() * spread * 0.3,
        z: z + (Math.random() - 0.5) * spread,
        vx, vy, vz,
        life: life * (0.6 + Math.random() * 0.8),
        size: size * (0.6 + Math.random() * 0.7),
        color, gravity, drag: 1.5,
      });
    }
  }

  spawnDirected(x, y, z, color, { vx = 0, vy = 0, vz = 0, life = 0.3, size = 0.5, gravity = 0 } = {}) {
    this.spawn({ x, y, z, vx, vy, vz, life, size, color, gravity, drag: 0.5 });
  }

  spawnRing(x, y, z, { radius = 1, speed = 14, life = 0.5, color = 0xffffff } = {}) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 2),
      new THREE.MeshBasicMaterial({
        map: this.ringTexture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        color: new THREE.Color(color), side: THREE.DoubleSide,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.15, z);
    this.floaterRoot.add(mesh);
    this.rings.push({ mesh, radius, speed, life, maxLife: life });
  }

  spawnImpact(x, y, z, color) {
    this.spawnBurst(x, y, z, color, { count: 6, speed: 4, life: 0.3, size: 0.25 });
  }

  spawnCoinSparkle(x, y, z) {
    this.spawnBurst(x, y, z, 0xffd24a, { count: 4, speed: 2.5, life: 0.3, size: 0.2 });
  }

  spawnFloatText(x, y, z, text, color = 0xffffff, scale = 1) {
    let f = null;
    for (let i = 0; i < this.floaterPool.length; i++) {
      if (!this.floaterPool[i].used) { f = this.floaterPool[i]; break; }
    }
    if (!f) return;
    f.used = true;
    f.life = 0;
    f.maxLife = 0.8;
    const ctx = f.ctx;
    ctx.clearRect(0, 0, 128, 64);
    ctx.font = 'bold 26px Rajdhani, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = `#${new THREE.Color(color).getHexString()}`;
    ctx.shadowBlur = 10;
    ctx.fillStyle = `#${new THREE.Color(color).getHexString()}`;
    ctx.fillText(text, 64, 32);
    if (!f.sprite) {
      const tex = new THREE.CanvasTexture(f.cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const smat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
      f.sprite = new THREE.Sprite(smat);
      this.floaterRoot.add(f.sprite);
    } else {
      f.sprite.material.map.needsUpdate = true;
    }
    f.sprite.position.set(x, y, z);
    f.sprite.scale.set(1.4 * scale, 0.7 * scale, 1);
    if (f.sprite.material) f.sprite.material.opacity = 1;
  }

  update(dt) {
    const arr = this.posArr, col = this.colArr, siz = this.sizeArr;
    for (let i = 0; i < this.pool.length; i++) {
      const s = this.pool[i];
      if (s.active) {
        s.life += dt;
        if (s.life >= s.maxLife) { s.active = false; }
        else {
          s.vy -= s.gravity * dt;
          if (s.drag) {
            const d = Math.max(0, 1 - s.drag * dt);
            s.vx *= d; s.vy *= d; s.vz *= d;
          }
          s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        }
        const t = s.active ? s.life / s.maxLife : 1;
        const a = s.active ? (1 - t) : 0;
        arr[i * 3] = s.x; arr[i * 3 + 1] = s.y; arr[i * 3 + 2] = s.z;
        col[i * 4] = s.r; col[i * 4 + 1] = s.g; col[i * 4 + 2] = s.b; col[i * 4 + 3] = a;
        siz[i] = s.active ? s.size : 0;
      } else {
        col[i * 4 + 3] = 0; siz[i] = 0;
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    this.points.geometry.attributes.size.needsUpdate = true;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      const k = r.life / r.maxLife;
      r.mesh.scale.set(1 + k * r.speed * r.maxLife / r.radius, 1 + k * r.speed * r.maxLife / r.radius, 1);
      r.mesh.material.opacity = Math.max(0, 1 - k);
      if (r.life >= r.maxLife) {
        this.rings.splice(i, 1);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        this.floaterRoot.remove(r.mesh);
      }
    }

    for (let i = this.floaterPool.length - 1; i >= 0; i--) {
      const f = this.floaterPool[i];
      if (f.used) {
        f.life += dt;
        if (f.life >= f.maxLife) {
          f.used = false;
          if (f.sprite) f.sprite.visible = false;
        } else {
          if (!f.sprite.visible) f.sprite.visible = true;
          f.sprite.position.y += dt * 1.8;
          f.sprite.material.opacity = Math.max(0, 1 - f.life / f.maxLife);
        }
      }
    }
  }
}

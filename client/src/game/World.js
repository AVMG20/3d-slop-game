import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TILE, generateFloor } from './MapGen.js';

const c = (v) => v / 255;

// ---------------------------------------------------------------------------
// Environment builder. Owns scene, camera, lights, floor/walls/decor meshes,
// bloom post-processing and a dusty particle field. Called once at boot and
// rebuilt whenever the pilot descends a floor.
// ---------------------------------------------------------------------------
export class World {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.style.cursor = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 400);

    // post-processing
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.7, 0.55, 0.15);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this._projV = new THREE.Vector3();

    this.builder = null; // per-floor mesh holder
    this.map = null;

    this._buildLights();
    this._buildDust();

    window.addEventListener('resize', () => this._onResize());
  }

  _buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a1a40, 0.95));
    this.dir = new THREE.DirectionalLight(0xffffff, 1.05);
    this.dir.castShadow = true;
    this.dir.shadow.mapSize.set(2048, 2048);
    this.dir.shadow.camera.near = 1;
    this.dir.shadow.camera.far = 160;
    this.dir.shadow.camera.left = -60;
    this.dir.shadow.camera.right = 60;
    this.dir.shadow.camera.top = 60;
    this.dir.shadow.camera.bottom = -60;
    this.scene.add(this.dir);
    this.dir.target.position.set(0, 0, 0);
    this.scene.add(this.dir.target);

    // warm fill from the opposite side so nothing falls into black
    this.fill = new THREE.DirectionalLight(0x8fb8ff, 0.45);
    this.fill.position.set(-20, 14, 14);
    this.scene.add(this.fill);

    this.playerLight = new THREE.PointLight(0xffe0b0, 40, 34, 2);
    this.playerLight.position.set(0, 4, 0);
    this.scene.add(this.playerLight);
    // a cyan accent light at portal
    this.portalLight = new THREE.PointLight(0x22e5ff, 40, 25, 2);
    this.portalLight.penumbra = 1;
  }

  _buildDust() {
    const count = 700;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 7;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xaabbff, size: 0.06, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    this.dust = new THREE.Points(geo, mat);
    this.scene.add(this.dust);
  }

  // -------------------------------------------------------------------------
  setThemeFromMap(map) {
    const th = map.theme;
    const floorC = new THREE.Color(c(th.floor.r), c(th.floor.g), c(th.floor.b));
    const fogC = new THREE.Color(c(th.fog.r), c(th.fog.g), c(th.fog.b));
    this.scene.background = fogC;
    this.scene.fog = new THREE.Fog(fogC, 30, 92);
    this.dir.color.set(0xfff4e6);
    this.dir.intensity = 0.85 + Math.min(0.5, map.floor * 0.03);
    const hemi = this.scene.children.find(o => o.isHemisphereLight);
    if (hemi) hemi.intensity = 0.75 + th.amb.r * 0.5;
    this.bloom.strength = Math.min(1.15, 0.5 + map.floor * 0.05);
    this.bloom.radius = 0.55;
  }

  // Rebuild all floor geometry. Call before adding actors.
  rebuild(map) {
    this.map = map;
    if (this.builder) {
      this.scene.remove(this.builder);
      this.builder.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); }
      });
    }
    const root = new THREE.Group();
    root.name = 'builder';
    this.builder = root;
    this.scene.add(root);

    const g = map.g;
    const size = g * TILE;
    const th = map.theme;

    // ---- floor texture (neon grid) ----
    const px = 8;
    const cnv = document.createElement('canvas');
    cnv.width = cnv.height = g * px;
    const ctx = cnv.getContext('2d');
    const floorCol = `rgb(${Math.floor(th.floor.r)},${Math.floor(th.floor.g)},${Math.floor(th.floor.b)})`;
    const wallCol = `rgb(${Math.floor(th.wall.r * 0.5)},${Math.floor(th.wall.g * 0.5)},${Math.floor(th.wall.b * 0.5)})`;
    const trackCol = `rgb(${Math.floor(th.track.r * 255)},${Math.floor(th.track.g * 255)},${Math.floor(th.track.b * 255)})`;
    ctx.fillStyle = wallCol;
    ctx.fillRect(0, 0, cnv.width, cnv.height);
    for (let y = 0; y < g; y++) {
      for (let x = 0; x < g; x++) {
        const idx = y * g + x;
        if (map.cells[idx] === 1) {
          const v = 1 + (Math.random() - 0.5) * 0.12;
          const rr = Math.min(255, Math.floor(th.floor.r * 255 * v));
          const gg2 = Math.min(255, Math.floor(th.floor.g * 255 * v));
          const bb = Math.min(255, Math.floor(th.floor.b * 255 * v));
          ctx.fillStyle = `rgb(${rr},${gg2},${bb})`;
          ctx.fillRect(x * px, y * px, px, px);
        }
      }
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = trackCol;
    ctx.shadowColor = trackCol;
    ctx.shadowBlur = 0;
    for (let y = 0; y < g + 1; y++) {
      ctx.beginPath(); ctx.moveTo(0, y * px); ctx.lineTo(cnv.width, y * px); ctx.stroke();
    }
    for (let x = 0; x < g + 1; x++) {
      ctx.beginPath(); ctx.moveTo(x * px, 0); ctx.lineTo(x * px, cnv.height); ctx.stroke();
    }
    const floorTex = new THREE.CanvasTexture(cnv);
    floorTex.magFilter = THREE.NearestFilter;
    floorTex.minFilter = THREE.NearestFilter;
    floorTex.colorSpace = THREE.SRGBColorSpace;
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9, metalness: 0.1 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    root.add(floorMesh);

    // ---- walls (instanced) + neon wall caps ----
    const wallGeo = new THREE.BoxGeometry(TILE, 2.6, TILE);
    const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.2, vertexColors: true });
    const wallList = [];
    for (let y = 0; y < g; y++) {
      for (let x = 0; x < g; x++) {
        if (map.cells[y * g + x] === 0) wallList.push({ x, y });
      }
    }
    const wallI = new THREE.InstancedMesh(wallGeo, wallMat, wallList.length);
    const wallColor = new THREE.Color(c(th.wall.r), c(th.wall.g), c(th.wall.b));
    const tmp = new THREE.Object3D();
    wallList.forEach((cell, i) => {
      const wx = (cell.x - g / 2 + 0.5) * TILE;
      const wz = (cell.y - g / 2 + 0.5) * TILE;
      tmp.position.set(wx, 1.3, wz);
      tmp.updateMatrix();
      wallI.setMatrixAt(i, tmp.matrix);
      wallI.setColorAt(i, wallColor.clone().multiplyScalar(0.7 + Math.random() * 0.5));
      if (Math.random() < 0.03) { /* rune walls */ }
    });
    wallI.instanceMatrix.needsUpdate = true;
    wallI.castShadow = true;
    wallI.receiveShadow = true;
    root.add(wallI);

    const capI = new THREE.InstancedMesh(
      new THREE.BoxGeometry(TILE * 0.96, 0.1, TILE * 0.96),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.track.r), c(th.track.g), c(th.track.b)) }),
      wallList.length
    );
    wallList.forEach((cell, i) => {
      const wx = (cell.x - g / 2 + 0.5) * TILE;
      const wz = (cell.y - g / 2 + 0.5) * TILE;
      tmp.position.set(wx, 2.62, wz);
      tmp.rotation.set(0, 0, 0);
      tmp.updateMatrix();
      capI.setMatrixAt(i, tmp.matrix);
    });
    capI.instanceMatrix.needsUpdate = true;
    root.add(capI);

    // ---- ceiling ----
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.floor.r * 0.6), c(th.floor.g * 0.6), c(th.floor.b * 0.6)), transparent: true, opacity: 0.6, side: THREE.DoubleSide })
    );
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 7;
    root.add(ceil);

    // ---- decorations ----
    const crateColor = new THREE.Color(0x2a2136);
    map.decor.forEach((d) => {
      if (d.type === 'crate') {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(d.r * 1.9, d.h, d.r * 1.9),
          new THREE.MeshStandardMaterial({ color: crateColor, roughness: 0.7, metalness: 0.3 })
        );
        const band = new THREE.Mesh(
          new THREE.BoxGeometry(d.r * 1.9 + 0.02, 0.06, d.r * 1.9 + 0.02),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.glow.r), c(th.glow.g), c(th.glow.b)) })
        );
        band.position.y = d.h * 0.7;
        m.add(band);
        m.position.set(d.x, d.h / 2, d.z);
        m.rotation.y = Math.random() * Math.PI;
        m.castShadow = true;
        root.add(m);
      } else if (d.type === 'pillar') {
        const m = new THREE.Mesh(
          new THREE.CylinderGeometry(d.r, d.r * 1.25, d.h, 6),
          new THREE.MeshStandardMaterial({ color: 0x241b38, roughness: 0.6, metalness: 0.5 })
        );
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(d.r + 0.08, 0.05, 8, 24),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.glow.r), c(th.glow.g), c(th.glow.b)) })
        );
        band.rotation.x = Math.PI / 2;
        band.position.y = d.h * 0.6;
        m.add(band);
        m.position.set(d.x, d.h / 2, d.z);
        m.castShadow = true;
        root.add(m);
      } else if (d.type === 'runestone') {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(d.r * 1.4, d.h, d.r * 0.5),
          new THREE.MeshStandardMaterial({
            color: 0x0a0818, emissive: new THREE.Color(c(th.glow.r), c(th.glow.g), c(th.glow.b)),
            emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.4
          })
        );
        m.rotation.y = Math.random() * Math.PI;
        m.position.set(d.x, d.h / 2, d.z);
        root.add(m);
      } else if (d.type === 'crystal') {
        const m = new THREE.Mesh(
          new THREE.OctahedronGeometry(d.r, 0),
          new THREE.MeshStandardMaterial({
            color: 0x08061a, emissive: new THREE.Color(c(th.glow.r), c(th.glow.g), c(th.glow.b)),
            emissiveIntensity: d.ghost ? 0.5 : 1.0, roughness: 0.2, metalness: 0.3, transparent: true, opacity: 0.95
          })
        );
        m.position.set(d.x, d.h / 2, d.z);
        m.userData = { type: 'crystal', baseH: d.h / 2, phase: Math.random() * Math.PI * 2 };
        root.add(m);
      }
    });

    // ---- portal ----
    const portalGroup = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.16, 12, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.glow.r), c(th.glow.g), c(th.glow.b)) })
    );
    ring.rotation.x = Math.PI / 2;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35, 1.35, 0.2, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c(th.track.r), c(th.track.g), c(th.track.b)), transparent: true, opacity: 0.9 })
    );
    portalGroup.add(ring, core);
    portalGroup.position.set(map.portal.x, 0.1, map.portal.z);
    this.scene.add(portalGroup);
    this.portalGroup = portalGroup;
    this.portalRing = ring;
    this.portalCore = core;
    this.scene.add(this.portalLight);
    this.portalLight.position.set(map.portal.x, 2.4, map.portal.z);

    this.setThemeFromMap(map);
    return root;
  }

  setPortalActive(active) {
    this.portalActive = active;
  }

  update(dt, t, playerPos) {
    // dust drift
    if (this.dust) {
      const pos = this.dust.geometry.attributes.position;
      const arr = pos.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(t * 0.5 + i) * dt * 0.4;
        arr[i + 1] += Math.sin(t * 0.8 + i * 0.7) * dt * 0.2;
        if (arr[i] > 48) arr[i] = -48;
      }
      pos.needsUpdate = true;
      this.dust.position.set(playerPos.x, 0, playerPos.z);
    }
    // portal animation
    if (this.portalRing) {
      const pulse = 1 + Math.sin(t * 2.2 + 4) * 0.08 * (this.portalActive ? 1 : 0.4);
      this.portalRing.scale.set(pulse, pulse, 1);
      this.portalRing.rotation.z = t * 0.8;
      this.portalCore.material.opacity = (this.portalActive ? 0.95 : 0.4) + Math.sin(t * 3) * 0.1;
    }
    // bob crystals
    if (this.builder) {
      this.builder.traverse(o => {
        if (o.userData && o.userData.type === 'crystal') {
          o.position.y = o.userData.baseH + Math.sin(t * 1.4 + o.userData.phase) * 0.12;
        }
      });
    }
  }

  updateLightsToPlayer(pos) {
    this.playerLight.position.set(pos.x, 4.2, pos.z);
  }

  // project a world point to screen pixels (or null if behind the camera)
  toScreen(x, y, z) {
    this._projV.set(x, y, z).project(this.camera);
    if (this._projV.z > 1) return null;
    return {
      sx: ((this._projV.x + 1) / 2) * window.innerWidth,
      sy: ((-this._projV.y + 1) / 2) * window.innerHeight,
    };
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }
}

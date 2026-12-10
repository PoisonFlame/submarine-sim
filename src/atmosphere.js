// atmosphere.js — water fog, light shafts, particulate matter, caustics,
// bioluminescent drift, and the depth-scaled ambient colour.

import * as THREE from '../vendor/three.module.min.js';
import { makeRng } from './noise.js';

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;

    // Fog: exponential, colour shifts with depth.
    this.fogColor = new THREE.Color(0x0a3a55);
    scene.fog = new THREE.FogExp2(this.fogColor.getHex(), 0.012);
    scene.background = new THREE.Color(0x06283c);

    // Hemisphere + directional (sun from above).
    this.hemi = new THREE.HemisphereLight(0x9fd8ff, 0x02141f, 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xcfeaff, 1.1);
    this.sun.position.set(60, 400, 40);
    scene.add(this.sun);

    this.buildShafts();
    this.buildParticles();
    this.buildDrift();
    this.buildCaustics();
  }

  // Vertical light shafts near the surface: additive translucent planes.
  buildShafts() {
    this.shafts = new THREE.Group();
    const rng = makeRng(99);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbfe8ff, transparent: true, opacity: 0.05,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    for (let i = 0; i < 26; i++) {
      const w = 6 + rng() * 14;
      const h = 220 + rng() * 160;
      const geo = new THREE.PlaneGeometry(w, h);
      const m = new THREE.Mesh(geo, mat.clone());
      m.position.set((rng() - 0.5) * 700, -h / 2 + 10, (rng() - 0.5) * 700);
      m.rotation.y = rng() * Math.PI;
      m.rotation.z = (rng() - 0.5) * 0.25;
      m.userData.baseOpacity = 0.03 + rng() * 0.05;
      m.userData.phase = rng() * Math.PI * 2;
      this.shafts.add(m);
    }
    this.scene.add(this.shafts);
  }

  // Suspended particulate ("marine snow") around the camera.
  buildParticles() {
    const N = 1400;
    const R = 90;
    const pos = new Float32Array(N * 3);
    const seed = new Float32Array(N);
    const rng = makeRng(7);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rng() - 0.5) * R * 2;
      pos[i * 3 + 1] = (rng() - 0.5) * R * 2;
      pos[i * 3 + 2] = (rng() - 0.5) * R * 2;
      seed[i] = rng() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xcfe8ff, size: 0.35, transparent: true, opacity: 0.5,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.particles = new THREE.Points(geo, mat);
    this.particleData = { pos, seed, N, R, geo };
    this.scene.add(this.particles);
  }

  // Bioluminescent drift: coloured points that pulse.
  buildDrift() {
    const N = 500;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const rng = makeRng(31);
    const palette = [
      [0.4, 0.9, 1.0], [0.5, 1.0, 0.8], [0.7, 0.6, 1.0], [1.0, 0.8, 0.4],
    ];
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rng() - 0.5) * 240;
      pos[i * 3 + 1] = (rng() - 0.5) * 160;
      pos[i * 3 + 2] = (rng() - 0.5) * 240;
      const c = palette[(rng() * palette.length) | 0];
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.8, vertexColors: true, transparent: true, opacity: 0.8,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.drift = new THREE.Points(geo, mat);
    this.driftData = { pos, N, geo };
    this.scene.add(this.drift);
  }

  // Caustics: a large additive plane above the sub with an animated
  // procedural-ish pattern via vertex displacement is overkill; instead a
  // translucent plane with a canvas texture we animate by offsetting.
  buildCaustics() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    // draw a blobby caustic net
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 256, 256);
    const rng = makeRng(555);
    for (let i = 0; i < 90; i++) {
      const x = rng() * 256, y = rng() * 256, r = 8 + rng() * 26;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(140,220,255,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    const geo = new THREE.PlaneGeometry(900, 900);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.caustics = new THREE.Mesh(geo, mat);
    this.caustics.rotation.x = -Math.PI / 2;
    this.caustics.position.y = -2;
    this.causticTex = tex;
    this.scene.add(this.caustics);
  }

  update(dt, t, subPos, depth) {
    // depth-scaled fog + ambient
    const d01 = THREE.MathUtils.clamp(-depth / 1200, 0, 1);
    const fogDensity = 0.010 + d01 * 0.030;
    this.scene.fog.density = fogDensity;
    // colour: teal near surface -> deep indigo
    const r = THREE.MathUtils.lerp(0.04, 0.01, d01);
    const g = THREE.MathUtils.lerp(0.23, 0.03, d01);
    const b = THREE.MathUtils.lerp(0.33, 0.10, d01);
    this.scene.fog.color.setRGB(r, g, b);
    this.scene.background.setRGB(r * 0.7, g * 0.7, b * 0.8);
    this.hemi.intensity = THREE.MathUtils.lerp(0.9, 0.12, d01);
    this.sun.intensity = THREE.MathUtils.lerp(1.1, 0.05, d01);

    // light shafts: only near surface, fade with depth, gentle sway
    const shaftVis = THREE.MathUtils.clamp(1 - (-depth) / 260, 0, 1);
    this.shafts.visible = shaftVis > 0.01;
    if (this.shafts.visible) {
      for (const m of this.shafts.children) {
        m.material.opacity = m.userData.baseOpacity * shaftVis * (0.7 + 0.3 * Math.sin(t * 0.7 + m.userData.phase));
        m.rotation.z += Math.sin(t * 0.3 + m.userData.phase) * 0.0004;
      }
    }

    // caustics follow sub, fade with depth
    this.caustics.position.x = subPos.x;
    this.caustics.position.z = subPos.z;
    this.caustics.material.opacity = 0.16 * shaftVis;
    this.causticTex.offset.x = (t * 0.01) % 1;
    this.causticTex.offset.y = (t * 0.013) % 1;

    // marine snow: wrap around camera, slow sink + swirl
    const pd = this.particleData;
    this.particles.position.set(subPos.x, subPos.y, subPos.z);
    const p = pd.pos;
    for (let i = 0; i < pd.N; i++) {
      p[i * 3 + 1] -= dt * (0.4 + (i % 5) * 0.1);
      p[i * 3] += Math.sin(t * 0.5 + pd.seed[i]) * dt * 0.3;
      // wrap into box
      if (p[i * 3 + 1] < -pd.R) p[i * 3 + 1] += pd.R * 2;
      if (p[i * 3] < -pd.R) p[i * 3] += pd.R * 2;
      if (p[i * 3] > pd.R) p[i * 3] -= pd.R * 2;
      if (p[i * 3 + 2] < -pd.R) p[i * 3 + 2] += pd.R * 2;
      if (p[i * 3 + 2] > pd.R) p[i * 3 + 2] -= pd.R * 2;
    }
    pd.geo.attributes.position.needsUpdate = true;

    // bioluminescent drift: pulse opacity, follow sub loosely
    this.drift.position.lerp(subPos, 0.02);
    this.drift.material.opacity = 0.5 + 0.3 * Math.sin(t * 1.3);
    const dd = this.driftData.pos;
    for (let i = 0; i < this.driftData.N; i += 7) {
      dd[i * 3 + 1] += Math.sin(t * 0.8 + i) * dt * 0.6;
    }
    this.driftData.geo.attributes.position.needsUpdate = true;
  }
}

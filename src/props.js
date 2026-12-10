// props.js — hydrothermal vents, shipwrecks, kelp forests, rock spires.
// Scattered deterministically from world position so they are stable.

import * as THREE from '../vendor/three.module.min.js';
import { scatterRng, fbm2 } from './noise.js';
import { biomeAt, terrainHeight, WORLD } from './world.js';

function box(w, h, d, color, emissive = 0x000000, ei = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: ei });
  return new THREE.Mesh(g, m);
}

export class PropManager {
  constructor(scene, terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.props = new Map(); // key -> {group, type, update?}
    this.timer = 0;
    this.maxProps = 90;
  }

  key(x, z) { return (x | 0) + ',' + (z | 0); }

  // Decide what (if anything) lives at a voxel-cell centre.
  decideAt(cx, cz) {
    const x = cx * WORLD.voxel, z = cz * WORLD.voxel;
    const rng = scatterRng(cx, cz, WORLD.seed, 7);
    const biome = biomeAt(x, z);
    const floor = terrainHeight(x, z);
    const r = rng();

    if (biome === 3 && r < 0.5) return { type: 'vent', x, z, floor, rng };
    if (biome === 4 && r < 0.6) return { type: 'kelp', x, z, floor, rng };
    if (biome === 1 && r < 0.3) return { type: 'spire', x, z, floor, rng };
    if (r < 0.02) return { type: 'wreck', x, z, floor, rng };
    if (r < 0.10) return { type: 'rocks', x, z, floor, rng };
    return null;
  }

  build(spec) {
    const g = new THREE.Group();
    g.position.set(spec.x, spec.floor, spec.z);
    const rng = spec.rng;

    if (spec.type === 'vent') {
      // black smoker: stacked tapered chimneys + glow + rising particles
      const h = 14 + rng() * 26;
      const chim = box(5, h, 5, 0x241a14, 0x000000, 0);
      chim.position.y = h / 2;
      g.add(chim);
      const chimney2 = box(3, h * 0.6, 3, 0x2e2018, 0x000000, 0);
      chimney2.position.set(2.5, h * 0.3, 1.5);
      g.add(chimney2);
      const glow = box(2.4, 2.4, 2.4, 0xff5a1f, 0xff3a00, 2.2);
      glow.position.y = h + 1;
      g.add(glow);
      const light = new THREE.PointLight(0xff5a1f, 1.6, 60, 1.8);
      light.position.y = h + 2;
      g.add(light);
      // smoke particles
      const N = 60;
      const pos = new Float32Array(N * 3);
      const vel = new Float32Array(N * 3);
      const life = new Float32Array(N);
      for (let i = 0; i < N; i++) { life[i] = rng() * 3; }
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pm = new THREE.PointsMaterial({
        color: 0x3a3a3a, size: 2.4, transparent: true, opacity: 0.4, depthWrite: false,
      });
      const smoke = new THREE.Points(pg, pm);
      smoke.position.y = h;
      g.add(smoke);
      g.userData.update = (dt, t) => {
        glow.material.emissiveIntensity = 1.6 + Math.sin(t * 2.3) * 0.8;
        light.intensity = 1.2 + Math.sin(t * 2.3) * 0.5;
        for (let i = 0; i < N; i++) {
          life[i] -= dt;
          if (life[i] <= 0) {
            life[i] = 2 + rng() * 2;
            pos[i * 3] = (rng() - 0.5) * 2;
            pos[i * 3 + 1] = 0;
            pos[i * 3 + 2] = (rng() - 0.5) * 2;
            vel[i * 3] = (rng() - 0.5) * 0.6;
            vel[i * 3 + 1] = 2 + rng() * 2;
            vel[i * 3 + 2] = (rng() - 0.5) * 0.6;
          }
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        }
        pg.attributes.position.needsUpdate = true;
      };
    } else if (spec.type === 'kelp') {
      // kelp forest: tall segmented stalks with fronds
      const stalks = 4 + (rng() * 5 | 0);
      const upd = [];
      for (let s = 0; s < stalks; s++) {
        const h = 16 + rng() * 30;
        const segs = 6;
        const stalk = new THREE.Group();
        const px = (rng() - 0.5) * 10, pz = (rng() - 0.5) * 10;
        stalk.position.set(px, 0, pz);
        let prev = null;
        for (let i = 0; i < segs; i++) {
          const segH = h / segs;
          const w = 1.4 - i * 0.12;
          const m = box(w, segH, w, 0x2e5a2a, 0x0a2a0a, 0.15);
          m.position.y = segH / 2 + i * segH;
          stalk.add(m);
          if (i > 1) {
            const frond = box(3.4, 0.4, 1.2, 0x3a7a34, 0x0a3a0a, 0.2);
            frond.position.set(1.6, segH * (i + 0.5), 0);
            frond.rotation.z = -0.4;
            stalk.add(frond);
          }
        }
        g.add(stalk);
        const phase = rng() * Math.PI * 2;
        upd.push((dt, t) => {
          stalk.rotation.z = Math.sin(t * 0.8 + phase) * 0.12;
          stalk.rotation.x = Math.cos(t * 0.6 + phase) * 0.08;
        });
      }
      g.userData.update = (dt, t) => { for (const u of upd) u(dt, t); };
    } else if (spec.type === 'spire') {
      // rock spire: jagged stacked boxes
      const n = 3 + (rng() * 4 | 0);
      let y = 0;
      for (let i = 0; i < n; i++) {
        const w = 6 - i * 1.1 + rng() * 2;
        const h = 4 + rng() * 8;
        const m = box(w, h, w, 0x3a4046, 0x000000, 0);
        m.position.set((rng() - 0.5) * 2, y + h / 2, (rng() - 0.5) * 2);
        m.rotation.y = rng() * Math.PI;
        g.add(m);
        y += h * 0.8;
      }
    } else if (spec.type === 'wreck') {
      // shipwreck: broken hull ribs, a snapped bow, scattered cargo
      const hullLen = 26 + rng() * 20;
      const ribs = 7;
      for (let i = 0; i < ribs; i++) {
        const rib = box(1.2, 7 + rng() * 3, 1.2, 0x4a3a2a, 0x000000, 0);
        rib.position.set((i - ribs / 2) * 3.4, 3, 0);
        rib.rotation.z = (rng() - 0.5) * 0.5;
        rib.rotation.x = (rng() - 0.5) * 0.3;
        g.add(rib);
      }
      const bow = box(6, 5, 8, 0x3a2e22, 0x000000, 0);
      bow.position.set(hullLen / 2 + 3, 2.5, 0);
      bow.rotation.y = 0.4;
      g.add(bow);
      const stern = box(5, 4, 6, 0x3a2e22, 0x000000, 0);
      stern.position.set(-hullLen / 2 - 2, 2, 1);
      stern.rotation.z = 0.5;
      g.add(stern);
      // porthole glow
      const glow = box(1, 1, 1, 0x66d9ff, 0x2aa8d8, 1.4);
      glow.position.set(0, 3, 3.2);
      g.add(glow);
      const light = new THREE.PointLight(0x2aa8d8, 0.8, 40, 2);
      light.position.set(0, 4, 4);
      g.add(light);
      g.userData.update = (dt, t) => {
        glow.material.emissiveIntensity = 0.8 + Math.sin(t * 1.7) * 0.6;
      };
    } else if (spec.type === 'rocks') {
      const n = 3 + (rng() * 5 | 0);
      for (let i = 0; i < n; i++) {
        const w = 2 + rng() * 5;
        const m = box(w, w * 0.7, w, 0x42484e, 0x000000, 0);
        m.position.set((rng() - 0.5) * 14, w * 0.3, (rng() - 0.5) * 14);
        m.rotation.set(rng() * 0.4, rng() * Math.PI, rng() * 0.4);
        g.add(m);
      }
    }

    g.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    return g;
  }

  update(dt, t, subPos) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.4;

    const { voxel } = WORLD;
    const range = 220; // world units around sub
    const ccx = Math.round(subPos.x / voxel);
    const ccz = Math.round(subPos.z / voxel);
    const cells = Math.ceil(range / voxel);
    const need = new Set();

    // sample a sparse grid of cells (every 3rd) to keep cost down
    for (let dz = -cells; dz <= cells; dz += 3) {
      for (let dx = -cells; dx <= cells; dx += 3) {
        const wx = (ccx + dx) * voxel, wz = (ccz + dz) * voxel;
        if (Math.hypot(wx - subPos.x, wz - subPos.z) > range) continue;
        const spec = this.decideAt(ccx + dx, ccz + dz);
        if (!spec) continue;
        const k = this.key(spec.x, spec.z);
        need.add(k);
        if (!this.props.has(k) && this.props.size < this.maxProps) {
          const g = this.build(spec);
          this.scene.add(g);
          this.props.set(k, { group: g, type: spec.type });
        }
      }
    }
    // cull
    for (const [k, p] of this.props) {
      if (!need.has(k)) {
        this.scene.remove(p.group);
        p.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        this.props.delete(k);
      }
    }
    // animate
    for (const p of this.props.values()) {
      if (p.group.userData.update) p.group.userData.update(dt, t);
    }
  }
}

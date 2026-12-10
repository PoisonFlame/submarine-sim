// creatures.js — original voxel creatures with silhouettes, animation,
// behaviour and glow. Each species is a small voxel model built from boxes,
// animated procedurally, with a simple AI state machine.

import * as THREE from '../vendor/three.module.min.js';
import { makeRng } from './noise.js';

const VOX = 1; // creature voxel size (world units)

function box(w, h, d, color, emissive = 0x000000, emissiveIntensity = 0) {
  const g = new THREE.BoxGeometry(w * VOX, h * VOX, d * VOX);
  const m = new THREE.MeshLambertMaterial({
    color,
    emissive,
    emissiveIntensity,
  });
  return new THREE.Mesh(g, m);
}

function group(...children) {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

// ---------------------------------------------------------------------------
// Species definitions
// ---------------------------------------------------------------------------

export const SPECIES = {
  jelly: {
    name: 'Moon Jelly',
    desc: 'Delicate drifting bell, trailing filaments. Pulses with the current.',
    glow: 0x66d9ff,
    scale: 1,
    speed: 2.2,
    depth: [-30, -400],
    build(rng) {
      const bell = box(6, 3, 6, 0xbfe8ff, 0x2aa8d8, 0.9);
      bell.position.y = 2;
      const skirt = box(7, 1, 7, 0x9fd8f0, 0x1899c9, 0.5);
      skirt.position.y = 0.2;
      const tentacles = [];
      for (let i = 0; i < 8; i++) {
        const t = box(0.6, 5, 0.6, 0x8fd0ee, 0x1899c9, 0.4);
        const a = (i / 8) * Math.PI * 2;
        t.position.set(Math.cos(a) * 2.4, -2.6, Math.sin(a) * 2.4);
        tentacles.push(t);
      }
      const core = box(2, 2, 2, 0xffffff, 0x66d9ff, 1.4);
      core.position.y = 1.4;
      return group(bell, skirt, core, ...tentacles);
    },
    animate(obj, t, dt, state) {
      const pulse = Math.sin(t * 2.2 + state.phase) * 0.5 + 0.5;
      obj.children[0].scale.set(1 + pulse * 0.18, 1 - pulse * 0.22, 1 + pulse * 0.18);
      obj.children[1].scale.set(1 + pulse * 0.1, 1, 1 + pulse * 0.1);
      for (let i = 3; i < obj.children.length; i++) {
        const tt = obj.children[i];
        tt.rotation.x = Math.sin(t * 1.7 + i) * 0.3;
        tt.rotation.z = Math.cos(t * 1.5 + i * 0.7) * 0.3;
      }
      obj.position.y += Math.sin(t * 1.1 + state.phase) * dt * 1.4;
    },
  },

  drifter: {
    name: 'Lantern Drifter',
    desc: 'Schooling photophores trace slow spirals through the dark.',
    glow: 0x7fffd4,
    scale: 0.8,
    speed: 4.5,
    depth: [-60, -700],
    build(rng) {
      const body = box(3, 2, 5, 0x1a3a4a, 0x0d5f6e, 0.4);
      const finL = box(4, 0.5, 2, 0x2a5a6a, 0x1899c9, 0.3);
      finL.position.set(-2.4, 0, 0);
      const finR = finL.clone(); finR.position.x = 2.4;
      const lights = [];
      for (let i = 0; i < 5; i++) {
        const l = box(0.7, 0.7, 0.7, 0xaaffee, 0x7fffd4, 1.6);
        l.position.set(0, -0.4, -2 + i * 1.1);
        lights.push(l);
      }
      return group(body, finL, finR, ...lights);
    },
    animate(obj, t, dt, state) {
      obj.children[1].rotation.z = Math.sin(t * 6 + state.phase) * 0.5;
      obj.children[2].rotation.z = -Math.sin(t * 6 + state.phase) * 0.5;
      for (let i = 3; i < obj.children.length; i++) {
        const l = obj.children[i];
        l.material.emissiveIntensity = 1.2 + Math.sin(t * 3 + i * 1.3 + state.phase) * 0.8;
      }
    },
  },

  angler: {
    name: 'Anglerfish',
    desc: 'A lure of cold fire in the midnight zone. It is patient.',
    glow: 0xffd166,
    scale: 1.2,
    speed: 3.0,
    depth: [-300, -900],
    build(rng) {
      const body = box(5, 4, 7, 0x2a2333, 0x000000, 0);
      const jaw = box(4, 1.5, 3, 0x1a1522, 0x000000, 0);
      jaw.position.set(0, -1.6, 2.6);
      const lureStalk = box(0.5, 4, 0.5, 0x3a3344, 0x000000, 0);
      lureStalk.position.set(0, 3.4, 2.2);
      lureStalk.rotation.x = -0.5;
      const lure = box(1.2, 1.2, 1.2, 0xfff2c0, 0xffd166, 2.2);
      lure.position.set(0, 5.2, 3.4);
      const eyeL = box(0.8, 0.8, 0.8, 0xddeeff, 0x88ccff, 0.8);
      eyeL.position.set(-1.6, 0.8, 3.2);
      const eyeR = eyeL.clone(); eyeR.position.x = 1.6;
      const tail = box(2, 3, 1, 0x241e2e, 0x000000, 0);
      tail.position.set(0, 0, -4);
      return group(body, jaw, lureStalk, lure, eyeL, eyeR, tail);
    },
    animate(obj, t, dt, state) {
      obj.children[3].material.emissiveIntensity = 1.6 + Math.sin(t * 2.4 + state.phase) * 1.0;
      obj.children[6].rotation.y = Math.sin(t * 3 + state.phase) * 0.4;
      obj.children[1].rotation.x = Math.max(0, Math.sin(t * 0.7 + state.phase)) * 0.5;
    },
  },

  siphon: {
    name: 'Glass Siphonophore',
    desc: 'A chain of living glass, longer than the sub is wide.',
    glow: 0xc79fff,
    scale: 1.6,
    speed: 1.6,
    depth: [-200, -800],
    build(rng) {
      const segs = [];
      for (let i = 0; i < 10; i++) {
        const s = box(2 - i * 0.12, 2 - i * 0.12, 2.4, 0xb9a0e8, 0x8a5fd8, 0.7);
        s.position.z = -i * 2.2;
        segs.push(s);
      }
      const head = box(2.6, 2.6, 2.6, 0xd8c8ff, 0xa87fff, 1.0);
      head.position.z = 1.6;
      return group(head, ...segs);
    },
    animate(obj, t, dt, state) {
      for (let i = 1; i < obj.children.length; i++) {
        const s = obj.children[i];
        s.position.x = Math.sin(t * 1.8 - i * 0.55 + state.phase) * 0.9;
        s.position.y = Math.cos(t * 1.4 - i * 0.4 + state.phase) * 0.5;
      }
    },
  },

  crawler: {
    name: 'Vent Crawler',
    desc: 'Armoured arthropod grazing the chimney walls, immune to the heat.',
    glow: 0xff7b54,
    scale: 0.9,
    speed: 2.0,
    depth: [-400, -1100],
    build(rng) {
      const body = box(4, 2, 6, 0x4a2c22, 0x000000, 0);
      const head = box(2.4, 1.6, 2, 0x5a3a2c, 0x000000, 0);
      head.position.set(0, 0.2, 3.6);
      const legs = [];
      for (let i = 0; i < 6; i++) {
        const l = box(0.6, 2.4, 0.6, 0x3a2218, 0x000000, 0);
        const side = i < 3 ? -1 : 1;
        l.position.set(side * 2.2, -1.6, -2 + (i % 3) * 2);
        legs.push(l);
      }
      const eyeL = box(0.5, 0.5, 0.5, 0xffd0a0, 0xff7b54, 1.2);
      eyeL.position.set(-0.8, 0.6, 4.4);
      const eyeR = eyeL.clone(); eyeR.position.x = 0.8;
      return group(body, head, eyeL, eyeR, ...legs);
    },
    animate(obj, t, dt, state) {
      for (let i = 4; i < obj.children.length; i++) {
        obj.children[i].rotation.x = Math.sin(t * 5 + i * 1.1 + state.phase) * 0.5;
      }
    },
  },

  leviathan: {
    name: 'Abyssal Leviathan',
    desc: 'It was always larger than the sonar return suggested. Do not startle it.',
    glow: 0x4d7fff,
    scale: 6,
    speed: 5.5,
    depth: [-500, -1300],
    build(rng) {
      const segs = [];
      const N = 14;
      for (let i = 0; i < N; i++) {
        const w = 5 - Math.abs(i - 4) * 0.35;
        const s = box(w, w * 0.8, 4, 0x16213e, 0x0a1a3e, 0.25);
        s.position.z = -i * 3.6;
        segs.push(s);
      }
      const head = box(6, 5, 6, 0x1b2a52, 0x123a7e, 0.5);
      head.position.z = 4;
      const jaw = box(5, 2, 4, 0x101a33, 0x000000, 0);
      jaw.position.set(0, -2, 6);
      const eyeL = box(1, 1, 1, 0x9fd0ff, 0x4d7fff, 2.0);
      eyeL.position.set(-2, 1.4, 6.6);
      const eyeR = eyeL.clone(); eyeR.position.x = 2;
      const fins = [];
      for (let i = 2; i < N - 2; i += 3) {
        const f = box(0.6, 3.4, 2.4, 0x1e3a6e, 0x2a5fd8, 0.4);
        f.position.set(0, 2.4, -i * 3.6);
        fins.push(f);
      }
      const tail = box(1, 6, 3, 0x16213e, 0x0a1a3e, 0.3);
      tail.position.z = -(N - 1) * 3.6 - 2;
      return group(head, jaw, eyeL, eyeR, ...segs, ...fins, tail);
    },
    animate(obj, t, dt, state) {
      const nSeg = 14;
      for (let i = 4; i < 4 + nSeg; i++) {
        const s = obj.children[i];
        s.position.x = Math.sin(t * 1.2 - (i - 4) * 0.5 + state.phase) * 1.6;
        s.rotation.y = Math.cos(t * 1.2 - (i - 4) * 0.5 + state.phase) * 0.18;
      }
      obj.children[2].material.emissiveIntensity = 1.6 + Math.sin(t * 0.9 + state.phase) * 0.8;
      obj.children[3].material.emissiveIntensity = obj.children[2].material.emissiveIntensity;
    },
  },
};

// ---------------------------------------------------------------------------
// Creature manager: spawns, updates, culls, and reports "seen" events.
// ---------------------------------------------------------------------------

export class CreatureManager {
  constructor(scene, terrain, camera) {
    this.scene = scene;
    this.terrain = terrain;
    this.camera = camera;
    this.rng = makeRng(1234567);
    this.creatures = [];
    this.spawnTimer = 0;
    this.maxCreatures = 40;
    this.seen = new Set();
    this.onSeen = null; // callback(speciesKey)
  }

  spawnNear(px, pz, py) {
    const keys = Object.keys(SPECIES);
    const key = keys[(this.rng() * keys.length) | 0];
    const sp = SPECIES[key];
    const ang = this.rng() * Math.PI * 2;
    const dist = 45 + this.rng() * 130;
    const x = px + Math.cos(ang) * dist;
    const z = pz + Math.sin(ang) * dist;
    const floor = this.terrain.heightAt(x, z);
    let y = floor + 20 + this.rng() * 160;
    // clamp into species depth band
    const [dmin, dmax] = sp.depth;
    y = Math.min(y, -dmin);
    y = Math.max(y, dmax);
    y = Math.max(y, floor + 12);

    const obj = sp.build(this.rng);
    obj.position.set(x, y, z);
    obj.scale.setScalar(sp.scale);
    this.scene.add(obj);

    const c = {
      key, sp, obj,
      phase: this.rng() * Math.PI * 2,
      vel: new THREE.Vector3(),
      target: new THREE.Vector3(x, y, z),
      retarget: 0,
      age: 0,
      lifetime: 60 + this.rng() * 120,
    };
    this.creatures.push(c);
    return c;
  }

  update(dt, t, subPos) {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.creatures.length < this.maxCreatures) {
      this.spawnTimer = 0.8 + this.rng() * 1.6;
      this.spawnNear(subPos.x, subPos.z, subPos.y);
    }

    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i];
      c.age += dt;
      const dist = c.obj.position.distanceTo(subPos);

      // cull far or old
      if (dist > 700 || c.age > c.lifetime) {
        this.scene.remove(c.obj);
        c.obj.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        this.creatures.splice(i, 1);
        continue;
      }

      // retarget wander
      c.retarget -= dt;
      if (c.retarget <= 0) {
        c.retarget = 3 + this.rng() * 5;
        const ang = this.rng() * Math.PI * 2;
        const r = 30 + this.rng() * 90;
        c.target.set(
          c.obj.position.x + Math.cos(ang) * r,
          c.obj.position.y + (this.rng() - 0.5) * 40,
          c.obj.position.z + Math.sin(ang) * r
        );
        const floor = this.terrain.heightAt(c.target.x, c.target.z);
        c.target.y = Math.max(c.target.y, floor + 8);
      }

      // steer
      const to = c.target.clone().sub(c.obj.position);
      const len = to.length();
      if (len > 1) {
        to.normalize().multiplyScalar(c.sp.speed * dt);
        c.vel.lerp(to, 0.04);
      }
      c.obj.position.add(c.vel);

      // face movement
      if (c.vel.lengthSq() > 0.0001) {
        const look = c.obj.position.clone().add(c.vel.clone().normalize());
        c.obj.lookAt(look);
      }

      c.sp.animate(c.obj, t, dt, c);

      // "seen" detection: close and roughly in front of camera
      if (!this.seen.has(c.key) && dist < 120) {
        const toC = c.obj.position.clone().sub(this.camera.position).normalize();
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        if (toC.dot(fwd) > 0.55) {
          this.seen.add(c.key);
          if (this.onSeen) this.onSeen(c.key);
        }
      }
    }
  }
}

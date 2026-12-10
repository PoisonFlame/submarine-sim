// world.js — the voxel ocean: terrain heightfield, biomes, scatter, and the
// chunked voxel mesh builder. The ocean floor is a heightfield sampled from
// fBm + ridge noise, carved by biome masks (trenches, ridges, plains), and
// rendered as instanced voxel columns with per-vertex colour.

import * as THREE from '../vendor/three.module.min.js';
import { fbm2, ridge2, makeRng, scatterRng } from './noise.js';

export const WORLD = {
  seed: 20261209,
  chunk: 32,          // voxels per chunk edge
  voxel: 2,           // world units per voxel
  drawRadius: 7,      // chunks kept around the sub
  seaLevel: 0,
  maxDepth: 1400,     // deepest terrain below sea level (world units)
};

// Depth zones (world Y is negative below sea level).
export function zoneFor(y) {
  if (y > -40) return 'SUNLIGHT ZONE';
  if (y > -200) return 'TWILIGHT ZONE';
  if (y > -600) return 'MIDNIGHT ZONE';
  if (y > -1000) return 'ABYSSAL ZONE';
  return 'HADAL ZONE';
}

// ---- terrain height ----------------------------------------------------

// Biome fields. All are pure functions of world (x, z).
function continent(x, z) {
  // Broad landmass-like variation so the seafloor is not a flat plain.
  return fbm2(x * 0.00035, z * 0.00035, WORLD.seed, 3);
}

function ridgeField(x, z) {
  return ridge2(x * 0.0009, z * 0.0009, WORLD.seed + 11, 4);
}

function trenchField(x, z) {
  // A few long, deep trenches: thin bands where a high-frequency ridge is
  // close to 1, pulled down hard.
  const r = ridge2(x * 0.0006 + 40, z * 0.0006 - 17, WORLD.seed + 23, 3);
  const band = Math.max(0, r - 0.72) / 0.28; // 0..1
  return band * band;
}

export function terrainHeight(x, z) {
  const c = continent(x, z);
  const r = ridgeField(x, z);
  const t = trenchField(x, z);

  // Base depth: deeper where continent() is low.
  let depth = 60 + c * 240;             // 60..300 baseline
  depth += r * 260;                      // ridges rise
  depth -= t * 620;                      // trenches cut down
  // Fine detail
  depth += (fbm2(x * 0.004, z * 0.004, WORLD.seed + 5, 4) - 0.5) * 46;
  depth += (fbm2(x * 0.02, z * 0.02, WORLD.seed + 6, 2) - 0.5) * 8;

  // Keep a shallow shelf near spawn so the first minutes are readable.
  const d0 = Math.hypot(x, z);
  if (d0 < 260) {
    const shelf = 1 - d0 / 260;
    depth = depth * (1 - shelf * 0.55) + 30 * shelf * 0.55;
  }
  return -Math.max(24, depth);
}

// Biome id from position: 0 plain, 1 ridge, 2 trench, 3 vent field, 4 kelp shelf
export function biomeAt(x, z) {
  const t = trenchField(x, z);
  if (t > 0.35) return 2;
  const r = ridgeField(x, z);
  if (r > 0.62) return 1;
  const c = continent(x, z);
  if (c > 0.62 && r < 0.5) return 4;      // shelf for kelp
  if (c < 0.3 && fbm2(x * 0.002, z * 0.002, WORLD.seed + 31, 2) > 0.6) return 3; // vent field
  return 0;
}

// ---- voxel colour -------------------------------------------------------

const C_SAND   = [0.62, 0.55, 0.42];
const C_MUD    = [0.32, 0.30, 0.26];
const C_ROCK   = [0.30, 0.33, 0.36];
const C_DARK   = [0.13, 0.15, 0.18];
const C_ALGAE  = [0.20, 0.42, 0.30];
const C_VENT   = [0.45, 0.24, 0.16];
const C_SNOW   = [0.75, 0.80, 0.85];

function lerp3(a, b, t) { return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t]; }

export function voxelColor(x, z, y, biome, out) {
  const depth01 = Math.min(1, Math.max(0, -y / 900));
  let base;
  if (biome === 2) base = lerp3(C_DARK, C_ROCK, 0.4);
  else if (biome === 1) base = lerp3(C_ROCK, C_DARK, 0.3);
  else if (biome === 3) base = lerp3(C_VENT, C_DARK, 0.35);
  else if (biome === 4) base = lerp3(C_ALGAE, C_MUD, 0.4);
  else base = lerp3(C_SAND, C_MUD, Math.min(1, depth01 * 1.6));

  // depth darkening + slight blue shift
  const dk = 1 - depth01 * 0.55;
  out[0] = base[0] * dk;
  out[1] = base[1] * dk * (1 - depth01 * 0.1);
  out[2] = base[2] * (1 + depth01 * 0.15);

  // speckle
  const n = fbm2(x * 0.15, z * 0.15, WORLD.seed + 91, 2);
  const s = (n - 0.5) * 0.12;
  out[0] += s; out[1] += s; out[2] += s * 0.6;
  return out;
}

// ---- chunk mesh ---------------------------------------------------------

const _col = [0, 0, 0];

export class Chunk {
  constructor(cx, cz) {
    this.cx = cx; this.cz = cz;
    this.mesh = null;
    this.heights = null; // Float32Array (chunk+1)^2 world-space heights at voxel corners
  }

  build() {
    const { chunk, voxel } = WORLD;
    const n = chunk + 1;
    const ox = this.cx * chunk * voxel;
    const oz = this.cz * chunk * voxel;

    // Sample heights at voxel corners.
    const h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        h[j * n + i] = terrainHeight(ox + i * voxel, oz + j * voxel);
      }
    }
    this.heights = h;

    // Build a single non-indexed geometry: top face + 4 side faces per column,
    // but only sides that are exposed (neighbour lower). To keep it simple and
    // fast we build top quads plus side quads down to the lowest neighbour.
    const positions = [];
    const normals = [];
    const colors = [];
    const indices = [];

    let vi = 0;
    const pushQuad = (ax, ay, az, bx, by, bz, cx2, cy2, cz2, dx, dy, dz, nx, ny, nz, r, g, b) => {
      positions.push(ax, ay, az, bx, by, bz, cx2, cy2, cz2, dx, dy, dz);
      for (let k = 0; k < 4; k++) normals.push(nx, ny, nz);
      for (let k = 0; k < 4; k++) colors.push(r, g, b);
      indices.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
      vi += 4;
    };

    for (let j = 0; j < chunk; j++) {
      for (let i = 0; i < chunk; i++) {
        const x0 = ox + i * voxel, z0 = oz + j * voxel;
        const x1 = x0 + voxel, z1 = z0 + voxel;
        const h00 = h[j * n + i], h10 = h[j * n + i + 1];
        const h01 = h[(j + 1) * n + i], h11 = h[(j + 1) * n + i + 1];
        const biome = biomeAt(x0 + voxel / 2, z0 + voxel / 2);

        // top face (quad at average height, slightly domed by corners)
        const avgH = (h00 + h10 + h01 + h11) / 4;
        voxelColor(x0, z0, avgH, biome, _col);
        // normal: from cross of diagonals
        const nx = (h00 + h10 - h01 - h11) / (2 * voxel);
        const nz = (h00 + h01 - h10 - h11) / (2 * voxel);
        const nl = Math.hypot(nx, 1, nz);
        pushQuad(x0, h00, z0, x0, h01, z1, x1, h11, z1, x1, h10, z0,
          -nx / nl, 1 / nl, -nz / nl, _col[0], _col[1], _col[2]);

        // sides: down to lowest neighbour (or 40 units below for cliff look)
        const sides = [
          { dx: -1, dz: 0, hn: h[j * n + i - 1 >= 0 ? j * n + i - 1 : j * n + i], a: [x0, z0], b: [x0, z1] },
          { dx: 1, dz: 0, hn: h[j * n + i + 1 < n ? j * n + i + 1 : j * n + i], a: [x1, z0], b: [x1, z1] },
          { dx: 0, dz: -1, hn: h[(j - 1) * n + i >= 0 ? (j - 1) * n + i : j * n + i], a: [x0, z0], b: [x1, z0] },
          { dx: 0, dz: 1, hn: h[(j + 1) * n + i < n * n ? (j + 1) * n + i : j * n + i], a: [x0, z1], b: [x1, z1] },
        ];
        for (const s of sides) {
          const topH = Math.max(h00, h10, h01, h11);
          const bottom = Math.min(s.hn, topH - voxel) - voxel * 1.5;
          if (topH - bottom < 0.5) continue;
          const [r, g, b] = [_col[0] * 0.7, _col[1] * 0.7, _col[2] * 0.75];
          const sx = s.dx, sz = s.dz;
          const len = Math.hypot(sx, sz) || 1;
          pushQuad(s.a[0], topH, s.a[1], s.b[0], topH, s.b[1], s.b[0], bottom, s.b[1], s.a[0], bottom, s.a[1],
            sx / len, 0, sz / len, r, g, b);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeBoundingSphere();

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.matrixAutoUpdate = false;
    this.mesh = mesh;
    return mesh;
  }

  dispose() {
    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
  }
}

// ---- chunk manager ------------------------------------------------------

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map(); // "cx,cz" -> Chunk
    this.dirty = new Set();
  }

  key(cx, cz) { return cx + ',' + cz; }

  update(px, pz) {
    const { chunk, voxel, drawRadius } = WORLD;
    const ccx = Math.floor(px / (chunk * voxel));
        const ccz = Math.floor(pz / (chunk * voxel));
    const need = new Set();
    for (let dz = -drawRadius; dz <= drawRadius; dz++) {
      for (let dx = -drawRadius; dx <= drawRadius; dx++) {
        if (dx * dx + dz * dz > (drawRadius + 0.5) * (drawRadius + 0.5)) continue;
        const cx = ccx + dx, cz = ccz + dz;
        const k = this.key(cx, cz);
        need.add(k);
        if (!this.chunks.has(k)) this.dirty.add(k);
      }
    }
    // unload far chunks
    for (const k of Array.from(this.chunks.keys())) {
      if (!need.has(k)) {
        const c = this.chunks.get(k);
        if (c.mesh) this.scene.remove(c.mesh);
        c.dispose();
        this.chunks.delete(k);
      }
    }
    // build a couple per frame to avoid hitches
    let built = 0;
    for (const k of this.dirty) {
      if (built >= 2) break;
      this.dirty.delete(k);
      const [cx, cz] = k.split(',').map(Number);
      const c = new Chunk(cx, cz);
      const mesh = c.build();
      this.scene.add(mesh);
      this.chunks.set(k, c);
      built++;
    }
  }

  heightAt(x, z) { return terrainHeight(x, z); }
}

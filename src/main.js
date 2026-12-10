// main.js — entry point: renderer, scene, input, game loop, boot sequence.

import * as THREE from '../vendor/three.module.min.js';
import { Terrain, WORLD } from './world.js';
import { Submarine } from './sub.js';
import { Atmosphere } from './atmosphere.js';
import { CreatureManager } from './creatures.js';
import { PropManager } from './props.js';
import { AudioEngine } from './audio.js';
import { HUD } from './hud.js';

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 2600);

const hud = new HUD();
const audio = new AudioEngine();
const terrain = new Terrain(scene);
const atmo = new Atmosphere(scene, renderer);
const sub = new Submarine(scene);
const creatures = new CreatureManager(scene, terrain, camera);
const props = new PropManager(scene, terrain);

// spawn point: shallow shelf near origin
sub.root.position.set(0, -40, 0);
sub.setFloodlights(true);

creatures.onSeen = (key) => { if (hud.logCreature(key)) audio.ping(); };

// ---- input ----
const keys = {};
let mouseX = 0, mouseY = 0;
let pointerLocked = false;

window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyV') {
    const m = sub.toggleCamera();
    hud.message(m === 'fp' ? 'COCKPIT VIEW' : 'EXTERNAL VIEW', 2);
    audio.creak(0.6);
  }
  if (e.code === 'KeyF') {
    sub.setFloodlights(!sub.floodlights);
    hud.message(sub.floodlights ? 'FLOODLIGHTS ON' : 'FLOODLIGHTS OFF', 2);
    audio.bubble();
  }
  if (e.code === 'KeyX') {
    audio.ping();
    hud.message('SONAR PING', 1.5);
  }
  if (e.code === 'Tab') {
    e.preventDefault();
    hud.toggleCodex();
  }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sub.boost = true;
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') sub.boost = false;
});

canvas.addEventListener('click', () => {
  if (!pointerLocked) canvas.requestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
});
document.addEventListener('mousemove', (e) => {
  if (!pointerLocked) return;
  mouseX += e.movementX;
  mouseY += e.movementY;
});

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  sub.camFP.aspect = camera.aspect; sub.camFP.updateProjectionMatrix();
  sub.camTP.aspect = camera.aspect; sub.camTP.updateProjectionMatrix();
});

// ---- boot ----
let bootStep = 0;
const bootSteps = [
  'seeding ocean…',
  'carving trenches…',
  'planting kelp…',
  'lighting vents…',
  'waking the drift…',
  'pressurising hull…',
];
function bootTick() {
  if (bootStep < bootSteps.length) {
    hud.setBoot((bootStep / bootSteps.length) * 100, bootSteps[bootStep]);
    bootStep++;
    setTimeout(bootTick, 260);
  } else {
    hud.setBoot(100, 'ready');
    hud.el.bootHint.textContent = 'click to dive';
    hud.el.boot.onclick = () => {
      audio.start();
      hud.hideBoot();
      hud.show();
      canvas.requestPointerLock();
      hud.message('DIVE COMMENCED — DESCEND WHEN READY', 5);
    };
  }
}
bootTick();

// pre-warm terrain around spawn so the first frame is not empty
for (let i = 0; i < 40; i++) terrain.update(0, 0);

// ---- game loop ----
const clock = new THREE.Clock();
let elapsed = 0;
let creakTimer = 6;

// debug hook (used by automated verification)
window.__sim = { scene, camera, sub, terrain, creatures, props, atmo, renderer, THREE };
window.__diag = () => {
  const p = sub.position;
  const floor = terrain.heightAt(p.x, p.z);
  const cam = sub.camera;
  return {
    subPos: [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)],
    floorY: floor.toFixed(1),
    camPos: [cam.position.x.toFixed(1), cam.position.y.toFixed(1), cam.position.z.toFixed(1)],
    camMode: sub.mode,
    chunks: terrain.chunks.size,
    creatures: creatures.creatures.length,
    props: props.props.size,
    fogDensity: scene.fog.density.toFixed(4),
    fogColor: '#' + scene.fog.color.getHexString(),
    bg: '#' + scene.background.getHexString(),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  };
};

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;

  // input -> sub controls
  const input = {
    yaw: (keys.KeyQ ? 1 : 0) - (keys.KeyE ? 1 : 0), // Q turns left (+yaw), E right
    pitch: 0,
  };
  sub.throttle = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 0.6 : 0);
  sub.strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  sub.heave = (keys.Space ? 1 : 0) - (keys.KeyC || keys.ControlLeft ? 1 : 0);

  // mouse look (FP): pitch from mouseY delta, yaw already from keys; add subtle mouse yaw
  if (pointerLocked && sub.mode === 'fp') {
    sub.pitch = THREE.MathUtils.clamp(sub.pitch - mouseY * 0.0022, -0.9, 0.9);
    sub.yaw -= mouseX * 0.0022;
    mouseX = 0; mouseY = 0;
  } else {
    mouseX = 0; mouseY = 0;
  }

  sub.update(dt, elapsed, input, terrain);
  terrain.update(sub.position.x, sub.position.z);
  atmo.update(dt, elapsed, sub.position, sub.position.y);
  creatures.update(dt, elapsed, sub.position);
  props.update(dt, elapsed, sub.position);

  // audio
  audio.setThruster(Math.min(1, Math.abs(sub.throttle) + sub.vel.length() / 20));
  audio.setDepth(sub.position.y);
  creakTimer -= dt;
  if (creakTimer <= 0) {
    creakTimer = 5 + Math.random() * 9;
    const depth01 = Math.min(1, -sub.position.y / 1000);
    audio.creak(0.4 + depth01 * 1.2);
  }
  if (Math.random() < dt * 0.4) audio.bubble();

  // HUD
  const blips = [];
  for (const c of creatures.creatures) blips.push({ x: c.obj.position.x, z: c.obj.position.z, creature: true });
  hud.update(dt, {
    y: sub.position.y, x: sub.position.x, z: sub.position.z,
    yaw: sub.yaw, hull: sub.hull, power: sub.power, o2: sub.o2,
    throttle: sub.throttle, speed: sub.vel.length(), blips,
  });

  // camera
  const cam = sub.camera;
  camera.aspect = cam.aspect;
  camera.updateProjectionMatrix();
  renderer.render(scene, cam);
}
frame();

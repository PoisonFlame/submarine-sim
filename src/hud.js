// hud.js — DOM HUD updates: gauges, depth, zone, compass, sonar sweep,
// messages, and the creature field log.

import { zoneFor } from './world.js';
import { SPECIES } from './creatures.js';

export class HUD {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      depth: document.getElementById('depth-val'),
      zone: document.getElementById('hud-zone'),
      hull: document.getElementById('g-hull'), vHull: document.getElementById('v-hull'),
      pwr: document.getElementById('g-pwr'), vPwr: document.getElementById('v-pwr'),
      o2: document.getElementById('g-o2'), vO2: document.getElementById('v-o2'),
      temp: document.getElementById('g-temp'), vTemp: document.getElementById('v-temp'),
      thr: document.getElementById('g-thr'),
      spd: document.getElementById('g-spd'), vSpd: document.getElementById('v-spd'),
      pres: document.getElementById('g-pres'), vPres: document.getElementById('v-pres'),
      msg: document.getElementById('hud-msg'),
      sonar: document.getElementById('sonar-canvas'),
      compass: document.getElementById('compass-tape'),
      codex: document.getElementById('codex'),
      codexList: document.getElementById('codex-list'),
      boot: document.getElementById('boot'),
      bootBar: document.getElementById('boot-bar'),
      bootStatus: document.getElementById('boot-status'),
      bootHint: document.getElementById('boot-hint'),
    };
    this.sonarCtx = this.el.sonar.getContext('2d');
    this.sonarSweep = 0;
    this.msgTimer = 0;
    this.seen = new Set();
    this.compassLabels = buildCompass();
  }

  show() { this.el.hud.classList.remove('hidden'); }

  setBoot(pct, status) {
    this.el.bootBar.style.width = pct + '%';
    if (status) this.el.bootStatus.textContent = status;
  }

  hideBoot() {
    this.el.boot.classList.add('fade');
    setTimeout(() => this.el.boot.classList.add('hidden'), 1300);
  }

  message(text, dur = 3.5) {
    this.el.msg.textContent = text;
    this.el.msg.classList.add('show');
    this.msgTimer = dur;
  }

  toggleCodex() {
    this.el.codex.classList.toggle('hidden');
    if (!this.el.codex.classList.contains('hidden')) this.renderCodex();
  }

  renderCodex() {
    const list = this.el.codexList;
    list.innerHTML = '';
    for (const key of this.seen) {
      const sp = SPECIES[key];
      if (!sp) continue;
      const div = document.createElement('div');
      div.className = 'codex-entry';
      div.innerHTML = `<b>${sp.name.toUpperCase()}</b> <span class="seen">— CONTACT LOGGED</span><p>${sp.desc}</p>`;
      list.appendChild(div);
    }
    if (!this.seen.size) list.innerHTML = '<p style="color:#58a8c6">No contacts logged yet. Find something alive.</p>';
  }

  logCreature(key) {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    const sp = SPECIES[key];
    if (sp) this.message(`NEW CONTACT — ${sp.name.toUpperCase()}`, 4);
    return true;
  }

  update(dt, state) {
    // depth + zone
    const depth = Math.max(0, -state.y);
    this.el.depth.textContent = depth.toFixed(0);
    this.el.zone.textContent = zoneFor(state.y);

    // gauges
    this.el.hull.style.width = state.hull + '%';
    this.el.vHull.textContent = state.hull.toFixed(0);
    this.el.pwr.style.width = state.power + '%';
    this.el.vPwr.textContent = state.power.toFixed(0);
    this.el.o2.style.width = state.o2 + '%';
    this.el.vO2.textContent = state.o2.toFixed(0);
    const temp = 18 - Math.min(16, depth / 60);
    this.el.temp.style.width = (temp / 18 * 100) + '%';
    this.el.vTemp.textContent = temp.toFixed(1) + '°';
    this.el.thr.style.width = (Math.abs(state.throttle) * 100) + '%';
    const spd = state.speed;
    this.el.spd.style.width = Math.min(100, spd / 34 * 100) + '%';
    this.el.vSpd.textContent = spd.toFixed(1);
    const press = 1 + depth / 10;
    this.el.pres.style.width = Math.min(100, press / 140 * 100) + '%';
    this.el.vPres.textContent = press.toFixed(1);

    // compass tape
    const heading = ((state.yaw * 180 / Math.PI) % 360 + 360) % 360;
    this.el.compass.style.transform = `translateX(${-heading * 2 + 130}px)`;

    // message timer
    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.el.msg.classList.remove('show');
    }

    // sonar sweep
    this.sonarSweep += dt * 1.4;
    this.drawSonar(state);
  }

  drawSonar(state) {
    const c = this.sonarCtx, W = 180, R = 86;
    c.clearRect(0, 0, W, W);
    c.save();
    c.translate(W / 2, W / 2);
    // rings
    c.strokeStyle = 'rgba(90,190,230,0.25)';
    for (let i = 1; i <= 3; i++) {
      c.beginPath(); c.arc(0, 0, R * i / 3, 0, Math.PI * 2); c.stroke();
    }
    // cross
    c.beginPath(); c.moveTo(-R, 0); c.lineTo(R, 0); c.moveTo(0, -R); c.lineTo(0, R); c.stroke();
    // sweep
    const a = this.sonarSweep % (Math.PI * 2);
    const grad = c.createConicGradient ? c.createConicGradient(a - 0.6, 0, 0) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(127,220,255,0.35)');
      grad.addColorStop(0.12, 'rgba(127,220,255,0)');
      grad.addColorStop(1, 'rgba(127,220,255,0)');
      c.fillStyle = grad;
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
    }
    // blips: creatures + terrain relative to sub, rotated by -yaw
    const yaw = state.yaw;
    for (const b of state.blips) {
      const dx = b.x - state.x, dz = b.z - state.z;
      // rotate into sub frame (forward = -z)
      const rx = dx * Math.cos(-yaw) - dz * Math.sin(-yaw);
      const rz = dx * Math.sin(-yaw) + dz * Math.cos(-yaw);
      const dist = Math.hypot(rx, rz);
      if (dist > 240) continue;
      const scale = R / 240;
      const px = rx * scale, py = rz * scale;
      const alpha = 1 - dist / 260;
      c.fillStyle = b.creature
        ? `rgba(127,255,212,${alpha})`
        : `rgba(255,180,84,${alpha * 0.7})`;
      c.beginPath(); c.arc(px, py, b.creature ? 3 : 2, 0, Math.PI * 2); c.fill();
    }
    // own sub
    c.fillStyle = '#7fdcff';
    c.beginPath(); c.moveTo(0, -5); c.lineTo(4, 4); c.lineTo(-4, 4); c.closePath(); c.fill();
    c.restore();
  }
}

function buildCompass() {
  // not used for drawing (CSS tape), kept for future
  return [];
}

// audio.js — procedural WebAudio: thruster hum, sonar ping, creaks,
// bubble ticks, ambient drone, and a muffled filter that opens near surface.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.master = null;
    this.filter = null;
    this.thrusterGain = null;
    this.droneGain = null;
  }

  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.started = true;

    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    // muffle with depth: lowpass that opens near the surface
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 800;
    this.master.connect(this.filter);
    this.filter.connect(ctx.destination);

    // --- thruster: filtered noise + low osc ---
    const noiseBuf = this.makeNoise(2);
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf; noiseSrc.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass'; noiseFilter.frequency.value = 220; noiseFilter.Q.value = 0.8;
    this.thrusterGain = ctx.createGain(); this.thrusterGain.gain.value = 0;
    noiseSrc.connect(noiseFilter); noiseFilter.connect(this.thrusterGain); this.thrusterGain.connect(this.master);
    noiseSrc.start();

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth'; osc.frequency.value = 46;
    const oscGain = ctx.createGain(); oscGain.gain.value = 0.05;
    const oscFilter = ctx.createBiquadFilter(); oscFilter.type = 'lowpass'; oscFilter.frequency.value = 120;
    osc.connect(oscFilter); oscFilter.connect(oscGain); oscGain.connect(this.master);
    osc.start();
    this.thrusterOsc = osc; this.thrusterOscGain = oscGain;

    // --- ambient drone: two detuned sines + slow LFO ---
    this.droneGain = ctx.createGain(); this.droneGain.gain.value = 0.05;
    this.droneGain.connect(this.master);
    for (const [f, d] of [[55, 0], [55.7, 3], [110.3, -2]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = d === 0 ? 0.5 : 0.22;
      o.connect(g); g.connect(this.droneGain); o.start();
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 0.02;
    lfo.connect(lfoG); lfoG.connect(this.droneGain.gain); lfo.start();

    // reverb-ish: convolver with generated impulse
    const revLen = 2.5;
    const revBuf = ctx.createBuffer(2, ctx.sampleRate * revLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = revBuf.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.5);
      }
    }
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = revBuf;
    this.revGain = ctx.createGain(); this.revGain.gain.value = 0.25;
    this.revGain.connect(this.convolver); this.convolver.connect(this.master);
  }

  makeNoise(seconds) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
    return buf;
  }

  setThruster(level) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    this.thrusterGain.gain.setTargetAtTime(level * 0.16, t, 0.15);
    this.thrusterOscGain.gain.setTargetAtTime(0.03 + level * 0.05, t, 0.2);
    this.thrusterOsc.frequency.setTargetAtTime(40 + level * 30, t, 0.3);
  }

  setDepth(depth) {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    // open the filter near surface (bright), close with depth (muffled)
    const open = Math.max(0.08, 1 - Math.min(1, -depth / 900));
    this.filter.frequency.setTargetAtTime(300 + open * 5200, t, 0.5);
    this.droneGain.gain.setTargetAtTime(0.03 + (1 - open) * 0.05, t, 0.5);
  }

  ping() {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(1400, t);
    o.frequency.exponentialRampToValueAtTime(900, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g); g.connect(this.master); g.connect(this.revGain);
    o.start(t); o.stop(t + 1.7);
  }

  creak(intensity = 1) {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle';
    const f0 = 90 + Math.random() * 120;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * intensity, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f0 * 2; bp.Q.value = 4;
    o.connect(bp); bp.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 1.3);
  }

  bubble() {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = 300 + Math.random() * 500;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.15);
  }

  alarm() {
    if (!this.started) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.value = 660;
      const g = ctx.createGain();
      const t0 = t + i * 0.25;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + 0.2);
    }
  }
}

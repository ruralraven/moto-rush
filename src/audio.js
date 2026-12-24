// Moto Rush — all sounds are synthesized with the Web Audio API (no audio files).

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.engine = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  tone(freq, dur, opts = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (opts.delay || 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + dur);
    const vol = opts.vol ?? 0.25;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, opts = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (opts.delay || 0);
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = opts.filter || 'bandpass';
    filter.frequency.setValueAtTime(opts.freq || 1200, t0);
    if (opts.to) filter.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
    filter.Q.value = opts.q ?? 0.8;
    const g = this.ctx.createGain();
    const vol = opts.vol ?? 0.3;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + (opts.attack || 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  jump() { this.tone(320, 0.18, { type: 'square', to: 720, vol: 0.12 }); this.noise(0.12, { freq: 2500, vol: 0.08 }); }
  doubleJump() { this.tone(480, 0.2, { type: 'square', to: 980, vol: 0.12 }); }
  boost() { this.noise(0.6, { freq: 400, to: 4000, vol: 0.35, attack: 0.03 }); this.tone(140, 0.5, { type: 'sawtooth', to: 420, vol: 0.12 }); }
  coin(streak = 1) {
    const base = 880 * Math.pow(2, Math.min(streak, 12) / 24);
    this.tone(base, 0.09, { type: 'triangle', vol: 0.18 });
    this.tone(base * 1.5, 0.14, { type: 'triangle', vol: 0.16, delay: 0.06 });
  }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.12, { type: 'triangle', vol: 0.18, delay: i * 0.06 })); }
  flip() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.28, { type: 'triangle', vol: 0.2, delay: i * 0.07 })); }
  thud() { this.tone(120, 0.22, { type: 'sine', to: 45, vol: 0.4 }); this.noise(0.18, { freq: 500, filter: 'lowpass', vol: 0.3 }); }
  smash() { this.noise(0.25, { freq: 1800, to: 300, vol: 0.35 }); this.tone(200, 0.15, { type: 'square', to: 80, vol: 0.12 }); }
  mud() { this.noise(0.3, { freq: 700, to: 250, filter: 'lowpass', vol: 0.25 }); }
  land() { this.noise(0.1, { freq: 900, filter: 'lowpass', vol: 0.15 }); }
  ramp() { this.tone(260, 0.35, { type: 'sawtooth', to: 900, vol: 0.1 }); }
  finish() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, { type: 'triangle', vol: 0.22, delay: i * 0.12 })); }
  gameover() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.2, delay: i * 0.18 })); }
  click() { this.tone(600, 0.06, { type: 'square', vol: 0.08 }); }
  buy() { [784, 988, 1175].forEach((f, i) => this.tone(f, 0.15, { type: 'triangle', vol: 0.2, delay: i * 0.07 })); }

  startEngine() {
    if (!this.ctx || this.engine) return;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.value = 55;
    osc2.frequency.value = 27;
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    g.gain.value = 0.0001;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(g).connect(this.master);
    osc.start();
    osc2.start();
    this.engine = { osc, osc2, filter, g };
  }

  updateEngine(speed01, boosting, running) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 48 + speed01 * 70 + (boosting ? 35 : 0);
    this.engine.osc.frequency.setTargetAtTime(f, t, 0.08);
    this.engine.osc2.frequency.setTargetAtTime(f / 2, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(350 + speed01 * 900, t, 0.1);
    this.engine.g.gain.setTargetAtTime(running ? 0.05 + speed01 * 0.03 : 0.0001, t, 0.1);
  }

  stopEngine() {
    if (this.engine && this.ctx) this.engine.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.1);
  }
}

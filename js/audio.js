// ---------------------------------------------------------------------------
// ACE ARENA — synthesized WebAudio
// Racket hits, court bounces, net cord, line beeps, crowd bed and cheers.
// ---------------------------------------------------------------------------
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.crowdGain = null;
    this.muted = false;
    this._noise = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);

    this._noise = this._makeNoiseBuffer(2.5);

    // crowd bed
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 900;
    filter.Q.value = 0.5;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.035;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    this.crowdGain = gain;

    // slow murmur LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.11;
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    lfo.start();
  }

  _makeNoiseBuffer(seconds) {
    const n = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const white = Math.random() * 2 - 1;
      last = 0.94 * last + 0.06 * white;
      d[i] = last * 2.8;
    }
    return buf;
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  _burst(duration, freq, q, gain, type = 'bandpass', delay = 0) {
    if (!this.ctx) return;
    const t = this._now() + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  _tone(freq, duration, gain = 0.12, type = 'sine', slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + duration + 0.02);
  }

  hit(power = 0.7, serve = false) {
    if (!this.ctx || this.muted) return;
    const p = Math.max(0.2, Math.min(1, power));
    this._burst(0.09, serve ? 1900 : 1500, 0.7, 0.22 * p);
    this._tone(serve ? 150 : 120, 0.12, 0.22 * p, 'triangle', 60);
    this._burst(0.035, 4200, 1.2, 0.08 * p, 'highpass');
  }

  bounce(power = 0.6) {
    if (!this.ctx || this.muted) return;
    const p = Math.max(0.15, Math.min(1, power));
    this._tone(95, 0.1, 0.13 * p, 'sine', 52);
    this._burst(0.055, 750, 0.8, 0.1 * p);
  }

  net() {
    if (!this.ctx || this.muted) return;
    this._burst(0.16, 380, 0.9, 0.16);
    this._tone(70, 0.14, 0.1, 'sine', 44);
  }

  beep(fault = true) {
    if (!this.ctx || this.muted) return;
    this._tone(fault ? 840 : 660, 0.12, 0.1, 'square');
    this._tone(fault ? 660 : 880, 0.14, 0.08, 'square', null, 0.13);
  }

  cheer(level = 1) {
    if (!this.ctx || this.muted) return;
    const t = this._now();
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1500, t + 0.35);
    f.Q.value = 0.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.24 * level, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 2);
    // applause claps
    for (let i = 0; i < 26; i++) {
      const d = 0.1 + Math.random() * 1.5;
      this._burst(0.018, 2200 + Math.random() * 1600, 2.2,
        0.05 * level + Math.random() * 0.03, 'highpass', d);
    }
  }

  pointWin() {
    this.cheer(0.8);
  }

  ace() {
    this.cheer(1.2);
    this._tone(880, 0.1, 0.09, 'triangle', 1320);
    this._tone(1320, 0.14, 0.08, 'triangle', 1760, 0.1);
  }

  gameWin() {
    this.cheer(1.1);
    this._tone(523, 0.12, 0.1, 'triangle');
    this._tone(659, 0.12, 0.1, 'triangle', null, 0.12);
    this._tone(784, 0.22, 0.11, 'triangle', null, 0.24);
  }

  ui() {
    this._tone(660, 0.05, 0.05, 'triangle');
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }
}

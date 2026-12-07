// Procedural sound effects via WebAudio: mining, placing, footsteps, splashes.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.enabled = true;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      // 1s white noise buffer
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  _noise({ dur = 0.12, freq = 800, q = 1, gain = 0.4, type = 'lowpass', sweep = 0, delay = 0 }) {
    if (!this.enabled || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filt = this.ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.setValueAtTime(freq, t0);
    if (sweep) filt.frequency.exponentialRampToValueAtTime(Math.max(60, freq + sweep), t0 + dur);
    filt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  _thud({ freq = 90, dur = 0.09, gain = 0.3, delay = 0, type = 'sine', endFreq = 50 }) {
    if (!this.enabled || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  matOf(sound) {
    switch (sound) {
      case 'stone': return { f: 1400, q: 1.4, thud: 130 };
      case 'dirt': return { f: 500, q: 0.8, thud: 80 };
      case 'grass': return { f: 2400, q: 0.7, thud: 70 };
      case 'wood': return { f: 900, q: 2.2, thud: 110 };
      case 'sand': return { f: 3200, q: 0.5, thud: 60 };
      case 'glass': return { f: 5200, q: 3.0, thud: 200 };
      case 'leaves': return { f: 3800, q: 0.4, thud: 55 };
      case 'snow': return { f: 1800, q: 0.5, thud: 65 };
      case 'water': return { f: 1000, q: 0.6, thud: 70 };
      default: return { f: 1000, q: 1, thud: 90 };
    }
  }

  dig(sound) {
    const m = this.matOf(sound);
    this._noise({ dur: 0.1, freq: m.f * (0.85 + Math.random() * 0.3), q: m.q, gain: 0.32, type: 'bandpass', sweep: -m.f * 0.4 });
    this._thud({ freq: m.thud, dur: 0.06, gain: 0.16 });
  }

  breakBlock(sound) {
    const m = this.matOf(sound);
    this._noise({ dur: 0.24, freq: m.f, q: m.q * 0.7, gain: 0.5, type: 'bandpass', sweep: -m.f * 0.75 });
    this._thud({ freq: m.thud * 1.4, dur: 0.14, gain: 0.32, endFreq: m.thud * 0.5 });
    this._noise({ dur: 0.3, freq: m.f * 0.5, q: 0.6, gain: 0.2, type: 'lowpass', sweep: -200, delay: 0.05 });
  }

  place(sound) {
    const m = this.matOf(sound);
    this._noise({ dur: 0.09, freq: m.f * 0.9, q: m.q, gain: 0.3, type: 'bandpass' });
    this._thud({ freq: m.thud * 1.1, dur: 0.08, gain: 0.26 });
  }

  step(sound, sprint = false) {
    const m = this.matOf(sound);
    this._noise({
      dur: sprint ? 0.07 : 0.09,
      freq: m.f * (0.7 + Math.random() * 0.4),
      q: m.q * 0.6,
      gain: sprint ? 0.13 : 0.1,
      type: 'bandpass',
    });
  }

  jump() {
    this._noise({ dur: 0.07, freq: 700, q: 0.5, gain: 0.07, type: 'lowpass', sweep: 300 });
  }

  splash() {
    this._noise({ dur: 0.4, freq: 900, q: 0.4, gain: 0.35, type: 'lowpass', sweep: -700 });
    this._noise({ dur: 0.25, freq: 2600, q: 0.6, gain: 0.16, type: 'bandpass', sweep: -1500, delay: 0.03 });
  }

  deny() {
    this._thud({ freq: 160, dur: 0.1, gain: 0.2, type: 'square', endFreq: 110 });
  }

  pickup() {
    this._thud({ freq: 620, dur: 0.07, gain: 0.14, type: 'triangle', endFreq: 980 });
  }

  hurt() {
    this._thud({ freq: 340, dur: 0.16, gain: 0.28, type: 'square', endFreq: 160 });
    this._noise({ dur: 0.12, freq: 1200, q: 0.7, gain: 0.1, type: 'bandpass', sweep: -600 });
  }

  zombie(vol = 0.5) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.linearRampToValueAtTime(62, t + 0.55);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    // growl wobble
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = 11;
    lfoG.gain.value = 14;
    lfo.connect(lfoG).connect(osc.frequency);
    osc.connect(lp).connect(g).connect(this.master);
    osc.start(t); lfo.start(t);
    osc.stop(t + 0.75); lfo.stop(t + 0.75);
  }

  thunder(vol = 0.7) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // crack
    this._noise({ dur: 0.18, freq: 2600, q: 0.3, gain: 0.3 * vol, type: 'highpass' });
    // rolling rumble
    const dur = 1.8 + Math.random();
    const buf = this._getNoiseBuffer(dur);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.linearRampToValueAtTime(120, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.5 * vol, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  setRain(on, intensity = 1) {
    if (this._rainOn === on && this._rainI === intensity) return;
    this._rainOn = on;
    this._rainI = intensity;
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (on) {
      if (!this._rainSrc) {
        const buf = this._getNoiseBuffer(2);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1500;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 500;
        const g = ctx.createGain();
        g.gain.value = 0.0001;
        src.connect(hp).connect(lp).connect(g).connect(this.master);
        src.start();
        this._rainSrc = src;
        this._rainGain = g;
      }
      this._rainGain.gain.setTargetAtTime(0.09 * intensity, t, 0.6);
    } else if (this._rainGain) {
      this._rainGain.gain.setTargetAtTime(0.0001, t, 0.8);
    }
  }

  portal() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(900, t + 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 1.5;
    osc.connect(bp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 1.2);
    this._noise({ dur: 0.9, freq: 900, q: 0.8, gain: 0.12, type: 'bandpass', sweep: 2400 });
  }

  hiss() {
    this._noise({ dur: 0.5, freq: 3200, q: 0.4, gain: 0.12, type: 'highpass', sweep: -1800 });
  }

  explode() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // low boom
    this._thud({ freq: 110, dur: 0.5, gain: 0.5, type: 'sawtooth', endFreq: 32 });
    this._noise({ dur: 0.7, freq: 900, q: 0.3, gain: 0.35, type: 'lowpass', sweep: -750 });
    this._noise({ dur: 0.25, freq: 4000, q: 0.5, gain: 0.2, type: 'highpass', delay: 0.02 });
  }

  roar(vol = 0.7) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(70, t);
    osc.frequency.linearRampToValueAtTime(48, t + 0.9);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(700, t);
    lp.frequency.linearRampToValueAtTime(220, t + 0.9);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.3 * vol, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    osc.connect(lp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 1.2);
    this._noise({ dur: 0.8, freq: 500, q: 0.4, gain: 0.14 * vol, type: 'lowpass', sweep: -300 });
  }

  _getNoiseBuffer(dur) {
    if (this._nbCache && this._nbCache.duration === dur) return this._nbCache;
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._nbCache = buf;
    return buf;
  }
}

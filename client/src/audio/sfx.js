// ============================================================================
// Procedural SFX engine — every sound in VOIDBORN is synthesized live with the
// Web Audio API. No audio files shipped; keeps the whole game < ~1MB and juicy.
// ============================================================================

export class SFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.ready = false;
    this.muted = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);

    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.ready = true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05);
    }
  }

  _now() { return this.ctx.currentTime; }

  // -- helpers -------------------------------------------------------------
  _env(t0, peak, attack, decay) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
    g.connect(this.master);
    return g;
  }

  _noise(t0, { dur = 0.2, peak = 0.3, attack = 0.002, filter = 2000, type = 'bandpass', q = 1 } = {}) {
    if (!this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = filter; f.Q.value = q;
    const g = this._env(t0, peak, attack, dur);
    src.connect(f); f.connect(g);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
    return src;
  }

  _osc(type, freq, t0, dur, { peak = 0.3, attack = 0.002, slide = 0, vibrato = 0 } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t0 + dur);
    if (vibrato) {
      const lfo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lg.gain.value = vibrato;
      lfo.frequency.value = 8;
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t0); lfo.stop(t0 + dur + 0.1);
    }
    const g = this._env(t0, peak, attack, dur);
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
    return o;
  }

  _play(fn) {
    if (!this.ready || this.muted) return;
    try { fn(this._now()); } catch { /* ignore */ }
  }

  // -- SOUNDS --------------------------------------------------------------
  ui() {
    this._play((t) => this._osc('sine', 1300, t, 0.06, { peak: 0.12, attack: 0.003 }));
  }
  uiBack() {
    this._play((t) => this._osc('sine', 500, t, 0.06, { peak: 0.1 }));
  }
  hover() {
    this._play((t) => this._osc('sine', 900, t, 0.03, { peak: 0.05 }));
  }

  // weapon shots ---------------------------------------------------------
  gun(kind) {
    if (kind === 'pistol') {
      this._play((t) => {
        this._noise(t, { dur: 0.09, peak: 0.5, filter: 2400, type: 'highpass' });
        this._osc('square', 180, t, 0.07, { peak: 0.32, slide: -120 });
        this._osc('sine', 90, t, 0.12, { peak: 0.5, slide: -40 });
      });
    } else if (kind === 'smg') {
      this._play((t) => {
        this._noise(t, { dur: 0.05, peak: 0.3, filter: 3200, type: 'highpass' });
        this._osc('sawtooth', 320, t, 0.04, { peak: 0.22, slide: -180 });
      });
    } else if (kind === 'shotgun') {
      this._play((t) => {
        this._noise(t, { dur: 0.32, peak: 0.8, filter: 900, type: 'lowpass' });
        this._noise(t, { dur: 0.1, peak: 0.4, filter: 3000, type: 'highpass' });
        this._osc('sine', 120, t, 0.22, { peak: 0.7, slide: -70 });
      });
    } else if (kind === 'rifle') {
      this._play((t) => {
        this._noise(t, { dur: 0.2, peak: 0.35, filter: 5000, type: 'bandpass', q: 0.6 });
        this._osc('sawtooth', 900, t, 0.12, { peak: 0.3, slide: -500 });
        this._osc('sine', 60, t, 0.2, { peak: 0.6, slide: -30 });
      });
    }
  }

  enemyHit(arr = 0.4) {
    this._play((t) => {
      this._noise(t, { dur: 0.05, peak: 0.14, filter: 3000, type: 'highpass' });
      this._osc('square', 700 + Math.random() * 200, t, 0.05, { peak: 0.1 * arr, slide: -400 });
    });
  }

  enemyDeath(big = false) {
    this._play((t) => {
      const scale = big ? 2.2 : 1;
      this._noise(t, { dur: 0.4 * scale, peak: 0.6 * scale, filter: 1200, type: 'lowpass' });
      this._noise(t, { dur: 0.1 * scale, peak: 0.5 * scale, filter: 4000, type: 'highpass' });
      this._osc('sawtooth', 300, t, 0.25 * scale, { peak: 0.4 * scale, slide: -240 });
      this._osc('sine', 200, t, 0.3 * scale, { peak: 0.4 * scale, slide: -160 });
    });
  }

  explosion() {
    this._play((t) => {
      this._noise(t, { dur: 0.6, peak: 0.9, filter: 700, type: 'lowpass' });
      this._noise(t, { dur: 0.2, peak: 0.5, filter: 5000, type: 'highpass' });
      this._osc('sine', 160, t, 0.5, { peak: 0.7, slide: -120 });
      this._osc('sine', 50, t, 0.7, { peak: 0.8, slide: -30 });
    });
  }

  coin(streakPower = 0) {
    this._play((t) => {
      const f = 950 * Math.pow(1.06, Math.min(streakPower, 18));
      this._osc('sine', f, t, 0.07, { peak: 0.16 });
      this._osc('sine', f * 1.5, t + 0.02, 0.12, { peak: 0.12 });
    });
  }
  coinBig() {
    this._play((t) => {
      [1, 0.75, 0.55].forEach((m, i) => {
        this._osc('sine', 1300 * m, t + i * 0.06, 0.12, { peak: 0.14 });
        this._osc('triangle', 650 * m, t + i * 0.06, 0.14, { peak: 0.1 });
      });
    });
  }

  playerHurt() {
    this._play((t) => {
      this._osc('sine', 180, t, 0.18, { peak: 0.5, slide: -90 });
      this._osc('square', 110, t, 0.12, { peak: 0.28, slide: -50 });
      this._noise(t, { dur: 0.15, peak: 0.3, filter: 500, type: 'lowpass' });
    });
  }

  weaponSwitch() {
    this._play((t) => {
      this._osc('sine', 500, t, 0.05, { peak: 0.12, slide: 300 });
      this._osc('sine', 800, t + 0.04, 0.06, { peak: 0.12, slide: 200 });
    });
  }

  // abilities --------------------------------------------------------------
  shockwave() {
    this._play((t) => {
      this._noise(t, { dur: 0.5, peak: 0.7, filter: 700, type: 'lowpass' });
      this._osc('sawtooth', 90, t, 0.5, { peak: 0.5, slide: -40 });
      this._osc('sine', 500, t, 0.4, { peak: 0.25, slide: -300 });
    });
  }
  missiles() {
    this._play((t) => {
      this._osc('sawtooth', 200, t, 0.6, { peak: 0.3, slide: 500, vibrato: 60 });
      this._noise(t, { dur: 0.5, peak: 0.3, filter: 1200, type: 'bandpass', q: 2 });
    });
  }
  timestop() {
    this._play((t) => {
      this._osc('sine', 300, t, 1.2, { peak: 0.4, slide: -240, vibrato: 20 });
      this._osc('sine', 150, t + 0.1, 1.4, { peak: 0.3, slide: -120, vibrato: 12 });
    });
  }
  abilityReady() {
    this._play((t) => {
      this._osc('sine', 700, t, 0.09, { peak: 0.12, slide: 200 });
    });
  }

  // shop -------------------------------------------------------------------
  buy() {
    this._play((t) => {
      [523, 659, 784, 1046].forEach((f, i) => {
        this._osc('triangle', f, t + i * 0.07, 0.16, { peak: 0.16 });
      });
    });
  }
  buyFail() {
    this._play((t) => {
      this._osc('square', 220, t, 0.16, { peak: 0.2, slide: -60 });
      this._osc('square', 170, t + 0.08, 0.2, { peak: 0.2, slide: -50 });
    });
  }
  equip() {
    this._play((t) => {
      this._osc('sine', 1000, t, 0.08, { peak: 0.14, slide: 200 });
      this._osc('sine', 1500, t + 0.05, 0.1, { peak: 0.1, slide: 300 });
    });
  }

  // progression --------------------------------------------------------------
  floorClear() {
    this._play((t) => {
      [523, 659, 784].forEach((f, i) => this._osc('triangle', f, t + i * 0.09, 0.3, { peak: 0.2 }));
      this._noise(t, { dur: 0.6, peak: 0.18, filter: 6000, type: 'bandpass', q: 1.5 });
    });
  }
  descend() {
    this._play((t) => {
      const seq = [784, 659, 523, 392, 311, 262];
      seq.forEach((f, i) => this._osc('sine', f, t + i * 0.11, 0.25, { peak: 0.16, slide: -30 }));
      this._noise(t + 0.3, { dur: 0.8, peak: 0.2, filter: 800, type: 'lowpass' });
    });
  }
  portalOpen() {
    this._play((t) => {
      [392, 523, 659, 784, 1046, 1568].forEach((f, i) => {
        this._osc('sine', f, t + i * 0.08, 0.3, { peak: 0.14 });
      });
    });
  }
  bossWarn() {
    this._play((t) => {
      this._osc('sawtooth', 110, t, 0.5, { peak: 0.5, slide: -40 });
      this._osc('sawtooth', 110 * 1.5, t + 0.15, 0.5, { peak: 0.4, slide: -40 });
      this._osc('sine', 55, t, 0.8, { peak: 0.6, slide: -25 });
      this._noise(t, { dur: 0.9, peak: 0.4, filter: 400, type: 'lowpass' });
    });
  }
  levelUp() {
    this._play((t) => {
      [659, 784, 1046, 1568].forEach((f, i) => this._osc('square', f, t + i * 0.06, 0.14, { peak: 0.12 }));
    });
  }
  gameOver() {
    this._play((t) => {
      const seq = [392, 370, 349, 330, 294];
      seq.forEach((f, i) => this._osc('sawtooth', f, t + i * 0.22, 0.3, { peak: 0.18, slide: -30 }));
      this._osc('sine', 60, t, 1.6, { peak: 0.4, slide: -30 });
    });
  }
  respawnHeal() {
    this._play((t) => {
      [660, 880, 1100].forEach((f, i) => this._osc('sine', f, t + i * 0.04, 0.12, { peak: 0.1 }));
    });
  }
}

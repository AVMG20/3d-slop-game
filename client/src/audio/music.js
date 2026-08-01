// ============================================================================
// Generative ambient soundtrack — a dark synthwave loop built live with Web
// Audio. Layers (drums, bass, arp, pad) fade in as you descend deeper.
// ============================================================================

const A_MINOR = ['A2','E3','A3','C4','E4','G4','A4','C5','E5'];
const CHORDS = [
  // Am, F, C, G — root, third, fifth (freqs in Hz)
  [110.0, 220.0 * 1.1892, 220.0],        // A  minor
  [87.31, 174.61 * 0.9439, 174.61 * ((220 / 174.61))], // F major
  [130.81, 164.81, 196.0],               // C  major
  [98.0, 123.47, 146.83],                // G  major
];

function noteHz(n) {
  const m = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const letter = n[0];
  const octave = parseInt(n[1], 10);
  if (isNaN(octave)) return 0;
  const semis = m[letter] + (octave + 1) * 12;
  return 440 * Math.pow(2, (semis - 9) / 12);
}

export class Music {
  constructor(sfxCtx) {
    this.ctx = sfxCtx;
    this.master = null;
    this.timer = null;
    this.step = 0;
    this.bpm = 96;
    this.intensity = 0;
    this.targetIntensity = 0;
    this.running = false;
    // A minor pentatonic for the arp (freqs)
    this.arpScale = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25].slice();
  }

  start(intensity = 0) {
    if (!this.ctx || this.running) return;
    this.running = true;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);
    this.intensity = intensity;
    this.targetIntensity = intensity;
    this.step = 0;
    this.timer = setInterval(() => this._schedule(), 100);
  }

  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.running = false;
    if (this.master) {
      try { this.master.disconnect(); } catch { /* noop */ }
      this.master = null;
    }
  }

  setIntensity(v) {
    this.targetIntensity = Math.max(0, Math.min(1, v));
  }

  _schedule() {
    const stepDur = 60 / this.bpm / 4; // 16th notes
    const ahead = 0.18;
    while (this.step * stepDur < this.ctx.currentTime + ahead) {
      this._playStep(this.step, this.ctx.currentTime + (this.step * stepDur - this.ctx.currentTime) + 0);
      this.step++;
    }
  }

  _t() { return this.ctx.currentTime; }

  _note(freq, t, dur, { type = 'triangle', peak = 0.16, pan = 0 } = {}) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let dest = this.master;
    if (pan !== 0) {
      const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (p) { p.pan.value = pan; o.connect(g); g.connect(p); p.connect(this.master); return; }
    }
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _noiseBurst(t, dur, { peak = 0.1, filter = 8000, type = 'highpass' } = {}) {
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = filter;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }

  _playStep(step, t) {
    const beat = step % 16;
    const bar = Math.floor(step / 16) % 4;
    const chord = CHORDS[bar];
    // smooth intensity glide
    this.intensity += (this.targetIntensity - this.intensity) * 0.03;

    // --- kick: every beat at high intensity, half-beats else ---
    if ((this.intensity > 0.5 && beat % 4 === 0) || (this.intensity <= 0.5 && beat % 8 === 0)) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      g.gain.setValueAtTime(0.4, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + 0.2);
    }
    // --- hats ---
    if (this.intensity > 0.3 && beat % 4 === 2) {
      this._noiseBurst(t, 0.04, { peak: 0.08, filter: 9000 });
    }
    if (this.intensity > 0.6 && beat % 8 === 6) {
      this._noiseBurst(t + 0.03, 0.05, { peak: 0.1, filter: 12000 });
    }
    // --- bass (driving 8ths) ---
    if (beat % 2 === 0) {
      this._note(chord[0] / 2, t, 0.22, { type: 'sawtooth', peak: 0.14 * (0.6 + this.intensity * 0.6) });
      this._note(chord[0] / 2, t, 0.22, { type: 'triangle', peak: 0.1 });
    }
    // --- arp (16ths when intense) ---
    if (this.intensity > 0.12 && this.intensity <= 0.55) {
      if (beat % 4 === 0) {
        const f = this.arpScale[Math.floor(Math.random() * this.arpScale.length)] * 2;
        this._note(f, t, 0.14, { type: 'triangle', peak: 0.07, pan: Math.random() * 0.4 - 0.2 });
      }
    } else if (this.intensity > 0.55) {
      const f = this.arpScale[Math.floor(Math.random() * this.arpScale.length)] * 2;
      this._note(f, t, 0.1, { type: 'square', peak: 0.05 * (0.5 + this.intensity), pan: Math.random() * 0.6 - 0.3 });
    }
    // --- pad (per bar) ---
    if (beat === 0) {
      const padPeak = 0.05 * this.intensity;
      if (padPeak > 0.01) {
        this._note(chord[0] * 2, t, 4.2 * (60 / this.bpm) / 4 * 2, { type: 'sawtooth', peak: padPeak * 0.5 });
        this._note(chord[2] * 2, t, 4.2 * (60 / this.bpm) / 4 * 2, { type: 'sawtooth', peak: padPeak * 0.5 });
      }
    }
    // --- low drone always, swells with intensity ---
    if (beat === 0) {
      this._note(chord[0] / 2, t, (60 / this.bpm) * 4 * 0.95, { type: 'sine', peak: 0.09 + this.intensity * 0.1 });
    }
  }
}

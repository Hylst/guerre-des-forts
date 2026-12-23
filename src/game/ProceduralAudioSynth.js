// ============================================================================
//  ProceduralAudioSynth — 100 % Web Audio API, aucun fichier audio
//  Bus Musique (vent + melodie d'hiver) et Effets separes, volumes persistes.
// ============================================================================

const UNIT = (value, fallback) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback);
const MUSIC_MELODY = [587.33, 0, 440, 523.25, 587.33, 0, 698.46, 0, 659.25, 587.33, 0, 523.25, 440, 0, 392, 440];
const MUSIC_BASS = [146.83, 174.61, 130.81, 164.81];

export class ProceduralAudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.musicVolume = 0.7;
    this.sfxVolume = 0.85;
    this.musicNext = 0;
    this.musicStep = 0;
    this.windGain = null;
    this.windFilter = null;
    this.windLfo = null;
    this.buffers = {};
    this.windStrength = 0.3;
  }

  /** À appeler dans un geste utilisateur (clic). */
  init() {
    if (this.ctx) {
      this.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) {
      this.ctx = null;
      return;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVolume;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxVolume;
    this.sfxBus.connect(this.master);
    this._makeBuffers();
    this._startWind();
    this.musicNext = ctx.currentTime + 0.25;
    this.musicStep = 0;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolumes(music, sfx, muted = this.muted) {
    this.musicVolume = UNIT(music, this.musicVolume);
    this.sfxVolume = UNIT(sfx, this.sfxVolume);
    this.muted = !!muted;
    if (this.ctx) {
      const t = this.ctx.currentTime;
      if (this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicVolume, t, 0.04);
      if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(this.sfxVolume, t, 0.04);
      if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.04);
    }
  }

  setMuted(m) {
    this.setVolumes(this.musicVolume, this.sfxVolume, m);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // ------------------------------------------------------------------ buffers
  _makeBuffers() {
    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    // bruit blanc 2 s
    const white = ctx.createBuffer(1, sr * 2, sr);
    const w = white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    // bruit rose 6 s (Paul Kellet)
    const pink = ctx.createBuffer(1, sr * 6, sr);
    const p = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < p.length; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.969 * b2 + wn * 0.153852;
      b3 = 0.8665 * b3 + wn * 0.3104856;
      b4 = 0.55 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11;
      b6 = wn * 0.115926;
    }
    // bruit brun 4 s (grondements)
    const brown = ctx.createBuffer(1, sr * 4, sr);
    const br = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < br.length; i++) {
      const wn = Math.random() * 2 - 1;
      last = (last + 0.02 * wn) / 1.02;
      br[i] = last * 3.5;
    }
    this.buffers = { white, pink, brown };
  }

  _startWind() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.pink;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    // LFO : rafales
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.41;
    const lfo2Gain = ctx.createGain();
    lfo2Gain.gain.value = 0.02;
    lfo2.connect(lfo2Gain);
    lfo2Gain.connect(gain.gain);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBus || this.master);
    src.start();
    lfo.start();
    lfo2.start();
    this.windGain = gain;
    this.windFilter = filter;
    this.windLfo = lfo;
    this.setWind(this.windStrength);
  }

  /** strength 0..1 — l'intensité du souffle suit la force du vent. */
  setWind(strength) {
    this.windStrength = strength;
    if (!this.ctx || !this.windGain) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(0.03 + strength * 0.2, t, 0.8);
    this.windFilter.frequency.setTargetAtTime(260 + strength * 700, t, 0.8);
    this.windLfo.frequency.setTargetAtTime(0.12 + strength * 0.5, t, 0.8);
  }

  // ------------------------------------------------------------------ helpers
  _ok() {
    return !!this.ctx && this.ctx.state !== 'closed';
  }

  _noise({
    type = 'bandpass',
    freq = 1000,
    freqEnd = null,
    q = 1,
    dur = 0.2,
    gain = 0.3,
    attack = 0.005,
    delay = 0,
    buffer = 'white',
  }) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    const buf = this.buffers[buffer];
    src.buffer = buf;
    const offset = Math.random() * Math.max(0.01, buf.duration - dur - 0.05);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus || this.master);
    src.start(t0, offset, dur + 0.05);
    src.stop(t0 + dur + 0.08);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
  }

  _tone({
    freq = 440,
    freqEnd = null,
    type = 'sine',
    dur = 0.3,
    gain = 0.2,
    attack = 0.005,
    delay = 0,
  }) {
    if (!this._ok()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(10, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxBus || this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }

  // ------------------------------------------------------------------ musique
  _musicTone(freq, dur, type, gain, at) {
    if (!this._ok() || !this.musicBus) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    g.connect(this.musicBus);
    osc.start(at);
    osc.stop(at + dur + 0.06);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }

  /** Melodie d'hiver douce et gresillements de grelots, planifies a l'avance. */
  update(dt) {
    void dt;
    if (!this._ok() || this.ctx.state !== 'running' || !this.musicBus) return;
    const now = this.ctx.currentTime;
    if (this.musicNext < now - 0.5) this.musicNext = now + 0.08;
    while (this.musicNext < now + 0.35) {
      const step = this.musicStep % 16;
      const at = this.musicNext;
      const freq = MUSIC_MELODY[step];
      if (freq) {
        this._musicTone(freq, 0.55, 'triangle', 0.05, at);
        this._musicTone(freq * 2, 0.32, 'sine', 0.013, at);
      }
      if (step % 4 === 0) this._musicTone(MUSIC_BASS[(step / 4) % MUSIC_BASS.length], 1.1, 'triangle', 0.042, at);
      if (step % 8 === 2) this._musicTone(2093, 0.22, 'sine', 0.012, at);
      this.musicStep += 1;
      this.musicNext += 0.42;
    }
  }

  // ------------------------------------------------------------------ sons
  click() {
    this._tone({ freq: 880, freqEnd: 1240, type: 'triangle', dur: 0.07, gain: 0.12 });
  }

  select() {
    this._tone({ freq: 520, freqEnd: 780, type: 'triangle', dur: 0.12, gain: 0.14 });
    this._tone({ freq: 780, freqEnd: 1040, type: 'sine', dur: 0.16, gain: 0.08, delay: 0.05 });
  }

  deny() {
    this._tone({ freq: 220, freqEnd: 150, type: 'square', dur: 0.14, gain: 0.07 });
  }

  step() {
    this._noise({
      type: 'highpass',
      freq: 1600 + Math.random() * 1200,
      dur: 0.07,
      gain: 0.11,
      buffer: 'white',
    });
    this._noise({ type: 'lowpass', freq: 380, dur: 0.09, gain: 0.1, buffer: 'pink' });
  }

  /** Compaction de neige : construction d'un mur. */
  pack(delay = 0) {
    this._noise({ type: 'lowpass', freq: 520, freqEnd: 200, dur: 0.24, gain: 0.5, delay, buffer: 'pink', q: 0.8 });
    this._noise({ type: 'highpass', freq: 2500, dur: 0.08, gain: 0.1, delay, buffer: 'white' });
    this._tone({ freq: 95, freqEnd: 52, dur: 0.17, gain: 0.3, delay });
  }

  throwSound() {
    this._noise({ type: 'bandpass', freq: 500, freqEnd: 2200, q: 2, dur: 0.26, gain: 0.3, attack: 0.04, buffer: 'pink' });
  }

  /** Sifflement aérien continu, modulé par la hauteur du projectile. */
  startWhoosh(heavy = false) {
    if (!this._ok()) return null;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers.pink;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = heavy ? 1.6 : 3.5;
    f.frequency.value = heavy ? 260 : 700;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setTargetAtTime(heavy ? 0.5 : 0.28, ctx.currentTime, 0.04);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus || this.master);
    src.start(ctx.currentTime, Math.random() * 3);
    let stopped = false;
    return {
      update: (height, speed) => {
        if (stopped) return;
        const base = heavy ? 180 : 420;
        const fq = base + height * (heavy ? 45 : 95) + speed * 14;
        f.frequency.setTargetAtTime(Math.min(4200, fq), ctx.currentTime, 0.03);
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
        setTimeout(() => {
          try {
            src.stop();
          } catch (e) {
            /* déjà arrêté */
          }
          src.disconnect();
          f.disconnect();
          g.disconnect();
        }, 260);
      },
    };
  }

  /** « Paf » sec de neige à l'impact. */
  splat(strength = 1) {
    this._noise({ type: 'bandpass', freq: 1300, freqEnd: 500, q: 0.9, dur: 0.11, gain: 0.55 * strength, buffer: 'white' });
    this._noise({ type: 'lowpass', freq: 600, dur: 0.14, gain: 0.35 * strength, buffer: 'pink' });
    this._tone({ freq: 150, freqEnd: 55, dur: 0.13, gain: 0.35 * strength });
  }

  /** Impact sourd sur un enfant. */
  thud() {
    this.splat(1.1);
    this._tone({ freq: 90, freqEnd: 40, dur: 0.22, gain: 0.5 });
    this._tone({ freq: 340, freqEnd: 200, type: 'triangle', dur: 0.18, gain: 0.12, delay: 0.02 });
  }

  /** Tintement cristallin. */
  chime(count = 3, base = 0) {
    const notes = [1320, 1568, 1760, 2093, 2349, 2637, 3136];
    for (let i = 0; i < count; i++) {
      const f = notes[(Math.floor(Math.random() * notes.length) + base) % notes.length];
      this._tone({ freq: f, type: 'sine', dur: 0.9 + Math.random() * 0.5, gain: 0.1, delay: i * 0.055 + Math.random() * 0.03 });
      this._tone({ freq: f * 2.01, type: 'sine', dur: 0.5, gain: 0.035, delay: i * 0.055 });
    }
  }

  iceHit() {
    this.splat(0.8);
    this._noise({ type: 'highpass', freq: 5000, dur: 0.18, gain: 0.25, buffer: 'white' });
    this.chime(4);
  }

  /** Fracas de glace. */
  shatter() {
    this._noise({ type: 'highpass', freq: 3500, freqEnd: 7000, dur: 0.5, gain: 0.45, buffer: 'white' });
    this._noise({ type: 'bandpass', freq: 2200, q: 1.2, dur: 0.3, gain: 0.35, buffer: 'white' });
    this.chime(6, 2);
  }

  blockBreak() {
    this._noise({ type: 'bandpass', freq: 900, freqEnd: 300, q: 0.7, dur: 0.3, gain: 0.45, buffer: 'pink' });
    this._noise({ type: 'highpass', freq: 3000, dur: 0.12, gain: 0.12, buffer: 'white' });
    this._tone({ freq: 110, freqEnd: 45, dur: 0.22, gain: 0.3 });
  }

  boom() {
    this._tone({ freq: 78, freqEnd: 24, dur: 1.1, gain: 0.95 });
    this._noise({ type: 'lowpass', freq: 520, freqEnd: 90, dur: 1.0, gain: 0.9, buffer: 'brown', attack: 0.01 });
    this._noise({ type: 'bandpass', freq: 1200, freqEnd: 300, dur: 0.4, gain: 0.5, buffer: 'white' });
    this.chime(3, 1);
  }

  rumble(dur = 3) {
    this._noise({ type: 'lowpass', freq: 220, freqEnd: 70, dur, gain: 1.0, attack: 0.5, buffer: 'brown', q: 1.2 });
    this._noise({ type: 'bandpass', freq: 600, freqEnd: 200, dur: dur * 0.8, gain: 0.25, attack: 0.4, buffer: 'pink' });
    this._tone({ freq: 48, freqEnd: 30, dur, gain: 0.45, attack: 0.5 });
  }

  flare() {
    this._noise({ type: 'highpass', freq: 3200, dur: 1.4, gain: 0.22, attack: 0.05, buffer: 'white' });
    this._tone({ freq: 700, freqEnd: 2200, type: 'sawtooth', dur: 0.7, gain: 0.06 });
  }

  crit() {
    this._tone({ freq: 1568, type: 'triangle', dur: 0.5, gain: 0.16 });
    this._tone({ freq: 2349, type: 'sine', dur: 0.6, gain: 0.1, delay: 0.06 });
  }

  chimeTurn(team) {
    if (team === 0) {
      this._tone({ freq: 523, type: 'triangle', dur: 0.4, gain: 0.16 });
      this._tone({ freq: 784, type: 'triangle', dur: 0.6, gain: 0.16, delay: 0.14 });
    } else {
      this._tone({ freq: 440, type: 'triangle', dur: 0.4, gain: 0.16 });
      this._tone({ freq: 330, type: 'triangle', dur: 0.7, gain: 0.16, delay: 0.14 });
    }
  }

  /** Cloche de fin de récré. */
  bell() {
    for (let k = 0; k < 5; k++) {
      const d = k * 0.62;
      const base = 880;
      const partials = [
        [1, 0.32, 2.2],
        [2.76, 0.18, 1.2],
        [5.4, 0.1, 0.7],
        [8.93, 0.05, 0.4],
        [0.5, 0.2, 2.6],
      ];
      partials.forEach(([m, g, dec]) =>
        this._tone({ freq: base * m, type: 'sine', dur: dec, gain: g, attack: 0.002, delay: d }),
      );
    }
  }

  dispose() {
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (e) {
        /* ignore */
      }
    }
    this.ctx = null;
  }
}

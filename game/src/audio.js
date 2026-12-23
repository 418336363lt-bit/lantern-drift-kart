// Gentle WebAudio: soft plucked pentatonic loop, quiet engine, item chimes.
// Everything is synthesised; no audio files, nothing harsh or buzzy.
export class GameAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.noteStep = 0; this.nextNote = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    // Engine: a low triangle through a soft low-pass, kept quiet.
    this.engine = this.ctx.createOscillator(); this.engine.type = 'triangle';
    this.engine.frequency.value = 52;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 320;
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
    this.engine.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engine.start();
    this.nextNote = this.ctx.currentTime + 0.1;
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
  pluck(freq, when, vol = 0.11, dur = 0.5) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, when + dur);
    o.connect(g).connect(this.master); o.start(when); o.stop(when + dur + 0.05);
  }
  update(speed01, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engine.frequency.setTargetAtTime(50 + speed01 * 74, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.028 + speed01 * 0.03 : 0, t, 0.12);
    // A calm festival melody in D pentatonic, one pluck every beat.
    const scale = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25];
    const tune = [0, 2, 4, 3, 2, 1, 2, -1, 0, 2, 4, 5, 4, 3, 2, 1];
    while (this.nextNote < t + 0.35) {
      const step = tune[this.noteStep % tune.length];
      if (step >= 0 && racing) this.pluck(scale[step], this.nextNote, 0.055, 0.65);
      if (this.noteStep % 8 === 0 && racing) this.pluck(146.83, this.nextNote, 0.07, 1.1);
      this.noteStep++; this.nextNote += 0.42;
    }
  }
  chime(kind) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (kind === 'pickup') [659.25, 880, 1174.66].forEach((f, i) => this.pluck(f, t + i * 0.07, 0.1, 0.4));
    else if (kind === 'boost' || kind === 'drift-boost' || kind === 'pad') [440, 587.33, 880].forEach((f, i) => this.pluck(f, t + i * 0.05, 0.09, 0.45));
    else if (kind === 'spin' || kind === 'hit') [392, 311.13, 261.63].forEach((f, i) => this.pluck(f, t + i * 0.09, 0.1, 0.4));
    else if (kind === 'lap') [587.33, 880].forEach((f, i) => this.pluck(f, t + i * 0.1, 0.11, 0.55));
    else if (kind === 'finish') [587.33, 739.99, 880, 1174.66].forEach((f, i) => this.pluck(f, t + i * 0.13, 0.12, 0.8));
    else if (kind === 'launch') [880, 1174.66, 1567.98].forEach((f, i) => this.pluck(f, t + i * 0.05, 0.1, 0.35));
    else if (kind === 'shield') [523.25, 783.99].forEach((f, i) => this.pluck(f, t + i * 0.08, 0.1, 0.6));
    else if (kind === 'slick') [659.25, 493.88, 329.63].forEach((f, i) => this.pluck(f, t + i * 0.06, 0.09, 0.4));
    else if (kind === 'checkpoint') this.pluck(1046.5, t, 0.09, 0.35);
    else if (kind === 'missed' || kind === 'penalty') [311.13, 233.08].forEach((f, i) => this.pluck(f, t + i * 0.11, 0.12, 0.45));
    else if (kind === 'count') this.pluck(440, t, 0.12, 0.3);
    else if (kind === 'go') this.pluck(880, t, 0.14, 0.6);
  }
}

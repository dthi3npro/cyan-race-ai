// Procedural Web Audio Synthesizer for FAnRoC Cyan Race (100% offline, zero MP3 assets)
export class SoundFX {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensure() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(val) {
    this.enabled = !!val;
  }

  tone(freq, dur = 0.12, type = "sine", vol = 0.16, slideTo = null, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playLaneSwitch() {
    this.tone(260, 0.09, "triangle", 0.11, 520);
  }

  playTick(urgent = false) {
    this.tone(urgent ? 880 : 620, 0.055, "square", urgent ? 0.1 : 0.05);
  }

  playHoldBeep(step) {
    const freqs = [440, 554, 659, 880];
    this.tone(freqs[Math.min(step, freqs.length - 1)], 0.11, "sine", 0.14);
  }

  playRaceStart() {
    this.tone(440, 0.12, "sawtooth", 0.14, null, 0.0);
    this.tone(554, 0.12, "sawtooth", 0.14, null, 0.12);
    this.tone(659, 0.14, "sawtooth", 0.15, null, 0.24);
    this.tone(880, 0.34, "triangle", 0.18, 1046, 0.38);
  }

  playCorrect(streak = 1) {
    const boost = Math.min(streak - 1, 6) * 45;
    this.tone(523 + boost, 0.1, "triangle", 0.17, null, 0.0);
    this.tone(659 + boost, 0.12, "triangle", 0.17, null, 0.08);
    this.tone(784 + boost, 0.22, "sine", 0.2, 988 + boost, 0.16);
  }

  playWrong() {
    this.tone(220, 0.18, "sawtooth", 0.15, 130, 0.0);
    this.tone(160, 0.28, "sawtooth", 0.15, 95, 0.14);
  }

  playShieldBlock() {
    this.tone(360, 0.12, "sine", 0.18, 720, 0.0);
    this.tone(720, 0.22, "triangle", 0.16, 480, 0.1);
  }

  playChestOpen() {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((n, i) => {
      this.tone(n, 0.14, "triangle", 0.15, null, i * 0.065);
    });
  }

  playBossWarning() {
    this.tone(180, 0.22, "sawtooth", 0.15, 140, 0.0);
    this.tone(240, 0.22, "sawtooth", 0.15, 180, 0.24);
    this.tone(300, 0.32, "sawtooth", 0.16, 220, 0.48);
  }

  playVictory() {
    const melody = [523, 659, 784, 1046, 784, 1046, 1318];
    const times = [0, 0.11, 0.22, 0.34, 0.5, 0.62, 0.76];
    melody.forEach((f, i) => {
      this.tone(f, i === melody.length - 1 ? 0.5 : 0.14, "triangle", 0.18, null, times[i]);
    });
  }

  playCoin(combo = 1) {
    const pitch = 780 + Math.min(combo, 12) * 35;
    this.tone(pitch, 0.08, "sine", 0.14, pitch * 1.25);
  }

  playPowerup() {
    this.tone(440, 0.1, "triangle", 0.15, 660, 0);
    this.tone(660, 0.14, "triangle", 0.16, 990, 0.09);
  }

  playSmash() {
    this.tone(180, 0.16, "sawtooth", 0.18, 520);
  }
}

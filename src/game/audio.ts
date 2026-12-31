/**
 * Procedural Web Audio synthesizer for retro 16-bit inspired arcade racing SFX.
 * Zero external audio files required.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private starInterval: number | null = null;
  private muted = false;
  private initialized = false;

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.35;
      this.masterGain.connect(this.ctx.destination);

      // Continuous soft engine synth
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 340;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();

      this.initialized = true;
    } catch {
      // AudioContext blocked or unsupported
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
    if (muted) this.stopStarMusic();
  }

  isMuted() {
    return this.muted;
  }

  updateEngine(speedRatio: number, isDrifting: boolean, isBoosting: boolean, active: boolean) {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const clamped = Math.max(0, Math.min(1.5, speedRatio));
    const baseFreq = 58 + clamped * 145 + (isBoosting ? 42 : 0) + (isDrifting ? 18 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.055 + Math.min(0.05, clamped * 0.04), now, 0.06);
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'square',
    volume = 0.2,
    delay = 0,
  ) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCountdown(go: boolean) {
    if (go) {
      this.playTone(880, 1046, 0.28, 'square', 0.25);
      this.playTone(1318, 1568, 0.35, 'triangle', 0.22, 0.04);
    } else {
      this.playTone(440, 440, 0.16, 'square', 0.18);
    }
  }

  playHop() {
    this.playTone(190, 420, 0.11, 'triangle', 0.2);
  }

  playJumpPad() {
    this.playTone(220, 920, 0.28, 'sawtooth', 0.2);
    this.playTone(330, 1180, 0.25, 'triangle', 0.18, 0.04);
  }

  playFeather() {
    this.playTone(440, 1320, 0.22, 'sine', 0.22);
    this.playTone(660, 1760, 0.22, 'triangle', 0.16, 0.05);
  }

  playBoost(level = 1) {
    const start = level >= 2 ? 320 : 240;
    const end = level >= 2 ? 980 : 720;
    this.playTone(start, end, 0.24, 'sawtooth', 0.2);
    this.playTone(start * 1.5, end * 1.25, 0.22, 'triangle', 0.15, 0.05);
  }

  playDriftSpark(level: number) {
    const f = level >= 2 ? 960 : 640;
    this.playTone(f, f * 1.35, 0.09, 'square', 0.12);
  }

  playCoin() {
    this.playTone(988, 988, 0.07, 'square', 0.16);
    this.playTone(1319, 1319, 0.18, 'square', 0.16, 0.06);
  }

  playItemTick() {
    this.playTone(580 + Math.random() * 260, 420, 0.045, 'square', 0.09);
  }

  playItemReady() {
    this.playTone(523, 523, 0.07, 'triangle', 0.18);
    this.playTone(659, 659, 0.07, 'triangle', 0.18, 0.06);
    this.playTone(784, 784, 0.14, 'triangle', 0.2, 0.12);
  }

  playShellLaunch() {
    this.playTone(360, 120, 0.14, 'sawtooth', 0.22);
    this.playTone(520, 220, 0.1, 'square', 0.12, 0.02);
  }

  playDropHazard() {
    this.playTone(280, 160, 0.12, 'triangle', 0.18);
  }

  playHit() {
    this.playTone(220, 58, 0.28, 'sawtooth', 0.28);
    this.playTone(160, 40, 0.3, 'square', 0.2, 0.04);
  }

  playWallBump() {
    this.playTone(130, 65, 0.09, 'triangle', 0.18);
  }

  playLightning() {
    this.playTone(880, 75, 0.48, 'sawtooth', 0.3);
    this.playTone(1200, 90, 0.42, 'square', 0.18, 0.05);
    this.playTone(620, 55, 0.45, 'triangle', 0.22, 0.12);
  }

  playFall() {
    this.playTone(520, 110, 0.52, 'sawtooth', 0.2);
  }

  playRescue() {
    this.playTone(440, 440, 0.08, 'square', 0.14);
    this.playTone(587, 587, 0.08, 'square', 0.14, 0.1);
    this.playTone(659, 659, 0.12, 'square', 0.14, 0.2);
  }

  playLap(finalLap: boolean) {
    if (finalLap) {
      this.playTone(523, 523, 0.09, 'square', 0.18);
      this.playTone(659, 659, 0.09, 'square', 0.18, 0.09);
      this.playTone(784, 784, 0.09, 'square', 0.18, 0.18);
      this.playTone(1046, 1046, 0.28, 'square', 0.22, 0.27);
    } else {
      this.playTone(587, 587, 0.09, 'triangle', 0.18);
      this.playTone(880, 880, 0.2, 'triangle', 0.2, 0.09);
    }
  }

  playFinish(isWin: boolean) {
    this.stopStarMusic();
    const notes = isWin
      ? [523, 659, 784, 1046, 784, 1046]
      : [440, 523, 659, 587];
    notes.forEach((n, i) => {
      this.playTone(n, n, i === notes.length - 1 ? 0.42 : 0.11, 'square', 0.18, i * 0.11);
    });
  }

  startStarMusic() {
    this.stopStarMusic();
    if (this.muted || !this.ctx) return;
    const seq = [523, 659, 784, 659, 587, 740, 880, 740];
    let idx = 0;
    this.starInterval = window.setInterval(() => {
      if (this.muted) return;
      this.playTone(seq[idx % seq.length], seq[idx % seq.length], 0.085, 'square', 0.11);
      idx++;
    }, 105);
  }

  stopStarMusic() {
    if (this.starInterval !== null) {
      window.clearInterval(this.starInterval);
      this.starInterval = null;
    }
  }

  dispose() {
    this.stopStarMusic();
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
    this.initialized = false;
  }
}

export const soundEngine = new SoundEngine();

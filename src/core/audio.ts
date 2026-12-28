/** Lightweight procedural Web Audio API sound & ambience synthesizer */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private muted = false;
  private volume = 0.55;
  private lastStepTime = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Ambient city / stadium noise bed
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 1.6;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      this.ambientFilter = this.ctx.createBiquadFilter();
      this.ambientFilter.type = 'lowpass';
      this.ambientFilter.frequency.value = 380;

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0.05;

      noise.connect(this.ambientFilter);
      this.ambientFilter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterGain);
      noise.start();

      // Car engine oscillator
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 58;
      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 220;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(engFilter);
      engFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();
    } catch {
      this.ctx = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public updateAmbience(mode: 'city' | 'interior' | 'stadium' | 'secret' | 'rain'): void {
    if (!this.ctx || !this.ambientFilter || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    if (mode === 'interior') {
      this.ambientFilter.frequency.setTargetAtTime(200, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.025, now, 0.25);
    } else if (mode === 'stadium') {
      this.ambientFilter.frequency.setTargetAtTime(950, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.11, now, 0.25);
    } else if (mode === 'rain') {
      this.ambientFilter.frequency.setTargetAtTime(1600, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.12, now, 0.25);
    } else if (mode === 'secret') {
      this.ambientFilter.frequency.setTargetAtTime(280, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.09, now, 0.25);
    } else {
      this.ambientFilter.frequency.setTargetAtTime(420, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.055, now, 0.25);
    }
  }

  public updateEngine(active: boolean, speedRatio: number): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(active ? 0.045 + speedRatio * 0.04 : 0, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 95, now, 0.08);
  }

  public playFootstep(sprinting: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const interval = sprinting ? 0.26 : 0.4;
    if (now - this.lastStepTime < interval) return;
    this.lastStepTime = now;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95 + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(40, now + 0.06);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playTone(freq: number, duration: number, type: OscillatorType = 'sine', gain = 0.09, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playPhonePing(): void {
    this.playTone(784, 0.14, 'sine', 0.09, 0);
    this.playTone(1046, 0.22, 'sine', 0.08, 0.1);
  }

  public playCash(): void {
    this.playTone(660, 0.1, 'triangle', 0.08, 0);
    this.playTone(990, 0.12, 'triangle', 0.08, 0.07);
    this.playTone(1320, 0.22, 'sine', 0.08, 0.14);
  }

  public playMissionComplete(): void {
    this.playTone(523, 0.16, 'triangle', 0.09, 0);
    this.playTone(659, 0.16, 'triangle', 0.09, 0.1);
    this.playTone(784, 0.16, 'triangle', 0.09, 0.2);
    this.playTone(1046, 0.38, 'triangle', 0.1, 0.32);
  }

  public playWhistle(): void {
    this.playTone(2300, 0.18, 'sine', 0.06, 0);
    this.playTone(2480, 0.22, 'sine', 0.05, 0.06);
  }

  public playGoalRoar(): void {
    this.playTone(196, 0.45, 'sawtooth', 0.06, 0);
    this.playTone(261, 0.55, 'sawtooth', 0.06, 0.08);
    this.playTone(523, 0.65, 'triangle', 0.08, 0.15);
    this.playTone(659, 0.75, 'triangle', 0.08, 0.25);
  }

  public playCrisisRing(): void {
    this.playTone(440, 0.18, 'square', 0.04, 0);
    this.playTone(587, 0.18, 'square', 0.04, 0.22);
    this.playTone(440, 0.18, 'square', 0.04, 0.46);
  }

  public playJump(): void {
    this.playTone(180, 0.11, 'sine', 0.05, 0);
    this.playTone(260, 0.1, 'sine', 0.04, 0.04);
  }
}

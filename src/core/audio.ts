import type { RadioStation } from './types';

/** Lightweight procedural Web Audio API sound, ambience, GTA SFX & 4-station radio synthesizer */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private heliOsc: OscillatorNode | null = null;
  private heliGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private driftGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private muted = false;
  private volume = 0.55;
  private lastStepTime = 0;
  private sirenPhase = 0;
  private radioStation: RadioStation = 'off';
  private radioTimer: number | null = null;
  private radioStep = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Shared looped pink-ish noise buffer (ambience + drift + nitro)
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

      // Drift tire screech noise
      const dNoise = this.ctx.createBufferSource();
      dNoise.buffer = noiseBuffer;
      dNoise.loop = true;
      const dFilter = this.ctx.createBiquadFilter();
      dFilter.type = 'bandpass';
      dFilter.frequency.value = 1450;
      dFilter.Q.value = 6.5;
      this.driftGain = this.ctx.createGain();
      this.driftGain.gain.value = 0;
      dNoise.connect(dFilter);
      dFilter.connect(this.driftGain);
      this.driftGain.connect(this.masterGain);
      dNoise.start();

      // Nitro jet roar
      const nNoise = this.ctx.createBufferSource();
      nNoise.buffer = noiseBuffer;
      nNoise.loop = true;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.value = 680;
      nFilter.Q.value = 1.2;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nNoise.connect(nFilter);
      nFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nNoise.start();

      // Car / Boat engine oscillator
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 58;
      const engFilter = this.ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 240;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(engFilter);
      engFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();

      // Helicopter rotor thump
      this.heliOsc = this.ctx.createOscillator();
      this.heliOsc.type = 'triangle';
      this.heliOsc.frequency.value = 26;
      const hFilter = this.ctx.createBiquadFilter();
      hFilter.type = 'lowpass';
      hFilter.frequency.value = 130;
      this.heliGain = this.ctx.createGain();
      this.heliGain.gain.value = 0;
      this.heliOsc.connect(hFilter);
      hFilter.connect(this.heliGain);
      this.heliGain.connect(this.masterGain);
      this.heliOsc.start();

      // Police siren oscillator
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'square';
      this.sirenOsc.frequency.value = 680;
      const sFilter = this.ctx.createBiquadFilter();
      sFilter.type = 'lowpass';
      sFilter.frequency.value = 1600;
      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.sirenOsc.connect(sFilter);
      sFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      if (this.radioStation !== 'off') this.startRadioLoop();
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

  public setRadioStation(station: RadioStation): void {
    this.radioStation = station;
    this.radioStep = 0;
    if (this.radioTimer) {
      clearInterval(this.radioTimer);
      this.radioTimer = null;
    }
    if (station !== 'off' && this.ctx) {
      this.startRadioLoop();
    }
  }

  private startRadioLoop(): void {
    if (this.radioTimer) clearInterval(this.radioTimer);
    const ms = this.radioStation === 'chill' ? 280 : this.radioStation === 'synth' ? 175 : 210;
    const bassStadium = [110, 110, 130.8, 110, 146.8, 146.8, 130.8, 98];
    const leadStadium = [440, 0, 523.3, 0, 587.3, 523.3, 440, 392];
    const bassChill = [130.8, 0, 146.8, 0, 164.8, 0, 110, 0];
    const leadChill = [329.6, 392, 493.9, 0, 440, 392, 329.6, 261.6];
    const bassSynth = [82.4, 82.4, 98, 98, 110, 110, 123.5, 98];
    const leadSynth = [329.6, 493.9, 392, 659.3, 587.3, 493.9, 392, 440];

    this.radioTimer = window.setInterval(() => {
      if (!this.ctx || this.muted || this.radioStation === 'off') return;
      const i = this.radioStep % 8;
      this.radioStep++;

      if (this.radioStation === 'stadium') {
        if (i % 2 === 0) this.playTone(95, 0.08, 'sine', 0.09); // kick
        this.playTone(bassStadium[i], 0.16, 'sawtooth', 0.025);
        if (leadStadium[i]) this.playTone(leadStadium[i], 0.14, 'triangle', 0.032);
      } else if (this.radioStation === 'chill') {
        if (i === 0 || i === 4) this.playTone(72, 0.12, 'sine', 0.06);
        if (bassChill[i]) this.playTone(bassChill[i], 0.24, 'sine', 0.035);
        if (leadChill[i]) this.playTone(leadChill[i], 0.25, 'sine', 0.028);
      } else if (this.radioStation === 'synth') {
        if (i % 2 === 0) this.playTone(110, 0.06, 'sine', 0.08);
        this.playTone(bassSynth[i], 0.14, 'sawtooth', 0.03);
        this.playTone(leadSynth[i], 0.11, 'square', 0.018);
      }
    }, ms);
  }

  public updateAmbience(mode: 'city' | 'interior' | 'stadium' | 'secret' | 'rain' | 'beach'): void {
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
    } else if (mode === 'beach') {
      this.ambientFilter.frequency.setTargetAtTime(620, now, 0.25);
      this.ambientGain.gain.setTargetAtTime(0.095, now, 0.25);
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
    this.engineGain.gain.setTargetAtTime(active ? 0.042 + speedRatio * 0.055 : 0, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 135, now, 0.08);
  }

  public updateHeli(active: boolean, thrustRatio: number): void {
    if (!this.ctx || !this.heliGain || !this.heliOsc) return;
    const now = this.ctx.currentTime;
    this.heliGain.gain.setTargetAtTime(active ? 0.1 + thrustRatio * 0.05 : 0, now, 0.08);
    this.heliOsc.frequency.setTargetAtTime(16 + thrustRatio * 14, now, 0.08);
  }

  public updateDrift(active: boolean): void {
    if (!this.ctx || !this.driftGain) return;
    this.driftGain.gain.setTargetAtTime(active ? 0.065 : 0, this.ctx.currentTime, 0.06);
  }

  public updateNitro(active: boolean): void {
    if (!this.ctx || !this.nitroGain) return;
    this.nitroGain.gain.setTargetAtTime(active ? 0.11 : 0, this.ctx.currentTime, 0.05);
  }

  public updateSiren(active: boolean): void {
    if (!this.ctx || !this.sirenGain || !this.sirenOsc) return;
    const now = this.ctx.currentTime;
    if (!active) {
      this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    this.sirenPhase += 0.18;
    const freq = Math.sin(this.sirenPhase) > 0 ? 780 : 590;
    this.sirenGain.gain.setTargetAtTime(0.022, now, 0.06);
    this.sirenOsc.frequency.setTargetAtTime(freq, now, 0.06);
  }

  public playHorn(): void {
    this.playTone(349, 0.22, 'sawtooth', 0.05, 0);
    this.playTone(440, 0.22, 'sawtooth', 0.05, 0);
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

  public playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.09,
    delay = 0
  ): void {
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

  public playCollect(): void {
    this.playTone(880, 0.09, 'sine', 0.09, 0);
    this.playTone(1174, 0.12, 'triangle', 0.09, 0.07);
    this.playTone(1760, 0.24, 'sine', 0.08, 0.14);
  }

  public playStunt(): void {
    this.playTone(440, 0.12, 'triangle', 0.1, 0);
    this.playTone(554, 0.12, 'triangle', 0.1, 0.09);
    this.playTone(659, 0.14, 'triangle', 0.1, 0.18);
    this.playTone(880, 0.4, 'sawtooth', 0.07, 0.27);
  }

  public playFlash(): void {
    this.playTone(1650, 0.06, 'square', 0.05, 0);
    this.playTone(1950, 0.12, 'sine', 0.06, 0.05);
  }

  public playCheckpoint(): void {
    this.playTone(587, 0.1, 'triangle', 0.09, 0);
    this.playTone(880, 0.18, 'triangle', 0.09, 0.08);
  }

  public playBusted(): void {
    this.playTone(300, 0.24, 'sawtooth', 0.08, 0);
    this.playTone(210, 0.45, 'sawtooth', 0.08, 0.2);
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

  public playThunder(): void {
    this.playTone(58, 0.9, 'sawtooth', 0.09, 0);
    this.playTone(42, 1.3, 'triangle', 0.11, 0.12);
    this.playTone(92, 0.35, 'square', 0.03, 0);
  }

  public playFirework(): void {
    this.playTone(140, 0.22, 'sawtooth', 0.07, 0);
    this.playTone(620 + Math.random() * 480, 0.16, 'triangle', 0.05, 0.05);
    this.playTone(1180 + Math.random() * 520, 0.2, 'sine', 0.04, 0.1);
  }

  public playCannon(): void {
    this.playTone(125, 0.22, 'sawtooth', 0.11, 0);
    this.playTone(62, 0.32, 'sine', 0.13, 0.02);
    this.playTone(520, 0.1, 'triangle', 0.06, 0);
  }
}

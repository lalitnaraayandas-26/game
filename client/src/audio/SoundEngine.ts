import type { VehicleClassId } from '@apex-horizon/shared';
import { useSettingsStore } from '../state/settingsStore';

const CLASS_BASE_FREQ: Record<VehicleClassId, number> = {
  sports: 64,
  supercar: 86,
  muscle: 48,
  sedan: 56,
  suv: 46,
  racing: 92,
};

interface EngineVoice {
  oscSaw: OscillatorNode;
  oscTri: OscillatorNode;
  filter: BiquadFilterNode;
  shaper: WaveShaperNode;
  panner: StereoPannerNode | null;
  gain: GainNode;
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
  }
  return buffer;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private engines = new Map<0 | 1, EngineVoice>();

  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;
  private ambienceGain: GainNode | null = null;

  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private lastCollisionAt = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (this.ctx) return this.ctx;

    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;

    try {
      const ctx = new Ctor();
      const masterGain = ctx.createGain();
      const engineBus = ctx.createGain();
      const sfxBus = ctx.createGain();
      const musicBus = ctx.createGain();

      engineBus.connect(masterGain);
      sfxBus.connect(masterGain);
      musicBus.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = masterGain;
      this.engineBus = engineBus;
      this.sfxBus = sfxBus;
      this.musicBus = musicBus;
      this.noiseBuffer = createNoiseBuffer(ctx, 2);

      this.setupNoiseLoops(ctx);
      this.applyVolumes();
      return ctx;
    } catch {
      return null;
    }
  }

  private setupNoiseLoops(ctx: AudioContext): void {
    if (!this.noiseBuffer || !this.sfxBus) return;

    // Tire screech bandpass noise
    const screechSource = ctx.createBufferSource();
    screechSource.buffer = this.noiseBuffer;
    screechSource.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1220;
    screechFilter.Q.value = 3.2;

    const screechGain = ctx.createGain();
    screechGain.gain.value = 0;

    screechSource.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(this.sfxBus);
    screechSource.start();

    this.screechSource = screechSource;
    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    // Wind / rain ambience lowpass noise
    const ambienceSource = ctx.createBufferSource();
    ambienceSource.buffer = this.noiseBuffer;
    ambienceSource.loop = true;

    const ambienceFilter = ctx.createBiquadFilter();
    ambienceFilter.type = 'lowpass';
    ambienceFilter.frequency.value = 450;

    const ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0;

    ambienceSource.connect(ambienceFilter);
    ambienceFilter.connect(ambienceGain);
    ambienceGain.connect(this.sfxBus);
    ambienceSource.start();

    this.ambienceSource = ambienceSource;
    this.ambienceFilter = ambienceFilter;
    this.ambienceGain = ambienceGain;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.applyVolumes();
  }

  applyVolumes(): void {
    const { audio } = useSettingsStore.getState();
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || !this.engineBus || !this.sfxBus || !this.musicBus) {
      return;
    }
    const t = ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(Math.max(0, audio.masterVolume), t, 0.03);
    this.engineBus.gain.setTargetAtTime(Math.max(0, audio.engineVolume), t, 0.03);
    this.sfxBus.gain.setTargetAtTime(Math.max(0, audio.sfxVolume), t, 0.03);
    const musicLevel = audio.musicMuted ? 0 : Math.max(0, audio.musicVolume);
    this.musicBus.gain.setTargetAtTime(musicLevel, t, 0.05);
  }

  private getOrCreateEngineVoice(slot: 0 | 1): EngineVoice | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.engineBus) return null;

    const existing = this.engines.get(slot);
    if (existing) return existing;

    const oscSaw = ctx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.value = 55;

    const oscTri = ctx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.value = 110;

    const shaper = ctx.createWaveShaper();
    shaper.curve = makeDistortionCurve(14);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    filter.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    let panner: StereoPannerNode | null = null;
    if (typeof ctx.createStereoPanner === 'function') {
      panner = ctx.createStereoPanner();
      panner.pan.value = 0;
    }

    oscSaw.connect(shaper);
    oscTri.connect(shaper);
    shaper.connect(filter);
    filter.connect(gain);
    if (panner) {
      gain.connect(panner);
      panner.connect(this.engineBus);
    } else {
      gain.connect(this.engineBus);
    }

    oscSaw.start();
    oscTri.start();

    const voice: EngineVoice = {
      oscSaw,
      oscTri,
      filter,
      shaper,
      panner,
      gain,
    };
    this.engines.set(slot, voice);
    return voice;
  }

  updateEngine(
    slot: 0 | 1,
    rpmNormalized: number,
    throttle: number,
    vehicleClass: VehicleClassId,
    isSplitScreen = false,
    nitroActive = false,
  ): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const voice = this.getOrCreateEngineVoice(slot);
    if (!voice) return;

    this.applyVolumes();
    const t = ctx.currentTime;
    const rpmClamped = Math.min(1, Math.max(0, rpmNormalized));
    const baseFreq = CLASS_BASE_FREQ[vehicleClass] ?? 64;
    const nitroBoost = nitroActive ? 1.12 : 1.0;
    const freq = baseFreq * (0.75 + rpmClamped * 2.6) * nitroBoost;

    voice.oscSaw.frequency.setTargetAtTime(freq, t, 0.04);
    voice.oscTri.frequency.setTargetAtTime(freq * 1.99, t, 0.04);
    voice.filter.frequency.setTargetAtTime(
      260 + rpmClamped * 1450 + throttle * 500 + (nitroActive ? 400 : 0),
      t,
      0.05,
    );
    voice.gain.gain.setTargetAtTime(
      0.06 + throttle * 0.09 + rpmClamped * 0.06,
      t,
      0.05,
    );

    if (voice.panner) {
      const targetPan = isSplitScreen ? (slot === 0 ? -0.35 : 0.35) : 0;
      voice.panner.pan.setTargetAtTime(targetPan, t, 0.06);
    }
  }

  silenceEngine(slot: 0 | 1): void {
    const ctx = this.ctx;
    const voice = this.engines.get(slot);
    if (!ctx || !voice) return;
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
  }

  updateScreech(lateralSlip: number, speedKmh: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.screechGain || !this.screechFilter) {
      return;
    }
    const t = ctx.currentTime;
    if (lateralSlip > 0.25 && speedKmh > 14) {
      const intensity = Math.min(1, (lateralSlip - 0.25) / 0.75) * Math.min(1, speedKmh / 65);
      this.screechFilter.frequency.setTargetAtTime(980 + intensity * 560, t, 0.04);
      this.screechGain.gain.setTargetAtTime(intensity * 0.22, t, 0.04);
    } else {
      this.screechGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  updateAmbience(speedKmh: number, isRaining: boolean): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.ambienceGain || !this.ambienceFilter) {
      return;
    }
    const t = ctx.currentTime;
    const windRatio = Math.min(1, Math.max(0, speedKmh / 240));
    const rainBoost = isRaining ? 0.08 : 0;
    const targetGain = windRatio * 0.1 + rainBoost;
    const targetFreq = 320 + windRatio * 950 + (isRaining ? 650 : 0);
    this.ambienceFilter.frequency.setTargetAtTime(targetFreq, t, 0.08);
    this.ambienceGain.gain.setTargetAtTime(targetGain, t, 0.08);
  }

  stopAllDrivingLoops(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const voice of this.engines.values()) {
      voice.gain.gain.setTargetAtTime(0, t, 0.04);
    }
    if (this.screechGain) {
      this.screechGain.gain.setTargetAtTime(0, t, 0.04);
    }
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(0, t, 0.04);
    }
  }

  playCollision(impulse: number): void {
    if (impulse <= 500) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastCollisionAt < 95) return;
    this.lastCollisionAt = nowMs;

    this.applyVolumes();
    const strength = Math.min(1, (impulse - 500) / 4500);
    const t = ctx.currentTime;

    // Low-frequency thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + strength * 40, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.19);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.18 + strength * 0.34, t);
    thudGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    osc.connect(thudGain);
    thudGain.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.24);

    // Metallic crunch burst
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(650 + strength * 900, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.09 + strength * 0.2, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.sfxBus);
      noise.start(t);
      noise.stop(t + 0.15);
    }
  }

  playUiClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.applyVolumes();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.045);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  playUiHover(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    this.applyVolumes();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  playCountdownTone(isGo: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.applyVolumes();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = isGo ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, t);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isGo ? 2400 : 1400;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.42 : 0.2));

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + (isGo ? 0.45 : 0.22));
  }

  playCheckpointChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    this.applyVolumes();
    const t = ctx.currentTime;
    const notes = [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.055);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, t + i * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.055 + 0.16);

      osc.connect(g);
      g.connect(this.sfxBus!);
      osc.start(t + i * 0.055);
      osc.stop(t + i * 0.055 + 0.18);
    });
  }

  playLapFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;
    this.applyVolumes();
    const t = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + i * 0.075);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, t + i * 0.075);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.075 + 0.26);

      osc.connect(g);
      g.connect(this.sfxBus!);
      osc.start(t + i * 0.075);
      osc.stop(t + i * 0.075 + 0.28);
    });
  }

  startMusic(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBus) return;
    if (this.musicTimer) return;
    this.applyVolumes();

    // 118 BPM sixteenth-note step = 60 / 118 / 4 s (~127.1 ms)
    const stepMs = (60 / 118 / 4) * 1000;
    const bassPattern = [55, 55, 65.41, 55, 73.42, 73.42, 82.41, 65.41];
    const arpPattern = [220, 261.63, 329.63, 392.0, 440, 392.0, 329.63, 293.66];

    this.musicTimer = setInterval(() => {
      const { audio } = useSettingsStore.getState();
      if (audio.musicMuted || audio.musicVolume <= 0.001 || audio.masterVolume <= 0.001) {
        return;
      }
      if (!this.ctx || this.ctx.state !== 'running' || !this.musicBus) return;

      const t = this.ctx.currentTime;
      const step = this.musicStep++;

      // Bassline every 2nd step (8th notes)
      if (step % 2 === 0) {
        const bassFreq = bassPattern[(step / 2) % bassPattern.length];
        const bassOsc = this.ctx.createOscillator();
        bassOsc.type = 'sawtooth';
        bassOsc.frequency.setValueAtTime(bassFreq, t);

        const bassFilter = this.ctx.createBiquadFilter();
        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(340, t);

        const bassGain = this.ctx.createGain();
        bassGain.gain.setValueAtTime(0.16, t);
        bassGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

        bassOsc.connect(bassFilter);
        bassFilter.connect(bassGain);
        bassGain.connect(this.musicBus);
        bassOsc.start(t);
        bassOsc.stop(t + 0.23);
      }

      // Synth arp on 16th notes
      const arpFreq = arpPattern[step % arpPattern.length];
      const arpOsc = this.ctx.createOscillator();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(arpFreq, t);

      const arpGain = this.ctx.createGain();
      arpGain.gain.setValueAtTime(0.075, t);
      arpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      arpOsc.connect(arpGain);
      arpGain.connect(this.musicBus);
      arpOsc.start(t);
      arpOsc.stop(t + 0.12);
    }, stepMs);
  }

  stopMusic(): void {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  syncMusicState(shouldPlay: boolean): void {
    this.applyVolumes();
    const { audio } = useSettingsStore.getState();
    if (shouldPlay && !audio.musicMuted && audio.musicVolume > 0) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  dispose(): void {
    this.stopMusic();
    this.stopAllDrivingLoops();
    if (this.screechSource) {
      try {
        this.screechSource.stop();
      } catch {
        // ignore
      }
    }
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
      } catch {
        // ignore
      }
    }
    for (const voice of this.engines.values()) {
      try {
        voice.oscSaw.stop();
        voice.oscTri.stop();
      } catch {
        // ignore
      }
    }
    this.engines.clear();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}

export const soundEngine = new SoundEngine();

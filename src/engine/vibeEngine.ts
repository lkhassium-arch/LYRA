/**
 * UniversalVibeEngine
 * Framework-agnostic Web Audio API analyzer that attaches to any sound source
 * (microphone, system/tab audio, HTMLMediaElement, or Web Audio AudioNode)
 * and streams normalized musical energy, beat impulses, BPM, and spectrum bins.
 */

import { DEFAULT_ENGINE_CONFIG, type VibeEngineConfig, type VibeMetrics } from './vibeTypes';

const SPECTRUM_BANDS = 32;

export class UniversalVibeEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: AudioNode | null = null;
  private mediaElementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private ownedStream: MediaStream | null = null;
  private freqBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));
  private spectrum = new Float32Array(SPECTRUM_BANDS);
  private config: VibeEngineConfig;

  private isActive = false;
  private beatEnergyHistory: number[] = [];
  private beatDecay = 0;
  private lastBeatTime = 0;
  private beatIntervals: number[] = [];
  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothEnergy = 0;
  private smoothBrightness = 0.5;
  private currentBpm = 0;

  constructor(config: Partial<VibeEngineConfig> = {}) {
    this.config = { ...DEFAULT_ENGINE_CONFIG, ...config };
  }

  public getAudioContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = this.config.fftSize;
      this.analyser.smoothingTimeConstant = this.config.smoothing;
      this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return this.ctx;
  }

  public updateConfig(next: Partial<VibeEngineConfig>): void {
    this.config = { ...this.config, ...next };
    if (this.analyser) {
      if (this.analyser.fftSize !== this.config.fftSize) {
        this.analyser.fftSize = this.config.fftSize;
        this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      }
      this.analyser.smoothingTimeConstant = this.config.smoothing;
    }
  }

  public async resume(): Promise<void> {
    const ctx = this.getAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  private detachSource(stopTracks: boolean): void {
    if (this.sourceNode && this.analyser) {
      try {
        this.sourceNode.disconnect(this.analyser);
      } catch {
        // Node may already be disconnected
      }
    }
    this.sourceNode = null;
    if (stopTracks && this.ownedStream) {
      this.ownedStream.getTracks().forEach((track) => track.stop());
      this.ownedStream = null;
    }
  }

  /**
   * Connects the live device microphone via getUserMedia.
   * Does not route microphone back to speakers to prevent feedback howling.
   */
  public async connectMicrophone(): Promise<MediaStream> {
    this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const ctx = this.getAudioContext();
    await this.resume();
    const node = ctx.createMediaStreamSource(stream);
    node.connect(this.analyser!);
    this.ownedStream = stream;
    this.sourceNode = node;
    this.isActive = true;
    return stream;
  }

  /**
   * Captures audio from any browser tab or system output via getDisplayMedia.
   */
  public async connectSystemAudio(): Promise<MediaStream> {
    this.stop();
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      } as MediaTrackConstraints,
    });

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('No audio track was shared. Select a tab or screen with "Share audio" enabled.');
    }

    // Stop the unnecessary video track cleanly on some browsers only if supported safely;
    // keep listening to ended events on the audio track.
    const ctx = this.getAudioContext();
    await this.resume();
    const node = ctx.createMediaStreamSource(new MediaStream(audioTracks));
    node.connect(this.analyser!);

    // Stop preview video track to save memory once audio stream is attached
    stream.getVideoTracks().forEach((vt) => vt.stop());

    this.ownedStream = new MediaStream(audioTracks);
    this.sourceNode = node;
    this.isActive = true;
    return this.ownedStream;
  }

  /**
   * Connects an HTMLAudioElement / HTMLVideoElement (e.g. uploaded local song file).
   */
  public async connectMediaElement(element: HTMLMediaElement): Promise<void> {
    this.detachSource(true);
    const ctx = this.getAudioContext();
    await this.resume();

    let node = this.mediaElementSources.get(element);
    if (!node) {
      node = ctx.createMediaElementSource(element);
      this.mediaElementSources.set(element, node);
    }

    node.connect(this.analyser!);
    this.analyser!.connect(ctx.destination);
    this.sourceNode = node;
    this.isActive = true;
  }

  /**
   * Connects an arbitrary Web Audio node (e.g. built-in demo synthesizer).
   */
  public async connectAudioNode(node: AudioNode, routeToDestination = true): Promise<void> {
    this.detachSource(true);
    const ctx = this.getAudioContext();
    await this.resume();
    node.connect(this.analyser!);
    if (routeToDestination) {
      this.analyser!.connect(ctx.destination);
    }
    this.sourceNode = node;
    this.isActive = true;
  }

  public setActive(active: boolean): void {
    this.isActive = active;
  }

  /**
   * Computes current frame's VibeMetrics. Safe to call at 60fps inside requestAnimationFrame.
   */
  public sample(): VibeMetrics {
    if (!this.isActive || !this.analyser || !this.ctx) {
      this.smoothBass *= 0.92;
      this.smoothMid *= 0.92;
      this.smoothTreble *= 0.92;
      this.smoothEnergy *= 0.92;
      this.beatDecay *= 0.88;
      for (let i = 0; i < SPECTRUM_BANDS; i++) {
        this.spectrum[i] *= 0.9;
      }
      return {
        bass: this.smoothBass,
        mid: this.smoothMid,
        treble: this.smoothTreble,
        energy: this.smoothEnergy,
        brightness: this.smoothBrightness,
        beat: this.beatDecay,
        bpm: this.currentBpm,
        spectrum: this.spectrum,
        isActive: false,
      };
    }

    this.analyser.getByteFrequencyData(this.freqBuffer);
    const binCount = this.freqBuffer.length;
    const nyquist = this.ctx.sampleRate / 2;
    const hzPerBin = nyquist / binCount;
    const sens = this.config.sensitivity;

    let bassSum = 0;
    let bassCount = 0;
    let midSum = 0;
    let midCount = 0;
    let trebleSum = 0;
    let trebleCount = 0;
    let weightedSum = 0;
    let totalSum = 0;

    for (let i = 0; i < binCount; i++) {
      const value = this.freqBuffer[i] / 255;
      const freq = i * hzPerBin;
      totalSum += value;
      weightedSum += value * freq;

      if (freq <= 250) {
        bassSum += value;
        bassCount++;
      } else if (freq <= 2000) {
        midSum += value;
        midCount++;
      } else if (freq <= 12000) {
        trebleSum += value;
        trebleCount++;
      }
    }

    const rawBass = Math.min(1, (bassCount ? bassSum / bassCount : 0) * sens * 1.12);
    const rawMid = Math.min(1, (midCount ? midSum / midCount : 0) * sens * 1.25);
    const rawTreble = Math.min(1, (trebleCount ? trebleSum / trebleCount : 0) * sens * 1.65);
    const rawEnergy = Math.min(1, (rawBass * 0.48 + rawMid * 0.34 + rawTreble * 0.18));

    const centroidHz = totalSum > 0.001 ? weightedSum / totalSum : 1200;
    const rawBrightness = Math.max(0, Math.min(1, (centroidHz - 350) / 3600));

    // Smooth response for silk-like animation
    this.smoothBass += (rawBass - this.smoothBass) * 0.28;
    this.smoothMid += (rawMid - this.smoothMid) * 0.24;
    this.smoothTreble += (rawTreble - this.smoothTreble) * 0.26;
    this.smoothEnergy += (rawEnergy - this.smoothEnergy) * 0.18;
    this.smoothBrightness += (rawBrightness - this.smoothBrightness) * 0.08;

    // Adaptive beat onset detector on bass + lower energy
    const onsetMetric = rawBass * 0.72 + rawEnergy * 0.28;
    this.beatEnergyHistory.push(onsetMetric);
    if (this.beatEnergyHistory.length > 42) {
      this.beatEnergyHistory.shift();
    }
    const avg =
      this.beatEnergyHistory.reduce((acc, v) => acc + v, 0) /
      Math.max(1, this.beatEnergyHistory.length);
    const now = performance.now();

    if (onsetMetric > Math.max(0.28, avg * 1.26) && now - this.lastBeatTime > 260) {
      if (this.lastBeatTime > 0) {
        const interval = now - this.lastBeatTime;
        if (interval >= 300 && interval <= 1200) {
          this.beatIntervals.push(interval);
          if (this.beatIntervals.length > 8) {
            this.beatIntervals.shift();
          }
          const avgInterval =
            this.beatIntervals.reduce((acc, v) => acc + v, 0) / this.beatIntervals.length;
          this.currentBpm = Math.round(60000 / avgInterval);
        }
      }
      this.lastBeatTime = now;
      this.beatDecay = 1;
    } else {
      this.beatDecay *= 0.89;
    }

    // Downsample logarithmically into 32 pleasant visual spectrum bands
    for (let b = 0; b < SPECTRUM_BANDS; b++) {
      const startRatio = Math.pow(b / SPECTRUM_BANDS, 1.85);
      const endRatio = Math.pow((b + 1) / SPECTRUM_BANDS, 1.85);
      const start = Math.floor(startRatio * binCount * 0.72);
      const end = Math.max(start + 1, Math.floor(endRatio * binCount * 0.72));
      let sum = 0;
      for (let i = start; i < end && i < binCount; i++) {
        sum += this.freqBuffer[i] / 255;
      }
      const normalized = Math.min(1, (sum / (end - start)) * sens * 1.25);
      this.spectrum[b] += (normalized - this.spectrum[b]) * 0.34;
    }

    return {
      bass: this.smoothBass,
      mid: this.smoothMid,
      treble: this.smoothTreble,
      energy: this.smoothEnergy,
      brightness: this.smoothBrightness,
      beat: this.beatDecay,
      bpm: this.currentBpm,
      spectrum: this.spectrum,
      isActive: true,
    };
  }

  public stop(): void {
    this.detachSource(true);
    if (this.analyser && this.ctx) {
      try {
        this.analyser.disconnect(this.ctx.destination);
      } catch {
        // Ignore if not connected to destination
      }
    }
    this.isActive = false;
    this.beatEnergyHistory = [];
    this.beatIntervals = [];
    this.lastBeatTime = 0;
    this.currentBpm = 0;
  }

  public destroy(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
    this.analyser = null;
  }
}

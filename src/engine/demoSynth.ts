/**
 * Lyravibe Built-In Web Audio Demo Tracks
 * Synthesizes 4 genuinely musical tracks in real time through Web Audio API so
 * every frequency band, beat impulse, and auto-matched theme can be tested immediately.
 */

import type { LyricLine, VibeMoodId } from './vibeTypes';

export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  durationMs: number;
  targetMood: VibeMoodId;
  lyrics: LyricLine[];
  chords: number[][];
  bassNotes: number[];
  waveform: OscillatorType;
  filterHz: number;
  hasKick: boolean;
  hasHats: boolean;
  hasRainNoise: boolean;
  volume: number;
}

export const DEMO_TRACKS: DemoTrack[] = [
  {
    id: 'after-hours-static',
    title: 'After Hours Static',
    artist: 'Lyravibe Session',
    genre: 'Midnight Lo-Fi',
    bpm: 78,
    durationMs: 60000,
    targetMood: 'midnight-drift',
    chords: [
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7
      [164.81, 196.0, 246.94, 293.66], // Em7
    ],
    bassNotes: [110.0, 87.31, 98.0, 82.41],
    waveform: 'triangle',
    filterHz: 920,
    hasKick: true,
    hasHats: false,
    hasRainNoise: true,
    volume: 0.42,
    lyrics: [
      { id: 'd1-1', timeMs: 0, text: 'Midnight settles on the avenue' },
      { id: 'd1-2', timeMs: 5200, text: 'Blue reflections trace the quiet room' },
      { id: 'd1-3', timeMs: 10500, text: 'Static hums beneath the silver moon' },
      { id: 'd1-4', timeMs: 16000, text: 'Every shadow finds a slower tune' },
      { id: 'd1-5', timeMs: 21500, text: 'Let the city drift beyond the glass' },
      { id: 'd1-6', timeMs: 27000, text: 'Count the echoes as the signals pass' },
      { id: 'd1-7', timeMs: 33000, text: 'Hold the dream before the colors fade' },
      { id: 'd1-8', timeMs: 39000, text: 'Night remembers every chord we played' },
      { id: 'd1-9', timeMs: 45500, text: 'Soft horizons pulling into view' },
      { id: 'd1-10', timeMs: 52000, text: 'Midnight settles quiet next to you' },
    ],
  },
  {
    id: 'amber-horizon',
    title: 'Amber Horizon',
    artist: 'Lyravibe Session',
    genre: 'Warm Synth Groove',
    bpm: 108,
    durationMs: 60000,
    targetMood: 'solar-flare',
    chords: [
      [146.83, 220.0, 293.66, 349.23], // Dm
      [174.61, 220.0, 261.63, 349.23], // F
      [196.0, 246.94, 293.66, 392.0], // G
      [130.81, 196.0, 261.63, 329.63], // C
    ],
    bassNotes: [73.42, 87.31, 98.0, 65.41],
    waveform: 'sawtooth',
    filterHz: 1550,
    hasKick: true,
    hasHats: true,
    hasRainNoise: false,
    volume: 0.36,
    lyrics: [
      { id: 'd2-1', timeMs: 0, text: 'Sunset burns along the open lane' },
      { id: 'd2-2', timeMs: 4800, text: 'Amber sparks are rising through the haze' },
      { id: 'd2-3', timeMs: 9600, text: 'Warmth is rolling down the summer breeze' },
      { id: 'd2-4', timeMs: 14600, text: 'Turn the dial until the silence leaves' },
      { id: 'd2-5', timeMs: 19800, text: 'Golden embers dance across the hood' },
      { id: 'd2-6', timeMs: 25000, text: 'Never knew a highway glow so good' },
      { id: 'd2-7', timeMs: 30600, text: 'Catch the flame before the evening cools' },
      { id: 'd2-8', timeMs: 36400, text: 'Chasing light across the desert pools' },
      { id: 'd2-9', timeMs: 42500, text: 'Every mirror paints the horizon red' },
      { id: 'd2-10', timeMs: 49000, text: 'Follow where the burning dusk has led' },
    ],
  },
  {
    id: 'glass-on-the-sill',
    title: 'Glass on the Sill',
    artist: 'Lyravibe Session',
    genre: 'Ambient Rain',
    bpm: 66,
    durationMs: 60000,
    targetMood: 'velvet-rain',
    chords: [
      [196.0, 246.94, 329.63, 392.0], // Em9 feel
      [164.81, 246.94, 293.66, 369.99], // Gmaj
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 293.66, 369.99], // D
    ],
    bassNotes: [98.0, 82.41, 65.41, 73.42],
    waveform: 'sine',
    filterHz: 1100,
    hasKick: false,
    hasHats: false,
    hasRainNoise: true,
    volume: 0.48,
    lyrics: [
      { id: 'd3-1', timeMs: 0, text: 'Soft rain gathers on the window glass' },
      { id: 'd3-2', timeMs: 6200, text: 'Silver rivers wander calm and slow' },
      { id: 'd3-3', timeMs: 12400, text: 'Breathe the mist across the mossy leaves' },
      { id: 'd3-4', timeMs: 18600, text: 'Still water keeps the secrets no one knows' },
      { id: 'd3-5', timeMs: 25000, text: 'Quiet drops erase the rush outside' },
      { id: 'd3-6', timeMs: 31500, text: 'Cool air lingers by the wooden sill' },
      { id: 'd3-7', timeMs: 38000, text: 'Let the ocean settle in your chest' },
      { id: 'd3-8', timeMs: 44800, text: 'Time unwinds when everything is still' },
      { id: 'd3-9', timeMs: 52000, text: 'Soft rain lingers till the morning clears' },
    ],
  },
  {
    id: 'voltage-bloom',
    title: 'Voltage Bloom',
    artist: 'Lyravibe Session',
    genre: 'Electronic Pulse',
    bpm: 126,
    durationMs: 60000,
    targetMood: 'electric-pulse',
    chords: [
      [220.0, 261.63, 329.63, 440.0], // Am
      [174.61, 220.0, 349.23, 440.0], // F
      [196.0, 246.94, 392.0, 493.88], // G
      [261.63, 329.63, 392.0, 523.25], // C
    ],
    bassNotes: [55.0, 43.65, 49.0, 65.41],
    waveform: 'sawtooth',
    filterHz: 2600,
    hasKick: true,
    hasHats: true,
    hasRainNoise: false,
    volume: 0.44,
    lyrics: [
      { id: 'd4-1', timeMs: 0, text: 'Feel the voltage climbing in the floor' },
      { id: 'd4-2', timeMs: 4200, text: 'Every heartbeat doubles in the light' },
      { id: 'd4-3', timeMs: 8400, text: 'Electric sparks are tearing through the dark' },
      { id: 'd4-4', timeMs: 12600, text: 'Run faster till the colors ignite' },
      { id: 'd4-5', timeMs: 17000, text: 'Pulse widens out across the open sky' },
      { id: 'd4-6', timeMs: 21400, text: 'Speakers loud enough to shake the glass' },
      { id: 'd4-7', timeMs: 26000, text: 'Rush straight forward into blinding bloom' },
      { id: 'd4-8', timeMs: 30600, text: 'Dance inside the current while it lasts' },
      { id: 'd4-9', timeMs: 35600, text: 'Waves break open like a rising tide' },
      { id: 'd4-10', timeMs: 41000, text: 'Bright signals spinning through the room' },
      { id: 'd4-11', timeMs: 47000, text: 'Stay electric underneath the sky' },
      { id: 'd4-12', timeMs: 53000, text: 'Voltage carries everything we bloom' },
    ],
  },
];

export class DemoSynthPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private schedulerId: number | null = null;
  private noiseNode: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private activeTrack: DemoTrack | null = null;
  private step = 0;
  private playing = false;
  private startedAtCtx = 0;
  private offsetMs = 0;
  private volume = 0.72;

  public init(ctx: AudioContext): GainNode {
    if (this.ctx !== ctx || !this.masterGain) {
      this.ctx = ctx;
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.volume;
    }
    return this.masterGain;
  }

  public getOutputNode(): GainNode | null {
    return this.masterGain;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public start(ctx: AudioContext, track: DemoTrack, startOffsetMs = 0): GainNode {
    this.stop();
    const out = this.init(ctx);
    this.activeTrack = track;
    this.playing = true;
    this.offsetMs = startOffsetMs % track.durationMs;
    this.startedAtCtx = ctx.currentTime;
    this.step = 0;

    if (track.hasRainNoise) {
      this.startAmbientTexture(ctx, out);
    }

    const eighthMs = (60 / track.bpm / 2) * 1000;
    this.triggerStep();
    this.schedulerId = window.setInterval(() => {
      if (!this.playing) return;
      this.triggerStep();
    }, eighthMs);

    return out;
  }

  public seek(ms: number): void {
    if (!this.ctx || !this.activeTrack) return;
    this.offsetMs = Math.max(0, Math.min(this.activeTrack.durationMs, ms));
    this.startedAtCtx = this.ctx.currentTime;
  }

  public getCurrentTimeMs(): number {
    if (!this.activeTrack) return 0;
    if (!this.playing || !this.ctx) return this.offsetMs;
    const elapsed = (this.ctx.currentTime - this.startedAtCtx) * 1000;
    return (this.offsetMs + elapsed) % this.activeTrack.durationMs;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  private startAmbientTexture(ctx: AudioContext, destination: AudioNode): void {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.2;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.65;

    const gain = ctx.createGain();
    gain.gain.value = 0.06;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    src.start();

    this.noiseNode = src;
    this.noiseGain = gain;
  }

  private triggerStep(): void {
    if (!this.ctx || !this.masterGain || !this.activeTrack) return;
    const t = this.activeTrack;
    const now = this.ctx.currentTime;
    const barStep = this.step % 8;
    const chordIdx = Math.floor(this.step / 8) % t.chords.length;

    // Chord pad on bar downbeat
    if (barStep === 0) {
      const chord = t.chords[chordIdx];
      const dur = (60 / t.bpm) * 3.8;
      for (const freq of chord) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = t.waveform;
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((Math.random() - 0.5) * 9, now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(t.filterHz * 0.7, now);
        filter.frequency.exponentialRampToValueAtTime(t.filterHz * 1.35, now + dur * 0.35);
        filter.frequency.exponentialRampToValueAtTime(t.filterHz * 0.55, now + dur);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime((t.volume * 0.22) / chord.length, now + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);

        osc.start(now);
        osc.stop(now + dur + 0.05);
      }
    }

    // Gentle melodic pluck arpeggio for mid/treble sparkle
    if (barStep === 2 || barStep === 4 || barStep === 6) {
      const chord = t.chords[chordIdx];
      const note = chord[(barStep + chordIdx) % chord.length] * (t.hasHats ? 2 : 1);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = t.hasHats ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(note, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(t.volume * 0.12, now + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    // Warm sub bass
    if (barStep === 0 || (t.hasKick && barStep === 4)) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(t.bassNotes[chordIdx], now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(t.volume * 0.34, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.9);
    }

    // Kick drum
    if (t.hasKick && (barStep === 0 || barStep === 4 || (t.bpm >= 120 && (barStep === 2 || barStep === 6)))) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      gain.gain.setValueAtTime(t.volume * 0.65, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    // Crisp offbeat hi-hat tick
    if (t.hasHats && barStep % 2 === 1) {
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6200;
      const gain = this.ctx.createGain();
      gain.gain.value = t.volume * 0.16;
      noise.connect(hp);
      hp.connect(gain);
      gain.connect(this.masterGain);
      noise.start(now);
    }

    this.step += 1;
  }

  public stop(): void {
    this.playing = false;
    if (this.schedulerId !== null) {
      clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    if (this.noiseNode) {
      try {
        this.noiseNode.stop();
        this.noiseNode.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.noiseNode = null;
    }
    if (this.noiseGain) {
      try {
        this.noiseGain.disconnect();
      } catch {
        // Ignore
      }
      this.noiseGain = null;
    }
  }
}

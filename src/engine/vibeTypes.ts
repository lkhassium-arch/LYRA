/**
 * Lyravibe Core Types
 * Framework-agnostic interfaces for audio analysis, adaptive themes, and synced lyrics.
 */

export type AudioSourceType = 'demo' | 'microphone' | 'system' | 'file';

export type VibeMoodId =
  | 'midnight-drift'
  | 'solar-flare'
  | 'velvet-rain'
  | 'electric-pulse'
  | 'dawn-mist'
  | 'obsidian-gold';

export type ParticleStyle = 'aurora' | 'embers' | 'rain' | 'waves' | 'mist' | 'dust';

export interface VibeTheme {
  id: VibeMoodId;
  name: string;
  descriptor: string;
  isLight: boolean;
  palette: {
    base: string;
    orbPrimary: string;
    orbSecondary: string;
    orbTertiary: string;
    accent: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    surface: string;
    border: string;
  };
  typography: 'serif' | 'sans';
  particleStyle: ParticleStyle;
  motionScale: number;
  energyRange: [number, number];
}

export interface VibeMetrics {
  /** Normalized 0..1 sub-bass and bass energy (20–250 Hz) */
  bass: number;
  /** Normalized 0..1 midrange energy (250–2000 Hz) */
  mid: number;
  /** Normalized 0..1 upper presence and air (2000–12000 Hz) */
  treble: number;
  /** Normalized 0..1 overall RMS loudness */
  energy: number;
  /** Normalized 0..1 spectral brightness (low = warm/dark, high = crisp/bright) */
  brightness: number;
  /** Decaying beat impulse 0..1 triggered on rhythmic transients */
  beat: number;
  /** Estimated tempo in beats per minute (0 if not enough hits yet) */
  bpm: number;
  /** Downsampled normalized spectrum bins (32 bands) for lightweight rendering */
  spectrum: Float32Array;
  /** Whether an audio source is currently live and feeding samples */
  isActive: boolean;
}

export interface LyricLine {
  id: string;
  timeMs: number;
  text: string;
}

export interface LyricSheet {
  id: string;
  title: string;
  artist: string;
  lines: LyricLine[];
  preferredMood?: VibeMoodId;
  updatedAt: number;
}

export interface VibeEngineConfig {
  /** FFT resolution (power of 2: 512, 1024, 2048). Higher = sharper frequency bands. */
  fftSize: number;
  /** Exponential smoothing for analyser node (0.1..0.95). */
  smoothing: number;
  /** Multiplier applied to incoming energy values (0.5..2.5). */
  sensitivity: number;
  /** Minimum milliseconds between automatic theme switches to avoid flicker. */
  themeHoldMs: number;
  /** Enable lyric keyword mood nudging alongside audio analysis. */
  lyricMoodInfluence: boolean;
}

export const DEFAULT_ENGINE_CONFIG: VibeEngineConfig = {
  fftSize: 1024,
  smoothing: 0.78,
  sensitivity: 1.15,
  themeHoldMs: 3600,
  lyricMoodInfluence: true,
};

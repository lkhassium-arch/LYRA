/**
 * Lyravibe Adaptive Theme Definitions & Mood Classifier
 * Maps real-time spectral audio features + lyric keywords to cohesive visual palettes.
 */

import type { VibeMetrics, VibeMoodId, VibeTheme } from './vibeTypes';

export const VIBE_THEMES: Record<VibeMoodId, VibeTheme> = {
  'midnight-drift': {
    id: 'midnight-drift',
    name: 'Midnight Drift',
    descriptor: 'Lo-fi · Nocturnal Indigo',
    isLight: false,
    palette: {
      base: '#080b18',
      orbPrimary: '#243a73',
      orbSecondary: '#463268',
      orbTertiary: '#16455d',
      accent: '#8ab4ff',
      textPrimary: '#f1f5ff',
      textSecondary: 'rgba(214, 226, 255, 0.56)',
      textMuted: 'rgba(182, 200, 240, 0.48)',
      surface: 'rgba(12, 17, 36, 0.72)',
      border: 'rgba(173, 198, 255, 0.16)',
    },
    typography: 'serif',
    particleStyle: 'aurora',
    motionScale: 0.75,
    energyRange: [0.12, 0.48],
  },
  'solar-flare': {
    id: 'solar-flare',
    name: 'Solar Flare',
    descriptor: 'Warm Groove · Amber Copper',
    isLight: false,
    palette: {
      base: '#130b08',
      orbPrimary: '#9a3b1a',
      orbSecondary: '#c46f24',
      orbTertiary: '#54241f',
      accent: '#f7a55b',
      textPrimary: '#fff6ec',
      textSecondary: 'rgba(255, 224, 196, 0.58)',
      textMuted: 'rgba(240, 199, 166, 0.52)',
      surface: 'rgba(26, 15, 11, 0.72)',
      border: 'rgba(247, 165, 91, 0.2)',
    },
    typography: 'sans',
    particleStyle: 'embers',
    motionScale: 1.05,
    energyRange: [0.35, 0.72],
  },
  'velvet-rain': {
    id: 'velvet-rain',
    name: 'Velvet Rain',
    descriptor: 'Acoustic · Slate & Moss',
    isLight: false,
    palette: {
      base: '#081213',
      orbPrimary: '#1d4d4a',
      orbSecondary: '#2d5a63',
      orbTertiary: '#1c3330',
      accent: '#7cd4c6',
      textPrimary: '#eefaf7',
      textSecondary: 'rgba(202, 236, 229, 0.56)',
      textMuted: 'rgba(164, 212, 204, 0.5)',
      surface: 'rgba(10, 22, 23, 0.72)',
      border: 'rgba(124, 212, 198, 0.18)',
    },
    typography: 'serif',
    particleStyle: 'rain',
    motionScale: 0.65,
    energyRange: [0.05, 0.36],
  },
  'electric-pulse': {
    id: 'electric-pulse',
    name: 'Electric Pulse',
    descriptor: 'Upbeat · Coral & Slate Violet',
    isLight: false,
    palette: {
      base: '#0d0914',
      orbPrimary: '#b8325a',
      orbSecondary: '#51379c',
      orbTertiary: '#215f8a',
      accent: '#ff6f91',
      textPrimary: '#fff5f8',
      textSecondary: 'rgba(246, 212, 226, 0.56)',
      textMuted: 'rgba(220, 180, 204, 0.5)',
      surface: 'rgba(20, 13, 30, 0.72)',
      border: 'rgba(255, 111, 145, 0.22)',
    },
    typography: 'sans',
    particleStyle: 'waves',
    motionScale: 1.35,
    energyRange: [0.55, 1.0],
  },
  'dawn-mist': {
    id: 'dawn-mist',
    name: 'Dawn Mist',
    descriptor: 'Minimal · Alabaster Daylight',
    isLight: true,
    palette: {
      base: '#f1f2ee',
      orbPrimary: '#cdd9e4',
      orbSecondary: '#e5dac8',
      orbTertiary: '#d2e2da',
      accent: '#284a63',
      textPrimary: '#131922',
      textSecondary: 'rgba(24, 34, 48, 0.52)',
      textMuted: 'rgba(38, 52, 68, 0.62)',
      surface: 'rgba(255, 255, 255, 0.78)',
      border: 'rgba(19, 25, 34, 0.12)',
    },
    typography: 'sans',
    particleStyle: 'mist',
    motionScale: 0.55,
    energyRange: [0.0, 0.34],
  },
  'obsidian-gold': {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    descriptor: 'Deep Bass · Carbon & Bronze',
    isLight: false,
    palette: {
      base: '#0a0908',
      orbPrimary: '#5e4621',
      orbSecondary: '#3b2e1b',
      orbTertiary: '#735424',
      accent: '#e0b973',
      textPrimary: '#faf5eb',
      textSecondary: 'rgba(237, 224, 199, 0.56)',
      textMuted: 'rgba(208, 191, 158, 0.5)',
      surface: 'rgba(18, 16, 13, 0.76)',
      border: 'rgba(224, 185, 115, 0.2)',
    },
    typography: 'sans',
    particleStyle: 'dust',
    motionScale: 0.9,
    energyRange: [0.28, 0.78],
  },
};

export const VIBE_THEME_LIST: VibeTheme[] = Object.values(VIBE_THEMES);

const LYRIC_KEYWORDS: Record<VibeMoodId, string[]> = {
  'midnight-drift': ['midnight', 'moon', 'star', 'sleep', 'drift', 'shadow', 'quiet', 'dream', 'night', 'blue', 'fade', 'static', 'city', 'echo'],
  'solar-flare': ['sun', 'fire', 'burn', 'amber', 'heat', 'glow', 'horizon', 'summer', 'warm', 'flame', 'drive', 'highway', 'sunset'],
  'velvet-rain': ['rain', 'window', 'glass', 'river', 'ocean', 'mist', 'soft', 'breathe', 'green', 'leaf', 'tear', 'calm', 'water', 'still'],
  'electric-pulse': ['voltage', 'pulse', 'dance', 'fast', 'run', 'light', 'spark', 'electric', 'loud', 'heartbeat', 'rush', 'boom', 'sky'],
  'dawn-mist': ['morning', 'dawn', 'white', 'cloud', 'clear', 'begin', 'awake', 'air', 'gentle', 'paper', 'snow', 'lightness', 'open'],
  'obsidian-gold': ['gold', 'crown', 'heavy', 'bass', 'stone', 'velvet', 'street', 'smoke', 'iron', 'deep', 'slow', 'bronze', 'empire'],
};

/**
 * Computes lyric keyword mood bias scores in range [0..1]
 */
export function detectMoodFromLyrics(text: string): Partial<Record<VibeMoodId, number>> {
  if (!text.trim()) return {};
  const normalized = text.toLowerCase();
  const scores: Partial<Record<VibeMoodId, number>> = {};

  (Object.keys(LYRIC_KEYWORDS) as VibeMoodId[]).forEach((moodId) => {
    let hits = 0;
    for (const kw of LYRIC_KEYWORDS[moodId]) {
      if (normalized.includes(kw)) {
        hits += 1;
      }
    }
    if (hits > 0) {
      scores[moodId] = Math.min(1, hits * 0.28);
    }
  });

  return scores;
}

/**
 * Automatically selects the best matching visual theme from real-time audio metrics
 * and optional lyric context. Returns the winning mood id and confidence score.
 */
export function classifyMoodFromAudio(
  metrics: VibeMetrics,
  lyricText: string,
  useLyricInfluence: boolean,
  currentMood: VibeMoodId
): VibeMoodId {
  if (!metrics.isActive) {
    return currentMood;
  }

  const { bass, mid, treble, energy, brightness, bpm } = metrics;
  const lyricBias = useLyricInfluence ? detectMoodFromLyrics(lyricText) : {};

  // Score each mood based on spectral signature + optional lyric sentiment
  const scores: Record<VibeMoodId, number> = {
    'midnight-drift':
      (1 - Math.abs(energy - 0.34) * 2.1) * 0.55 +
      (1 - brightness) * 0.35 +
      mid * 0.25 +
      (lyricBias['midnight-drift'] ?? 0) * 0.7,

    'solar-flare':
      (1 - Math.abs(energy - 0.55) * 1.9) * 0.5 +
      mid * 0.45 +
      (1 - Math.abs(brightness - 0.48) * 1.8) * 0.3 +
      (lyricBias['solar-flare'] ?? 0) * 0.75,

    'velvet-rain':
      (1 - energy) * 0.65 +
      treble * 0.35 +
      (1 - bass) * 0.25 +
      (lyricBias['velvet-rain'] ?? 0) * 0.85,

    'electric-pulse':
      energy * 0.65 +
      (bpm > 114 ? 0.35 : 0) +
      treble * 0.3 +
      bass * 0.25 +
      (lyricBias['electric-pulse'] ?? 0) * 0.7,

    'dawn-mist':
      (1 - bass) * 0.5 +
      brightness * 0.55 +
      (energy < 0.36 ? 0.35 : -0.3) +
      (lyricBias['dawn-mist'] ?? 0) * 0.9,

    'obsidian-gold':
      bass * 0.72 +
      (1 - treble) * 0.38 +
      (bpm >= 75 && bpm <= 110 ? 0.22 : 0) +
      (lyricBias['obsidian-gold'] ?? 0) * 0.75,
  };

  // Hysteresis bonus so the active theme holds steady unless another clearly wins
  scores[currentMood] += 0.22;

  let winner: VibeMoodId = currentMood;
  let maxScore = -Infinity;

  for (const id of Object.keys(scores) as VibeMoodId[]) {
    if (scores[id] > maxScore) {
      maxScore = scores[id];
      winner = id;
    }
  }

  return winner;
}

/**
 * Hex color parsing & smooth linear RGB interpolation for fluid canvas theme cross-fades.
 */
export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * clamped),
    Math.round(a[1] + (b[1] - a[1]) * clamped),
    Math.round(a[2] + (b[2] - a[2]) * clamped),
  ];
}

export function rgbToCss(rgb: [number, number, number], alpha = 1): string {
  return alpha >= 1
    ? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
    : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

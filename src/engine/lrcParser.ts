/**
 * Lyravibe LRC Parser & Serializer
 * Parses timestamped .lrc lyrics, auto-spaces plain text lyrics, and exports clean .lrc files.
 */

import type { LyricLine } from './vibeTypes';

const TIMESTAMP_REGEX = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

let uidCounter = 1;
function makeLineId(): string {
  uidCounter += 1;
  return `line-${uidCounter}`;
}

/**
 * Formats milliseconds into standard LRC timestamp [mm:ss.xx]
 */
export function formatLrcTimestamp(timeMs: number): string {
  const safe = Math.max(0, timeMs);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`;
}

/**
 * Formats milliseconds into compact clock display m:ss
 */
export function formatClock(timeMs: number): string {
  const safe = Math.max(0, Math.floor(timeMs / 1000));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Parses either timestamped LRC content or plain text lines into sorted LyricLine entries.
 */
export function parseLyrics(rawInput: string, fallbackDurationMs = 120000): {
  title?: string;
  artist?: string;
  lines: LyricLine[];
  hasTimestamps: boolean;
} {
  const rawLines = rawInput.split(/\r?\n/);
  let title: string | undefined;
  let artist: string | undefined;
  const timedLines: LyricLine[] = [];
  const plainLines: string[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Extract standard LRC metadata tags
    const tiMatch = trimmed.match(/^\[ti:(.+)\]$/i);
    if (tiMatch) {
      title = tiMatch[1].trim();
      continue;
    }
    const arMatch = trimmed.match(/^\[ar:(.+)\]$/i);
    if (arMatch) {
      artist = arMatch[1].trim();
      continue;
    }
    if (/^\[(al|by|offset|re|ve):/i.test(trimmed)) {
      continue;
    }

    const matches = Array.from(trimmed.matchAll(TIMESTAMP_REGEX));
    if (matches.length > 0) {
      const text = trimmed.replace(TIMESTAMP_REGEX, '').trim();
      if (!text) continue;
      for (const m of matches) {
        const min = parseInt(m[1], 10);
        const sec = parseInt(m[2], 10);
        const fracRaw = m[3] ?? '0';
        const ms =
          fracRaw.length === 1
            ? parseInt(fracRaw, 10) * 100
            : fracRaw.length === 2
              ? parseInt(fracRaw, 10) * 10
              : parseInt(fracRaw.slice(0, 3), 10);
        timedLines.push({
          id: makeLineId(),
          timeMs: min * 60000 + sec * 1000 + ms,
          text,
        });
      }
    } else {
      plainLines.push(trimmed);
    }
  }

  if (timedLines.length > 0) {
    timedLines.sort((a, b) => a.timeMs - b.timeMs);
    return { title, artist, lines: timedLines, hasTimestamps: true };
  }

  // Evenly distribute plain lyrics across duration (minimum 3.2s per line)
  const stepMs =
    plainLines.length > 0
      ? Math.max(2600, Math.floor(fallbackDurationMs / Math.max(1, plainLines.length)))
      : 4000;

  return {
    title,
    artist,
    lines: plainLines.map((text, idx) => ({
      id: makeLineId(),
      timeMs: idx * stepMs,
      text,
    })),
    hasTimestamps: false,
  };
}

/**
 * Serializes LyricLine array back into a portable .lrc file string.
 */
export function exportToLrc(lines: LyricLine[], title?: string, artist?: string): string {
  const header: string[] = [];
  if (title) header.push(`[ti:${title}]`);
  if (artist) header.push(`[ar:${artist}]`);
  const body = [...lines]
    .sort((a, b) => a.timeMs - b.timeMs)
    .map((line) => `${formatLrcTimestamp(line.timeMs)} ${line.text}`);
  return [...header, ...body].join('\n');
}

/**
 * Returns the index of the active lyric line for the given playback time in ms.
 */
export function findActiveLyricIndex(lines: LyricLine[], currentTimeMs: number): number {
  if (lines.length === 0) return -1;
  let active = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timeMs <= currentTimeMs + 120) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

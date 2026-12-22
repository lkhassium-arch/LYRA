/**
 * YouTube & Song Synced Lyrics Lookup Helper
 * Extracts video IDs cleanly, calls /api/lyrics/youtube (YouTube oEmbed + LRCLIB),
 * and parses pre-synced .lrc lyrics so upcoming lines are always ready ahead of time.
 */

export interface SyncedLyricsLookupResult {
  title: string;
  artist: string;
  videoId?: string;
  durationSec?: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
  source: 'lrclib' | 'none';
  thumbnailUrl?: string;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a validated 11-character YouTube video ID from common YouTube URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (YOUTUBE_ID_RE.test(trimmed)) return trimmed;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
  ]);
  if (!allowedHosts.has(host)) return null;

  let id = '';
  if (host === 'youtu.be') {
    id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/') || parsed.pathname.startsWith('/live/')) {
    id = parsed.pathname.split('/')[2] ?? '';
  } else {
    id = parsed.searchParams.get('v') ?? '';
  }

  return YOUTUBE_ID_RE.test(id) ? id : null;
}

/**
 * Cleans common YouTube title noise like "(Official Music Video)", "[Lyrics]", "(HD)", etc.
 */
export function cleanSongTitle(rawTitle: string, rawAuthor = ''): { artist: string; track: string } {
  const cleaned = rawTitle
    .replace(/\s*[\(\[](?:official\s*)?(?:music\s*)?(?:video|audio|lyric(?:s)?|visualizer|mv|hd|4k|remaster(?:ed)?|live|performance|explicit|clean|prod\.?[^\)\]]*)[\)\]]/gi, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+(?:ft\.?|feat\.?)\s+[^-\(\[]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const authorClean = rawAuthor
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*vevo$/i, '')
    .replace(/\s*official$/i, '')
    .trim();

  const splitMatch = cleaned.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (splitMatch) {
    return {
      artist: splitMatch[1].trim(),
      track: splitMatch[2].trim(),
    };
  }

  return {
    artist: authorClean,
    track: cleaned || rawTitle.trim(),
  };
}

export async function lookupSyncedLyrics(params: {
  url?: string;
  query?: string;
}): Promise<SyncedLyricsLookupResult> {
  const qs = new URLSearchParams();
  if (params.url?.trim()) qs.set('url', params.url.trim());
  if (params.query?.trim()) qs.set('q', params.query.trim());

  const res = await fetch(`/api/lyrics/youtube?${qs.toString()}`);
  const rawText = await res.text().catch(() => '');
  let parsed: (SyncedLyricsLookupResult & { error?: string }) | null = null;
  try {
    parsed = JSON.parse(rawText) as SyncedLyricsLookupResult & { error?: string };
  } catch {
    parsed = null;
  }

  if (!res.ok || !parsed) {
    throw new Error(parsed?.error || `Could not look up lyrics (HTTP ${res.status}).`);
  }
  return parsed;
}

interface VercelLikeRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

interface LrcLibItem {
  trackName?: string;
  artistName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

function extractVideoId(rawUrl: string): string | null {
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
  if (!ALLOWED_YT_HOSTS.has(host)) return null;
  let id = '';
  if (host === 'youtu.be') {
    id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
  } else if (
    parsed.pathname.startsWith('/shorts/') ||
    parsed.pathname.startsWith('/embed/') ||
    parsed.pathname.startsWith('/live/')
  ) {
    id = parsed.pathname.split('/')[2] ?? '';
  } else {
    id = parsed.searchParams.get('v') ?? '';
  }
  return YOUTUBE_ID_RE.test(id) ? id : null;
}

function cleanTitle(rawTitle: string, rawAuthor = ''): { artist: string; track: string } {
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
  const split = cleaned.match(/^(.+?)\s[-–—]\s(.+)$/);
  if (split) return { artist: split[1].trim(), track: split[2].trim() };
  return { artist: authorClean, track: cleaned || rawTitle.trim() };
}

function pickQueryString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return typeof value === 'string' ? value : '';
}

async function searchLrcLib(track: string, artist: string): Promise<LrcLibItem | null> {
  const q = [artist, track].filter(Boolean).join(' ').trim();
  if (!q) return null;
  const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
  const res = await fetch(searchUrl, {
    headers: { 'User-Agent': 'Lyravibe/1.0 (https://github.com)' },
  });
  if (!res.ok) return null;
  const items = (await res.json()) as LrcLibItem[];
  if (!Array.isArray(items) || items.length === 0) return null;
  // Strongly prefer entries that include timestamped syncedLyrics
  const withSynced = items.find((item) => typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 0);
  if (withSynced) return withSynced;
  return items[0] ?? null;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const rawUrl = pickQueryString(req.query?.url).trim();
  const rawQuery = pickQueryString(req.query?.q).trim();

  if (!rawUrl && !rawQuery) {
    res.status(400).json({ error: 'Provide a YouTube link or a song search query.' });
    return;
  }

  try {
    let videoId: string | undefined;
    let title = rawQuery;
    let artist = '';
    let thumbnailUrl: string | undefined;

    if (rawUrl) {
      const id = extractVideoId(rawUrl);
      if (!id) {
        res.status(400).json({ error: 'Please paste a valid YouTube or YouTube Music link.' });
        return;
      }
      videoId = id;
      const canonical = `https://www.youtube.com/watch?v=${id}`;
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`
      );
      if (oembedRes.ok) {
        const meta = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        const cleaned = cleanTitle(meta.title ?? '', meta.author_name ?? '');
        title = cleaned.track;
        artist = cleaned.artist;
        thumbnailUrl = meta.thumbnail_url;
      } else {
        res.status(404).json({ error: 'Could not read that YouTube video title. Try searching by Artist and Song instead.' });
        return;
      }
    } else {
      const cleaned = cleanTitle(rawQuery);
      title = cleaned.track;
      artist = cleaned.artist;
    }

    let match = await searchLrcLib(title, artist);
    if (!match && artist) {
      // Retry with track title only in case channel name differed from artist
      match = await searchLrcLib(title, '');
    }

    res.status(200).json({
      title: match?.trackName || title,
      artist: match?.artistName || artist || 'Unknown Artist',
      videoId,
      durationSec: typeof match?.duration === 'number' ? Math.round(match.duration) : undefined,
      syncedLyrics: match?.syncedLyrics ?? null,
      plainLyrics: match?.plainLyrics ?? null,
      source: match && (match.syncedLyrics || match.plainLyrics) ? 'lrclib' : 'none',
      thumbnailUrl,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lookup failed.';
    res.status(502).json({ error: msg.slice(0, 200) });
  }
}

import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared default Gemini client for text summarization & structured analysis
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for audio transcription (gemini-3.5-transcribe)
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_AUDIO_MIMES = new Set<string>([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'audio/x-m4a',
  'audio/aac',
]);

const MODE_INSTRUCTIONS: Record<string, string> = {
  executive:
    'Analyze this meeting or audio transcript as an executive briefing. Focus on a concise overview, key decisions and takeaways, concrete action items with owners/deadlines if stated (otherwise "Unassigned" / "Not specified"), and unresolved questions.',
  study:
    'Analyze this audio transcript as clear study notes. Focus on the central topic overview, key facts/definitions as highlights, concept-by-concept structured sections, any follow-up study tasks as actionItems, and self-test review questions in questions.',
  brainstorm:
    'Analyze this audio transcript as a creative brainstorming synthesis. Group ideas into themed sections, highlight standout ideas and trade-offs, capture next experiments or prototypes in actionItems, and list open questions worth exploring.',
  detailed:
    'Analyze this audio transcript as a thorough, structured topic-by-topic outline. Preserve important nuances, quotes, risks, and context inside sections, list all concrete follow-ups in actionItems, and capture any open items or clarifications in questions.',
};

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short descriptive title (4 to 8 words).' },
    overview: { type: 'string', description: 'Clear 2 to 4 sentence summary of the audio.' },
    highlights: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 6 concise key takeaways or decisions.',
    },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
        },
        required: ['heading', 'bullets'],
      },
      description: '2 to 5 organized note sections.',
    },
    actionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          task: { type: 'string' },
          owner: { type: 'string' },
          due: { type: 'string' },
        },
        required: ['task', 'owner', 'due'],
      },
      description: 'Concrete follow-up tasks or next steps mentioned in the transcript.',
    },
    questions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Open questions, clarifications, or review questions.',
    },
    sentiment: {
      type: 'string',
      description: 'Short 1 to 3 word tone label, e.g. "Constructive", "Focused", "Reflective", "Urgent".',
    },
  },
  required: ['title', 'overview', 'highlights', 'sections', 'actionItems', 'questions', 'sentiment'],
};

function normalizeMime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(base) ? base : null;
}

function getUpstreamErrorMessage(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; code?: number; message?: string };
  const status = typeof e?.status === 'number' ? e.status : typeof e?.code === 'number' ? e.code : 500;
  const rawMsg = typeof e?.message === 'string' ? e.message : 'Upstream service error.';

  if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Please verify your Gemini API key in Settings > Secrets and try again.',
    };
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your billing plan in Settings > Secrets.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg.slice(0, 260),
  };
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured. Add GEMINI_API_KEY in Settings > Secrets to enable transcription and note analysis.',
    });
    return false;
  }
  return true;
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '26mb' }));

  // POST /api/notes/transcribe -> Raw verbatim transcription via gemini-3.5-transcribe
  app.post('/api/notes/transcribe', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as { audioBase64?: unknown; mimeType?: unknown };
    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = normalizeMime(body?.mimeType);

    if (!audioBase64) {
      res.status(400).json({ error: 'Missing recorded audio data.' });
      return;
    }
    if (!mimeType) {
      res.status(400).json({
        error: 'Unsupported audio format. Use WebM, OGG, MP4/M4A, MP3, WAV, AAC, or FLAC.',
      });
      return;
    }
    // Enforce ~18 MB decoded ceiling (base64 is ~4/3x binary size)
    if (audioBase64.length > 25_000_000) {
      res.status(413).json({
        error: 'Audio recording is too large (max ~18 MB per clip). Stop earlier or upload a shorter clip.',
      });
      return;
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(audioBase64)) {
      res.status(400).json({ error: 'Invalid base64 audio payload.' });
      return;
    }

    try {
      const cleanBase64 = audioBase64.replace(/\s+/g, '');
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Provide an accurate, clean raw transcription of this audio. Preserve speaker turns with labels like "Speaker 1:" when multiple speakers are clearly audible. Include punctuation and natural paragraph breaks. Do not add summaries or commentary.',
          },
        ],
        store: false,
      });

      const rawTranscript = (interaction.output_text ?? '').trim();
      if (!rawTranscript) {
        res.status(422).json({
          error: 'No clear speech was detected in this recording. Ensure the source tab had "Share audio" enabled or check your microphone level.',
        });
        return;
      }

      res.json({ rawTranscript });
    } catch (err) {
      const mapped = getUpstreamErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // POST /api/notes/analyze -> Structured note summary & analyzer via gemini-helium
  app.post('/api/notes/analyze', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    const body = req.body as { transcript?: unknown; mode?: unknown };
    const transcript = typeof body?.transcript === 'string' ? body.transcript.trim() : '';
    const mode = typeof body?.mode === 'string' && body.mode in MODE_INSTRUCTIONS ? body.mode : null;

    if (!transcript || transcript.length < 12) {
      res.status(400).json({ error: 'Transcript is too short to analyze.' });
      return;
    }
    if (transcript.length > 160_000) {
      res.status(413).json({ error: 'Transcript exceeds the 160,000-character limit.' });
      return;
    }
    if (!mode) {
      res.status(400).json({ error: 'Invalid analysis mode.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: `${MODE_INSTRUCTIONS[mode]} Return only grounded facts from the provided transcript. Do not fabricate names, dates, or quotes.`,
        input: `Transcript:\n\n${transcript}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_SCHEMA,
        },
      });

      const rawJson = (interaction.output_text ?? '').trim();
      const parsed = JSON.parse(rawJson);

      res.json({
        analysis: {
          mode,
          title: typeof parsed.title === 'string' ? parsed.title : 'Meeting Notes',
          overview: typeof parsed.overview === 'string' ? parsed.overview : '',
          highlights: Array.isArray(parsed.highlights) ? parsed.highlights.map(String) : [],
          sections: Array.isArray(parsed.sections)
            ? parsed.sections.map((s: { heading?: unknown; bullets?: unknown }) => ({
                heading: typeof s?.heading === 'string' ? s.heading : 'Notes',
                bullets: Array.isArray(s?.bullets) ? s.bullets.map(String) : [],
              }))
            : [],
          actionItems: Array.isArray(parsed.actionItems)
            ? parsed.actionItems.map((a: { task?: unknown; owner?: unknown; due?: unknown }) => ({
                task: typeof a?.task === 'string' ? a.task : '',
                owner: typeof a?.owner === 'string' ? a.owner : 'Unassigned',
                due: typeof a?.due === 'string' ? a.due : 'Not specified',
              }))
            : [],
          questions: Array.isArray(parsed.questions) ? parsed.questions.map(String) : [],
          sentiment: typeof parsed.sentiment === 'string' ? parsed.sentiment : 'Neutral',
          generatedAt: Date.now(),
        },
      });
    } catch (err) {
      const mapped = getUpstreamErrorMessage(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // GET /api/lyrics/youtube -> Fetch YouTube video metadata (oEmbed) + synced LRCLIB lyrics
  const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const YT_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
  ]);

  const extractYtId = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim();
    if (YT_ID_RE.test(trimmed)) return trimmed;
    let parsed: URL;
    try {
      parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    } catch {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!YT_HOSTS.has(host)) return null;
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
    return YT_ID_RE.test(id) ? id : null;
  };

  const cleanSongMeta = (rawTitle: string, rawAuthor = '') => {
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
  };

  const queryLrcLib = async (track: string, artist: string) => {
    const q = [artist, track].filter(Boolean).join(' ').trim();
    if (!q) return null;
    const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
      headers: { 'User-Agent': 'Lyravibe/1.0' },
    });
    if (!r.ok) return null;
    const items = (await r.json()) as Array<{
      trackName?: string;
      artistName?: string;
      duration?: number;
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }>;
    if (!Array.isArray(items) || items.length === 0) return null;
    return (
      items.find((i) => typeof i.syncedLyrics === 'string' && i.syncedLyrics.trim().length > 0) ??
      items[0]
    );
  };

  app.get('/api/lyrics/youtube', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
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
        const id = extractYtId(rawUrl);
        if (!id) {
          res.status(400).json({ error: 'Please paste a valid YouTube or YouTube Music link.' });
          return;
        }
        videoId = id;
        const canonical = `https://www.youtube.com/watch?v=${id}`;
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`
        );
        if (!oembedRes.ok) {
          res.status(404).json({ error: 'Could not read that YouTube video title. Try searching by Artist and Song instead.' });
          return;
        }
        const meta = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        const cleaned = cleanSongMeta(meta.title ?? '', meta.author_name ?? '');
        title = cleaned.track;
        artist = cleaned.artist;
        thumbnailUrl = meta.thumbnail_url;
      } else {
        const cleaned = cleanSongMeta(rawQuery);
        title = cleaned.track;
        artist = cleaned.artist;
      }

      let match = await queryLrcLib(title, artist);
      if (!match && artist) {
        match = await queryLrcLib(title, '');
      }

      res.json({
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
  });

  // Frontend middleware / static serving
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lyravibe server listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

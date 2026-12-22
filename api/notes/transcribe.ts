import { GoogleGenAI } from '@google/genai';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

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

function normalizeMime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  return ALLOWED_AUDIO_MIMES.has(base) ? base : null;
}

function mapError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; code?: number; message?: string };
  const status = typeof e?.status === 'number' ? e.status : typeof e?.code === 'number' ? e.code : 500;
  const rawMsg = typeof e?.message === 'string' ? e.message : 'Upstream service error.';

  if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    return { status: 403, message: 'Please verify GEMINI_API_KEY in your Vercel Environment Variables.' };
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'Rate limit or quota reached. Please wait a moment and try again.' };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: rawMsg.slice(0, 260) };
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Vercel Project Settings > Environment Variables.',
    });
    return;
  }

  let parsedBody: { audioBase64?: unknown; mimeType?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      parsedBody = JSON.parse(req.body || '{}') as { audioBase64?: unknown; mimeType?: unknown };
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else {
    parsedBody = (req.body ?? {}) as { audioBase64?: unknown; mimeType?: unknown };
  }

  const audioBase64 = typeof parsedBody.audioBase64 === 'string' ? parsedBody.audioBase64.trim() : '';
  const mimeType = normalizeMime(parsedBody.mimeType);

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
  if (audioBase64.length > 25_000_000) {
    res.status(413).json({
      error: 'Audio recording is too large (max ~18 MB per clip).',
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
        { type: 'audio', data: cleanBase64, mime_type: mimeType },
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
        error: 'No clear speech was detected in this recording.',
      });
      return;
    }

    res.status(200).json({ rawTranscript });
  } catch (err) {
    const mapped = mapError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}

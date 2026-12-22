import type { IncomingMessage } from 'node:http';
import { GoogleGenAI } from '@google/genai';

interface VercelLikeRequest extends IncomingMessage {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_AUDIO_BYTES = 18 * 1024 * 1024;
const HEADER_SEP = Buffer.from('\r\n\r\n');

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

const SUMMARY_SCHEMA = {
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
      description: '1 to 4 organized note sections.',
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
      description: 'Open questions or clarifications.',
    },
    sentiment: {
      type: 'string',
      description: 'Short 1 to 3 word tone label.',
    },
  },
  required: ['title', 'overview', 'highlights', 'sections', 'actionItems', 'questions', 'sentiment'],
};

function getHeader(req: VercelLikeRequest, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] ?? '';
  return typeof val === 'string' ? val : '';
}

function normalizeMime(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const base = raw.split(';')[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return null;
}

function inferMimeFromFilename(filename: string): string | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.aac')) return 'audio/aac';
  return null;
}

async function readRawBody(req: VercelLikeRequest, limitBytes: number): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > limitBytes) {
      const err = new Error('Audio recording is too large for upload (max ~18 MB).') as Error & { status?: number };
      err.status = 413;
      throw err;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function parseMultipartForm(body: Buffer, contentType: string): {
  fileBuffer: Buffer | null;
  fileMime: string | null;
  fileName: string;
  fields: Record<string, string>;
} {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) {
    throw new Error('Missing multipart boundary header.');
  }
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);

  const fields: Record<string, string> = {};
  let fileBuffer: Buffer | null = null;
  let fileMime: string | null = null;
  let fileName = '';

  let pos = body.indexOf(delimiter);
  while (pos !== -1) {
    const nextPos = body.indexOf(delimiter, pos + delimiter.length);
    if (nextPos === -1) break;

    let part = body.subarray(pos + delimiter.length, nextPos);
    if (part.length >= 2 && part[0] === 0x2d && part[1] === 0x2d) break; // -- closing boundary
    if (part.length >= 2 && part[0] === 0x0d && part[1] === 0x0a) {
      part = part.subarray(2);
    }
    if (part.length >= 2 && part[part.length - 2] === 0x0d && part[part.length - 1] === 0x0a) {
      part = part.subarray(0, part.length - 2);
    }

    const headerEnd = part.indexOf(HEADER_SEP);
    if (headerEnd !== -1) {
      const headerText = part.subarray(0, headerEnd).toString('utf8');
      const content = part.subarray(headerEnd + HEADER_SEP.length);

      const nameMatch = headerText.match(/name="([^"]+)"/i);
      const filenameMatch = headerText.match(/filename="([^"]*)"/i);
      const typeMatch = headerText.match(/content-type:\s*([^\r\n]+)/i);

      if (nameMatch) {
        const fieldName = nameMatch[1];
        if (filenameMatch) {
          fileName = filenameMatch[1] || 'recording.webm';
          fileMime =
            normalizeMime(typeMatch?.[1]) ||
            inferMimeFromFilename(fileName) ||
            'audio/webm';
          fileBuffer = content;
        } else {
          fields[fieldName] = content.toString('utf8').trim();
        }
      }
    }

    pos = nextPos;
  }

  return { fileBuffer, fileMime, fileName, fields };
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({
      error: 'GEMINI_API_KEY is missing. Add it in Vercel Project Settings > Environment Variables and redeploy.',
    });
    return;
  }

  let audioBase64 = '';
  let mimeType: string | null = null;
  let mode: 'transcribe' | 'summarize' = 'transcribe';

  try {
    const contentType = getHeader(req, 'content-type');
    if (contentType.toLowerCase().includes('multipart/form-data')) {
      const raw = await readRawBody(req, MAX_AUDIO_BYTES + 256 * 1024);
      const parsed = parseMultipartForm(raw, contentType);
      if (!parsed.fileBuffer || parsed.fileBuffer.length === 0) {
        res.status(400).json({ error: 'No audio file was included in the FormData upload.' });
        return;
      }
      if (parsed.fileBuffer.length > MAX_AUDIO_BYTES) {
        res.status(413).json({ error: 'Audio recording is too large (max ~18 MB per clip).' });
        return;
      }
      audioBase64 = parsed.fileBuffer.toString('base64');
      mimeType = normalizeMime(parsed.fileMime) || inferMimeFromFilename(parsed.fileName);
      mode = parsed.fields.mode === 'summarize' ? 'summarize' : 'transcribe';
    } else {
      let jsonBody: { audioBase64?: unknown; mimeType?: unknown; mode?: unknown } = {};
      if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        jsonBody = req.body as { audioBase64?: unknown; mimeType?: unknown; mode?: unknown };
      } else {
        const raw = await readRawBody(req, 26 * 1024 * 1024);
        jsonBody = JSON.parse(raw.toString('utf8') || '{}') as {
          audioBase64?: unknown;
          mimeType?: unknown;
          mode?: unknown;
        };
      }
      audioBase64 = typeof jsonBody.audioBase64 === 'string' ? jsonBody.audioBase64.replace(/\s+/g, '') : '';
      mimeType = normalizeMime(jsonBody.mimeType);
      mode = jsonBody.mode === 'summarize' ? 'summarize' : 'transcribe';
      if (audioBase64.length > 25_000_000) {
        res.status(413).json({ error: 'Audio recording is too large (max ~18 MB per clip).' });
        return;
      }
      if (audioBase64 && !/^[A-Za-z0-9+/=]+$/.test(audioBase64)) {
        res.status(400).json({ error: 'Invalid base64 audio payload.' });
        return;
      }
    }
  } catch (err) {
    const mapped = mapError(err);
    res.status(mapped.status === 500 ? 400 : mapped.status).json({ error: mapped.message });
    return;
  }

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

  try {
    const audioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const sttInteraction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        { type: 'audio', data: audioBase64, mime_type: mimeType },
        {
          type: 'text',
          text: 'Provide an accurate, clean raw transcription of this audio. Preserve speaker turns with labels like "Speaker 1:" when multiple speakers are clearly audible. Include punctuation and natural paragraph breaks. Do not add summaries or commentary.',
        },
      ],
      store: false,
    });

    const transcript = (sttInteraction.output_text ?? '').trim();
    if (!transcript) {
      res.status(422).json({
        error: 'No clear speech was detected in this recording. Check your microphone level or ensure "Share tab audio" was enabled.',
      });
      return;
    }

    if (mode !== 'summarize') {
      res.status(200).json({ transcript, rawTranscript: transcript, summary: null, analysis: null });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const summaryInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'Analyze this audio transcript as an executive briefing. Focus on a concise overview, 3 to 6 key takeaways, concrete action items with owners/deadlines if stated (otherwise "Unassigned" / "Not specified"), and open questions. Return only grounded facts from the transcript.',
      input: `Transcript:\n\n${transcript}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SUMMARY_SCHEMA,
      },
    });

    const rawSummaryText = (summaryInteraction.output_text ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '');
    const parsed = JSON.parse(rawSummaryText);
    const summary = {
      mode: 'executive' as const,
      title: typeof parsed.title === 'string' ? parsed.title : 'Meeting Summary',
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
    };

    res.status(200).json({ transcript, rawTranscript: transcript, summary, analysis: summary });
  } catch (err) {
    const mapped = mapError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}

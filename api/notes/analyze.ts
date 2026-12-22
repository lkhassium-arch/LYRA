import { GoogleGenAI } from '@google/genai';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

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
      description: 'Short 1 to 3 word tone label.',
    },
  },
  required: ['title', 'overview', 'highlights', 'sections', 'actionItems', 'questions', 'sentiment'],
};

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

  let parsedBody: { transcript?: unknown; mode?: unknown } = {};
  if (typeof req.body === 'string') {
    try {
      parsedBody = JSON.parse(req.body || '{}') as { transcript?: unknown; mode?: unknown };
    } catch {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
  } else {
    parsedBody = (req.body ?? {}) as { transcript?: unknown; mode?: unknown };
  }

  const transcript = typeof parsedBody.transcript === 'string' ? parsedBody.transcript.trim() : '';
  const mode = typeof parsedBody.mode === 'string' && parsedBody.mode in MODE_INSTRUCTIONS ? parsedBody.mode : null;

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

    res.status(200).json({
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
    const mapped = mapError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
}

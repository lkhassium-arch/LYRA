/**
 * Local Monthly Usage Tracker
 * Tracks actual transcriptions, recorded audio duration/MB, and note analyses
 * performed in this browser for the current calendar month (YYYY-MM).
 */

export interface MonthlyUsage {
  monthKey: string;
  transcriptions: number;
  analyses: number;
  audioDurationMs: number;
  audioBytes: number;
}

const STORAGE_KEY_PREFIX = 'lyravibe:usage:';

export function getCurrentMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getCurrentMonthLabel(date = new Date()): string {
  return date.toLocaleString(undefined, { month: 'long', year: 'numeric' });
}

export function loadMonthlyUsage(monthKey = getCurrentMonthKey()): MonthlyUsage {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${monthKey}`);
    if (!raw) {
      return { monthKey, transcriptions: 0, analyses: 0, audioDurationMs: 0, audioBytes: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<MonthlyUsage>;
    return {
      monthKey,
      transcriptions: typeof parsed.transcriptions === 'number' ? parsed.transcriptions : 0,
      analyses: typeof parsed.analyses === 'number' ? parsed.analyses : 0,
      audioDurationMs: typeof parsed.audioDurationMs === 'number' ? parsed.audioDurationMs : 0,
      audioBytes: typeof parsed.audioBytes === 'number' ? parsed.audioBytes : 0,
    };
  } catch {
    return { monthKey, transcriptions: 0, analyses: 0, audioDurationMs: 0, audioBytes: 0 };
  }
}

function saveMonthlyUsage(usage: MonthlyUsage): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${usage.monthKey}`, JSON.stringify(usage));
  } catch {
    // Storage quota ignored
  }
}

export function recordTranscriptionUsage(durationMs: number, byteSize: number): MonthlyUsage {
  const current = loadMonthlyUsage();
  const updated: MonthlyUsage = {
    ...current,
    transcriptions: current.transcriptions + 1,
    audioDurationMs: current.audioDurationMs + Math.max(0, durationMs),
    audioBytes: current.audioBytes + Math.max(0, byteSize),
  };
  saveMonthlyUsage(updated);
  return updated;
}

export function recordAnalysisUsage(): MonthlyUsage {
  const current = loadMonthlyUsage();
  const updated: MonthlyUsage = {
    ...current,
    analyses: current.analyses + 1,
  };
  saveMonthlyUsage(updated);
  return updated;
}

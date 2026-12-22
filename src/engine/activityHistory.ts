/**
 * Browser-local Activity History for Recordings, Transcriptions & Note Analyses.
 * Stores concise event records in localStorage so users can review every recorded
 * session, upload, transcription, summary run, and error across reloads.
 */

export type ActivityEventType =
  | 'recording_started'
  | 'recording_stopped'
  | 'audio_uploaded'
  | 'transcript_ready'
  | 'summary_ready'
  | 'error';

export interface ActivityLogEntry {
  id: string;
  type: ActivityEventType;
  title: string;
  detail: string;
  timestamp: number;
  sessionId?: string;
}

const STORAGE_ACTIVITY_KEY = 'lyravibe:activity:v1';
const MAX_ENTRIES = 60;

export function loadActivityLog(): ActivityLogEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ActivityLogEntry =>
          item !== null &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.type === 'string' &&
          typeof item.title === 'string' &&
          typeof item.timestamp === 'number'
      )
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function saveActivityLog(entries: ActivityLogEntry[]): ActivityLogEntry[] {
  const trimmed = entries.slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_ACTIVITY_KEY, JSON.stringify(trimmed));
  } catch {
    // Storage quota ignored
  }
  return trimmed;
}

export function appendActivityEntry(
  current: ActivityLogEntry[],
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>
): ActivityLogEntry[] {
  const created: ActivityLogEntry = {
    ...entry,
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  return saveActivityLog([created, ...current]);
}

export function clearActivityLog(): ActivityLogEntry[] {
  try {
    localStorage.removeItem(STORAGE_ACTIVITY_KEY);
  } catch {
    // Storage access ignored
  }
  return [];
}

export function formatActivityTypeLabel(type: ActivityEventType): string {
  switch (type) {
    case 'recording_started':
      return 'Recorded';
    case 'recording_stopped':
      return 'Clip Saved';
    case 'audio_uploaded':
      return 'Uploaded';
    case 'transcript_ready':
      return 'Transcribed';
    case 'summary_ready':
      return 'Summarized';
    case 'error':
      return 'Issue';
  }
}

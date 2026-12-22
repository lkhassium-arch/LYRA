/**
 * Browser Extension Bridge for Live YouTube Tab Sync
 * Validates postMessage events from the companion Lyravibe Chrome Extension
 * so the web app and floating PiP window automatically track the active
 * YouTube video's title, timestamp, and play/pause state.
 */

import { extractYouTubeVideoId } from './youtubeLyrics';

export interface YouTubeExtensionSyncPayload {
  videoId: string | null;
  url: string;
  title: string;
  artist: string;
  currentTimeMs: number;
  durationMs: number;
  isPlaying: boolean;
}

const SYNC_MESSAGE_TYPE = 'LYRAVIBE_YOUTUBE_SYNC';
const CONTROL_MESSAGE_TYPE = 'LYRAVIBE_YOUTUBE_CONTROL';

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function subscribeYouTubeExtensionSync(
  onSync: (payload: YouTubeExtensionSyncPayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handler = (event: MessageEvent) => {
    if (event.source !== window) return;
    const raw = event.data as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object' || raw.type !== SYNC_MESSAGE_TYPE) return;

    const url = clampString(raw.url, 320);
    const title = clampString(raw.title, 200);
    const artist = clampString(raw.artist, 140);
    const videoId = extractYouTubeVideoId(clampString(raw.videoId, 32) || url);

    const currentSec =
      typeof raw.currentTimeSec === 'number' && Number.isFinite(raw.currentTimeSec)
        ? Math.max(0, raw.currentTimeSec)
        : 0;
    const durationSec =
      typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec)
        ? Math.max(0, raw.durationSec)
        : 0;
    const isPlaying = Boolean(raw.isPlaying);

    if (!title && !videoId) return;

    onSync({
      videoId,
      url,
      title,
      artist,
      currentTimeMs: currentSec * 1000,
      durationMs: durationSec * 1000,
      isPlaying,
    });
  };

  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}

export function sendYouTubeExtensionControl(action: 'toggle_play' | 'seek', seekSec?: number): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      type: CONTROL_MESSAGE_TYPE,
      action,
      ...(typeof seekSec === 'number' && Number.isFinite(seekSec) ? { seekSec: Math.max(0, seekSec) } : {}),
    },
    window.location.origin
  );
}

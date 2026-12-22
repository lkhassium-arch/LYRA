import { useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Loader2,
  Mic,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEMO_TRACKS, type DemoTrack } from '../engine/demoSynth';
import { exportToLrc, formatClock, parseLyrics } from '../engine/lrcParser';
import { exportAsPdf, exportAsWordDocx } from '../engine/docExports';
import { plainTextToSafeHtml } from '../engine/googleWorkspace';
import { isSpeechRecognitionSupported } from '../engine/speechLyrics';
import { lookupSyncedLyrics, type SyncedLyricsLookupResult } from '../engine/youtubeLyrics';
import type { LyricLine, LyricSheet, VibeTheme } from '../engine/vibeTypes';
import type { CaptionMode } from './LyricStage';
import { GoogleExportControls } from './GoogleExportControls';

interface LyricsStudioDrawerProps {
  theme: VibeTheme;
  trackTitle: string;
  trackArtist: string;
  lines: LyricLine[];
  activeIndex: number;
  currentTimeMs: number;
  durationMs: number;
  liveCaptionsActive: boolean;
  captionMode: CaptionMode;
  syncOffsetMs: number;
  isFloatingOpen: boolean;
  floatingSupported: boolean;
  isSyncedClockPlaying: boolean;
  savedSheets: LyricSheet[];
  driveUserEmail: string | null;
  driveToken: string | null;
  isSigningInDrive: boolean;
  onDriveSignIn: () => Promise<string | null>;
  onDriveSignOut: () => Promise<void>;
  onDriveAuthExpired: () => void;
  onClose: () => void;
  onApplyLyrics: (title: string, artist: string, lines: LyricLine[]) => void;
  onToggleLiveCaptions: () => void;
  onChangeCaptionMode: (mode: CaptionMode) => void;
  onNudgeSyncOffset: (deltaMs: number) => void;
  onResetSyncOffset: () => void;
  onToggleFloating: () => void;
  onStartSyncedLyricsClock: (durationMs: number) => void;
  onToggleSyncedClock: () => void;
  onConnectTabAudio: () => void;
  onSaveSheet: (title: string, artist: string, lines: LyricLine[]) => void;
  onLoadSheet: (sheet: LyricSheet) => void;
  onDeleteSheet: (id: string) => void;
  onStartDemoTrack: (track: DemoTrack) => void;
  onStampLine: (index: number, timeMs: number) => void;
}

export function LyricsStudioDrawer({
  theme,
  trackTitle,
  trackArtist,
  lines,
  activeIndex,
  currentTimeMs,
  durationMs,
  liveCaptionsActive,
  captionMode,
  syncOffsetMs,
  isFloatingOpen,
  floatingSupported,
  isSyncedClockPlaying,
  savedSheets,
  driveUserEmail,
  driveToken,
  isSigningInDrive,
  onDriveSignIn,
  onDriveSignOut,
  onDriveAuthExpired,
  onClose,
  onApplyLyrics,
  onToggleLiveCaptions,
  onChangeCaptionMode,
  onNudgeSyncOffset,
  onResetSyncOffset,
  onToggleFloating,
  onStartSyncedLyricsClock,
  onToggleSyncedClock,
  onConnectTabAudio,
  onSaveSheet,
  onLoadSheet,
  onDeleteSheet,
  onStartDemoTrack,
  onStampLine,
}: LyricsStudioDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [titleInput, setTitleInput] = useState(trackTitle);
  const [artistInput, setArtistInput] = useState(trackArtist);
  const [rawText, setRawText] = useState(() => exportToLrc(lines));
  const [tab, setTab] = useState<'youtube' | 'editor' | 'sync' | 'library'>('youtube');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [ytInput, setYtInput] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytMatch, setYtMatch] = useState<SyncedLyricsLookupResult | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);

  const speechSupported = isSpeechRecognitionSupported();
  const offsetSec = syncOffsetMs / 1000;
  const offsetLabel = `${offsetSec >= 0 ? '+' : ''}${offsetSec.toFixed(1)}s`;

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2600);
  };

  const handleApply = () => {
    const parsed = parseLyrics(rawText, durationMs > 0 ? durationMs : 60000);
    const nextTitle = parsed.title || titleInput.trim() || 'Untitled Track';
    const nextArtist = parsed.artist || artistInput.trim() || 'Custom Lyrics';
    setTitleInput(nextTitle);
    setArtistInput(nextArtist);
    onApplyLyrics(nextTitle, nextArtist, parsed.lines);
    flashStatus(
      parsed.hasTimestamps
        ? `Loaded ${parsed.lines.length} synced lines`
        : `Loaded ${parsed.lines.length} lines with auto spacing`
    );
  };

  const handleSave = () => {
    const parsed = parseLyrics(rawText, durationMs > 0 ? durationMs : 60000);
    const nextTitle = parsed.title || titleInput.trim() || 'Untitled Track';
    const nextArtist = parsed.artist || artistInput.trim() || 'Custom Lyrics';
    onApplyLyrics(nextTitle, nextArtist, parsed.lines);
    onSaveSheet(nextTitle, nextArtist, parsed.lines);
    flashStatus(`Saved "${nextTitle}" locally`);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setRawText(content);
      const parsed = parseLyrics(content, durationMs > 0 ? durationMs : 60000);
      const baseName = file.name.replace(/\.(lrc|txt)$/i, '');
      const nextTitle = parsed.title || baseName;
      const nextArtist = parsed.artist || 'Imported File';
      setTitleInput(nextTitle);
      setArtistInput(nextArtist);
      onApplyLyrics(nextTitle, nextArtist, parsed.lines);
      flashStatus(`Imported ${parsed.lines.length} lines from ${file.name}`);
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const handleDownloadLrc = () => {
    const content = exportToLrc(lines, trackTitle, trackArtist);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${trackTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'lyrics'}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
    flashStatus('Downloaded .lrc file');
  };

  const handleYouTubeLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const input = ytInput.trim();
    if (!input) {
      setYtError('Paste a YouTube link or type a song title and artist.');
      return;
    }

    setYtError(null);
    setIsLookingUp(true);
    setThumbFailed(false);
    try {
      const looksLikeUrl =
        /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(input) ||
        /^[A-Za-z0-9_-]{11}$/.test(input);
      const result = await lookupSyncedLyrics(
        looksLikeUrl ? { url: input } : { query: input }
      );
      setYtMatch(result);

      const fallbackDurationMs =
        typeof result.durationSec === 'number' && result.durationSec > 0
          ? result.durationSec * 1000
          : durationMs > 0
            ? durationMs
            : 180000;
      const chosenLyrics = result.syncedLyrics || result.plainLyrics || '';

      setTitleInput(result.title);
      setArtistInput(result.artist || 'YouTube');
      if (chosenLyrics) {
        setRawText(chosenLyrics);
        const parsed = parseLyrics(chosenLyrics, fallbackDurationMs);
        onApplyLyrics(result.title, result.artist || 'YouTube', parsed.lines);
        onStartSyncedLyricsClock(fallbackDurationMs);
        flashStatus(
          result.syncedLyrics
            ? `Synced ${parsed.lines.length} timed lines for "${result.title}"`
            : `Loaded ${parsed.lines.length} plain lines (auto-spaced)`
        );
      } else {
        setYtError(
          `Found "${result.title}", but no public lyrics match yet. Try editing the song title + artist or paste lyrics in Edit.`
        );
      }
    } catch (err) {
      setYtError(
        err instanceof Error ? err.message : 'Could not fetch synced lyrics right now.'
      );
    } finally {
      setIsLookingUp(false);
    }
  };

  return (
    <aside
      aria-label="Lyrics studio"
      className="fixed top-0 right-0 z-40 flex h-full w-full max-w-lg flex-col border-l backdrop-blur-xl transition-colors duration-500"
      style={{
        backgroundColor: theme.palette.surface,
        borderColor: theme.palette.border,
        color: theme.palette.textPrimary,
      }}
    >
      <div
        className="flex items-center justify-between border-b px-6 py-4"
        style={{ borderColor: theme.palette.border }}
      >
        <div>
          <h2 className="text-base font-semibold tracking-tight">Lyrics Studio</h2>
          <p className="text-xs" style={{ color: theme.palette.textMuted }}>
            YouTube pre-sync, floating glass captions, .lrc import, and tap-sync
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close lyrics studio"
          className="rounded-lg p-2 transition-opacity hover:opacity-100 opacity-75"
          style={{ color: theme.palette.textPrimary }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode segmented tabs */}
      <div
        className="flex items-center gap-1 border-b px-5 py-2.5 overflow-x-auto"
        style={{ borderColor: theme.palette.border }}
      >
        {(['youtube', 'editor', 'sync', 'library'] as const).map((item) => {
          const active = tab === item;
          const label =
            item === 'youtube'
              ? 'YouTube'
              : item === 'editor'
                ? 'Edit'
                : item === 'sync'
                  ? 'Tap Sync'
                  : 'Saved';
          return (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              style={{
                backgroundColor: active ? theme.palette.accent : 'transparent',
                color: active
                  ? theme.isLight
                    ? '#f8fafc'
                    : '#090c14'
                  : theme.palette.textSecondary,
              }}
            >
              {label}
            </button>
          );
        })}

        <div className="ml-auto">
          <button
            type="button"
            onClick={onToggleLiveCaptions}
            disabled={!speechSupported}
            title={
              speechSupported
                ? 'Stream microphone speech into lyrics'
                : 'Speech recognition unavailable in this browser'
            }
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            style={{
              borderColor: liveCaptionsActive ? theme.palette.accent : theme.palette.border,
              color: liveCaptionsActive ? theme.palette.accent : theme.palette.textPrimary,
            }}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {liveCaptionsActive ? 'Mic On' : 'Live Mic'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 code-scroll">
        {tab === 'youtube' && (
          <div className="space-y-5">
            <form onSubmit={(e) => void handleYouTubeLookup(e)} className="space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs" style={{ color: theme.palette.textMuted }}>
                  YouTube link or Artist + Song
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ytInput}
                    onChange={(e) => setYtInput(e.target.value)}
                    placeholder="https://youtube.com/watch?v=... or Artist - Song"
                    className="min-w-0 flex-1 rounded-lg border bg-transparent px-3 py-2 text-sm focus:outline-none"
                    style={{
                      borderColor: theme.palette.border,
                      color: theme.palette.textPrimary,
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isLookingUp}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: theme.palette.accent,
                      color: theme.isLight ? '#f8fafc' : '#090c14',
                    }}
                  >
                    {isLookingUp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Sync
                  </button>
                </div>
              </label>
              <p className="text-xs leading-relaxed" style={{ color: theme.palette.textMuted }}>
                Loads pre-synced timestamps ahead of playback so upcoming lyrics are ready before they are sung—faster than speech-only captions.
              </p>
            </form>

            {ytError && (
              <p className="text-xs font-medium text-rose-400" role="alert">
                {ytError}
              </p>
            )}

            {ytMatch && (
              <div
                className="flex items-center gap-3 rounded-xl border p-3"
                style={{
                  borderColor: theme.palette.border,
                  backgroundColor: theme.isLight
                    ? 'rgba(15, 23, 42, 0.04)'
                    : 'rgba(255, 255, 255, 0.04)',
                }}
              >
                {ytMatch.thumbnailUrl &&
                  ytMatch.thumbnailUrl.startsWith('https://') &&
                  !thumbFailed && (
                    <img
                      src={ytMatch.thumbnailUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={() => setThumbFailed(true)}
                      className="h-12 w-16 rounded-lg object-cover shrink-0"
                    />
                  )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{ytMatch.title}</p>
                  <p className="truncate text-xs" style={{ color: theme.palette.textMuted }}>
                    {ytMatch.artist || 'Unknown Artist'}
                    {ytMatch.durationSec ? ` · ${formatClock(ytMatch.durationSec * 1000)}` : ''}
                    {' · '}
                    {ytMatch.syncedLyrics
                      ? 'Pre-synced (.lrc)'
                      : ytMatch.plainLyrics
                        ? 'Plain lyrics'
                        : 'No lyrics found'}
                  </p>
                </div>
              </div>
            )}

            {/* Playback & tab audio pairing */}
            <div
              className="space-y-3 border-t pt-4"
              style={{ borderColor: theme.palette.border }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleSyncedClock}
                  disabled={lines.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium disabled:opacity-40 whitespace-nowrap shrink-0"
                  style={{
                    borderColor: isSyncedClockPlaying ? theme.palette.accent : theme.palette.border,
                    color: isSyncedClockPlaying ? theme.palette.accent : theme.palette.textPrimary,
                  }}
                >
                  {isSyncedClockPlaying ? (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isSyncedClockPlaying ? 'Pause Timer' : 'Start Timer'}
                </button>

                <button
                  type="button"
                  onClick={onConnectTabAudio}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                  style={{
                    borderColor: theme.palette.border,
                    color: theme.palette.textPrimary,
                  }}
                >
                  <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                  Match YouTube Tab Audio
                </button>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: theme.palette.textMuted }}>
                Share the YouTube tab audio so the glass blur and background colors react to the song while pre-synced lyrics stay locked to your timer.
              </p>
            </div>

            {/* Fine timing offset */}
            <div
              className="space-y-2 border-t pt-4"
              style={{ borderColor: theme.palette.border }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: theme.palette.textSecondary }}>
                  Timing Offset
                </span>
                <span
                  className="font-[family-name:var(--font-mono)] text-xs tabular-nums"
                  style={{ color: theme.palette.accent }}
                >
                  {offsetLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '-0.5s', delta: -500 },
                  { label: '-0.1s', delta: -100 },
                  { label: '+0.1s', delta: 100 },
                  { label: '+0.5s', delta: 500 },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => onNudgeSyncOffset(btn.delta)}
                    className="rounded-md border px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs font-medium whitespace-nowrap shrink-0"
                    style={{
                      borderColor: theme.palette.border,
                      color: theme.palette.textPrimary,
                    }}
                  >
                    {btn.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={onResetSyncOffset}
                  className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                  style={{
                    borderColor: theme.palette.border,
                    color: theme.palette.textSecondary,
                  }}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>

            {/* Display mode + Floating Chrome window */}
            <div
              className="space-y-3 border-t pt-4"
              style={{ borderColor: theme.palette.border }}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium" style={{ color: theme.palette.textSecondary }}>
                  Stage Style
                </span>
                <div
                  className="flex rounded-lg border p-0.5"
                  style={{ borderColor: theme.palette.border }}
                >
                  {(
                    [
                      { id: 'glass', label: 'Glass Bar' },
                      { id: 'stage', label: 'Full Stage' },
                    ] as const
                  ).map((opt) => {
                    const active = captionMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeCaptionMode(opt.id)}
                        className="rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        style={{
                          backgroundColor: active ? theme.palette.accent : 'transparent',
                          color: active
                            ? theme.isLight
                              ? '#f8fafc'
                              : '#090c14'
                            : theme.palette.textSecondary,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleFloating}
                disabled={!floatingSupported}
                className="flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-40"
                style={{
                  backgroundColor: isFloatingOpen ? 'transparent' : theme.palette.accent,
                  borderWidth: isFloatingOpen ? 1 : 0,
                  borderColor: theme.palette.accent,
                  color: isFloatingOpen
                    ? theme.palette.accent
                    : theme.isLight
                      ? '#f8fafc'
                      : '#090c14',
                }}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {isFloatingOpen ? 'Close Floating Window' : 'Float Over Chrome'}
              </button>

              <p className="text-xs leading-relaxed" style={{ color: theme.palette.textMuted }}>
                {floatingSupported
                  ? 'Opens an always-on-top frosted-glass mini window you can drag over YouTube or any other tab in Chrome.'
                  : 'Floating mini-window requires desktop Chrome or Edge (Document Picture-in-Picture). Use Glass Bar inside this tab instead.'}
              </p>
            </div>
          </div>
        )}

        {tab === 'editor' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs" style={{ color: theme.palette.textMuted }}>
                  Title
                </span>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm focus:outline-none"
                  style={{
                    borderColor: theme.palette.border,
                    color: theme.palette.textPrimary,
                  }}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs" style={{ color: theme.palette.textMuted }}>
                  Artist
                </span>
                <input
                  type="text"
                  value={artistInput}
                  onChange={(e) => setArtistInput(e.target.value)}
                  className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm focus:outline-none"
                  style={{
                    borderColor: theme.palette.border,
                    color: theme.palette.textPrimary,
                  }}
                />
              </label>
            </div>

            <label className="block">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs" style={{ color: theme.palette.textMuted }}>
                  Lyrics (.lrc timestamps optional)
                </span>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                  style={{ color: theme.palette.accent }}
                >
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  Import .lrc / .txt
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".lrc,.txt,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
              <textarea
                rows={12}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={'[00:00.00] First line\n[00:04.50] Second line\nOr paste plain lyrics...'}
                className="w-full resize-none rounded-lg border bg-transparent p-3 font-[family-name:var(--font-mono)] text-xs leading-relaxed focus:outline-none"
                style={{
                  borderColor: theme.palette.border,
                  color: theme.palette.textPrimary,
                }}
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleApply}
                className="rounded-lg px-4 py-2 text-xs font-semibold transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: theme.palette.accent,
                  color: theme.isLight ? '#f8fafc' : '#090c14',
                }}
              >
                Apply to Stage
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                style={{
                  borderColor: theme.palette.border,
                  color: theme.palette.textPrimary,
                }}
              >
                Save Locally
              </button>
              <button
                type="button"
                onClick={handleDownloadLrc}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                style={{
                  borderColor: theme.palette.border,
                  color: theme.palette.textPrimary,
                }}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                .lrc
              </button>
              <button
                type="button"
                onClick={() => {
                  const lrc = exportToLrc(lines, titleInput || trackTitle, artistInput || trackArtist);
                  const docTitle = titleInput.trim() || trackTitle || 'Lyrics';
                  void exportAsWordDocx({
                    title: docTitle,
                    subtitle: artistInput.trim() || trackArtist,
                    filenameBase: docTitle,
                    plainText: rawText.trim() || lrc,
                  }).then((name) => flashStatus(`Downloaded ${name}`));
                }}
                className="rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                style={{
                  borderColor: theme.palette.border,
                  color: theme.palette.textPrimary,
                }}
              >
                .docx
              </button>
              <button
                type="button"
                onClick={() => {
                  const lrc = exportToLrc(lines, titleInput || trackTitle, artistInput || trackArtist);
                  const docTitle = titleInput.trim() || trackTitle || 'Lyrics';
                  const name = exportAsPdf({
                    title: docTitle,
                    subtitle: artistInput.trim() || trackArtist,
                    filenameBase: docTitle,
                    plainText: rawText.trim() || lrc,
                  });
                  flashStatus(`Downloaded ${name}`);
                }}
                className="rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                style={{
                  borderColor: theme.palette.border,
                  color: theme.palette.textPrimary,
                }}
              >
                .pdf
              </button>
            </div>

            <GoogleExportControls
              theme={theme}
              driveUserEmail={driveUserEmail}
              driveToken={driveToken}
              isSigningIn={isSigningInDrive}
              onSignIn={onDriveSignIn}
              onSignOut={onDriveSignOut}
              onAuthExpired={onDriveAuthExpired}
              compact
              getPayload={() => {
                const lrc = exportToLrc(lines, titleInput || trackTitle, artistInput || trackArtist);
                const docTitle = titleInput.trim() || trackTitle || 'Lyrics';
                return {
                  docTitle: `${docTitle} — Lyrics`,
                  safeHtml: plainTextToSafeHtml(
                    docTitle,
                    rawText.trim() || lrc
                  ),
                  driveFilename: `${docTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'lyrics'}.lrc`,
                  driveContent: lrc || rawText,
                  driveMimeType: 'text/plain',
                };
              }}
            />
          </div>
        )}

        {tab === 'sync' && (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed" style={{ color: theme.palette.textSecondary }}>
              While audio plays ({formatClock(currentTimeMs)}), click Stamp on any line to lock it to the exact current moment.
            </p>
            <div className="divide-y" style={{ borderColor: theme.palette.border }}>
              {lines.length === 0 ? (
                <p className="py-8 text-center text-xs" style={{ color: theme.palette.textMuted }}>
                  Add lyrics in Edit & Import first to tap-sync timestamps.
                </p>
              ) : (
                lines.map((line, idx) => (
                  <div
                    key={line.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                    style={{ borderColor: theme.palette.border }}
                  >
                    <div className="min-w-0 flex-1">
                      <span
                        className="mr-2 font-[family-name:var(--font-mono)] text-xs tabular-nums"
                        style={{
                          color: idx === activeIndex ? theme.palette.accent : theme.palette.textMuted,
                        }}
                      >
                        {formatClock(line.timeMs)}
                      </span>
                      <span
                        className="truncate text-sm"
                        style={{
                          color:
                            idx === activeIndex
                              ? theme.palette.textPrimary
                              : theme.palette.textSecondary,
                        }}
                      >
                        {line.text}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onStampLine(idx, currentTimeMs);
                        flashStatus(`Stamped line ${idx + 1} at ${formatClock(currentTimeMs)}`);
                      }}
                      className="rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{
                        borderColor: theme.palette.border,
                        color: theme.palette.textPrimary,
                      }}
                    >
                      Stamp
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'library' && (
          <div className="space-y-6">
            <div>
              <h3 className="mb-2.5 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                Built-in Demo Sessions
              </h3>
              <div className="divide-y" style={{ borderColor: theme.palette.border }}>
                {DEMO_TRACKS.map((track) => (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      onStartDemoTrack(track);
                      setTitleInput(track.title);
                      setArtistInput(track.artist);
                      setRawText(exportToLrc(track.lyrics));
                    }}
                    className="flex w-full items-center justify-between py-3 text-left transition-opacity hover:opacity-100 opacity-85"
                    style={{ borderColor: theme.palette.border }}
                  >
                    <div>
                      <p className="text-sm font-medium">{track.title}</p>
                      <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                        {track.genre} · {track.bpm} BPM
                      </p>
                    </div>
                    <span className="text-xs font-medium" style={{ color: theme.palette.accent }}>
                      Play
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2.5 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                Saved Lyric Sheets
              </h3>
              {savedSheets.length === 0 ? (
                <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                  No saved lyric sheets yet. Use "Save Locally" in the editor to keep your favorites.
                </p>
              ) : (
                <div className="divide-y" style={{ borderColor: theme.palette.border }}>
                  {savedSheets.map((sheet) => (
                    <div
                      key={sheet.id}
                      className="flex items-center justify-between gap-2 py-3"
                      style={{ borderColor: theme.palette.border }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onLoadSheet(sheet);
                          setTitleInput(sheet.title);
                          setArtistInput(sheet.artist);
                          setRawText(exportToLrc(sheet.lines));
                          flashStatus(`Loaded "${sheet.title}"`);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-medium">{sheet.title}</p>
                        <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                          {sheet.artist} · {sheet.lines.length} lines
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${sheet.title}`}
                        onClick={() => onDeleteSheet(sheet.id)}
                        className="rounded-md p-2 opacity-65 hover:opacity-100"
                        style={{ color: theme.palette.textSecondary }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          className="border-t px-6 py-3 text-xs font-medium"
          style={{
            borderColor: theme.palette.border,
            color: theme.palette.accent,
          }}
        >
          {statusMsg}
        </div>
      )}
    </aside>
  );
}

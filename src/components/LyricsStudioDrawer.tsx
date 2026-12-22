import { useRef, useState } from 'react';
import { Download, Mic, Trash2, Upload, X } from 'lucide-react';
import { DEMO_TRACKS, type DemoTrack } from '../engine/demoSynth';
import { exportToLrc, formatClock, parseLyrics } from '../engine/lrcParser';
import { exportAsPdf, exportAsWordDocx } from '../engine/docExports';
import { plainTextToSafeHtml } from '../engine/googleWorkspace';
import { isSpeechRecognitionSupported } from '../engine/speechLyrics';
import type { LyricLine, LyricSheet, VibeTheme } from '../engine/vibeTypes';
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
  const [tab, setTab] = useState<'editor' | 'sync' | 'library'>('editor');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const speechSupported = isSpeechRecognitionSupported();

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
            Paste text, import .lrc, tap-sync, or turn on live captions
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
        className="flex items-center gap-1 border-b px-6 py-2.5"
        style={{ borderColor: theme.palette.border }}
      >
        {(['editor', 'sync', 'library'] as const).map((item) => {
          const active = tab === item;
          const label = item === 'editor' ? 'Edit & Import' : item === 'sync' ? 'Tap Sync' : 'Sessions';
          return (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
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
            title={speechSupported ? 'Stream microphone speech into lyrics' : 'Speech recognition unavailable in this browser'}
            className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
            style={{
              borderColor: liveCaptionsActive ? theme.palette.accent : theme.palette.border,
              color: liveCaptionsActive ? theme.palette.accent : theme.palette.textPrimary,
            }}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            {liveCaptionsActive ? 'Captions On' : 'Live Captions'}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 code-scroll">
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

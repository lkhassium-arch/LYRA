import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  Loader2,
  Mic,
  Monitor,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  appendActivityEntry,
  clearActivityLog,
  formatActivityTypeLabel,
  loadActivityLog,
  type ActivityEventType,
  type ActivityLogEntry,
} from '../engine/activityHistory';
import { formatClock } from '../engine/lrcParser';
import { exportAsPdf, exportAsWordDocx } from '../engine/docExports';
import {
  formatAnalysisAsSafeHtml,
  plainTextToSafeHtml,
} from '../engine/googleWorkspace';
import {
  fileToRecordedAudio,
  formatAnalysisAsMarkdown,
  MeetingAudioRecorder,
  type RecordedAudioResult,
  type RecordingSourceMode,
} from '../engine/meetingRecorder';
import {
  ANALYSIS_MODE_META,
  type AnalysisMode,
  type NoteAnalysis,
  type RecordedNoteSession,
} from '../engine/notesTypes';
import {
  getCurrentMonthLabel,
  loadMonthlyUsage,
  recordAnalysisUsage,
  recordTranscriptionUsage,
  type MonthlyUsage,
} from '../engine/usageTracker';
import type { VibeTheme } from '../engine/vibeTypes';
import { GoogleExportControls } from './GoogleExportControls';

async function readApiResponse<T>(res: Response, fallbackError: string): Promise<{
  data: T | null;
  error: string | null;
}> {
  const rawText = await res.text().catch(() => '');
  let parsed: (T & { error?: string }) | null = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as T & { error?: string };
    } catch {
      parsed = null;
    }
  }

  if (res.ok && parsed) {
    return { data: parsed, error: null };
  }

  if (parsed?.error) {
    return { data: null, error: parsed.error };
  }

  if (res.status === 413) {
    return {
      data: null,
      error: 'Recording is too large for upload (HTTP 413). Keep clips under ~3.2 MB (~12 min speech on Vercel) or upload a shorter clip.',
    };
  }
  if (res.status === 404) {
    return {
      data: null,
      error: 'Transcription endpoint not found (HTTP 404). Make sure the latest api/transcribe.ts and vercel.json are pushed and redeployed.',
    };
  }
  if (res.status === 504) {
    return {
      data: null,
      error: 'Transcription timed out (HTTP 504). Try a shorter recording clip.',
    };
  }

  const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
  return {
    data: null,
    error: snippet ? `HTTP ${res.status}: ${snippet}` : `${fallbackError} (HTTP ${res.status}).`,
  };
}

interface NotesDrawerProps {
  theme: VibeTheme;
  sessions: RecordedNoteSession[];
  driveUserEmail: string | null;
  driveToken: string | null;
  isSigningInDrive: boolean;
  onDriveSignIn: () => Promise<string | null>;
  onDriveSignOut: () => Promise<void>;
  onDriveAuthExpired: () => void;
  onClose: () => void;
  onSaveSession: (session: RecordedNoteSession) => void;
  onDeleteSession: (id: string) => void;
  onSendTranscriptToStage: (title: string, transcript: string) => void;
}

type NotesViewTab = 'record' | 'raw' | 'summary' | 'history';

interface PendingAudioClip {
  result: RecordedAudioResult;
  filename: string;
  previewUrl: string;
  sessionId?: string;
}

interface InlineTranscribeResult {
  sessionId: string;
  title: string;
  mode: 'transcribe' | 'summarize';
  transcript: string;
  summary: NoteAnalysis | null;
  wordCount: number;
  filename: string;
}

function formatSummaryForCopy(summary: NoteAnalysis): string {
  const parts: string[] = [summary.title];
  if (summary.overview) parts.push('', summary.overview);
  if (summary.highlights.length > 0) {
    parts.push('', 'Key Takeaways:');
    summary.highlights.forEach((h) => parts.push(`- ${h}`));
  }
  if (summary.actionItems.length > 0) {
    parts.push('', 'Action Items:');
    summary.actionItems.forEach((a) => parts.push(`- ${a.task} (${a.owner} · ${a.due})`));
  }
  return parts.join('\n');
}

function getExtensionForMime(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'm4a';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}

function formatActivityTime(timestamp: number): string {
  const date = new Date(timestamp);
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr} · ${timeStr}`;
}

export function NotesDrawer({
  theme,
  sessions,
  driveUserEmail,
  driveToken,
  isSigningInDrive,
  onDriveSignIn,
  onDriveSignOut,
  onDriveAuthExpired,
  onClose,
  onSaveSession,
  onDeleteSession,
  onSendTranscriptToStage,
}: NotesDrawerProps) {
  const recorderRef = useRef<MeetingAudioRecorder>(new MeetingAudioRecorder());
  const fileRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const stoppingRef = useRef<boolean>(false);

  const [view, setView] = useState<NotesViewTab>('record');
  const [sourceMode, setSourceMode] = useState<RecordingSourceMode>('mixed');
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [activeAction, setActiveAction] = useState<'transcribe' | 'summarize' | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcribeError, setTranscribeError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<RecordedNoteSession | null>(
    () => sessions[0] ?? null
  );
  const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('executive');
  const [pendingAudio, setPendingAudio] = useState<PendingAudioClip | null>(null);
  const [inlineResult, setInlineResult] = useState<InlineTranscribeResult | null>(null);
  const [showFullTranscript, setShowFullTranscript] = useState(true);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyUsage>(() => loadMonthlyUsage());
  const [activityLog, setActivityLog] = useState<ActivityLogEntry[]>(() => loadActivityLog());

  const isTranscribeBusy = activeAction !== null;

  const logActivity = (
    type: ActivityEventType,
    title: string,
    detail: string,
    sessionId?: string
  ) => {
    setActivityLog((prev) => appendActivityEntry(prev, { type, title, detail, sessionId }));
  };

  useEffect(() => {
    const rec = recorderRef.current;
    return () => {
      if (timerRef.current !== null) clearInterval(timerRef.current);
      rec.cleanup();
    };
  }, []);

  useEffect(() => {
    const url = pendingAudio?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [pendingAudio?.previewUrl]);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 3200);
  };

  const stopTimer = () => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const triggerDownload = (content: string | Blob, filename: string, mime: string) => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const analyzeTranscript = async (
    session: RecordedNoteSession,
    mode: AnalysisMode,
    forceRefresh = false
  ): Promise<NoteAnalysis | null> => {
    if (!forceRefresh && session.analyses[mode]) {
      return session.analyses[mode]!;
    }
    if (!session.rawTranscript.trim()) {
      setErrorMsg('Record or paste a transcript before running analysis.');
      return null;
    }

    setErrorMsg(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/notes/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: session.rawTranscript,
          mode,
        }),
      });
      const { data, error } = await readApiResponse<{ analysis?: NoteAnalysis }>(
        res,
        'Could not analyze transcript'
      );
      if (error || !data?.analysis) {
        const msg = error || 'Could not analyze transcript.';
        setErrorMsg(msg);
        logActivity('error', 'Summary failed', msg, session.id);
        return null;
      }

      setMonthlyUsage(recordAnalysisUsage());

      const updated: RecordedNoteSession = {
        ...session,
        title:
          session.title.startsWith('Meeting ') || session.title === 'Untitled Recording'
            ? data.analysis.title
            : session.title,
        analyses: {
          ...session.analyses,
          [mode]: data.analysis,
        },
      };
      const modeLabel = ANALYSIS_MODE_META.find((m) => m.id === mode)?.label ?? mode;
      setActiveSession(updated);
      onSaveSession(updated);
      logActivity(
        'summary_ready',
        `${modeLabel} summary ready`,
        updated.title,
        updated.id
      );
      flashStatus(`Ready: ${modeLabel} summary`);
      return data.analysis;
    } catch {
      const msg = 'Network error while analyzing notes. Make sure the server is running.';
      setErrorMsg(msg);
      logActivity('error', 'Summary network error', msg, session.id);
      return null;
    } finally {
      setIsAnalyzing(false);
    }
  };

  const transcribeAudioClip = async (
    clip: PendingAudioClip,
    mode: 'transcribe' | 'summarize'
  ) => {
    if (activeAction !== null) return;
    setActiveAction(mode);
    setTranscribeError(null);
    setErrorMsg(null);
    const { result } = clip;

    try {
      const formData = new FormData();
      formData.append('file', result.blob, clip.filename);
      formData.append('mode', mode);

      const res = await fetch('/api/transcribe', {
        method: 'POST',
        body: formData,
      });

      const { data, error } = await readApiResponse<{
        transcript?: string;
        rawTranscript?: string;
        summary?: NoteAnalysis | null;
        analysis?: NoteAnalysis | null;
      }>(
        res,
        mode === 'summarize'
          ? 'Could not transcribe and summarize recording'
          : 'Could not transcribe recording'
      );

      const transcriptText = (data?.transcript || data?.rawTranscript || '').trim();
      const summaryData = data?.summary || data?.analysis || null;

      if (!res.ok || error || !transcriptText) {
        const msg =
          error ||
          (mode === 'summarize'
            ? 'Could not transcribe and summarize recording. Please try again.'
            : 'Could not transcribe recording. Please try again.');
        setTranscribeError(msg);
        logActivity('error', 'Transcription failed', msg);
        return;
      }

      setMonthlyUsage(recordTranscriptionUsage(result.durationMs, result.blob.size));
      if (mode === 'summarize' && summaryData) {
        setMonthlyUsage(recordAnalysisUsage());
      }

      const now = new Date();
      const stamp = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const wordCount = transcriptText.split(/\s+/).filter(Boolean).length;
      const newSession: RecordedNoteSession = {
        id: `note-${Date.now()}`,
        title: summaryData?.title || `${result.sourceLabel} · ${stamp}`,
        sourceLabel: result.sourceLabel,
        durationMs: result.durationMs,
        createdAt: Date.now(),
        rawTranscript: transcriptText,
        analyses: summaryData ? { executive: summaryData } : {},
      };

      setPendingAudio((prev) =>
        prev && prev.previewUrl === clip.previewUrl
          ? { ...prev, sessionId: newSession.id }
          : prev
      );
      setActiveSession(newSession);
      onSaveSession(newSession);
      setInlineResult({
        sessionId: newSession.id,
        title: newSession.title,
        mode,
        transcript: transcriptText,
        summary: summaryData,
        wordCount,
        filename: clip.filename,
      });
      setShowFullTranscript(true);

      logActivity(
        'transcript_ready',
        newSession.title,
        `${wordCount} words · ${mode === 'summarize' ? 'Transcribed & Summarized' : 'Transcribed'}`,
        newSession.id
      );
      if (mode === 'summarize' && summaryData) {
        logActivity('summary_ready', 'Executive summary ready', newSession.title, newSession.id);
        flashStatus('Transcript & AI summary ready');
      } else {
        flashStatus('Transcript ready');
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? err.message : 'Network error during transcription.';
      const msg = `${detail} Your clip is saved — retry below.`;
      setTranscribeError(msg);
      logActivity('error', 'Transcription network error', msg);
    } finally {
      setActiveAction(null);
    }
  };

  const handleStopRecording = async (autoMode?: 'transcribe' | 'summarize') => {
    if (stoppingRef.current || !recorderRef.current.isRecording()) return;
    stoppingRef.current = true;
    stopTimer();
    setIsRecording(false);
    setIsPaused(false);
    try {
      const result = await recorderRef.current.stop();
      if (!result) {
        setErrorMsg('No audio was captured. Try recording for at least a couple of seconds.');
        logActivity('error', 'Empty recording', 'No audio samples were captured');
        return;
      }

      const ext = getExtensionForMime(result.mimeType);
      const clip: PendingAudioClip = {
        result,
        filename: `recording-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`,
        previewUrl: URL.createObjectURL(result.blob),
      };
      setPendingAudio(clip);
      setTranscribeError(null);
      setInlineResult(null);

      const mb = (result.blob.size / (1024 * 1024)).toFixed(2);
      logActivity(
        'recording_stopped',
        `${result.sourceLabel} clip saved`,
        `${formatClock(result.durationMs)} · ${mb} MB`
      );

      if (autoMode) {
        await transcribeAudioClip(clip, autoMode);
      } else {
        flashStatus('Recording saved — click Get Transcript Now or Transcribe & Summarize');
      }
    } finally {
      stoppingRef.current = false;
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const label =
      sourceMode === 'mixed'
        ? 'Meet + Mic'
        : sourceMode === 'tab'
          ? 'Tab Audio'
          : 'Microphone';
    try {
      await recorderRef.current.start(sourceMode, () => {
        // Triggered automatically when user clicks "Stop sharing" on Google Meet tab
        if (recorderRef.current.isRecording()) {
          void handleStopRecording();
        }
      });
      setIsRecording(true);
      setIsPaused(false);
      setElapsedMs(0);
      logActivity('recording_started', `Started ${label} recording`, 'Capture active');
      stopTimer();
      timerRef.current = window.setInterval(() => {
        setElapsedMs(recorderRef.current.getElapsedMs());
      }, 250);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start recording. Check microphone or tab audio permissions.';
      setErrorMsg(msg);
      logActivity('error', 'Could not start recording', msg);
    }
  };

  const handleTogglePause = () => {
    if (isPaused) {
      recorderRef.current.resume();
      setIsPaused(false);
    } else {
      recorderRef.current.pause();
      setIsPaused(true);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 18 * 1024 * 1024) {
      const msg = 'Please select an audio file under 18 MB.';
      setErrorMsg(msg);
      logActivity('error', 'File too large', file.name);
      return;
    }
    setErrorMsg(null);
    try {
      const recorded = await fileToRecordedAudio(file);
      const clip: PendingAudioClip = {
        result: recorded,
        filename: file.name,
        previewUrl: URL.createObjectURL(recorded.blob),
      };
      setPendingAudio(clip);
      setTranscribeError(null);
      setInlineResult(null);
      logActivity(
        'audio_uploaded',
        file.name,
        `${(file.size / (1024 * 1024)).toFixed(2)} MB · Ready to transcribe`
      );
      flashStatus('Audio ready — click Get Transcript Now or Transcribe & Summarize');
    } catch {
      const msg = 'Could not read the selected audio file.';
      setErrorMsg(msg);
      logActivity('error', 'Audio read failed', file.name);
    }
  };

  const handleSelectAnalysisMode = (mode: AnalysisMode) => {
    setAnalysisMode(mode);
    if (activeSession && !activeSession.analyses[mode] && !isAnalyzing) {
      void analyzeTranscript(activeSession, mode);
    }
  };

  const currentAnalysis = activeSession?.analyses[analysisMode] ?? null;

  return (
    <aside
      aria-label="Meeting recorder and notes analyzer"
      className="fixed top-0 right-0 z-40 flex h-full w-full max-w-2xl flex-col border-l backdrop-blur-xl transition-colors duration-500"
      style={{
        backgroundColor: theme.palette.surface,
        borderColor: theme.palette.border,
        color: theme.palette.textPrimary,
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-6 py-4"
        style={{ borderColor: theme.palette.border }}
      >
        <div>
          <h2 className="text-base font-semibold tracking-tight">Record & Analyze Notes</h2>
          <p className="text-xs" style={{ color: theme.palette.textMuted }}>
            Capture Google Meet, tab audio, or mic into raw transcripts and structured summaries
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notes panel"
          className="rounded-lg p-2 opacity-75 hover:opacity-100"
          style={{ color: theme.palette.textPrimary }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub-navigation tabs */}
      <div
        className="flex items-center gap-1 border-b px-6 py-2.5"
        style={{ borderColor: theme.palette.border }}
      >
        {(
          [
            { id: 'record', label: 'Record' },
            { id: 'raw', label: 'Raw Transcript' },
            { id: 'summary', label: 'Summary & Analyzer' },
            { id: 'history', label: `History (${sessions.length})` },
          ] as const
        ).map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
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
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 py-5 code-scroll space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border px-4 py-3 text-xs leading-relaxed"
            style={{
              borderColor: 'rgba(244, 63, 94, 0.45)',
              color: theme.isLight ? '#9f1239' : '#fda4af',
              backgroundColor: theme.isLight ? 'rgba(255, 228, 230, 0.65)' : 'rgba(159, 18, 57, 0.2)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {(isTranscribeBusy || (isAnalyzing && view === 'record')) && (
          <div
            className="flex items-center gap-3 rounded-lg border px-4 py-3 text-xs backdrop-blur-md"
            style={{
              borderColor: theme.palette.border,
              color: theme.palette.textPrimary,
              backgroundColor: theme.isLight ? 'rgba(15,23,42,0.03)' : 'rgba(255,255,255,0.04)',
            }}
          >
            <Loader2 className="h-4 w-4 animate-spin shrink-0" style={{ color: theme.palette.accent }} />
            <span>
              {activeAction === 'transcribe'
                ? 'Transcribing recorded audio into text...'
                : activeAction === 'summarize'
                  ? 'Transcribing audio and generating AI summary...'
                  : 'Analyzing transcript into structured notes...'}
            </span>
          </div>
        )}

        {view === 'record' && (
          <div className="space-y-6">
            <div>
              <h3 className="mb-3 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                Select Sound Source
              </h3>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {[
                  {
                    id: 'mixed' as const,
                    title: 'Meet + Mic',
                    desc: 'Both sides of a Google Meet call',
                    icon: Users,
                  },
                  {
                    id: 'tab' as const,
                    title: 'Tab / Meet Only',
                    desc: 'Capture browser tab audio only',
                    icon: Monitor,
                  },
                  {
                    id: 'mic' as const,
                    title: 'Microphone',
                    desc: 'Voice memos or in-room notes',
                    icon: Mic,
                  },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const selected = sourceMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isRecording}
                      onClick={() => setSourceMode(opt.id)}
                      className="rounded-lg border p-3.5 text-left transition-colors disabled:opacity-50"
                      style={{
                        borderColor: selected ? theme.palette.accent : theme.palette.border,
                        backgroundColor: selected
                          ? theme.isLight
                            ? 'rgba(40, 74, 99, 0.08)'
                            : 'rgba(255, 255, 255, 0.06)'
                          : 'transparent',
                      }}
                    >
                      <Icon className="mb-2 h-4 w-4" style={{ color: selected ? theme.palette.accent : theme.palette.textMuted }} />
                      <p className="text-sm font-semibold">{opt.title}</p>
                      <p className="mt-0.5 text-xs leading-snug" style={{ color: theme.palette.textMuted }}>
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2.5 text-xs leading-relaxed" style={{ color: theme.palette.textMuted }}>
                Tip for Google Meet: select your meeting Chrome tab and turn on "Share tab audio" in the browser picker.
              </p>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-4 border-t pt-5"
              style={{ borderColor: theme.palette.border }}
            >
              <div>
                <p
                  className="font-[family-name:var(--font-mono)] text-2xl font-medium tabular-nums"
                  style={{ color: theme.palette.textPrimary }}
                >
                  {formatClock(elapsedMs)}
                </p>
                <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                  {isRecording
                    ? isPaused
                      ? 'Paused'
                      : `Recording ${sourceMode === 'mixed' ? 'Meet + Mic' : sourceMode === 'tab' ? 'Tab Audio' : 'Microphone'}`
                    : 'Ready to record (~3.2 MB max on Vercel · ~12 min speech at 32 kbps)'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isRecording ? (
                  <>
                    <button
                      type="button"
                      disabled={isTranscribeBusy}
                      onClick={() => void handleStartRecording()}
                      className="inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: theme.palette.accent,
                        color: theme.isLight ? '#f8fafc' : '#090c14',
                      }}
                    >
                      <Mic className="h-3.5 w-3.5" />
                      Start Recording
                    </button>
                    <button
                      type="button"
                      disabled={isTranscribeBusy}
                      onClick={() => fileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
                      style={{
                        borderColor: theme.palette.border,
                        color: theme.palette.textPrimary,
                      }}
                    >
                      <FileAudio className="h-3.5 w-3.5" />
                      Upload Audio
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.flac,.aac"
                      className="hidden"
                      onChange={(e) => void handleFileUpload(e)}
                    />
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{
                        borderColor: theme.palette.border,
                        color: theme.palette.textPrimary,
                      }}
                    >
                      {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                      {isPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStopRecording()}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{
                        borderColor: theme.palette.border,
                        color: theme.palette.textPrimary,
                      }}
                    >
                      <Square className="h-3 w-3 fill-current" />
                      Stop & Save
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStopRecording('transcribe')}
                      className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: theme.palette.accent,
                        color: theme.isLight ? '#f8fafc' : '#090c14',
                      }}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Get Transcript Now
                    </button>
                  </>
                )}
              </div>
            </div>

            {pendingAudio && (
              <div
                className="space-y-3 rounded-xl border p-4"
                style={{
                  borderColor: theme.palette.border,
                  backgroundColor: theme.isLight
                    ? 'rgba(15, 23, 42, 0.03)'
                    : 'rgba(255, 255, 255, 0.03)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{pendingAudio.filename}</p>
                    <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                      {pendingAudio.result.sourceLabel}
                      {pendingAudio.result.durationMs > 0
                        ? ` · ${formatClock(pendingAudio.result.durationMs)}`
                        : ''}
                      {' · '}
                      {(pendingAudio.result.blob.size / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(
                        pendingAudio.result.blob,
                        pendingAudio.filename,
                        pendingAudio.result.blob.type
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                    style={{
                      borderColor: theme.palette.border,
                      color: theme.palette.textPrimary,
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save Audio
                  </button>
                </div>

                <audio
                  controls
                  src={pendingAudio.previewUrl}
                  className="h-9 w-full"
                  aria-label="Recorded audio preview"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isTranscribeBusy}
                    onClick={() => void transcribeAudioClip(pendingAudio, 'transcribe')}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: theme.palette.accent,
                      color: theme.isLight ? '#f8fafc' : '#090c14',
                    }}
                  >
                    {activeAction === 'transcribe' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Transcribing...
                      </>
                    ) : (
                      <>
                        <FileText className="h-3.5 w-3.5" />
                        Get Transcript Now
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isTranscribeBusy}
                    onClick={() => void transcribeAudioClip(pendingAudio, 'summarize')}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap shrink-0"
                    style={{
                      borderColor: theme.palette.border,
                      color: theme.palette.textPrimary,
                    }}
                  >
                    {activeAction === 'summarize' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Transcribing & Summarizing...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        Transcribe & Summarize
                      </>
                    )}
                  </button>
                  {pendingAudio.sessionId && (
                    <button
                      type="button"
                      onClick={() => {
                        const match = sessions.find((s) => s.id === pendingAudio.sessionId);
                        if (match) setActiveSession(match);
                        setView(inlineResult?.mode === 'summarize' ? 'summary' : 'raw');
                      }}
                      className="ml-auto text-xs font-medium hover:underline whitespace-nowrap shrink-0"
                      style={{ color: theme.palette.accent }}
                    >
                      Open Saved Note
                    </button>
                  )}
                </div>

                {transcribeError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed backdrop-blur-md"
                    style={{
                      borderColor: theme.isLight
                        ? 'rgba(217, 119, 6, 0.4)'
                        : 'rgba(248, 113, 113, 0.4)',
                      backgroundColor: theme.isLight
                        ? 'rgba(254, 243, 199, 0.72)'
                        : 'rgba(127, 29, 29, 0.32)',
                      color: theme.isLight ? '#92400e' : '#fecaca',
                    }}
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">Transcription failed</p>
                      <p className="mt-0.5 break-words">{transcribeError}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {inlineResult && (
              <section
                aria-label="Transcription results"
                className="space-y-4 rounded-xl border p-4 backdrop-blur-md"
                style={{
                  borderColor: theme.isLight
                    ? 'rgba(15, 23, 42, 0.14)'
                    : 'rgba(255, 255, 255, 0.1)',
                  backgroundColor: theme.isLight
                    ? 'rgba(255, 255, 255, 0.65)'
                    : 'rgba(255, 255, 255, 0.05)',
                }}
              >
                {inlineResult.mode === 'summarize' && inlineResult.summary && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold" style={{ color: theme.palette.accent }}>
                          AI Summary
                        </p>
                        <h4 className="mt-0.5 text-sm font-semibold tracking-tight">
                          {inlineResult.summary.title}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(formatSummaryForCopy(inlineResult.summary!), 'card-summary')
                        }
                        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                        style={{
                          borderColor: theme.palette.border,
                          color: theme.palette.textPrimary,
                        }}
                      >
                        {copiedKey === 'card-summary' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'card-summary' ? 'Copied' : 'Copy Summary'}
                      </button>
                    </div>

                    {inlineResult.summary.overview && (
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: theme.palette.textSecondary }}
                      >
                        {inlineResult.summary.overview}
                      </p>
                    )}

                    {inlineResult.summary.highlights.length > 0 && (
                      <div>
                        <p
                          className="mb-1.5 text-[11px] font-semibold"
                          style={{ color: theme.palette.textMuted }}
                        >
                          Key Takeaways
                        </p>
                        <ul className="space-y-1 text-xs leading-relaxed">
                          {inlineResult.summary.highlights.map((item, idx) => (
                            <li key={idx} className="flex gap-2">
                              <span style={{ color: theme.palette.accent }}>·</span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {inlineResult.summary.actionItems.length > 0 && (
                      <div>
                        <p
                          className="mb-1.5 text-[11px] font-semibold"
                          style={{ color: theme.palette.textMuted }}
                        >
                          Action Items
                        </p>
                        <ul className="space-y-1.5 text-xs leading-relaxed">
                          {inlineResult.summary.actionItems.map((item, idx) => (
                            <li key={idx} className="flex flex-col">
                              <span>— {item.task}</span>
                              <span
                                className="pl-3 text-[11px]"
                                style={{ color: theme.palette.textMuted }}
                              >
                                {item.owner} · {item.due}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div
                  className={inlineResult.mode === 'summarize' && inlineResult.summary ? 'border-t pt-3.5' : ''}
                  style={{ borderColor: theme.palette.border }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {inlineResult.mode === 'summarize' && inlineResult.summary ? (
                        <button
                          type="button"
                          onClick={() => setShowFullTranscript((prev) => !prev)}
                          className="inline-flex items-center gap-1 text-xs font-semibold"
                          style={{ color: theme.palette.textPrimary }}
                        >
                          {showFullTranscript ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                          Full Transcript
                        </button>
                      ) : (
                        <h4 className="text-xs font-semibold">Full Transcript</h4>
                      )}
                      <span className="text-[11px]" style={{ color: theme.palette.textMuted }}>
                        {inlineResult.wordCount} words
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(inlineResult.transcript, 'card-transcript')}
                        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                        style={{
                          borderColor: theme.palette.border,
                          color: theme.palette.textPrimary,
                        }}
                      >
                        {copiedKey === 'card-transcript' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedKey === 'card-transcript' ? 'Copied' : 'Copy Transcript'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const match = sessions.find((s) => s.id === inlineResult.sessionId);
                          if (match) setActiveSession(match);
                          setView(inlineResult.mode === 'summarize' ? 'summary' : 'raw');
                        }}
                        className="text-xs font-medium hover:underline whitespace-nowrap shrink-0"
                        style={{ color: theme.palette.accent }}
                      >
                        {inlineResult.mode === 'summarize' ? 'Open in Analyzer' : 'Open Editor'}
                      </button>
                    </div>
                  </div>

                  {(inlineResult.mode === 'transcribe' || showFullTranscript) && (
                    <div
                      className="mt-2.5 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border p-3 text-xs leading-relaxed code-scroll"
                      style={{
                        borderColor: theme.palette.border,
                        color: theme.palette.textSecondary,
                        backgroundColor: theme.isLight
                          ? 'rgba(15, 23, 42, 0.025)'
                          : 'rgba(2, 6, 23, 0.3)',
                      }}
                    >
                      {inlineResult.transcript}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Honest browser-local monthly usage + direct links to account quotas */}
            <div
              className="space-y-3 border-t pt-4"
              style={{ borderColor: theme.palette.border }}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                  This Month ({getCurrentMonthLabel()}) · This Browser
                </h3>
              </div>
              <div className="grid grid-cols-3 gap-3 text-left">
                <div>
                  <p className="font-[family-name:var(--font-mono)] text-base font-medium tabular-nums">
                    {monthlyUsage.transcriptions}
                  </p>
                  <p className="text-[11px]" style={{ color: theme.palette.textMuted }}>
                    Transcriptions
                  </p>
                </div>
                <div>
                  <p className="font-[family-name:var(--font-mono)] text-base font-medium tabular-nums">
                    {monthlyUsage.analyses}
                  </p>
                  <p className="text-[11px]" style={{ color: theme.palette.textMuted }}>
                    Note Analyses
                  </p>
                </div>
                <div>
                  <p className="font-[family-name:var(--font-mono)] text-base font-medium tabular-nums">
                    {(monthlyUsage.audioBytes / (1024 * 1024)).toFixed(1)} MB
                  </p>
                  <p className="text-[11px]" style={{ color: theme.palette.textMuted }}>
                    Audio Processed
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px]">
                <a
                  href="https://aistudio.google.com/usage"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: theme.palette.accent }}
                >
                  Check live Gemini quota
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <a
                  href="https://vercel.com/dashboard"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: theme.palette.accent }}
                >
                  Check Vercel limits
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
              <p className="text-[11px] leading-relaxed" style={{ color: theme.palette.textMuted }}>
                Account-wide monthly limits and remaining balance are private to your Google AI Studio and Vercel dashboards and cannot be read directly from the browser.
              </p>
            </div>
          </div>
        )}

        {view === 'raw' && (
          <div className="space-y-4">
            {!activeSession ? (
              <div className="py-12 text-center">
                <p className="text-sm font-medium">No transcript yet</p>
                <p className="mt-1 text-xs" style={{ color: theme.palette.textMuted }}>
                  Record a meeting, upload an audio file, or create a blank note to paste text directly.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const blank: RecordedNoteSession = {
                      id: `note-${Date.now()}`,
                      title: 'Pasted Notes',
                      sourceLabel: 'Manual Text',
                      durationMs: 0,
                      createdAt: Date.now(),
                      rawTranscript: '',
                      analyses: {},
                    };
                    setActiveSession(blank);
                  }}
                  className="mt-4 rounded-lg border px-4 py-2 text-xs font-medium"
                  style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                >
                  Paste Transcript Manually
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <input
                      type="text"
                      value={activeSession.title}
                      onChange={(e) => {
                        const updated = { ...activeSession, title: e.target.value };
                        setActiveSession(updated);
                        onSaveSession(updated);
                      }}
                      className="w-full bg-transparent text-sm font-semibold focus:outline-none"
                    />
                    <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                      {activeSession.sourceLabel}
                      {activeSession.durationMs > 0 ? ` · ${formatClock(activeSession.durationMs)}` : ''}
                      {' · '}
                      {activeSession.rawTranscript.trim().split(/\s+/).filter(Boolean).length} words
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopy(activeSession.rawTranscript, 'raw')}
                      className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                    >
                      {copiedKey === 'raw' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedKey === 'raw' ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDownload(
                          activeSession.rawTranscript,
                          `${activeSession.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'transcript'}-raw.txt`,
                          'text/plain;charset=utf-8'
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      .txt
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void exportAsWordDocx({
                          title: `${activeSession.title} — Raw Transcript`,
                          subtitle: activeSession.sourceLabel,
                          filenameBase: `${activeSession.title}-raw`,
                          plainText: activeSession.rawTranscript,
                        }).then((name) => flashStatus(`Downloaded ${name}`));
                      }}
                      className="rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                    >
                      .docx
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const name = exportAsPdf({
                          title: `${activeSession.title} — Raw Transcript`,
                          subtitle: activeSession.sourceLabel,
                          filenameBase: `${activeSession.title}-raw`,
                          plainText: activeSession.rawTranscript,
                        });
                        flashStatus(`Downloaded ${name}`);
                      }}
                      className="rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                      style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                    >
                      .pdf
                    </button>
                  </div>
                </div>

                <textarea
                  rows={14}
                  value={activeSession.rawTranscript}
                  onChange={(e) => {
                    const updated = { ...activeSession, rawTranscript: e.target.value };
                    setActiveSession(updated);
                    onSaveSession(updated);
                  }}
                  placeholder="Verbatim transcript appears here after recording, or paste meeting text directly..."
                  className="w-full resize-y rounded-lg border bg-transparent p-3.5 text-sm leading-relaxed focus:outline-none"
                  style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setView('summary');
                      void analyzeTranscript(activeSession, analysisMode, true);
                    }}
                    className="rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: theme.palette.accent,
                      color: theme.isLight ? '#f8fafc' : '#090c14',
                    }}
                  >
                    Analyze Notes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeSession.rawTranscript.trim()) return;
                      onSendTranscriptToStage(activeSession.title, activeSession.rawTranscript);
                      flashStatus('Sent transcript to stage for free dragging');
                    }}
                    className="rounded-lg border px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0"
                    style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                  >
                    Send to Stage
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
                  getPayload={() => ({
                    docTitle: `${activeSession.title} — Raw Transcript`,
                    safeHtml: plainTextToSafeHtml(
                      `${activeSession.title} (Raw Transcript)`,
                      activeSession.rawTranscript
                    ),
                    driveFilename: `${activeSession.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'transcript'}-raw.txt`,
                    driveContent: activeSession.rawTranscript,
                    driveMimeType: 'text/plain',
                  })}
                />
              </>
            )}
          </div>
        )}

        {view === 'summary' && (
          <div className="space-y-5">
            {!activeSession ? (
              <p className="py-12 text-center text-xs" style={{ color: theme.palette.textMuted }}>
                Record an audio source or paste text in Raw Transcript to generate summarized notes.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ANALYSIS_MODE_META.map((m) => {
                    const active = analysisMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectAnalysisMode(m.id)}
                        className="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        style={{
                          borderColor: active ? theme.palette.accent : theme.palette.border,
                          backgroundColor: active ? theme.palette.accent : 'transparent',
                          color: active
                            ? theme.isLight
                              ? '#f8fafc'
                              : '#090c14'
                            : theme.palette.textSecondary,
                        }}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => void analyzeTranscript(activeSession, analysisMode, true)}
                    className="ml-auto text-xs font-medium hover:underline disabled:opacity-40 whitespace-nowrap shrink-0"
                    style={{ color: theme.palette.accent }}
                  >
                    Re-analyze
                  </button>
                </div>

                {isAnalyzing ? (
                  <div className="flex items-center justify-center gap-2.5 py-14 text-sm" style={{ color: theme.palette.textSecondary }}>
                    <Loader2 className="h-4 w-4 animate-spin" style={{ color: theme.palette.accent }} />
                    Building {ANALYSIS_MODE_META.find((m) => m.id === analysisMode)?.label} notes...
                  </div>
                ) : !currentAnalysis ? (
                  <div className="py-10 text-center">
                    <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                      {ANALYSIS_MODE_META.find((m) => m.id === analysisMode)?.description}
                    </p>
                    <button
                      type="button"
                      onClick={() => void analyzeTranscript(activeSession, analysisMode, true)}
                      className="mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
                      style={{
                        backgroundColor: theme.palette.accent,
                        color: theme.isLight ? '#f8fafc' : '#090c14',
                      }}
                    >
                      Generate {ANALYSIS_MODE_META.find((m) => m.id === analysisMode)?.label} View
                    </button>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold tracking-tight">
                          {currentAnalysis.title}
                        </h3>
                        <p className="mt-0.5 text-xs" style={{ color: theme.palette.textMuted }}>
                          {ANALYSIS_MODE_META.find((m) => m.id === currentAnalysis.mode)?.label}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          Tone: {currentAnalysis.sentiment}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              formatAnalysisAsMarkdown(
                                activeSession.title,
                                activeSession.rawTranscript,
                                currentAnalysis
                              ),
                              'md'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                          style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                        >
                          {copiedKey === 'md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedKey === 'md' ? 'Copied' : 'Copy MD'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDownload(
                              formatAnalysisAsMarkdown(
                                activeSession.title,
                                activeSession.rawTranscript,
                                currentAnalysis
                              ),
                              `${currentAnalysis.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes'}.md`,
                              'text/markdown;charset=utf-8'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                          style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          .md
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDownload(
                              JSON.stringify(
                                { ...activeSession, activeAnalysis: currentAnalysis },
                                null,
                                2
                              ),
                              `${currentAnalysis.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes'}.json`,
                              'application/json'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                          style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                        >
                          .json
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void exportAsWordDocx({
                              title: currentAnalysis.title || activeSession.title,
                              subtitle: `${ANALYSIS_MODE_META.find((m) => m.id === currentAnalysis.mode)?.label ?? currentAnalysis.mode} · Tone: ${currentAnalysis.sentiment}`,
                              filenameBase: currentAnalysis.title || activeSession.title,
                              plainText: activeSession.rawTranscript,
                              analysis: currentAnalysis,
                            }).then((name) => flashStatus(`Downloaded ${name}`));
                          }}
                          className="rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                          style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                        >
                          .docx
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const name = exportAsPdf({
                              title: currentAnalysis.title || activeSession.title,
                              subtitle: `${ANALYSIS_MODE_META.find((m) => m.id === currentAnalysis.mode)?.label ?? currentAnalysis.mode} · Tone: ${currentAnalysis.sentiment}`,
                              filenameBase: currentAnalysis.title || activeSession.title,
                              plainText: activeSession.rawTranscript,
                              analysis: currentAnalysis,
                            });
                            flashStatus(`Downloaded ${name}`);
                          }}
                          className="rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                          style={{ borderColor: theme.palette.border, color: theme.palette.textPrimary }}
                        >
                          .pdf
                        </button>
                      </div>
                    </div>

                    <p className="text-sm leading-relaxed" style={{ color: theme.palette.textSecondary }}>
                      {currentAnalysis.overview}
                    </p>

                    {currentAnalysis.highlights.length > 0 && (
                      <div className="border-t pt-4" style={{ borderColor: theme.palette.border }}>
                        <h4 className="mb-2 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                          Key Takeaways
                        </h4>
                        <ul className="space-y-1.5 text-sm leading-relaxed">
                          {currentAnalysis.highlights.map((h, i) => (
                            <li key={i} className="flex gap-2">
                              <span style={{ color: theme.palette.accent }}>·</span>
                              <span>{h}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentAnalysis.sections.map((section, idx) => (
                      <div key={idx} className="border-t pt-4" style={{ borderColor: theme.palette.border }}>
                        <h4 className="mb-2 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                          {section.heading}
                        </h4>
                        <ul className="space-y-1.5 text-sm leading-relaxed">
                          {section.bullets.map((b, j) => (
                            <li key={j} className="flex gap-2">
                              <span style={{ color: theme.palette.textMuted }}>—</span>
                              <span>{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}

                    {currentAnalysis.actionItems.length > 0 && (
                      <div className="border-t pt-4" style={{ borderColor: theme.palette.border }}>
                        <h4 className="mb-2 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                          Action Items
                        </h4>
                        <div className="divide-y" style={{ borderColor: theme.palette.border }}>
                          {currentAnalysis.actionItems.map((item, i) => (
                            <div key={i} className="py-2 text-sm" style={{ borderColor: theme.palette.border }}>
                              <p>{item.task}</p>
                              <p className="mt-0.5 text-xs" style={{ color: theme.palette.textMuted }}>
                                {item.owner} · {item.due}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {currentAnalysis.questions.length > 0 && (
                      <div className="border-t pt-4" style={{ borderColor: theme.palette.border }}>
                        <h4 className="mb-2 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                          Open / Review Questions
                        </h4>
                        <ul className="space-y-1.5 text-sm leading-relaxed" style={{ color: theme.palette.textSecondary }}>
                          {currentAnalysis.questions.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <GoogleExportControls
                      theme={theme}
                      driveUserEmail={driveUserEmail}
                      driveToken={driveToken}
                      isSigningIn={isSigningInDrive}
                      onSignIn={onDriveSignIn}
                      onSignOut={onDriveSignOut}
                      onAuthExpired={onDriveAuthExpired}
                      getPayload={() => ({
                        docTitle: currentAnalysis.title || activeSession.title,
                        safeHtml: formatAnalysisAsSafeHtml(
                          activeSession.title,
                          activeSession.rawTranscript,
                          currentAnalysis
                        ),
                        driveFilename: `${(currentAnalysis.title || activeSession.title).toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes'}.md`,
                        driveContent: formatAnalysisAsMarkdown(
                          activeSession.title,
                          activeSession.rawTranscript,
                          currentAnalysis
                        ),
                        driveMimeType: 'text/markdown',
                      })}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {view === 'history' && (
          <div className="space-y-6">
            <div>
              <h3 className="mb-2.5 text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                Recorded Sessions ({sessions.length})
              </h3>
              {sessions.length === 0 ? (
                <p className="py-6 text-xs" style={{ color: theme.palette.textMuted }}>
                  Recorded transcripts and note analyses will be saved here locally.
                </p>
              ) : (
                <div className="divide-y" style={{ borderColor: theme.palette.border }}>
                  {sessions.map((s) => {
                    const wordCount = s.rawTranscript.trim().split(/\s+/).filter(Boolean).length;
                    const summaryCount = Object.keys(s.analyses).length;
                    return (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-3"
                        style={{ borderColor: theme.palette.border }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSession(s);
                            setView(summaryCount > 0 ? 'summary' : 'raw');
                          }}
                          className="min-w-[160px] flex-1 text-left"
                        >
                          <p className="truncate text-sm font-medium">{s.title}</p>
                          <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                            {s.sourceLabel}
                            {s.durationMs > 0 ? ` · ${formatClock(s.durationMs)}` : ''}
                            {` · ${wordCount} words`}
                            {summaryCount > 0 ? ` · ${summaryCount} summary` : ''}
                            {` · ${formatActivityTime(s.createdAt)}`}
                          </p>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSession(s);
                              setView('raw');
                            }}
                            className="rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap"
                            style={{
                              borderColor: theme.palette.border,
                              color: theme.palette.textPrimary,
                            }}
                          >
                            Transcript
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSession(s);
                              setView('summary');
                            }}
                            className="rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap"
                            style={{
                              borderColor: theme.palette.border,
                              color: theme.palette.accent,
                            }}
                          >
                            Analyzer
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${s.title}`}
                            onClick={() => {
                              if (activeSession?.id === s.id) setActiveSession(null);
                              onDeleteSession(s.id);
                            }}
                            className="rounded-md p-1.5 opacity-65 hover:opacity-100"
                            style={{ color: theme.palette.textSecondary }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t pt-5" style={{ borderColor: theme.palette.border }}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
                  Activity Log ({activityLog.length})
                </h3>
                {activityLog.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActivityLog(clearActivityLog())}
                    className="text-[11px] font-medium hover:underline"
                    style={{ color: theme.palette.textMuted }}
                  >
                    Clear Log
                  </button>
                )}
              </div>

              {activityLog.length === 0 ? (
                <p className="py-4 text-xs" style={{ color: theme.palette.textMuted }}>
                  Recording starts, saved clips, uploads, transcriptions, summaries, and errors will appear here automatically.
                </p>
              ) : (
                <div className="divide-y" style={{ borderColor: theme.palette.border }}>
                  {activityLog.map((entry) => {
                    const linkedSession = entry.sessionId
                      ? sessions.find((s) => s.id === entry.sessionId)
                      : null;
                    const isError = entry.type === 'error';
                    return (
                      <div
                        key={entry.id}
                        className="flex items-start justify-between gap-3 py-2.5 text-xs"
                        style={{ borderColor: theme.palette.border }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className="font-semibold"
                              style={{
                                color: isError
                                  ? theme.isLight
                                    ? '#be123c'
                                    : '#fda4af'
                                  : theme.palette.accent,
                              }}
                            >
                              {formatActivityTypeLabel(entry.type)}
                            </span>
                            <span className="font-medium truncate">{entry.title}</span>
                          </div>
                          <p
                            className="mt-0.5 break-words text-[11px]"
                            style={{ color: theme.palette.textMuted }}
                          >
                            {entry.detail} · {formatActivityTime(entry.timestamp)}
                          </p>
                        </div>
                        {linkedSession && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSession(linkedSession);
                              setView(entry.type === 'summary_ready' ? 'summary' : 'raw');
                            }}
                            className="shrink-0 text-[11px] font-medium hover:underline"
                            style={{ color: theme.palette.accent }}
                          >
                            Open
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          className="border-t px-6 py-3 text-xs font-medium"
          style={{ borderColor: theme.palette.border, color: theme.palette.accent }}
        >
          {statusMsg}
        </div>
      )}
    </aside>
  );
}

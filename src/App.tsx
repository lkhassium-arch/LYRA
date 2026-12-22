import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  Minimize2,
  Monitor,
  Music,
  Pause,
  PictureInPicture2,
  Play,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  LyricStage,
  type CaptionMode,
  type LyricAlign,
  type LyricDragMode,
  type StageOffset,
} from './components/LyricStage';
import { LyricsStudioDrawer } from './components/LyricsStudioDrawer';
import { NotesDrawer } from './components/NotesDrawer';
import { ThemesDrawer } from './components/ThemesDrawer';
import { VibeCanvas } from './components/VibeCanvas';
import { DEMO_TRACKS, DemoSynthPlayer, type DemoTrack } from './engine/demoSynth';
import {
  sendYouTubeExtensionControl,
  subscribeYouTubeExtensionSync,
} from './engine/extensionBridge';
import {
  FloatingGlassCaptions,
  isFloatingCaptionsSupported,
  type FloatingLyricsStatus,
} from './engine/floatingCaptions';
import {
  clearCachedDriveToken,
  googleSignInForDrive,
  googleSignOutFromDrive,
  initWorkspaceAuth,
} from './engine/googleWorkspace';
import { findActiveLyricIndex, formatClock, parseLyrics } from './engine/lrcParser';
import type { RecordedNoteSession } from './engine/notesTypes';
import { LiveCaptionController } from './engine/speechLyrics';
import { UniversalVibeEngine } from './engine/vibeEngine';
import { classifyMoodFromAudio, VIBE_THEMES } from './engine/vibeThemes';
import {
  lookupSyncedLyrics,
  type SyncedLyricsLookupResult,
} from './engine/youtubeLyrics';
import {
  DEFAULT_ENGINE_CONFIG,
  type AudioSourceType,
  type LyricLine,
  type LyricSheet,
  type VibeEngineConfig,
  type VibeMetrics,
  type VibeMoodId,
} from './engine/vibeTypes';

type ActivePanel = 'none' | 'lyrics' | 'notes' | 'themes';

const STORAGE_CONFIG_KEY = 'lyravibe:config:v1';
const STORAGE_SHEETS_KEY = 'lyravibe:sheets:v1';
const STORAGE_LAYOUT_KEY = 'lyravibe:layout:v1';
const STORAGE_NOTES_KEY = 'lyravibe:notes:v1';

interface SavedLayout {
  stageOffset: StageOffset;
  textAlign: LyricAlign;
  dragMode: LyricDragMode;
  captionMode: CaptionMode;
}

const DEFAULT_LAYOUT: SavedLayout = {
  stageOffset: { x: 0, y: 0 },
  textAlign: 'center',
  dragMode: 'block',
  captionMode: 'stage',
};

function loadSavedLayout(): SavedLayout {
  try {
    const raw = localStorage.getItem(STORAGE_LAYOUT_KEY);
    if (!raw) return DEFAULT_LAYOUT;
    const parsed = JSON.parse(raw) as Partial<SavedLayout>;
    return {
      stageOffset: {
        x: typeof parsed.stageOffset?.x === 'number' ? parsed.stageOffset.x : 0,
        y: typeof parsed.stageOffset?.y === 'number' ? parsed.stageOffset.y : 0,
      },
      textAlign:
        parsed.textAlign === 'left' || parsed.textAlign === 'right' || parsed.textAlign === 'center'
          ? parsed.textAlign
          : 'center',
      dragMode: parsed.dragMode === 'freeform' ? 'freeform' : 'block',
      captionMode: parsed.captionMode === 'glass' ? 'glass' : 'stage',
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

const EMPTY_METRICS: VibeMetrics = {
  bass: 0,
  mid: 0,
  treble: 0,
  energy: 0,
  brightness: 0.4,
  beat: 0,
  bpm: 0,
  spectrum: new Float32Array(32),
  isActive: false,
};

function loadSavedConfig(): VibeEngineConfig {
  try {
    const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (!raw) return DEFAULT_ENGINE_CONFIG;
    return { ...DEFAULT_ENGINE_CONFIG, ...(JSON.parse(raw) as Partial<VibeEngineConfig>) };
  } catch {
    return DEFAULT_ENGINE_CONFIG;
  }
}

function loadSavedSheets(): LyricSheet[] {
  try {
    const raw = localStorage.getItem(STORAGE_SHEETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LyricSheet[]) : [];
  } catch {
    return [];
  }
}

function loadSavedNotes(): RecordedNoteSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecordedNoteSession[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const engineRef = useRef<UniversalVibeEngine | null>(null);
  const demoPlayerRef = useRef<DemoSynthPlayer>(new DemoSynthPlayer());
  const captionRef = useRef<LiveCaptionController>(new LiveCaptionController());
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const metricsRef = useRef<VibeMetrics>(EMPTY_METRICS);
  const lastMoodSwitchRef = useRef<number>(0);
  const captionStartRef = useRef<number>(0);
  const floatingRef = useRef<FloatingGlassCaptions>(new FloatingGlassCaptions());
  const syncedClockStartRef = useRef<number>(0);
  const syncedClockOffsetRef = useRef<number>(0);
  const floatingTogglePlayRef = useRef<() => void>(() => {});
  const floatingLookupRef = useRef<(q: string) => void>(() => {});
  const lastExtTrackKeyRef = useRef<string>('');
  const extensionActiveRef = useRef<boolean>(false);

  const [config, setConfig] = useState<VibeEngineConfig>(() => loadSavedConfig());
  const [savedSheets, setSavedSheets] = useState<LyricSheet[]>(() => loadSavedSheets());
  const [noteSessions, setNoteSessions] = useState<RecordedNoteSession[]>(() => loadSavedNotes());
  const [lockedMood, setLockedMood] = useState<VibeMoodId | 'auto'>('auto');
  const [autoMood, setAutoMood] = useState<VibeMoodId>('midnight-drift');
  const [showSpectrum, setShowSpectrum] = useState<boolean>(true);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const [sourceType, setSourceType] = useState<AudioSourceType>('demo');
  const [activeDemoIndex, setActiveDemoIndex] = useState<number>(0);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.78);
  const [muted, setMuted] = useState<boolean>(false);
  const [currentTimeMs, setCurrentTimeMs] = useState<number>(0);
  const [durationMs, setDurationMs] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [trackTitle, setTrackTitle] = useState<string>('');
  const [trackArtist, setTrackArtist] = useState<string>('');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [lyricsStatus, setLyricsStatus] = useState<FloatingLyricsStatus>('idle');
  const [extensionConnected, setExtensionConnected] = useState<boolean>(false);
  const [liveCaptionsActive, setLiveCaptionsActive] = useState<boolean>(false);
  const [liveInterim, setLiveInterim] = useState<string>('');
  const [metricsSnapshot, setMetricsSnapshot] = useState<VibeMetrics>(EMPTY_METRICS);
  const [beatScale, setBeatScale] = useState<number>(1);
  const initialLayout = useMemo(() => loadSavedLayout(), []);
  const [stageOffset, setStageOffset] = useState<StageOffset>(initialLayout.stageOffset);
  const [textAlign, setTextAlign] = useState<LyricAlign>(initialLayout.textAlign);
  const [dragMode, setDragMode] = useState<LyricDragMode>(initialLayout.dragMode);
  const [captionMode, setCaptionMode] = useState<CaptionMode>(initialLayout.captionMode);
  const [syncOffsetMs, setSyncOffsetMs] = useState<number>(0);
  const [isFloatingOpen, setIsFloatingOpen] = useState<boolean>(false);
  const [isSyncedClockPlaying, setIsSyncedClockPlaying] = useState<boolean>(false);
  const [hasSyncedClock, setHasSyncedClock] = useState<boolean>(false);
  const [lineOffsets, setLineOffsets] = useState<Record<string, StageOffset>>({});
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningInDrive, setIsSigningInDrive] = useState<boolean>(false);

  const floatingSupported = useMemo(() => isFloatingCaptionsSupported(), []);
  const activeMoodId: VibeMoodId = lockedMood === 'auto' ? autoMood : lockedMood;
  const activeTheme = useMemo(() => VIBE_THEMES[activeMoodId], [activeMoodId]);
  const effectiveTimeMs = useMemo(
    () => Math.max(0, currentTimeMs + syncOffsetMs),
    [currentTimeMs, syncOffsetMs]
  );
  const activeLyricIndex = useMemo(
    () => findActiveLyricIndex(lines, effectiveTimeMs),
    [lines, effectiveTimeMs]
  );

  // Persist user tuning config & saved lyric sheets locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Storage quota ignored
    }
    engineRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SHEETS_KEY, JSON.stringify(savedSheets));
    } catch {
      // Storage quota ignored
    }
  }, [savedSheets]);

  useEffect(() => {
    try {
      const payload: SavedLayout = { stageOffset, textAlign, dragMode, captionMode };
      localStorage.setItem(STORAGE_LAYOUT_KEY, JSON.stringify(payload));
    } catch {
      // Storage quota ignored
    }
  }, [stageOffset, textAlign, dragMode, captionMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_NOTES_KEY, JSON.stringify(noteSessions));
    } catch {
      // Storage quota ignored
    }
  }, [noteSessions]);

  useEffect(() => {
    return initWorkspaceAuth(
      (user, token) => {
        setDriveUserEmail(user.email);
        setDriveToken(token);
      },
      () => {
        setDriveUserEmail(null);
        setDriveToken(null);
      }
    );
  }, []);

  const handleDriveSignIn = useCallback(async (): Promise<string | null> => {
    setIsSigningInDrive(true);
    try {
      const result = await googleSignInForDrive();
      setDriveUserEmail(result.user.email);
      setDriveToken(result.accessToken);
      return result.accessToken;
    } catch {
      setErrorMessage('Google sign-in was cancelled or blocked. Allow pop-ups and try again.');
      return null;
    } finally {
      setIsSigningInDrive(false);
    }
  }, []);

  const handleDriveSignOut = useCallback(async () => {
    await googleSignOutFromDrive();
    setDriveUserEmail(null);
    setDriveToken(null);
  }, []);

  const handleDriveAuthExpired = useCallback(() => {
    clearCachedDriveToken();
    setDriveToken(null);
  }, []);

  // Keep CSS accent variable synchronized for custom sliders
  useEffect(() => {
    document.documentElement.style.setProperty('--vibe-accent', activeTheme.palette.accent);
  }, [activeTheme]);

  // Sync audio volume
  useEffect(() => {
    const effective = muted ? 0 : volume;
    demoPlayerRef.current.setVolume(effective);
    if (audioElRef.current) {
      audioElRef.current.volume = effective;
    }
  }, [volume, muted]);

  // Refs for reading fresh state inside RAF loop without re-subscribing
  const stateForLoopRef = useRef({
    lockedMood,
    autoMood,
    config,
    lines,
    activeLyricIndex,
    sourceType,
    isListening,
    isSyncedClockPlaying,
    durationMs,
  });
  stateForLoopRef.current = {
    lockedMood,
    autoMood,
    config,
    lines,
    activeLyricIndex,
    sourceType,
    isListening,
    isSyncedClockPlaying,
    durationMs,
  };

  // Initialize analyzer engine & 60fps sampling loop
  useEffect(() => {
    const engine = new UniversalVibeEngine(config);
    engineRef.current = engine;

    let rafId = 0;
    let lastUiUpdate = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const sample = engine.sample();
      metricsRef.current = sample;

      const s = stateForLoopRef.current;

      // Update playback clock & lyric progress smoothly
      if (s.isSyncedClockPlaying) {
        const elapsed =
          syncedClockOffsetRef.current + (performance.now() - syncedClockStartRef.current);
        if (s.durationMs > 0 && elapsed >= s.durationMs) {
          syncedClockOffsetRef.current = s.durationMs;
          setCurrentTimeMs(s.durationMs);
          setIsSyncedClockPlaying(false);
        } else if (now - lastUiUpdate > 65) {
          setCurrentTimeMs(elapsed);
        }
      } else if (s.isListening && s.sourceType === 'demo') {
        const ms = demoPlayerRef.current.getCurrentTimeMs();
        if (now - lastUiUpdate > 85) {
          setCurrentTimeMs(ms);
        }
      } else if (s.isListening && s.sourceType === 'file' && audioElRef.current) {
        if (now - lastUiUpdate > 85) {
          setCurrentTimeMs(audioElRef.current.currentTime * 1000);
        }
      }

      // Auto-classify background theme with hold hysteresis
      if (s.isListening && s.lockedMood === 'auto' && sample.isActive) {
        if (now - lastMoodSwitchRef.current > s.config.themeHoldMs) {
          const activeLine =
            s.activeLyricIndex >= 0 && s.lines[s.activeLyricIndex]
              ? s.lines[s.activeLyricIndex].text
              : '';
          const contextText = [
            activeLine,
            s.lines[s.activeLyricIndex + 1]?.text ?? '',
          ].join(' ');
          const nextMood = classifyMoodFromAudio(
            sample,
            contextText,
            s.config.lyricMoodInfluence,
            s.autoMood
          );
          if (nextMood !== s.autoMood) {
            lastMoodSwitchRef.current = now;
            setAutoMood(nextMood);
          }
        }
      }

      // Throttle React state updates for smooth meters & subtle beat scale
      if (now - lastUiUpdate > 95) {
        lastUiUpdate = now;
        setMetricsSnapshot({
          bass: sample.bass,
          mid: sample.mid,
          treble: sample.treble,
          energy: sample.energy,
          brightness: sample.brightness,
          beat: sample.beat,
          bpm: sample.bpm,
          spectrum: sample.spectrum,
          isActive: sample.isActive,
        });
        setBeatScale(sample.isActive ? 1 + sample.beat * 0.032 + sample.bass * 0.015 : 1);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      demoPlayerRef.current.stop();
      captionRef.current.stop();
      floatingRef.current.close();
      engine.destroy();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const stopAllAudio = useCallback(() => {
    demoPlayerRef.current.stop();
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    captionRef.current.stop();
    setLiveCaptionsActive(false);
    setLiveInterim('');
    engineRef.current?.stop();
    setIsListening(false);
    setIsSyncedClockPlaying(false);
  }, []);

  const startDemoTrack = useCallback(
    async (track: DemoTrack) => {
      setErrorMessage(null);
      stopAllAudio();
      extensionActiveRef.current = false;
      setHasSyncedClock(false);
      setSyncOffsetMs(0);
      const idx = DEMO_TRACKS.findIndex((t) => t.id === track.id);
      if (idx >= 0) setActiveDemoIndex(idx);

      const engine = engineRef.current;
      if (!engine) return;
      try {
        const ctx = engine.getAudioContext();
        await engine.resume();
        const outNode = demoPlayerRef.current.start(ctx, track, 0);
        demoPlayerRef.current.setVolume(muted ? 0 : volume);
        await engine.connectAudioNode(outNode, true);
        setSourceType('demo');
        setTrackTitle(track.title);
        setTrackArtist(`${track.artist} · ${track.genre}`);
        setLines(track.lyrics);
        setLyricsStatus(track.lyrics.length > 0 ? 'found' : 'idle');
        setDurationMs(track.durationMs);
        setCurrentTimeMs(0);
        setIsListening(true);
        lastMoodSwitchRef.current = performance.now();
        if (lockedMood === 'auto') {
          setAutoMood(track.targetMood);
        }
      } catch {
        setErrorMessage('Audio playback was blocked by the browser. Click Play to retry.');
      }
    },
    [lockedMood, muted, stopAllAudio, volume]
  );

  const startLiveCaptions = useCallback(() => {
    setErrorMessage(null);
    captionStartRef.current = Date.now();
    const started = captionRef.current.start(
      (finalLine, interim) => {
        if (finalLine) {
          const elapsedMs = Math.max(0, Date.now() - captionStartRef.current);
          setLines((prev) => [
            ...prev.slice(-36),
            {
              id: `cap-${elapsedMs}-${Math.random().toString(36).slice(2, 6)}`,
              timeMs: elapsedMs,
              text: finalLine,
            },
          ]);
          setCurrentTimeMs(elapsedMs);
          setLiveInterim('');
        } else {
          setLiveInterim(interim);
        }
      },
      (msg) => setErrorMessage(msg)
    );
    setLiveCaptionsActive(started);
  }, []);

  const connectMicrophone = useCallback(async () => {
    setErrorMessage(null);
    stopAllAudio();
    const engine = engineRef.current;
    if (!engine) return;
    try {
      const stream = await engine.connectMicrophone();
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        stopAllAudio();
      });
      setSourceType('microphone');
      setTrackTitle('Live Microphone');
      setTrackArtist('Ambient & Voice Input');
      setLines([]);
      setDurationMs(0);
      setCurrentTimeMs(0);
      setIsListening(true);
      startLiveCaptions();
    } catch {
      setErrorMessage('Microphone access was denied or unavailable on this device.');
    }
  }, [startLiveCaptions, stopAllAudio]);

  const connectSystemAudio = useCallback(
    async (options?: { preserveLyrics?: boolean }) => {
      setErrorMessage(null);
      const keepLyrics = Boolean(options?.preserveLyrics || hasSyncedClock);
      if (keepLyrics) {
        demoPlayerRef.current.stop();
        if (audioElRef.current) {
          audioElRef.current.pause();
        }
        captionRef.current.stop();
        setLiveCaptionsActive(false);
        setLiveInterim('');
        engineRef.current?.stop();
        setIsListening(false);
      } else {
        stopAllAudio();
      }
      const engine = engineRef.current;
      if (!engine) return;
      try {
        const stream = await engine.connectSystemAudio();
        stream.getAudioTracks()[0]?.addEventListener('ended', () => {
          engineRef.current?.stop();
          setIsListening(false);
        });
        setSourceType('system');
        if (!keepLyrics) {
          setTrackTitle('System / Tab Audio');
          setTrackArtist('Live Shared Sound');
          setDurationMs(0);
          setCurrentTimeMs(0);
        }
        setIsListening(true);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not capture tab or system audio. Try Chrome or Edge and enable "Share audio".';
        setErrorMessage(message);
      }
    },
    [hasSyncedClock, stopAllAudio]
  );

  const openAudioFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      stopAllAudio();
      setHasSyncedClock(false);
      setSyncOffsetMs(0);
      const engine = engineRef.current;
      const el = audioElRef.current;
      if (!engine || !el) return;

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      objectUrlRef.current = url;
      el.src = url;
      el.volume = muted ? 0 : volume;
      el.load();

      try {
        await engine.connectMediaElement(el);
        await el.play();
        const cleanTitle = file.name.replace(/\.[^.]+$/, '');
        setSourceType('file');
        setTrackTitle(cleanTitle);
        setTrackArtist('Local Audio File');
        setCurrentTimeMs(0);
        setIsListening(true);
      } catch {
        setErrorMessage('Could not play that audio file. Try MP3, WAV, M4A, or OGG.');
      }
    },
    [muted, stopAllAudio, volume]
  );

  const handleNudgeSyncOffset = useCallback((deltaMs: number) => {
    setSyncOffsetMs((prev) => Math.max(-15000, Math.min(15000, prev + deltaMs)));
  }, []);

  const handleResetSyncOffset = useCallback(() => {
    setSyncOffsetMs(0);
  }, []);

  const handleStartSyncedLyricsClock = useCallback(
    (nextDurationMs: number) => {
      // Stop local demo/file audio so it doesn't clash, while preserving Tab Audio for reactive theme matching
      demoPlayerRef.current.stop();
      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      setDurationMs(nextDurationMs > 0 ? nextDurationMs : 180000);
      setCurrentTimeMs(0);
      setSyncOffsetMs(0);
      syncedClockOffsetRef.current = 0;
      syncedClockStartRef.current = performance.now();
      setHasSyncedClock(true);
      setIsSyncedClockPlaying(true);
    },
    []
  );

  const handleToggleSyncedClock = useCallback(() => {
    if (isSyncedClockPlaying) {
      const elapsed =
        syncedClockOffsetRef.current + (performance.now() - syncedClockStartRef.current);
      syncedClockOffsetRef.current = elapsed;
      setCurrentTimeMs(elapsed);
      setIsSyncedClockPlaying(false);
    } else {
      syncedClockOffsetRef.current =
        durationMs > 0 && currentTimeMs >= durationMs ? 0 : currentTimeMs;
      syncedClockStartRef.current = performance.now();
      setHasSyncedClock(true);
      setIsSyncedClockPlaying(true);
    }
  }, [currentTimeMs, durationMs, isSyncedClockPlaying]);

  const handleLookupYouTube = useCallback(
    async (
      queryOrUrl: string,
      options?: { skipClockStart?: boolean; fallbackTitle?: string; fallbackArtist?: string }
    ): Promise<SyncedLyricsLookupResult | null> => {
      const input = queryOrUrl.trim();
      if (!input) return null;

      setErrorMessage(null);
      setLyricsStatus('loading');
      setLines([]);
      if (options?.fallbackTitle) setTrackTitle(options.fallbackTitle);
      if (options?.fallbackArtist) setTrackArtist(options.fallbackArtist);

      try {
        const looksLikeUrl =
          /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(input) ||
          /^[A-Za-z0-9_-]{11}$/.test(input);
        const result = await lookupSyncedLyrics(
          looksLikeUrl ? { url: input } : { query: input }
        );
        const nextTitle = result.title || options?.fallbackTitle || input;
        const nextArtist = result.artist || options?.fallbackArtist || 'YouTube';
        const fallbackDurationMs =
          typeof result.durationSec === 'number' && result.durationSec > 0
            ? result.durationSec * 1000
            : durationMs > 0
              ? durationMs
              : 180000;
        const chosenLyrics = result.syncedLyrics || result.plainLyrics || '';

        setTrackTitle(nextTitle);
        setTrackArtist(nextArtist);
        if (chosenLyrics) {
          const parsed = parseLyrics(chosenLyrics, fallbackDurationMs);
          setLines(parsed.lines);
          setLyricsStatus('found');
          if (!options?.skipClockStart) {
            handleStartSyncedLyricsClock(fallbackDurationMs);
          }
        } else {
          setLines([]);
          setLyricsStatus('not_found');
          if (!options?.skipClockStart) {
            setHasSyncedClock(false);
            setIsSyncedClockPlaying(false);
          }
        }
        return result;
      } catch (err) {
        setLines([]);
        setLyricsStatus('not_found');
        setErrorMessage(
          err instanceof Error ? err.message : 'Could not fetch synced lyrics right now.'
        );
        return null;
      }
    },
    [durationMs, handleStartSyncedLyricsClock]
  );

  // Listen for live YouTube sync events from the companion Chrome Extension
  useEffect(() => {
    return subscribeYouTubeExtensionSync((payload) => {
      extensionActiveRef.current = true;
      setExtensionConnected(true);
      setHasSyncedClock(true);
      syncedClockOffsetRef.current = payload.currentTimeMs;
      syncedClockStartRef.current = performance.now();
      setCurrentTimeMs(payload.currentTimeMs);
      if (payload.durationMs > 0) {
        setDurationMs(payload.durationMs);
      }
      setIsSyncedClockPlaying(payload.isPlaying);

      const trackKey = payload.videoId || `${payload.artist}::${payload.title}`;
      if (trackKey && trackKey !== lastExtTrackKeyRef.current) {
        lastExtTrackKeyRef.current = trackKey;
        const query = payload.url || [payload.artist, payload.title].filter(Boolean).join(' - ');
        void handleLookupYouTube(query, {
          skipClockStart: true,
          fallbackTitle: payload.title,
          fallbackArtist: payload.artist || 'YouTube',
        });
      }
    });
  }, [handleLookupYouTube]);

  // Keep browser Media Session metadata & playbackState synced for active local/synced tracks
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const isPlaying = isSyncedClockPlaying || isListening;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      if (trackTitle.trim() && typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: trackTitle,
          artist: trackArtist || 'Lyravibe',
        });
      }
      navigator.mediaSession.setActionHandler('play', () => {
        if (!(isSyncedClockPlaying || isListening)) {
          floatingTogglePlayRef.current();
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isSyncedClockPlaying || isListening) {
          floatingTogglePlayRef.current();
        }
      });
    } catch {
      // MediaSession unsupported or restricted in some contexts
    }
  }, [isListening, isSyncedClockPlaying, trackArtist, trackTitle]);

  const handleTogglePrimaryAudio = useCallback(() => {
    if (extensionActiveRef.current) {
      sendYouTubeExtensionControl('toggle_play');
      return;
    }
    if (hasSyncedClock && !isListening) {
      handleToggleSyncedClock();
    } else if (isListening && hasSyncedClock && sourceType === 'system') {
      handleToggleSyncedClock();
    } else if (isListening) {
      stopAllAudio();
    } else if (sourceType === 'file' && audioElRef.current?.src) {
      void (async () => {
        try {
          await engineRef.current?.connectMediaElement(audioElRef.current!);
          await audioElRef.current?.play();
          setIsListening(true);
        } catch {
          void startDemoTrack(DEMO_TRACKS[activeDemoIndex]);
        }
      })();
    } else {
      void startDemoTrack(DEMO_TRACKS[activeDemoIndex]);
    }
  }, [
    activeDemoIndex,
    handleToggleSyncedClock,
    hasSyncedClock,
    isListening,
    sourceType,
    startDemoTrack,
    stopAllAudio,
  ]);

  floatingTogglePlayRef.current = handleTogglePrimaryAudio;
  floatingLookupRef.current = (query: string) => {
    extensionActiveRef.current = false;
    void handleLookupYouTube(query);
  };

  const handleToggleFloating = useCallback(async () => {
    if (floatingRef.current.isOpen()) {
      floatingRef.current.close();
      setIsFloatingOpen(false);
      return;
    }
    const activeLine =
      activeLyricIndex >= 0 && lines[activeLyricIndex] ? lines[activeLyricIndex].text : '';
    const nextLine =
      activeLyricIndex >= 0 && lines[activeLyricIndex + 1]
        ? lines[activeLyricIndex + 1].text
        : activeLyricIndex === -1 && lines[0]
          ? lines[0].text
          : '';
    try {
      const opened = await floatingRef.current.open(
        {
          currentLine: (liveCaptionsActive && liveInterim) || activeLine,
          nextLine: liveCaptionsActive && liveInterim ? activeLine : nextLine,
          trackTitle,
          theme: activeTheme,
          isPlaying: isSyncedClockPlaying || isListening,
          offsetMs: syncOffsetMs,
          status: lyricsStatus,
          extensionConnected,
        },
        {
          onTogglePlay: () => floatingTogglePlayRef.current(),
          onNudgeOffset: (delta) => handleNudgeSyncOffset(delta),
          onLookupQuery: (q) => floatingLookupRef.current(q),
          onClose: () => setIsFloatingOpen(false),
        }
      );
      setIsFloatingOpen(opened);
      if (!opened) {
        setErrorMessage(
          'Floating captions need desktop Chrome or Edge. Switch Stage Style to Glass Bar inside this tab.'
        );
      }
    } catch {
      setIsFloatingOpen(false);
      setErrorMessage('Could not open floating window. Try allowing pop-ups or use Glass Bar.');
    }
  }, [
    activeLyricIndex,
    activeTheme,
    extensionConnected,
    handleNudgeSyncOffset,
    isListening,
    isSyncedClockPlaying,
    lines,
    liveCaptionsActive,
    liveInterim,
    lyricsStatus,
    syncOffsetMs,
    trackTitle,
  ]);

  // Keep floating Chrome glass window synchronized with every line/theme/offset/status change
  useEffect(() => {
    if (!isFloatingOpen) return;
    const activeLine =
      activeLyricIndex >= 0 && lines[activeLyricIndex] ? lines[activeLyricIndex].text : '';
    const nextLine =
      activeLyricIndex >= 0 && lines[activeLyricIndex + 1]
        ? lines[activeLyricIndex + 1].text
        : activeLyricIndex === -1 && lines[0]
          ? lines[0].text
          : '';
    floatingRef.current.update({
      currentLine: (liveCaptionsActive && liveInterim) || activeLine,
      nextLine: liveCaptionsActive && liveInterim ? activeLine : nextLine,
      trackTitle,
      theme: activeTheme,
      isPlaying: isSyncedClockPlaying || isListening,
      offsetMs: syncOffsetMs,
      status: lyricsStatus,
      extensionConnected,
    });
  }, [
    activeLyricIndex,
    activeTheme,
    extensionConnected,
    isFloatingOpen,
    isListening,
    isSyncedClockPlaying,
    lines,
    liveCaptionsActive,
    liveInterim,
    lyricsStatus,
    syncOffsetMs,
    trackTitle,
  ]);

  const handleSeek = useCallback(
    (ms: number) => {
      setCurrentTimeMs(ms);
      if (hasSyncedClock) {
        syncedClockOffsetRef.current = ms;
        syncedClockStartRef.current = performance.now();
      } else if (sourceType === 'demo') {
        demoPlayerRef.current.seek(ms);
      } else if (sourceType === 'file' && audioElRef.current) {
        audioElRef.current.currentTime = ms / 1000;
      }
    },
    [hasSyncedClock, sourceType]
  );

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some frames
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        setActivePanel('none');
        return;
      }
      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePrimaryAudio();
      } else if (e.key.toLowerCase() === 'z') {
        setZenMode((prev) => !prev);
      } else if (e.key.toLowerCase() === 'f') {
        void handleToggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleFullscreen, handleTogglePrimaryAudio]);

  // Drag & drop support for audio files and .lrc / .txt lyrics anywhere
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDraggingFile(false);
      const file = e.dataTransfer.files?.[0];
      if (!file) return;
      if (/\.(lrc|txt)$/i.test(file.name)) {
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = parseLyrics(String(reader.result ?? ''), durationMs || 60000);
          setLines(parsed.lines);
          if (parsed.title) setTrackTitle(parsed.title);
          if (parsed.artist) setTrackArtist(parsed.artist);
        };
        reader.readAsText(file);
      } else if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(file.name)) {
        void openAudioFile(file);
      }
    },
    [durationMs, openAudioFile]
  );

  const handleToggleLiveCaptions = useCallback(() => {
    if (liveCaptionsActive) {
      captionRef.current.stop();
      setLiveCaptionsActive(false);
      setLiveInterim('');
    } else {
      startLiveCaptions();
    }
  }, [liveCaptionsActive, startLiveCaptions]);

  const handleSaveSheet = (title: string, artist: string, sheetLines: LyricLine[]) => {
    const newSheet: LyricSheet = {
      id: `sheet-${Date.now()}`,
      title,
      artist,
      lines: sheetLines,
      updatedAt: Date.now(),
    };
    setSavedSheets((prev) => [newSheet, ...prev.slice(0, 24)]);
  };

  const handleStampLine = (index: number, timeMs: number) => {
    setLines((prev) =>
      prev.map((line, i) => (i === index ? { ...line, timeMs } : line))
    );
  };

  return (
    <div
      className="relative min-h-screen w-full overflow-hidden transition-colors duration-700"
      style={{ color: activeTheme.palette.textPrimary }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden native media element for local song files */}
      <audio
        ref={audioElRef}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDurationMs(d * 1000);
        }}
        onEnded={() => setIsListening(false)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void openAudioFile(f);
          e.target.value = '';
        }}
      />

      {/* Living audio-reactive canvas background */}
      <VibeCanvas
        theme={activeTheme}
        metricsRef={metricsRef}
        showSpectrum={showSpectrum && !zenMode}
      />

      {/* Drop overlay */}
      {isDraggingFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-md"
          style={{ backgroundColor: activeTheme.palette.surface }}
        >
          <p className="font-[family-name:var(--font-display)] text-2xl font-semibold">
            Drop an audio file or .lrc lyrics
          </p>
        </div>
      )}

      {/* Top Bar Contract: exactly 3 zones (Wordmark — Nav Links — Primary Action) */}
      {!zenMode && (
        <header
          className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between gap-8 border-b px-6 py-3.5 backdrop-blur-md transition-colors duration-500"
          style={{
            borderColor: activeTheme.palette.border,
            backgroundColor: activeTheme.isLight
              ? 'rgba(241, 242, 238, 0.62)'
              : 'rgba(8, 11, 24, 0.28)',
          }}
        >
          <button
            type="button"
            onClick={() => setActivePanel('none')}
            className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
            style={{ color: activeTheme.palette.textPrimary }}
          >
            Lyravibe
          </button>

          <nav aria-label="Workspace" className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActivePanel('none')}
              className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
                activePanel === 'none' ? 'opacity-100 underline underline-offset-8' : 'opacity-65'
              }`}
            >
              Stage
            </button>
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'lyrics' ? 'none' : 'lyrics'))}
              className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
                activePanel === 'lyrics' ? 'opacity-100 underline underline-offset-8' : 'opacity-65'
              }`}
            >
              Lyrics
            </button>
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'notes' ? 'none' : 'notes'))}
              className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
                activePanel === 'notes' ? 'opacity-100 underline underline-offset-8' : 'opacity-65'
              }`}
            >
              Notes
            </button>
            <button
              type="button"
              onClick={() => setActivePanel((p) => (p === 'themes' ? 'none' : 'themes'))}
              className={`whitespace-nowrap shrink-0 transition-opacity hover:opacity-100 ${
                activePanel === 'themes' ? 'opacity-100 underline underline-offset-8' : 'opacity-65'
              }`}
            >
              Themes
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleTogglePrimaryAudio}
              className="rounded-lg px-4 py-2 text-xs font-semibold transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0"
              style={{
                backgroundColor: activeTheme.palette.accent,
                color: activeTheme.isLight ? '#f8fafc' : '#090c14',
              }}
            >
              {isListening ? 'Stop Audio' : isSyncedClockPlaying ? 'Pause Sync' : 'Turn On Audio'}
            </button>
          </div>
        </header>
      )}

      {/* Main focal lyric stage */}
      <main>
        <LyricStage
          theme={activeTheme}
          isListening={isListening}
          sourceType={sourceType}
          lines={lines}
          activeIndex={activeLyricIndex}
          liveInterim={liveInterim}
          liveCaptionsActive={liveCaptionsActive}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
          beatScale={beatScale}
          zenMode={zenMode}
          captionMode={captionMode}
          lyricsStatus={lyricsStatus}
          syncOffsetMs={syncOffsetMs}
          stageOffset={stageOffset}
          textAlign={textAlign}
          dragMode={dragMode}
          lineOffsets={lineOffsets}
          onStageOffsetChange={setStageOffset}
          onLineOffsetChange={(id, next) =>
            setLineOffsets((prev) => ({ ...prev, [id]: next }))
          }
          onNudgeSyncOffset={handleNudgeSyncOffset}
          onResetPositions={() => {
            setStageOffset({ x: 0, y: 0 });
            setLineOffsets({});
          }}
          onSelectLine={(ms) => {
            if (hasSyncedClock || sourceType === 'demo' || sourceType === 'file') {
              handleSeek(ms);
            }
          }}
          onStartDemoTrack={(track) => void startDemoTrack(track)}
          onConnectMic={() => void connectMicrophone()}
          onConnectSystem={() => void connectSystemAudio()}
          onTriggerFilePicker={() => fileInputRef.current?.click()}
          errorMessage={errorMessage}
        />
      </main>

      {/* Exit Zen button */}
      {zenMode && (
        <button
          type="button"
          onClick={() => setZenMode(false)}
          className="fixed top-5 right-5 z-30 rounded-lg border px-3.5 py-2 text-xs font-medium backdrop-blur-md"
          style={{
            borderColor: activeTheme.palette.border,
            backgroundColor: activeTheme.palette.surface,
            color: activeTheme.palette.textPrimary,
          }}
        >
          Show Controls
        </button>
      )}

      {/* Compact universal control & source dock */}
      {!zenMode && (
        <footer
          className="fixed bottom-0 left-0 right-0 z-30 border-t px-4 py-3 backdrop-blur-xl transition-colors duration-500 sm:px-6"
          style={{
            borderColor: activeTheme.palette.border,
            backgroundColor: activeTheme.isLight
              ? 'rgba(241, 242, 238, 0.72)'
              : 'rgba(8, 11, 24, 0.56)',
          }}
        >
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            {/* Transport + source buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePrimaryAudio}
                aria-label={
                  hasSyncedClock
                    ? isSyncedClockPlaying
                      ? 'Pause synced timer'
                      : 'Resume synced timer'
                    : isListening
                      ? 'Pause audio'
                      : 'Play audio'
                }
                className="flex h-9 w-9 items-center justify-center rounded-lg transition-transform active:scale-95 shrink-0"
                style={{
                  backgroundColor: activeTheme.palette.accent,
                  color: activeTheme.isLight ? '#f8fafc' : '#090c14',
                }}
              >
                {hasSyncedClock && (isSyncedClockPlaying || !isListening) ? (
                  isSyncedClockPlaying ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  )
                ) : isListening ? (
                  sourceType === 'microphone' || sourceType === 'system' ? (
                    <Square className="h-3.5 w-3.5 fill-current" />
                  ) : (
                    <Pause className="h-4 w-4 fill-current" />
                  )
                ) : (
                  <Play className="h-4 w-4 fill-current ml-0.5" />
                )}
              </button>

              <div
                className="flex items-center gap-1 rounded-lg border p-0.5"
                style={{ borderColor: activeTheme.palette.border }}
              >
                {[
                  {
                    id: 'demo' as const,
                    label: 'Demo',
                    icon: Music,
                    onClick: () =>
                      void startDemoTrack(
                        DEMO_TRACKS[(activeDemoIndex + (sourceType === 'demo' && isListening ? 1 : 0)) % DEMO_TRACKS.length]
                      ),
                  },
                  {
                    id: 'microphone' as const,
                    label: 'Mic',
                    icon: Mic,
                    onClick: () => void connectMicrophone(),
                  },
                  {
                    id: 'system' as const,
                    label: 'Tab',
                    icon: Monitor,
                    onClick: () => void connectSystemAudio(),
                  },
                  {
                    id: 'file' as const,
                    label: 'File',
                    icon: Upload,
                    onClick: () => fileInputRef.current?.click(),
                  },
                ].map((src) => {
                  const Icon = src.icon;
                  const active = isListening && sourceType === src.id;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      onClick={src.onClick}
                      className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: active
                          ? activeTheme.isLight
                            ? 'rgba(19,25,34,0.1)'
                            : 'rgba(255,255,255,0.14)'
                          : 'transparent',
                        color: active ? activeTheme.palette.textPrimary : activeTheme.palette.textSecondary,
                      }}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">{src.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Playback progress (demo & file sources) */}
            <div className="hidden min-w-[200px] max-w-sm flex-1 items-center gap-3 md:flex">
              {durationMs > 0 ? (
                <>
                  <span
                    className="font-[family-name:var(--font-mono)] text-[11px] tabular-nums w-9 text-right"
                    style={{ color: activeTheme.palette.textMuted }}
                  >
                    {formatClock(currentTimeMs)}
                  </span>
                  <input
                    type="range"
                    aria-label="Track progress"
                    min={0}
                    max={durationMs}
                    value={Math.min(currentTimeMs, durationMs)}
                    onChange={(e) => handleSeek(parseFloat(e.target.value))}
                    className={`vibe-slider flex-1 ${activeTheme.isLight ? 'light-slider' : ''}`}
                  />
                  <span
                    className="font-[family-name:var(--font-mono)] text-[11px] tabular-nums w-9"
                    style={{ color: activeTheme.palette.textMuted }}
                  >
                    {formatClock(durationMs)}
                  </span>
                </>
              ) : (
                <p
                  className="mx-auto text-xs truncate"
                  style={{ color: activeTheme.palette.textMuted }}
                >
                  {activeTheme.name}
                  <span className="mx-2" aria-hidden="true">·</span>
                  {lockedMood === 'auto' ? 'Auto theme active' : 'Theme locked'}
                </p>
              )}
            </div>

            {/* Volume + Zen + Fullscreen */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden items-center gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  className="rounded-md p-1.5 opacity-80 hover:opacity-100"
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    setMuted(false);
                    setVolume(parseFloat(e.target.value));
                  }}
                  className={`vibe-slider w-20 ${activeTheme.isLight ? 'light-slider' : ''}`}
                />
              </div>

              <button
                type="button"
                onClick={() => void handleToggleFloating()}
                disabled={!floatingSupported}
                title={
                  floatingSupported
                    ? 'Open floating glass captions over YouTube or any Chrome tab'
                    : 'Floating captions require desktop Chrome or Edge'
                }
                className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-40"
                style={{
                  borderColor: isFloatingOpen
                    ? activeTheme.palette.accent
                    : activeTheme.palette.border,
                  color: isFloatingOpen
                    ? activeTheme.palette.accent
                    : activeTheme.palette.textSecondary,
                }}
              >
                <PictureInPicture2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{isFloatingOpen ? 'Floating' : 'Float'}</span>
              </button>

              <button
                type="button"
                onClick={() => setZenMode(true)}
                className="rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                style={{
                  borderColor: activeTheme.palette.border,
                  color: activeTheme.palette.textSecondary,
                }}
              >
                Zen
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                className="rounded-md p-1.5 opacity-75 hover:opacity-100"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Workspace drawers */}
      {activePanel === 'lyrics' && (
        <LyricsStudioDrawer
          theme={activeTheme}
          trackTitle={trackTitle}
          trackArtist={trackArtist}
          lines={lines}
          activeIndex={activeLyricIndex}
          currentTimeMs={currentTimeMs}
          durationMs={durationMs}
          liveCaptionsActive={liveCaptionsActive}
          captionMode={captionMode}
          syncOffsetMs={syncOffsetMs}
          isFloatingOpen={isFloatingOpen}
          floatingSupported={floatingSupported}
          isSyncedClockPlaying={isSyncedClockPlaying}
          extensionConnected={extensionConnected}
          savedSheets={savedSheets}
          driveUserEmail={driveUserEmail}
          driveToken={driveToken}
          isSigningInDrive={isSigningInDrive}
          onDriveSignIn={handleDriveSignIn}
          onDriveSignOut={handleDriveSignOut}
          onDriveAuthExpired={handleDriveAuthExpired}
          onClose={() => setActivePanel('none')}
          onApplyLyrics={(title, artist, nextLines) => {
            setTrackTitle(title);
            setTrackArtist(artist);
            setLines(nextLines);
            setLyricsStatus(nextLines.length > 0 ? 'found' : 'idle');
          }}
          onToggleLiveCaptions={handleToggleLiveCaptions}
          onChangeCaptionMode={setCaptionMode}
          onNudgeSyncOffset={handleNudgeSyncOffset}
          onResetSyncOffset={handleResetSyncOffset}
          onToggleFloating={() => void handleToggleFloating()}
          onLookupYouTube={(q) => handleLookupYouTube(q)}
          onToggleSyncedClock={handleToggleSyncedClock}
          onConnectTabAudio={() => void connectSystemAudio({ preserveLyrics: true })}
          onSaveSheet={handleSaveSheet}
          onLoadSheet={(sheet) => {
            setTrackTitle(sheet.title);
            setTrackArtist(sheet.artist);
            setLines(sheet.lines);
            setLyricsStatus(sheet.lines.length > 0 ? 'found' : 'idle');
          }}
          onDeleteSheet={(id) => setSavedSheets((prev) => prev.filter((s) => s.id !== id))}
          onStartDemoTrack={(track) => void startDemoTrack(track)}
          onStampLine={handleStampLine}
        />
      )}

      {activePanel === 'notes' && (
        <NotesDrawer
          theme={activeTheme}
          sessions={noteSessions}
          driveUserEmail={driveUserEmail}
          driveToken={driveToken}
          isSigningInDrive={isSigningInDrive}
          onDriveSignIn={handleDriveSignIn}
          onDriveSignOut={handleDriveSignOut}
          onDriveAuthExpired={handleDriveAuthExpired}
          onClose={() => setActivePanel('none')}
          onSaveSession={(session) =>
            setNoteSessions((prev) => {
              const idx = prev.findIndex((item) => item.id === session.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = session;
                return copy;
              }
              return [session, ...prev.slice(0, 30)];
            })
          }
          onDeleteSession={(id) => setNoteSessions((prev) => prev.filter((item) => item.id !== id))}
          onSendTranscriptToStage={(title, transcript) => {
            const parsed = parseLyrics(transcript, 90000);
            setTrackTitle(title);
            setTrackArtist('Recorded Transcript');
            setLines(parsed.lines);
            setDurationMs(0);
            setCurrentTimeMs(0);
            setActivePanel('none');
          }}
        />
      )}

      {activePanel === 'themes' && (
        <ThemesDrawer
          theme={activeTheme}
          lockedMood={lockedMood}
          config={config}
          showSpectrum={showSpectrum}
          metrics={metricsSnapshot}
          dragMode={dragMode}
          textAlign={textAlign}
          onClose={() => setActivePanel('none')}
          onSelectMoodMode={(mode) => setLockedMood(mode)}
          onUpdateConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
          onToggleSpectrum={setShowSpectrum}
          onChangeDragMode={setDragMode}
          onChangeTextAlign={setTextAlign}
          onResetPositions={() => {
            setStageOffset({ x: 0, y: 0 });
            setLineOffsets({});
          }}
        />
      )}
    </div>
  );
}

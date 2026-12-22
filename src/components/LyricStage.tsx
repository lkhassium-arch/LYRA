import { useEffect, useRef, useState } from 'react';
import { Mic, Monitor, Move, Music, RotateCcw, Upload } from 'lucide-react';
import { DEMO_TRACKS, type DemoTrack } from '../engine/demoSynth';
import type { FloatingLyricsStatus } from '../engine/floatingCaptions';
import type { AudioSourceType, LyricLine, VibeTheme } from '../engine/vibeTypes';

export type LyricAlign = 'left' | 'center' | 'right';
export type LyricDragMode = 'block' | 'freeform';
export type CaptionMode = 'stage' | 'glass';

export interface StageOffset {
  x: number;
  y: number;
}

interface LyricStageProps {
  theme: VibeTheme;
  isListening: boolean;
  sourceType: AudioSourceType;
  lines: LyricLine[];
  activeIndex: number;
  liveInterim: string;
  liveCaptionsActive: boolean;
  trackTitle: string;
  trackArtist: string;
  beatScale: number;
  zenMode: boolean;
  captionMode: CaptionMode;
  lyricsStatus: FloatingLyricsStatus;
  syncOffsetMs: number;
  stageOffset: StageOffset;
  textAlign: LyricAlign;
  dragMode: LyricDragMode;
  lineOffsets: Record<string, StageOffset>;
  onStageOffsetChange: (next: StageOffset) => void;
  onLineOffsetChange: (id: string, next: StageOffset) => void;
  onNudgeSyncOffset: (deltaMs: number) => void;
  onResetPositions: () => void;
  onSelectLine: (timeMs: number) => void;
  onStartDemoTrack: (track: DemoTrack) => void;
  onConnectMic: () => void;
  onConnectSystem: () => void;
  onTriggerFilePicker: () => void;
  errorMessage: string | null;
}

const DRAG_CLICK_THRESHOLD_PX = 6;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function LyricStage({
  theme,
  isListening,
  sourceType,
  lines,
  activeIndex,
  liveInterim,
  liveCaptionsActive,
  trackTitle,
  trackArtist,
  beatScale,
  zenMode,
  captionMode,
  lyricsStatus,
  syncOffsetMs,
  stageOffset,
  textAlign,
  dragMode,
  lineOffsets,
  onStageOffsetChange,
  onLineOffsetChange,
  onNudgeSyncOffset,
  onResetPositions,
  onSelectLine,
  onStartDemoTrack,
  onConnectMic,
  onConnectSystem,
  onTriggerFilePicker,
  errorMessage,
}: LyricStageProps) {
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const blockDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const lineDragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const [isDraggingBlock, setIsDraggingBlock] = useState(false);
  const [draggingLineId, setDraggingLineId] = useState<string | null>(null);

  const fontClass =
    theme.typography === 'serif'
      ? 'font-[family-name:var(--font-serif-lyric)]'
      : 'font-[family-name:var(--font-display)]';

  const alignItemsClass =
    textAlign === 'left'
      ? 'items-start text-left'
      : textAlign === 'right'
        ? 'items-end text-right'
        : 'items-center text-center';

  const hasMoved =
    Math.abs(stageOffset.x) > 4 ||
    Math.abs(stageOffset.y) > 4 ||
    Object.values(lineOffsets).some((o) => Math.abs(o.x) > 4 || Math.abs(o.y) > 4);

  useEffect(() => {
    if (dragMode === 'block' && !isDraggingBlock && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, dragMode, isDraggingBlock]);

  const handleBlockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (captionMode !== 'glass' && dragMode !== 'block') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    suppressClickRef.current = false;
    blockDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: stageOffset.x,
      originY: stageOffset.y,
      moved: false,
    };
  };

  const handleBlockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = blockDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_CLICK_THRESHOLD_PX) return;
      drag.moved = true;
      suppressClickRef.current = true;
      setIsDraggingBlock(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }
    const maxX = Math.max(160, Math.floor(window.innerWidth * 0.42));
    const maxY = Math.max(120, Math.floor(window.innerHeight * 0.36));
    onStageOffsetChange({
      x: clamp(drag.originX + dx, -maxX, maxX),
      y: clamp(drag.originY + dy, -maxY, maxY),
    });
  };

  const handleBlockPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = blockDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already lost
      }
    }
    blockDragRef.current = null;
    setIsDraggingBlock(false);
  };

  const handleLinePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    lineId: string
  ) => {
    if (dragMode !== 'freeform') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    suppressClickRef.current = false;
    const current = lineOffsets[lineId] ?? { x: 0, y: 0 };
    lineDragRef.current = {
      id: lineId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: current.x,
      originY: current.y,
      moved: false,
    };
  };

  const handleLinePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    lineId: string
  ) => {
    const drag = lineDragRef.current;
    if (!drag || drag.id !== lineId || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_CLICK_THRESHOLD_PX) return;
      drag.moved = true;
      suppressClickRef.current = true;
      setDraggingLineId(lineId);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }
    const maxX = Math.max(220, Math.floor(window.innerWidth * 0.46));
    const maxY = Math.max(180, Math.floor(window.innerHeight * 0.44));
    onLineOffsetChange(lineId, {
      x: clamp(drag.originX + dx, -maxX, maxX),
      y: clamp(drag.originY + dy, -maxY, maxY),
    });
  };

  const handleLinePointerEnd = (
    e: React.PointerEvent<HTMLButtonElement>,
    lineId: string
  ) => {
    const drag = lineDragRef.current;
    if (!drag || drag.id !== lineId || drag.pointerId !== e.pointerId) return;
    if (drag.moved) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture was already lost
      }
    }
    lineDragRef.current = null;
    setDraggingLineId(null);
  };

  const handleLineClick = (timeMs: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onSelectLine(timeMs);
  };

  // Empty/idle landing state before audio is turned on
  if (!isListening && lines.length === 0) {
    return (
      <section className="relative z-10 flex min-h-screen w-full flex-col items-center justify-center px-6 pt-24 pb-32 text-center">
        <div
          className={`max-w-3xl select-none touch-none ${
            isDraggingBlock ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            transform: `translate3d(${stageOffset.x}px, ${stageOffset.y}px, 0)`,
          }}
          onPointerDown={handleBlockPointerDown}
          onPointerMove={handleBlockPointerMove}
          onPointerUp={handleBlockPointerEnd}
          onPointerCancel={handleBlockPointerEnd}
          onDoubleClick={onResetPositions}
          title="Drag freely to reposition · Double-click to center"
        >
          <p
            className="mb-5 text-sm font-medium tracking-wide"
            style={{ color: theme.palette.textMuted }}
          >
            {theme.name} · {theme.descriptor}
          </p>
          <h1
            className={`${fontClass} text-balance text-[clamp(2.6rem,5.8vw,4.9rem)] font-semibold leading-[1.06] tracking-[-0.03em] transition-colors duration-700`}
            style={{ color: theme.palette.textPrimary }}
          >
            Any sound source, matched to living lyrics
          </h1>
          <p
            className="mx-auto mt-6 max-w-xl text-base leading-relaxed sm:text-lg"
            style={{ color: theme.palette.textSecondary }}
          >
            Choose microphone, browser tab audio, a song file, or a built-in session. Drag the lyrics freely anywhere on the stage—themes shift automatically with energy and mood.
          </p>

          <div
            className="mt-10 flex flex-wrap items-center justify-center gap-3 cursor-auto"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onStartDemoTrack(DEMO_TRACKS[0])}
              className="inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0"
              style={{
                backgroundColor: theme.palette.accent,
                color: theme.isLight ? '#f8fafc' : '#0b0e16',
              }}
            >
              <Music className="h-4 w-4" aria-hidden="true" />
              Play Demo Session
            </button>
            <button
              type="button"
              onClick={onConnectMic}
              className="inline-flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium transition-opacity duration-150 hover:opacity-100 opacity-90 whitespace-nowrap shrink-0"
              style={{
                borderColor: theme.palette.border,
                color: theme.palette.textPrimary,
                backgroundColor: theme.palette.surface,
              }}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Microphone
            </button>
            <button
              type="button"
              onClick={onConnectSystem}
              className="inline-flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium transition-opacity duration-150 hover:opacity-100 opacity-90 whitespace-nowrap shrink-0"
              style={{
                borderColor: theme.palette.border,
                color: theme.palette.textPrimary,
                backgroundColor: theme.palette.surface,
              }}
            >
              <Monitor className="h-4 w-4" aria-hidden="true" />
              Tab / System Audio
            </button>
            <button
              type="button"
              onClick={onTriggerFilePicker}
              className="inline-flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium transition-opacity duration-150 hover:opacity-100 opacity-90 whitespace-nowrap shrink-0"
              style={{
                borderColor: theme.palette.border,
                color: theme.palette.textPrimary,
                backgroundColor: theme.palette.surface,
              }}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Open Audio File
            </button>
          </div>

          {errorMessage && (
            <p className="mt-5 text-sm font-medium text-rose-400" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      </section>
    );
  }

  // Adaptive frosted-glass caption bar mode (glassmorphism redesign, zero fake placeholders)
  if (captionMode === 'glass') {
    const activeLine =
      activeIndex >= 0 && lines[activeIndex] ? lines[activeIndex] : null;
    const nextLine =
      activeIndex >= 0 && lines[activeIndex + 1]
        ? lines[activeIndex + 1]
        : activeIndex === -1 && lines[0]
          ? lines[0]
          : null;
    const isLiveSpeech = Boolean(liveCaptionsActive && liveInterim);
    let primaryText = '';
    let isMutedText = false;

    if (isLiveSpeech) {
      primaryText = liveInterim;
    } else if (lyricsStatus === 'loading') {
      primaryText = 'Fetching synced lyrics...';
      isMutedText = true;
    } else if (lyricsStatus === 'not_found') {
      primaryText = 'No synced lyrics found for this track';
      isMutedText = true;
    } else if (activeLine?.text) {
      primaryText = activeLine.text;
    } else if (lines.length > 0) {
      primaryText = lines[0].text;
    } else {
      primaryText = 'No track synced yet — open Lyrics → YouTube';
      isMutedText = true;
    }

    const previewText = isLiveSpeech
      ? activeLine?.text ?? ''
      : !isMutedText && nextLine && nextLine.text !== primaryText
        ? nextLine.text
        : '';
    const offsetSec = syncOffsetMs / 1000;
    const offsetFormatted = `${offsetSec >= 0 ? '+' : ''}${offsetSec.toFixed(1)}s`;
    const glassAlignClass =
      textAlign === 'left'
        ? 'text-left items-start'
        : textAlign === 'right'
          ? 'text-right items-end'
          : 'text-center items-center';

    return (
      <section className="relative z-10 flex h-screen w-full flex-col items-center justify-end px-6 pb-28 pt-24">
        <div
          className={`group relative w-full max-w-2xl rounded-2xl border px-5 py-4 backdrop-blur-xl select-none touch-none ${
            isDraggingBlock ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={{
            transform: `translate3d(${stageOffset.x}px, ${stageOffset.y}px, 0) scale(${
              beatScale > 1.005 ? (1 + (beatScale - 1) * 0.35).toFixed(4) : '1'
            })`,
            transition: isDraggingBlock
              ? 'background-color 600ms ease, border-color 500ms ease'
              : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), background-color 600ms ease, border-color 500ms ease',
            backgroundColor: theme.isLight
              ? 'rgba(255, 255, 255, 0.72)'
              : 'rgba(15, 23, 42, 0.65)',
            borderColor: theme.isLight
              ? 'rgba(15, 23, 42, 0.14)'
              : 'rgba(255, 255, 255, 0.15)',
            boxShadow: theme.isLight
              ? '0 8px 32px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.8)'
              : '0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
          }}
          onPointerDown={handleBlockPointerDown}
          onPointerMove={handleBlockPointerMove}
          onPointerUp={handleBlockPointerEnd}
          onPointerCancel={handleBlockPointerEnd}
          onDoubleClick={onResetPositions}
          title="Drag anywhere · Double-click to center"
        >
          {/* Compact bar header with truncated track title and glass pill controls */}
          <div
            className="mb-2 flex items-center justify-between gap-3 text-[11px]"
            style={{ color: theme.isLight ? 'rgba(15,23,42,0.68)' : 'rgba(255,255,255,0.72)' }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <Move className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate font-medium">
                {trackTitle.trim() ? `${trackTitle} · ${theme.name}` : `Lyravibe · ${theme.name}`}
              </span>
            </div>
            <div
              className="flex shrink-0 items-center gap-1"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => onNudgeSyncOffset(-500)}
                className="rounded-full border px-2 py-0.5 font-semibold transition-colors"
                style={{
                  backgroundColor: theme.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)',
                  borderColor: theme.isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.10)',
                  color: theme.isLight ? '#0f172a' : 'rgba(255,255,255,0.92)',
                }}
                title="Show lyrics earlier (-0.5s)"
              >
                -0.5s
              </button>
              <span
                className="min-w-[42px] rounded-full border px-2 py-0.5 text-center font-[family-name:var(--font-mono)] tabular-nums"
                style={{
                  backgroundColor: theme.isLight ? 'rgba(15,23,42,0.05)' : 'rgba(255,255,255,0.06)',
                  borderColor: theme.isLight ? 'rgba(15,23,42,0.09)' : 'rgba(255,255,255,0.10)',
                  color: theme.isLight ? 'rgba(15,23,42,0.75)' : 'rgba(255,255,255,0.78)',
                }}
              >
                {offsetFormatted}
              </span>
              <button
                type="button"
                onClick={() => onNudgeSyncOffset(500)}
                className="rounded-full border px-2 py-0.5 font-semibold transition-colors"
                style={{
                  backgroundColor: theme.isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.10)',
                  borderColor: theme.isLight ? 'rgba(15,23,42,0.10)' : 'rgba(255,255,255,0.10)',
                  color: theme.isLight ? '#0f172a' : 'rgba(255,255,255,0.92)',
                }}
                title="Show lyrics later (+0.5s)"
              >
                +0.5s
              </button>
              {hasMoved && (
                <button
                  type="button"
                  onClick={onResetPositions}
                  className="ml-0.5 rounded-full p-1 hover:opacity-100 opacity-80"
                  style={{ color: theme.palette.accent }}
                  aria-label="Center glass caption bar"
                  title="Center bar"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className={`flex flex-col justify-center gap-1 overflow-hidden ${glassAlignClass}`}>
            <p
              key={`${activeIndex}-${primaryText}`}
              className={`${fontClass} caption-slide-in w-full text-balance leading-[1.24] tracking-[-0.02em] ${
                isMutedText
                  ? 'text-[clamp(1rem,1.8vw,1.2rem)] font-medium'
                  : 'text-[clamp(1.3rem,2.5vw,1.9rem)] font-semibold'
              }`}
              style={{
                color: isLiveSpeech
                  ? theme.palette.accent
                  : theme.isLight
                    ? isMutedText
                      ? 'rgba(15,23,42,0.62)'
                      : '#0f172a'
                    : isMutedText
                      ? 'rgba(255,255,255,0.72)'
                      : '#ffffff',
                textShadow: theme.isLight || isMutedText ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.38)',
              }}
            >
              {primaryText}
            </p>
            {previewText && (
              <p
                className="w-full truncate text-sm font-normal transition-opacity duration-300"
                style={{
                  color: theme.isLight ? 'rgba(15,23,42,0.50)' : 'rgba(255,255,255,0.50)',
                }}
              >
                {previewText}
              </p>
            )}
          </div>

          {errorMessage && (
            <p className="mt-2 text-center text-xs font-medium text-rose-400" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className={`relative z-10 flex h-screen w-full flex-col items-center px-6 transition-all duration-300 ${
        zenMode ? 'pt-14 pb-16' : 'pt-20 pb-28'
      }`}
    >
      {/* Subtle track caption above lyrics */}
      {!zenMode && (
        <div className="mb-3 flex flex-col items-center text-center shrink-0">
          <p
            className="text-sm font-medium tracking-wide truncate max-w-md"
            style={{ color: theme.palette.textPrimary }}
          >
            {trackTitle}
          </p>
          <div
            className="mt-0.5 flex flex-wrap items-center justify-center gap-x-2 text-xs"
            style={{ color: theme.palette.textMuted }}
          >
            <span>{trackArtist}</span>
            <span aria-hidden="true">·</span>
            <span>{theme.name}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Move className="h-3 w-3" aria-hidden="true" />
              {dragMode === 'freeform'
                ? 'Drag individual lines'
                : 'Drag lyrics anywhere'}
            </span>
            {sourceType === 'microphone' && liveCaptionsActive && (
              <>
                <span aria-hidden="true">·</span>
                <span>Live captions</span>
              </>
            )}
            {hasMoved && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetPositions}
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                  style={{ color: theme.palette.accent }}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Center
                </button>
              </>
            )}
          </div>
          {errorMessage && (
            <p className="mt-2 text-xs font-medium text-rose-400" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      )}

      {/* Draggable lyric canvas */}
      <div
        className={`relative flex w-full flex-1 flex-col ${
          dragMode === 'block'
            ? `max-w-5xl overflow-hidden ${
                isDraggingBlock
                  ? 'cursor-grabbing select-none touch-none'
                  : 'cursor-grab select-none touch-none'
              }`
            : 'overflow-visible select-none'
        }`}
        onPointerDown={handleBlockPointerDown}
        onPointerMove={handleBlockPointerMove}
        onPointerUp={handleBlockPointerEnd}
        onPointerCancel={handleBlockPointerEnd}
        onDoubleClick={() => {
          if (dragMode === 'block') onResetPositions();
        }}
        style={{
          transform:
            dragMode === 'block'
              ? `translate3d(${stageOffset.x}px, ${stageOffset.y}px, 0)`
              : undefined,
          transition: isDraggingBlock
            ? 'none'
            : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div
          className={`lyrics-scroll flex h-full w-full flex-col px-4 ${
            dragMode === 'freeform' ? 'overflow-visible justify-center py-8' : 'overflow-y-auto py-[18vh]'
          } ${alignItemsClass}`}
        >
          {lines.map((line, index) => {
            const distance = activeIndex === -1 ? 2 : Math.abs(index - activeIndex);
            const isCurrent = index === activeIndex;
            const opacity =
              dragMode === 'freeform'
                ? isCurrent
                  ? 1
                  : distance === 1
                    ? 0.56
                    : 0.32
                : isCurrent
                  ? 1
                  : distance === 1
                    ? 0.44
                    : distance === 2
                      ? 0.24
                      : 0.13;
            const lineOffset =
              dragMode === 'freeform' ? lineOffsets[line.id] ?? { x: 0, y: 0 } : { x: 0, y: 0 };
            const isThisLineDragging = draggingLineId === line.id;

            return (
              <button
                key={line.id}
                ref={isCurrent ? activeLineRef : null}
                type="button"
                onPointerDown={(e) => handleLinePointerDown(e, line.id)}
                onPointerMove={(e) => handleLinePointerMove(e, line.id)}
                onPointerUp={(e) => handleLinePointerEnd(e, line.id)}
                onPointerCancel={(e) => handleLinePointerEnd(e, line.id)}
                onClick={() => handleLineClick(line.timeMs)}
                onDoubleClick={(e) => {
                  if (dragMode === 'freeform') {
                    e.stopPropagation();
                    onLineOffsetChange(line.id, { x: 0, y: 0 });
                  }
                }}
                className={`${fontClass} motion-reactive my-2.5 max-w-3xl text-balance leading-[1.16] tracking-[-0.025em] focus-visible:outline-2 focus-visible:outline-offset-4 ${
                  dragMode === 'freeform'
                    ? isThisLineDragging
                      ? 'cursor-grabbing touch-none z-20'
                      : 'cursor-grab touch-none z-10'
                    : 'cursor-inherit'
                } ${
                  isCurrent
                    ? 'text-[clamp(2rem,4.6vw,4.15rem)] font-semibold'
                    : distance === 1
                      ? 'text-[clamp(1.45rem,3vw,2.6rem)] font-normal'
                      : 'text-[clamp(1.2rem,2.2vw,1.95rem)] font-normal'
                }`}
                style={{
                  color: isCurrent ? theme.palette.textPrimary : theme.palette.textSecondary,
                  opacity,
                  transform: `translate3d(${lineOffset.x}px, ${lineOffset.y}px, 0) scale(${
                    isCurrent ? beatScale.toFixed(4) : isThisLineDragging ? '1.03' : '0.985'
                  })`,
                  transition: isThisLineDragging
                    ? 'opacity 200ms ease, color 350ms ease'
                    : 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), opacity 400ms ease, color 350ms ease',
                  textShadow:
                    isCurrent && !theme.isLight
                      ? `0 8px 36px ${theme.palette.orbPrimary}`
                      : 'none',
                }}
              >
                {line.text}
              </button>
            );
          })}

          {/* Streaming interim speech line when mic live captions are active */}
          {liveCaptionsActive && liveInterim && (
            <p
              className={`${fontClass} mt-4 max-w-3xl text-balance text-[clamp(1.65rem,3.6vw,3.1rem)] font-semibold leading-[1.2] tracking-[-0.02em] opacity-85`}
              style={{ color: theme.palette.accent }}
            >
              {liveInterim}
            </p>
          )}

          {/* Helpful prompt when mic/system audio is live with no lines yet */}
          {isListening && lines.length === 0 && !liveInterim && (
            <div className="my-auto flex flex-col items-center text-center">
              <p
                className={`${fontClass} text-balance text-[clamp(2rem,4.4vw,3.75rem)] font-semibold leading-tight tracking-[-0.025em]`}
                style={{ color: theme.palette.textPrimary }}
              >
                {sourceType === 'microphone'
                  ? liveCaptionsActive
                    ? 'Listening for voice or lyrics...'
                    : 'Reactive to live microphone sound'
                  : 'Synced to incoming audio'}
              </p>
              <p
                className="mt-4 max-w-md text-sm"
                style={{ color: theme.palette.textMuted }}
              >
                Drag this text anywhere you like. Background colors and motion shift automatically with bass, warmth, and tempo.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

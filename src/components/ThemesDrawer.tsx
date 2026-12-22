import { X } from 'lucide-react';
import { VIBE_THEME_LIST } from '../engine/vibeThemes';
import type { VibeEngineConfig, VibeMetrics, VibeMoodId, VibeTheme } from '../engine/vibeTypes';
import type { LyricAlign, LyricDragMode } from './LyricStage';

interface ThemesDrawerProps {
  theme: VibeTheme;
  lockedMood: VibeMoodId | 'auto';
  config: VibeEngineConfig;
  showSpectrum: boolean;
  metrics: VibeMetrics;
  dragMode: LyricDragMode;
  textAlign: LyricAlign;
  onClose: () => void;
  onSelectMoodMode: (mode: VibeMoodId | 'auto') => void;
  onUpdateConfig: (patch: Partial<VibeEngineConfig>) => void;
  onToggleSpectrum: (show: boolean) => void;
  onChangeDragMode: (mode: LyricDragMode) => void;
  onChangeTextAlign: (align: LyricAlign) => void;
  onResetPositions: () => void;
}

export function ThemesDrawer({
  theme,
  lockedMood,
  config,
  showSpectrum,
  metrics,
  dragMode,
  textAlign,
  onClose,
  onSelectMoodMode,
  onUpdateConfig,
  onToggleSpectrum,
  onChangeDragMode,
  onChangeTextAlign,
  onResetPositions,
}: ThemesDrawerProps) {
  const sliderClass = `vibe-slider w-full ${theme.isLight ? 'light-slider' : ''}`;

  return (
    <aside
      aria-label="Themes and audio reactivity"
      className="fixed top-0 right-0 z-40 flex h-full w-full max-w-md flex-col border-l backdrop-blur-xl transition-colors duration-500"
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
          <h2 className="text-base font-semibold tracking-tight">Background Themes</h2>
          <p className="text-xs" style={{ color: theme.palette.textMuted }}>
            Auto-match sound energy or lock a visual palette
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close themes panel"
          className="rounded-lg p-2 opacity-75 hover:opacity-100"
          style={{ color: theme.palette.textPrimary }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-7 code-scroll">
        {/* Mode selector */}
        <div>
          <button
            type="button"
            onClick={() => onSelectMoodMode('auto')}
            className="flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors"
            style={{
              borderColor: lockedMood === 'auto' ? theme.palette.accent : theme.palette.border,
              backgroundColor:
                lockedMood === 'auto'
                  ? theme.isLight
                    ? 'rgba(40, 74, 99, 0.08)'
                    : 'rgba(255, 255, 255, 0.06)'
                  : 'transparent',
            }}
          >
            <div>
              <p className="text-sm font-semibold">Auto-Match Sound</p>
              <p className="text-xs" style={{ color: theme.palette.textMuted }}>
                Currently showing {theme.name}
              </p>
            </div>
            <span
              className="text-xs font-medium"
              style={{
                color: lockedMood === 'auto' ? theme.palette.accent : theme.palette.textMuted,
              }}
            >
              {lockedMood === 'auto' ? 'Active' : 'Enable'}
            </span>
          </button>

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {VIBE_THEME_LIST.map((preset) => {
              const selected = lockedMood === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectMoodMode(preset.id)}
                  className="overflow-hidden rounded-lg border text-left transition-transform active:scale-[0.98]"
                  style={{
                    borderColor: selected ? preset.palette.accent : theme.palette.border,
                  }}
                >
                  <div
                    className="h-14 w-full"
                    style={{
                      background: `radial-gradient(circle at 25% 30%, ${preset.palette.orbPrimary}, transparent 68%), radial-gradient(circle at 80% 75%, ${preset.palette.orbSecondary}, transparent 68%), ${preset.palette.base}`,
                    }}
                  />
                  <div className="px-3 py-2">
                    <p className="text-xs font-semibold">{preset.name}</p>
                    <p className="truncate text-[11px]" style={{ color: theme.palette.textMuted }}>
                      {preset.descriptor}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Engine tuning */}
        <div className="space-y-4 border-t pt-5" style={{ borderColor: theme.palette.border }}>
          <h3 className="text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
            Reactivity Tuning
          </h3>

          <label className="block">
            <div className="mb-1.5 flex justify-between text-xs">
              <span>Audio Sensitivity</span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums" style={{ color: theme.palette.textMuted }}>
                {config.sensitivity.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min="0.5"
              max="2.2"
              step="0.05"
              value={config.sensitivity}
              onChange={(e) => onUpdateConfig({ sensitivity: parseFloat(e.target.value) })}
              className={sliderClass}
            />
          </label>

          <label className="block">
            <div className="mb-1.5 flex justify-between text-xs">
              <span>Theme Transition Hold</span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums" style={{ color: theme.palette.textMuted }}>
                {(config.themeHoldMs / 1000).toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min="1200"
              max="8000"
              step="400"
              value={config.themeHoldMs}
              onChange={(e) => onUpdateConfig({ themeHoldMs: parseInt(e.target.value, 10) })}
              className={sliderClass}
            />
          </label>

          <label className="block">
            <div className="mb-1.5 flex justify-between text-xs">
              <span>Motion Smoothing</span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums" style={{ color: theme.palette.textMuted }}>
                {Math.round(config.smoothing * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.4"
              max="0.92"
              step="0.02"
              value={config.smoothing}
              onChange={(e) => onUpdateConfig({ smoothing: parseFloat(e.target.value) })}
              className={sliderClass}
            />
          </label>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs">Match Lyric Mood Keywords</span>
            <button
              type="button"
              onClick={() => onUpdateConfig({ lyricMoodInfluence: !config.lyricMoodInfluence })}
              className="rounded-md border px-3 py-1 text-xs font-medium"
              style={{
                borderColor: config.lyricMoodInfluence ? theme.palette.accent : theme.palette.border,
                color: config.lyricMoodInfluence ? theme.palette.accent : theme.palette.textSecondary,
              }}
            >
              {config.lyricMoodInfluence ? 'On' : 'Off'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs">Show Horizon Spectrum</span>
            <button
              type="button"
              onClick={() => onToggleSpectrum(!showSpectrum)}
              className="rounded-md border px-3 py-1 text-xs font-medium"
              style={{
                borderColor: showSpectrum ? theme.palette.accent : theme.palette.border,
                color: showSpectrum ? theme.palette.accent : theme.palette.textSecondary,
              }}
            >
              {showSpectrum ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        {/* Lyric drag & layout controls */}
        <div className="space-y-4 border-t pt-5" style={{ borderColor: theme.palette.border }}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
              Lyrics Placement
            </h3>
            <button
              type="button"
              onClick={onResetPositions}
              className="text-xs font-medium hover:underline"
              style={{ color: theme.palette.accent }}
            >
              Reset Position
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs">Drag Mode</span>
            <div className="flex items-center gap-1 rounded-lg border p-0.5" style={{ borderColor: theme.palette.border }}>
              {(['block', 'freeform'] as const).map((mode) => {
                const active = dragMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeDragMode(mode)}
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
                    {mode === 'block' ? 'Whole Block' : 'Each Line'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs">Alignment</span>
            <div className="flex items-center gap-1 rounded-lg border p-0.5" style={{ borderColor: theme.palette.border }}>
              {(['left', 'center', 'right'] as const).map((align) => {
                const active = textAlign === align;
                return (
                  <button
                    key={align}
                    type="button"
                    onClick={() => onChangeTextAlign(align)}
                    className="rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? theme.palette.accent : 'transparent',
                      color: active
                        ? theme.isLight
                          ? '#f8fafc'
                          : '#090c14'
                        : theme.palette.textSecondary,
                    }}
                  >
                    {align}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-[11px] leading-relaxed" style={{ color: theme.palette.textMuted }}>
            Drag lyrics directly on the stage to place them anywhere. Double-click to snap back to center.
          </p>
        </div>

        {/* Live band readouts */}
        <div className="space-y-3 border-t pt-5" style={{ borderColor: theme.palette.border }}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold" style={{ color: theme.palette.textMuted }}>
              Audio Response
            </h3>
            <span className="font-[family-name:var(--font-mono)] text-xs tabular-nums" style={{ color: theme.palette.textMuted }}>
              {metrics.bpm > 0 ? `${metrics.bpm} BPM` : 'No tempo yet'}
            </span>
          </div>

          {[
            { label: 'Bass', value: metrics.bass },
            { label: 'Midrange', value: metrics.mid },
            { label: 'Treble', value: metrics.treble },
            { label: 'Brightness', value: metrics.brightness },
          ].map((band) => (
            <div key={band.label} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span style={{ color: theme.palette.textSecondary }}>{band.label}</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums" style={{ color: theme.palette.textMuted }}>
                  {Math.round(band.value * 100)}%
                </span>
              </div>
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{
                  backgroundColor: theme.isLight ? 'rgba(15,23,42,0.1)' : 'rgba(255,255,255,0.1)',
                }}
              >
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${Math.min(100, Math.round(band.value * 100))}%`,
                    backgroundColor: theme.palette.accent,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}

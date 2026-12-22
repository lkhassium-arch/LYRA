import { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { buildExportArtifacts, type ExportArtifactId } from '../engine/codeExports';
import type { VibeEngineConfig, VibeMoodId, VibeTheme } from '../engine/vibeTypes';

interface CodeExportDrawerProps {
  theme: VibeTheme;
  config: VibeEngineConfig;
  lockedMood: VibeMoodId | 'auto';
  onClose: () => void;
}

export function CodeExportDrawer({
  theme,
  config,
  lockedMood,
  onClose,
}: CodeExportDrawerProps) {
  const artifacts = useMemo(
    () => buildExportArtifacts(config, lockedMood),
    [config, lockedMood]
  );
  const [activeId, setActiveId] = useState<ExportArtifactId>('standalone-html');
  const [copiedId, setCopiedId] = useState<ExportArtifactId | null>(null);

  const active = artifacts.find((a) => a.id === activeId) ?? artifacts[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(active.code);
      setCopiedId(active.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = active.code;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedId(active.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([active.code], { type: active.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = active.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAll = () => {
    artifacts.forEach((artifact, idx) => {
      window.setTimeout(() => {
        const blob = new Blob([artifact.code], { type: artifact.mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = artifact.filename;
        a.click();
        URL.revokeObjectURL(url);
      }, idx * 180);
    });
  };

  return (
    <aside
      aria-label="Export reusable code"
      className="fixed top-0 right-0 z-40 flex h-full w-full max-w-2xl flex-col border-l backdrop-blur-xl transition-colors duration-500"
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
          <h2 className="text-base font-semibold tracking-tight">Reusable Files & Code</h2>
          <p className="text-xs" style={{ color: theme.palette.textMuted }}>
            Copy or download clean source files for any web or app project
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close code export panel"
          className="rounded-lg p-2 opacity-75 hover:opacity-100"
          style={{ color: theme.palette.textPrimary }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Artifact tabs */}
      <div
        className="flex flex-wrap items-center gap-1 border-b px-6 py-2.5"
        style={{ borderColor: theme.palette.border }}
      >
        {artifacts.map((item) => {
          const isActive = item.id === active.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              className="rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              style={{
                backgroundColor: isActive ? theme.palette.accent : 'transparent',
                color: isActive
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

      <div className="flex items-center justify-between gap-4 border-b px-6 py-3" style={{ borderColor: theme.palette.border }}>
        <div className="min-w-0">
          <p className="font-[family-name:var(--font-mono)] text-xs font-medium truncate">
            {active.filename}
          </p>
          <p className="text-xs truncate" style={{ color: theme.palette.textMuted }}>
            {active.summary}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
            style={{
              borderColor: theme.palette.border,
              color: theme.palette.textPrimary,
            }}
          >
            {copiedId === active.id ? (
              <>
                <Check className="h-3.5 w-3.5" style={{ color: theme.palette.accent }} />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.palette.accent,
              color: theme.isLight ? '#f8fafc' : '#090c14',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Download
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6 code-scroll" style={{ backgroundColor: theme.isLight ? 'rgba(19,25,34,0.04)' : 'rgba(0,0,0,0.28)' }}>
        <pre className="font-[family-name:var(--font-mono)] text-xs leading-relaxed whitespace-pre">
          <code>{active.code}</code>
        </pre>
      </div>

      <div
        className="flex items-center justify-between gap-4 border-t px-6 py-3.5"
        style={{ borderColor: theme.palette.border }}
      >
        <p className="text-xs" style={{ color: theme.palette.textMuted }}>
          Includes live settings: sensitivity {config.sensitivity.toFixed(2)}x · hold {(config.themeHoldMs / 1000).toFixed(1)}s
        </p>
        <button
          type="button"
          onClick={handleDownloadAll}
          className="text-xs font-medium hover:underline whitespace-nowrap shrink-0"
          style={{ color: theme.palette.accent }}
        >
          Download all {artifacts.length} files
        </button>
      </div>
    </aside>
  );
}

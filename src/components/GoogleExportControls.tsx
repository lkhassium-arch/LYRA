import { useState } from 'react';
import { ExternalLink, FileText, HardDrive, Loader2 } from 'lucide-react';
import {
  clearCachedDriveToken,
  exportTextFileToGoogleDrive,
  exportToGoogleDocs,
  WorkspaceApiError,
  type DriveExportResult,
} from '../engine/googleWorkspace';
import type { VibeTheme } from '../engine/vibeTypes';

export interface WorkspaceExportPayload {
  docTitle: string;
  safeHtml: string;
  driveFilename: string;
  driveContent: string;
  driveMimeType?: string;
}

interface GoogleExportControlsProps {
  theme: VibeTheme;
  driveUserEmail: string | null;
  driveToken: string | null;
  isSigningIn: boolean;
  onSignIn: () => Promise<string | null>;
  onSignOut: () => Promise<void>;
  onAuthExpired: () => void;
  getPayload: () => WorkspaceExportPayload;
  compact?: boolean;
}

export function GoogleExportControls({
  theme,
  driveUserEmail,
  driveToken,
  isSigningIn,
  onSignIn,
  onSignOut,
  onAuthExpired,
  getPayload,
  compact = false,
}: GoogleExportControlsProps) {
  const [busyTarget, setBusyTarget] = useState<'docs' | 'drive' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<DriveExportResult | null>(null);

  const runExport = async (target: 'docs' | 'drive') => {
    setErrorMsg(null);
    setLastExport(null);

    let token = driveToken;
    if (!token) {
      token = await onSignIn();
      if (!token) return;
    }

    const payload = getPayload();
    if (!payload.driveContent.trim()) {
      setErrorMsg('Add text or generate notes before exporting.');
      return;
    }

    setBusyTarget(target);
    try {
      const result =
        target === 'docs'
          ? await exportToGoogleDocs(token, payload.docTitle, payload.safeHtml)
          : await exportTextFileToGoogleDrive(
              token,
              payload.driveFilename,
              payload.driveContent,
              payload.driveMimeType ?? 'text/plain'
            );
      setLastExport(result);
    } catch (err) {
      if (err instanceof WorkspaceApiError && err.status === 401) {
        clearCachedDriveToken();
        onAuthExpired();
      }
      setErrorMsg(err instanceof Error ? err.message : 'Export failed. Please try again.');
    } finally {
      setBusyTarget(null);
    }
  };

  return (
    <div
      className={`border-t ${compact ? 'pt-3 mt-3' : 'pt-4'} space-y-2.5`}
      style={{ borderColor: theme.palette.border }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium" style={{ color: theme.palette.textMuted }}>
          {driveUserEmail
            ? `Google Drive · ${driveUserEmail}`
            : 'Export to Google Docs or Drive'}
        </span>
        {driveUserEmail && (
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="text-xs hover:underline"
            style={{ color: theme.palette.textMuted }}
          >
            Sign out
          </button>
        )}
      </div>

      {!driveToken ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isSigningIn}
            onClick={() => void onSignIn()}
            className="inline-flex h-10 items-center gap-2.5 rounded-md border bg-white px-3.5 text-xs font-medium text-[#1f1f1f] transition-colors hover:bg-[#f7f8fa] disabled:opacity-60 whitespace-nowrap shrink-0"
            style={{ borderColor: '#747775' }}
          >
            {isSigningIn ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#4285F4]" aria-hidden="true" />
            ) : (
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
            )}
            <span>Sign in with Google</span>
          </button>
          <span className="text-[11px]" style={{ color: theme.palette.textMuted }}>
            Creates new Docs & Drive files with your permission.
          </span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyTarget !== null}
            onClick={() => void runExport('docs')}
            className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-55 whitespace-nowrap shrink-0"
            style={{
              backgroundColor: theme.palette.accent,
              color: theme.isLight ? '#f8fafc' : '#090c14',
            }}
          >
            {busyTarget === 'docs' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Export to Google Docs
          </button>
          <button
            type="button"
            disabled={busyTarget !== null}
            onClick={() => void runExport('drive')}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium disabled:opacity-55 whitespace-nowrap shrink-0"
            style={{
              borderColor: theme.palette.border,
              color: theme.palette.textPrimary,
            }}
          >
            {busyTarget === 'drive' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Save to Drive
          </button>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs font-medium text-rose-400" role="alert">
          {errorMsg}
        </p>
      )}

      {lastExport && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ color: theme.palette.textSecondary }}
        >
          <span className="truncate">Saved "{lastExport.name}"</span>
          <a
            href={lastExport.webViewLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium hover:underline whitespace-nowrap shrink-0"
            style={{ color: theme.palette.accent }}
          >
            Open in Google
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}

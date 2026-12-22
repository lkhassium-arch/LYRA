/**
 * Google Drive & Google Docs Exporter (Client-Side OAuth via Firebase Auth)
 * Uses least-privilege `drive.file` scope and keeps the access token strictly in memory.
 */

import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { NoteAnalysis } from './notesTypes';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// Strictly in-memory token storage (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export interface DriveExportResult {
  id: string;
  name: string;
  webViewLink: string;
}

export class WorkspaceApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function initWorkspaceAuth(
  onAuthSuccess: (user: User, token: string) => void,
  onAuthCleared: () => void
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthCleared();
    }
  });
}

export async function googleSignInForDrive(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive permission token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedDriveToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOutFromDrive(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

function sanitizeSafeUrl(url: string | undefined, fallbackId: string): string {
  if (typeof url === 'string' && /^https:\/\/(docs|drive)\.google\.com\//i.test(url)) {
    return url;
  }
  return `https://drive.google.com/file/d/${encodeURIComponent(fallbackId)}/view`;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToSafeHtml(title: string, content: string): string {
  const paragraphs = content
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br/>')}</p>`)
    .join('\n');
  return `<!doctype html><html><body><h1>${escapeHtml(title)}</h1>${paragraphs}</body></html>`;
}

export function formatAnalysisAsSafeHtml(
  title: string,
  rawTranscript: string,
  analysis: NoteAnalysis
): string {
  const parts: string[] = [
    `<!doctype html><html><body>`,
    `<h1>${escapeHtml(analysis.title || title)}</h1>`,
    `<p><strong>Mode:</strong> ${escapeHtml(analysis.mode)} &middot; <strong>Tone:</strong> ${escapeHtml(analysis.sentiment)}</p>`,
    `<h2>Overview</h2>`,
    `<p>${escapeHtml(analysis.overview)}</p>`,
  ];

  if (analysis.highlights.length > 0) {
    parts.push(`<h2>Key Takeaways</h2><ul>`);
    for (const h of analysis.highlights) {
      parts.push(`<li>${escapeHtml(h)}</li>`);
    }
    parts.push(`</ul>`);
  }

  for (const section of analysis.sections) {
    parts.push(`<h2>${escapeHtml(section.heading)}</h2><ul>`);
    for (const b of section.bullets) {
      parts.push(`<li>${escapeHtml(b)}</li>`);
    }
    parts.push(`</ul>`);
  }

  if (analysis.actionItems.length > 0) {
    parts.push(`<h2>Action Items</h2><ul>`);
    for (const item of analysis.actionItems) {
      parts.push(
        `<li>${escapeHtml(item.task)} <em>(Owner: ${escapeHtml(item.owner)} &middot; Due: ${escapeHtml(item.due)})</em></li>`
      );
    }
    parts.push(`</ul>`);
  }

  if (analysis.questions.length > 0) {
    parts.push(`<h2>Open / Review Questions</h2><ul>`);
    for (const q of analysis.questions) {
      parts.push(`<li>${escapeHtml(q)}</li>`);
    }
    parts.push(`</ul>`);
  }

  if (rawTranscript.trim()) {
    parts.push(`<hr/><h2>Raw Transcript</h2>`);
    parts.push(
      rawTranscript
        .split(/\r?\n\r?\n/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br/>')}</p>`)
        .join('\n')
    );
  }

  parts.push(`</body></html>`);
  return parts.join('\n');
}

async function uploadMultipartToDrive(
  accessToken: string,
  metadata: { name: string; mimeType?: string },
  bodyContent: string,
  contentMimeType: string
): Promise<DriveExportResult> {
  const boundary = `lyravibe_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${contentMimeType}; charset=UTF-8`,
    '',
    bodyContent,
    `--${boundary}--`,
    '',
  ].join('\r\n');

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new WorkspaceApiError(401, 'Your Google session expired. Please sign in again to export.');
  }

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new WorkspaceApiError(
      res.status,
      errPayload.error?.message || `Google Drive upload failed (HTTP ${res.status}).`
    );
  }

  const data = (await res.json()) as { id?: string; name?: string; webViewLink?: string };
  if (!data.id) {
    throw new WorkspaceApiError(500, 'Google Drive did not return a file reference.');
  }

  return {
    id: data.id,
    name: data.name || metadata.name,
    webViewLink: sanitizeSafeUrl(data.webViewLink, data.id),
  };
}

/**
 * Creates a brand-new native Google Doc in the user's Google Drive.
 * Converts clean HTML directly into formatted Docs headings, lists, and paragraphs.
 */
export async function exportToGoogleDocs(
  accessToken: string,
  title: string,
  safeHtmlContent: string
): Promise<DriveExportResult> {
  return uploadMultipartToDrive(
    accessToken,
    {
      name: title.trim() || 'Lyravibe Export',
      mimeType: 'application/vnd.google-apps.document',
    },
    safeHtmlContent,
    'text/html'
  );
}

/**
 * Saves a brand-new text, markdown, or .lrc file directly into the user's Google Drive.
 */
export async function exportTextFileToGoogleDrive(
  accessToken: string,
  filename: string,
  content: string,
  mimeType = 'text/plain'
): Promise<DriveExportResult> {
  return uploadMultipartToDrive(
    accessToken,
    {
      name: filename.trim() || 'lyravibe-export.txt',
      mimeType,
    },
    content,
    mimeType
  );
}

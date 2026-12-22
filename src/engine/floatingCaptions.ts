/**
 * Floating Chrome Glass Lyrics Bar (Document Picture-in-Picture API)
 * Opens a real always-on-top, freely draggable floating mini-window in Chrome
 * that hovers above YouTube, Google Meet, or any other tab/window.
 * Uses strictly safe DOM APIs (createElement + textContent; zero innerHTML).
 */

import type { VibeTheme } from './vibeTypes';

export interface FloatingCaptionState {
  currentLine: string;
  nextLine: string;
  trackTitle: string;
  theme: VibeTheme;
  isPlaying: boolean;
  offsetMs: number;
}

export interface FloatingCaptionCallbacks {
  onTogglePlay: () => void;
  onNudgeOffset: (deltaMs: number) => void;
  onClose: () => void;
}

interface DocumentPiPApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

function getDocumentPiP(): DocumentPiPApi | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { documentPictureInPicture?: DocumentPiPApi };
  return w.documentPictureInPicture ?? null;
}

export function isFloatingCaptionsSupported(): boolean {
  return getDocumentPiP() !== null;
}

export class FloatingGlassCaptions {
  private pipWindow: Window | null = null;
  private cardEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private currentEl: HTMLDivElement | null = null;
  private nextEl: HTMLDivElement | null = null;
  private offsetEl: HTMLSpanElement | null = null;
  private playBtnEl: HTMLButtonElement | null = null;
  private lastLineText = '';

  public isOpen(): boolean {
    return this.pipWindow !== null && !this.pipWindow.closed;
  }

  public async open(
    initialState: FloatingCaptionState,
    callbacks: FloatingCaptionCallbacks
  ): Promise<boolean> {
    const api = getDocumentPiP();
    if (!api) return false;

    this.close();

    const win = await api.requestWindow({ width: 580, height: 156 });
    this.pipWindow = win;

    const doc = win.document;
    doc.title = 'Lyravibe — Floating Glass Captions';

    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        background: transparent;
      }
      .shell {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 14px 20px 12px;
        backdrop-filter: blur(26px) saturate(150%);
        -webkit-backdrop-filter: blur(26px) saturate(150%);
        border: 1px solid rgba(255, 255, 255, 0.16);
        transition: background 650ms ease, color 450ms ease, border-color 450ms ease;
      }
      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 11px;
        letter-spacing: 0.01em;
        opacity: 0.72;
      }
      .title {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 500;
      }
      .controls {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }
      .ctrl-btn {
        background: rgba(255, 255, 255, 0.1);
        color: inherit;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 6px;
        padding: 2px 7px;
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
        transition: background 140ms ease;
      }
      .ctrl-btn:hover { background: rgba(255, 255, 255, 0.22); }
      .offset {
        font-family: ui-monospace, SFMono-Regular, monospace;
        font-size: 10px;
        min-width: 34px;
        text-align: center;
        opacity: 0.85;
      }
      .lyrics {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 5px;
        text-align: center;
        overflow: hidden;
      }
      .current {
        font-size: clamp(17px, 3.6vw, 24px);
        font-weight: 650;
        line-height: 1.2;
        letter-spacing: -0.02em;
        transition: opacity 280ms ease, transform 320ms cubic-bezier(0.16, 1, 0.3, 1);
        will-change: transform, opacity;
      }
      .current.entering {
        opacity: 0;
        transform: translateY(8px);
      }
      .next {
        font-size: clamp(12px, 2.2vw, 14px);
        font-weight: 450;
        line-height: 1.25;
        opacity: 0.56;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: opacity 280ms ease;
      }
    `;
    doc.head.appendChild(style);

    const shell = doc.createElement('div');
    shell.className = 'shell';

    const topbar = doc.createElement('div');
    topbar.className = 'topbar';

    const title = doc.createElement('div');
    title.className = 'title';

    const controls = doc.createElement('div');
    controls.className = 'controls';

    const minusBtn = doc.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'ctrl-btn';
    minusBtn.textContent = '-0.5s';
    minusBtn.title = 'Show lyrics earlier';
    minusBtn.addEventListener('click', () => callbacks.onNudgeOffset(-500));

    const offsetLabel = doc.createElement('span');
    offsetLabel.className = 'offset';

    const plusBtn = doc.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'ctrl-btn';
    plusBtn.textContent = '+0.5s';
    plusBtn.title = 'Show lyrics later';
    plusBtn.addEventListener('click', () => callbacks.onNudgeOffset(500));

    const playBtn = doc.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'ctrl-btn';
    playBtn.addEventListener('click', () => callbacks.onTogglePlay());

    controls.append(minusBtn, offsetLabel, plusBtn, playBtn);
    topbar.append(title, controls);

    const lyrics = doc.createElement('div');
    lyrics.className = 'lyrics';

    const current = doc.createElement('div');
    current.className = 'current';

    const next = doc.createElement('div');
    next.className = 'next';

    lyrics.append(current, next);
    shell.append(topbar, lyrics);
    doc.body.appendChild(shell);

    this.cardEl = shell;
    this.titleEl = title;
    this.currentEl = current;
    this.nextEl = next;
    this.offsetEl = offsetLabel;
    this.playBtnEl = playBtn;
    this.lastLineText = '';

    win.addEventListener('pagehide', () => {
      this.pipWindow = null;
      this.cardEl = null;
      this.titleEl = null;
      this.currentEl = null;
      this.nextEl = null;
      this.offsetEl = null;
      this.playBtnEl = null;
      callbacks.onClose();
    });

    this.update(initialState);
    return true;
  }

  public update(state: FloatingCaptionState): void {
    if (!this.isOpen() || !this.cardEl || !this.currentEl || !this.nextEl || !this.titleEl) {
      return;
    }

    const { theme } = state;
    this.cardEl.style.background = theme.isLight
      ? `linear-gradient(135deg, rgba(246, 247, 244, 0.84), ${theme.palette.orbPrimary}cc)`
      : `linear-gradient(135deg, ${theme.palette.base}d8, ${theme.palette.orbPrimary}b8)`;
    this.cardEl.style.color = theme.palette.textPrimary;
    this.cardEl.style.borderColor = theme.palette.border;

    this.titleEl.textContent = `${state.trackTitle || 'Lyravibe'} · ${theme.name}`;
    if (this.offsetEl) {
      const sec = state.offsetMs / 1000;
      this.offsetEl.textContent = `${sec >= 0 ? '+' : ''}${sec.toFixed(1)}s`;
    }
    if (this.playBtnEl) {
      this.playBtnEl.textContent = state.isPlaying ? 'Pause' : 'Play';
    }

    const nextDisplay = state.currentLine || 'Waiting for lyrics or sound...';
    if (nextDisplay !== this.lastLineText) {
      this.lastLineText = nextDisplay;
      this.currentEl.classList.add('entering');
      this.currentEl.textContent = nextDisplay;
      const el = this.currentEl;
      this.pipWindow?.requestAnimationFrame(() => {
        this.pipWindow?.requestAnimationFrame(() => {
          el.classList.remove('entering');
        });
      });
    }

    this.nextEl.textContent = state.nextLine ? `Next: ${state.nextLine}` : '';
  }

  public close(): void {
    if (this.pipWindow && !this.pipWindow.closed) {
      try {
        this.pipWindow.close();
      } catch {
        // Already closed
      }
    }
    this.pipWindow = null;
    this.cardEl = null;
    this.titleEl = null;
    this.currentEl = null;
    this.nextEl = null;
    this.offsetEl = null;
    this.playBtnEl = null;
    this.lastLineText = '';
  }
}

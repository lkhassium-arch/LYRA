/**
 * Floating Chrome Glass Lyrics Overlay (Document Picture-in-Picture API)
 * Frosted glassmorphism always-on-top mini-window with luminous border,
 * translucent glass pill controls, inline YouTube/song sync search,
 * live active + faded upcoming lyrics, and zero placeholder data.
 * Strictly uses safe DOM APIs (createElement + textContent; zero innerHTML).
 */

import type { VibeTheme } from './vibeTypes';

export type FloatingLyricsStatus = 'idle' | 'loading' | 'found' | 'not_found';

export interface FloatingCaptionState {
  currentLine: string;
  nextLine: string;
  trackTitle: string;
  theme: VibeTheme;
  isPlaying: boolean;
  offsetMs: number;
  status: FloatingLyricsStatus;
  extensionConnected: boolean;
}

export interface FloatingCaptionCallbacks {
  onTogglePlay: () => void;
  onNudgeOffset: (deltaMs: number) => void;
  onLookupQuery: (queryOrUrl: string) => void;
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
  private rootEl: HTMLDivElement | null = null;
  private cardEl: HTMLDivElement | null = null;
  private titleEl: HTMLDivElement | null = null;
  private currentEl: HTMLDivElement | null = null;
  private nextEl: HTMLDivElement | null = null;
  private offsetEl: HTMLSpanElement | null = null;
  private playBtnEl: HTMLButtonElement | null = null;
  private searchFormEl: HTMLFormElement | null = null;
  private searchInputEl: HTMLInputElement | null = null;
  private lastLineText = '';
  private searchOpen = false;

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

    const win = await api.requestWindow({ width: 600, height: 152 });
    this.pipWindow = win;

    const doc = win.document;
    doc.title = 'Lyravibe — Glass Captions';

    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
        background: #0b1120;
        color: #ffffff;
        -webkit-font-smoothing: antialiased;
      }
      .backdrop {
        width: 100%;
        height: 100%;
        padding: 8px;
        display: flex;
        align-items: stretch;
        justify-content: stretch;
        background: radial-gradient(circle at 20% 0%, rgba(99, 102, 241, 0.28), transparent 60%),
                    radial-gradient(circle at 85% 100%, rgba(56, 189, 248, 0.22), transparent 60%),
                    #090e1c;
        transition: background 650ms ease;
      }
      .shell {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 8px;
        padding: 14px 20px;
        border-radius: 16px;
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(20px) saturate(160%);
        -webkit-backdrop-filter: blur(20px) saturate(160%);
        border: 1px solid rgba(255, 255, 255, 0.15);
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14);
        transition: background 600ms ease, color 400ms ease, border-color 400ms ease;
      }
      .topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-width: 0;
        flex-shrink: 0;
      }
      .title {
        flex: 1;
        min-width: 0;
        font-size: 11px;
        font-weight: 500;
        letter-spacing: 0.01em;
        color: rgba(255, 255, 255, 0.72);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .controls {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
      }
      .pill {
        background: rgba(255, 255, 255, 0.10);
        color: rgba(255, 255, 255, 0.92);
        border: 1px solid rgba(255, 255, 255, 0.10);
        border-radius: 9999px;
        padding: 3px 9px;
        font-size: 10.5px;
        font-weight: 600;
        line-height: 1.25;
        cursor: pointer;
        white-space: nowrap;
        backdrop-filter: blur(8px);
        transition: background 150ms ease, border-color 150ms ease, transform 120ms ease;
      }
      .pill:hover {
        background: rgba(255, 255, 255, 0.20);
        border-color: rgba(255, 255, 255, 0.22);
      }
      .pill:active {
        transform: scale(0.96);
      }
      .pill-offset {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-variant-numeric: tabular-nums;
        padding: 3px 8px;
        min-width: 44px;
        text-align: center;
        cursor: default;
        color: rgba(255, 255, 255, 0.78);
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.10);
        border-radius: 9999px;
        font-size: 10.5px;
        font-weight: 500;
        line-height: 1.25;
      }
      .pill-play {
        background: rgba(255, 255, 255, 0.18);
        border-color: rgba(255, 255, 255, 0.20);
        color: #ffffff;
        padding: 3px 11px;
      }
      .pill-play:hover {
        background: rgba(255, 255, 255, 0.28);
      }
      .search-row {
        display: none;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .search-row.open {
        display: flex;
      }
      .search-input {
        flex: 1;
        min-width: 0;
        padding: 5px 12px;
        border-radius: 9999px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(255, 255, 255, 0.08);
        color: #ffffff;
        font-size: 11.5px;
        outline: none;
      }
      .search-input::placeholder {
        color: rgba(255, 255, 255, 0.45);
      }
      .search-input:focus {
        border-color: rgba(255, 255, 255, 0.36);
        background: rgba(255, 255, 255, 0.12);
      }
      .lyrics {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 4px;
        text-align: center;
        overflow: hidden;
      }
      .current {
        width: 100%;
        font-size: clamp(16px, 3.2vw, 22px);
        font-weight: 650;
        line-height: 1.24;
        letter-spacing: -0.02em;
        color: #ffffff;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.38);
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        transition: opacity 260ms ease, transform 300ms cubic-bezier(0.16, 1, 0.3, 1);
        will-change: transform, opacity;
      }
      .current.muted {
        font-size: clamp(13px, 2.4vw, 15.5px);
        font-weight: 500;
        color: rgba(255, 255, 255, 0.72);
      }
      .current.entering {
        opacity: 0;
        transform: translate3d(0, 7px, 0);
      }
      .next {
        width: 100%;
        font-size: clamp(12px, 2vw, 13.5px);
        font-weight: 450;
        line-height: 1.2;
        color: rgba(255, 255, 255, 0.50);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: opacity 240ms ease;
      }
      .next.hidden {
        display: none;
      }
      /* Light theme adaptation (Dawn Mist) */
      .light .backdrop {
        background: radial-gradient(circle at 20% 0%, rgba(125, 211, 252, 0.32), transparent 60%),
                    #e8ecf1;
      }
      .light .shell {
        background: rgba(255, 255, 255, 0.72);
        border-color: rgba(15, 23, 42, 0.14);
        box-shadow: 0 8px 32px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.8);
      }
      .light .title { color: rgba(15, 23, 42, 0.68); }
      .light .current { color: #0f172a; text-shadow: none; }
      .light .current.muted { color: rgba(15, 23, 42, 0.62); }
      .light .next { color: rgba(15, 23, 42, 0.48); }
      .light .pill {
        background: rgba(15, 23, 42, 0.08);
        border-color: rgba(15, 23, 42, 0.10);
        color: #0f172a;
      }
      .light .pill:hover { background: rgba(15, 23, 42, 0.15); }
      .light .pill-offset {
        background: rgba(15, 23, 42, 0.05);
        border-color: rgba(15, 23, 42, 0.09);
        color: rgba(15, 23, 42, 0.74);
      }
      .light .pill-play {
        background: rgba(15, 23, 42, 0.14);
        border-color: rgba(15, 23, 42, 0.18);
      }
      .light .search-input {
        background: rgba(15, 23, 42, 0.06);
        border-color: rgba(15, 23, 42, 0.16);
        color: #0f172a;
      }
      .light .search-input::placeholder { color: rgba(15, 23, 42, 0.45); }
    `;
    doc.head.appendChild(style);

    const backdrop = doc.createElement('div');
    backdrop.className = 'backdrop';

    const shell = doc.createElement('div');
    shell.className = 'shell';

    const topbar = doc.createElement('div');
    topbar.className = 'topbar';

    const title = doc.createElement('div');
    title.className = 'title';

    const controls = doc.createElement('div');
    controls.className = 'controls';

    const findBtn = doc.createElement('button');
    findBtn.type = 'button';
    findBtn.className = 'pill';
    findBtn.textContent = 'Sync';
    findBtn.title = 'Paste a YouTube link or search song title';

    const minusBtn = doc.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'pill';
    minusBtn.textContent = '-0.5s';
    minusBtn.title = 'Show lyrics earlier';
    minusBtn.addEventListener('click', () => callbacks.onNudgeOffset(-500));

    const offsetLabel = doc.createElement('span');
    offsetLabel.className = 'pill-offset';

    const plusBtn = doc.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'pill';
    plusBtn.textContent = '+0.5s';
    plusBtn.title = 'Show lyrics later';
    plusBtn.addEventListener('click', () => callbacks.onNudgeOffset(500));

    const playBtn = doc.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'pill pill-play';
    playBtn.addEventListener('click', () => callbacks.onTogglePlay());

    controls.append(findBtn, minusBtn, offsetLabel, plusBtn, playBtn);
    topbar.append(title, controls);

    const searchForm = doc.createElement('form');
    searchForm.className = 'search-row';
    const searchInput = doc.createElement('input');
    searchInput.type = 'text';
    searchInput.className = 'search-input';
    searchInput.placeholder = 'Paste YouTube link or type Artist - Song...';
    const goBtn = doc.createElement('button');
    goBtn.type = 'submit';
    goBtn.className = 'pill pill-play';
    goBtn.textContent = 'Load';
    searchForm.append(searchInput, goBtn);

    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      callbacks.onLookupQuery(q);
      searchInput.value = '';
      this.searchOpen = false;
      searchForm.classList.remove('open');
    });

    findBtn.addEventListener('click', () => {
      this.searchOpen = !this.searchOpen;
      searchForm.classList.toggle('open', this.searchOpen);
      if (this.searchOpen) {
        searchInput.focus();
      }
    });

    const lyrics = doc.createElement('div');
    lyrics.className = 'lyrics';

    const current = doc.createElement('div');
    current.className = 'current';

    const next = doc.createElement('div');
    next.className = 'next';

    lyrics.append(current, next);
    shell.append(topbar, searchForm, lyrics);
    backdrop.appendChild(shell);
    doc.body.appendChild(backdrop);

    this.rootEl = backdrop;
    this.cardEl = shell;
    this.titleEl = title;
    this.currentEl = current;
    this.nextEl = next;
    this.offsetEl = offsetLabel;
    this.playBtnEl = playBtn;
    this.searchFormEl = searchForm;
    this.searchInputEl = searchInput;
    this.lastLineText = '';
    this.searchOpen = false;

    win.addEventListener('pagehide', () => {
      this.clearRefs();
      callbacks.onClose();
    });

    this.update(initialState);
    return true;
  }

  public update(state: FloatingCaptionState): void {
    if (
      !this.isOpen() ||
      !this.rootEl ||
      !this.cardEl ||
      !this.currentEl ||
      !this.nextEl ||
      !this.titleEl
    ) {
      return;
    }

    const { theme } = state;
    this.rootEl.classList.toggle('light', Boolean(theme.isLight));
    this.rootEl.style.background = theme.isLight
      ? `radial-gradient(circle at 20% 0%, ${theme.palette.orbPrimary}66, transparent 62%), #e8edf2`
      : `radial-gradient(circle at 18% 0%, ${theme.palette.orbPrimary}99, transparent 62%), radial-gradient(circle at 85% 100%, ${theme.palette.orbSecondary}66, transparent 60%), #070b14`;

    const displayTitle = state.trackTitle.trim()
      ? state.extensionConnected
        ? `${state.trackTitle} · Live`
        : state.trackTitle
      : 'Lyravibe · Click Sync to load a song';
    this.titleEl.textContent = displayTitle;
    this.titleEl.title = displayTitle;

    if (this.offsetEl) {
      const sec = state.offsetMs / 1000;
      this.offsetEl.textContent = `${sec >= 0 ? '+' : ''}${sec.toFixed(1)}s`;
    }
    if (this.playBtnEl) {
      this.playBtnEl.textContent = state.isPlaying ? 'Pause' : 'Play';
    }

    let nextDisplay = '';
    let isMuted = false;

    if (state.status === 'loading') {
      nextDisplay = 'Fetching synced lyrics...';
      isMuted = true;
    } else if (state.status === 'not_found') {
      nextDisplay = 'No synced lyrics found for this track';
      isMuted = true;
    } else if (state.currentLine.trim()) {
      nextDisplay = state.currentLine.trim();
      isMuted = false;
    } else {
      nextDisplay = 'No track synced yet — click Sync or load a song';
      isMuted = true;
    }

    this.currentEl.classList.toggle('muted', isMuted);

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

    const preview = !isMuted && state.nextLine.trim() ? state.nextLine.trim() : '';
    if (preview) {
      this.nextEl.textContent = preview;
      this.nextEl.classList.remove('hidden');
    } else {
      this.nextEl.textContent = '';
      this.nextEl.classList.add('hidden');
    }
  }

  public close(): void {
    if (this.pipWindow && !this.pipWindow.closed) {
      try {
        this.pipWindow.close();
      } catch {
        // Already closed
      }
    }
    this.clearRefs();
  }

  private clearRefs(): void {
    this.pipWindow = null;
    this.rootEl = null;
    this.cardEl = null;
    this.titleEl = null;
    this.currentEl = null;
    this.nextEl = null;
    this.offsetEl = null;
    this.playBtnEl = null;
    this.searchFormEl = null;
    this.searchInputEl = null;
    this.lastLineText = '';
    this.searchOpen = false;
  }
}

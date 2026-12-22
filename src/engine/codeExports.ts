/**
 * Code Export Generators
 * Produces genuinely runnable, drop-in code files so Lyravibe can be embedded
 * into any web app, React project, or standalone offline HTML page.
 */

import { VIBE_THEMES } from './vibeThemes';
import type { VibeEngineConfig, VibeMoodId } from './vibeTypes';

export type ExportArtifactId =
  | 'standalone-html'
  | 'react-hook'
  | 'engine-ts'
  | 'recorder-ts'
  | 'config-json';

export interface ExportArtifact {
  id: ExportArtifactId;
  filename: string;
  label: string;
  summary: string;
  mimeType: string;
  code: string;
}

export function generateConfigJson(
  config: VibeEngineConfig,
  lockedMood: VibeMoodId | 'auto'
): string {
  return JSON.stringify(
    {
      name: 'lyravibe-config',
      mode: lockedMood,
      engine: config,
      themes: Object.values(VIBE_THEMES).map((t) => ({
        id: t.id,
        name: t.name,
        isLight: t.isLight,
        typography: t.typography,
        particleStyle: t.particleStyle,
        palette: t.palette,
      })),
    },
    null,
    2
  );
}

export function generateReactHookSnippet(config: VibeEngineConfig): string {
  return `// useVibeEngine.ts
// Drop-in React hook for universal audio-reactive lyrics & auto-matching themes.
// Place vibeEngine.ts, vibeThemes.ts, vibeTypes.ts, and lrcParser.ts in ./engine/

import { useEffect, useRef, useState } from 'react';
import { UniversalVibeEngine } from './engine/vibeEngine';
import { classifyMoodFromAudio, VIBE_THEMES } from './engine/vibeThemes';
import type { VibeMetrics, VibeMoodId, VibeTheme } from './engine/vibeTypes';

export function useVibeEngine(activeLyric = '', autoTheme = true) {
  const engineRef = useRef<UniversalVibeEngine | null>(null);
  const lastSwitchRef = useRef<number>(0);
  const [mood, setMood] = useState<VibeMoodId>('midnight-drift');
  const [metrics, setMetrics] = useState<VibeMetrics | null>(null);

  useEffect(() => {
    const engine = new UniversalVibeEngine({
      fftSize: ${config.fftSize},
      smoothing: ${config.smoothing},
      sensitivity: ${config.sensitivity},
      themeHoldMs: ${config.themeHoldMs},
      lyricMoodInfluence: ${config.lyricMoodInfluence},
    });
    engineRef.current = engine;

    let raf = 0;
    const loop = () => {
      const sample = engine.sample();
      setMetrics({ ...sample });

      if (autoTheme && sample.isActive) {
        const now = performance.now();
        if (now - lastSwitchRef.current > ${config.themeHoldMs}) {
          const next = classifyMoodFromAudio(
            sample,
            activeLyric,
            ${config.lyricMoodInfluence},
            mood
          );
          if (next !== mood) {
            lastSwitchRef.current = now;
            setMood(next);
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      engine.destroy();
    };
  }, [activeLyric, autoTheme, mood]);

  const theme: VibeTheme = VIBE_THEMES[mood];

  return {
    theme,
    mood,
    setMood,
    metrics,
    connectMicrophone: () => engineRef.current?.connectMicrophone(),
    connectSystemAudio: () => engineRef.current?.connectSystemAudio(),
    connectMediaElement: (el: HTMLMediaElement) => engineRef.current?.connectMediaElement(el),
    stop: () => engineRef.current?.stop(),
  };
}
`;
}

export function generateEngineSource(config: VibeEngineConfig): string {
  return `// vibeEngine.ts
// Zero-dependency Web Audio API engine for any JavaScript/TypeScript project.
// Works with microphones, browser tab/system audio, <audio>/<video> elements, and AudioNodes.

export interface VibeSnapshot {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  brightness: number;
  beat: number;
  bpm: number;
  isActive: boolean;
}

export class UniversalVibeEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: AudioNode | null = null;
  private stream: MediaStream | null = null;
  private freq = new Uint8Array(512);
  private smooth = { bass: 0, mid: 0, treble: 0, energy: 0, brightness: 0.5, beat: 0 };
  private history: number[] = [];
  private intervals: number[] = [];
  private lastBeat = 0;
  private bpm = 0;
  private active = false;

  public sensitivity = ${config.sensitivity};
  public smoothing = ${config.smoothing};
  public fftSize = ${config.fftSize};

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = this.fftSize;
      this.analyser.smoothingTimeConstant = this.smoothing;
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
    }
    return this.ctx;
  }

  public async connectMicrophone(): Promise<MediaStream> {
    this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = this.ensureContext();
    await ctx.resume();
    this.sourceNode = ctx.createMediaStreamSource(stream);
    this.sourceNode.connect(this.analyser!);
    this.stream = stream;
    this.active = true;
    return stream;
  }

  public async connectSystemAudio(): Promise<MediaStream> {
    this.stop();
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Enable "Share audio" when selecting a tab or screen.');
    }
    const ctx = this.ensureContext();
    await ctx.resume();
    this.sourceNode = ctx.createMediaStreamSource(new MediaStream(audioTracks));
    this.sourceNode.connect(this.analyser!);
    stream.getVideoTracks().forEach((t) => t.stop());
    this.stream = new MediaStream(audioTracks);
    this.active = true;
    return this.stream;
  }

  public async connectMediaElement(el: HTMLMediaElement): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    await ctx.resume();
    this.sourceNode = ctx.createMediaElementSource(el);
    this.sourceNode.connect(this.analyser!);
    this.analyser!.connect(ctx.destination);
    this.active = true;
  }

  public sample(): VibeSnapshot {
    if (!this.active || !this.analyser || !this.ctx) {
      return { ...this.smooth, bpm: this.bpm, isActive: false };
    }
    this.analyser.getByteFrequencyData(this.freq);
    const hz = this.ctx.sampleRate / 2 / this.freq.length;
    let b = 0, bc = 0, m = 0, mc = 0, tr = 0, tc = 0, ws = 0, ts = 0;

    for (let i = 0; i < this.freq.length; i++) {
      const v = this.freq[i] / 255;
      const f = i * hz;
      ws += v * f;
      ts += v;
      if (f <= 250) { b += v; bc++; }
      else if (f <= 2000) { m += v; mc++; }
      else if (f <= 12000) { tr += v; tc++; }
    }

    const bass = Math.min(1, (bc ? b / bc : 0) * this.sensitivity * 1.12);
    const mid = Math.min(1, (mc ? m / mc : 0) * this.sensitivity * 1.25);
    const treble = Math.min(1, (tc ? tr / tc : 0) * this.sensitivity * 1.65);
    const energy = Math.min(1, bass * 0.48 + mid * 0.34 + treble * 0.18);
    const brightness = Math.max(0, Math.min(1, ((ts ? ws / ts : 1200) - 350) / 3600));

    this.smooth.bass += (bass - this.smooth.bass) * 0.28;
    this.smooth.mid += (mid - this.smooth.mid) * 0.24;
    this.smooth.treble += (treble - this.smooth.treble) * 0.26;
    this.smooth.energy += (energy - this.smooth.energy) * 0.18;
    this.smooth.brightness += (brightness - this.smooth.brightness) * 0.08;

    const onset = bass * 0.72 + energy * 0.28;
    this.history.push(onset);
    if (this.history.length > 42) this.history.shift();
    const avg = this.history.reduce((a, c) => a + c, 0) / this.history.length;
    const now = performance.now();

    if (onset > Math.max(0.28, avg * 1.26) && now - this.lastBeat > 260) {
      if (this.lastBeat > 0) {
        const dt = now - this.lastBeat;
        if (dt >= 300 && dt <= 1200) {
          this.intervals.push(dt);
          if (this.intervals.length > 8) this.intervals.shift();
          this.bpm = Math.round(60000 / (this.intervals.reduce((a, c) => a + c, 0) / this.intervals.length));
        }
      }
      this.lastBeat = now;
      this.smooth.beat = 1;
    } else {
      this.smooth.beat *= 0.89;
    }

    return { ...this.smooth, bpm: this.bpm, isActive: true };
  }

  public stop(): void {
    this.active = false;
    this.sourceNode?.disconnect();
    this.sourceNode = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  public destroy(): void {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
    this.analyser = null;
  }
}
`;
}

export function generateStandaloneHtml(config: VibeEngineConfig): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Lyravibe Standalone</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      font-family: system-ui, -apple-system, sans-serif;
      color: #f1f5ff;
      background: #080b18;
      overflow: hidden;
      transition: background 900ms ease, color 600ms ease;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    canvas { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; }
    header, main, footer { position: relative; z-index: 10; }
    header {
      padding: 20px 28px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .brand { font-weight: 700; letter-spacing: -0.02em; font-size: 18px; }
    .meta { font-size: 13px; opacity: 0.72; }
    main {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
    }
    #lyric {
      font-size: clamp(28px, 5vw, 60px);
      font-weight: 600;
      max-width: 18ch;
      line-height: 1.15;
      letter-spacing: -0.03em;
      cursor: grab;
      user-select: none;
      touch-action: none;
      transition: opacity 350ms ease;
    }
    #lyric.dragging { cursor: grabbing; }
    footer {
      padding: 18px 24px;
      display: flex;
      gap: 10px;
      justify-content: center;
      flex-wrap: wrap;
      background: rgba(8, 11, 24, 0.55);
      backdrop-filter: blur(18px);
      border-top: 1px solid rgba(255,255,255,0.12);
    }
    button, label.btn {
      background: rgba(255,255,255,0.12);
      color: inherit;
      border: 1px solid rgba(255,255,255,0.16);
      padding: 9px 16px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    button:hover, label.btn:hover { background: rgba(255,255,255,0.2); }
    input[type="file"] { display: none; }
  </style>
</head>
<body>
  <canvas id="bg"></canvas>
  <header>
    <div class="brand">Lyravibe</div>
    <div class="meta" id="moodLabel">Midnight Drift · Waiting for audio</div>
  </header>
  <main>
    <div id="lyric" title="Drag freely · Double-click to center">Select an audio source to start</div>
  </main>
  <footer>
    <button id="micBtn">Use Microphone</button>
    <button id="tabBtn">Capture Tab Audio</button>
    <label class="btn">Open Audio File <input type="file" id="fileInput" accept="audio/*" /></label>
    <button id="stopBtn">Stop</button>
  </footer>
  <audio id="audio" crossorigin="anonymous"></audio>
  <script>
    const SENSITIVITY = ${config.sensitivity};
    const THEMES = {
      midnight: { name: 'Midnight Drift', base: '#080b18', orb: '#2b4790', text: '#f1f5ff' },
      solar: { name: 'Solar Flare', base: '#130b08', orb: '#b54d1f', text: '#fff6ec' },
      rain: { name: 'Velvet Rain', base: '#081213', orb: '#225e59', text: '#eefaf7' },
      electric: { name: 'Electric Pulse', base: '#0d0914', orb: '#c73a67', text: '#fff5f8' },
      gold: { name: 'Obsidian Gold', base: '#0a0908', orb: '#785826', text: '#faf5eb' }
    };
    let ctx, analyser, source, stream, active = false, mood = 'midnight', lastSwitch = 0;
    const canvas = document.getElementById('bg'), c = canvas.getContext('2d');
    const lyricEl = document.getElementById('lyric'), moodLabel = document.getElementById('moodLabel');
    const audioEl = document.getElementById('audio');
    const resize = () => { canvas.width = innerWidth; canvas.height = innerHeight; };
    addEventListener('resize', resize); resize();

    function ensureAudio() {
      if (!ctx) {
        ctx = new AudioContext();
        analyser = ctx.createAnalyser();
        analyser.fftSize = ${config.fftSize};
        analyser.smoothingTimeConstant = ${config.smoothing};
      }
      if (ctx.state === 'suspended') ctx.resume();
    }
    function stopAll() {
      active = false;
      audioEl.pause();
      if (source) { try { source.disconnect(); } catch {} source = null; }
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
      moodLabel.textContent = THEMES[mood].name + ' · Stopped';
    }
    document.getElementById('micBtn').onclick = async () => {
      stopAll(); ensureAudio();
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      active = true;
      lyricEl.textContent = 'Listening to microphone';
      startSpeech();
    };
    document.getElementById('tabBtn').onclick = async () => {
      stopAll(); ensureAudio();
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const at = stream.getAudioTracks();
      if (!at.length) return alert('Select a tab with Share audio enabled.');
      source = ctx.createMediaStreamSource(new MediaStream(at));
      source.connect(analyser);
      stream.getVideoTracks().forEach(t => t.stop());
      active = true;
      lyricEl.textContent = 'Synced to system audio';
    };
    document.getElementById('fileInput').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      stopAll(); ensureAudio();
      audioEl.src = URL.createObjectURL(f);
      source = ctx.createMediaElementSource(audioEl);
      source.connect(analyser);
      analyser.connect(ctx.destination);
      await audioEl.play();
      active = true;
      lyricEl.textContent = f.name.replace(/\\.[^.]+$/, '');
    };
    document.getElementById('stopBtn').onclick = stopAll;

    function startSpeech() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return;
      const r = new SR(); r.continuous = true; r.interimResults = true;
      r.onresult = (e) => {
        const res = e.results[e.results.length - 1];
        if (res && res[0]) lyricEl.textContent = res[0].transcript;
      };
      r.start();
    }

    // Free-drag lyric positioning with localStorage persistence & double-click reset
    let lx = 0, ly = 0, dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
    try {
      const saved = JSON.parse(localStorage.getItem('lyravibe-pos') || '{}');
      if (typeof saved.x === 'number') lx = saved.x;
      if (typeof saved.y === 'number') ly = saved.y;
    } catch {}
    lyricEl.addEventListener('pointerdown', (e) => {
      dragging = true; sx = e.clientX; sy = e.clientY; ox = lx; oy = ly;
      lyricEl.classList.add('dragging');
      lyricEl.setPointerCapture(e.pointerId);
    });
    lyricEl.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const mx = innerWidth * 0.42, my = innerHeight * 0.36;
      lx = Math.max(-mx, Math.min(mx, ox + (e.clientX - sx)));
      ly = Math.max(-my, Math.min(my, oy + (e.clientY - sy)));
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      lyricEl.classList.remove('dragging');
      try { localStorage.setItem('lyravibe-pos', JSON.stringify({ x: lx, y: ly })); } catch {}
    };
    lyricEl.addEventListener('pointerup', endDrag);
    lyricEl.addEventListener('pointercancel', endDrag);
    lyricEl.addEventListener('dblclick', () => {
      lx = 0; ly = 0;
      try { localStorage.removeItem('lyravibe-pos'); } catch {}
    });

    const buf = new Uint8Array(512);
    function draw(t) {
      requestAnimationFrame(draw);
      let energy = 0.08, bass = 0.08, high = 0.05;
      if (active && analyser) {
        analyser.getByteFrequencyData(buf);
        for (let i = 0; i < 16; i++) bass += buf[i] / 255;
        for (let i = 64; i < 200; i++) high += buf[i] / 255;
        bass = Math.min(1, (bass / 16) * SENSITIVITY);
        high = Math.min(1, (high / 136) * SENSITIVITY);
        energy = Math.min(1, bass * 0.65 + high * 0.35);
        if (t - lastSwitch > ${config.themeHoldMs}) {
          const next = energy > 0.62 ? 'electric' : bass > 0.56 ? 'gold' : energy > 0.38 ? 'solar' : high > 0.25 ? 'rain' : 'midnight';
          if (next !== mood) { mood = next; lastSwitch = t; }
        }
        moodLabel.textContent = THEMES[mood].name + ' · Energy ' + Math.round(energy * 100) + '%';
      }
      const theme = THEMES[mood];
      document.body.style.background = theme.base;
      document.body.style.color = theme.text;
      c.fillStyle = theme.base;
      c.fillRect(0, 0, canvas.width, canvas.height);
      const r = Math.max(canvas.width, canvas.height) * (0.42 + energy * 0.24);
      const g = c.createRadialGradient(
        canvas.width * (0.5 + Math.sin(t * 0.0004) * 0.14),
        canvas.height * (0.45 + Math.cos(t * 0.0003) * 0.12),
        10,
        canvas.width * 0.5,
        canvas.height * 0.5,
        r
      );
      g.addColorStop(0, theme.orb);
      g.addColorStop(1, 'transparent');
      c.globalAlpha = 0.62;
      c.fillStyle = g;
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.globalAlpha = 1;
      lyricEl.style.transform = 'translate3d(' + lx.toFixed(1) + 'px,' + ly.toFixed(1) + 'px,0) scale(' + (1 + bass * 0.045).toFixed(3) + ')';
    }
    requestAnimationFrame(draw);
  </script>
</body>
</html>`;
}

function generateRecorderSnippet(): string {
  return `// meetingRecorder.ts
// Portable recorder for Google Meet / browser tab audio, microphone, or both mixed together.

export async function recordMeetingAudio(mode: 'tab' | 'mic' | 'mixed') {
  const streams: MediaStream[] = [];
  let output: MediaStream;

  if (mode === 'mic') {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    streams.push(mic);
    output = mic;
  } else {
    const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
    const tabTracks = display.getAudioTracks();
    display.getVideoTracks().forEach((t) => t.stop());
    if (!tabTracks.length) throw new Error('Enable "Share tab audio" when choosing your meeting tab.');
    const tabStream = new MediaStream(tabTracks);
    streams.push(tabStream);

    if (mode === 'tab') {
      output = tabStream;
    } else {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      streams.push(mic);
      const ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(tabStream).connect(dest);
      ctx.createMediaStreamSource(mic).connect(dest);
      output = dest.stream;
    }
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(output, { mimeType: 'audio/webm;codecs=opus' });
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.start(1000);

  return {
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
          resolve(new Blob(chunks, { type: 'audio/webm' }));
        };
        recorder.stop();
      }),
  };
}
`;
}

export function buildExportArtifacts(
  config: VibeEngineConfig,
  lockedMood: VibeMoodId | 'auto'
): ExportArtifact[] {
  return [
    {
      id: 'standalone-html',
      filename: 'lyravibe-standalone.html',
      label: 'Standalone HTML',
      summary: 'Single zero-build file with auto themes and draggable lyrics.',
      mimeType: 'text/html',
      code: generateStandaloneHtml(config),
    },
    {
      id: 'react-hook',
      filename: 'useVibeEngine.ts',
      label: 'React Hook',
      summary: 'Ready-to-drop hook returning live metrics and auto-matched theme.',
      mimeType: 'text/typescript',
      code: generateReactHookSnippet(config),
    },
    {
      id: 'engine-ts',
      filename: 'vibeEngine.ts',
      label: 'Core Audio Engine',
      summary: 'Framework-agnostic Web Audio analyzer for mic, tab, or file input.',
      mimeType: 'text/typescript',
      code: generateEngineSource(config),
    },
    {
      id: 'recorder-ts',
      filename: 'meetingRecorder.ts',
      label: 'Meeting Recorder',
      summary: 'Record Google Meet tab audio, mic, or both mixed into one track.',
      mimeType: 'text/typescript',
      code: generateRecorderSnippet(),
    },
    {
      id: 'config-json',
      filename: 'lyravibe.config.json',
      label: 'Config JSON',
      summary: 'Current FFT, sensitivity, theme hold timing, and palette tokens.',
      mimeType: 'application/json',
      code: generateConfigJson(config, lockedMood),
    },
  ];
}

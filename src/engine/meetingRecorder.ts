/**
 * Universal Meeting Audio Recorder
 * Framework-agnostic browser audio recorder supporting:
 * - Tab / System audio (Google Meet, Zoom web, YouTube, podcasts)
 * - Microphone
 * - Combined (Tab + Microphone mixed into a single track for two-way calls)
 */

import type { NoteAnalysis } from './notesTypes';

export type RecordingSourceMode = 'tab' | 'mic' | 'mixed';

export interface RecordedAudioResult {
  blob: Blob;
  base64: string;
  mimeType: string;
  durationMs: number;
  sourceLabel: string;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function pickBestMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return '';
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export async function fileToRecordedAudio(file: File): Promise<RecordedAudioResult> {
  const base64 = await blobToBase64(file);
  const rawType = file.type || inferMimeFromFilename(file.name);
  return {
    blob: file,
    base64,
    mimeType: rawType.split(';')[0].trim().toLowerCase(),
    durationMs: 0,
    sourceLabel: file.name.replace(/\.[^.]+$/, ''),
  };
}

function inferMimeFromFilename(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.aac')) return 'audio/aac';
  return 'audio/webm';
}

export class MeetingAudioRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ownedStreams: MediaStream[] = [];
  private mixCtx: AudioContext | null = null;
  private startedAt = 0;
  private pausedAccumulatedMs = 0;
  private pausedAt = 0;
  private activeMimeType = 'audio/webm';
  private sourceLabel = 'Meeting Audio';

  public async start(
    mode: RecordingSourceMode,
    onTrackEnded?: () => void
  ): Promise<{ stream: MediaStream; sourceLabel: string }> {
    this.cleanup();
    this.chunks = [];

    let outputStream: MediaStream;

    if (mode === 'mic') {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.ownedStreams.push(micStream);
      outputStream = micStream;
      this.sourceLabel = 'Microphone';
    } else if (mode === 'tab') {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
      });
      const audioTracks = displayStream.getAudioTracks();
      displayStream.getVideoTracks().forEach((vt) => vt.stop());
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach((t) => t.stop());
        throw new Error('No audio track detected. When picking your Google Meet tab, enable "Share tab audio".');
      }
      const tabAudio = new MediaStream(audioTracks);
      this.ownedStreams.push(tabAudio);
      outputStream = tabAudio;
      this.sourceLabel = 'Meet / Tab Audio';
    } else {
      // Mixed mode: capture both Google Meet tab audio and local microphone cleanly
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
      });
      const audioTracks = displayStream.getAudioTracks();
      displayStream.getVideoTracks().forEach((vt) => vt.stop());
      if (audioTracks.length === 0) {
        displayStream.getTracks().forEach((t) => t.stop());
        throw new Error('No tab audio detected. Pick your Google Meet tab and turn on "Share tab audio".');
      }
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const tabAudio = new MediaStream(audioTracks);
      this.ownedStreams.push(tabAudio, micStream);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.mixCtx = ctx;
      const dest = ctx.createMediaStreamDestination();

      const tabSrc = ctx.createMediaStreamSource(tabAudio);
      const micSrc = ctx.createMediaStreamSource(micStream);
      const tabGain = ctx.createGain();
      const micGain = ctx.createGain();
      tabGain.gain.value = 1.0;
      micGain.gain.value = 0.92;

      tabSrc.connect(tabGain);
      tabGain.connect(dest);
      micSrc.connect(micGain);
      micGain.connect(dest);

      outputStream = dest.stream;
      this.sourceLabel = 'Meet + Mic';
    }

    if (onTrackEnded) {
      outputStream.getAudioTracks().forEach((track) => {
        track.addEventListener('ended', () => onTrackEnded(), { once: true });
      });
      this.ownedStreams.forEach((s) => {
        s.getAudioTracks().forEach((t) => {
          t.addEventListener('ended', () => onTrackEnded(), { once: true });
        });
      });
    }

    const chosenMime = pickBestMimeType();
    this.recorder = chosenMime
      ? new MediaRecorder(outputStream, { mimeType: chosenMime, audioBitsPerSecond: 32000 })
      : new MediaRecorder(outputStream, { audioBitsPerSecond: 32000 });
    this.activeMimeType = (this.recorder.mimeType || chosenMime || 'audio/webm').split(';')[0];

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.startedAt = performance.now();
    this.pausedAccumulatedMs = 0;
    this.pausedAt = 0;
    this.recorder.start(1000);

    return { stream: outputStream, sourceLabel: this.sourceLabel };
  }

  public pause(): void {
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.pause();
      this.pausedAt = performance.now();
    }
  }

  public resume(): void {
    if (this.recorder && this.recorder.state === 'paused') {
      if (this.pausedAt > 0) {
        this.pausedAccumulatedMs += performance.now() - this.pausedAt;
        this.pausedAt = 0;
      }
      this.recorder.resume();
    }
  }

  public getElapsedMs(): number {
    if (!this.startedAt) return 0;
    const now = this.pausedAt > 0 ? this.pausedAt : performance.now();
    return Math.max(0, now - this.startedAt - this.pausedAccumulatedMs);
  }

  public isPaused(): boolean {
    return this.recorder?.state === 'paused';
  }

  public isRecording(): boolean {
    return this.recorder !== null && this.recorder.state !== 'inactive';
  }

  public async stop(): Promise<RecordedAudioResult | null> {
    const rec = this.recorder;
    if (!rec || rec.state === 'inactive') {
      this.cleanup();
      return null;
    }

    const durationMs = this.getElapsedMs();
    const mimeType = this.activeMimeType;
    const sourceLabel = this.sourceLabel;

    const blob = await new Promise<Blob>((resolve) => {
      rec.onstop = () => {
        resolve(new Blob(this.chunks, { type: mimeType }));
      };
      rec.stop();
    });

    this.cleanup();

    if (blob.size === 0) return null;
    const base64 = await blobToBase64(blob);
    return {
      blob,
      base64,
      mimeType,
      durationMs,
      sourceLabel,
    };
  }

  public cleanup(): void {
    if (this.recorder) {
      this.recorder.ondataavailable = null;
      this.recorder.onstop = null;
      if (this.recorder.state !== 'inactive') {
        try {
          this.recorder.stop();
        } catch {
          // Ignore already stopped recorder
        }
      }
      this.recorder = null;
    }
    this.ownedStreams.forEach((stream) => {
      stream.getTracks().forEach((track) => track.stop());
    });
    this.ownedStreams = [];
    if (this.mixCtx && this.mixCtx.state !== 'closed') {
      void this.mixCtx.close();
    }
    this.mixCtx = null;
    this.startedAt = 0;
    this.pausedAccumulatedMs = 0;
    this.pausedAt = 0;
  }
}

export function formatAnalysisAsMarkdown(
  title: string,
  rawTranscript: string,
  analysis: NoteAnalysis
): string {
  const lines: string[] = [
    `# ${analysis.title || title}`,
    '',
    `**Mode:** ${analysis.mode}  `,
    `**Tone:** ${analysis.sentiment}`,
    '',
    '## Overview',
    analysis.overview,
    '',
  ];

  if (analysis.highlights.length > 0) {
    lines.push('## Key Takeaways');
    analysis.highlights.forEach((h) => lines.push(`- ${h}`));
    lines.push('');
  }

  if (analysis.sections.length > 0) {
    analysis.sections.forEach((section) => {
      lines.push(`## ${section.heading}`);
      section.bullets.forEach((b) => lines.push(`- ${b}`));
      lines.push('');
    });
  }

  if (analysis.actionItems.length > 0) {
    lines.push('## Action Items');
    analysis.actionItems.forEach((item) => {
      lines.push(`- [ ] ${item.task} *(Owner: ${item.owner} · Due: ${item.due})*`);
    });
    lines.push('');
  }

  if (analysis.questions.length > 0) {
    lines.push('## Open / Review Questions');
    analysis.questions.forEach((q) => lines.push(`- ${q}`));
    lines.push('');
  }

  if (rawTranscript.trim()) {
    lines.push('---', '', '## Raw Transcript', '', rawTranscript.trim(), '');
  }

  return lines.join('\n');
}

/**
 * Live Speech-to-Lyrics Helper
 * Uses the browser's native Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 * to transcribe microphone audio into rolling lyric-style lines in real time.
 */

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechCtor() !== null;
}

export class LiveCaptionController {
  private recognition: SpeechRecognitionLike | null = null;
  private shouldRun = false;

  public start(
    onUpdate: (finalLine: string | null, interimText: string) => void,
    onError: (message: string) => void,
    lang = 'en-US'
  ): boolean {
    const Ctor = getSpeechCtor();
    if (!Ctor) {
      onError('Live captioning is not supported in this browser. Try Chrome, Edge, or paste/upload lyrics.');
      return false;
    }

    this.stop();
    this.shouldRun = true;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang;

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim() ?? '';
        if (!text) continue;
        if (res.isFinal) {
          onUpdate(text, '');
        } else {
          interim += (interim ? ' ' : '') + text;
        }
      }
      if (interim) {
        onUpdate(null, interim);
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      if (event.error === 'not-allowed') {
        this.shouldRun = false;
        onError('Microphone permission denied for live captions.');
      } else {
        onError(`Caption stream paused (${event.error}).`);
      }
    };

    rec.onend = () => {
      if (this.shouldRun) {
        try {
          rec.start();
        } catch {
          // Browser may briefly reject rapid restarts
        }
      }
    };

    try {
      rec.start();
      this.recognition = rec;
      return true;
    } catch {
      onError('Could not start live captions on this device.');
      this.shouldRun = false;
      return false;
    }
  }

  public stop(): void {
    this.shouldRun = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Already stopped
      }
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
      this.recognition = null;
    }
  }
}

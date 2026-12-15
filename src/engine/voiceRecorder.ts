import type { SubtitleLanguage } from '../types/talk3d';

export interface VoiceRecorderCallbacks {
  onLevel?: (level01: number) => void;
  onDuration?: (seconds: number) => void;
  onLiveTranscript?: (text: string) => void;
  onAutoStop?: () => void;
}

export interface RecordedVoiceResult {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  liveTranscript: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function mapMicErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Please allow microphone access in your browser settings and try again.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was found on this device. Connect a microphone or headset and try again.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Your microphone is busy in another app. Close other recording apps and retry.';
    }
    if (err.name === 'SecurityError') {
      return 'Microphone recording requires a secure HTTPS connection.';
    }
  }
  return err instanceof Error
    ? err.message
    : 'Unable to access microphone. Please check your browser permissions.';
}

export class VoiceRecorderSession {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chunks: Blob[] = [];
  private levelRaf = 0;
  private timerInterval = 0;
  private elapsedMs = 0;
  private lastTickMs = 0;
  private maxSeconds = 60;
  private isPaused = false;
  private mimeType = '';
  private recognition: SpeechRecognitionLike | null = null;
  private finalTranscript = '';
  private interimTranscript = '';
  private callbacks: VoiceRecorderCallbacks = {};
  private stopPromiseResolver: ((res: RecordedVoiceResult) => void) | null = null;

  public async start(
    maxSeconds: number,
    language: SubtitleLanguage,
    callbacks: VoiceRecorderCallbacks
  ): Promise<void> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Your browser does not support microphone recording.');
    }

    this.maxSeconds = maxSeconds;
    this.callbacks = callbacks;
    this.chunks = [];
    this.elapsedMs = 0;
    this.isPaused = false;
    this.finalTranscript = '';
    this.interimTranscript = '';

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      throw new Error(mapMicErrorMessage(err));
    }

    this.mimeType = pickSupportedAudioMimeType();
    const options: MediaRecorderOptions = this.mimeType ? { mimeType: this.mimeType } : {};
    this.mediaRecorder = new MediaRecorder(this.stream, options);
    this.mimeType = this.mediaRecorder.mimeType || this.mimeType || 'audio/webm';

    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        this.chunks.push(ev.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      const blob = new Blob(this.chunks, { type: this.mimeType || 'audio/webm' });
      const durationSec = Math.max(0.2, this.elapsedMs / 1000);
      const transcript = `${this.finalTranscript} ${this.interimTranscript}`.trim();
      this.cleanup();
      if (this.stopPromiseResolver) {
        this.stopPromiseResolver({
          blob,
          mimeType: blob.type || this.mimeType || 'audio/webm',
          durationSec,
          liveTranscript: transcript,
        });
        this.stopPromiseResolver = null;
      }
    };

    // Setup Web Audio live level meter
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
      const src = this.audioCtx.createMediaStreamSource(this.stream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 256;
      src.connect(this.analyser);

      const timeBuf = new Uint8Array(this.analyser.fftSize);
      const pollLevel = () => {
        if (!this.analyser) return;
        if (!this.isPaused) {
          this.analyser.getByteTimeDomainData(timeBuf);
          let sum = 0;
          for (let i = 0; i < timeBuf.length; i++) {
            const v = (timeBuf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / timeBuf.length);
          this.callbacks.onLevel?.(Math.min(1, rms * 3.8));
        } else {
          this.callbacks.onLevel?.(0);
        }
        this.levelRaf = requestAnimationFrame(pollLevel);
      };
      this.levelRaf = requestAnimationFrame(pollLevel);
    } catch {
      // Meter is optional; recording still proceeds
    }

    // Optional live browser SpeechRecognition (non-blocking if unsupported)
    this.tryStartSpeechRecognition(language);

    this.mediaRecorder.start(200);
    this.lastTickMs = performance.now();

    this.timerInterval = window.setInterval(() => {
      if (this.isPaused) return;
      const now = performance.now();
      this.elapsedMs += now - this.lastTickMs;
      this.lastTickMs = now;
      const sec = this.elapsedMs / 1000;
      this.callbacks.onDuration?.(Math.min(this.maxSeconds, sec));
      if (sec >= this.maxSeconds) {
        this.callbacks.onAutoStop?.();
      }
    }, 80);
  }

  private tryStartSpeechRecognition(language: SubtitleLanguage) {
    try {
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) return;
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = language === 'hi' ? 'hi-IN' : 'en-US';
      rec.onresult = (event) => {
        let finalStr = '';
        let interimStr = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          if (item.isFinal) finalStr += item[0].transcript + ' ';
          else interimStr += item[0].transcript;
        }
        this.finalTranscript = finalStr.trim();
        this.interimTranscript = interimStr.trim();
        this.callbacks.onLiveTranscript?.(`${this.finalTranscript} ${this.interimTranscript}`.trim());
      };
      rec.onerror = () => {
        // Ignore silently — MediaRecorder audio is authoritative
      };
      rec.start();
      this.recognition = rec;
    } catch {
      // Unsupported on some mobile browsers while mic is locked
    }
  }

  public canPause(): boolean {
    return Boolean(this.mediaRecorder && typeof this.mediaRecorder.pause === 'function');
  }

  public pause(): void {
    if (!this.mediaRecorder || this.isPaused) return;
    if (this.mediaRecorder.state === 'recording' && typeof this.mediaRecorder.pause === 'function') {
      const now = performance.now();
      this.elapsedMs += now - this.lastTickMs;
      this.isPaused = true;
      this.mediaRecorder.pause();
      try {
        this.recognition?.stop();
      } catch {
        // Ignore
      }
    }
  }

  public resume(): void {
    if (!this.mediaRecorder || !this.isPaused) return;
    if (this.mediaRecorder.state === 'paused' && typeof this.mediaRecorder.resume === 'function') {
      this.isPaused = false;
      this.lastTickMs = performance.now();
      this.mediaRecorder.resume();
    }
  }

  public stop(): Promise<RecordedVoiceResult> {
    return new Promise((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        const blob = new Blob(this.chunks, { type: this.mimeType || 'audio/webm' });
        const durationSec = Math.max(0.2, this.elapsedMs / 1000);
        this.cleanup();
        resolve({
          blob,
          mimeType: blob.type || 'audio/webm',
          durationSec,
          liveTranscript: `${this.finalTranscript} ${this.interimTranscript}`.trim(),
        });
        return;
      }

      if (!this.isPaused) {
        this.elapsedMs += performance.now() - this.lastTickMs;
      }

      this.stopPromiseResolver = resolve;
      this.mediaRecorder.stop();
    });
  }

  public discard(): void {
    this.stopPromiseResolver = null;
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.levelRaf) cancelAnimationFrame(this.levelRaf);
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.levelRaf = 0;
    this.timerInterval = 0;
    try {
      this.recognition?.stop();
    } catch {
      // Ignore
    }
    this.recognition = null;
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.analyser = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.mediaRecorder = null;
  }
}

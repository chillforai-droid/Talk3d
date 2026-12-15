import type { SubtitleLanguage, SubtitleSegment } from '../types/talk3d';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

export interface TranscribeAudioResponse {
  transcript: string;
  detectedLanguage: string;
  segments: SubtitleSegment[];
}

/**
 * Transcribes the user's real recorded voice into verbatim Hindi/English
 * timestamped subtitle segments using server-side Gemini audio transcription.
 */
export async function transcribeRecordedAudio(
  audioBlob: Blob,
  durationSec: number,
  language: SubtitleLanguage
): Promise<TranscribeAudioResponse> {
  const audioBase64 = await blobToBase64(audioBlob);
  const response = await fetch('/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: audioBlob.type || 'audio/webm',
      language,
      durationSec,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Transcription failed (HTTP ${response.status}).`);
  }

  const rawSegments: Array<{ startSec: number; endSec: number; text: string }> = Array.isArray(
    data.segments
  )
    ? data.segments
    : [];

  return {
    transcript: typeof data.transcript === 'string' ? data.transcript : '',
    detectedLanguage: typeof data.detectedLanguage === 'string' ? data.detectedLanguage : 'unknown',
    segments: rawSegments.map((s, idx) => ({
      id: `seg-${idx}-${Date.now()}`,
      startSec: Math.max(0, Number(s.startSec) || 0),
      endSec: Math.min(durationSec, Math.max(Number(s.startSec) + 0.25, Number(s.endSec) || durationSec)),
      text: String(s.text || '').trim(),
    })),
  };
}

/**
 * Builds evenly distributed subtitle segments from a verified user-spoken live transcript
 * (only called when the browser's real SpeechRecognition captured spoken words).
 */
export function buildSegmentsFromLiveTranscript(
  transcript: string,
  durationSec: number
): SubtitleSegment[] {
  const cleaned = transcript.trim();
  if (!cleaned) return [];

  const words = cleaned.split(/\s+/);
  const chunkSize = 6;
  const chunks: string[] = [];
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  const slot = Math.max(0.4, durationSec / chunks.length);
  return chunks.map((text, idx) => ({
    id: `live-${idx}-${Date.now()}`,
    startSec: Number((idx * slot).toFixed(2)),
    endSec: Number(Math.min(durationSec, (idx + 1) * slot).toFixed(2)),
    text,
  }));
}

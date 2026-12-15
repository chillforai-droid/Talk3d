import type { DuetDialogueSpan, DuetDialogueTurn } from '../types/talk3d';
import { applyVoiceEffectToBuffer, audioBufferToWavBlob } from './backgroundMusic';

export interface StitchedDuetResult {
  buffer: AudioBuffer;
  wavBlob: Blob;
  spans: DuetDialogueSpan[];
  totalDurationSec: number;
}

/**
 * Stitches separate voice clips recorded or uploaded for Model 1 (Left) and Model 2 (Right)
 * into a single master stereo AudioBuffer with natural conversational pauses and exact
 * per-speaker timing spans so ONLY the speaking 3D character lip-syncs during each turn.
 */
export async function stitchDuetDialogueTurns(
  turns: DuetDialogueTurn[],
  gapSec = 0.26
): Promise<StitchedDuetResult | null> {
  if (turns.length === 0) return null;

  const sampleRate = 48000;
  const processed: Array<{ turn: DuetDialogueTurn; buffer: AudioBuffer }> = [];

  for (const turn of turns) {
    const fxBuffer = await applyVoiceEffectToBuffer(turn.rawBuffer, turn.voiceEffect);
    processed.push({ turn, buffer: fxBuffer });
  }

  let cursorSec = 0;
  const spans: DuetDialogueSpan[] = [];
  for (let i = 0; i < processed.length; i++) {
    const { turn, buffer } = processed[i];
    const startSec = cursorSec;
    const endSec = startSec + Math.max(0.15, buffer.duration);
    spans.push({
      id: turn.id,
      speaker: turn.speaker,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      text: turn.transcriptText?.trim() || undefined,
    });
    cursorSec = endSec + (i < processed.length - 1 ? gapSec : 0.12);
  }

  const totalDurationSec = Math.max(0.25, cursorSec);
  const totalSamples = Math.max(1, Math.ceil(totalDurationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  for (let i = 0; i < processed.length; i++) {
    const { buffer } = processed[i];
    const span = spans[i];
    const src = offline.createBufferSource();
    src.buffer = buffer;

    // Tiny 12ms fade-in / fade-out prevents clicks between stitched turns
    const gain = offline.createGain();
    const fade = Math.min(0.015, buffer.duration * 0.15);
    gain.gain.setValueAtTime(0.001, span.startSec);
    gain.gain.linearRampToValueAtTime(1.0, span.startSec + fade);
    gain.gain.setValueAtTime(1.0, Math.max(span.startSec + fade, span.endSec - fade));
    gain.gain.linearRampToValueAtTime(0.001, span.endSec);

    src.connect(gain);
    gain.connect(offline.destination);
    src.start(span.startSec);
  }

  const masterBuffer = await offline.startRendering();
  const wavBlob = audioBufferToWavBlob(masterBuffer);

  return {
    buffer: masterBuffer,
    wavBlob,
    spans,
    totalDurationSec: masterBuffer.duration,
  };
}

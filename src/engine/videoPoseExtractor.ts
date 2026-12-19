import {
  computeBaselineHipY,
  retargetLandmarksToPose,
  smoothMotionFrames,
  type ExtractedMotionClip,
  type MotionStyleType,
  type PoseLandmarkPoint,
} from './motionRetargeter';
import {
  analyzeAudioBufferToVisemeTimeline,
  decodeAudioBlob,
} from './lipSyncEngine';
import type { VisemeFrame } from '../types/talk3d';

export interface VideoPoseExtractionOptions {
  file: File;
  clipName: string;
  motionType: MotionStyleType;
  mirrorX?: boolean;
  startSec?: number;
  maxDurationSec?: number;
  sampleFps?: number;
  smoothing?: number;
  motionStrength?: number;
  signal?: AbortSignal;
  onProgress?: (progress: { pct: number; stage: string; framesDone: number; totalFrames: number }) => void;
  onPreviewLandmarks?: (landmarks: PoseLandmarkPoint[] | null) => void;
}

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

function waitForEvent(target: HTMLMediaElement, event: string, timeoutMs = 10000): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(() => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error(`Video ${event} timed out.`));
    }, timeoutMs);

    const onOk = () => {
      if (done) return;
      done = true;
      cleanup();
      resolve();
    };
    const onErr = () => {
      if (done) return;
      done = true;
      cleanup();
      reject(new Error('Could not decode video. Try a standard MP4 (H.264) or WebM file.'));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      target.removeEventListener(event, onOk);
      target.removeEventListener('error', onErr);
    };
    target.addEventListener(event, onOk, { once: true });
    target.addEventListener('error', onErr, { once: true });
  });
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - timeSec) < 0.01) {
      resolve();
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        video.removeEventListener('seeked', onSeeked);
        resolve();
      }
    }, 1500);
    const onSeeked = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    };
    video.addEventListener('seeked', onSeeked, { once: true });
    video.currentTime = timeSec;
  });
}

/**
 * Extracts 33-point body motion from an uploaded dance/acting video using Google MediaPipe
 * Pose Landmarker entirely inside the user's browser (zero GPU server cost, private on-device).
 */
export async function extractMotionFromVideo(
  options: VideoPoseExtractionOptions
): Promise<ExtractedMotionClip> {
  const {
    file,
    clipName,
    motionType,
    mirrorX = false,
    startSec = 0,
    maxDurationSec = 25,
    sampleFps = 15,
    smoothing = 0.42,
    motionStrength = 1.0,
    signal,
    onProgress,
    onPreviewLandmarks,
  } = options;

  onProgress?.({ pct: 4, stage: 'Loading AI Pose Model (first time ~5 MB)...', framesDone: 0, totalFrames: 0 });

  const vision = await import('@mediapipe/tasks-vision');
  const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);

  let poseLandmarker: Awaited<ReturnType<typeof vision.PoseLandmarker.createFromOptions>> | null = null;
  try {
    poseLandmarker = await vision.PoseLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_URL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
  } catch {
    // Fallback to CPU delegate when WebGL GPU delegate is unavailable (e.g. older Android devices)
    poseLandmarker = await vision.PoseLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_URL,
        delegate: 'CPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.45,
      minPosePresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    });
  }

  const videoUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  try {
    await waitForEvent(video, 'loadeddata', 15000);
    const fullDuration = Number.isFinite(video.duration) ? video.duration : 0;
    if (fullDuration <= 0.2) {
      throw new Error('This video is too short. Please upload a 1–30 second dance or acting clip.');
    }

    const safeStart = Math.max(0, Math.min(startSec, Math.max(0, fullDuration - 0.4)));
    const durationSec = Math.max(0.4, Math.min(maxDurationSec, fullDuration - safeStart));
    const safeFps = Math.max(8, Math.min(24, sampleFps));
    const totalFrames = Math.max(2, Math.round(durationSec * safeFps));

    // Downscale frame canvas for fast mobile tracking while keeping crisp aspect ratio
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 640;
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const cw = Math.max(128, Math.round(vw * scale));
    const ch = Math.max(128, Math.round(vh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    const rawLandmarks: Array<PoseLandmarkPoint[] | null> = [];
    const frameTimes: number[] = [];
    let validDetections = 0;
    let lastValidLm: PoseLandmarkPoint[] | null = null;
    let lastTimestampMs = -1;

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new Error('Processing cancelled.');
      }

      const relSec = i / safeFps;
      const vidSec = Math.min(fullDuration - 0.02, safeStart + relSec);
      await seekVideo(video, vidSec);
      ctx.drawImage(video, 0, 0, cw, ch);

      const tsMs = Math.max(lastTimestampMs + 1, Math.round(relSec * 1000));
      lastTimestampMs = tsMs;

      const result = poseLandmarker.detectForVideo(canvas, tsMs);
      const lm = result.landmarks?.[0] as PoseLandmarkPoint[] | undefined;

      if (lm && lm.length >= 25) {
        rawLandmarks.push(lm);
        lastValidLm = lm;
        validDetections++;
        onPreviewLandmarks?.(lm);
      } else {
        rawLandmarks.push(lastValidLm);
        onPreviewLandmarks?.(lastValidLm);
      }
      frameTimes.push(relSec);

      const pct = Math.min(96, Math.round(10 + ((i + 1) / totalFrames) * 86));
      onProgress?.({
        pct,
        stage: `Tracking body pose (${i + 1}/${totalFrames} frames)...`,
        framesDone: i + 1,
        totalFrames,
      });
    }

    if (validDetections < Math.max(2, Math.floor(totalFrames * 0.15))) {
      throw new Error(
        'Could not clearly detect a person in this video. Try a front-facing clip with good lighting and full body visible.'
      );
    }

    const baselineHipY = computeBaselineHipY(rawLandmarks);
    const rawFrames = rawLandmarks.map((lm, i) =>
      lm
        ? retargetLandmarksToPose(lm, frameTimes[i], {
            mirrorX,
            baselineHipY,
            motionStrength,
          })
        : { timeSec: frameTimes[i], armOverrideBlend: 1, stoolScale: 0 }
    );

    const smoothedFrames = smoothMotionFrames(rawFrames, smoothing);
    onProgress?.({ pct: 100, stage: 'Motion ready!', framesDone: totalFrames, totalFrames });

    return {
      id: `motion-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: clipName.trim() || file.name.replace(/\.[^.]+$/, '') || 'Custom Dance',
      sourceVideoName: file.name,
      durationSec,
      sampleFps: safeFps,
      motionType,
      mirrorX,
      hasAudio: true,
      createdAtMs: Date.now(),
      frames: smoothedFrames,
    };
  } finally {
    poseLandmarker?.close();
    video.src = '';
    URL.revokeObjectURL(videoUrl);
  }
}

/**
 * Decodes an uploaded video's audio track (when present) into a 60fps viseme timeline
 * so acting/singing/talking videos automatically lip-sync on the 3D character.
 */
export async function extractAudioVisemesFromVideo(
  file: File
): Promise<{ timeline: VisemeFrame[] | null; buffer: AudioBuffer | null }> {
  try {
    const buffer = await decodeAudioBlob(file);
    if (!buffer || buffer.duration <= 0.1) {
      return { timeline: null, buffer: null };
    }
    const timeline = analyzeAudioBufferToVisemeTimeline(buffer);
    return { timeline, buffer };
  } catch {
    return { timeline: null, buffer: null };
  }
}

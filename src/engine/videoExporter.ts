import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type {
  AspectRatio,
  BackgroundPreset,
  CharacterConfig,
  ExportQuality,
  MusicMood,
  ReactionType,
  SubtitleSegment,
  SubtitleSettings,
  VisemeFrame,
} from '../types/talk3d';
import { buildTalkingCharacter, type TalkingRigHandle } from './characterRig';
import { loadCustomGlbCharacter } from './gltfCharacterAdapter';
import { drawBackgroundTo2DContext } from './stageBackground';
import { sampleVisemeTimeline } from './lipSyncEngine';
import { mixVoiceAndMusic } from './backgroundMusic';
import { detectSoftwareWebGL } from './webglDetect';

export interface VideoExportOptions {
  character: CharacterConfig;
  reaction?: ReactionType;
  customGlbUrl?: string;
  background: BackgroundPreset;
  voiceBuffer: AudioBuffer;
  visemeTimeline: VisemeFrame[];
  aspectRatio: AspectRatio;
  quality: ExportQuality;
  subtitles: SubtitleSegment[];
  subtitleSettings: SubtitleSettings;
  musicMood: MusicMood;
  onProgress?: (pct: number, stageLabel: string) => void;
}

export interface VideoExportResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  width: number;
  height: number;
  durationSec: number;
  pipeline: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
}

export function getExportDimensions(
  aspectRatio: AspectRatio,
  quality: ExportQuality
): { width: number; height: number } {
  const is1080 = quality === '1080p';
  if (aspectRatio === '9:16') {
    return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    return is1080 ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function drawSubtitlesOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  subtitles: SubtitleSegment[],
  settings: SubtitleSettings
): void {
  if (!settings.enabled || subtitles.length === 0) return;

  const active = subtitles.find((s) => timeSec >= s.startSec && timeSec <= s.endSec);
  if (!active || !active.text.trim()) return;

  const baseSize = Math.round(Math.min(width, height) * (settings.fontSize === 'lg' ? 0.056 : settings.fontSize === 'sm' ? 0.036 : 0.045));
  ctx.save();
  ctx.font = `700 ${baseSize}px "Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Word wrap cleanly within 84% width
  const maxWidth = width * 0.84;
  const words = active.text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const lineHeight = baseSize * 1.32;
  const totalHeight = lines.length * lineHeight;
  const padX = baseSize * 0.65;
  const padY = baseSize * 0.4;

  let centerY = height * 0.84;
  if (settings.position === 'top') centerY = height * 0.14;
  else if (settings.position === 'center') centerY = height * 0.5;

  let maxLineW = 0;
  for (const line of lines) {
    maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
  }

  const boxW = Math.min(width * 0.92, maxLineW + padX * 2);
  const boxH = totalHeight + padY * 2;
  const boxX = (width - boxW) / 2;
  const boxY = centerY - boxH / 2;

  // High-contrast readable backdrop box
  ctx.fillStyle = settings.backgroundColor || 'rgba(15, 23, 42, 0.78)';
  const radius = Math.min(18, baseSize * 0.4);
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, radius);
  ctx.fill();

  // Crisp stroke + foreground text
  ctx.lineWidth = Math.max(2, baseSize * 0.08);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillStyle = settings.color || '#FFFFFF';

  lines.forEach((line, idx) => {
    const y = boxY + padY + lineHeight * (idx + 0.5);
    ctx.strokeText(line, width / 2, y);
    ctx.fillText(line, width / 2, y);
  });
  ctx.restore();
}

async function createExportScene(
  character: CharacterConfig,
  customGlbUrl: string | undefined,
  width: number,
  height: number,
  aspectRatio: AspectRatio
) {
  const isSoftwareGl = detectSoftwareWebGL();
  const webglCanvas = document.createElement('canvas');
  webglCanvas.width = width;
  webglCanvas.height = height;

  const renderer = new THREE.WebGLRenderer({
    canvas: webglCanvas,
    antialias: !isSoftwareGl,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Studio 3-point lighting rig matching live preview
  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.9);
  keyLight.position.set(2.4, 3.6, 3.8);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xffe4e6, 0.55);
  fillLight.position.set(-2.2, 1.3, 2.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.2);
  rimLight.position.set(-2.8, 2.6, -2.5);
  scene.add(rimLight);

  let rig: TalkingRigHandle;
  if (customGlbUrl) {
    rig = await loadCustomGlbCharacter(customGlbUrl);
  } else {
    rig = buildTalkingCharacter(character, isSoftwareGl);
  }
  scene.add(rig.root);

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
  if (aspectRatio === '9:16') {
    camera.position.set(0, 1.48, 4.3);
  } else if (aspectRatio === '1:1') {
    camera.position.set(0, 1.45, 3.55);
  } else {
    camera.position.set(0, 1.46, 3.25);
  }
  camera.lookAt(0, 1.32, 0);
  camera.updateProjectionMatrix();

  return {
    webglCanvas,
    renderer,
    scene,
    camera,
    rig,
    dispose: () => {
      rig.dispose();
      envTex.dispose();
      renderer.dispose();
    },
  };
}

async function probeWebCodecsMp4Support(
  width: number,
  height: number
): Promise<{ videoCodec: string; audioCodec: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') {
    return null;
  }

  const videoCodecs = ['avc1.640028', 'avc1.4d0028', 'avc1.42001f'];
  let matchedVideo: string | null = null;
  for (const codec of videoCodecs) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: width >= 1080 ? 5_000_000 : 2_800_000,
        framerate: 30,
      });
      if (support.supported) {
        matchedVideo = codec;
        break;
      }
    } catch {
      // Try next profile
    }
  }
  if (!matchedVideo) return null;

  try {
    const audioSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    if (!audioSupport.supported) return null;
  } catch {
    return null;
  }

  return { videoCodec: matchedVideo, audioCodec: 'mp4a.40.2' };
}

/**
 * Generates a real downloadable video containing synchronized 3D character animation,
 * original user voice audio (+ optional background music), custom background, and subtitles.
 */
export async function exportTalkingAvatarVideo(
  options: VideoExportOptions
): Promise<VideoExportResult> {
  const {
    character,
    reaction,
    customGlbUrl,
    background,
    voiceBuffer,
    visemeTimeline,
    aspectRatio,
    quality,
    subtitles,
    subtitleSettings,
    musicMood,
    onProgress,
  } = options;

  const isSoftwareGl = detectSoftwareWebGL();
  // Cap resolution safely on low-memory/software WebGL devices while preserving aspect ratio
  const effectiveQuality: ExportQuality = isSoftwareGl ? '720p' : quality;
  let { width, height } = getExportDimensions(aspectRatio, effectiveQuality);
  // Ensure even dimensions required by H.264 encoders
  width = width - (width % 2);
  height = height - (height % 2);

  const fps = 30;
  const durationSec = Math.max(0.5, voiceBuffer.duration);

  onProgress?.(5, 'Mixing original voice audio...');
  const mixedAudio = await mixVoiceAndMusic(voiceBuffer, musicMood);

  onProgress?.(12, 'Preparing 3D studio stage...');
  const exportScene = await createExportScene(character, customGlbUrl, width, height, aspectRatio);

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const ctx = compositeCanvas.getContext('2d')!;

  const renderCompositeFrame = (timeSec: number, dt: number) => {
    const frameSample = sampleVisemeTimeline(visemeTimeline, timeSec, fps);
    const isSpeaking = timeSec < durationSec && frameSample.isSpeech;

    exportScene.rig.update(
      {
        timeSec,
        isSpeaking,
        energy: frameSample.energy,
        onsetStrength: frameSample.onsetStrength,
        visemes: frameSample.weights,
        reaction,
      },
      dt
    );
    exportScene.renderer.render(exportScene.scene, exportScene.camera);

    drawBackgroundTo2DContext(ctx, width, height, background, timeSec);
    ctx.drawImage(exportScene.webglCanvas, 0, 0, width, height);
    drawSubtitlesOnCanvas(ctx, width, height, timeSec, subtitles, subtitleSettings);
  };

  try {
    // 1. Primary pipeline: Genuine MP4 via WebCodecs H.264 + AAC + mp4-muxer
    const codecs = await probeWebCodecsMp4Support(width, height);
    if (codecs && typeof VideoFrame !== 'undefined' && typeof AudioData !== 'undefined') {
      onProgress?.(18, 'Encoding MP4 (H.264 + AAC)...');
      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height,
        },
        audio: {
          codec: 'aac',
          numberOfChannels: 2,
          sampleRate: mixedAudio.sampleRate,
        },
        fastStart: 'in-memory',
      });

      let encoderError: Error | null = null;

      const videoEncoder = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: (e) => {
          encoderError = e instanceof Error ? e : new Error(String(e));
        },
      });
      videoEncoder.configure({
        codec: codecs.videoCodec,
        width,
        height,
        bitrate: width >= 1080 ? 5_000_000 : 2_800_000,
        framerate: fps,
      });

      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => {
          encoderError = e instanceof Error ? e : new Error(String(e));
        },
      });
      audioEncoder.configure({
        codec: codecs.audioCodec,
        sampleRate: mixedAudio.sampleRate,
        numberOfChannels: 2,
        bitrate: 128_000,
      });

      // Encode original voice + music audio in clean planar Float32 chunks
      const leftCh = mixedAudio.getChannelData(0);
      const rightCh = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : leftCh;
      const chunkFrames = 4096;
      for (let offset = 0; offset < mixedAudio.length; offset += chunkFrames) {
        if (encoderError) throw encoderError;
        const count = Math.min(chunkFrames, mixedAudio.length - offset);
        const planar = new Float32Array(count * 2);
        planar.set(leftCh.subarray(offset, offset + count), 0);
        planar.set(rightCh.subarray(offset, offset + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate: mixedAudio.sampleRate,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset / mixedAudio.sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
      }

      // Render & encode every 30fps frame deterministically
      const totalFrames = Math.max(1, Math.ceil(durationSec * fps));
      const frameDurationUs = Math.round(1_000_000 / fps);

      for (let f = 0; f < totalFrames; f++) {
        if (encoderError) throw encoderError;
        const timeSec = f / fps;
        renderCompositeFrame(timeSec, 1 / fps);

        const frame = new VideoFrame(compositeCanvas, {
          timestamp: f * frameDurationUs,
          duration: frameDurationUs,
        });
        videoEncoder.encode(frame, { keyFrame: f % 60 === 0 });
        frame.close();

        // Keep UI responsive & report accurate progress
        if (f % 6 === 0) {
          const pct = 20 + Math.round((f / totalFrames) * 72);
          onProgress?.(pct, `Rendering 3D frames (${f + 1}/${totalFrames})...`);
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      onProgress?.(94, 'Finalizing MP4 container...');
      await videoEncoder.flush();
      await audioEncoder.flush();
      videoEncoder.close();
      audioEncoder.close();
      muxer.finalize();

      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      onProgress?.(100, 'MP4 video ready!');
      return {
        blob,
        mimeType: 'video/mp4',
        extension: 'mp4',
        width,
        height,
        durationSec,
        pipeline: 'webcodecs-mp4',
      };
    }

    // 2. Reliable Fallback Pipeline: MediaRecorder + Canvas Capture + Real-Time Web Audio Stream
    onProgress?.(18, 'Recording synchronized video stream...');
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    const dest = audioCtx.createMediaStreamDestination();
    const audioSource = audioCtx.createBufferSource();
    audioSource.buffer = mixedAudio;
    audioSource.connect(dest);

    const videoStream = compositeCanvas.captureStream(fps);
    const combinedStream = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...dest.stream.getAudioTracks(),
    ]);

    const preferredTypes = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    let chosenMime = 'video/webm';
    for (const t of preferredTypes) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) {
        chosenMime = t;
        break;
      }
    }

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      mimeType: chosenMime,
      videoBitsPerSecond: width >= 1080 ? 4_500_000 : 2_600_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: chosenMime }));
      };
    });

    // Draw initial frame before starting
    renderCompositeFrame(0, 1 / fps);
    recorder.start(200);
    const startPerf = performance.now();
    audioSource.start(0);

    await new Promise<void>((resolve) => {
      let lastT = 0;
      const stepFrame = () => {
        const elapsedSec = (performance.now() - startPerf) / 1000;
        const dt = Math.max(0.008, elapsedSec - lastT);
        lastT = elapsedSec;
        renderCompositeFrame(Math.min(elapsedSec, durationSec), dt);

        const pct = 20 + Math.min(76, Math.round((elapsedSec / durationSec) * 76));
        onProgress?.(pct, `Capturing video (${elapsedSec.toFixed(1)}s / ${durationSec.toFixed(1)}s)...`);

        if (elapsedSec < durationSec + 0.12) {
          requestAnimationFrame(stepFrame);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(stepFrame);
    });

    recorder.stop();
    try {
      audioSource.stop();
    } catch {
      // Already ended
    }
    const blob = await donePromise;
    await audioCtx.close().catch(() => {});

    const isMp4 = chosenMime.startsWith('video/mp4');
    onProgress?.(100, isMp4 ? 'MP4 video ready!' : 'WebM video ready!');
    return {
      blob,
      mimeType: chosenMime,
      extension: isMp4 ? 'mp4' : 'webm',
      width,
      height,
      durationSec,
      pipeline: isMp4 ? 'mediarecorder-mp4' : 'mediarecorder-webm',
    };
  } finally {
    exportScene.dispose();
  }
}

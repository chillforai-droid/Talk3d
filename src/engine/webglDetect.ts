import * as THREE from 'three';

let cachedIsSoftwareGl: boolean | null = null;
let cachedWebGlAvailable: boolean | null = null;

function probeWebGl(): { available: boolean; isSoftware: boolean } {
  if (cachedWebGlAvailable !== null && cachedIsSoftwareGl !== null) {
    return { available: cachedWebGlAvailable, isSoftware: cachedIsSoftwareGl };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false })) as
      | WebGL2RenderingContext
      | WebGLRenderingContext
      | null;
    if (!gl) {
      cachedWebGlAvailable = false;
      cachedIsSoftwareGl = true;
      return { available: false, isSoftware: true };
    }
    cachedWebGlAvailable = true;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      cachedIsSoftwareGl = false;
    }
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Ignore release errors on sandboxed mobile drivers
    }
    return { available: cachedWebGlAvailable, isSoftware: cachedIsSoftwareGl };
  } catch {
    cachedWebGlAvailable = false;
    cachedIsSoftwareGl = true;
    return { available: false, isSoftware: true };
  }
}

export function isWebGlAvailable(): boolean {
  return probeWebGl().available;
}

export function detectSoftwareWebGL(): boolean {
  return probeWebGl().isSoftware;
}

export interface ResilientRendererOptions {
  canvas?: HTMLCanvasElement;
  antialias?: boolean;
  alpha?: boolean;
  preserveDrawingBuffer?: boolean;
  powerPreference?: WebGLPowerPreference;
}

/**
 * Creates a Three.js WebGLRenderer with progressive fallbacks for constrained mobile GPUs
 * (such as Android ARM Mali-G52 where ANGLE can reject high-performance/MSAA contexts with
 * "BindToCurrentSequence failed"). Never throws—returns null if WebGL is unavailable.
 */
export function createResilientWebGLRenderer(
  options: ResilientRendererOptions = {}
): THREE.WebGLRenderer | null {
  const attempts: Array<{
    antialias: boolean;
    powerPreference: WebGLPowerPreference;
    preferWebGl1: boolean;
  }> = [
    {
      antialias: Boolean(options.antialias),
      powerPreference: options.powerPreference ?? 'default',
      preferWebGl1: false,
    },
    {
      antialias: false,
      powerPreference: 'default',
      preferWebGl1: false,
    },
    {
      antialias: false,
      powerPreference: 'default',
      preferWebGl1: true,
    },
  ];

  const baseAlpha = options.alpha ?? false;
  const basePreserve = options.preserveDrawingBuffer ?? false;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    // Use a fresh canvas on retry so a failed context binding never poisons subsequent attempts
    const targetCanvas = i === 0 && options.canvas ? options.canvas : document.createElement('canvas');
    if (options.canvas && targetCanvas !== options.canvas) {
      targetCanvas.width = options.canvas.width || 300;
      targetCanvas.height = options.canvas.height || 150;
    }
    try {
      let context: WebGLRenderingContext | WebGL2RenderingContext | undefined;
      if (attempt.preferWebGl1) {
        const ctx1 = targetCanvas.getContext('webgl', {
          alpha: baseAlpha,
          antialias: false,
          preserveDrawingBuffer: basePreserve,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        });
        if (!ctx1) continue;
        context = ctx1;
      }
      return new THREE.WebGLRenderer({
        canvas: targetCanvas,
        context,
        antialias: attempt.antialias,
        alpha: baseAlpha,
        preserveDrawingBuffer: basePreserve,
        powerPreference: attempt.powerPreference,
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      // Try next safer fallback
    }
  }
  return null;
}

/**
 * Software-WebGL safe frame pacer using fenceSync so CPU software renderers
 * never starve the main thread or freeze UI interactions.
 */
export function scheduleAfterDraw(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  onTimerId: (id: number) => void,
  pauseMs = 80
): void {
  const gl = renderer.getContext() as WebGL2RenderingContext | WebGLRenderingContext;
  if ('fenceSync' in gl && typeof gl.fenceSync === 'function') {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!sync) {
        onTimerId(window.setTimeout(cb, pauseMs));
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        onTimerId(window.setTimeout(poll, 5));
      } else {
        gl.deleteSync(sync);
        onTimerId(window.setTimeout(cb, pauseMs));
      }
    };
    onTimerId(window.setTimeout(poll, 5));
  } else {
    onTimerId(window.setTimeout(cb, pauseMs));
  }
}

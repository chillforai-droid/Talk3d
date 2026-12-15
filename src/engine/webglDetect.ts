import * as THREE from 'three';

let cachedIsSoftwareGl: boolean | null = null;
let cachedWebGlAvailable: boolean | null = null;

export function isWebGlAvailable(): boolean {
  if (cachedWebGlAvailable !== null) return cachedWebGlAvailable;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    cachedWebGlAvailable = Boolean(gl);
    if (gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cachedWebGlAvailable = false;
  }
  return cachedWebGlAvailable;
}

export function detectSoftwareWebGL(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedIsSoftwareGl;
  } catch {
    cachedIsSoftwareGl = true;
    return true;
  }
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

import * as THREE from 'three';
import { MediaItem } from '../types';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function configureColorTexture(tex: THREE.Texture, maxAnisotropy = 4): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createVideoElement(url: string, muted = true): HTMLVideoElement {
  const vid = document.createElement('video');
  vid.crossOrigin = 'anonymous';
  vid.loop = true;
  vid.muted = muted;
  vid.defaultMuted = muted;
  vid.playsInline = true;
  vid.autoplay = true;
  vid.preload = 'auto';
  if (muted) vid.setAttribute('muted', '');
  vid.setAttribute('playsinline', '');
  vid.src = url;
  return vid;
}

export function ensureMediaTexture(m: MediaItem, maxAnisotropy = 4): THREE.Texture | null {
  if (m.texture) return m.texture;

  if (m.type === 'video' && m.url) {
    let vid: HTMLVideoElement;
    if (m.element && m.element instanceof HTMLVideoElement) {
      vid = m.element;
    } else {
      vid = createVideoElement(m.url, m.muted ?? true);
      m.element = vid;
    }
    if (!m.userPaused && vid.paused) {
      vid.play().catch(() => {});
    }
    vid.onloadedmetadata = () => {
      if (vid.videoWidth && vid.videoHeight) {
        m.aspect = vid.videoWidth / vid.videoHeight;
      }
      if (!m.userPaused && vid.paused) {
        vid.play().catch(() => {});
      }
    };
    const tex = new THREE.VideoTexture(vid);
    tex.format = THREE.RGBAFormat;
    configureColorTexture(tex, maxAnisotropy);
    m.texture = tex;
    return tex;
  }

  if (m.type === 'image' && m.url) {
    const tex = new THREE.TextureLoader().load(m.url, (loaded) => {
      const img = loaded.image as HTMLImageElement | undefined;
      if (img && img.width && img.height) {
        m.aspect = img.width / img.height;
      }
    });
    configureColorTexture(tex, maxAnisotropy);
    m.texture = tex;
    return tex;
  }

  return null;
}

export function disposeObject3DGroup(group: THREE.Group, preserveFirst = false): void {
  const startIdx = preserveFirst ? 1 : 0;
  while (group.children.length > startIdx) {
    const child = group.children[startIdx];
    group.remove(child);
    if ((child as THREE.Mesh).geometry) {
      (child as THREE.Mesh).geometry.dispose();
    }
    const mat = (child as THREE.Mesh).material;
    if (mat) {
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else {
        mat.dispose();
      }
    }
  }
}

export function buildGeneratorTextures(
  creators: {
    checker: () => HTMLCanvasElement;
    smpte: () => HTMLCanvasElement;
    target: () => HTMLCanvasElement;
    cyber: (time: number) => HTMLCanvasElement;
  },
  maxAnisotropy = 4
): {
  checker: THREE.CanvasTexture;
  cyberCanvas: HTMLCanvasElement;
  map: Record<string, THREE.CanvasTexture>;
  dispose: () => void;
} {
  const chTex = new THREE.CanvasTexture(creators.checker());
  configureColorTexture(chTex, maxAnisotropy);

  const smpteTex = new THREE.CanvasTexture(creators.smpte());
  configureColorTexture(smpteTex, maxAnisotropy);

  const targetTex = new THREE.CanvasTexture(creators.target());
  configureColorTexture(targetTex, maxAnisotropy);

  const cyberCanvas = creators.cyber(0);
  const cyberTex = new THREE.CanvasTexture(cyberCanvas);
  configureColorTexture(cyberTex, maxAnisotropy);

  const map: Record<string, THREE.CanvasTexture> = {
    checkerboard: chTex,
    checker: chTex,
    smpte: smpteTex,
    target: targetTex,
    cyber: cyberTex,
  };

  return {
    checker: chTex,
    cyberCanvas,
    map,
    dispose: () => {
      chTex.dispose();
      smpteTex.dispose();
      targetTex.dispose();
      cyberTex.dispose();
    },
  };
}

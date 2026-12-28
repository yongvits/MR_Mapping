import * as THREE from 'three';
import type { LayerData, MediaItem, OutputResolution } from '../types';
import { buildCoonsGeometry } from './bezierMath';
import { disposeObject3DGroup, ensureMediaTexture } from './mediaUtils';

export const DEFAULT_OUTPUT: OutputResolution = { width: 1920, height: 1080 };
export const OUTPUT_PRESETS = [
  { label: 'HD · 1280 × 720', width: 1280, height: 720 },
  { label: 'Full HD · 1920 × 1080', ...DEFAULT_OUTPUT },
  { label: 'UHD 4K · 3840 × 2160', width: 3840, height: 2160 },
  { label: 'Portrait · 1080 × 1920', width: 1080, height: 1920 },
  { label: 'Square · 1080 × 1080', width: 1080, height: 1080 },
];
export function validOutput(value: unknown): value is OutputResolution {
  const r = value as OutputResolution | undefined;
  return !!r && Number.isInteger(r.width) && Number.isInteger(r.height) &&
    r.width >= 64 && r.height >= 64 && r.width <= 4096 && r.height <= 4096 &&
    r.width * r.height <= 4096 * 2160;
}
export function normalizeOutput(value: unknown): OutputResolution {
  return validOutput(value) ? { width: value.width, height: value.height } : { ...DEFAULT_OUTPUT };
}
export function outputBounds(r: OutputResolution) {
  return { halfWidth: 10 * r.width / r.height, halfHeight: 10 };
}
export function createOutputCamera(r: OutputResolution) {
  const b = outputBounds(r);
  const camera = new THREE.OrthographicCamera(-b.halfWidth, b.halfWidth, b.halfHeight, -b.halfHeight, 0.1, 1000);
  camera.position.z = 100;
  camera.updateMatrixWorld();
  return camera;
}
export function fitOutputRect(w: number, h: number, r: OutputResolution) {
  const scale = Math.min(w / r.width, h / r.height);
  const width = Math.max(1, Math.floor(r.width * scale));
  const height = Math.max(1, Math.floor(r.height * scale));
  return { x: Math.floor((w - width)/2), y: Math.floor((h - height)/2), width, height };
}
type TextureResolver = (layer: LayerData) => {texture: THREE.Texture | null; aspect: number};
export function rebuildCleanOutput(group: THREE.Group, layers: LayerData[], resolve: TextureResolver) {
  disposeObject3DGroup(group);
  layers.forEach((layer, index) => {
    if (layer.visible === false) return;
    const { texture, aspect } = resolve(layer);
    const { geometry } = buildCoonsGeometry(layer, 'OUTPUT', aspect, 24);
    const mat = layer.isMask
      ? new THREE.MeshBasicMaterial({color: 0x000000, side: THREE.DoubleSide})
      : new THREE.MeshBasicMaterial({map: texture, color: texture ? 0xffffff : 0x000000,
          side: THREE.DoubleSide, transparent: true, opacity: layer.opacity ?? 1,
          blending: layer.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
          depthWrite: layer.blendMode !== 'additive'});
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.z = (layer.isMask ? 5 : 0) + index * 0.02;
    group.add(mesh);
  });
}

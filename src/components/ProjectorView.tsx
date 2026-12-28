import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LayerData, MediaItem, PlaybackState, ProjectData } from '../types';
import { buildCoonsGeometry } from '../lib/bezierMath';
import { DB } from '../lib/indexedDB';
import {
  createCheckerboardCanvas,
  createCyberPulseCanvas,
  createSMPTEBarsCanvas,
  createTargetAlignmentCanvas,
  drawCyberPulseCanvas,
} from '../lib/generators';
import {
  buildGeneratorTextures,
  detectSoftwareWebGL,
  disposeObject3DGroup,
  ensureMediaTexture,
} from '../lib/mediaUtils';

export const ProjectorView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<LayerData[]>([]);
  const [mediaPool, setMediaPool] = useState<Record<string, MediaItem>>({});
  const [showHint, setShowHint] = useState<boolean>(true);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const groupRef = useRef<THREE.Group>(new THREE.Group());
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const genBundleRef = useRef<ReturnType<typeof buildGeneratorTextures> | null>(null);
  const maxAnisoRef = useRef<number>(4);

  const mediaPoolRef = useRef<Record<string, MediaItem>>(mediaPool);
  const layersRef = useRef<LayerData[]>(layers);
  const objectUrlsRef = useRef<string[]>([]);

  mediaPoolRef.current = mediaPool;
  layersRef.current = layers;

  // Hide subtle hint after a few seconds
  useEffect(() => {
    const t = window.setTimeout(() => setShowHint(false), 4500);
    return () => window.clearTimeout(t);
  }, []);

  // Sync helper: load state + media blobs from IndexedDB
  const hydrateFromDB = async () => {
    const saved = await DB.load();
    if (!saved || !saved.data) return;

    try {
      const data: ProjectData = JSON.parse(saved.data);
      setLayers(data.layers || []);

      const meta = data.mediaPoolMeta || {};
      const nextPool: Record<string, MediaItem> = { ...mediaPoolRef.current };

      // Restore generator entries from metadata
      Object.values(meta).forEach((m) => {
        if (m.type === 'generator' && !nextPool[m.id]) {
          nextPool[m.id] = {
            id: m.id,
            name: m.name,
            type: 'generator',
            generatorType: m.generatorType,
            aspect: m.aspect || 1,
            url: '',
          };
        }
      });

      // Restore uploaded image/video blobs
      if (saved.files) {
        Object.entries(saved.files).forEach(([id, blob]) => {
          if (nextPool[id]) {
            const info = meta[id];
            if (info) {
              nextPool[id].userPaused = info.userPaused;
              nextPool[id].muted = info.muted;
              if (nextPool[id].element instanceof HTMLVideoElement) {
                const vid = nextPool[id].element as HTMLVideoElement;
                vid.muted = info.muted ?? true;
                if (info.userPaused && !vid.paused) vid.pause();
                else if (!info.userPaused && vid.paused) vid.play().catch(() => {});
              }
            }
            return;
          }
          const info = meta[id];
          const url = URL.createObjectURL(blob);
          objectUrlsRef.current.push(url);
          const isVideo = info ? info.type === 'video' : blob.type.includes('video');
          const item: MediaItem = {
            id,
            name: info?.name || id,
            type: isVideo ? 'video' : 'image',
            url,
            aspect: info?.aspect || 1,
            blob,
            userPaused: info?.userPaused ?? false,
            muted: info?.muted ?? true,
          };
          ensureMediaTexture(item, maxAnisoRef.current);
          nextPool[id] = item;
        });
      }

      setMediaPool(nextPool);
    } catch (err) {
      console.error('Projector sync parse error:', err);
    }
  };

  // BroadcastChannel synchronization
  useEffect(() => {
    hydrateFromDB();

    const channel = new BroadcastChannel('mr_mapping_sync_v48');
    channel.postMessage({ type: 'request_sync' });

    channel.onmessage = async (event) => {
      const msg = event.data;
      if (msg.type === 'sync_fast' && msg.state?.layers) {
        setLayers(msg.state.layers);
      } else if (msg.type === 'sync_full_reload') {
        await hydrateFromDB();
      } else if (msg.type === 'playback_states' && Array.isArray(msg.states)) {
        (msg.states as PlaybackState[]).forEach((s) => {
          const m = mediaPoolRef.current[s.id];
          if (m && m.element instanceof HTMLVideoElement) {
            m.userPaused = s.paused;
            m.muted = s.muted;
            m.element.muted = s.muted;
            if (s.paused && !m.element.paused) {
              m.element.pause();
            } else if (!s.paused && m.element.paused) {
              m.element.play().catch(() => {});
            }
            if (Math.abs(m.element.currentTime - s.currentTime) > 0.75) {
              try {
                m.element.currentTime = s.currentTime;
              } catch {
                // ignore seek errors before metadata loads
              }
            }
          }
        });
      }
    };

    return () => {
      channel.close();
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, []);

  // Initialize Three.js Renderer ONCE
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.add(groupRef.current);
    sceneRef.current = scene;

    const camera = new THREE.OrthographicCamera(-10 * aspect, 10 * aspect, 10, -10, 0.1, 1000);
    camera.position.z = 100;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    maxAnisoRef.current = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    genBundleRef.current = buildGeneratorTextures(
      {
        checker: createCheckerboardCanvas,
        smpte: createSMPTEBarsCanvas,
        target: createTargetAlignmentCanvas,
        cyber: createCyberPulseCanvas,
      },
      maxAnisoRef.current
    );

    const handleResize = () => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const asp = w / h;
      camera.left = -10 * asp;
      camera.right = 10 * asp;
      camera.top = 10;
      camera.bottom = -10;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    let animId = 0;
    let disposed = false;
    const startTime = performance.now();

    const hasActiveCyber = () =>
      layersRef.current.some((ly) => {
        if (ly.visible === false || !ly.mediaId) return false;
        const m = mediaPoolRef.current[ly.mediaId];
        return m?.type === 'generator' && (m.generatorType || '').toLowerCase() === 'cyber';
      });

    const tick = () => {
      if (disposed) return;
      const elapsed = (performance.now() - startTime) * 0.001;

      if (genBundleRef.current && hasActiveCyber()) {
        drawCyberPulseCanvas(genBundleRef.current.cyberCanvas, elapsed);
        genBundleRef.current.map['cyber'].needsUpdate = true;
      }

      (Object.values(mediaPoolRef.current) as MediaItem[]).forEach((m) => {
        if (m.type === 'video' && m.element instanceof HTMLVideoElement) {
          if (!m.userPaused && m.element.paused && m.element.readyState >= 2) {
            m.element.play().catch(() => {});
          }
          if (m.texture && m.element.readyState >= 2) {
            m.texture.needsUpdate = true;
          }
        }
      });

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        animId = window.setTimeout(tick, 80);
      } else {
        animId = requestAnimationFrame(tick);
      }
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      window.clearTimeout(animId);
      window.removeEventListener('resize', handleResize);
      disposeObject3DGroup(groupRef.current);
      genBundleRef.current?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Rebuild meshes when layers or media change
  useEffect(() => {
    if (!sceneRef.current) return;
    disposeObject3DGroup(groupRef.current);

    layers.forEach((layer, layerIdx) => {
      if (layer.visible === false) return;

      let tex: THREE.Texture | null = null;
      let aspect = 1.0;

      if (!layer.isMask && layer.mediaId && mediaPool[layer.mediaId]) {
        const m = mediaPool[layer.mediaId];
        aspect = m.aspect && isFinite(m.aspect) && m.aspect > 0.05 ? m.aspect : 1.0;
        if (m.type === 'generator') {
          const genKey = (m.generatorType || 'checkerboard').toLowerCase();
          tex = genBundleRef.current?.map[genKey] || genBundleRef.current?.checker || null;
          if (genKey === 'smpte') aspect = 16 / 9;
        } else {
          tex = m.texture || ensureMediaTexture(m, maxAnisoRef.current);
        }
      }

      const { geometry } = buildCoonsGeometry(layer, 'OUTPUT', aspect, 24);
      const mat = layer.isMask
        ? new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide })
        : new THREE.MeshBasicMaterial({
            map: tex,
            color: tex ? 0xffffff : 0x000000,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: layer.opacity ?? 1.0,
            blending: layer.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
            depthWrite: layer.blendMode !== 'additive',
          });

      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.z = (layer.isMask ? 5 : 0) + layerIdx * 0.02;
      groupRef.current.add(mesh);
    });
  }, [layers, mediaPool]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      onDoubleClick={toggleFullscreen}
      className="w-screen h-screen bg-black cursor-none overflow-hidden relative select-none"
    >
      <div ref={canvasHostRef} className="w-full h-full" />
      {showHint && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-md bg-[#111318]/90 border border-[#262A35] text-xs text-[#94A3B8] pointer-events-none">
          Projector Output · Double-click for fullscreen
        </div>
      )}
    </div>
  );
};

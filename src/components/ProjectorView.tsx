import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LayerData, MediaItem, OutputResolution, PlaybackState, ProjectData } from '../types';
import { DEFAULT_OUTPUT, normalizeOutput, createOutputCamera, fitOutputRect, outputBounds, rebuildCleanOutput } from '../lib/outputFrame';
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
  const [outputResolution, setOutputResolution] = useState<OutputResolution>({...DEFAULT_OUTPUT});
  const [checkerActive, setCheckerActive] = useState(false);
  const resolutionRef = useRef(outputResolution);
  resolutionRef.current = outputResolution;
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
      setOutputResolution(normalizeOutput(data.outputResolution));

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
        setOutputResolution(normalizeOutput(msg.state.outputResolution));
        if (typeof msg.state.checkerActive === 'boolean') setCheckerActive(msg.state.checkerActive);
      } else if (msg.type === 'sync_full_reload') {
        await hydrateFromDB();
        if (msg.state?.outputResolution) setOutputResolution(normalizeOutput(msg.state.outputResolution));
        if (typeof msg.state?.checkerActive === 'boolean') setCheckerActive(msg.state.checkerActive);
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
    const {width, height} = resolutionRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.add(groupRef.current);
    sceneRef.current = scene;

    const camera = createOutputCamera(resolutionRef.current);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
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
      const rect = fitOutputRect(host.clientWidth, host.clientHeight, resolutionRef.current);
      Object.assign(renderer.domElement.style, {position:'absolute', left:rect.x+'px', top:rect.y+'px', width:rect.width+'px',height:rect.height+'px'});
    };
    handleResize();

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

  // Resolution is scene geometry, not viewport size. CSS only fits the exact output surface.
  useEffect(() => {
    const renderer = rendererRef.current, camera = cameraRef.current, host = canvasHostRef.current;
    if (!renderer || !camera || !host) return;
    const b = outputBounds(outputResolution);
    camera.left = -b.halfWidth; camera.right = b.halfWidth; camera.top = b.halfHeight; camera.bottom = -b.halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(outputResolution.width, outputResolution.height, false);
    const rect = fitOutputRect(host.clientWidth, host.clientHeight, outputResolution);
    Object.assign(renderer.domElement.style,{position:'absolute',left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'});
  }, [outputResolution.width, outputResolution.height]);

  useEffect(() => {
    if (!sceneRef.current) return;
    rebuildCleanOutput(groupRef.current, layers, layer => {
      const m = layer.mediaId ? mediaPool[layer.mediaId] : undefined;
      const aspect = m?.aspect && isFinite(m.aspect) && m.aspect > .05 ? m.aspect : 1;
      if (checkerActive) return {texture: genBundleRef.current?.checker || null, aspect};
      if (!m) return {texture:null, aspect};
      if(m.type === 'generator'){
        const genKey=(m.generatorType || 'checkerboard').toLowerCase();
        return {texture:genBundleRef.current?.map[genKey] || genBundleRef.current?.checker || null,aspect};
      }
      return {texture:m.texture || ensureMediaTexture(m,maxAnisoRef.current),aspect};
    });
  },[layers,mediaPool,checkerActive]);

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
          Projector Output · {outputResolution.width} × {outputResolution.height} · Double-click for fullscreen
        </div>
      )}
    </div>
  );
};

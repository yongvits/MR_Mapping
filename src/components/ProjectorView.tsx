import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LayerData, ProjectData, MediaItem } from '../types';
import { evalCoons, evalEdgeBezier, getEdges, NodeLike } from '../lib/bezierMath';
import { DB } from '../lib/indexedDB';
import { createCheckerboardCanvas } from '../lib/generators';

export const ProjectorView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<LayerData[]>([]);
  const [mediaPool, setMediaPool] = useState<Record<string, MediaItem>>({});

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const layersMapRef = useRef<Map<number, { mesh: THREE.Mesh; geometry: THREE.PlaneGeometry; material: THREE.MeshBasicMaterial }>>(new Map());

  // Load project state initially
  useEffect(() => {
    const channel = new BroadcastChannel('mr_mapping_sync_v48');

    // Request full sync from main window
    channel.postMessage({ type: 'request_sync' });

    channel.onmessage = async (event) => {
      const msg = event.data;
      if (msg.type === 'sync_full_reload' || msg.type === 'sync_fast') {
        const saved = await DB.load();
        if (saved && saved.data) {
          try {
            const data: ProjectData = JSON.parse(saved.data);
            setLayers(data.layers);
          } catch (e) {
            console.error('Projector sync parse error:', e);
          }
        }
      } else if (msg.type === 'playback_states') {
        msg.states.forEach((s: any) => {
          const m = mediaPool[s.id];
          if (m && m.element && m.element instanceof HTMLVideoElement) {
            m.element.muted = s.muted;
            if (s.paused && !m.element.paused) m.element.pause();
            else if (!s.paused && m.element.paused) m.element.play().catch(() => {});
          }
        });
      }
    };

    return () => {
      channel.close();
    };
  }, []);

  // Initialize Three.js Orthographic Renderer for Projector Screen
  useEffect(() => {
    if (!containerRef.current) return;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    sceneRef.current = scene;

    const camera = new THREE.OrthographicCamera(-10 * aspect, 10 * aspect, 10, -10, 0.1, 1000);
    camera.position.z = 100;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const asp = w / h;
      camera.left = -10 * asp;
      camera.right = 10 * asp;
      camera.top = 10;
      camera.bottom = -10;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    let animId: number;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      if (rendererRef.current && rendererRef.current.domElement) {
        rendererRef.current.domElement.remove();
      }
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
    }
  };

  return (
    <div
      ref={containerRef}
      onDoubleClick={toggleFullscreen}
      className="w-screen h-screen bg-black cursor-none overflow-hidden relative"
    >
      <div className="absolute bottom-2 left-2 text-[10px] text-neutral-600 opacity-20 pointer-events-none font-mono">
        MR MAPPING PROJECTOR OUTPUT (Double click for Fullscreen)
      </div>
    </div>
  );
};

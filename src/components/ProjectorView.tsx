import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { LayerData, ProjectData, MediaItem } from '../types';
import { evalCoons, evalEdgeBezier, getEdges, NodeLike } from '../lib/bezierMath';
import { DB } from '../lib/indexedDB';
import {
  createCheckerboardCanvas,
  createSMPTEBarsCanvas,
  createTargetAlignmentCanvas,
  createCyberPulseCanvas,
} from '../lib/generators';

export const ProjectorView: React.FC = () => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState<LayerData[]>([]);
  const [mediaPool, setMediaPool] = useState<Record<string, MediaItem>>({});

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const generatorTexturesRef = useRef<Record<string, THREE.CanvasTexture>>({});

  const mediaPoolRef = useRef<Record<string, MediaItem>>(mediaPool);
  useEffect(() => {
    mediaPoolRef.current = mediaPool;
  }, [mediaPool]);

  // Generator textures initialization
  useEffect(() => {
    const chTex = new THREE.CanvasTexture(createCheckerboardCanvas());
    chTex.wrapS = THREE.RepeatWrapping; chTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['checkerboard'] = chTex;
    generatorTexturesRef.current['checker'] = chTex;

    const smpteTex = new THREE.CanvasTexture(createSMPTEBarsCanvas());
    smpteTex.wrapS = THREE.RepeatWrapping; smpteTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['smpte'] = smpteTex;

    const targetTex = new THREE.CanvasTexture(createTargetAlignmentCanvas());
    targetTex.wrapS = THREE.RepeatWrapping; targetTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['target'] = targetTex;

    const cyberTex = new THREE.CanvasTexture(createCyberPulseCanvas(0));
    cyberTex.wrapS = THREE.RepeatWrapping; cyberTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['cyber'] = cyberTex;
  }, []);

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
          const m = mediaPoolRef.current[s.id];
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

  // Render & Rebuild Three.js Layer Objects when `layers` state changes
  useEffect(() => {
    if (!sceneRef.current) return;

    // Clear previous dynamic meshes
    while (sceneRef.current.children.length > 0) {
      sceneRef.current.remove(sceneRef.current.children[0]);
    }

    const segments = 24;

    layers.forEach((layer) => {
      if (layer.visible === false) return;

      const pts = layer.outPoints;
      const geo = new THREE.PlaneGeometry(1, 1, segments, segments);

      let mat: THREE.MeshBasicMaterial;
      if (layer.isMask) {
        mat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
      } else {
        let tex: THREE.Texture | null = null;
        if (layer.mediaId && mediaPoolRef.current[layer.mediaId]) {
          const m = mediaPoolRef.current[layer.mediaId];
          if (m.type === 'generator' && generatorTexturesRef.current[m.generatorType || '']) {
            tex = generatorTexturesRef.current[m.generatorType || ''];
          } else if (m.texture) {
            tex = m.texture;
          }
        }

        mat = new THREE.MeshBasicMaterial({
          map: tex,
          color: tex ? 0xffffff : 0x000000,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: layer.opacity ?? 1.0,
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = (layer.isMask ? 5 : 0) + layer.id * 0.01;

      const nodesLike = pts.map((p) => ({
        pos: new THREE.Vector3().fromArray(p.pos),
        h1: new THREE.Vector3().fromArray(p.h1),
        h2: new THREE.Vector3().fromArray(p.h2),
        type: p.type,
        isCorner: p.isCorner,
      }));

      const edges = getEdges(nodesLike as NodeLike[]);
      const posAttr = geo.attributes.position;
      const uvAttr = geo.attributes.uv;
      const wVerts = segments + 1;

      for (let i = 0; i < posAttr.count; i++) {
        const ix = i % wVerts;
        const iy = Math.floor(i / wVerts);
        const u = ix / segments;
        const v = 1 - iy / segments;

        const c1 = evalEdgeBezier(edges.E0, u);
        const c2 = evalEdgeBezier(edges.E1, v);
        const c3 = evalEdgeBezier(edges.E2, 1 - u);
        const c4 = evalEdgeBezier(edges.E3, 1 - v);

        const pt = evalCoons(u, v, c1, c2, c3, c4, nodesLike[0].pos, nodesLike[1].pos, nodesLike[2].pos, nodesLike[3].pos);
        posAttr.setXYZ(i, pt.x, pt.y, pt.z);
        if (!layer.isMask) {
          uvAttr.setXY(i, u, v);
        }
      }

      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geo.computeVertexNormals();
      sceneRef.current.add(mesh);
    });
  }, [layers, mediaPool]);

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

      // Update Video Textures
      (Object.values(mediaPoolRef.current) as MediaItem[]).forEach((m) => {
        if (m.type === 'video' && m.element && m.element instanceof HTMLVideoElement) {
          if (m.element.paused) {
            m.element.play().catch(() => {});
          }
          if (m.texture) {
            m.texture.needsUpdate = true;
          }
        }
      });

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

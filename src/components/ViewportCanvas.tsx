import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AppMode, LayerData, MediaItem, PointData } from '../types';
import {
  evalCoons,
  evalEdgeBezier,
  getEdges,
  cubicBezier,
  getClosestPointOnSegment,
} from '../lib/bezierMath';
import {
  createCheckerboardCanvas,
  createSMPTEBarsCanvas,
  createTargetAlignmentCanvas,
  createCyberPulseCanvas,
} from '../lib/generators';
import { FloatingNodeMenu } from './FloatingNodeMenu';

interface ViewportCanvasProps {
  mode: AppMode;
  showGuides: boolean;
  isPanMode: boolean;
  isMultiSelect: boolean;
  layers: LayerData[];
  activeLayerId: number | null;
  setActiveLayerId: (id: number) => void;
  updateLayers: (newLayers: LayerData[]) => void;
  mediaPool: Record<string, MediaItem>;
  isCheckerActive: boolean;
  onRecordStatusChange: (isRecording: boolean) => void;
  recordTriggerRef: React.MutableRefObject<(() => void) | null>;
  exportImageTriggerRef: React.MutableRefObject<(() => void) | null>;
  onHistoryChange: () => void;
  broadcastSync: (full?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  isUIHidden?: boolean;
}

export const ViewportCanvas: React.FC<ViewportCanvasProps> = ({
  mode,
  showGuides,
  isPanMode,
  isMultiSelect,
  layers,
  activeLayerId,
  setActiveLayerId,
  updateLayers,
  mediaPool,
  isCheckerActive,
  onRecordStatusChange,
  recordTriggerRef,
  exportImageTriggerRef,
  onHistoryChange,
  broadcastSync,
  onUndo,
  onRedo,
  isUIHidden = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);

  // Groups
  const outputGroupRef = useRef<THREE.Group>(new THREE.Group());
  const inputGroupRef = useRef<THREE.Group>(new THREE.Group());
  const inputBgMeshRef = useRef<THREE.Mesh | null>(null);

  // Textures
  const checkerTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const generatorTexturesRef = useRef<Record<string, THREE.CanvasTexture>>({});
  const scaleIconTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const rotateIconTextureRef = useRef<THREE.CanvasTexture | null>(null);

  // Interactive State
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const [selectedPointPos, setSelectedPointPos] = useState<{ x: number; y: number } | null>(null);

  const selectedNodesRef = useRef<number[]>([]);
  const isDraggingRef = useRef(false);
  const dragPartRef = useRef<string | null>(null);
  const dragStartOffsetRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const previousWorldPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const dragLayerIdRef = useRef<number | null>(null);

  const initialPtsRef = useRef<Array<{ pos: THREE.Vector3; h1: THREE.Vector3; h2: THREE.Vector3 }>>([]);
  const centerPointRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const initialScaleDistRef = useRef(1);
  const initialRotateAngleRef = useRef(0);

  const panStartRef = useRef<THREE.Vector2>(new THREE.Vector2());
  const lastTapTimeRef = useRef(0);
  const lastHitNodeRef = useRef<{ layerId: number; pointIdx: number } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const [isRecordingState, setIsRecordingState] = useState(false);

  // Initialize Generator Textures
  useEffect(() => {
    // Checker
    const chCvs = createCheckerboardCanvas();
    const chTex = new THREE.CanvasTexture(chCvs);
    chTex.wrapS = THREE.RepeatWrapping;
    chTex.wrapT = THREE.RepeatWrapping;
    checkerTextureRef.current = chTex;

    // SMPTE
    const smpteCvs = createSMPTEBarsCanvas();
    const smpteTex = new THREE.CanvasTexture(smpteCvs);
    smpteTex.wrapS = THREE.RepeatWrapping;
    smpteTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['smpte'] = smpteTex;

    // Target
    const targetCvs = createTargetAlignmentCanvas();
    const targetTex = new THREE.CanvasTexture(targetCvs);
    targetTex.wrapS = THREE.RepeatWrapping;
    targetTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['target'] = targetTex;

    // Cyber
    const cyberCvs = createCyberPulseCanvas(0);
    const cyberTex = new THREE.CanvasTexture(cyberCvs);
    cyberTex.wrapS = THREE.RepeatWrapping;
    cyberTex.wrapT = THREE.RepeatWrapping;
    generatorTexturesRef.current['cyber'] = cyberTex;

    // Alias checkerboard keys
    generatorTexturesRef.current['checkerboard'] = chTex;
    generatorTexturesRef.current['checker'] = chTex;

    // Gizmo Icons
    const sCvs = document.createElement('canvas'); sCvs.width = 64; sCvs.height = 64;
    const sCtx = sCvs.getContext('2d')!;
    sCtx.fillStyle = '#ff33aa'; sCtx.fillRect(0,0,64,64);
    sCtx.fillStyle = '#ffffff'; sCtx.font = 'bold 40px sans-serif'; sCtx.textAlign = 'center'; sCtx.textBaseline = 'middle';
    sCtx.fillText('⤡', 32, 34);
    scaleIconTextureRef.current = new THREE.CanvasTexture(sCvs);

    const rCvs = document.createElement('canvas'); rCvs.width = 64; rCvs.height = 64;
    const rCtx = rCvs.getContext('2d')!;
    rCtx.fillStyle = '#00aaff'; rCtx.fillRect(0,0,64,64);
    rCtx.fillStyle = '#ffffff'; rCtx.font = 'bold 36px sans-serif'; rCtx.textAlign = 'center'; rCtx.textBaseline = 'middle';
    rCtx.fillText('↻', 32, 34);
    rotateIconTextureRef.current = new THREE.CanvasTexture(rCvs);
  }, []);

  const mediaPoolRef = useRef<Record<string, MediaItem>>(mediaPool);
  useEffect(() => {
    mediaPoolRef.current = mediaPool;
  }, [mediaPool]);

  // Initialize Three.js Scene
  useEffect(() => {
    if (!containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;
    const aspect = width / height;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050505);
    sceneRef.current = scene;

    scene.add(outputGroupRef.current);
    scene.add(inputGroupRef.current);

    const camera = new THREE.OrthographicCamera(-10 * aspect, 10 * aspect, 10, -10, 0.1, 1000);
    camera.position.z = 100;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Input Background Mesh
    const bgGeo = new THREE.PlaneGeometry(12, 12);
    const bgMat = new THREE.MeshBasicMaterial({ color: 0x111111, side: THREE.DoubleSide, transparent: true });
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgMesh.position.z = -1;
    inputGroupRef.current.add(bgMesh);
    inputBgMeshRef.current = bgMesh;

    const handleResize = () => {
      if (!containerRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      const asp = w / h;
      cameraRef.current.left = -10 * asp;
      cameraRef.current.right = 10 * asp;
      cameraRef.current.top = 10;
      cameraRef.current.bottom = -10;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);

    // Animation Loop
    let animId: number;
    let time = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      time += 0.016;

      // Update Cyber Pulse generator if active
      if (generatorTexturesRef.current['cyber']) {
        const cCvs = createCyberPulseCanvas(time);
        generatorTexturesRef.current['cyber'].image = cCvs;
        generatorTexturesRef.current['cyber'].needsUpdate = true;
      }

      // Render & Play Video textures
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

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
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

  // Ensure textures for media pool items
  useEffect(() => {
    (Object.values(mediaPool) as MediaItem[]).forEach((m) => {
      if (m.type === 'video' && !m.texture) {
        let vid: HTMLVideoElement;
        if (m.element && m.element instanceof HTMLVideoElement) {
          vid = m.element;
        } else {
          vid = document.createElement('video');
          vid.crossOrigin = 'anonymous';
          vid.loop = true;
          vid.muted = true;
          vid.defaultMuted = true;
          vid.playsInline = true;
          vid.autoplay = true;
          vid.setAttribute('muted', '');
          vid.setAttribute('playsinline', '');
          vid.src = m.url;
          m.element = vid;
        }
        vid.play().catch(() => {});
        const tex = new THREE.VideoTexture(vid);
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.format = THREE.RGBAFormat;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        m.texture = tex;
      } else if (m.type === 'image' && !m.texture && m.url) {
        const tex = new THREE.TextureLoader().load(m.url);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        m.texture = tex;
      }
    });
  }, [mediaPool]);

  // Update Input Background visibility & media
  useEffect(() => {
    if (!inputBgMeshRef.current) return;

    if (mode === 'INPUT') {
      inputGroupRef.current.visible = true;
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      let tex: THREE.Texture | null = null;
      let aspect = 1.0;

      if (isCheckerActive) {
        tex = checkerTextureRef.current;
      } else if (activeLayer && activeLayer.mediaId && mediaPool[activeLayer.mediaId]) {
        const m = mediaPool[activeLayer.mediaId];
        aspect = m.aspect || 1.0;
        if (m.type === 'generator') {
          const genKey = (m.generatorType || '').toLowerCase();
          tex = generatorTexturesRef.current[genKey] || generatorTexturesRef.current['checkerboard'] || checkerTextureRef.current;
        } else if (m.texture) {
          tex = m.texture;
        }
      }

      if (tex) {
        inputBgMeshRef.current.material.map = tex;
        inputBgMeshRef.current.material.color.setHex(0xffffff);
        inputBgMeshRef.current.scale.set(1, 1 / (aspect || 1), 1);
      } else {
        inputBgMeshRef.current.material.map = null;
        inputBgMeshRef.current.material.color.setHex(0x111111);
      }
      inputBgMeshRef.current.material.needsUpdate = true;
    } else {
      inputGroupRef.current.visible = false;
    }
  }, [mode, activeLayerId, mediaPool, isCheckerActive, layers]);

  // Render & Rebuild Three.js Layer Objects when `layers` state changes
  useEffect(() => {
    if (!sceneRef.current) return;

    // Clear previous dynamic meshes in groups
    while (outputGroupRef.current.children.length > 0) {
      outputGroupRef.current.remove(outputGroupRef.current.children[0]);
    }
    while (inputGroupRef.current.children.length > 1) {
      // keep inputBgMesh
      const child = inputGroupRef.current.children[1];
      inputGroupRef.current.remove(child);
    }

    const segments = 24;

    layers.forEach((layer) => {
      if (layer.visible === false) return;

      const isActive = layer.id === activeLayerId;
      const pts = mode === 'OUTPUT' ? layer.outPoints : layer.inPoints;

      // Build Coons patch plane geometry
      const geo = new THREE.PlaneGeometry(1, 1, segments, segments);

      // Material
      let mat: THREE.MeshBasicMaterial;
      if (layer.isMask) {
        mat = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
      } else {
        let tex: THREE.Texture | null = null;
        if (isCheckerActive) {
          tex = checkerTextureRef.current;
        } else if (layer.mediaId && mediaPool[layer.mediaId]) {
          const m = mediaPool[layer.mediaId];
          if (m.type === 'generator') {
            const genKey = (m.generatorType || '').toLowerCase();
            tex = generatorTexturesRef.current[genKey] || generatorTexturesRef.current['checkerboard'] || checkerTextureRef.current;
          } else if (m.texture) {
            tex = m.texture;
          }
        }

        mat = new THREE.MeshBasicMaterial({
          map: tex,
          color: tex ? 0xffffff : 0x223344,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: layer.opacity ?? 1.0,
        });
      }

      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = (layer.isMask ? 5 : 0) + layer.id * 0.01;
      mesh.userData = { layerId: layer.id, type: 'body' };

      // Coons patch vertex deformation
      const nodesLike = pts.map((p) => ({
        pos: new THREE.Vector3().fromArray(p.pos),
        h1: new THREE.Vector3().fromArray(p.h1),
        h2: new THREE.Vector3().fromArray(p.h2),
        type: p.type,
        isCorner: p.isCorner,
      }));

      const edges = getEdges(nodesLike);
      const posAttr = geo.attributes.position;
      const uvAttr = geo.attributes.uv;
      const wVerts = segments + 1;

      for (let i = 0; i < posAttr.count; i++) {
        const ix = i % wVerts;
        const iy = Math.floor(i / wVerts);
        const u = ix / segments;
        const v = 1 - iy / segments;

        const basePos = evalCoons(edges, u, v);
        posAttr.setXYZ(i, basePos.x, basePos.y, 0);

        if (!layer.isMask) {
          uvAttr.setXY(i, u, v);
        }
      }
      posAttr.needsUpdate = true;
      uvAttr.needsUpdate = true;
      geo.computeBoundingSphere();

      if (mode === 'OUTPUT') {
        outputGroupRef.current.add(mesh);
      } else {
        // Input mode: Add actual textured mesh
        inputGroupRef.current.add(mesh);

        // Highlight tint overlay if active
        if (isActive && shouldRenderGuides) {
          const activeOverlayMat = new THREE.MeshBasicMaterial({
            color: 0x00f0ff,
            transparent: true,
            opacity: 0.15,
            side: THREE.DoubleSide,
          });
          const activeOverlayMesh = new THREE.Mesh(geo.clone(), activeOverlayMat);
          activeOverlayMesh.position.z = mesh.position.z + 0.001;
          activeOverlayMesh.userData = { layerId: layer.id, type: 'body' };
          inputGroupRef.current.add(activeOverlayMesh);
        }
      }

      const shouldRenderGuides = showGuides && !isRecordingState && !isUIHidden;

      // Wireframes & Points (Only when showGuides is enabled)
      if (shouldRenderGuides) {
        // Perimeter Wire
        const wirePts: THREE.Vector3[] = [];
        const addWireEdge = (e: any) => {
          for (let k = 0; k <= 20; k++) wirePts.push(evalEdgeBezier(e, k / 20));
        };
        addWireEdge(edges.T);
        addWireEdge(edges.R);
        addWireEdge(edges.B);
        addWireEdge(edges.L);

        const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
        const wireMat = new THREE.LineBasicMaterial({
          color: isActive
            ? layer.isMask
              ? 0xff3366
              : 0x00ffaa
            : 0x666666,
          linewidth: isActive ? 2 : 1,
        });
        const wire = new THREE.Line(wireGeo, wireMat);
        wire.renderOrder = 20;

        if (mode === 'OUTPUT') outputGroupRef.current.add(wire);
        else inputGroupRef.current.add(wire);

        // Control Points (if active)
        if (isActive) {
          pts.forEach((p, pIdx) => {
            const pPos = new THREE.Vector3().fromArray(p.pos);
            const isSelected = selectedNodesRef.current.includes(pIdx);

            const pGeo = p.isCorner
              ? new THREE.PlaneGeometry(0.5, 0.5)
              : new THREE.CircleGeometry(0.28, 16);

            let color = p.type === 'linear' ? 0xffcc00 : 0x00aaff;
            if (isSelected) color = 0xff3366;

            const pMesh = new THREE.Mesh(
              pGeo,
              new THREE.MeshBasicMaterial({ color, depthTest: false })
            );
            pMesh.position.copy(pPos);
            pMesh.renderOrder = 1000;
            pMesh.userData = { layerId: layer.id, pointIdx: pIdx, part: 'node' };

            if (mode === 'OUTPUT') outputGroupRef.current.add(pMesh);
            else inputGroupRef.current.add(pMesh);

            // Bezier Handles ONLY if node is set to curve/smooth
            if (p.type === 'smooth') {
              const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
              const pNext = pts[(pIdx + 1) % pts.length];
              const pPrevPos = new THREE.Vector3().fromArray(pPrev.pos);
              const pNextPos = new THREE.Vector3().fromArray(pNext.pos);

              let h1Vec: THREE.Vector3;
              if (Math.abs(p.h1[0]) > 0.0001 || Math.abs(p.h1[1]) > 0.0001 || Math.abs(p.h1[2]) > 0.0001) {
                h1Vec = new THREE.Vector3().fromArray(p.h1);
              } else {
                h1Vec = pPrevPos.clone().sub(pPos).multiplyScalar(1 / 3);
              }

              let h2Vec: THREE.Vector3;
              if (Math.abs(p.h2[0]) > 0.0001 || Math.abs(p.h2[1]) > 0.0001 || Math.abs(p.h2[2]) > 0.0001) {
                h2Vec = new THREE.Vector3().fromArray(p.h2);
              } else {
                h2Vec = pNextPos.clone().sub(pPos).multiplyScalar(1 / 3);
              }

              const h1Pos = pPos.clone().add(h1Vec);
              const h2Pos = pPos.clone().add(h2Vec);

              const hMat1 = new THREE.MeshBasicMaterial({ color: 0x00f0ff, depthTest: false });
              const hMat2 = new THREE.MeshBasicMaterial({ color: 0xff00f0, depthTest: false });

              const c1 = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), hMat1);
              c1.position.copy(h1Pos);
              c1.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl1' };
              c1.renderOrder = 1001;

              const c2 = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), hMat2);
              c2.position.copy(h2Pos);
              c2.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl2' };
              c2.renderOrder = 1001;

              const lLineGeo = new THREE.BufferGeometry().setFromPoints([pPos, h1Pos, pPos, h2Pos]);
              const lLineMat = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.75 });
              const lLine = new THREE.LineSegments(lLineGeo, lLineMat);
              lLine.renderOrder = 999;

              if (mode === 'OUTPUT') {
                outputGroupRef.current.add(c1, c2, lLine);
              } else {
                inputGroupRef.current.add(c1, c2, lLine);
              }
            }
          });

          // Scale & Rotate Gizmos
          let minX = Infinity, maxX = -Infinity, minY = Infinity;
          pts.forEach((p) => {
            if (p.pos[0] < minX) minX = p.pos[0];
            if (p.pos[0] > maxX) maxX = p.pos[0];
            if (p.pos[1] < minY) minY = p.pos[1];
          });

          if (scaleIconTextureRef.current && rotateIconTextureRef.current) {
            const scaleMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(1.2, 1.2),
              new THREE.MeshBasicMaterial({ map: scaleIconTextureRef.current, transparent: true, depthTest: false })
            );
            scaleMesh.position.set(maxX + 1.5, minY - 1.5, 10);
            scaleMesh.renderOrder = 1005;
            scaleMesh.userData = { layerId: layer.id, part: 'scale' };

            const rotateMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(1.2, 1.2),
              new THREE.MeshBasicMaterial({ map: rotateIconTextureRef.current, transparent: true, depthTest: false })
            );
            rotateMesh.position.set(minX - 1.5, minY - 1.5, 10);
            rotateMesh.renderOrder = 1005;
            rotateMesh.userData = { layerId: layer.id, part: 'rotate' };

            if (mode === 'OUTPUT') outputGroupRef.current.add(scaleMesh, rotateMesh);
            else inputGroupRef.current.add(scaleMesh, rotateMesh);
          }
        }
      }
    });
  }, [layers, activeLayerId, mode, showGuides, mediaPool, isCheckerActive, isRecordingState, isUIHidden]);

  // Export Screenshot PNG
  useEffect(() => {
    exportImageTriggerRef.current = () => {
      if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return;

      const hiddenObjects: THREE.Object3D[] = [];
      const hideGuidesInGroup = (group: THREE.Group) => {
        group.children.forEach((child) => {
          if (
            child.userData?.part ||
            child instanceof THREE.Line ||
            child instanceof THREE.LineSegments ||
            (child.userData?.type === 'body' && child !== group.children[0])
          ) {
            if (child.visible) {
              child.visible = false;
              hiddenObjects.push(child);
            }
          }
        });
      };

      hideGuidesInGroup(outputGroupRef.current);
      hideGuidesInGroup(inputGroupRef.current);

      rendererRef.current.render(sceneRef.current, cameraRef.current);
      const dataURL = rendererRef.current.domElement.toDataURL('image/png');

      hiddenObjects.forEach((obj) => {
        obj.visible = true;
      });
      rendererRef.current.render(sceneRef.current, cameraRef.current);

      const a = document.createElement('a');
      a.href = dataURL;
      a.download = `MR_Mapping_${Date.now()}.png`;
      a.click();
    };
  }, []);

  // Export Video Recording (MediaRecorder API)
  useEffect(() => {
    recordTriggerRef.current = () => {
      if (!rendererRef.current) return;

      if (!isRecordingState) {
        recordedChunksRef.current = [];
        const canvas = rendererRef.current.domElement;
        const stream = canvas.captureStream(60);

        const types = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
        let mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) || 'video/webm';

        try {
          const mr = new MediaRecorder(stream, { mimeType });
          mr.ondataavailable = (e) => {
            if (e.data.size > 0) recordedChunksRef.current.push(e.data);
          };
          mr.onstop = () => {
            const blob = new Blob(recordedChunksRef.current, { type: mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
            a.download = `MR_Mapping_Record_${Date.now()}.${ext}`;
            a.click();
            URL.revokeObjectURL(url);
          };

          mr.start();
          mediaRecorderRef.current = mr;
          setIsRecordingState(true);
          onRecordStatusChange(true);
        } catch (e) {
          console.error('Video recording failed:', e);
        }
      } else {
        if (mediaRecorderRef.current) {
          mediaRecorderRef.current.stop();
          mediaRecorderRef.current = null;
        }
        setIsRecordingState(false);
        onRecordStatusChange(false);
      }
    };
  }, [isRecordingState]);

  // Nudge selected node(s) by dx, dy
  const handleNudgePoint = (dx: number, dy: number) => {
    if (!activeLayerId || selectedNodesRef.current.length === 0) return;

    const newLayers = layers.map((ly) => {
      if (ly.id === activeLayerId) {
        const outPts = [...ly.outPoints];
        const inPts = [...ly.inPoints];
        const targetPts = mode === 'OUTPUT' ? outPts : inPts;

        const updated = targetPts.map((p, idx) => {
          if (selectedNodesRef.current.includes(idx)) {
            return {
              ...p,
              pos: [p.pos[0] + dx, p.pos[1] + dy, p.pos[2]] as [number, number, number],
            };
          }
          return p;
        });

        return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      }
      return ly;
    });

    updateLayers(newLayers);
    onHistoryChange();
    broadcastSync(false);

    // Update popover screen position
    if (containerRef.current && cameraRef.current && activeLayer && selectedPointIndex !== null) {
      const pts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
      if (pts[selectedPointIndex]) {
        const pPos = new THREE.Vector3().fromArray(pts[selectedPointIndex].pos);
        pPos.x += dx; pPos.y += dy;
        const rect = containerRef.current.getBoundingClientRect();
        const proj = pPos.clone().project(cameraRef.current);
        setSelectedPointPos({
          x: ((proj.x + 1) / 2) * rect.width,
          y: ((-proj.y + 1) / 2) * rect.height,
        });
      }
    }
  };

  // Keyboard Navigation / Arrow Key Nudge Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore key events if focused on input elements
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;

      if (selectedNodesRef.current.length > 0 && activeLayerId !== null) {
        let step = 0.05;
        if (e.shiftKey) step = 0.2;
        if (e.altKey) step = 0.005;

        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleNudgePoint(-step, 0);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleNudgePoint(step, 0);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleNudgePoint(0, step);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleNudgePoint(0, -step);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeLayerId, layers, mode]);

  // Raycasting & Pointer Handlers
  const getNDCPos = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    if (!containerRef.current) return new THREE.Vector2();
    const rect = containerRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
    return new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
  };

  const getWorldPos = (ndc: THREE.Vector2) => {
    if (!cameraRef.current) return new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cameraRef.current);
    const target = new THREE.Vector3();
    raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), target);
    return target;
  };

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    const ndc = getNDCPos(e);
    const wp = getWorldPos(ndc);

    if (isPanMode) {
      isDraggingRef.current = true;
      dragPartRef.current = 'pan';
      panStartRef.current.copy(ndc);
      return;
    }

    if (!cameraRef.current) return;

    const zoom = cameraRef.current.zoom || 1.0;
    const hitRadiusWorld = 1.5 / zoom; // Generous world hit radius based on zoom level

    const activeLayer = layers.find((l) => l.id === activeLayerId);
    let bestProximityHit: { layerId: number; pointIdx: number; part: string; dist: number } | null = null;

    // 1. Check active layer control handles & nodes with proximity
    if (activeLayer) {
      const pts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
      pts.forEach((p, pIdx) => {
        const pPos = new THREE.Vector3().fromArray(p.pos);

        if (p.type === 'smooth') {
          const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
          const pNext = pts[(pIdx + 1) % pts.length];
          const pPrevPos = new THREE.Vector3().fromArray(pPrev.pos);
          const pNextPos = new THREE.Vector3().fromArray(pNext.pos);

          const h1Vec = (Math.abs(p.h1[0]) > 0.0001 || Math.abs(p.h1[1]) > 0.0001 || Math.abs(p.h1[2]) > 0.0001)
            ? new THREE.Vector3().fromArray(p.h1)
            : pPrevPos.clone().sub(pPos).multiplyScalar(1 / 3);

          const h2Vec = (Math.abs(p.h2[0]) > 0.0001 || Math.abs(p.h2[1]) > 0.0001 || Math.abs(p.h2[2]) > 0.0001)
            ? new THREE.Vector3().fromArray(p.h2)
            : pNextPos.clone().sub(pPos).multiplyScalar(1 / 3);

          const h1Pos = pPos.clone().add(h1Vec);
          const h2Pos = pPos.clone().add(h2Vec);

          const d1 = wp.distanceTo(h1Pos);
          if (d1 < hitRadiusWorld && (!bestProximityHit || d1 < bestProximityHit.dist)) {
            bestProximityHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'ctrl1', dist: d1 };
          }
          const d2 = wp.distanceTo(h2Pos);
          if (d2 < hitRadiusWorld && (!bestProximityHit || d2 < bestProximityHit.dist)) {
            bestProximityHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'ctrl2', dist: d2 };
          }
        }

        const dNode = wp.distanceTo(pPos);
        if (dNode < hitRadiusWorld && (!bestProximityHit || dNode < bestProximityHit.dist)) {
          bestProximityHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'node', dist: dNode };
        }
      });
    }

    // 2. Check all visible layers' nodes for quick layer selection
    if (!bestProximityHit) {
      layers.forEach((ly) => {
        if (ly.visible === false) return;
        const pts = mode === 'OUTPUT' ? ly.outPoints : ly.inPoints;
        pts.forEach((p, pIdx) => {
          const pPos = new THREE.Vector3().fromArray(p.pos);
          const dNode = wp.distanceTo(pPos);
          if (dNode < hitRadiusWorld && (!bestProximityHit || dNode < bestProximityHit.dist)) {
            bestProximityHit = { layerId: ly.id, pointIdx: pIdx, part: 'node', dist: dNode };
          }
        });
      });
    }

    const now = Date.now();
    const isDoubleTap = now - lastTapTimeRef.current < 300;

    if (bestProximityHit) {
      const hit = bestProximityHit as { layerId: number; pointIdx: number; part: string; dist: number };
      if (hit.layerId !== activeLayerId) {
        setActiveLayerId(hit.layerId);
      }

      if (hit.part === 'node') {
        const isNodeDoubleTap =
          isDoubleTap &&
          lastHitNodeRef.current !== null &&
          lastHitNodeRef.current.layerId === hit.layerId &&
          lastHitNodeRef.current.pointIdx === hit.pointIdx;

        lastTapTimeRef.current = now;
        lastHitNodeRef.current = { layerId: hit.layerId, pointIdx: hit.pointIdx };

        if (isNodeDoubleTap) {
          toggleNodeTypeAtIndex(hit.layerId, hit.pointIdx);
          return;
        }

        dragLayerIdRef.current = hit.layerId;
        isDraggingRef.current = true;
        dragPartRef.current = hit.part;
        previousWorldPosRef.current.copy(wp);

        const ptIdx = hit.pointIdx;
        if (isMultiSelect) {
          if (!selectedNodesRef.current.includes(ptIdx)) {
            selectedNodesRef.current.push(ptIdx);
          }
        } else {
          selectedNodesRef.current = [ptIdx];
        }

        setSelectedPointIndex(ptIdx);
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          const proj = wp.clone().project(cameraRef.current);
          setSelectedPointPos({
            x: ((proj.x + 1) / 2) * rect.width,
            y: ((-proj.y + 1) / 2) * rect.height,
          });
        }
        return;
      }

      dragLayerIdRef.current = hit.layerId;
      isDraggingRef.current = true;
      dragPartRef.current = hit.part;
      previousWorldPosRef.current.copy(wp);

      if (hit.part === 'ctrl1' || hit.part === 'ctrl2') {
        selectedNodesRef.current = [hit.pointIdx];
        setSelectedPointIndex(hit.pointIdx);
      }
      return;
    }

    // Fallback to standard Three.js raycasting for layer body / scale / rotate gizmos
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cameraRef.current);

    const targetGroup = mode === 'OUTPUT' ? outputGroupRef.current : inputGroupRef.current;
    const hits = raycaster.intersectObjects(targetGroup.children, true);

    lastTapTimeRef.current = now;

    if (hits.length > 0) {
      const topHit = hits[0].object;
      const userData = topHit.userData;

      if (userData.layerId !== undefined) {
        if (userData.layerId !== activeLayerId) {
          setActiveLayerId(userData.layerId);
        }

        dragLayerIdRef.current = userData.layerId;
        isDraggingRef.current = true;
        dragPartRef.current = userData.part || userData.type;
        previousWorldPosRef.current.copy(wp);

        if (userData.part === 'scale' || userData.part === 'rotate') {
          const pts = mode === 'OUTPUT' ? activeLayer?.outPoints : activeLayer?.inPoints;
          if (pts) {
            const center = new THREE.Vector3();
            pts.forEach((p) => center.add(new THREE.Vector3().fromArray(p.pos)));
            center.divideScalar(pts.length);
            centerPointRef.current.copy(center);

            initialPtsRef.current = pts.map((p) => ({
              pos: new THREE.Vector3().fromArray(p.pos).sub(center),
              h1: new THREE.Vector3().fromArray(p.h1),
              h2: new THREE.Vector3().fromArray(p.h2),
            }));

            if (userData.part === 'scale') {
              initialScaleDistRef.current = wp.distanceTo(center);
            } else if (userData.part === 'rotate') {
              initialRotateAngleRef.current = Math.atan2(wp.y - center.y, wp.x - center.x);
            }
          }
        }
        return;
      }
    }

    // Double-click line insertion
    if (isDoubleTap && activeLayer) {
      const currentPts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
      let bestDist = Infinity;
      let insertIdx = -1;
      let newOutPos: THREE.Vector3 | null = null;

      for (let i = 0; i < currentPts.length; i++) {
        const n0 = currentPts[i];
        const n1 = currentPts[(i + 1) % currentPts.length];

        const p0 = new THREE.Vector3().fromArray(n0.pos);
        const p1 = p0.clone().add(new THREE.Vector3().fromArray(n0.h2));
        const p3 = new THREE.Vector3().fromArray(n1.pos);
        const p2 = p3.clone().add(new THREE.Vector3().fromArray(n1.h1));

        for (let t = 0; t <= 1; t += 0.05) {
          const pt = cubicBezier(p0, p1, p2, p3, t);
          const d = wp.distanceTo(pt);
          if (d < bestDist) {
            bestDist = d;
            insertIdx = i + 1;
            newOutPos = pt.clone();
          }
        }
      }

      if (insertIdx !== -1 && bestDist < 1.2) {
        const newLayerData = layers.map((ly) => {
          if (ly.id === activeLayer.id) {
            const outPts = [...ly.outPoints];
            const inPts = [...ly.inPoints];

            const newPoint: PointData = {
              pos: newOutPos!.toArray(),
              h1: [-1, 0, 0],
              h2: [1, 0, 0],
              type: 'linear',
              isCorner: false,
            };

            outPts.splice(insertIdx, 0, newPoint);
            inPts.splice(insertIdx, 0, { ...newPoint });
            return { ...ly, outPoints: outPts, inPoints: inPts };
          }
          return ly;
        });

        updateLayers(newLayerData);
        onHistoryChange();
        broadcastSync(true);
        return;
      }
    }

    // Click outside -> deselect points
    selectedNodesRef.current = [];
    setSelectedPointIndex(null);
    setSelectedPointPos(null);
  };

  const handlePointerMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDraggingRef.current) return;

    const ndc = getNDCPos(e);
    const wp = getWorldPos(ndc);

    if (dragPartRef.current === 'pan') {
      if (cameraRef.current) {
        cameraRef.current.position.x -= (ndc.x - panStartRef.current.x) * (20 * (1 / cameraRef.current.zoom));
        cameraRef.current.position.y -= (ndc.y - panStartRef.current.y) * (20 * (1 / cameraRef.current.zoom));
        panStartRef.current.copy(ndc);
      }
      return;
    }

    let delta = wp.clone().sub(previousWorldPosRef.current);
    const activeLayer = layers.find((l) => l.id === dragLayerIdRef.current);
    if (!activeLayer) return;

    if (dragPartRef.current === 'node') {
      // Magnetic vertex snapping logic
      const primaryIdx = selectedNodesRef.current[0];
      if (primaryIdx !== undefined) {
        const targetPts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
        const primaryNode = targetPts[primaryIdx];
        if (primaryNode) {
          const currentPos = new THREE.Vector3().fromArray(primaryNode.pos);
          const targetPos = currentPos.clone().add(delta);

          let snapRadius = 0.45 / (cameraRef.current?.zoom || 1.0);
          let snappedPos: THREE.Vector3 | null = null;

          // Check snapping to points of all visible layers (and other points on same layer)
          layers.forEach((ly) => {
            if (ly.visible === false) return;
            const pts = mode === 'OUTPUT' ? ly.outPoints : ly.inPoints;
            pts.forEach((otherP, otherIdx) => {
              if (ly.id === activeLayer.id && selectedNodesRef.current.includes(otherIdx)) return;

              const otherPos = new THREE.Vector3().fromArray(otherP.pos);
              const dist = targetPos.distanceTo(otherPos);
              if (dist < snapRadius) {
                snapRadius = dist;
                snappedPos = otherPos.clone();
              }
            });
          });

          if (snappedPos) {
            delta = (snappedPos as THREE.Vector3).sub(currentPos);
          }
        }
      }

      const newLayers = layers.map((ly) => {
        if (ly.id === activeLayer.id) {
          const targetPts = mode === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
          const updated = targetPts.map((p, idx) => {
            if (selectedNodesRef.current.includes(idx)) {
              const pPos = new THREE.Vector3().fromArray(p.pos).add(delta);
              return { ...p, pos: pPos.toArray() };
            }
            return p;
          });
          return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
        }
        return ly;
      });

      previousWorldPosRef.current.copy(wp);
      updateLayers(newLayers);
      broadcastSync(false);

      // Update popover screen position
      if (containerRef.current && cameraRef.current && selectedPointIndex !== null) {
        const pts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
        if (pts[selectedPointIndex]) {
          const pPos = new THREE.Vector3().fromArray(pts[selectedPointIndex].pos).add(delta);
          const rect = containerRef.current.getBoundingClientRect();
          const proj = pPos.project(cameraRef.current);
          setSelectedPointPos({
            x: ((proj.x + 1) / 2) * rect.width,
            y: ((-proj.y + 1) / 2) * rect.height,
          });
        }
      }
    } else if (dragPartRef.current === 'scale') {
      const currentDist = wp.distanceTo(centerPointRef.current);
      let scaleFactor = currentDist / initialScaleDistRef.current;
      scaleFactor = Math.max(0.1, scaleFactor);

      const newLayers = layers.map((ly) => {
        if (ly.id === activeLayer.id) {
          const targetPts = mode === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
          const updated = targetPts.map((p, i) => {
            const init = initialPtsRef.current[i];
            const newPos = centerPointRef.current.clone().add(init.pos.clone().multiplyScalar(scaleFactor));
            const newH1 = init.h1.clone().multiplyScalar(scaleFactor);
            const newH2 = init.h2.clone().multiplyScalar(scaleFactor);
            return {
              ...p,
              pos: newPos.toArray(),
              h1: newH1.toArray(),
              h2: newH2.toArray(),
            };
          });
          return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
        }
        return ly;
      });

      updateLayers(newLayers);
      broadcastSync(false);
      return;
    } else if (dragPartRef.current === 'rotate') {
      const currentAngle = Math.atan2(wp.y - centerPointRef.current.y, wp.x - centerPointRef.current.x);
      const angleDelta = currentAngle - initialRotateAngleRef.current;

      const newLayers = layers.map((ly) => {
        if (ly.id === activeLayer.id) {
          const targetPts = mode === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
          const updated = targetPts.map((p, i) => {
            const init = initialPtsRef.current[i];
            const rotatedPos = init.pos.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), angleDelta);
            const newPos = centerPointRef.current.clone().add(rotatedPos);
            const newH1 = init.h1.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), angleDelta);
            const newH2 = init.h2.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), angleDelta);
            return {
              ...p,
              pos: newPos.toArray(),
              h1: newH1.toArray(),
              h2: newH2.toArray(),
            };
          });
          return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
        }
        return ly;
      });

      updateLayers(newLayers);
      broadcastSync(false);
      return;
    } else if (dragPartRef.current === 'body') {
      const newLayers = layers.map((ly) => {
        if (ly.id === activeLayer.id) {
          const targetPts = mode === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
          const updated = targetPts.map((p) => {
            const pPos = new THREE.Vector3().fromArray(p.pos).add(delta);
            return { ...p, pos: pPos.toArray() };
          });
          return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
        }
        return ly;
      });

      previousWorldPosRef.current.copy(wp);
      updateLayers(newLayers);
      broadcastSync(false);
    } else if (dragPartRef.current === 'ctrl1' || dragPartRef.current === 'ctrl2') {
      const pIdx = selectedNodesRef.current[0];
      const isCtrl1 = dragPartRef.current === 'ctrl1';

      const newLayers = layers.map((ly) => {
        if (ly.id === activeLayer.id) {
          const targetPts = mode === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
          const updated = targetPts.map((p, idx) => {
            if (idx === pIdx) {
              const pPos = new THREE.Vector3().fromArray(p.pos);
              const handleOffset = wp.clone().sub(pPos);
              let h1 = new THREE.Vector3().fromArray(p.h1);
              let h2 = new THREE.Vector3().fromArray(p.h2);

              if (isCtrl1) {
                h1 = handleOffset;
                if (p.type === 'smooth') h2 = h1.clone().multiplyScalar(-1);
              } else {
                h2 = handleOffset;
                if (p.type === 'smooth') h1 = h2.clone().multiplyScalar(-1);
              }

              return { ...p, h1: h1.toArray(), h2: h2.toArray() };
            }
            return p;
          });
          return mode === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
        }
        return ly;
      });

      updateLayers(newLayers);
      broadcastSync(false);
    }
  };

  // Wheel Zoom
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!cameraRef.current) return;
    const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
    const newZoom = Math.max(0.2, Math.min(15.0, cameraRef.current.zoom * zoomFactor));
    cameraRef.current.zoom = newZoom;
    cameraRef.current.updateProjectionMatrix();
  };

  const handleZoomIn = () => {
    if (!cameraRef.current) return;
    cameraRef.current.zoom = Math.min(15.0, cameraRef.current.zoom * 1.25);
    cameraRef.current.updateProjectionMatrix();
  };

  const handleZoomOut = () => {
    if (!cameraRef.current) return;
    cameraRef.current.zoom = Math.max(0.2, cameraRef.current.zoom * 0.8);
    cameraRef.current.updateProjectionMatrix();
  };

  const handleResetZoom = () => {
    if (!cameraRef.current) return;
    cameraRef.current.zoom = 1.0;
    cameraRef.current.position.set(0, 0, 100);
    cameraRef.current.updateProjectionMatrix();
  };

  const handlePointerUp = () => {
    if (isDraggingRef.current) {
      if (dragPartRef.current === 'node' && selectedNodesRef.current.length > 0) {
        const primaryIdx = selectedNodesRef.current[0];
        const activeLayer = layers.find((l) => l.id === dragLayerIdRef.current);
        if (activeLayer) {
          const targetPts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
          const primaryNode = targetPts[primaryIdx];
          if (primaryNode && targetPts.length > 3) {
            const pPos = new THREE.Vector3().fromArray(primaryNode.pos);
            let closeIdx: number | null = null;
            const threshold = 0.5 / (cameraRef.current?.zoom || 1.0);

            targetPts.forEach((otherP, otherIdx) => {
              if (otherIdx === primaryIdx) return;
              const otherPos = new THREE.Vector3().fromArray(otherP.pos);
              if (pPos.distanceTo(otherPos) < threshold) {
                closeIdx = otherIdx;
              }
            });

            if (closeIdx !== null) {
              // Point dragged near another point in the same shape -> auto-delete / merge point!
              const newLayers = layers.map((ly) => {
                if (ly.id === activeLayer.id) {
                  const outPts = [...ly.outPoints];
                  const inPts = [...ly.inPoints];
                  outPts.splice(primaryIdx, 1);
                  inPts.splice(primaryIdx, 1);
                  return { ...ly, outPoints: outPts, inPoints: inPts };
                }
                return ly;
              });
              setSelectedPointIndex(null);
              setSelectedPointPos(null);
              selectedNodesRef.current = [];
              updateLayers(newLayers);
              onHistoryChange();
              broadcastSync(true);
            }
          }
        }
      }

      isDraggingRef.current = false;
      dragPartRef.current = null;
      onHistoryChange();
      broadcastSync(true);
    }
  };

  // Node Editing
  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const activeNode =
    activeLayer && selectedPointIndex !== null
      ? mode === 'OUTPUT'
        ? activeLayer.outPoints[selectedPointIndex]
        : activeLayer.inPoints[selectedPointIndex]
      : null;

  const toggleNodeTypeAtIndex = (targetLayerId: number, pointIndex: number) => {
    const targetLayer = layers.find((l) => l.id === targetLayerId);
    if (!targetLayer) return;

    const newLayers = layers.map((ly) => {
      if (ly.id === targetLayerId) {
        const outPts = [...ly.outPoints];
        const inPts = [...ly.inPoints];

        const targetPts = mode === 'OUTPUT' ? outPts : inPts;
        const curType = targetPts[pointIndex].type;
        const newType = curType === 'linear' ? 'smooth' : 'linear';

        const pts = targetPts;
        const pIdx = pointIndex;
        const p = pts[pIdx];
        const pPos = new THREE.Vector3().fromArray(p.pos);
        const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
        const pNext = pts[(pIdx + 1) % pts.length];
        const pPrevPos = new THREE.Vector3().fromArray(pPrev.pos);
        const pNextPos = new THREE.Vector3().fromArray(pNext.pos);

        const defaultH1 = pPrevPos.clone().sub(pPos).multiplyScalar(1 / 3).toArray() as [number, number, number];
        const defaultH2 = pNextPos.clone().sub(pPos).multiplyScalar(1 / 3).toArray() as [number, number, number];

        targetPts[pointIndex] = {
          ...targetPts[pointIndex],
          type: newType,
          h1: newType === 'smooth' ? defaultH1 : [0, 0, 0],
          h2: newType === 'smooth' ? defaultH2 : [0, 0, 0],
        };

        return { ...ly, outPoints: outPts, inPoints: inPts };
      }
      return ly;
    });

    updateLayers(newLayers);
    onHistoryChange();
    broadcastSync(true);
  };

  const handleDeleteNode = () => {
    if (!activeLayer || selectedPointIndex === null) return;
    const targetPts = mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
    if (targetPts.length <= 3) {
      alert('Shape must have at least 3 points.');
      return;
    }

    const newLayers = layers.map((ly) => {
      if (ly.id === activeLayer.id) {
        const outPts = [...ly.outPoints];
        const inPts = [...ly.inPoints];
        outPts.splice(selectedPointIndex, 1);
        inPts.splice(selectedPointIndex, 1);
        return { ...ly, outPoints: outPts, inPoints: inPts };
      }
      return ly;
    });

    setSelectedPointIndex(null);
    setSelectedPointPos(null);
    selectedNodesRef.current = [];
    updateLayers(newLayers);
    onHistoryChange();
    broadcastSync(true);
  };

  const handleResetHandles = () => {
    if (!activeLayer || selectedPointIndex === null) return;

    const newLayers = layers.map((ly) => {
      if (ly.id === activeLayer.id) {
        const outPts = [...ly.outPoints];
        const inPts = [...ly.inPoints];
        const targetPts = mode === 'OUTPUT' ? outPts : inPts;

        targetPts[selectedPointIndex] = {
          ...targetPts[selectedPointIndex],
          h1: [0, 0, 0],
          h2: [0, 0, 0],
        };

        return { ...ly, outPoints: outPts, inPoints: inPts };
      }
      return ly;
    });

    updateLayers(newLayers);
    onHistoryChange();
    broadcastSync(true);
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handlePointerDown}
      onMouseMove={handlePointerMove}
      onMouseUp={handlePointerUp}
      onTouchStart={handlePointerDown}
      onTouchMove={handlePointerMove}
      onTouchEnd={handlePointerUp}
      onWheel={handleWheel}
      className="w-full h-full bg-[#0A0A0A] relative overflow-hidden select-none cursor-crosshair"
    >
      {/* Floating Zoom & Helper Toolbar */}
      {!isUIHidden && (
        <div className="absolute bottom-4 right-4 z-50 flex items-center gap-1.5 bg-[#141414]/90 backdrop-blur-md border border-[#333] p-1.5 rounded-lg shadow-xl text-xs font-mono text-white">
          <button
            onClick={handleZoomIn}
            className="p-1.5 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] font-bold cursor-pointer transition"
            title="Zoom In (or use Mouse Wheel)"
          >
            +
          </button>
          <button
            onClick={handleZoomOut}
            className="p-1.5 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] font-bold cursor-pointer transition"
            title="Zoom Out (or use Mouse Wheel)"
          >
            -
          </button>
          <button
            onClick={handleResetZoom}
            className="px-2 py-1.5 bg-[#1A1A1A] hover:bg-[#262626] text-[#888] hover:text-white rounded border border-[#333] text-[10px] font-medium cursor-pointer transition"
            title="Reset Zoom & Pan Camera"
          >
            100%
          </button>
          <div className="h-4 w-[1px] bg-[#333] mx-1"></div>
          <span className="text-[10px] text-[#666] hidden sm:inline">
            ARROWS: NUDGE | SHIFT: FAST | ALT: FINE
          </span>
        </div>
      )}

      {/* Floating Node Editor Popover */}
      {selectedPointPos && activeNode && showGuides && !isUIHidden && (
        <FloatingNodeMenu
          visible={true}
          x={selectedPointPos.x}
          y={selectedPointPos.y}
          nodeType={activeNode.type}
          isCorner={activeNode.isCorner}
          nodePos={activeNode.pos}
          onDelete={handleDeleteNode}
        />
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { Magnet, Minus, Plus, RotateCcw } from 'lucide-react';
import { AppMode, LayerData, MediaItem, OutputResolution, PointData } from '../types';
import {
  buildCoonsGeometry,
  cubicBezier,
  evalEdgeBezier,
  getEffectiveH1,
  getEffectiveH2,
  getInputFrameSize,
  pointsToNodes,
} from '../lib/bezierMath';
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
import { createOutputCamera, outputBounds, fitOutputRect, rebuildCleanOutput } from '../lib/outputFrame';
import { boundaryPoint, nearestBoundary, nearestSurfaceSnap } from '../lib/boundarySnap';
import { FloatingNodeMenu } from './FloatingNodeMenu';

interface ViewportCanvasProps {
  mode: AppMode;
  outputResolution: OutputResolution;
  showGuides: boolean;
  isPanMode: boolean;
  isMultiSelect: boolean;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  layers: LayerData[];
  activeLayerId: number | null;
  setActiveLayerId: (id: number) => void;
  updateLayers: (newLayers: LayerData[]) => void;
  mediaPool: Record<string, MediaItem>;
  isCheckerActive: boolean;
  onRecordStatusChange: (isRecording: boolean) => void;
  recordTriggerRef: React.MutableRefObject<(() => void) | null>;
  exportImageTriggerRef: React.MutableRefObject<(() => void) | null>;
  onHistoryChange: (snapshotLayers: LayerData[], immediate?: boolean) => void;
  broadcastSync: (full?: boolean, overrideLayers?: LayerData[]) => void;
  onUndo: () => void;
  onRedo: () => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning' | 'error') => void;
  isUIHidden?: boolean;
}

interface TouchGestureState {
  active: boolean;
  maxFingers: number;
  startTime: number;
  moved: boolean;
  prevDist: number;
  prevMidX: number;
  prevMidY: number;
}

export const ViewportCanvas: React.FC<ViewportCanvasProps> = ({
  mode,
  outputResolution,
  showGuides,
  isPanMode,
  isMultiSelect,
  snapEnabled,
  onToggleSnap,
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
  onNotify,
  isUIHidden = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const maxAnisoRef = useRef<number>(4);
  const cleanSceneRef = useRef(new THREE.Scene());
  const cleanGroupRef = useRef(new THREE.Group());
  const recordingRendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const recordingCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const outputResolutionRef = useRef(outputResolution);
  const cleanPreviewRef = useRef(false);
  outputResolutionRef.current = outputResolution;
  cleanPreviewRef.current = isUIHidden && mode === 'OUTPUT';


  // Groups
  const outputGroupRef = useRef<THREE.Group>(new THREE.Group());
  const inputGroupRef = useRef<THREE.Group>(new THREE.Group());
  const guideGroupRef = useRef<THREE.Group>(new THREE.Group());
  const inputBgMeshRef = useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null>(null);

  // Generator textures & reusable cyber canvas
  const genBundleRef = useRef<ReturnType<typeof buildGeneratorTextures> | null>(null);
  const scaleIconTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const rotateIconTextureRef = useRef<THREE.CanvasTexture | null>(null);

  // Interactive UI state
  const [selectedEdge, setSelectedEdge] = useState<{layerId:number;index:number}|null>(null);
  const edgeDragRef = useRef<{indices:[number,number];t:number}|null>(null);
  const rawDragRef=useRef<{anchor:THREE.Vector3;pointer:THREE.Vector3}|null>(null);
  const [selectedPointIndex, setSelectedPointIndex] = useState<number | null>(null);
  const [selectedPointPos, setSelectedPointPos] = useState<{ x: number; y: number } | null>(null);
  const [containerSize, setContainerSize] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [isRecordingState, setIsRecordingState] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);

  // Snap / merge preview state (in world coords)
  const snapPreviewRef = useRef<{ pos: [number, number, number]; mode: 'snap' | 'merge' } | null>(null);

  // Mutable refs for event handlers & animation loop
  const selectedNodesRef = useRef<number[]>([]);
  const isDraggingRef = useRef(false);
  const dragPartRef = useRef<string | null>(null);
  const previousWorldPosRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const dragLayerIdRef = useRef<number | null>(null);
  const didMutateDuringDragRef = useRef<boolean>(false);
  const latestLayersRef = useRef<LayerData[]>(layers);
  const mediaPoolRef = useRef<Record<string, MediaItem>>(mediaPool);
  const modeRef = useRef<AppMode>(mode);
  const snapEnabledRef = useRef<boolean>(snapEnabled);

  latestLayersRef.current = layers;
  mediaPoolRef.current = mediaPool;
  modeRef.current = mode;
  snapEnabledRef.current = snapEnabled;

  const initialPtsRef = useRef<Array<{ pos: THREE.Vector3; h1: THREE.Vector3; h2: THREE.Vector3 }>>([]);
  const centerPointRef = useRef<THREE.Vector3>(new THREE.Vector3());
  const initialScaleDistRef = useRef(1);
  const initialRotateAngleRef = useRef(0);

  const panStartRef = useRef<THREE.Vector2>(new THREE.Vector2());
  const lastTapTimeRef = useRef(0);
  const lastHitNodeRef = useRef<{ layerId: number; pointIdx: number } | null>(null);

  const touchGestureRef = useRef<TouchGestureState>({
    active: false,
    maxFingers: 0,
    startTime: 0,
    moved: false,
    prevDist: 0,
    prevMidX: 0,
    prevMidY: 0,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Clear selection when switching layers or modes if index out of bounds
  useEffect(() => {
    if(isDraggingRef.current && dragLayerIdRef.current===activeLayerId)return;
    setSelectedPointIndex(null);
    setSelectedPointPos(null);
    selectedNodesRef.current = [];
    snapPreviewRef.current = null;
  }, [activeLayerId, mode]);
  useEffect(()=>{setSelectedEdge(null);}, [mode]);

  // Recording elapsed timer
  useEffect(() => {
    if (!isRecordingState) {
      setRecordSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecordingState]);

  const projectPointToScreen = useCallback((worldArr: [number, number, number]) => {
    if (!containerRef.current || !cameraRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const p = new THREE.Vector3().fromArray(worldArr).project(cameraRef.current);
    return {
      x: ((p.x + 1) / 2) * rect.width,
      y: ((-p.y + 1) / 2) * rect.height,
    };
  }, []);

  const refreshSelectedPopupPosition = useCallback(() => {
    if (selectedPointIndex === null || activeLayerId === null) return;
    const ly = latestLayersRef.current.find((l) => l.id === activeLayerId);
    if (!ly) return;
    const pts = modeRef.current === 'OUTPUT' ? ly.outPoints : ly.inPoints;
    const pt = pts[selectedPointIndex];
    if (!pt) return;
    const pos = projectPointToScreen(pt.pos);
    if (pos) setSelectedPointPos(pos);
  }, [activeLayerId, selectedPointIndex, projectPointToScreen]);

  // Initialize Three.js Scene ONCE inside dedicated canvasHostRef
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    setContainerSize({ w: width, h: height });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060709);
    sceneRef.current = scene;

    cleanSceneRef.current.background = new THREE.Color(0x000000);
    cleanSceneRef.current.add(cleanGroupRef.current);
    scene.add(outputGroupRef.current);
    scene.add(inputGroupRef.current);
    scene.add(guideGroupRef.current);

    const frame = outputBounds(outputResolutionRef.current);
    const initialHalf = modeRef.current === 'OUTPUT' ? Math.max(frame.halfHeight,frame.halfWidth/aspect)*1.06 : 10;
    const camera = new THREE.OrthographicCamera(-initialHalf * aspect, initialHalf * aspect, initialHalf, -initialHalf, 0.1, 1000);
    camera.position.z = 100;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    maxAnisoRef.current = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Context loss / restore resilience (important on tablets)
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    // Generator textures (allocated once, reused every frame)
    genBundleRef.current = buildGeneratorTextures(
      {
        checker: createCheckerboardCanvas,
        smpte: createSMPTEBarsCanvas,
        target: createTargetAlignmentCanvas,
        cyber: createCyberPulseCanvas,
      },
      maxAnisoRef.current
    );

    // Crisp gizmo icons
    const sCvs = document.createElement('canvas');
    sCvs.width = 96;
    sCvs.height = 96;
    const sCtx = sCvs.getContext('2d')!;
    sCtx.fillStyle = '#F43F5E';
    sCtx.beginPath();
    sCtx.roundRect(4, 4, 88, 88, 18);
    sCtx.fill();
    sCtx.strokeStyle = '#060709';
    sCtx.lineWidth = 4;
    sCtx.stroke();
    sCtx.fillStyle = '#ffffff';
    sCtx.font = 'bold 46px sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('⤡', 48, 49);
    const sTex = new THREE.CanvasTexture(sCvs);
    sTex.colorSpace = THREE.SRGBColorSpace;
    scaleIconTextureRef.current = sTex;

    const rCvs = document.createElement('canvas');
    rCvs.width = 96;
    rCvs.height = 96;
    const rCtx = rCvs.getContext('2d')!;
    rCtx.fillStyle = '#06B6D4';
    rCtx.beginPath();
    rCtx.roundRect(4, 4, 88, 88, 18);
    rCtx.fill();
    rCtx.strokeStyle = '#060709';
    rCtx.lineWidth = 4;
    rCtx.stroke();
    rCtx.fillStyle = '#060709';
    rCtx.font = 'bold 46px sans-serif';
    rCtx.textAlign = 'center';
    rCtx.textBaseline = 'middle';
    rCtx.fillText('↻', 48, 49);
    const rTex = new THREE.CanvasTexture(rCvs);
    rTex.colorSpace = THREE.SRGBColorSpace;
    rotateIconTextureRef.current = rTex;

    // Input mode background frame mesh
    const bgGeo = new THREE.PlaneGeometry(12, 12);
    const bgMat = new THREE.MeshBasicMaterial({
      color: 0x111318,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const bgMesh = new THREE.Mesh(bgGeo, bgMat);
    bgMesh.position.z = -1;
    inputGroupRef.current.add(bgMesh);
    inputBgMeshRef.current = bgMesh;

    const handleResize = () => {
      if (!canvasHostRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = Math.max(1, canvasHostRef.current.clientWidth);
      const h = Math.max(1, canvasHostRef.current.clientHeight);
      const asp = w / h;
      setContainerSize({ w, h });
      const b = outputBounds(outputResolutionRef.current);
      const half = modeRef.current === 'OUTPUT' ? Math.max(b.halfHeight,b.halfWidth/asp)*1.06 : 10;
      cameraRef.current.left = -half * asp;
      cameraRef.current.right = half * asp;
      cameraRef.current.top = half;
      cameraRef.current.bottom = -half;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };

    window.addEventListener('resize', handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(host);

    // Animation loop (software-WebGL safe pacing)
    let animId = 0;
    let disposed = false;
    const startTime = performance.now();

    const hasActiveCyber = () =>
      latestLayersRef.current.some((ly) => {
        if (ly.visible === false || !ly.mediaId) return false;
        const m = mediaPoolRef.current[ly.mediaId];
        return m?.type === 'generator' && (m.generatorType || '').toLowerCase() === 'cyber';
      });

    const tick = () => {
      if (disposed) return;
      const elapsed = (performance.now() - startTime) * 0.001;

      // Update animated cyber pattern in place (only when visible)
      if (genBundleRef.current && hasActiveCyber()) {
        drawCyberPulseCanvas(genBundleRef.current.cyberCanvas, elapsed);
        genBundleRef.current.map['cyber'].needsUpdate = true;
      }

      // Update video textures ONLY respecting userPaused state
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

      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        const r = rendererRef.current;
        if (cleanPreviewRef.current) {
          const size = r.getSize(new THREE.Vector2());
          const rect = fitOutputRect(size.x,size.y,outputResolutionRef.current);
          r.setClearColor(0x000000,1);
          r.clear();
          r.setViewport(rect.x,rect.y,rect.width,rect.height);
          r.setScissor(rect.x,rect.y,rect.width,rect.height);
          r.setScissorTest(true);
          r.render(cleanSceneRef.current,createOutputCamera(outputResolutionRef.current));
          r.setScissorTest(false);
          r.setViewport(0,0,size.x,size.y);
        } else r.render(sceneRef.current,cameraRef.current);
        if (recordingRendererRef.current && recordingCameraRef.current) {
          recordingRendererRef.current.render(cleanSceneRef.current,recordingCameraRef.current);
        }
      }

      if (isSoftwareGl) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (sync) {
          gl.flush();
          const poll = () => {
            if (disposed) {
              gl.deleteSync(sync);
              return;
            }
            const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED) {
              animId = window.setTimeout(poll, 5);
            } else {
              gl.deleteSync(sync);
              animId = window.setTimeout(tick, 80);
            }
          };
          animId = window.setTimeout(poll, 5);
        } else {
          animId = window.setTimeout(tick, 80);
        }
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
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      disposeObject3DGroup(outputGroupRef.current);
      disposeObject3DGroup(inputGroupRef.current, false);
      disposeObject3DGroup(guideGroupRef.current);
      genBundleRef.current?.dispose();
      disposeObject3DGroup(cleanGroupRef.current);
      recordingRendererRef.current?.dispose();
      sTex.dispose();
      rTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Ensure textures exist for all media pool items
  useEffect(() => {
    (Object.values(mediaPool) as MediaItem[]).forEach((m) => {
      if (m.type === 'video' || m.type === 'image') {
        ensureMediaTexture(m, maxAnisoRef.current);
      }
    });
  }, [mediaPool]);

  const resolveLayerTexture = useCallback(
    (layer: LayerData | undefined): { texture: THREE.Texture | null; aspect: number } => {
      if (isCheckerActive) {
        const m=layer?.mediaId ? mediaPool[layer.mediaId] : undefined;
        return { texture: genBundleRef.current?.checker || null, aspect: m?.aspect || 1.0 };
      }
      if (layer && layer.mediaId && mediaPool[layer.mediaId]) {
        const m = mediaPool[layer.mediaId];
        const aspect = m.aspect && isFinite(m.aspect) && m.aspect > 0.05 ? m.aspect : 1.0;
        if (m.type === 'generator') {
          const genKey = (m.generatorType || 'checkerboard').toLowerCase();
          const tex = genBundleRef.current?.map[genKey] || genBundleRef.current?.checker || null;
          return { texture: tex, aspect: genKey === 'smpte' ? 16 / 9 : 1.0 };
        }
        const tex = m.texture || ensureMediaTexture(m, maxAnisoRef.current);
        return { texture: tex, aspect };
      }
      return { texture: null, aspect: 1.0 };
    },
    [isCheckerActive, mediaPool]
  );

  useEffect(() => {
    const camera=cameraRef.current, host=canvasHostRef.current;
    if (!camera||!host) return;
    const asp=Math.max(1,host.clientWidth)/Math.max(1,host.clientHeight);
    const b=outputBounds(outputResolution);
    const half=mode==='OUTPUT'? Math.max(b.halfHeight,b.halfWidth/asp)*1.06 : 10;
    camera.left=-half*asp;camera.right=half*asp;camera.top=half;camera.bottom=-half;
    camera.updateProjectionMatrix();
  },[outputResolution.width,outputResolution.height,mode]);

  useEffect(()=>{
    rebuildCleanOutput(cleanGroupRef.current,layers,resolveLayerTexture);
  },[layers,resolveLayerTexture]);

  // Update INPUT background frame mesh
  useEffect(() => {
    const bgMesh = inputBgMeshRef.current;
    if (!bgMesh) return;

    if (mode === 'INPUT') {
      inputGroupRef.current.visible = true;
      outputGroupRef.current.visible = false;
      const activeLayer = layers.find((l) => l.id === activeLayerId);
      const { texture, aspect } = resolveLayerTexture(activeLayer);
      const frame = getInputFrameSize(aspect);

      bgMesh.scale.set(1, frame.height / frame.width, 1);
      if (texture) {
        bgMesh.material.map = texture;
        bgMesh.material.color.setHex(0xffffff);
        bgMesh.material.opacity = 0.42; // Dimmed source backing so active crop pops clearly
      } else {
        bgMesh.material.map = null;
        bgMesh.material.color.setHex(0x111318);
        bgMesh.material.opacity = 0.9;
      }
      bgMesh.material.needsUpdate = true;
    } else {
      inputGroupRef.current.visible = false;
      outputGroupRef.current.visible = true;
    }
  }, [mode, activeLayerId, layers, resolveLayerTexture]);

  // Rebuild dynamic layer meshes & guides (with full GPU disposal)
  useEffect(() => {
    if (!sceneRef.current) return;

    disposeObject3DGroup(outputGroupRef.current);
    disposeObject3DGroup(inputGroupRef.current, true); // preserve inputBgMesh at index 0
    disposeObject3DGroup(guideGroupRef.current);

    const shouldRenderGuides = showGuides && !isRecordingState && !isUIHidden;
    const zoom = cameraRef.current?.zoom || 1.0;
    if (mode === 'OUTPUT' && shouldRenderGuides) {
      const b=outputBounds(outputResolution);
      const outline = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-b.halfWidth,b.halfHeight,15),new THREE.Vector3(b.halfWidth,b.halfHeight,15),
        new THREE.Vector3(b.halfWidth,-b.halfHeight,15),new THREE.Vector3(-b.halfWidth,-b.halfHeight,15)
      ]);
      const material=new THREE.LineBasicMaterial({color:0x64748b,transparent:true,opacity:.85,depthTest:false});
      const line=new THREE.LineLoop(outline,material);line.renderOrder=1001;guideGroupRef.current.add(line);
    }

    layers.forEach((layer, layerIdx) => {
      if (layer.visible === false) return;

      const isActive = layer.id === activeLayerId;
      const isLocked = Boolean(layer.locked);
      const { texture, aspect } = resolveLayerTexture(layer);
      const { geometry, outEdges } = buildCoonsGeometry(layer, mode, aspect, 24);

      let mat: THREE.MeshBasicMaterial;
      if (layer.isMask) {
        mat = new THREE.MeshBasicMaterial({
          color: 0x000000,
          side: THREE.DoubleSide,
          transparent: mode === 'INPUT',
          opacity: mode === 'INPUT' ? 0.72 : 1.0,
        });
      } else {
        mat = new THREE.MeshBasicMaterial({
          map: texture,
          color: texture ? 0xffffff : 0x1e293b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: layer.opacity ?? 1.0,
          blending: layer.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
          depthWrite: layer.blendMode !== 'additive',
        });
      }

      const mesh = new THREE.Mesh(geometry, mat);
      mesh.position.z = (layer.isMask ? 5 : 0) + layerIdx * 0.02;
      mesh.userData = { layerId: layer.id, type: 'body' };

      const targetGroup = mode === 'OUTPUT' ? outputGroupRef.current : inputGroupRef.current;
      targetGroup.add(mesh);

      // Subtle active tint overlay in INPUT mode (only when guides visible)
      if (mode === 'INPUT' && isActive && shouldRenderGuides) {
        const overlayGeo = geometry.clone();
        const overlayMat = new THREE.MeshBasicMaterial({
          color: layer.isMask ? 0xf43f5e : 0x06b6d4,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthTest: false,
        });
        const overlayMesh = new THREE.Mesh(overlayGeo, overlayMat);
        overlayMesh.position.z = mesh.position.z + 0.005;
        overlayMesh.renderOrder = 15;
        overlayMesh.userData = { layerId: layer.id, type: 'body' };
        guideGroupRef.current.add(overlayMesh);
      }

      // Wireframes, nodes, Bezier handles, and transform gizmos
      if (shouldRenderGuides) {
        const wirePts: THREE.Vector3[] = [];
        const addEdge = (edge: any[]) => {
          for (let k = 0; k <= 24; k++) {
            wirePts.push(evalEdgeBezier(edge, k / 24));
          }
        };
        addEdge(outEdges.T);
        addEdge(outEdges.R);
        addEdge(outEdges.B);
        addEdge(outEdges.L);

        const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
        const wireColor = isActive
          ? isLocked
            ? 0xf59e0b
            : layer.isMask
            ? 0xf43f5e
            : 0x06b6d4
          : 0x475569;

        const wireMat = new THREE.LineBasicMaterial({
          color: wireColor,
          depthTest: false,
          transparent: !isActive,
          opacity: isActive ? 1.0 : 0.7,
        });
        const wire = new THREE.Line(wireGeo, wireMat);
        wire.renderOrder = isActive ? 30 : 20;
        guideGroupRef.current.add(wire);

        // Internal subdivision hint lines on active layer in OUTPUT mode
        if (isActive && !isLocked && !layer.isMask) {
          const pts = mode === 'OUTPUT' ? layer.outPoints : layer.inPoints;

          pts.forEach((p, pIdx) => {
            const pPos = new THREE.Vector3().fromArray(p.pos);
            const isSelected = selectedNodesRef.current.includes(pIdx);
            const invScale = Math.max(0.25, Math.min(2.2, 1 / zoom));

            const pGeo = p.isCorner
              ? new THREE.PlaneGeometry(0.54 * invScale, 0.54 * invScale)
              : new THREE.CircleGeometry(0.32 * invScale, 20);

            let nodeColor = p.type === 'linear' ? 0xf59e0b : 0x06b6d4;
            if (isSelected) nodeColor = 0xf43f5e;

            const pMesh = new THREE.Mesh(
              pGeo,
              new THREE.MeshBasicMaterial({ color: nodeColor, depthTest: false })
            );
            pMesh.position.copy(pPos);
            pMesh.renderOrder = 1000;
            pMesh.userData = { layerId: layer.id, pointIdx: pIdx, part: 'node' };
            guideGroupRef.current.add(pMesh);

            // Outer contrast ring on selected node
            if (isSelected) {
              const ringGeo = new THREE.RingGeometry(0.46 * invScale, 0.58 * invScale, 24);
              const ringMat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                depthTest: false,
                side: THREE.DoubleSide,
              });
              const ring = new THREE.Mesh(ringGeo, ringMat);
              ring.position.copy(pPos);
              ring.renderOrder = 999;
              guideGroupRef.current.add(ring);
            }

            // Bezier Handles ONLY when point is Curve ('smooth')
            if (p.type === 'smooth') {
              const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
              const pNext = pts[(pIdx + 1) % pts.length];
              const nodes = pointsToNodes([pPrev, p, pNext]);
              const h1Vec = getEffectiveH1(nodes[1], nodes[0]);
              const h2Vec = getEffectiveH2(nodes[1], nodes[2]);

              const h1Pos = pPos.clone().add(h1Vec);
              const h2Pos = pPos.clone().add(h2Vec);

              const lLineGeo = new THREE.BufferGeometry().setFromPoints([pPos, h1Pos, pPos, h2Pos]);
              const lLineMat = new THREE.LineBasicMaterial({
                color: 0x06b6d4,
                transparent: true,
                opacity: 0.85,
                depthTest: false,
              });
              const lLine = new THREE.LineSegments(lLineGeo, lLineMat);
              lLine.renderOrder = 998;
              guideGroupRef.current.add(lLine);

              const c1 = new THREE.Mesh(
                new THREE.CircleGeometry(0.24 * invScale, 16),
                new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false })
              );
              c1.position.copy(h1Pos);
              c1.renderOrder = 1002;
              c1.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl1' };

              const c2 = new THREE.Mesh(
                new THREE.CircleGeometry(0.24 * invScale, 16),
                new THREE.MeshBasicMaterial({ color: 0xfb7185, depthTest: false })
              );
              c2.position.copy(h2Pos);
              c2.renderOrder = 1002;
              c2.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl2' };

              guideGroupRef.current.add(c1, c2);
            }
          });

          // Scale & Rotate Gizmos (attached near active shape bounds)
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          pts.forEach((p) => {
            if (p.pos[0] < minX) minX = p.pos[0];
            if (p.pos[0] > maxX) maxX = p.pos[0];
            if (p.pos[1] < minY) minY = p.pos[1];
          });

          if (scaleIconTextureRef.current && rotateIconTextureRef.current) {
            const invScale = Math.max(0.35, Math.min(2.0, 1 / zoom));
            const size = 1.25 * invScale;
            const offset = 1.45 * invScale;

            const scaleMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(size, size),
              new THREE.MeshBasicMaterial({
                map: scaleIconTextureRef.current,
                transparent: true,
                depthTest: false,
              })
            );
            scaleMesh.position.set(maxX + offset, minY - offset, 10);
            scaleMesh.renderOrder = 1005;
            scaleMesh.userData = { layerId: layer.id, part: 'scale' };

            const rotateMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(size, size),
              new THREE.MeshBasicMaterial({
                map: rotateIconTextureRef.current,
                transparent: true,
                depthTest: false,
              })
            );
            rotateMesh.position.set(minX - offset, minY - offset, 10);
            rotateMesh.renderOrder = 1005;
            rotateMesh.userData = { layerId: layer.id, part: 'rotate' };

            guideGroupRef.current.add(scaleMesh, rotateMesh);
          }
        } else if (isActive && !isLocked && layer.isMask) {
          // Mask layers also get nodes, handles, and gizmos
          const pts = mode === 'OUTPUT' ? layer.outPoints : layer.inPoints;
          const invScale = Math.max(0.25, Math.min(2.2, 1 / zoom));

          pts.forEach((p, pIdx) => {
            const pPos = new THREE.Vector3().fromArray(p.pos);
            const isSelected = selectedNodesRef.current.includes(pIdx);
            const pGeo = p.isCorner
              ? new THREE.PlaneGeometry(0.54 * invScale, 0.54 * invScale)
              : new THREE.CircleGeometry(0.32 * invScale, 20);
            const nodeColor = isSelected ? 0xffffff : p.type === 'linear' ? 0xf59e0b : 0xf43f5e;
            const pMesh = new THREE.Mesh(
              pGeo,
              new THREE.MeshBasicMaterial({ color: nodeColor, depthTest: false })
            );
            pMesh.position.copy(pPos);
            pMesh.renderOrder = 1000;
            pMesh.userData = { layerId: layer.id, pointIdx: pIdx, part: 'node' };
            guideGroupRef.current.add(pMesh);

            if (p.type === 'smooth') {
              const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
              const pNext = pts[(pIdx + 1) % pts.length];
              const nodes = pointsToNodes([pPrev, p, pNext]);
              const h1Pos = pPos.clone().add(getEffectiveH1(nodes[1], nodes[0]));
              const h2Pos = pPos.clone().add(getEffectiveH2(nodes[1], nodes[2]));

              const lLine = new THREE.LineSegments(
                new THREE.BufferGeometry().setFromPoints([pPos, h1Pos, pPos, h2Pos]),
                new THREE.LineBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.85, depthTest: false })
              );
              lLine.renderOrder = 998;
              const c1 = new THREE.Mesh(
                new THREE.CircleGeometry(0.24 * invScale, 16),
                new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false })
              );
              c1.position.copy(h1Pos);
              c1.renderOrder = 1002;
              c1.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl1' };
              const c2 = new THREE.Mesh(
                new THREE.CircleGeometry(0.24 * invScale, 16),
                new THREE.MeshBasicMaterial({ color: 0xfb7185, depthTest: false })
              );
              c2.position.copy(h2Pos);
              c2.renderOrder = 1002;
              c2.userData = { layerId: layer.id, pointIdx: pIdx, part: 'ctrl2' };
              guideGroupRef.current.add(lLine, c1, c2);
            }
          });
        }
      }
    });

    if (shouldRenderGuides && selectedEdge?.layerId===activeLayerId) {
      const layer=layers.find(l=>l.id===selectedEdge.layerId);
      const pts=layer && (mode==='OUTPUT'?layer.outPoints:layer.inPoints);
      if(layer && layer.visible!==false && !layer.locked && pts && selectedEdge.index<pts.length){
        const samples=Array.from({length:33},(_,i)=>boundaryPoint(pts,selectedEdge.index,i/32).setZ(11));
        const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(samples),new THREE.LineBasicMaterial({color:0x22d3ee,depthTest:false}));
        line.renderOrder=1090;guideGroupRef.current.add(line);
      }
    }
    // Snap / Merge visual indicator ring
    if (shouldRenderGuides && snapPreviewRef.current) {
      const invScale = Math.max(0.3, Math.min(2.0, 1 / zoom));
      const { pos, mode: snapMode } = snapPreviewRef.current;
      const ringGeo = new THREE.RingGeometry(0.62 * invScale, 0.78 * invScale, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: snapMode === 'merge' ? 0xf43f5e : 0x06b6d4,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(pos[0], pos[1], 12);
      ring.renderOrder = 1100;
      ring.userData.snapIndicator=true;
      guideGroupRef.current.add(ring);
    }
  }, [layers, activeLayerId, mode, showGuides, resolveLayerTexture, isRecordingState, isUIHidden, zoomPercent, outputResolution.width, outputResolution.height, selectedEdge]);

  // Exact output pixels, independent of the editor camera, UI and current Input/Output mode.
  const makeCaptureRenderer = (resolution: OutputResolution) => {
    const r = new THREE.WebGLRenderer({antialias: !detectSoftwareWebGL(),alpha:false,preserveDrawingBuffer:true});
    r.outputColorSpace=THREE.SRGBColorSpace;
    r.setPixelRatio(1);
    r.setSize(resolution.width,resolution.height,false);
    if (r.domElement.width !== resolution.width || r.domElement.height !== resolution.height) {
      r.dispose(); throw new Error('Requested output resolution is unavailable.');
    }
    return r;
  };
  useEffect(() => {
    exportImageTriggerRef.current = () => {
      const resolution=outputResolutionRef.current;
      let capture: THREE.WebGLRenderer | null = null;
      try {
        capture=makeCaptureRenderer(resolution);
        capture.render(cleanSceneRef.current,createOutputCamera(resolution));
        const blobSource=capture.domElement.toDataURL('image/png');
        if (!blobSource.startsWith('data:image/png')) throw new Error('PNG capture failed');
        const a=document.createElement('a');a.href=blobSource;
        a.download=`MR_Mapping_${resolution.width}x${resolution.height}_${Date.now()}.png`;a.click();
        onNotify(`Saved clean PNG · ${resolution.width} × ${resolution.height}`,'success');
      } catch (err) {
        console.error('Output PNG export failed:',err);onNotify('Could not export that output resolution. Try a smaller frame.','error');
      } finally {capture?.dispose();capture?.forceContextLoss();}
    };
  }, [exportImageTriggerRef,onNotify]);

  // Fixed-size clean capture renderer is separate from editor zoom/pan and stays fixed while recording.
  useEffect(() => {
    recordTriggerRef.current = () => {
      if (!rendererRef.current) return;
      if (!isRecordingState) {
        if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
          onNotify('Video recording is not supported in this browser.','error');return;
        }
        const resolution={...outputResolutionRef.current};
        const mp4=['video/mp4;codecs=avc1','video/mp4;codecs=avc1.42E01E','video/mp4'];
        const webm=['video/webm;codecs=vp8','video/webm;codecs=vp9','video/webm'];
        const mimeType=[...mp4,...webm].find(t=>MediaRecorder.isTypeSupported(t));
        let stream:MediaStream | null=null;
        try {
          recordedChunksRef.current=[];
          const capture=makeCaptureRenderer(resolution);
          recordingRendererRef.current=capture;
          recordingCameraRef.current=createOutputCamera(resolution);
          capture.render(cleanSceneRef.current,recordingCameraRef.current);
          stream=capture.domElement.captureStream(resolution.width*resolution.height>1920*1080?30:60);
          const mr=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);
          const stopTracks=()=>stream?.getTracks().forEach(t=>t.stop());
          const cleanup=()=>{stopTracks();capture.dispose();capture.forceContextLoss();recordingRendererRef.current=null;recordingCameraRef.current=null;mediaRecorderRef.current=null;setIsRecordingState(false);onRecordStatusChange(false);};
          mr.ondataavailable=e=>{if(e.data.size>0)recordedChunksRef.current.push(e.data)};
          mr.onerror=()=>{cleanup();onNotify('Video recording interrupted. Try a smaller resolution.','error');};
          mr.onstop=()=>{
            const type=mr.mimeType||mimeType||'video/webm';const blob=new Blob(recordedChunksRef.current,{type});
            if(blob.size){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`MR_Mapping_${resolution.width}x${resolution.height}_${Date.now()}.${type.includes('mp4')?'mp4':'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);onNotify(type.includes('mp4')?'Clean MP4 saved':'Clean WebM saved · use MP4 if your projector requires it','success');}
            cleanup();
          };
          mr.start();mediaRecorderRef.current=mr;setIsRecordingState(true);onRecordStatusChange(true);
          onNotify(`Recording ${resolution.width} × ${resolution.height}`,'info');
        }catch(err){
          stream?.getTracks().forEach(t=>t.stop());recordingRendererRef.current?.dispose();recordingRendererRef.current?.forceContextLoss();recordingRendererRef.current=null;recordingCameraRef.current=null;
          console.error('Output recording failed:',err);onNotify('Could not start recording. Try a smaller resolution.','error');
        }
      } else if(mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    };
  }, [isRecordingState,onRecordStatusChange,onNotify,recordTriggerRef]);

  // Nudge selected node(s)
  const handleNudgePoint = useCallback(
    (dx: number, dy: number) => {
      if (activeLayerId === null || selectedNodesRef.current.length === 0) return;
      const activeLayer = latestLayersRef.current.find((l) => l.id === activeLayerId);
      if (!activeLayer || activeLayer.locked) return;

      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayerId) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p, idx) =>
          selectedNodesRef.current.includes(idx)
            ? { ...p, pos: [p.pos[0] + dx, p.pos[1] + dy, p.pos[2]] as [number, number, number] }
            : p
        );
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      updateLayers(newLayers);
      onHistoryChange(newLayers);
      broadcastSync(false, newLayers);

      if (selectedPointIndex !== null) {
        const updatedLayer = newLayers.find((l) => l.id === activeLayerId);
        const pts = updatedLayer ? (modeRef.current === 'OUTPUT' ? updatedLayer.outPoints : updatedLayer.inPoints) : null;
        if (pts && pts[selectedPointIndex]) {
          const pos = projectPointToScreen(pts[selectedPointIndex].pos);
          if (pos) setSelectedPointPos(pos);
        }
      }
    },
    [activeLayerId, selectedPointIndex, updateLayers, onHistoryChange, broadcastSync, projectPointToScreen]
  );

  // Delete currently selected point
  const handleDeleteNode = useCallback(() => {
    const activeLayer = latestLayersRef.current.find((l) => l.id === activeLayerId);
    if (!activeLayer || activeLayer.locked || selectedPointIndex === null) return;
    const targetPts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
    if (targetPts.length <= 3) {
      onNotify('A surface must keep at least 3 points.', 'warning');
      return;
    }

    const newLayers = latestLayersRef.current.map((ly) => {
      if (ly.id !== activeLayer.id) return ly;
      const outPts = [...ly.outPoints];
      const inPts = [...ly.inPoints];
      outPts.splice(selectedPointIndex, 1);
      inPts.splice(selectedPointIndex, 1);
      return { ...ly, outPoints: outPts, inPoints: inPts };
    });

    setSelectedPointIndex(null);
    setSelectedPointPos(null);
    selectedNodesRef.current = [];
    snapPreviewRef.current = null;
    updateLayers(newLayers);
    onHistoryChange(newLayers, true);
    broadcastSync(true, newLayers);
  }, [activeLayerId, selectedPointIndex, updateLayers, onHistoryChange, broadcastSync, onNotify]);

  // Arrow keys & Delete shortcut for selected point
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (selectedNodesRef.current.length > 0 && activeLayerId !== null) {
        let step = 0.05;
        if (e.shiftKey) step = 0.25;
        if (e.altKey) step = 0.01;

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
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          handleDeleteNode();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeLayerId, handleNudgePoint, handleDeleteNode]);

  // Toggle linear <-> smooth (curve) on double-click
  const toggleNodeTypeAtIndex = (targetLayerId: number, pointIndex: number) => {
    const targetLayer = latestLayersRef.current.find((l) => l.id === targetLayerId);
    if (!targetLayer || targetLayer.locked) return;

    const newLayers = latestLayersRef.current.map((ly) => {
      if (ly.id !== targetLayerId) return ly;
      const outPts = [...ly.outPoints];
      const inPts = [...ly.inPoints];
      const targetPts = modeRef.current === 'OUTPUT' ? outPts : inPts;
      const p = targetPts[pointIndex];
      if (!p) return ly;

      const newType = p.type === 'linear' ? 'smooth' : 'linear';
      const pPos = new THREE.Vector3().fromArray(p.pos);
      const pPrevPos = new THREE.Vector3().fromArray(targetPts[(pointIndex - 1 + targetPts.length) % targetPts.length].pos);
      const pNextPos = new THREE.Vector3().fromArray(targetPts[(pointIndex + 1) % targetPts.length].pos);

      const defaultH1 = pPrevPos.clone().sub(pPos).multiplyScalar(1 / 3).toArray() as [number, number, number];
      const defaultH2 = pNextPos.clone().sub(pPos).multiplyScalar(1 / 3).toArray() as [number, number, number];

      targetPts[pointIndex] = {
        ...p,
        type: newType,
        h1: newType === 'smooth' ? defaultH1 : [0, 0, 0],
        h2: newType === 'smooth' ? defaultH2 : [0, 0, 0],
      };

      return { ...ly, outPoints: outPts, inPoints: inPts };
    });

    updateLayers(newLayers);
    onHistoryChange(newLayers, true);
    broadcastSync(true, newLayers);
    onNotify(
      (modeRef.current === 'OUTPUT'
        ? newLayers.find((l) => l.id === targetLayerId)?.outPoints[pointIndex]?.type
        : newLayers.find((l) => l.id === targetLayerId)?.inPoints[pointIndex]?.type) === 'smooth'
        ? 'Point set to Curve (Bezier handles enabled)'
        : 'Point set to Linear',
      'info'
    );
  };

  // Coordinate helpers
  const getNDCFromClient = (clientX: number, clientY: number) => {
    if (!containerRef.current) return new THREE.Vector2();
    const rect = containerRef.current.getBoundingClientRect();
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

  const startSinglePointer = (clientX: number, clientY: number, isTouch: boolean) => {
    const ndc = getNDCFromClient(clientX, clientY);
    const wp = getWorldPos(ndc);

    if (isPanMode) {
      setSelectedEdge(null);
      isDraggingRef.current = true;
      dragPartRef.current = 'pan';
      panStartRef.current.copy(ndc);
      return;
    }

    if (!cameraRef.current) return;

    const zoom = cameraRef.current.zoom || 1.0;
    const hitRadiusWorld = (isTouch ? 1.85 : 1.15) / zoom;
    const activeLayer = latestLayersRef.current.find((l) => l.id === activeLayerId);

    // 1. Check Transform Gizmos on active unlocked layer first
    if (activeLayer && !activeLayer.locked && showGuides && !isUIHidden) {
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, cameraRef.current);
      const gizmoHits = raycaster.intersectObjects(guideGroupRef.current.children, false);
      const gizmo = gizmoHits.find(
        (h) => h.object.userData?.part === 'scale' || h.object.userData?.part === 'rotate'
      );
      if (gizmo) {
        setSelectedEdge(null);
        const part = gizmo.object.userData.part as string;
        const pts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
        const center = new THREE.Vector3();
        pts.forEach((p) => center.add(new THREE.Vector3().fromArray(p.pos)));
        center.divideScalar(pts.length);
        centerPointRef.current.copy(center);

        initialPtsRef.current = pts.map((p) => ({
          pos: new THREE.Vector3().fromArray(p.pos).sub(center),
          h1: new THREE.Vector3().fromArray(p.h1),
          h2: new THREE.Vector3().fromArray(p.h2),
        }));

        if (part === 'scale') {
          initialScaleDistRef.current = Math.max(0.05, wp.distanceTo(center));
        } else {
          initialRotateAngleRef.current = Math.atan2(wp.y - center.y, wp.x - center.x);
        }

        dragLayerIdRef.current = activeLayer.id;
        isDraggingRef.current = true;
        dragPartRef.current = part;
        didMutateDuringDragRef.current = false;
        previousWorldPosRef.current.copy(wp);
        return;
      }
    }

    // 2. Proximity check for Bezier handles & nodes on active unlocked layer
    let bestHit: { layerId: number; pointIdx: number; part: string; dist: number } | null = null;
    if (activeLayer && !activeLayer.locked && showGuides && !isUIHidden) {
      const pts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
      pts.forEach((p, pIdx) => {
        const pPos = new THREE.Vector3().fromArray(p.pos);

        if (p.type === 'smooth') {
          const pPrev = pts[(pIdx - 1 + pts.length) % pts.length];
          const pNext = pts[(pIdx + 1) % pts.length];
          const nodes = pointsToNodes([pPrev, p, pNext]);
          const h1Pos = pPos.clone().add(getEffectiveH1(nodes[1], nodes[0]));
          const h2Pos = pPos.clone().add(getEffectiveH2(nodes[1], nodes[2]));

          const d1 = wp.distanceTo(h1Pos);
          if (d1 < hitRadiusWorld && (!bestHit || d1 < bestHit.dist)) {
            bestHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'ctrl1', dist: d1 };
          }
          const d2 = wp.distanceTo(h2Pos);
          if (d2 < hitRadiusWorld && (!bestHit || d2 < bestHit.dist)) {
            bestHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'ctrl2', dist: d2 };
          }
        }

        const dNode = wp.distanceTo(pPos);
        if (dNode < hitRadiusWorld && (!bestHit || dNode < bestHit.dist)) {
          bestHit = { layerId: activeLayer.id, pointIdx: pIdx, part: 'node', dist: dNode };
        }
      });
    }

    // 3. Fallback: select unlocked visible layer nodes
    if (!bestHit && showGuides && !isUIHidden) {
      latestLayersRef.current.forEach((ly) => {
        if (ly.visible === false || ly.locked) return;
        const pts = modeRef.current === 'OUTPUT' ? ly.outPoints : ly.inPoints;
        pts.forEach((p, pIdx) => {
          const pPos = new THREE.Vector3().fromArray(p.pos);
          const dNode = wp.distanceTo(pPos);
          if (dNode < hitRadiusWorld && (!bestHit || dNode < bestHit.dist)) {
            bestHit = { layerId: ly.id, pointIdx: pIdx, part: 'node', dist: dNode };
          }
        });
      });
    }

    const now = Date.now();
    const isDoubleTap = now - lastTapTimeRef.current < 320;

    if (bestHit) {
      setSelectedEdge(null);
      const hit = bestHit as { layerId: number; pointIdx: number; part: string; dist: number };
      if (hit.layerId !== activeLayerId) {
        setActiveLayerId(hit.layerId);
      }

      if (hit.part === 'node') {
        const isNodeDoubleTap =
          isDoubleTap &&
          lastHitNodeRef.current?.layerId === hit.layerId &&
          lastHitNodeRef.current?.pointIdx === hit.pointIdx;

        lastTapTimeRef.current = now;
        lastHitNodeRef.current = { layerId: hit.layerId, pointIdx: hit.pointIdx };

        if (isNodeDoubleTap) {
          toggleNodeTypeAtIndex(hit.layerId, hit.pointIdx);
          return;
        }

        dragLayerIdRef.current = hit.layerId;
        isDraggingRef.current = true;
        dragPartRef.current = 'node';
        didMutateDuringDragRef.current = false;
        previousWorldPosRef.current.copy(wp);

        const ptIdx = hit.pointIdx;
        if (isMultiSelect) {
          if (!selectedNodesRef.current.includes(ptIdx)) {
            selectedNodesRef.current = [...selectedNodesRef.current, ptIdx];
          }
        } else {
          selectedNodesRef.current = [ptIdx];
        }

        setSelectedPointIndex(ptIdx);
        const ly = latestLayersRef.current.find((l) => l.id === hit.layerId);
        const pts = ly ? (modeRef.current === 'OUTPUT' ? ly.outPoints : ly.inPoints) : null;
        if (pts && pts[ptIdx]) {
          rawDragRef.current={anchor:new THREE.Vector3().fromArray(pts[selectedNodesRef.current[0]].pos),pointer:wp.clone()};
          const screenPos = projectPointToScreen(pts[ptIdx].pos);
          if (screenPos) setSelectedPointPos(screenPos);
        }
        return;
      }

      // Bezier handle drag
      dragLayerIdRef.current = hit.layerId;
      isDraggingRef.current = true;
      dragPartRef.current = hit.part;
      didMutateDuringDragRef.current = false;
      previousWorldPosRef.current.copy(wp);
      selectedNodesRef.current = [hit.pointIdx];
      setSelectedPointIndex(hit.pointIdx);
      return;
    }

    lastTapTimeRef.current = now;
    lastHitNodeRef.current = null;

    // 4. Double-click / double-tap near edge to insert new Bezier point
    if (isDoubleTap && activeLayer && !activeLayer.locked && showGuides && !isUIHidden) {
      const currentPts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
      let bestDist = Infinity;
      let insertIdx = -1;
      let newPos: THREE.Vector3 | null = null;
      const insertThreshold = (isTouch ? 1.6 : 1.0) / zoom;

      for (let i = 0; i < currentPts.length; i++) {
        const n0 = currentPts[i];
        const n1 = currentPts[(i + 1) % currentPts.length];
        const nodes = pointsToNodes([n0, n1]);
        const p0 = nodes[0].pos;
        const p1 = p0.clone().add(n0.type === 'smooth' ? nodes[0].h2 : nodes[1].pos.clone().sub(p0).multiplyScalar(1 / 3));
        const p3 = nodes[1].pos;
        const p2 = p3.clone().add(n1.type === 'smooth' ? nodes[1].h1 : p0.clone().sub(p3).multiplyScalar(1 / 3));

        for (let t = 0.05; t <= 0.95; t += 0.05) {
          const pt = cubicBezier(p0, p1, p2, p3, t);
          const d = wp.distanceTo(pt);
          if (d < bestDist) {
            bestDist = d;
            insertIdx = i + 1;
            newPos = pt.clone();
          }
        }
      }

      if (insertIdx !== -1 && bestDist < insertThreshold && newPos) {
        const newLayerData = latestLayersRef.current.map((ly) => {
          if (ly.id !== activeLayer.id) return ly;
          const outPts = [...ly.outPoints];
          const inPts = [...ly.inPoints];

          const newPoint: PointData = {
            pos: [newPos!.x, newPos!.y, 0],
            h1: [0, 0, 0],
            h2: [0, 0, 0],
            type: 'linear',
            isCorner: false,
          };

          if (modeRef.current === 'OUTPUT') {
            outPts.splice(insertIdx, 0, newPoint);
            // Insert matching midpoint in INPUT so indices stay synchronized
            const inPrev = inPts[(insertIdx - 1 + inPts.length) % inPts.length];
            const inNext = inPts[insertIdx % inPts.length];
            inPts.splice(insertIdx, 0, {
              pos: [
                (inPrev.pos[0] + inNext.pos[0]) / 2,
                (inPrev.pos[1] + inNext.pos[1]) / 2,
                0,
              ],
              h1: [0, 0, 0],
              h2: [0, 0, 0],
              type: 'linear',
              isCorner: false,
            });
          } else {
            inPts.splice(insertIdx, 0, newPoint);
            const outPrev = outPts[(insertIdx - 1 + outPts.length) % outPts.length];
            const outNext = outPts[insertIdx % outPts.length];
            outPts.splice(insertIdx, 0, {
              pos: [
                (outPrev.pos[0] + outNext.pos[0]) / 2,
                (outPrev.pos[1] + outNext.pos[1]) / 2,
                0,
              ],
              h1: [0, 0, 0],
              h2: [0, 0, 0],
              type: 'linear',
              isCorner: false,
            });
          }

          return { ...ly, outPoints: outPts, inPoints: inPts };
        });

        setSelectedEdge(null);
        updateLayers(newLayerData);
        onHistoryChange(newLayerData, true);
        broadcastSync(true, newLayerData);
        onNotify('Added new point (double-tap point to toggle Curve)', 'info');
        return;
      }
    }

    // Direct edge drag translates its two endpoints, keeping the Bezier handles relative.
    // Double-tap insertion above always takes precedence.
    if(showGuides && !isUIHidden){
      const edgeRadius=(isTouch?1.0:0.65)/zoom;
      let hit:{layer:LayerData;edge:number;t:number;distance:number}|null=null;
      const ordered=[...latestLayersRef.current].sort((a,b)=>Number(b.id===activeLayerId)-Number(a.id===activeLayerId));
      for(const layer of ordered){
        if(layer.locked||layer.visible===false)continue;
        const points=modeRef.current==='OUTPUT'?layer.outPoints:layer.inPoints;
        const near=nearestBoundary(points,wp);
        if(near && near.distance<edgeRadius && (!hit||near.distance<hit.distance)){
          hit={layer,edge:near.edge,t:near.t,distance:near.distance};
        }
      }
      if(hit){
        const pts=modeRef.current==='OUTPUT'?hit.layer.outPoints:hit.layer.inPoints;
        edgeDragRef.current={indices:[hit.edge,(hit.edge+1)%pts.length],t:hit.t};
        rawDragRef.current={anchor:boundaryPoint(pts,hit.edge,hit.t),pointer:wp.clone()};
        setActiveLayerId(hit.layer.id);
        setSelectedEdge({layerId:hit.layer.id,index:hit.edge});
        selectedNodesRef.current=[];setSelectedPointIndex(null);setSelectedPointPos(null);
        dragLayerIdRef.current=hit.layer.id;dragPartRef.current='edge';isDraggingRef.current=true;
        didMutateDuringDragRef.current=false;previousWorldPosRef.current.copy(wp);return;
      }
    }

    // 5. Raycast body for moving entire surface
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(ndc, cameraRef.current);
    const targetGroup = modeRef.current === 'OUTPUT' ? outputGroupRef.current : inputGroupRef.current;
    const hits = raycaster.intersectObjects(targetGroup.children, true);
    const bodyHit = hits.find((h) => h.object.userData?.layerId !== undefined);

    if (bodyHit) {
      setSelectedEdge(null);
      const hitLayerId = bodyHit.object.userData.layerId as number;
      const hitLayer = latestLayersRef.current.find((l) => l.id === hitLayerId);
      if (hitLayerId !== activeLayerId) {
        setActiveLayerId(hitLayerId);
      }
      if (hitLayer && !hitLayer.locked) {
        dragLayerIdRef.current = hitLayerId;
        isDraggingRef.current = true;
        dragPartRef.current = 'body';
        didMutateDuringDragRef.current = false;
        previousWorldPosRef.current.copy(wp);
      }
      return;
    }

    // Click outside -> deselect point
    setSelectedEdge(null);
    selectedNodesRef.current = [];
    setSelectedPointIndex(null);
    setSelectedPointPos(null);
    snapPreviewRef.current = null;
  };

  const moveSinglePointer = (clientX: number, clientY: number) => {
    if (!isDraggingRef.current) return;
    const ndc = getNDCFromClient(clientX, clientY);
    const wp = getWorldPos(ndc);

    if (dragPartRef.current === 'pan') {
      if (cameraRef.current) {
        const aspect = containerSize.w / Math.max(1, containerSize.h);
        const worldW = (cameraRef.current.right-cameraRef.current.left) / cameraRef.current.zoom;
        const worldH = (cameraRef.current.top-cameraRef.current.bottom) / cameraRef.current.zoom;
        cameraRef.current.position.x -= ((ndc.x - panStartRef.current.x) * worldW) / 2;
        cameraRef.current.position.y -= ((ndc.y - panStartRef.current.y) * worldH) / 2;
        panStartRef.current.copy(ndc);
        refreshSelectedPopupPosition();
      }
      return;
    }

    const activeLayer = latestLayersRef.current.find((l) => l.id === dragLayerIdRef.current);
    if (!activeLayer || activeLayer.locked) return;

    let delta = wp.clone().sub(previousWorldPosRef.current);
    snapPreviewRef.current = null;

    if (dragPartRef.current === 'node') {
      const primaryIdx = selectedNodesRef.current[0];
      if (primaryIdx !== undefined) {
        const targetPts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
        const primaryNode = targetPts[primaryIdx];
        if (primaryNode) {
          const currentPos = new THREE.Vector3().fromArray(primaryNode.pos);
          const raw=rawDragRef.current;
          const candidatePos=raw?raw.anchor.clone().add(wp.clone().sub(raw.pointer)):currentPos.clone().add(delta);
          delta=candidatePos.clone().sub(currentPos);
          const zoom = cameraRef.current?.zoom || 1.0;

          // Check merge proximity inside same shape first
          if (targetPts.length > 3) {
            const mergeThreshold = 0.52 / zoom;
            for (let otherIdx = 0; otherIdx < targetPts.length; otherIdx++) {
              if (selectedNodesRef.current.includes(otherIdx)) continue;
              const otherPos = new THREE.Vector3().fromArray(targetPts[otherIdx].pos);
              if (candidatePos.distanceTo(otherPos) < mergeThreshold) {
                snapPreviewRef.current = { pos: targetPts[otherIdx].pos, mode: 'merge' };
                break;
              }
            }
          }

          // Check magnetic snapping to other layers' points
          if (!snapPreviewRef.current && snapEnabledRef.current) {
            const c=cameraRef.current;
            const threshold=Math.max(0.65/zoom,c?12*(c.top-c.bottom)/(Math.max(containerSize.h,1)*zoom):0);
            const snappedPos=nearestSurfaceSnap(latestLayersRef.current,modeRef.current,activeLayer.id,candidatePos,threshold);
            if (snappedPos) {
              const target = snappedPos as THREE.Vector3;
              delta = target.clone().sub(currentPos);
              snapPreviewRef.current = { pos: [target.x, target.y, 0], mode: 'snap' };
            }
          }
        }
      }

      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayer.id) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p, idx) => {
          if (selectedNodesRef.current.includes(idx)) {
            const pPos = new THREE.Vector3().fromArray(p.pos).add(delta);
            return { ...p, pos: [pPos.x, pPos.y, 0] as [number, number, number] };
          }
          return p;
        });
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      didMutateDuringDragRef.current = true;
      previousWorldPosRef.current.copy(wp);
      updateLayers(newLayers);
      broadcastSync(false, newLayers);

      if (selectedPointIndex !== null) {
        const updatedLy = newLayers.find((l) => l.id === activeLayer.id);
        const pts = updatedLy ? (modeRef.current === 'OUTPUT' ? updatedLy.outPoints : updatedLy.inPoints) : null;
        if (pts && pts[selectedPointIndex]) {
          const sp = projectPointToScreen(pts[selectedPointIndex].pos);
          if (sp) setSelectedPointPos(sp);
        }
      }
    } else if (dragPartRef.current==='edge' && edgeDragRef.current) {
      const {indices,t}=edgeDragRef.current;
      const pts=modeRef.current==='OUTPUT'?activeLayer.outPoints:activeLayer.inPoints;
      if(indices.some(i=>i>=pts.length))return;
      const current=boundaryPoint(pts,indices[0],t);
      const raw=rawDragRef.current;
      const anchor=raw?raw.anchor.clone().add(wp.clone().sub(raw.pointer)):current.clone().add(delta);
      delta=anchor.clone().sub(current);
      if(snapEnabledRef.current){
        const zoom=cameraRef.current?.zoom||1;
        const c=cameraRef.current;
        const threshold=Math.max(0.65/zoom,c?12*(c.top-c.bottom)/(Math.max(containerSize.h,1)*zoom):0);
        const target=nearestSurfaceSnap(latestLayersRef.current,modeRef.current,activeLayer.id,anchor,threshold);
        if(target){
          delta.add(target.clone().sub(anchor));
          snapPreviewRef.current={pos:[target.x,target.y,0],mode:'snap'};
        }
      }
      const newLayers=latestLayersRef.current.map(ly=>{
        if(ly.id!==activeLayer.id)return ly;
        const updated=pts.map((p,i)=>{
          if(!indices.includes(i))return p;
          const v=new THREE.Vector3().fromArray(p.pos).add(delta);
          return {...p,pos:[v.x,v.y,0] as [number,number,number]};
        });
        return modeRef.current==='OUTPUT'? {...ly,outPoints:updated}:{...ly,inPoints:updated};
      });
      didMutateDuringDragRef.current=true;previousWorldPosRef.current.copy(wp);
      updateLayers(newLayers);broadcastSync(false,newLayers);
    } else if (dragPartRef.current === 'scale') {
      const currentDist = wp.distanceTo(centerPointRef.current);
      const scaleFactor = Math.max(0.1, currentDist / initialScaleDistRef.current);

      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayer.id) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p, i) => {
          const init = initialPtsRef.current[i];
          if (!init) return p;
          const newPos = centerPointRef.current.clone().add(init.pos.clone().multiplyScalar(scaleFactor));
          const newH1 = init.h1.clone().multiplyScalar(scaleFactor);
          const newH2 = init.h2.clone().multiplyScalar(scaleFactor);
          return {
            ...p,
            pos: [newPos.x, newPos.y, 0] as [number, number, number],
            h1: [newH1.x, newH1.y, 0] as [number, number, number],
            h2: [newH2.x, newH2.y, 0] as [number, number, number],
          };
        });
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      didMutateDuringDragRef.current = true;
      updateLayers(newLayers);
      broadcastSync(false, newLayers);
    } else if (dragPartRef.current === 'rotate') {
      const currentAngle = Math.atan2(wp.y - centerPointRef.current.y, wp.x - centerPointRef.current.x);
      const angleDelta = currentAngle - initialRotateAngleRef.current;
      const zAxis = new THREE.Vector3(0, 0, 1);

      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayer.id) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p, i) => {
          const init = initialPtsRef.current[i];
          if (!init) return p;
          const rotPos = init.pos.clone().applyAxisAngle(zAxis, angleDelta);
          const newPos = centerPointRef.current.clone().add(rotPos);
          const newH1 = init.h1.clone().applyAxisAngle(zAxis, angleDelta);
          const newH2 = init.h2.clone().applyAxisAngle(zAxis, angleDelta);
          return {
            ...p,
            pos: [newPos.x, newPos.y, 0] as [number, number, number],
            h1: [newH1.x, newH1.y, 0] as [number, number, number],
            h2: [newH2.x, newH2.y, 0] as [number, number, number],
          };
        });
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      didMutateDuringDragRef.current = true;
      updateLayers(newLayers);
      broadcastSync(false, newLayers);
    } else if (dragPartRef.current === 'body') {
      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayer.id) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p) => {
          const pPos = new THREE.Vector3().fromArray(p.pos).add(delta);
          return { ...p, pos: [pPos.x, pPos.y, 0] as [number, number, number] };
        });
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      didMutateDuringDragRef.current = true;
      previousWorldPosRef.current.copy(wp);
      updateLayers(newLayers);
      broadcastSync(false, newLayers);
    } else if (dragPartRef.current === 'ctrl1' || dragPartRef.current === 'ctrl2') {
      const pIdx = selectedNodesRef.current[0];
      const isCtrl1 = dragPartRef.current === 'ctrl1';

      const newLayers = latestLayersRef.current.map((ly) => {
        if (ly.id !== activeLayer.id) return ly;
        const targetPts = modeRef.current === 'OUTPUT' ? [...ly.outPoints] : [...ly.inPoints];
        const updated = targetPts.map((p, idx) => {
          if (idx !== pIdx) return p;
          const pPos = new THREE.Vector3().fromArray(p.pos);
          const offset = wp.clone().sub(pPos);
          const h1 = isCtrl1 ? offset : offset.clone().multiplyScalar(-1);
          const h2 = isCtrl1 ? offset.clone().multiplyScalar(-1) : offset;
          return {
            ...p,
            h1: [h1.x, h1.y, 0] as [number, number, number],
            h2: [h2.x, h2.y, 0] as [number, number, number],
          };
        });
        return modeRef.current === 'OUTPUT' ? { ...ly, outPoints: updated } : { ...ly, inPoints: updated };
      });

      didMutateDuringDragRef.current = true;
      updateLayers(newLayers);
      broadcastSync(false, newLayers);
    }
  };

  const endSinglePointer = () => {
    if (!isDraggingRef.current) return;

    let finalLayers = latestLayersRef.current;
    let shouldPushHistory = didMutateDuringDragRef.current;

    if (dragPartRef.current === 'node' && selectedNodesRef.current.length > 0) {
      const primaryIdx = selectedNodesRef.current[0];
      const activeLayer = latestLayersRef.current.find((l) => l.id === dragLayerIdRef.current);
      if (activeLayer && !activeLayer.locked) {
        const targetPts = modeRef.current === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints;
        const primaryNode = targetPts[primaryIdx];
        if (primaryNode && targetPts.length > 3) {
          const pPos = new THREE.Vector3().fromArray(primaryNode.pos);
          const threshold = 0.52 / (cameraRef.current?.zoom || 1.0);
          let closeIdx: number | null = null;
          targetPts.forEach((otherP, otherIdx) => {
            if (otherIdx === primaryIdx) return;
            if (pPos.distanceTo(new THREE.Vector3().fromArray(otherP.pos)) < threshold) {
              closeIdx = otherIdx;
            }
          });

          if (closeIdx !== null) {
            finalLayers = latestLayersRef.current.map((ly) => {
              if (ly.id !== activeLayer.id) return ly;
              const outPts = [...ly.outPoints];
              const inPts = [...ly.inPoints];
              outPts.splice(primaryIdx, 1);
              inPts.splice(primaryIdx, 1);
              return { ...ly, outPoints: outPts, inPoints: inPts };
            });
            setSelectedPointIndex(null);
            setSelectedPointPos(null);
            selectedNodesRef.current = [];
            updateLayers(finalLayers);
            shouldPushHistory = true;
            onNotify('Point merged and deleted', 'info');
          }
        }
      }
    }

    snapPreviewRef.current = null;
    edgeDragRef.current=null;
    rawDragRef.current=null;
    for(const obj of [...guideGroupRef.current.children]){
      if(obj.userData.snapIndicator && obj instanceof THREE.Mesh){
        guideGroupRef.current.remove(obj);obj.geometry.dispose();(obj.material as THREE.Material).dispose();
      }
    }
    if(shouldPushHistory)lastTapTimeRef.current=0;
    isDraggingRef.current = false;
    dragPartRef.current = null;
    didMutateDuringDragRef.current = false;

    if (shouldPushHistory) {
      onHistoryChange(finalLayers, true);
      broadcastSync(true, finalLayers);
    }
  };

  // Mouse handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1) {
      // Middle mouse button pans
      isDraggingRef.current = true;
      dragPartRef.current = 'pan';
      panStartRef.current.copy(getNDCFromClient(e.clientX, e.clientY));
      return;
    }
    if (e.button !== 0) return;
    startSinglePointer(e.clientX, e.clientY, false);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    moveSinglePointer(e.clientX, e.clientY);
  };

  const handleMouseUp = () => {
    endSinglePointer();
  };

  // Touch handlers (1-finger edit, 2-finger pinch zoom & pan, 2/3-finger tap Undo/Redo)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchGestureRef.current = {
        active: false,
        maxFingers: 1,
        startTime: Date.now(),
        moved: false,
        prevDist: 0,
        prevMidX: e.touches[0].clientX,
        prevMidY: e.touches[0].clientY,
      };
      startSinglePointer(e.touches[0].clientX, e.touches[0].clientY, true);
    } else if (e.touches.length >= 2) {
      // Cancel active single drag cleanly when switching to multi-touch gesture
      isDraggingRef.current = false;
      dragPartRef.current = null;
      snapPreviewRef.current = null;

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;

      touchGestureRef.current = {
        active: true,
        maxFingers: Math.max(touchGestureRef.current.maxFingers, e.touches.length),
        startTime: touchGestureRef.current.active ? touchGestureRef.current.startTime : Date.now(),
        moved: false,
        prevDist: dist,
        prevMidX: midX,
        prevMidY: midY,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && !touchGestureRef.current.active) {
      touchGestureRef.current.moved = true;
      moveSinglePointer(e.touches[0].clientX, e.touches[0].clientY);
    } else if (e.touches.length >= 2 && cameraRef.current && containerRef.current) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;

      const distDelta = Math.abs(dist - touchGestureRef.current.prevDist);
      const panDist = Math.hypot(midX - touchGestureRef.current.prevMidX, midY - touchGestureRef.current.prevMidY);

      if (distDelta > 4 || panDist > 4) {
        touchGestureRef.current.moved = true;
      }

      if (touchGestureRef.current.prevDist > 10 && dist > 10) {
        const scale = dist / touchGestureRef.current.prevDist;
        const newZoom = Math.max(0.25, Math.min(12.0, cameraRef.current.zoom * scale));
        cameraRef.current.zoom = newZoom;
        cameraRef.current.updateProjectionMatrix();
        setZoomPercent(Math.round(newZoom * 100));
      }

      const rect = containerRef.current.getBoundingClientRect();
      const aspect = rect.width / Math.max(1, rect.height);
      const worldW = (cameraRef.current.right-cameraRef.current.left) / cameraRef.current.zoom;
      const worldH = (cameraRef.current.top-cameraRef.current.bottom) / cameraRef.current.zoom;
      cameraRef.current.position.x -= ((midX - touchGestureRef.current.prevMidX) / rect.width) * worldW;
      cameraRef.current.position.y += ((midY - touchGestureRef.current.prevMidY) / rect.height) * worldH;

      touchGestureRef.current.prevDist = dist;
      touchGestureRef.current.prevMidX = midX;
      touchGestureRef.current.prevMidY = midY;
      refreshSelectedPopupPosition();
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchGestureRef.current.active && e.touches.length === 0) {
      const elapsed = Date.now() - touchGestureRef.current.startTime;
      if (!touchGestureRef.current.moved && elapsed < 320) {
        if (touchGestureRef.current.maxFingers === 2) {
          onUndo();
          onNotify('Undo', 'info');
        } else if (touchGestureRef.current.maxFingers >= 3) {
          onRedo();
          onNotify('Redo', 'info');
        }
      }
      touchGestureRef.current.active = false;
      touchGestureRef.current.maxFingers = 0;
      return;
    }

    if (e.touches.length === 0) {
      endSinglePointer();
    }
  };

  // Zoom controls
  const applyZoom = (factor: number) => {
    if (!cameraRef.current) return;
    const newZoom = Math.max(0.25, Math.min(12.0, cameraRef.current.zoom * factor));
    cameraRef.current.zoom = newZoom;
    cameraRef.current.updateProjectionMatrix();
    setZoomPercent(Math.round(newZoom * 100));
    refreshSelectedPopupPosition();
  };

  const handleWheel = (e: React.WheelEvent) => {
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
    applyZoom(zoomFactor);
  };

  const handleResetZoom = () => {
    if (!cameraRef.current) return;
    cameraRef.current.zoom = 1.0;
    cameraRef.current.position.set(0, 0, 100);
    cameraRef.current.updateProjectionMatrix();
    setZoomPercent(100);
    refreshSelectedPopupPosition();
  };

  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const activePts = activeLayer ? (mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints) : null;
  const activeNode =
    activePts && selectedPointIndex !== null ? activePts[selectedPointIndex] || null : null;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheel}
      style={{ touchAction: 'none' }}
      className={`w-full h-full bg-[#060709] relative overflow-hidden select-none ${
        isPanMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
      }`}
    >
      {/* Isolated WebGL canvas host */}
      <div ref={canvasHostRef} className="w-full h-full" />

      {/* WebGL context lost fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-[1100] bg-[#060709]/95 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm rounded-xl bg-[#111318] border border-[#262A35] p-6 space-y-3">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Graphics context interrupted</h2>
            <p className="text-xs text-[#94A3B8]">
              The WebGL renderer is waiting to restore. Your layers and media are safely auto-saved.
            </p>
          </div>
        </div>
      )}

      {/* Recording elapsed indicator (static, no pulsing dot) */}
      {isRecordingState && !isUIHidden && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-lg bg-[#1D1014] border border-[#F43F5E]/70 text-[#FFE4E6] text-xs font-mono tabular-nums flex items-center gap-2 pointer-events-none">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#F43F5E] shrink-0" />
          <span>REC {formatTimer(recordSeconds)} · Guides Hidden</span>
        </div>
      )}

      {!isUIHidden && mode==='OUTPUT' && <div className="absolute bottom-[60px] sm:bottom-3 left-3 z-20 px-2.5 py-2 rounded-md bg-[#111318]/90 border border-[#262A35] text-[11px] font-mono text-[#94A3B8] pointer-events-none">OUTPUT {outputResolution.width} × {outputResolution.height}</div>}
      {/* Bottom-right compact zoom & snap bar */}
      {!isUIHidden && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="fixed bottom-3 right-3 z-30 flex items-center gap-1 bg-[#111318] border border-[#262A35] p-1 rounded-lg shadow-xl text-xs"
        >
          <button
            onClick={onToggleSnap}
            className={`min-h-[38px] px-2.5 rounded-md flex items-center gap-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
              snapEnabled
                ? 'bg-[#06B6D4]/20 text-[#06B6D4]'
                : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
            }`}
            aria-label="Snap"
            aria-pressed={snapEnabled}
            title="Snap vertices and edges to nearby surfaces"
          >
            <Magnet className="w-3.5 h-3.5" />
            <span>Snap {snapEnabled ? "ON" : "OFF"}</span>
          </button>

          <div className="w-px h-5 bg-[#262A35] mx-0.5" />

          <button
            onClick={() => applyZoom(0.8)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus className="w-4 h-4" />
          </button>

          <button
            onClick={handleResetZoom}
            className="min-h-[38px] px-2 rounded-md font-mono text-xs tabular-nums text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer whitespace-nowrap"
            title="Reset zoom and pan"
          >
            {zoomPercent}%
          </button>

          <button
            onClick={() => applyZoom(1.25)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            onClick={handleResetZoom}
            className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer"
            aria-label="Fit canvas"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Point Delete Popup (all points, clamped inside screen) */}
      {selectedPointPos && activeNode && activePts && selectedPointIndex !== null && showGuides && !isUIHidden && !isRecordingState && (
        <FloatingNodeMenu
          visible={true}
          x={selectedPointPos.x}
          y={selectedPointPos.y}
          containerWidth={containerSize.w}
          containerHeight={containerSize.h}
          pointIndex={selectedPointIndex}
          nodeType={activeNode.type}
          canDelete={activePts.length > 3}
          onDelete={handleDeleteNode}
        />
      )}
    </div>
  );
};

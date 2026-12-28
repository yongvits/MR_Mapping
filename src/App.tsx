import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Eye } from 'lucide-react';
import { AppMode, BlendMode, LayerData, MediaItem, MediaMeta, OutputResolution, PlaybackState, ProjectData, ToastMessage } from './types';
import { ViewportCanvas } from './components/ViewportCanvas';
import { HeaderBar } from './components/HeaderBar';
import { Sidebar } from './components/Sidebar';
import { StartOverlay } from './components/StartOverlay';
import { ProjectorView } from './components/ProjectorView';
import { ToastStack } from './components/ToastStack';
import { RenderDialog } from './components/RenderDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { base64ToBlob, DB, fileToBase64 } from './lib/indexedDB';
import { DEFAULT_OUTPUT, normalizeOutput } from './lib/outputFrame';
import { createVideoElement, ensureMediaTexture } from './lib/mediaUtils';

const createDefaultPoints = () => [
  { pos: [-6, 6, 0] as [number, number, number], h1: [0, 0, 0] as [number, number, number], h2: [0, 0, 0] as [number, number, number], type: 'linear' as const, isCorner: true },
  { pos: [6, 6, 0] as [number, number, number], h1: [0, 0, 0] as [number, number, number], h2: [0, 0, 0] as [number, number, number], type: 'linear' as const, isCorner: true },
  { pos: [6, -6, 0] as [number, number, number], h1: [0, 0, 0] as [number, number, number], h2: [0, 0, 0] as [number, number, number], type: 'linear' as const, isCorner: true },
  { pos: [-6, -6, 0] as [number, number, number], h1: [0, 0, 0] as [number, number, number], h2: [0, 0, 0] as [number, number, number], type: 'linear' as const, isCorner: true },
];

export default function App() {
  const isProjectorMode = new URLSearchParams(window.location.search).get('projector') === 'true';
  if (isProjectorMode) {
    return <ProjectorView />;
  }
  return <MappingStudio />;
}

function MappingStudio() {
  const [hasStarted, setHasStarted] = useState(false);
  const [mode, setMode] = useState<AppMode>('OUTPUT');
  const [showGuides, setShowGuides] = useState(true);
  const [isPanMode, setIsPanMode] = useState(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => window.innerWidth >= 900);
  const [isRecording, setIsRecording] = useState(false);
  const [isUIHidden, setIsUIHidden] = useState(false);
  const [renderDialogOpen,setRenderDialogOpen]=useState(false);

  // Layers & Media
  const [layers, setLayers] = useState<LayerData[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<number | null>(null);
  const [layerCounter, setLayerCounter] = useState(1);
  const [mediaPool, setMediaPool] = useState<Record<string, MediaItem>>({});
  const [isCheckerActive, setIsCheckerActive] = useState(false);
  const [outputResolution, setOutputResolution] = useState<OutputResolution>({...DEFAULT_OUTPUT});
  const outputResolutionRef = useRef(outputResolution);
  const checkerRef = useRef(false);
  outputResolutionRef.current = outputResolution;
  checkerRef.current = isCheckerActive;
  const restoreResolution = (value: unknown) => {
    const normalized = normalizeOutput(value);
    outputResolutionRef.current = normalized;
    setOutputResolution(normalized);
  };

  // History flags for button state
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Notifications & Confirm dialog
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const toastIdRef = useRef(1);

  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'info') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, text, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Synchronized refs
  const layersRef = useRef<LayerData[]>(layers);
  const activeLayerIdRef = useRef<number | null>(activeLayerId);
  const layerCounterRef = useRef<number>(layerCounter);
  const mediaPoolRef = useRef<Record<string, MediaItem>>(mediaPool);
  const spaceHeldRef = useRef(false);
  const panBeforeSpaceRef = useRef(false);

  layersRef.current = layers;
  activeLayerIdRef.current = activeLayerId;
  layerCounterRef.current = layerCounter;
  mediaPoolRef.current = mediaPool;

  // Undo / Redo stack refs
  const historyStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const historyDebounceRef = useRef<number | null>(null);

  // Triggers & BroadcastChannel
  const recordTriggerRef = useRef<(() => void) | null>(null);
  const exportImageTriggerRef = useRef<(() => void) | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const savePromiseRef = useRef<Promise<void>>(Promise.resolve());

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(historyStackRef.current.length > 1);
    setCanRedo(redoStackRef.current.length > 0);
  }, []);

  const buildMediaMeta = useCallback((pool: Record<string, MediaItem>): Record<string, MediaMeta> => {
    const meta: Record<string, MediaMeta> = {};
    Object.values(pool).forEach((m) => {
      meta[m.id] = {
        id: m.id,
        name: m.name,
        type: m.type,
        aspect: m.aspect || 1,
        generatorType: m.generatorType,
        userPaused: m.userPaused ?? false,
        muted: m.muted ?? true,
      };
    });
    return meta;
  }, []);

  const persistSnapshot = useCallback(
    (
      snapLayers: LayerData[],
      snapActiveId: number | null,
      snapCounter: number,
      snapPool: Record<string, MediaItem>
    ) => {
      const data: ProjectData = {
        version: '2.1',
        outputResolution: outputResolutionRef.current,
        layerCounter: snapCounter,
        activeId: snapActiveId,
        layers: snapLayers,
        mediaPoolMeta: buildMediaMeta(snapPool),
      };
      const str = JSON.stringify(data);
      const filesObj: Record<string, Blob> = {};
      Object.values(snapPool).forEach((m) => {
        if (m.blob) filesObj[m.id] = m.blob;
      });
      savePromiseRef.current = savePromiseRef.current.catch(()=>{}).then(()=>DB.save(str, filesObj));
      savePromiseRef.current.catch(err=>console.error('Auto-save failed:',err));
      return str;
    },
    [buildMediaMeta]
  );

  const broadcastSync = useCallback(
    (full = false, overrideLayers?: LayerData[], overridePool?: Record<string, MediaItem>) => {
      if (!channelRef.current) return;
      const targetLayers = overrideLayers ?? layersRef.current;
      const targetPool = overridePool ?? mediaPoolRef.current;
      if (full) {
        persistSnapshot(targetLayers, activeLayerIdRef.current, layerCounterRef.current, targetPool);
        const state = {layers:targetLayers, outputResolution:outputResolutionRef.current, checkerActive:checkerRef.current};
        savePromiseRef.current.then(()=>channelRef.current?.postMessage({type:'sync_full_reload',state})).catch(()=>{});
      } else {
        channelRef.current.postMessage({
          type: 'sync_fast',
          state: {
            layers: targetLayers,
            layerCounter: layerCounterRef.current,
            activeId: activeLayerIdRef.current,
            outputResolution: outputResolutionRef.current,
            checkerActive: checkerRef.current,
          },
        });
      }
    },
    [persistSnapshot]
  );

  const broadcastPlaybackStates = useCallback((pool: Record<string, MediaItem>) => {
    if (!channelRef.current) return;
    const states: PlaybackState[] = Object.values(pool)
      .filter((m) => m.type === 'video' && m.element instanceof HTMLVideoElement)
      .map((m) => {
        const vid = m.element as HTMLVideoElement;
        return {
          id: m.id,
          paused: Boolean(m.userPaused),
          muted: m.muted ?? vid.muted,
          currentTime: vid.currentTime || 0,
        };
      });
    channelRef.current.postMessage({ type: 'playback_states', states });
  }, []);

  const pushHistory = useCallback(
    (
      nextLayers: LayerData[],
      immediate = true,
      overrideActiveId?: number | null,
      overrideCounter?: number,
      overridePool?: Record<string, MediaItem>
    ) => {
      const commit = () => {
        const actId = overrideActiveId !== undefined ? overrideActiveId : activeLayerIdRef.current;
        const cnt = overrideCounter !== undefined ? overrideCounter : layerCounterRef.current;
        const pool = overridePool ?? mediaPoolRef.current;
        const str = persistSnapshot(nextLayers, actId, cnt, pool);
        const top = historyStackRef.current[historyStackRef.current.length - 1];
        if (top !== str) {
          historyStackRef.current.push(str);
          if (historyStackRef.current.length > 30) historyStackRef.current.shift();
          redoStackRef.current = [];
          syncHistoryFlags();
        }
      };

      if (immediate) {
        if (historyDebounceRef.current) {
          window.clearTimeout(historyDebounceRef.current);
          historyDebounceRef.current = null;
        }
        commit();
      } else {
        if (historyDebounceRef.current) window.clearTimeout(historyDebounceRef.current);
        historyDebounceRef.current = window.setTimeout(commit, 220);
      }
    },
    [persistSnapshot, syncHistoryFlags]
  );

  const handleUndo = useCallback(() => {
    if (historyStackRef.current.length <= 1) return;
    redoStackRef.current.push(historyStackRef.current.pop()!);
    const prev: ProjectData = JSON.parse(historyStackRef.current[historyStackRef.current.length - 1]);
    restoreResolution(prev.outputResolution);
    setLayers(prev.layers);
    setActiveLayerId(prev.activeId);
    setLayerCounter(prev.layerCounter);
    syncHistoryFlags();
    broadcastSync(true, prev.layers);
  }, [broadcastSync, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (redoStackRef.current.length === 0) return;
    const nextStr = redoStackRef.current.pop()!;
    historyStackRef.current.push(nextStr);
    const next: ProjectData = JSON.parse(nextStr);
    restoreResolution(next.outputResolution);
    setLayers(next.layers);
    setActiveLayerId(next.activeId);
    setLayerCounter(next.layerCounter);
    syncHistoryFlags();
    broadcastSync(true, next.layers);
  }, [broadcastSync, syncHistoryFlags]);

  const initDefaultLayer = useCallback(() => {
    restoreResolution(DEFAULT_OUTPUT);
    const defaultLayer: LayerData = {
      id: 1,
      name: 'Screen 1',
      isMask: false,
      mediaId: null,
      opacity: 1,
      visible: true,
      locked: false,
      blendMode: 'normal',
      outPoints: createDefaultPoints(),
      inPoints: createDefaultPoints(),
    };
    const nextLayers = [defaultLayer];
    setLayers(nextLayers);
    setActiveLayerId(1);
    setLayerCounter(2);
    historyStackRef.current = [];
    redoStackRef.current = [];
    pushHistory(nextLayers, true, 1, 2, {});
    setMediaPool({});
  }, [pushHistory]);

  // Initial BroadcastChannel & IndexedDB hydration
  useEffect(() => {
    const channel = new BroadcastChannel('mr_mapping_sync_v48');
    channelRef.current = channel;
    channel.onmessage = (e) => {
      if (e.data.type === 'request_sync') {
        broadcastSync(true);
        broadcastPlaybackStates(mediaPoolRef.current);
      }
    };

    DB.load().then((saved) => {
      if (saved && saved.data) {
        try {
          const data: ProjectData = JSON.parse(saved.data);
          restoreResolution(data.outputResolution);
          const restoredLayers = data.layers || [];
          const restoredCounter = data.layerCounter || restoredLayers.length + 1;
          const restoredActive = data.activeId ?? (restoredLayers[0]?.id ?? null);
          const meta = data.mediaPoolMeta || {};
          const restoredMedia: Record<string, MediaItem> = {};

          // Restore generators from metadata
          Object.values(meta).forEach((m) => {
            if (m.type === 'generator') {
              restoredMedia[m.id] = {
                id: m.id,
                name: m.name,
                type: 'generator',
                generatorType: m.generatorType,
                aspect: m.aspect || 1,
                url: '',
              };
            }
          });

          // Restore uploaded video & image blobs
          if (saved.files) {
            for (const [id, blob] of Object.entries(saved.files)) {
              const info = meta[id];
              const url = URL.createObjectURL(blob);
              const isVideo = info ? info.type === 'video' : blob.type.includes('video');
              const item: MediaItem = {
                id,
                name: info?.name || `Saved ${isVideo ? 'Video' : 'Image'}`,
                type: isVideo ? 'video' : 'image',
                url,
                aspect: info?.aspect || 1,
                blob,
                userPaused: info?.userPaused ?? false,
                muted: info?.muted ?? true,
              };
              ensureMediaTexture(item);
              restoredMedia[id] = item;
            }
          }

          setMediaPool(restoredMedia);
          setLayers(restoredLayers);
          setLayerCounter(restoredCounter);
          setActiveLayerId(restoredActive);
          historyStackRef.current = [saved.data];
          redoStackRef.current = [];
          syncHistoryFlags();
        } catch (err) {
          console.error('Error loading auto-save:', err);
          initDefaultLayer();
        }
      } else {
        initDefaultLayer();
      }
    });

    return () => {
      channel.close();
      if (historyDebounceRef.current) window.clearTimeout(historyDebounceRef.current);
    };
  }, []);

  // Global keyboard shortcuts (Ctrl+Z, Alt+Z, Ctrl+Shift+Z, Ctrl+Y, H, Esc, Spacebar pan)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!target) return false;
      const el = target as HTMLElement;
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      const isCmdOrCtrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (isCmdOrCtrl && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (e.altKey && key === 'z') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (isCmdOrCtrl && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (key === 'h' && !isCmdOrCtrl && !e.altKey) {
        setIsUIHidden((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && isUIHidden) {
        setIsUIHidden(false);
        return;
      }
      if (e.code === 'Space' && !spaceHeldRef.current) {
        e.preventDefault();
        spaceHeldRef.current = true;
        panBeforeSpaceRef.current = isPanMode;
        setIsPanMode(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceHeldRef.current) {
        spaceHeldRef.current = false;
        setIsPanMode(panBeforeSpaceRef.current);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [handleUndo, handleRedo, isUIHidden, isPanMode]);

  // Layer Management (all pass fresh nextLayers to pushHistory & broadcastSync)
  const handleAddLayer = (isMask: boolean) => {
    const id = layerCounterRef.current;
    const nextCounter = id + 1;
    const newLayer: LayerData = {
      id,
      name: isMask ? `Mask ${id}` : `Screen ${id}`,
      isMask,
      mediaId: null,
      opacity: 1,
      visible: true,
      locked: false,
      blendMode: 'normal',
      outPoints: createDefaultPoints(),
      inPoints: createDefaultPoints(),
    };

    const nextLayers = [...layersRef.current, newLayer];
    setLayers(nextLayers);
    setActiveLayerId(id);
    setLayerCounter(nextCounter);
    pushHistory(nextLayers, true, id, nextCounter);
    broadcastSync(true, nextLayers);
  };

  const handleDuplicateLayer = (id: number) => {
    const src = layersRef.current.find((l) => l.id === id);
    if (!src) return;
    const newId = layerCounterRef.current;
    const nextCounter = newId + 1;
    const offset = 0.6;
    const cloned: LayerData = {
      ...src,
      id: newId,
      name: `${src.name} Copy`,
      locked: false,
      outPoints: src.outPoints.map((p) => ({
        ...p,
        pos: [p.pos[0] + offset, p.pos[1] - offset, 0],
        h1: [...p.h1] as [number, number, number],
        h2: [...p.h2] as [number, number, number],
      })),
      inPoints: src.inPoints.map((p) => ({
        ...p,
        pos: [...p.pos] as [number, number, number],
        h1: [...p.h1] as [number, number, number],
        h2: [...p.h2] as [number, number, number],
      })),
    };
    const nextLayers = [...layersRef.current, cloned];
    setLayers(nextLayers);
    setActiveLayerId(newId);
    setLayerCounter(nextCounter);
    pushHistory(nextLayers, true, newId, nextCounter);
    broadcastSync(true, nextLayers);
    notify(`Duplicated ${src.name}`, 'info');
  };

  const handleRenameLayer = (id: number, name: string) => {
    const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, name } : l));
    setLayers(nextLayers);
    pushHistory(nextLayers, true);
    broadcastSync(true, nextLayers);
  };

  const handleDeleteLayer = () => {
    if (activeLayerId === null) return;
    const nextLayers = layersRef.current.filter((l) => l.id !== activeLayerId);
    const nextActive = nextLayers.length > 0 ? nextLayers[nextLayers.length - 1].id : null;
    setLayers(nextLayers);
    setActiveLayerId(nextActive);
    pushHistory(nextLayers, true, nextActive);
    broadcastSync(true, nextLayers);
  };

  const handleResetLayer = () => {
    if (activeLayerId === null) return;
    const nextLayers = layersRef.current.map((l) => {
      if (l.id !== activeLayerId) return l;
      return mode === 'OUTPUT'
        ? { ...l, outPoints: createDefaultPoints() }
        : { ...l, inPoints: createDefaultPoints() };
    });
    setLayers(nextLayers);
    pushHistory(nextLayers, true);
    broadcastSync(true, nextLayers);
    notify(`Reset ${mode} points`, 'info');
  };

  const handleReorderLayer = (id: number, direction: 'up' | 'down') => {
    const current = [...layersRef.current];
    const idx = current.findIndex((l) => l.id === id);
    if (idx === -1) return;
    const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= current.length) return;
    [current[idx], current[targetIdx]] = [current[targetIdx], current[idx]];
    setLayers(current);
    pushHistory(current, true);
    broadcastSync(true, current);
  };

  const handleToggleLayerVisibility = (id: number) => {
    const nextLayers = layersRef.current.map((l) =>
      l.id === id ? { ...l, visible: l.visible === false ? true : false } : l
    );
    setLayers(nextLayers);
    pushHistory(nextLayers, true);
    broadcastSync(true, nextLayers);
  };

  const handleToggleLayerLock = (id: number) => {
    const nextLayers = layersRef.current.map((l) =>
      l.id === id ? { ...l, locked: !l.locked } : l
    );
    setLayers(nextLayers);
    pushHistory(nextLayers, true);
    broadcastSync(true, nextLayers);
  };

  const handleChangeLayerOpacity = (id: number, opacity: number) => {
    const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, opacity } : l));
    setLayers(nextLayers);
    pushHistory(nextLayers, false);
    broadcastSync(false, nextLayers);
  };

  const handleChangeLayerBlendMode = (id: number, blendMode: BlendMode) => {
    const nextLayers = layersRef.current.map((l) => (l.id === id ? { ...l, blendMode } : l));
    setLayers(nextLayers);
    pushHistory(nextLayers, true);
    broadcastSync(true, nextLayers);
  };

  // Media Management
  const handleSetLayerMedia = (layerId: number, mediaId: string | null, poolOverride?: Record<string, MediaItem>) => {
    const nextLayers = layersRef.current.map((l) => (l.id === layerId ? { ...l, mediaId } : l));
    setLayers(nextLayers);
    pushHistory(nextLayers, true, activeLayerIdRef.current, layerCounterRef.current, poolOverride);
    broadcastSync(true, nextLayers, poolOverride);
  };

  const handleUploadMedia = async (file: File) => {
    const isVideo = file.type.includes('video') || /\.(mp4|webm|ogv|mov|m4v)$/i.test(file.name);
    const url = URL.createObjectURL(file);
    const mediaId = `media_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    if (isVideo) {
      const vid = createVideoElement(url, true);
      const item: MediaItem = {
        id: mediaId,
        name: file.name,
        type: 'video',
        url,
        aspect: 16 / 9,
        element: vid,
        blob: file,
        userPaused: false,
        muted: true,
      };
      ensureMediaTexture(item);
      vid.onloadedmetadata = () => {
        if (vid.videoWidth && vid.videoHeight) {
          const aspect = vid.videoWidth / vid.videoHeight;
          item.aspect = aspect;
          setMediaPool((prev) => ({
            ...prev,
            [mediaId]: { ...prev[mediaId], aspect },
          }));
        }
        if (!item.userPaused) vid.play().catch(() => {});
      };
      vid.play().catch(() => {});

      const nextPool = { ...mediaPoolRef.current, [mediaId]: item };
      setMediaPool(nextPool);
      if (activeLayerIdRef.current !== null) {
        const activeLy = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
        if (activeLy && !activeLy.isMask) {
          handleSetLayerMedia(activeLayerIdRef.current, mediaId, nextPool);
        } else {
          persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
        }
      }
      notify(`Loaded video: ${file.name}`, 'success');
    } else {
      const img = new Image();
      img.onload = () => {
        const item: MediaItem = {
          id: mediaId,
          name: file.name,
          type: 'image',
          url,
          aspect: img.width && img.height ? img.width / img.height : 1,
          element: img,
          blob: file,
        };
        ensureMediaTexture(item);
        const nextPool = { ...mediaPoolRef.current, [mediaId]: item };
        setMediaPool(nextPool);
        if (activeLayerIdRef.current !== null) {
          const activeLy = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
          if (activeLy && !activeLy.isMask) {
            handleSetLayerMedia(activeLayerIdRef.current, mediaId, nextPool);
          } else {
            persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
          }
        }
        notify(`Loaded image: ${file.name}`, 'success');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        notify('Could not load that image file.', 'error');
      };
      img.src = url;
    }
  };

  const handleDeleteMedia = (mediaId: string) => {
    const target = mediaPoolRef.current[mediaId];
    if (!target) return;
    if (target.element instanceof HTMLVideoElement) {
      target.element.pause();
      target.element.src = '';
    }
    if (target.texture?.dispose) target.texture.dispose();
    if (target.url) URL.revokeObjectURL(target.url);

    const nextPool = { ...mediaPoolRef.current };
    delete nextPool[mediaId];
    setMediaPool(nextPool);

    const nextLayers = layersRef.current.map((l) =>
      l.mediaId === mediaId ? { ...l, mediaId: null } : l
    );
    setLayers(nextLayers);
    pushHistory(nextLayers, true, activeLayerIdRef.current, layerCounterRef.current, nextPool);
    broadcastSync(true, nextLayers, nextPool);
    notify(`Removed ${target.name}`, 'info');
  };

  const handleSelectGenerator = (generatorType: string) => {
    const mediaId = `gen_${generatorType}_${Date.now()}`;
    const labelMap: Record<string, string> = {
      checkerboard: 'Checkerboard Grid',
      smpte: 'SMPTE Color Bars',
      target: 'Projection Target',
      cyber: 'Pulse Grid',
    };
    const item: MediaItem = {
      id: mediaId,
      name: labelMap[generatorType] || generatorType,
      type: 'generator',
      generatorType,
      url: '',
      aspect: generatorType === 'smpte' ? 16 / 9 : 1,
    };

    const nextPool = { ...mediaPoolRef.current, [mediaId]: item };
    setMediaPool(nextPool);
    if (activeLayerIdRef.current !== null) {
      const activeLy = layersRef.current.find((l) => l.id === activeLayerIdRef.current);
      if (activeLy && !activeLy.isMask) {
        handleSetLayerMedia(activeLayerIdRef.current, mediaId, nextPool);
        return;
      }
    }
    persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
  };

  // Per-media & Master Transport Controls
  const handleToggleMediaPlayPause = (mediaId: string) => {
    const target = mediaPoolRef.current[mediaId];
    if (!target || target.type !== 'video') return;
    const nextPaused = !target.userPaused;
    if (target.element instanceof HTMLVideoElement) {
      if (nextPaused) target.element.pause();
      else target.element.play().catch(() => {});
    }
    const nextPool: Record<string, MediaItem> = {
      ...mediaPoolRef.current,
      [mediaId]: { ...target, userPaused: nextPaused },
    };
    setMediaPool(nextPool);
    persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
    broadcastPlaybackStates(nextPool);
  };

  const handleToggleMediaMute = (mediaId: string) => {
    const target = mediaPoolRef.current[mediaId];
    if (!target || target.type !== 'video') return;
    const nextMuted = target.muted === false;
    if (target.element instanceof HTMLVideoElement) {
      target.element.muted = nextMuted;
    }
    const nextPool: Record<string, MediaItem> = {
      ...mediaPoolRef.current,
      [mediaId]: { ...target, muted: nextMuted },
    };
    setMediaPool(nextPool);
    persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
    broadcastPlaybackStates(nextPool);
  };

  const handleTogglePlayPauseAll = () => {
    const videos = (Object.values(mediaPoolRef.current) as MediaItem[]).filter((m) => m.type === 'video');
    const shouldPause = videos.some((m) => !m.userPaused);
    const nextPool: Record<string, MediaItem> = { ...mediaPoolRef.current };
    videos.forEach((m) => {
      if (m.element instanceof HTMLVideoElement) {
        if (shouldPause) m.element.pause();
        else m.element.play().catch(() => {});
      }
      nextPool[m.id] = { ...m, userPaused: shouldPause };
    });
    setMediaPool(nextPool);
    persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
    broadcastPlaybackStates(nextPool);
  };

  const handleToggleMuteAll = () => {
    const videos = (Object.values(mediaPoolRef.current) as MediaItem[]).filter((m) => m.type === 'video');
    const shouldMute = videos.some((m) => m.muted === false);
    const nextPool: Record<string, MediaItem> = { ...mediaPoolRef.current };
    videos.forEach((m) => {
      if (m.element instanceof HTMLVideoElement) {
        m.element.muted = shouldMute;
      }
      nextPool[m.id] = { ...m, muted: shouldMute };
    });
    setMediaPool(nextPool);
    persistSnapshot(layersRef.current, activeLayerIdRef.current, layerCounterRef.current, nextPool);
    broadcastPlaybackStates(nextPool);
  };

  // Project Save / Load JSON (with full media restoration)
  const handleSaveProject = async () => {
    try {
      const data: ProjectData = {
        version: '2.1',
        outputResolution: outputResolutionRef.current,
        layerCounter: layerCounterRef.current,
        activeId: activeLayerIdRef.current,
        layers: layersRef.current,
        mediaPoolMeta: buildMediaMeta(mediaPoolRef.current),
      };

      const embeddedMedia: Record<string, any> = {};
      for (const [id, m] of Object.entries(mediaPoolRef.current) as [string, MediaItem][]) {
        if (m.type === 'generator') {
          embeddedMedia[id] = {
            id: m.id,
            name: m.name,
            type: m.type,
            aspect: m.aspect,
            generatorType: m.generatorType,
          };
        } else if (m.blob) {
          embeddedMedia[id] = {
            id: m.id,
            name: m.name,
            type: m.type,
            aspect: m.aspect,
            userPaused: m.userPaused ?? false,
            muted: m.muted ?? true,
            base64: await fileToBase64(m.blob),
          };
        }
      }

      const blob = new Blob([JSON.stringify({ ...data, mediaPool: embeddedMedia })], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `MR_Mapping_Project_${Date.now()}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Project saved as JSON with media', 'success');
    } catch (err) {
      console.error('Save project failed:', err);
      notify('Could not export project JSON.', 'error');
    }
  };

  const handleLoadProject = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        if (!Array.isArray(parsed.layers)) {
          throw new Error('Missing layers array');
        }

        const restoredPool: Record<string, MediaItem> = {};
        const serializedPool = parsed.mediaPool || {};
        Object.entries(serializedPool).forEach(([id, entry]: [string, any]) => {
          if (entry.type === 'generator') {
            restoredPool[id] = {
              id,
              name: entry.name || id,
              type: 'generator',
              generatorType: entry.generatorType,
              aspect: entry.aspect || 1,
              url: '',
            };
          } else if (entry.base64) {
            const blob = base64ToBlob(entry.base64);
            const url = URL.createObjectURL(blob);
            const item: MediaItem = {
              id,
              name: entry.name || id,
              type: entry.type === 'video' ? 'video' : 'image',
              url,
              aspect: entry.aspect || 1,
              blob,
              userPaused: entry.userPaused ?? false,
              muted: entry.muted ?? true,
            };
            ensureMediaTexture(item);
            restoredPool[id] = item;
          }
        });

        restoreResolution(parsed.outputResolution);
        const nextLayers: LayerData[] = parsed.layers;
        const nextCounter = parsed.layerCounter || nextLayers.length + 1;
        const nextActive = parsed.activeId ?? (nextLayers[0]?.id ?? null);

        setMediaPool(restoredPool);
        setLayers(nextLayers);
        setLayerCounter(nextCounter);
        setActiveLayerId(nextActive);
        pushHistory(nextLayers, true, nextActive, nextCounter, restoredPool);
        broadcastSync(true, nextLayers, restoredPool);
        notify('Project and media restored successfully', 'success');
      } catch (err) {
        console.error('Load project error:', err);
        notify('Invalid project JSON file format.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmResetWorkspace = () => {
    setConfirmResetOpen(false);
    DB.clear().then(() => {
      initDefaultLayer();
      broadcastSync(true, []);
      notify('Workspace reset to default', 'info');
    });
  };

  const handleOutputResolution = (value: OutputResolution) => {
    if (isRecording) return;
    const normalized = normalizeOutput(value);
    if (normalized.width === outputResolutionRef.current.width && normalized.height === outputResolutionRef.current.height) return;
    restoreResolution(normalized);
    pushHistory(layersRef.current);
    broadcastSync(false);
    notify(`Output set to ${normalized.width} × ${normalized.height}`, 'success');
  };

  const handleToggleChecker = () => {
    checkerRef.current = !checkerRef.current;
    setIsCheckerActive(checkerRef.current);
    broadcastSync(false);
  };

  const handleOpenProjector = () => {
    const url = `${window.location.origin}${window.location.pathname}?projector=true`;
    const win = window.open(url, 'MR_Projector', 'width=1280,height=720,menubar=no,toolbar=no');
    if (!win) {
      notify('Pop-up blocked. Please allow pop-ups to open the projector window.', 'warning');
    } else {
      notify('Projector output window opened', 'info');
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      if (!document.documentElement.requestFullscreen) {
        notify("Fullscreen is unavailable in this browser. Use Hide UI for a clean preview.", "info");
        return;
      }
      document.documentElement.requestFullscreen().catch(() => {
        notify('Fullscreen request was blocked by the browser.', 'warning');
      });
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  };

  const handleStart = () => {
    setHasStarted(true);
    // Unlock muted autoplay videos on first user gesture
    (Object.values(mediaPoolRef.current) as MediaItem[]).forEach((m) => {
      if (m.type === 'video' && m.element instanceof HTMLVideoElement && !m.userPaused) {
        m.element.play().catch(() => {});
      }
    });
  };

  return (
    <div className="w-screen h-screen bg-[#060709] overflow-hidden relative select-none font-sans">
      {!hasStarted && <StartOverlay onStart={handleStart} />}

      {/* Restore UI button when interface is hidden */}
      {isUIHidden && (
        <button
          onClick={() => setIsUIHidden(false)}
          className="fixed top-3 right-3 z-50 min-h-[42px] flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#111318] text-[#06B6D4] border border-[#06B6D4]/70 shadow-2xl hover:bg-[#181B22] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          title="Show interface (H or Esc)"
        >
          <Eye className="w-4 h-4" />
          <span>Show UI</span>
        </button>
      )}

      {!isUIHidden && (
        <HeaderBar
          mode={mode}
          sidebarOpen={isSidebarOpen}
          onAddLayer={handleAddLayer}
          setMode={setMode}
          showGuides={showGuides}
          setShowGuides={setShowGuides}
          isPanMode={isPanMode}
          setIsPanMode={setIsPanMode}
          isMultiSelect={isMultiSelect}
          setIsMultiSelect={setIsMultiSelect}
          isRecording={isRecording}
          canUndo={canUndo}
          canRedo={canRedo}
          onToggleRecording={() => recordTriggerRef.current?.()}
          onExportImage={() => exportImageTriggerRef.current?.()}
          onOpenProjector={handleOpenProjector}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onHideUI={() => setIsUIHidden(true)}
        />
      )}

      <Sidebar
        isOpen={!isUIHidden && isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        mode={mode}
        layers={layers}
        activeLayerId={activeLayerId}
        onSetActiveLayer={setActiveLayerId}
        onAddLayer={handleAddLayer}
        onDuplicateLayer={handleDuplicateLayer}
        onRenameLayer={handleRenameLayer}
        onDeleteLayer={handleDeleteLayer}
        onResetLayer={handleResetLayer}
        onReorderLayer={handleReorderLayer}
        onToggleLayerVisibility={handleToggleLayerVisibility}
        onToggleLayerLock={handleToggleLayerLock}
        onChangeLayerOpacity={handleChangeLayerOpacity}
        onChangeLayerBlendMode={handleChangeLayerBlendMode}
        mediaPool={mediaPool}
        onUploadMedia={handleUploadMedia}
        onDeleteMedia={handleDeleteMedia}
        onSelectGenerator={handleSelectGenerator}
        onSetLayerMedia={(layerId, mediaId) => handleSetLayerMedia(layerId, mediaId)}
        isCheckerActive={isCheckerActive}
        onToggleChecker={handleToggleChecker}
        outputResolution={outputResolution}
        onOutputResolution={handleOutputResolution}
        isRecording={isRecording}
        onOpenRender={()=>setRenderDialogOpen(true)}
        onTogglePlayPauseAll={handleTogglePlayPauseAll}
        onToggleMuteAll={handleToggleMuteAll}
        onToggleMediaPlayPause={handleToggleMediaPlayPause}
        onToggleMediaMute={handleToggleMediaMute}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onClearAutoSave={() => setConfirmResetOpen(true)}
      />

      <main className={`h-full ${isSidebarOpen && !isUIHidden ? "min-[1150px]:ml-[310px] min-[1150px]:w-[calc(100%_-_310px)] w-full" : "w-full"}`}>
        <ViewportCanvas
          mode={mode}
          showGuides={showGuides}
          isPanMode={isPanMode}
          isMultiSelect={isMultiSelect}
          snapEnabled={snapEnabled}
          onToggleSnap={() => setSnapEnabled((prev) => !prev)}
          layers={layers}
          activeLayerId={activeLayerId}
          setActiveLayerId={setActiveLayerId}
          updateLayers={setLayers}
          mediaPool={mediaPool}
          isCheckerActive={isCheckerActive}
          outputResolution={outputResolution}
          onRecordStatusChange={setIsRecording}
          recordTriggerRef={recordTriggerRef}
          exportImageTriggerRef={exportImageTriggerRef}
          onHistoryChange={(snapLayers, immediate) => pushHistory(snapLayers, immediate)}
          broadcastSync={broadcastSync}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onNotify={notify}
          isUIHidden={isUIHidden}
        />
      </main>

      {renderDialogOpen&&<RenderDialog resolution={outputResolution} layers={layers} mediaPool={mediaPool} checkerActive={isCheckerActive} activeId={activeLayerId} onClose={()=>setRenderDialogOpen(false)} onNotify={notify}/>}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset workspace?"
        description="This clears your auto-saved layers and uploaded media from browser storage and starts with a fresh Screen 1 surface."
        confirmLabel="Reset Workspace"
        cancelLabel="Cancel"
        danger
        onConfirm={handleConfirmResetWorkspace}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}

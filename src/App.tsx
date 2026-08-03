import React, { useState, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Eye } from 'lucide-react';
import { AppMode, LayerData, MediaItem, ProjectData } from './types';
import { ViewportCanvas } from './components/ViewportCanvas';
import { HeaderBar } from './components/HeaderBar';
import { Sidebar } from './components/Sidebar';
import { StartOverlay } from './components/StartOverlay';
import { ProjectorView } from './components/ProjectorView';
import { DB, fileToBase64 } from './lib/indexedDB';

export default function App() {
  const isProjectorMode = new URLSearchParams(window.location.search).get('projector') === 'true';

  if (isProjectorMode) {
    return <ProjectorView />;
  }

  const [hasStarted, setHasStarted] = useState(false);
  const [mode, setMode] = useState<AppMode>('OUTPUT');
  const [showGuides, setShowGuides] = useState(true);
  const [isPanMode, setIsPanMode] = useState(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isUIHidden, setIsUIHidden] = useState(false);

  // Layers & Media
  const [layers, setLayers] = useState<LayerData[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<number | null>(null);
  const [layerCounter, setLayerCounter] = useState(1);
  const [mediaPool, setMediaPool] = useState<Record<string, MediaItem>>({});
  const [isCheckerActive, setIsCheckerActive] = useState(false);

  // Synchronized state refs for history tracking
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const activeLayerIdRef = useRef(activeLayerId);
  activeLayerIdRef.current = activeLayerId;
  const layerCounterRef = useRef(layerCounter);
  layerCounterRef.current = layerCounter;

  // Undo / Redo
  const historyStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);

  // Triggers
  const recordTriggerRef = useRef<(() => void) | null>(null);
  const exportImageTriggerRef = useRef<(() => void) | null>(null);

  // Broadcast Channel
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Global Keyboard Shortcuts (H = toggle UI, ESC = show UI, Ctrl+Z = Undo, Alt+Z / Ctrl+Shift+Z = Redo)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement)?.tagName === 'SELECT'
      ) {
        return;
      }

      const isCmdOrCtrl = e.ctrlKey || e.metaKey;

      if (isCmdOrCtrl && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (e.altKey && (e.key === 'z' || e.key === 'Z')) {
        // Alt + Z -> Redo
        e.preventDefault();
        handleRedo();
      } else if (isCmdOrCtrl && (e.key === 'y' || e.key === 'Y')) {
        // Ctrl + Y -> Redo
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'h' || e.key === 'H') {
        if (!isCmdOrCtrl && !e.altKey) {
          setIsUIHidden((prev) => !prev);
        }
      } else if (e.key === 'Escape' && isUIHidden) {
        setIsUIHidden(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isUIHidden, layers]);

  // Ensure initial state is saved in history stack
  useEffect(() => {
    if (layers.length > 0 && historyStackRef.current.length === 0) {
      const data: ProjectData = {
        version: '48.10',
        layerCounter,
        activeId: activeLayerId,
        layers,
      };
      historyStackRef.current.push(JSON.stringify(data));
    }
  }, [layers, layerCounter, activeLayerId]);

  useEffect(() => {
    const channel = new BroadcastChannel('mr_mapping_sync_v48');
    channelRef.current = channel;

    channel.onmessage = (e) => {
      if (e.data.type === 'request_sync') {
        broadcastSync(true);
      }
    };

    // Load initial state from IndexedDB
    DB.load().then(async (saved) => {
      if (saved && saved.data) {
        try {
          const data: ProjectData = JSON.parse(saved.data);
          setLayerCounter(data.layerCounter);
          setLayers(data.layers);
          setActiveLayerId(data.activeId);

          if (saved.files) {
            const restoredMedia: Record<string, MediaItem> = {};
            for (const [id, blob] of Object.entries(saved.files)) {
              const url = URL.createObjectURL(blob);
              const isVideo = blob.type.includes('video') || id.includes('video');
              restoredMedia[id] = {
                id,
                name: `Saved ${isVideo ? 'Video' : 'Media'} (${id})`,
                type: isVideo ? 'video' : 'image',
                url,
                aspect: 1,
                blob,
              };
            }
            setMediaPool(restoredMedia);
          }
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
    };
  }, []);

  const initDefaultLayer = () => {
    const defaultLayer: LayerData = {
      id: 1,
      name: 'Screen 1',
      isMask: false,
      mediaId: null,
      outPoints: [
        { pos: [-6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [-6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
      ],
      inPoints: [
        { pos: [-6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [-6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
      ],
    };

    setLayers([defaultLayer]);
    setActiveLayerId(1);
    setLayerCounter(2);
  };

  const broadcastSync = (full = false) => {
    if (!channelRef.current) return;
    if (full) {
      channelRef.current.postMessage({ type: 'sync_full_reload' });
    } else {
      channelRef.current.postMessage({
        type: 'sync_fast',
        state: { layers, layerCounter, activeId: activeLayerId },
      });
    }
  };

  const pushHistory = () => {
    const data: ProjectData = {
      version: '48.10',
      layerCounter,
      activeId: activeLayerId,
      layers,
    };
    const str = JSON.stringify(data);
    historyStackRef.current.push(str);
    if (historyStackRef.current.length > 20) historyStackRef.current.shift();
    redoStackRef.current = [];

    // Save IndexedDB
    const filesObj: Record<string, Blob> = {};
    (Object.values(mediaPool) as MediaItem[]).forEach((m) => {
      if (m.blob) filesObj[m.id] = m.blob;
    });
    DB.save(str, filesObj);
  };

  const handleUndo = () => {
    if (historyStackRef.current.length <= 1) return;
    redoStackRef.current.push(historyStackRef.current.pop()!);
    const prev = JSON.parse(historyStackRef.current[historyStackRef.current.length - 1]);
    setLayers(prev.layers);
    setActiveLayerId(prev.activeId);
    broadcastSync(true);
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const nextStr = redoStackRef.current.pop()!;
    historyStackRef.current.push(nextStr);
    const next = JSON.parse(nextStr);
    setLayers(next.layers);
    setActiveLayerId(next.activeId);
    broadcastSync(true);
  };

  // Layer Management
  const handleAddLayer = (isMask: boolean) => {
    const id = layerCounter;
    const newLayer: LayerData = {
      id,
      name: isMask ? `Mask ${id}` : `Screen ${id}`,
      isMask,
      mediaId: null,
      outPoints: [
        { pos: [-6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [-6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
      ],
      inPoints: [
        { pos: [-6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
        { pos: [-6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear', isCorner: true },
      ],
    };

    setLayers((prev) => [...prev, newLayer]);
    setActiveLayerId(id);
    setLayerCounter((prev) => prev + 1);
    pushHistory();
    broadcastSync(true);
  };

  const handleDeleteLayer = () => {
    if (!activeLayerId) return;
    setLayers((prev) => {
      const nextLayers = prev.filter((l) => l.id !== activeLayerId);
      setActiveLayerId(nextLayers.length > 0 ? nextLayers[nextLayers.length - 1].id : null);
      return nextLayers;
    });
    pushHistory();
    broadcastSync(true);
  };

  const handleResetLayer = () => {
    if (!activeLayerId) return;
    setLayers((prev) =>
      prev.map((l) => {
        if (l.id === activeLayerId) {
          const resetCorners = [
            { pos: [-6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear' as const, isCorner: true },
            { pos: [6, 6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear' as const, isCorner: true },
            { pos: [6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear' as const, isCorner: true },
            { pos: [-6, -6, 0], h1: [0, 0, 0], h2: [0, 0, 0], type: 'linear' as const, isCorner: true },
          ];
          if (mode === 'OUTPUT') return { ...l, outPoints: resetCorners };
          else return { ...l, inPoints: resetCorners };
        }
        return l;
      })
    );
    pushHistory();
    broadcastSync(false);
  };

  const handleReorderLayer = (id: number, direction: 'up' | 'down') => {
    setLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;

      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next;
    });
    pushHistory();
    broadcastSync(true);
  };

  const handleToggleLayerVisibility = (id: number) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === id ? { ...l, visible: l.visible === false ? true : false } : l))
    );
  };

  // Media Management
  const handleUploadMedia = async (file: File) => {
    const isVideo = file.type.includes('video') || file.name.match(/\.(mp4|webm|ogv|mov|m4v)$/i);
    const url = URL.createObjectURL(file);
    const mediaId = `media_${Date.now()}`;

    if (isVideo) {
      const vid = document.createElement('video');
      vid.crossOrigin = 'anonymous';
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.autoplay = true;
      vid.src = url;

      const texture = new THREE.VideoTexture(vid);
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.format = THREE.RGBAFormat;
      texture.colorSpace = THREE.SRGBColorSpace;

      const item: MediaItem = {
        id: mediaId,
        name: file.name,
        type: 'video',
        url,
        aspect: 1,
        element: vid,
        texture,
        blob: file,
      };

      vid.onloadedmetadata = () => {
        if (vid.videoWidth && vid.videoHeight) {
          item.aspect = vid.videoWidth / vid.videoHeight;
        }
        vid.play().catch(() => {});
      };

      vid.play().catch(() => {});

      setMediaPool((prev) => ({ ...prev, [mediaId]: item }));
      if (activeLayerId !== null) {
        handleSetLayerMedia(activeLayerId, mediaId);
      }
    } else {
      const img = new Image();
      img.onload = () => {
        const texture = new THREE.TextureLoader().load(url);
        texture.colorSpace = THREE.SRGBColorSpace;

        const item: MediaItem = {
          id: mediaId,
          name: file.name,
          type: 'image',
          url,
          aspect: img.width / img.height,
          element: img,
          texture,
          blob: file,
        };

        setMediaPool((prev) => ({ ...prev, [mediaId]: item }));
        if (activeLayerId !== null) {
          handleSetLayerMedia(activeLayerId, mediaId);
        }
      };
      img.src = url;
    }
  };

  const handleSelectGenerator = (generatorType: string) => {
    const mediaId = `gen_${generatorType}_${Date.now()}`;
    const item: MediaItem = {
      id: mediaId,
      name: `Generator (${generatorType.toUpperCase()})`,
      type: 'generator',
      generatorType,
      url: '',
      aspect: 1,
    };

    setMediaPool((prev) => ({ ...prev, [mediaId]: item }));
    if (activeLayerId !== null) {
      handleSetLayerMedia(activeLayerId, mediaId);
    }
  };

  const handleSetLayerMedia = (layerId: number, mediaId: string | null) => {
    setLayers((prev) => prev.map((l) => (l.id === layerId ? { ...l, mediaId } : l)));
    pushHistory();
    broadcastSync(true);
  };

  // Transport Controls
  const handleTogglePlayPauseAll = () => {
    (Object.values(mediaPool) as MediaItem[]).forEach((m) => {
      if (m.element && m.element instanceof HTMLVideoElement) {
        if (m.element.paused) m.element.play().catch(() => {});
        else m.element.pause();
      }
    });
  };

  const handleToggleMuteAll = () => {
    const anyUnmuted = (Object.values(mediaPool) as MediaItem[]).some(
      (m) => m.element && !(m.element as HTMLVideoElement).muted
    );
    (Object.values(mediaPool) as MediaItem[]).forEach((m) => {
      if (m.element && m.element instanceof HTMLVideoElement) {
        m.element.muted = anyUnmuted;
      }
    });
  };

  // Project Saving / Loading
  const handleSaveProject = async () => {
    const data: ProjectData = {
      version: '48.10',
      layerCounter,
      activeId: activeLayerId,
      layers,
      mediaPoolMeta: {},
    };

    const mediaWithBase64: Record<string, any> = {};
    for (const [id, m] of Object.entries(mediaPool) as [string, MediaItem][]) {
      if (m.blob) {
        mediaWithBase64[id] = {
          id: m.id,
          name: m.name,
          type: m.type,
          aspect: m.aspect,
          base64: await fileToBase64(m.blob),
        };
      }
    }

    const blob = new Blob([JSON.stringify({ ...data, mediaPool: mediaWithBase64 })], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `MR_Mapping_Project_${Date.now()}.json`;
    a.click();
  };

  const handleLoadProject = (file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        setLayers(data.layers);
        setLayerCounter(data.layerCounter);
        setActiveLayerId(data.activeId);
        broadcastSync(true);
      } catch (err) {
        alert('Invalid project JSON file format.');
      }
    };
    reader.readAsText(file);
  };

  const handleClearAutoSave = () => {
    if (confirm('Reset canvas to default state and clear auto-saved project?')) {
      DB.clear().then(() => {
        initDefaultLayer();
      });
    }
  };

  const handleOpenProjector = async () => {
    const url = `${window.location.origin}${window.location.pathname}?projector=true`;
    let win = window.open(url, 'MR_Projector', 'width=1280,height=720,menubar=no,toolbar=no');
    if (!win) alert('Pop-up blocked. Please allow pop-ups to launch the projector window.');
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
    }
  };

  return (
    <div className="w-screen h-screen bg-black overflow-hidden relative select-none font-sans">
      {!hasStarted && <StartOverlay onStart={() => setHasStarted(true)} />}

      {/* Restore UI Button when interface is hidden */}
      {isUIHidden && (
        <button
          onClick={() => setIsUIHidden(false)}
          className="fixed top-3 right-3 z-[9999] flex items-center gap-2 px-3 py-2 rounded-lg bg-[#141414]/95 text-[#00F0FF] border border-[#00F0FF] shadow-2xl hover:bg-[#00F0FF]/20 text-xs font-mono font-bold transition cursor-pointer"
          title="Show Interface (Press 'H' or ESC)"
        >
          <Eye className="w-4 h-4 text-[#00F0FF]" />
          <span>SHOW UI</span>
        </button>
      )}

      {!isUIHidden && (
        <HeaderBar
          mode={mode}
          setMode={setMode}
          showGuides={showGuides}
          setShowGuides={setShowGuides}
          isPanMode={isPanMode}
          setIsPanMode={setIsPanMode}
          isMultiSelect={isMultiSelect}
          setIsMultiSelect={setIsMultiSelect}
          isRecording={isRecording}
          onToggleRecording={() => recordTriggerRef.current?.()}
          onExportImage={() => exportImageTriggerRef.current?.()}
          onOpenProjector={handleOpenProjector}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          isUIHidden={isUIHidden}
          onToggleUIHidden={() => setIsUIHidden(!isUIHidden)}
        />
      )}

      <Sidebar
        isOpen={!isUIHidden && isSidebarOpen}
        mode={mode}
        setMode={setMode}
        layers={layers}
        activeLayerId={activeLayerId}
        onSetActiveLayer={setActiveLayerId}
        onAddLayer={handleAddLayer}
        onDeleteLayer={handleDeleteLayer}
        onResetLayer={handleResetLayer}
        onReorderLayer={handleReorderLayer}
        onToggleLayerVisibility={handleToggleLayerVisibility}
        onToggleLayerLock={() => {}}
        mediaPool={mediaPool}
        onUploadMedia={handleUploadMedia}
        onSelectGenerator={handleSelectGenerator}
        onSetLayerMedia={handleSetLayerMedia}
        isCheckerActive={isCheckerActive}
        onToggleChecker={() => setIsCheckerActive(!isCheckerActive)}
        onTogglePlayPauseAll={handleTogglePlayPauseAll}
        onToggleMuteAll={handleToggleMuteAll}
        onToggleLayerPlayPause={() => {}}
        onToggleLayerMute={() => {}}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onClearAutoSave={handleClearAutoSave}
      />

      <div className="w-full h-full">
        <ViewportCanvas
          mode={mode}
          showGuides={showGuides}
          isPanMode={isPanMode}
          isMultiSelect={isMultiSelect}
          layers={layers}
          activeLayerId={activeLayerId}
          setActiveLayerId={setActiveLayerId}
          updateLayers={setLayers}
          mediaPool={mediaPool}
          isCheckerActive={isCheckerActive}
          onRecordStatusChange={setIsRecording}
          recordTriggerRef={recordTriggerRef}
          exportImageTriggerRef={exportImageTriggerRef}
          onHistoryChange={pushHistory}
          broadcastSync={broadcastSync}
          onUndo={handleUndo}
          onRedo={handleRedo}
          isUIHidden={isUIHidden}
        />
      </div>
    </div>
  );
}

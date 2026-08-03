import React, { useRef } from 'react';
import {
  Save,
  FolderOpen,
  Plus,
  Square,
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  Trash2,
  Upload,
  Grid,
  Sparkles,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Layers,
  Sliders,
  Tv2
} from 'lucide-react';
import { LayerData, MediaItem, AppMode } from '../types';

interface SidebarProps {
  isOpen: boolean;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  layers: LayerData[];
  activeLayerId: number | null;
  onSetActiveLayer: (id: number) => void;
  onAddLayer: (isMask: boolean) => void;
  onDeleteLayer: () => void;
  onResetLayer: () => void;
  onReorderLayer: (id: number, direction: 'up' | 'down') => void;
  onToggleLayerVisibility: (id: number) => void;
  onToggleLayerLock: (id: number) => void;
  mediaPool: Record<string, MediaItem>;
  onUploadMedia: (file: File) => Promise<void>;
  onSelectGenerator: (type: string) => void;
  onSetLayerMedia: (layerId: number, mediaId: string | null) => void;
  isCheckerActive: boolean;
  onToggleChecker: () => void;
  onTogglePlayPauseAll: () => void;
  onToggleMuteAll: () => void;
  onToggleLayerPlayPause: (layerId: number) => void;
  onToggleLayerMute: (layerId: number) => void;
  onSaveProject: () => void;
  onLoadProject: (file: File) => void;
  onClearAutoSave: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  mode,
  setMode,
  layers,
  activeLayerId,
  onSetActiveLayer,
  onAddLayer,
  onDeleteLayer,
  onResetLayer,
  onReorderLayer,
  onToggleLayerVisibility,
  onToggleLayerLock,
  mediaPool,
  onUploadMedia,
  onSelectGenerator,
  onSetLayerMedia,
  isCheckerActive,
  onToggleChecker,
  onTogglePlayPauseAll,
  onToggleMuteAll,
  onToggleLayerPlayPause,
  onToggleLayerMute,
  onSaveProject,
  onLoadProject,
  onClearAutoSave,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);

  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const activeMedia = activeLayer?.mediaId ? mediaPool[activeLayer.mediaId] : null;

  // Check playing/muting status
  const mediaList = Object.values(mediaPool) as MediaItem[];
  const anyPlaying = mediaList.some(
    (m) => m.element && !(m.element as HTMLVideoElement).paused
  );
  const anyMuted = mediaList.every(
    (m) => m.element && (m.element as HTMLVideoElement).muted
  );

  return (
    <div
      className={`fixed top-0 left-0 h-full w-[290px] bg-[#111111] border-r border-[#262626] text-[#d4d4d4] z-40 flex flex-col transition-transform duration-300 shadow-2xl ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Header */}
      <div className="pt-16 pb-3 px-4 bg-[#141414] border-b border-[#262626] flex items-center justify-between">
        <div>
          <h1 className="text-sm font-extrabold text-white tracking-tighter uppercase flex items-center gap-2">
            <span className="w-4 h-4 bg-[#00F0FF] rounded-sm inline-block" />
            MR MAPPING PRO
          </h1>
          <p className="text-[10px] text-[#666] font-mono mt-0.5">ENGINE v48.10 | COONS WARP</p>
        </div>
      </div>

      {/* Project Bar */}
      <div className="p-2.5 border-b border-[#262626] grid grid-cols-2 gap-1.5 bg-[#0F0F0F]">
        <button
          onClick={onSaveProject}
          className="flex items-center justify-center gap-1.5 py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF]/50 text-xs font-mono font-medium rounded transition cursor-pointer text-[#d4d4d4]"
        >
          <Save className="w-3.5 h-3.5 text-[#00F0FF]" /> Save Project
        </button>
        <label className="flex items-center justify-center gap-1.5 py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF]/50 text-xs font-mono font-medium rounded transition cursor-pointer text-[#d4d4d4]">
          <FolderOpen className="w-3.5 h-3.5 text-[#00F0FF]" /> Load
          <input
            ref={projectInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.[0]) {
                onLoadProject(e.target.files[0]);
                e.target.value = '';
              }
            }}
          />
        </label>
      </div>

      {/* Layers & Surfaces Management */}
      <div className="p-3 border-b border-[#262626] flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#666] flex items-center gap-1 font-mono">
            <Layers className="w-3.5 h-3.5 text-[#00F0FF]" /> LAYERS & MEDIA
          </span>
          <div className="flex gap-1">
            <button
              onClick={() => onAddLayer(false)}
              className="flex items-center gap-1 px-2 py-1 bg-[#1F1F1F] hover:bg-[#262626] text-[#00F0FF] border border-[#333] hover:border-[#00F0FF] rounded text-[10px] font-mono font-bold transition cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Screen
            </button>
            <button
              onClick={() => onAddLayer(true)}
              className="flex items-center gap-1 px-2 py-1 bg-[#1F1F1F] hover:bg-[#262626] text-[#FF00F0] border border-[#333] hover:border-[#FF00F0] rounded text-[10px] font-mono font-bold transition cursor-pointer"
            >
              <Square className="w-3 h-3" /> Mask
            </button>
          </div>
        </div>

        {/* Layers List */}
        <div className="max-h-[140px] overflow-y-auto pr-1 flex flex-col gap-1 text-xs">
          {layers.length === 0 ? (
            <div className="text-[11px] text-[#666] text-center py-3 italic font-mono">
              No surfaces created. Click + Screen or + Mask.
            </div>
          ) : (
            layers.map((ly) => {
              const isActive = ly.id === activeLayerId;
              return (
                <div
                  key={ly.id}
                  onClick={() => onSetActiveLayer(ly.id)}
                  className={`flex items-center justify-between p-2 rounded border cursor-pointer transition ${
                    isActive
                      ? 'bg-[#00F0FF]/10 border-[#00F0FF]/60 text-[#00F0FF]'
                      : 'bg-[#1A1A1A] border-[#262626] text-[#d4d4d4] hover:border-[#333]'
                  }`}
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span className="text-sm">
                      {ly.isMask ? '⬛' : '📺'}
                    </span>
                    <span className="font-semibold truncate text-[11px] font-mono">
                      {ly.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 text-[#666]">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLayerVisibility(ly.id);
                      }}
                      className="p-1 hover:text-white transition"
                      title="Hide/Show Surface"
                    >
                      {ly.visible !== false ? (
                        <Eye className="w-3.5 h-3.5 text-[#00F0FF]" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5 text-[#444]" />
                      )}
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(ly.id, 'up');
                      }}
                      className="p-0.5 hover:text-white transition"
                      title="Move Up"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderLayer(ly.id, 'down');
                      }}
                      className="p-0.5 hover:text-white transition"
                      title="Move Down"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Scrollable Main Area: Media Pool & Controls */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {/* Media Pool Section */}
        <div className="bg-[#141414] p-2.5 rounded border border-[#262626] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-widest text-[#666] flex items-center gap-1 font-mono">
              <Tv2 className="w-3.5 h-3.5 text-[#00F0FF]" /> MEDIA POOL
            </span>
            <label className="flex items-center gap-1 px-2 py-1 bg-[#1A1A1A] hover:bg-[#262626] text-[#00F0FF] border border-[#333] hover:border-[#00F0FF] rounded text-[10px] font-mono font-bold transition cursor-pointer">
              <Upload className="w-3 h-3" /> Upload
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    onUploadMedia(e.target.files[0]);
                    e.target.value = '';
                  }
                }}
              />
            </label>
          </div>

          {/* Active Surface Media Selection Dropdown */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-[#666] font-mono">
              ASSIGNED MEDIA ({activeLayer ? activeLayer.name : 'NONE'}):
            </span>
            <select
              value={activeLayer?.mediaId || ''}
              onChange={(e) => {
                if (activeLayerId !== null) {
                  onSetLayerMedia(activeLayerId, e.target.value || null);
                }
              }}
              disabled={!activeLayer || activeLayer.isMask}
              className="bg-[#1A1A1A] border border-[#333] rounded p-1.5 text-xs font-mono text-white outline-none focus:border-[#00F0FF] disabled:opacity-40"
            >
              <option value="">-- Blank / Solid Black --</option>
              {(Object.values(mediaPool) as MediaItem[]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.type === 'video' ? '🎥' : m.type === 'generator' ? '⚡' : '🖼️'} {m.name}
                </option>
              ))}
            </select>
          </div>

          {/* Test Pattern Generators */}
          <div className="flex flex-col gap-1 pt-1">
            <span className="text-[10px] text-[#666] font-mono">PATTERNS:</span>
            <div className="grid grid-cols-2 gap-1 text-[10px] font-mono">
              <button
                onClick={() => onSelectGenerator('checkerboard')}
                className="p-1.5 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF] rounded text-left font-medium text-[#d4d4d4] transition cursor-pointer flex items-center gap-1"
              >
                <Grid className="w-3 h-3 text-[#00F0FF]" /> Checker
              </button>
              <button
                onClick={() => onSelectGenerator('smpte')}
                className="p-1.5 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF] rounded text-left font-medium text-[#d4d4d4] transition cursor-pointer flex items-center gap-1"
              >
                <Sliders className="w-3 h-3 text-[#00F0FF]" /> SMPTE
              </button>
              <button
                onClick={() => onSelectGenerator('target')}
                className="p-1.5 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF] rounded text-left font-medium text-[#d4d4d4] transition cursor-pointer flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3 text-[#FF00F0]" /> Target
              </button>
              <button
                onClick={() => onSelectGenerator('cyber')}
                className="p-1.5 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] hover:border-[#00F0FF] rounded text-left font-medium text-[#d4d4d4] transition cursor-pointer flex items-center gap-1"
              >
                <Tv2 className="w-3 h-3 text-[#00FF41]" /> Cyber
              </button>
            </div>
          </div>

          {/* Master Transport Controls */}
          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#262626]">
            <button
              onClick={onTogglePlayPauseAll}
              className="py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] text-xs font-mono font-bold rounded transition cursor-pointer flex items-center justify-center gap-1 text-white"
            >
              {anyPlaying ? <Pause className="w-3.5 h-3.5 text-[#FF00F0]" /> : <Play className="w-3.5 h-3.5 text-[#00FF41]" />}
              {anyPlaying ? 'Pause All' : 'Play All'}
            </button>
            <button
              onClick={onToggleMuteAll}
              className="py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] border border-[#333] text-xs font-mono font-bold rounded transition cursor-pointer flex items-center justify-center gap-1 text-white"
            >
              {anyMuted ? <VolumeX className="w-3.5 h-3.5 text-[#FF00F0]" /> : <Volume2 className="w-3.5 h-3.5 text-[#00F0FF]" />}
              {anyMuted ? 'Unmute' : 'Mute'}
            </button>
          </div>
        </div>

        {/* Action Controls for Selected Surface */}
        <div className="bg-[#141414] p-2.5 rounded border border-[#262626] flex flex-col gap-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-[#666] font-mono">
            <span>SURFACE ACTIONS</span>
            {activeLayer && <span className="text-[#00F0FF]">({activeLayer.name})</span>}
          </div>

          <button
            onClick={onToggleChecker}
            className={`py-1.5 px-2 rounded text-xs font-mono font-bold transition cursor-pointer flex items-center justify-center gap-1.5 border ${
              isCheckerActive
                ? 'bg-[#00F0FF] text-black border-[#00F0FF] shadow-md shadow-[#00F0FF]/20'
                : 'bg-[#1A1A1A] hover:bg-[#262626] text-white border-[#333]'
            }`}
          >
            🏁 Toggle Grid Pattern
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={onResetLayer}
              disabled={!activeLayerId}
              className="py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] text-[#00F0FF] border border-[#333] hover:border-[#00F0FF] rounded text-xs font-mono font-bold transition cursor-pointer flex items-center justify-center gap-1 disabled:opacity-30"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset {mode}
            </button>
            <button
              onClick={onDeleteLayer}
              disabled={!activeLayerId}
              className="py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] text-[#FF00F0] border border-[#333] hover:border-[#FF00F0] rounded text-xs font-mono font-bold transition cursor-pointer flex items-center justify-center gap-1 disabled:opacity-30"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>

          <button
            onClick={onClearAutoSave}
            className="mt-1 py-1 px-2 border border-[#333] text-[#888] hover:text-white hover:border-[#666] bg-[#0F0F0F] rounded text-[10px] font-mono transition cursor-pointer text-center"
          >
            🗑️ Clear Auto-Saved Project
          </button>
        </div>

        {/* Quick Instructions */}
        <div className="p-2.5 bg-[#0F0F0F] border border-[#262626] rounded text-[10px] text-[#888] font-mono space-y-1">
          <div className="font-bold text-[#00F0FF] uppercase tracking-widest text-[10px] mb-1">
            CONTROLS:
          </div>
          <div>• <b>Double-Click Line:</b> Add Bezier point</div>
          <div>• <b>Click Point:</b> Curve/Linear & Delete</div>
          <div>• <b>Drag Blue/Pink Icon:</b> Rotate / Scale</div>
          <div>• <b>2-Finger Touch:</b> Undo / 3-Finger Redo</div>
          <div>• <b>Spacebar / ✋:</b> Pan Canvas</div>
          <div>• <b>Projector Button:</b> Extended Display</div>
        </div>
      </div>
    </div>
  );
};

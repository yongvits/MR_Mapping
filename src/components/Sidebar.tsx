import React, { useRef, useState, useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  Grid,
  Layers,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Square,
  Target,
  Trash2,
  Tv2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { AppMode, BlendMode, LayerData, MediaItem, OutputResolution } from '../types';

import { OUTPUT_PRESETS, validOutput } from '../lib/outputFrame';

interface SidebarProps {
  outputResolution: OutputResolution;
  onOutputResolution: (value: OutputResolution) => void;
  isRecording: boolean;
  onOpenRender: ()=>void;
  isOpen: boolean;
  onClose: () => void;
  mode: AppMode;
  layers: LayerData[];
  activeLayerId: number | null;
  onSetActiveLayer: (id: number) => void;
  onAddLayer: (isMask: boolean) => void;
  onDuplicateLayer: (id: number) => void;
  onRenameLayer: (id: number, name: string) => void;
  onDeleteLayer: () => void;
  onResetLayer: () => void;
  onReorderLayer: (id: number, direction: 'up' | 'down') => void;
  onToggleLayerVisibility: (id: number) => void;
  onToggleLayerLock: (id: number) => void;
  onChangeLayerOpacity: (id: number, opacity: number) => void;
  onChangeLayerBlendMode: (id: number, blendMode: BlendMode) => void;
  mediaPool: Record<string, MediaItem>;
  onUploadMedia: (file: File) => Promise<void>;
  onDeleteMedia: (mediaId: string) => void;
  onSelectGenerator: (type: string) => void;
  onSetLayerMedia: (layerId: number, mediaId: string | null) => void;
  isCheckerActive: boolean;
  onToggleChecker: () => void;
  onTogglePlayPauseAll: () => void;
  onToggleMuteAll: () => void;
  onToggleMediaPlayPause: (mediaId: string) => void;
  onToggleMediaMute: (mediaId: string) => void;
  onSaveProject: () => void;
  onLoadProject: (file: File) => void;
  onClearAutoSave: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  outputResolution, onOutputResolution, isRecording, onOpenRender,
  onClose,
  mode,
  layers,
  activeLayerId,
  onSetActiveLayer,
  onAddLayer,
  onDuplicateLayer,
  onRenameLayer,
  onDeleteLayer,
  onResetLayer,
  onReorderLayer,
  onToggleLayerVisibility,
  onToggleLayerLock,
  onChangeLayerOpacity,
  onChangeLayerBlendMode,
  mediaPool,
  onUploadMedia,
  onDeleteMedia,
  onSelectGenerator,
  onSetLayerMedia,
  isCheckerActive,
  onToggleChecker,
  onTogglePlayPauseAll,
  onToggleMuteAll,
  onToggleMediaPlayPause,
  onToggleMediaMute,
  onSaveProject,
  onLoadProject,
  onClearAutoSave,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [editingLayerId, setEditingLayerId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState<string>('');

  const [customWidth, setCustomWidth] = useState(String(outputResolution.width));
  const [customHeight, setCustomHeight] = useState(String(outputResolution.height));
  const [showCustom, setShowCustom] = useState(false);
  useEffect(() => {setCustomWidth(String(outputResolution.width));setCustomHeight(String(outputResolution.height));}, [outputResolution.width, outputResolution.height]);
  const customValue = {width: Number(customWidth), height: Number(customHeight)};
  const matchedPreset = OUTPUT_PRESETS.find(p=>p.width===outputResolution.width && p.height===outputResolution.height);
  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const activeMedia = activeLayer?.mediaId ? mediaPool[activeLayer.mediaId] : null;
  const mediaList = Object.values(mediaPool) as MediaItem[];
  const videoList = mediaList.filter((m) => m.type === 'video');
  const anyPlaying = videoList.some((m) => !m.userPaused);
  const allMuted = videoList.length > 0 && videoList.every((m) => m.muted !== false);

  const commitRename = () => {
    if (editingLayerId !== null && draftName.trim()) {
      onRenameLayer(editingLayerId, draftName.trim());
    }
    setEditingLayerId(null);
    setDraftName('');
  };

  return (
    <aside
      aria-label="Studio panel"
      inert={!isOpen}
      aria-hidden={!isOpen}
      className={`fixed top-0 left-0 h-full w-[310px] max-w-[88vw] bg-[#111318] border-r border-[#262A35] text-[#F1F5F9] z-40 flex flex-col transition-transform duration-200 ease-out shadow-2xl ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Top Header */}
      <div className="px-4 py-3.5 bg-[#111318] border-b border-[#262A35] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-sm font-bold tracking-tight text-[#F1F5F9] truncate">
            MR Mapping Pro <span className="text-[10px] font-medium text-[#06B6D4]">v2.2</span>
          </h1>
          <p className="text-[11px] text-[#94A3B8] truncate">
            Projection Mapping Studio
          </p>
        </div>
        <button
          onClick={onClose}
          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer shrink-0"
          aria-label="Close panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Project Actions */}
      <div className="p-3 border-b border-[#262A35] grid grid-cols-2 gap-2">
        <button
          onClick={onSaveProject}
          className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] text-xs font-medium rounded-lg transition-colors cursor-pointer text-[#F1F5F9] whitespace-nowrap"
        >
          <Save className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
          <span>Save JSON</span>
        </button>
        <label className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] text-xs font-medium rounded-lg transition-colors cursor-pointer text-[#F1F5F9] whitespace-nowrap">
          <FolderOpen className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
          <span>Load JSON</span>
          <input
            ref={projectInputRef}
            type="file"
            accept=".json,application/json"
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

      {/* Primary mapping actions remain visible even when the workspace scrolls. */}
      <div className="shrink-0 p-3 grid grid-cols-2 gap-2 border-b border-[#262A35]">
        <button onClick={() => onAddLayer(false)}
          className="min-h-[44px] flex items-center justify-center gap-1.5 px-2 rounded-md bg-[#06B6D4] hover:bg-[#22D3EE] text-[#060709] text-xs font-bold whitespace-nowrap cursor-pointer">
          <Plus className="w-4 h-4 shrink-0" /> Add Screen
        </button>
        <button onClick={() => onAddLayer(true)}
          className="min-h-[44px] flex items-center justify-center gap-1.5 px-2 rounded-md bg-[#F43F5E] hover:bg-[#FB7185] text-white text-xs font-bold whitespace-nowrap cursor-pointer">
          <Square className="w-3.5 h-3.5 shrink-0" /> Add Mask
        </button>
      </div>

      {/* Scrollable Workspace Sections */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-[#262A35]">
        {/* Section 1: Layers */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#94A3B8] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#06B6D4]" />
              <span>Layers ({layers.length})</span>
            </h2>
          </div>

          <div className="max-h-[190px] overflow-y-auto space-y-1 pr-0.5">
            {layers.length === 0 ? (
              <p className="text-xs text-[#64748B] text-center py-4">
                No surfaces yet. Add a Screen or Mask to start.
              </p>
            ) : (
              [...layers].reverse().map((ly, revIdx) => {
                const isActive = ly.id === activeLayerId;
                const isEditing = editingLayerId === ly.id;
                const isTop = revIdx === 0;
                const isBottom = revIdx === layers.length - 1;

                return (
                  <div
                    key={ly.id}
                    onClick={() => onSetActiveLayer(ly.id)}
                    className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border cursor-pointer transition-colors min-h-[44px] ${
                      isActive
                        ? 'bg-[#181B22] border-[#06B6D4]/70 text-[#F1F5F9]'
                        : 'bg-[#0C0E12] border-[#1F232E] text-[#CBD5E1] hover:border-[#334155]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm shrink-0 ${
                          ly.isMask ? 'bg-[#F43F5E]' : 'bg-[#06B6D4]'
                        } ${ly.visible === false ? 'opacity-30' : ''}`}
                      />
                      {isEditing ? (
                        <input
                          type="text"
                          value={draftName}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename();
                            if (e.key === 'Escape') setEditingLayerId(null);
                          }}
                          className="w-full min-w-0 px-1.5 py-0.5 text-xs bg-[#060709] border border-[#06B6D4] rounded text-[#F1F5F9] outline-none"
                        />
                      ) : (
                        <span
                          className={`text-xs font-medium truncate ${
                            ly.visible === false ? 'opacity-50 line-through' : ''
                          }`}
                          title={ly.name}
                        >
                          {ly.name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingLayerId(ly.id);
                          setDraftName(ly.name);
                        }}
                        className="p-1.5 rounded text-[#64748B] hover:text-[#F1F5F9] hover:bg-white/5 cursor-pointer"
                        title="Rename layer"
                        aria-label="Rename layer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayerLock(ly.id);
                        }}
                        className={`p-1.5 rounded hover:bg-white/5 cursor-pointer ${
                          ly.locked ? 'text-[#F59E0B]' : 'text-[#64748B] hover:text-[#F1F5F9]'
                        }`}
                        title={ly.locked ? 'Unlock layer' : 'Lock layer'}
                        aria-label={ly.locked ? 'Unlock layer' : 'Lock layer'}
                      >
                        {ly.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayerVisibility(ly.id);
                        }}
                        className={`p-1.5 rounded hover:bg-white/5 cursor-pointer ${
                          ly.visible !== false ? 'text-[#06B6D4]' : 'text-[#64748B]'
                        }`}
                        title={ly.visible !== false ? 'Hide layer' : 'Show layer'}
                        aria-label={ly.visible !== false ? 'Hide layer' : 'Show layer'}
                      >
                        {ly.visible !== false ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <div className="flex flex-col">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onReorderLayer(ly.id, 'up');
                          }}
                          disabled={isTop}
                          className="p-0.5 text-[#64748B] hover:text-[#F1F5F9] disabled:opacity-25 cursor-pointer"
                          title="Bring forward"
                          aria-label="Move layer up"
                        >
                          <ChevronUp className="w-3 h-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onReorderLayer(ly.id, 'down');
                          }}
                          disabled={isBottom}
                          className="p-0.5 text-[#64748B] hover:text-[#F1F5F9] disabled:opacity-25 cursor-pointer"
                          title="Send backward"
                          aria-label="Move layer down"
                        >
                          <ChevronDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Section 2: Active Surface Properties */}
        {activeLayer && (
          <section className="p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[#94A3B8] truncate">
                {activeLayer.name}
              </h2>
              <span className="text-[11px] font-mono text-[#64748B] tabular-nums shrink-0">
                {(mode === 'OUTPUT' ? activeLayer.outPoints : activeLayer.inPoints).length} pts
              </span>
            </div>

            {!activeLayer.isMask && (
              <>
                {/* Opacity slider */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#CBD5E1]">Opacity</span>
                    <span className="font-mono text-[#06B6D4] tabular-nums">
                      {Math.round((activeLayer.opacity ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((activeLayer.opacity ?? 1) * 100)}
                    onChange={(e) => onChangeLayerOpacity(activeLayer.id, Number(e.target.value) / 100)}
                    className="w-full studio-slider"
                    aria-label="Layer opacity"
                  />
                </div>

                {/* Blend mode */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#CBD5E1]">Blend</span>
                  <div className="flex items-center gap-1 bg-[#0C0E12] p-0.5 rounded-md border border-[#262A35]">
                    <button
                      onClick={() => onChangeLayerBlendMode(activeLayer.id, 'normal')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        (activeLayer.blendMode || 'normal') === 'normal'
                          ? 'bg-[#181B22] text-[#F1F5F9]'
                          : 'text-[#64748B] hover:text-[#CBD5E1]'
                      }`}
                    >
                      Normal
                    </button>
                    <button
                      onClick={() => onChangeLayerBlendMode(activeLayer.id, 'additive')}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                        activeLayer.blendMode === 'additive'
                          ? 'bg-[#06B6D4]/20 text-[#06B6D4]'
                          : 'text-[#64748B] hover:text-[#CBD5E1]'
                      }`}
                    >
                      Additive
                    </button>
                  </div>
                </div>

                {/* Per-layer Video Controls */}
                {activeMedia && activeMedia.type === 'video' && (
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      onClick={() => onToggleMediaPlayPause(activeMedia.id)}
                      className="min-h-[38px] flex items-center justify-center gap-1.5 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] rounded-md text-xs font-medium cursor-pointer"
                    >
                      {activeMedia.userPaused ? (
                        <>
                          <Play className="w-3.5 h-3.5 text-[#06B6D4]" />
                          <span>Play</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5 text-[#F43F5E]" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => onToggleMediaMute(activeMedia.id)}
                      className="min-h-[38px] flex items-center justify-center gap-1.5 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] rounded-md text-xs font-medium cursor-pointer"
                    >
                      {activeMedia.muted !== false ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5 text-[#F59E0B]" />
                          <span>Unmute</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-[#06B6D4]" />
                          <span>Mute</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}

            {/* Layer Quick Actions */}
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              <button
                onClick={() => onDuplicateLayer(activeLayer.id)}
                className="min-h-[38px] flex items-center justify-center gap-1 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] rounded-md text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9] cursor-pointer whitespace-nowrap"
                title="Duplicate layer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
              <button
                onClick={onResetLayer}
                className="min-h-[38px] flex items-center justify-center gap-1 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] rounded-md text-xs font-medium text-[#06B6D4] cursor-pointer whitespace-nowrap"
                title={`Reset ${mode} points`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                onClick={onDeleteLayer}
                className="min-h-[38px] flex items-center justify-center gap-1 px-2 bg-[#181B22] hover:bg-[#F43F5E]/20 border border-[#262A35] rounded-md text-xs font-medium text-[#F43F5E] cursor-pointer whitespace-nowrap"
                title="Delete layer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            </div>
          </section>
        )}

        {/* Section 3: Media Pool & Patterns */}
        <section className="p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-[#94A3B8] flex items-center gap-1.5">
              <Tv2 className="w-3.5 h-3.5 text-[#06B6D4]" />
              <span>Media Pool</span>
            </h2>
            <label className="min-h-[34px] flex items-center gap-1.5 px-2.5 bg-[#181B22] hover:bg-[#222630] text-[#06B6D4] border border-[#262A35] rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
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

          <div className="flex gap-1.5">
            <select
              value={activeLayer?.mediaId || ''}
              onChange={(e) => {
                if (activeLayerId !== null) {
                  onSetLayerMedia(activeLayerId, e.target.value || null);
                }
              }}
              disabled={!activeLayer || activeLayer.isMask}
              className="flex-1 min-w-0 min-h-[40px] bg-[#0C0E12] border border-[#262A35] rounded-md px-2.5 text-xs text-[#F1F5F9] outline-none focus:border-[#06B6D4] disabled:opacity-40"
              aria-label="Assigned media"
            >
              <option value="">Blank Surface</option>
              {mediaList.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.type === 'video' ? 'VID' : m.type === 'generator' ? 'GEN' : 'IMG'}] {m.name}
                </option>
              ))}
            </select>
            {activeMedia && (
              <button
                onClick={() => onDeleteMedia(activeMedia.id)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md bg-[#181B22] hover:bg-[#F43F5E]/20 border border-[#262A35] text-[#94A3B8] hover:text-[#F43F5E] transition-colors cursor-pointer shrink-0"
                title="Remove media from pool"
                aria-label="Remove selected media"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Test Patterns */}
          <div className="space-y-1.5 pt-1">
            <span className="text-[11px] font-medium text-[#94A3B8]">Test Patterns</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => onSelectGenerator('checkerboard')}
                className="min-h-[38px] px-2.5 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] hover:border-[#06B6D4]/60 rounded-md text-xs font-medium text-[#E2E8F0] transition-colors cursor-pointer flex items-center gap-2"
              >
                <Grid className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
                <span>Checker</span>
              </button>
              <button
                onClick={() => onSelectGenerator('smpte')}
                className="min-h-[38px] px-2.5 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] hover:border-[#06B6D4]/60 rounded-md text-xs font-medium text-[#E2E8F0] transition-colors cursor-pointer flex items-center gap-2"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                <span>SMPTE</span>
              </button>
              <button
                onClick={() => onSelectGenerator('target')}
                className="min-h-[38px] px-2.5 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] hover:border-[#06B6D4]/60 rounded-md text-xs font-medium text-[#E2E8F0] transition-colors cursor-pointer flex items-center gap-2"
              >
                <Target className="w-3.5 h-3.5 text-[#F43F5E] shrink-0" />
                <span>Target</span>
              </button>
              <button
                onClick={() => onSelectGenerator('cyber')}
                className="min-h-[38px] px-2.5 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] hover:border-[#06B6D4]/60 rounded-md text-xs font-medium text-[#E2E8F0] transition-colors cursor-pointer flex items-center gap-2"
              >
                <Waves className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                <span>Pulse Grid</span>
              </button>
            </div>
          </div>

          {/* Master Transport Controls */}
          {videoList.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                onClick={onTogglePlayPauseAll}
                className="min-h-[38px] flex items-center justify-center gap-1.5 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] text-xs font-medium rounded-md transition-colors cursor-pointer text-[#F1F5F9]"
              >
                {anyPlaying ? <Pause className="w-3.5 h-3.5 text-[#F43F5E]" /> : <Play className="w-3.5 h-3.5 text-[#06B6D4]" />}
                <span>{anyPlaying ? 'Pause All' : 'Play All'}</span>
              </button>
              <button
                onClick={onToggleMuteAll}
                className="min-h-[38px] flex items-center justify-center gap-1.5 px-2 bg-[#181B22] hover:bg-[#222630] border border-[#262A35] text-xs font-medium rounded-md transition-colors cursor-pointer text-[#F1F5F9]"
              >
                {allMuted ? <VolumeX className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Volume2 className="w-3.5 h-3.5 text-[#06B6D4]" />}
                <span>{allMuted ? 'Unmute All' : 'Mute All'}</span>
              </button>
            </div>
          )}

          {/* Calibration Grid Override */}
          <button
            onClick={onToggleChecker}
            className={`w-full min-h-[40px] px-3 rounded-md text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-2 border ${
              isCheckerActive
                ? 'bg-[#06B6D4] text-[#060709] border-[#06B6D4] font-semibold'
                : 'bg-[#181B22] hover:bg-[#222630] text-[#F1F5F9] border-[#262A35]'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>{isCheckerActive ? 'Disable Calibration Grid' : 'Calibration Grid Override'}</span>
          </button>
        </section>

        <section className="p-3 space-y-2.5">
          <h2 className="text-xs font-semibold text-[#94A3B8] flex items-center gap-1.5"><Tv2 className="w-3.5 h-3.5 text-[#06B6D4]" /> Output Resolution</h2>
          <select aria-label="Output resolution" disabled={isRecording} value={showCustom || !matchedPreset ? 'custom' : matchedPreset.label}
            onChange={e=>{const preset=OUTPUT_PRESETS.find(p=>p.label===e.target.value);setShowCustom(!preset);if(preset)onOutputResolution(preset);}}
            className="w-full min-h-[38px] px-2 rounded-md bg-[#181B22] border border-[#262A35] text-sm text-[#F1F5F9]">
            {OUTPUT_PRESETS.map(p=><option key={p.label} value={p.label}>{p.label}</option>)}<option value="custom">Custom pixels</option>
          </select>
          {(showCustom || !matchedPreset) && <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-[#94A3B8]">Width<input aria-label="Output width" type="number" min="64" max="4096" value={customWidth} onChange={e=>setCustomWidth(e.target.value)} className="block w-full p-2 rounded bg-[#181B22] border border-[#262A35] text-[#F1F5F9]" disabled={isRecording}/></label>
              <label className="text-[11px] text-[#94A3B8]">Height<input aria-label="Output height" type="number" min="64" max="4096" value={customHeight} onChange={e=>setCustomHeight(e.target.value)} className="block w-full p-2 rounded bg-[#181B22] border border-[#262A35] text-[#F1F5F9]" disabled={isRecording}/></label>
            </div>
            <button disabled={!validOutput(customValue)||isRecording} onClick={()=>onOutputResolution(customValue)} className="w-full p-2 rounded-md bg-[#06B6D4]/20 text-[#06B6D4] text-xs disabled:opacity-40">Apply custom resolution</button>
            {!validOutput(customValue) && <p className="text-[11px] text-[#F43F5E]">64–4096 pixels per side, up to 8.85 MP.</p>}
          </div>}
          <button disabled={isRecording} onClick={onOpenRender} className="w-full min-h-[38px] rounded-md bg-[#06B6D4]/15 border border-[#06B6D4]/40 text-[#06B6D4] font-semibold text-xs disabled:opacity-40">Render MP4 · fixed FPS</button>
          <p className="text-[11px] text-[#94A3B8]">Fixed {outputResolution.width} × {outputResolution.height} px · Projector & exports share this frame.</p>
        </section>
        {/* Section 4: Shortcuts & Maintenance */}
        <section className="p-3 space-y-2.5">
          <div className="space-y-1 text-xs text-[#94A3B8] leading-relaxed">
            <div className="font-semibold text-[#CBD5E1] mb-1">Controls</div>
            <div>Drag point or edge: Edit shape</div>
            <div>Snap ON: Attach to nearby points / edges</div>
            <div>Double-tap edge: Add point</div>
            <div>Double-tap point: Curve / Linear</div>
            <div>Tap point: Show delete popup</div>
            <div>Drag point close: Merge & delete</div>
            <div>2-finger pinch / drag: Zoom & pan</div>
            <div>Ctrl+Z / 2-finger tap: Undo</div>
            <div>Alt+Z / 3-finger tap: Redo</div>
            <div>Hold Spacebar: Pan canvas</div>
            <div>H or Esc: Hide / Show UI</div>
          </div>

          <button
            onClick={onClearAutoSave}
            className="w-full min-h-[38px] px-3 rounded-md border border-[#262A35] text-xs font-medium text-[#94A3B8] hover:text-[#F43F5E] hover:border-[#F43F5E]/50 bg-[#0C0E12] transition-colors cursor-pointer"
          >
            Reset Auto-Saved Workspace
          </button>
        </section>
      </div>
    </aside>
  );
};

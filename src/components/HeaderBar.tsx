import React from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Hand,
  Link2,
  Maximize2,
  Menu,
  Plus,
  Square,
  Redo2,
  Tv,
  Undo2,
  Video,
} from 'lucide-react';
import { AppMode } from '../types';

interface HeaderBarProps {
  sidebarOpen: boolean;
  onAddLayer: (isMask: boolean) => void;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  showGuides: boolean;
  setShowGuides: (val: boolean) => void;
  isPanMode: boolean;
  setIsPanMode: (val: boolean) => void;
  isMultiSelect: boolean;
  setIsMultiSelect: (val: boolean) => void;
  isRecording: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleRecording: () => void;
  onExportImage: () => void;
  onOpenProjector: () => void;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onHideUI: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  mode,
  sidebarOpen,
  onAddLayer,
  setMode,
  showGuides,
  setShowGuides,
  isPanMode,
  setIsPanMode,
  isMultiSelect,
  setIsMultiSelect,
  isRecording,
  canUndo,
  canRedo,
  onToggleRecording,
  onExportImage,
  onOpenProjector,
  onToggleFullscreen,
  onToggleSidebar,
  onUndo,
  onRedo,
  onHideUI,
}) => {
  return (
    <header className={`fixed top-0 left-0 right-0 z-30 flex flex-wrap items-center justify-start min-[1150px]:justify-between gap-1.5 p-2 sm:p-3 pointer-events-none ${sidebarOpen ? "min-[1150px]:left-[310px]" : ""}`}>
      {/* Zone 1: Drawer Toggle & History */}
      <div className="pointer-events-auto flex items-center gap-1 bg-[#111318] p-1 rounded-lg border border-[#262A35] shadow-xl shrink-0">
        <button
          onClick={onToggleSidebar}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md text-[#F1F5F9] hover:bg-[#181B22] hover:text-[#06B6D4] transition-colors cursor-pointer"
          title="Toggle layers & media panel"
          aria-label="Toggle layers panel"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-[#262A35] mx-0.5" />
        <button
          onClick={onUndo}
          disabled={!canUndo}
          className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md transition-colors ${
            canUndo
              ? 'text-[#F1F5F9] hover:bg-[#181B22] hover:text-[#06B6D4] cursor-pointer'
              : 'text-[#475569] cursor-not-allowed'
          }`}
          title="Undo (Ctrl+Z or 2-finger tap)"
          aria-label="Undo"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={onRedo}
          disabled={!canRedo}
          className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md transition-colors ${
            canRedo
              ? 'text-[#F1F5F9] hover:bg-[#181B22] hover:text-[#06B6D4] cursor-pointer'
              : 'text-[#475569] cursor-not-allowed'
          }`}
          title="Redo (Alt+Z, Ctrl+Shift+Z, or 3-finger tap)"
          aria-label="Redo"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Zone 2: Mode Switch (INPUT / OUTPUT) */}
      <div className="pointer-events-auto flex items-center gap-1 bg-[#111318] p-1 rounded-lg border border-[#262A35] shadow-xl shrink-0">
        <button
          onClick={() => setMode('INPUT')}
          className={`min-h-[40px] px-3 sm:px-4 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            mode === 'INPUT'
              ? 'bg-[#06B6D4] text-[#060709]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
          }`}
        >
          Input
        </button>
        <button
          onClick={() => setMode('OUTPUT')}
          className={`min-h-[40px] px-3 sm:px-4 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            mode === 'OUTPUT'
              ? 'bg-[#06B6D4] text-[#060709]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
          }`}
        >
          Output
        </button>
      </div>

      {!sidebarOpen && <div className="min-[1150px]:hidden pointer-events-auto flex flex-wrap items-center gap-1.5">
        <button onClick={() => onAddLayer(false)} className="min-h-[44px] px-3 flex items-center gap-1 rounded-lg bg-[#06B6D4] text-[#060709] text-xs font-bold shadow-xl whitespace-nowrap cursor-pointer">
          <Plus className="w-4 h-4" /> Add Screen
        </button>
        <button onClick={() => onAddLayer(true)} className="min-h-[44px] px-3 flex items-center gap-1 rounded-lg bg-[#F43F5E] text-white text-xs font-bold shadow-xl whitespace-nowrap cursor-pointer">
          <Square className="w-3.5 h-3.5" /> Add Mask
        </button>
      </div>}

      {/* Zone 3: Export, View & Canvas Tools */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-[#111318] p-1 rounded-lg border border-[#262A35] shadow-xl max-w-full">
        <button
          onClick={onExportImage}
          className="min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium text-[#F1F5F9] hover:bg-[#181B22] hover:text-[#06B6D4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Save clean PNG snapshot"
        >
          <Camera className="w-4 h-4 text-[#06B6D4]" />
          <span className="hidden lg:inline">PNG</span>
        </button>

        <button
          onClick={onToggleRecording}
          className={`min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isRecording
              ? 'bg-[#F43F5E] text-white'
              : 'text-[#F1F5F9] hover:bg-[#181B22] hover:text-[#F43F5E]'
          }`}
          title={isRecording ? 'Stop video recording' : 'Record clean video output'}
        >
          <Video className={`w-4 h-4 ${isRecording ? 'text-white' : 'text-[#F43F5E]'}`} />
          <span className="hidden sm:inline">{isRecording ? 'Stop' : 'Record'}</span>
        </button>

        <div className="w-px h-5 bg-[#262A35] mx-0.5 hidden sm:block" />

        <button
          onClick={() => setIsPanMode(!isPanMode)}
          className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md transition-colors cursor-pointer ${
            isPanMode
              ? 'bg-[#06B6D4] text-[#060709]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
          }`}
          aria-pressed={isPanMode}
          title="Pan canvas (or hold Spacebar)"
          aria-label="Pan mode"
        >
          <Hand className="w-4 h-4" />
        </button>

        <button
          onClick={() => setIsMultiSelect(!isMultiSelect)}
          className={`flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md transition-colors cursor-pointer ${
            isMultiSelect
              ? 'bg-[#06B6D4] text-[#060709]'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
          }`}
          aria-pressed={isMultiSelect}
          title="Multi-select points"
          aria-label="Multi-select points"
        >
          <Link2 className="w-4 h-4" />
        </button>

        <button
          onClick={() => setShowGuides(!showGuides)}
          className={`min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            showGuides
              ? 'text-[#06B6D4] bg-[#06B6D4]/12'
              : 'text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22]'
          }`}
          aria-label="Guides"
          aria-pressed={showGuides}
          title="Toggle wireframes and points"
        >
          {showGuides ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          <span className="hidden xl:inline">Guides</span>
        </button>

        <button
          onClick={onOpenProjector}
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-[#94A3B8] hover:text-[#06B6D4] hover:bg-[#181B22] transition-colors cursor-pointer"
          title="Open extended projector window"
          aria-label="Open projector window"
        >
          <Tv className="w-4 h-4" />
        </button>

        <button
          onClick={onToggleFullscreen}
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-[#181B22] transition-colors cursor-pointer"
          title="Toggle fullscreen"
          aria-label="Toggle fullscreen"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-[#262A35] mx-0.5" />

        <button
          onClick={onHideUI}
          className="min-h-[40px] px-2.5 flex items-center gap-1.5 rounded-md text-xs font-medium text-[#F43F5E] hover:bg-[#F43F5E]/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Hide all UI (Press H or Esc to toggle)"
        >
          <EyeOff className="w-4 h-4" />
          <span className="hidden lg:inline">Hide UI</span>
        </button>
      </div>
    </header>
  );
};

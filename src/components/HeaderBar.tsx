import React from 'react';
import {
  Menu,
  Undo2,
  Redo2,
  Tv,
  Maximize2,
  Hand,
  Link,
  Eye,
  EyeOff,
  Video,
  Camera,
} from 'lucide-react';
import { AppMode } from '../types';

interface HeaderBarProps {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  showGuides: boolean;
  setShowGuides: (val: boolean) => void;
  isPanMode: boolean;
  setIsPanMode: (val: boolean) => void;
  isMultiSelect: boolean;
  setIsMultiSelect: (val: boolean) => void;
  isRecording: boolean;
  onToggleRecording: () => void;
  onExportImage: () => void;
  onOpenProjector: () => void;
  onToggleFullscreen: () => void;
  onToggleSidebar: () => void;
  onUndo: () => void;
  onRedo: () => void;
  isUIHidden?: boolean;
  onToggleUIHidden?: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  mode,
  setMode,
  showGuides,
  setShowGuides,
  isPanMode,
  setIsPanMode,
  isMultiSelect,
  setIsMultiSelect,
  isRecording,
  onToggleRecording,
  onExportImage,
  onOpenProjector,
  onToggleFullscreen,
  onToggleSidebar,
  onUndo,
  onRedo,
  isUIHidden,
  onToggleUIHidden,
}) => {
  return (
    <>
      {/* Top Left Bar */}
      <div className="absolute top-3 left-3 z-30 flex items-center gap-1.5 bg-[#141414] p-1.5 rounded-lg border border-[#262626] shadow-2xl">
        <button
          onClick={onToggleSidebar}
          className="p-2 rounded bg-[#1f1f1f] hover:bg-[#2a2a2a] text-[#d4d4d4] hover:text-[#00F0FF] border border-[#262626] transition cursor-pointer"
          title="Toggle Panel"
        >
          <Menu className="w-4 h-4" />
        </button>
        <button
          onClick={onUndo}
          className="p-2 rounded bg-[#1f1f1f] hover:bg-[#2a2a2a] text-[#d4d4d4] hover:text-[#00F0FF] border border-[#262626] transition cursor-pointer"
          title="Undo (Ctrl+Z / Cmd+Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          onClick={onRedo}
          className="p-2 rounded bg-[#1f1f1f] hover:bg-[#2a2a2a] text-[#d4d4d4] hover:text-[#00F0FF] border border-[#262626] transition cursor-pointer"
          title="Redo (Alt+Z / Ctrl+Shift+Z / Ctrl+Y)"
        >
          <Redo2 className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Indicator Pill (Centered Top) */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center bg-[#141414] p-1 rounded-lg border border-[#262626] shadow-2xl">
        <button
          onClick={() => setMode('INPUT')}
          className={`px-3.5 py-1 text-xs font-mono font-bold rounded transition cursor-pointer ${
            mode === 'INPUT'
              ? 'bg-[#00F0FF] text-black shadow-md shadow-[#00F0FF]/20 font-extrabold'
              : 'text-[#888] hover:text-white'
          }`}
        >
          INPUT (Source)
        </button>
        <button
          onClick={() => setMode('OUTPUT')}
          className={`px-3.5 py-1 text-xs font-mono font-bold rounded transition cursor-pointer ${
            mode === 'OUTPUT'
              ? 'bg-[#00F0FF] text-black shadow-md shadow-[#00F0FF]/20 font-extrabold'
              : 'text-[#888] hover:text-white'
          }`}
        >
          OUTPUT (Mapping)
        </button>
      </div>

      {/* Top Right Tools Bar */}
      <div className="absolute top-3 right-3 z-30 flex items-center gap-2">
        {/* Export Quick Tools */}
        <button
          onClick={onExportImage}
          className="p-2 rounded-lg bg-[#141414] hover:bg-[#1f1f1f] text-[#00F0FF] border border-[#262626] hover:border-[#00F0FF]/50 transition cursor-pointer flex items-center gap-1.5 text-xs font-mono"
          title="Capture PNG Image (Clean mapping)"
        >
          <Camera className="w-4 h-4 text-[#00F0FF]" />
          <span className="hidden sm:inline">PNG</span>
        </button>

        <button
          onClick={onToggleRecording}
          className={`p-2 rounded-lg border transition cursor-pointer flex items-center gap-1.5 text-xs font-mono ${
            isRecording
              ? 'bg-[#FF00F0] text-white border-[#FF00F0] animate-pulse shadow-lg shadow-[#FF00F0]/40'
              : 'bg-[#141414] hover:bg-[#1f1f1f] text-[#FF00F0] border-[#262626] hover:border-[#FF00F0]/50'
          }`}
          title={isRecording ? 'Stop Recording' : 'Record Video Output'}
        >
          <Video className="w-4 h-4" />
          <span>{isRecording ? 'REC' : 'Record'}</span>
        </button>

        <div className="h-6 w-px bg-[#262626] my-auto" />

        {/* Projector Cast */}
        <button
          onClick={onOpenProjector}
          className="p-2.5 rounded-lg bg-[#141414] hover:bg-[#1f1f1f] text-[#FF00F0] border border-[#262626] hover:border-[#FF00F0]/60 transition cursor-pointer"
          title="Open Projector Window (Extended Display Output)"
        >
          <Tv className="w-4.5 h-4.5" />
        </button>

        {/* Fullscreen */}
        <button
          onClick={onToggleFullscreen}
          className="p-2.5 rounded-lg bg-[#141414] hover:bg-[#1f1f1f] text-[#d4d4d4] hover:text-white border border-[#262626] transition cursor-pointer"
          title="Toggle Fullscreen"
        >
          <Maximize2 className="w-4.5 h-4.5" />
        </button>

        {/* Pan Toggle */}
        <button
          onClick={() => setIsPanMode(!isPanMode)}
          className={`p-2.5 rounded-lg border transition cursor-pointer ${
            isPanMode
              ? 'bg-[#00F0FF] text-black border-[#00F0FF] font-bold shadow-lg shadow-[#00F0FF]/30'
              : 'bg-[#141414] hover:bg-[#1f1f1f] text-[#d4d4d4] border-[#262626]'
          }`}
          title="Pan Canvas Mode (Hold Spacebar)"
        >
          <Hand className="w-4.5 h-4.5" />
        </button>

        {/* Multi-Select Toggle */}
        <button
          onClick={() => setIsMultiSelect(!isMultiSelect)}
          className={`p-2.5 rounded-lg border transition cursor-pointer ${
            isMultiSelect
              ? 'bg-[#00FF41] text-black border-[#00FF41] font-bold shadow-lg shadow-[#00FF41]/30'
              : 'bg-[#141414] hover:bg-[#1f1f1f] text-[#d4d4d4] border-[#262626]'
          }`}
          title="Multi-Select Points Mode"
        >
          <Link className="w-4.5 h-4.5" />
        </button>

        {/* Guides Switch */}
        <button
          onClick={() => setShowGuides(!showGuides)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-mono font-bold transition cursor-pointer ${
            showGuides
              ? 'bg-[#141414] text-[#00F0FF] border-[#00F0FF]/60'
              : 'bg-[#141414] text-[#666] border-[#262626]'
          }`}
          title="Toggle Warping Wireframes & Guides"
        >
          {showGuides ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          <span className="hidden md:inline">GUIDES</span>
        </button>

        {/* Hide All UI Button */}
        {onToggleUIHidden && (
          <button
            onClick={onToggleUIHidden}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-mono font-bold bg-[#141414] text-[#FF00F0] border-[#FF00F0]/60 hover:bg-[#FF00F0]/20 transition cursor-pointer"
            title="Hide All Interface (Press 'H' or ESC to toggle)"
          >
            <EyeOff className="w-4 h-4 text-[#FF00F0]" />
            <span className="hidden md:inline">HIDE UI</span>
          </button>
        )}
      </div>
    </>
  );
};

import React from 'react';
import { Play, Sparkles } from 'lucide-react';

interface StartOverlayProps {
  onStart: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({ onStart }) => {
  return (
    <div
      onClick={onStart}
      className="fixed inset-0 z-[10000] bg-[#0A0A0A]/98 flex flex-col items-center justify-center text-[#d4d4d4] cursor-pointer select-none transition-all duration-500 border border-[#262626]"
    >
      <div className="flex flex-col items-center gap-6 p-8 max-w-md text-center bg-[#111111] rounded-lg border border-[#262626] shadow-2xl">
        <div className="w-20 h-20 rounded-lg bg-[#00F0FF]/10 border border-[#00F0FF] flex items-center justify-center text-[#00F0FF] shadow-2xl shadow-[#00F0FF]/20 animate-pulse">
          <Play className="w-10 h-10 translate-x-0.5" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#1A1A1A] text-[#00F0FF] border border-[#262626] text-[10px] font-mono font-bold uppercase tracking-widest">
            <Sparkles className="w-3.5 h-3.5" /> Projection Mapping Web Engine
          </div>
          <h1 className="text-2xl font-black tracking-tighter text-white font-mono uppercase">
            MR MAPPING PRO <span className="text-[#00F0FF]">v48.10</span>
          </h1>
          <p className="text-xs text-[#888] font-mono leading-relaxed">
            Professional WebGL multi-surface warping, Coons patch grid warping & live video mapping.
          </p>
        </div>

        <div className="px-6 py-3 rounded bg-[#00F0FF] text-black font-mono font-bold text-xs shadow-xl shadow-[#00F0FF]/20 hover:bg-white transition-all uppercase tracking-wider">
          ▶ Initialize Engine
        </div>
      </div>
    </div>
  );
};

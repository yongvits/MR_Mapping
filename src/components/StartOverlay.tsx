import React from 'react';
import { Play } from 'lucide-react';

interface StartOverlayProps {
  onStart: () => void;
}

export const StartOverlay: React.FC<StartOverlayProps> = ({ onStart }) => {
  return (
    <div
      onClick={onStart}
      className="fixed inset-0 z-[1000] bg-[#060709] flex flex-col items-center justify-center p-6 text-[#F1F5F9] cursor-pointer select-none"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#111318] border border-[#262A35] shadow-2xl p-8 flex flex-col items-center text-center gap-6">
        <div className="w-16 h-16 rounded-xl bg-[#06B6D4]/15 border border-[#06B6D4]/40 flex items-center justify-center text-[#06B6D4]">
          <Play className="w-7 h-7 translate-x-0.5" />
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-medium text-[#94A3B8]">
            WebGL Projection Mapping Studio
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[#F1F5F9] text-balance">
            MR Mapping Pro <span className="text-sm text-[#06B6D4]">v2.1</span>
          </h1>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            ดัดพื้นผิวหลายเลเยอร์ด้วย Coons Patch รองรับวิดีโอ ภาพ แพตเทิร์นทดสอบ จอโปรเจกเตอร์แยก และการควบคุมแบบสัมผัส
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStart();
          }}
          className="w-full min-h-[48px] px-6 py-3 rounded-lg bg-[#06B6D4] hover:bg-[#22D3EE] text-[#060709] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
        >
          Start Mapping
        </button>

        <p className="text-xs text-[#64748B]">
          Tap or click anywhere to unlock video playback
        </p>
      </div>
    </div>
  );
};

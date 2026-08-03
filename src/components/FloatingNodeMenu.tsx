import React, { useState } from 'react';
import { Spline, Trash2, RotateCcw, Move, ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from 'lucide-react';
import { NodeType } from '../types';

interface FloatingNodeMenuProps {
  visible: boolean;
  x: number;
  y: number;
  nodeType: NodeType;
  isCorner: boolean;
  nodePos?: [number, number, number];
  onToggleType: () => void;
  onDelete: () => void;
  onResetHandles?: () => void;
  onNudgePoint?: (dx: number, dy: number) => void;
}

export const FloatingNodeMenu: React.FC<FloatingNodeMenuProps> = ({
  visible,
  x,
  y,
  nodeType,
  isCorner,
  nodePos,
  onToggleType,
  onDelete,
  onResetHandles,
  onNudgePoint,
}) => {
  const [step, setStep] = useState<number>(0.1);

  if (!visible) return null;

  const cycleStep = () => {
    if (step === 0.01) setStep(0.1);
    else if (step === 0.1) setStep(0.5);
    else if (step === 0.5) setStep(1.0);
    else setStep(0.01);
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: `${x}px`,
        top: `${y - 20}px`,
        transform: 'translate(-50%, -100%)',
        zIndex: 1000,
      }}
      className="bg-[#141414] border border-[#00F0FF]/80 shadow-2xl rounded p-2.5 flex flex-col gap-2 min-w-[170px] pointer-events-auto text-xs font-mono select-none"
    >
      <div className="text-[10px] font-bold text-[#00F0FF] tracking-widest text-center uppercase border-b border-[#262626] pb-1 flex items-center justify-between">
        <span>{isCorner ? 'CORNER WARP' : 'POINT WARP'}</span>
        {nodePos && (
          <span className="text-white text-[9px]">
            [{nodePos[0].toFixed(2)}, {nodePos[1].toFixed(2)}]
          </span>
        )}
      </div>

      {/* D-Pad Fine Nudge Control */}
      {onNudgePoint && (
        <div className="flex flex-col items-center gap-1 bg-[#0A0A0A] p-2 rounded border border-[#262626]">
          <div className="flex justify-between items-center w-full text-[9px] text-[#888] font-mono">
            <span className="flex items-center gap-1 text-[#00F0FF]">
              <Move className="w-2.5 h-2.5" /> PRECISION NUDGE
            </span>
            <button
              onClick={cycleStep}
              className="px-1.5 py-0.5 bg-[#222] hover:bg-[#333] text-[#00FF41] border border-[#333] hover:border-[#00FF41] rounded font-bold cursor-pointer transition"
              title="Click to toggle nudge step resolution"
            >
              ±{step}
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1 w-full text-center mt-1">
            <div></div>
            <button
              onClick={() => onNudgePoint(0, step)}
              className="py-1 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] flex items-center justify-center cursor-pointer transition active:scale-95"
              title={`Nudge Up by ${step}`}
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <div></div>
            <button
              onClick={() => onNudgePoint(-step, 0)}
              className="py-1 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] flex items-center justify-center cursor-pointer transition active:scale-95"
              title={`Nudge Left by ${step}`}
            >
              <ArrowLeft className="w-3 h-3" />
            </button>
            <div className="flex items-center justify-center text-[9px] text-[#666] font-bold">
              NUDGE
            </div>
            <button
              onClick={() => onNudgePoint(step, 0)}
              className="py-1 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] flex items-center justify-center cursor-pointer transition active:scale-95"
              title={`Nudge Right by ${step}`}
            >
              <ArrowRight className="w-3 h-3" />
            </button>
            <div></div>
            <button
              onClick={() => onNudgePoint(0, -step)}
              className="py-1 bg-[#1A1A1A] hover:bg-[#00F0FF]/20 text-[#00F0FF] rounded border border-[#333] hover:border-[#00F0FF] flex items-center justify-center cursor-pointer transition active:scale-95"
              title={`Nudge Down by ${step}`}
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <div></div>
          </div>
        </div>
      )}

      <button
        onClick={onToggleType}
        className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] text-[#00F0FF] border border-[#333] hover:border-[#00F0FF] rounded font-mono font-medium transition cursor-pointer"
      >
        <Spline className="w-3.5 h-3.5 text-[#00F0FF]" />
        {nodeType === 'linear' ? 'Make Smooth Handles' : 'Make Corner Handles'}
      </button>

      {onResetHandles && (
        <button
          onClick={onResetHandles}
          className="flex items-center justify-center gap-1.5 w-full py-1.5 px-2 bg-[#1A1A1A] hover:bg-[#262626] text-white border border-[#333] hover:border-white rounded font-mono font-medium transition cursor-pointer"
          title="Reset Bezier handles back to linear alignment"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#00FF41]" />
          Reset Handles
        </button>
      )}

      <button
        onClick={onDelete}
        disabled={isCorner}
        className={`flex items-center justify-center gap-1.5 w-full py-1.5 px-2 rounded font-mono font-medium transition cursor-pointer ${
          isCorner
            ? 'opacity-30 cursor-not-allowed text-[#666] border border-[#262626] bg-[#0F0F0F]'
            : 'bg-[#1A1A1A] hover:bg-[#262626] text-[#FF00F0] border border-[#333] hover:border-[#FF00F0]'
        }`}
        title={isCorner ? '4 main corners cannot be deleted' : 'Delete this edge point'}
      >
        <Trash2 className="w-3.5 h-3.5" />
        {isCorner ? 'Corner Node' : 'Delete Point'}
      </button>
    </div>
  );
};


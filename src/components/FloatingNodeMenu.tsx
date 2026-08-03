import React from 'react';
import { Trash2 } from 'lucide-react';
import { NodeType } from '../types';

interface FloatingNodeMenuProps {
  visible: boolean;
  x: number;
  y: number;
  nodeType?: NodeType;
  isCorner: boolean;
  nodePos?: [number, number, number];
  onToggleType?: () => void;
  onDelete: () => void;
  onResetHandles?: () => void;
  onNudgePoint?: (dx: number, dy: number) => void;
}

export const FloatingNodeMenu: React.FC<FloatingNodeMenuProps> = ({
  visible,
  x,
  y,
  onDelete,
}) => {
  if (!visible) return null;

  return (
    <div
      style={{
        position: 'absolute',
        left: `${x}px`,
        top: `${y - 12}px`,
        transform: 'translate(-50%, -100%)',
        zIndex: 1000,
      }}
      className="bg-[#141414]/95 border border-[#FF00F0]/80 shadow-2xl rounded p-1 flex items-center pointer-events-auto text-xs font-mono select-none backdrop-blur-md"
    >
      <button
        onClick={onDelete}
        className="flex items-center justify-center gap-1.5 py-1 px-2.5 bg-[#1A1A1A] hover:bg-[#262626] text-[#FF00F0] hover:text-white border border-[#333] hover:border-[#FF00F0] rounded font-mono font-medium transition cursor-pointer"
        title="Delete this point"
      >
        <Trash2 className="w-3.5 h-3.5 text-[#FF00F0]" />
        <span>Delete Point</span>
      </button>
    </div>
  );
};



import React from 'react';
import { Trash2 } from 'lucide-react';

interface FloatingNodeMenuProps {
  visible: boolean;
  x: number;
  y: number;
  containerWidth: number;
  containerHeight: number;
  pointIndex: number;
  nodeType?: 'linear' | 'smooth';
  canDelete: boolean;
  onDelete: () => void;
}

export const FloatingNodeMenu: React.FC<FloatingNodeMenuProps> = ({
  visible,
  x,
  y,
  containerWidth,
  containerHeight,
  pointIndex,
  nodeType,
  canDelete,
  onDelete,
}) => {
  if (!visible) return null;

  // Clamp inside viewport so touch users never lose the popup off-screen
  const halfW = 86;
  const clampedX = Math.max(halfW + 12, Math.min(containerWidth - halfW - 12, x));
  const showBelow = y < 96;
  const clampedY = showBelow
    ? Math.min(containerHeight - 56, y + 24)
    : Math.max(64, y - 20);

  return (
    <div
      style={{
        position: 'absolute',
        left: `${clampedX}px`,
        top: `${clampedY}px`,
        transform: showBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
        zIndex: 45,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="bg-[#111318] border border-[#262A35] shadow-2xl rounded-lg p-1 flex items-center gap-1 pointer-events-auto select-none"
    >
      <span className="px-2 text-[11px] font-mono text-[#94A3B8] tabular-nums whitespace-nowrap">
        P{pointIndex + 1} · {nodeType === 'smooth' ? 'Curve' : 'Linear'}
      </span>
      <button
        onClick={onDelete}
        disabled={!canDelete}
        className={`flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
          canDelete
            ? 'bg-[#F43F5E]/15 text-[#F43F5E] hover:bg-[#F43F5E] hover:text-white cursor-pointer'
            : 'bg-[#181B22] text-[#64748B] cursor-not-allowed'
        }`}
        title={canDelete ? 'Delete this point' : 'A shape needs at least 3 points'}
      >
        <Trash2 className="w-3.5 h-3.5 shrink-0" />
        <span>Delete</span>
      </button>
    </div>
  );
};

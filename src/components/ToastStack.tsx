import React from 'react';
import { X, CheckCircle2, AlertTriangle, Info, AlertCircle } from 'lucide-react';
import { ToastMessage } from '../types';

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[1200] flex flex-col items-center gap-2 pointer-events-none max-w-[92vw]"
    >
      {toasts.map((toast) => {
        const style =
          toast.kind === 'error'
            ? 'border-[#F43F5E]/70 text-[#FFE4E6] bg-[#1D1014]'
            : toast.kind === 'warning'
            ? 'border-[#F59E0B]/70 text-[#FEF3C7] bg-[#1B160C]'
            : toast.kind === 'success'
            ? 'border-[#06B6D4]/70 text-[#CFFAFE] bg-[#0B171B]'
            : 'border-[#262A35] text-[#F1F5F9] bg-[#111318]';

        const Icon =
          toast.kind === 'error'
            ? AlertCircle
            : toast.kind === 'warning'
            ? AlertTriangle
            : toast.kind === 'success'
            ? CheckCircle2
            : Info;

        const iconColor =
          toast.kind === 'error'
            ? 'text-[#F43F5E]'
            : toast.kind === 'warning'
            ? 'text-[#F59E0B]'
            : toast.kind === 'success'
            ? 'text-[#06B6D4]'
            : 'text-[#94A3B8]';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border shadow-2xl text-xs font-medium transition-opacity duration-200 ${style}`}
          >
            <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
            <span className="leading-snug">{toast.text}</span>
            <button
              onClick={() => onDismiss(toast.id)}
              className="ml-1 p-1 -mr-1 rounded hover:bg-white/10 text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

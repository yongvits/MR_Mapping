import React,{useState,useRef} from 'react';
import {X,Film} from 'lucide-react';
import type {LayerData,MediaItem,OutputResolution} from '../types';
import {renderOutputMp4} from '../lib/renderOutput';
interface Props{resolution:OutputResolution;layers:LayerData[];mediaPool:Record<string,MediaItem>;checkerActive:boolean;activeId:number|null;onClose:()=>void;onNotify:(text:string,kind?:'info'|'success'|'warning'|'error')=>void}
export const RenderDialog:React.FC<Props>=({resolution,layers,mediaPool,checkerActive,activeId,onClose,onNotify})=>{
 const item=layers.find(l=>l.id===activeId)?.mediaId;
 const media=item?mediaPool[item]:undefined;
 const duration=media?.element instanceof HTMLVideoElement?media.element.duration:NaN;
 const [seconds,setSeconds]=useState(String(Number.isFinite(duration)&&duration>=1&&duration<=60?Math.round(duration*1000)/1000:10));
 const [fps,setFps]=useState(30);const [progress,setProgress]=useState<{frame:number,total:number}|null>(null);
 const [error,setError]=useState('');const abortRef=useRef<AbortController|null>(null);
 const valid=Number(seconds)>=1&&Number(seconds)<=60&&resolution.width%2===0&&resolution.height%2===0;
 const start=async()=>{
   if(!valid||abortRef.current)return;setError('');const controller=new AbortController();abortRef.current=controller;setProgress({frame:0,total:Math.round(Number(seconds)*fps)});
   try{
     const blob=await renderOutputMp4({resolution:{...resolution},layers:JSON.parse(JSON.stringify(layers)),mediaPool:{...mediaPool},checkerActive,seconds:Number(seconds),fps,signal:controller.signal,onProgress:(frame,total)=>setProgress({frame,total})});
     const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`MR_Mapping_Render_${resolution.width}x${resolution.height}_${fps}fps_${Date.now()}.mp4`;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),60000);onNotify('MP4 rendered · ready for projector playback','success');onClose();
   }catch(err){if(controller.signal.aborted)onNotify('Render cancelled','info');else setError(err instanceof Error?err.message:'Rendering failed.');}
   finally{abortRef.current=null;setProgress(null);}
 };
 const busy=progress!==null;
 return <div role="dialog" aria-modal="true" aria-label="Render MP4" className="fixed inset-0 z-[1050] bg-black/80 flex items-center justify-center p-4">
   <div className="w-full max-w-md rounded-xl border border-[#262A35] bg-[#111318] p-5 text-[#F1F5F9] space-y-4 shadow-2xl">
    <header className="flex items-center justify-between"><h2 className="font-semibold flex items-center gap-2"><Film className="w-5 h-5 text-[#06B6D4]"/> Render MP4</h2><button aria-label="Close render dialog" disabled={busy} onClick={onClose} className="disabled:opacity-30 p-2"><X className="w-5 h-5"/></button></header>
    <p className="text-xs text-[#94A3B8]">Frame-by-frame H.264 export at {resolution.width} × {resolution.height}. Includes warp, mask and black background. Video only (no audio).</p>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs">Duration (seconds)<input aria-label="Render duration" type="number" min="1" max="60" step=".001" value={seconds} disabled={busy} onChange={e=>setSeconds(e.target.value)} className="w-full mt-1 p-2 bg-[#181B22] rounded border border-[#262A35]"/></label>
      <label className="text-xs">Frame rate<select aria-label="Render frame rate" value={fps} disabled={busy} onChange={e=>setFps(Number(e.target.value))} className="w-full mt-1 p-2 bg-[#181B22] rounded border border-[#262A35]">{[30,60].map(f=><option key={f} value={f}>{f} fps</option>)}</select></label>
    </div>
    {Number.isFinite(duration)&&duration>=1&&duration<=60&&<button disabled={busy} onClick={()=>setSeconds(String(Math.round(duration*1000)/1000))} className="text-xs text-[#06B6D4]">Use selected video loop ({duration.toFixed(2)} s)</button>}
    {checkerActive&&<p className="text-xs text-[#F59E0B]">Calibration grid is active. The exported MP4 will include it.</p>}
    {!valid&&<p className="text-xs text-[#F43F5E]">Use 1–60 seconds and even output dimensions.</p>}
    {error&&<p role="alert" className="text-xs text-[#F43F5E]">{error}</p>}
    {progress&&<div className="space-y-2"><progress aria-label="Render progress" value={progress.frame} max={progress.total} className="w-full accent-cyan-400"/><p className="text-xs text-[#94A3B8]">Rendering frame {progress.frame} / {progress.total}. Keep this tab open.</p></div>}
    <button disabled={!valid&&!busy} onClick={busy?()=>abortRef.current?.abort():start} className="w-full min-h-[44px] rounded-md bg-[#06B6D4] text-[#060709] font-semibold disabled:opacity-40">{busy?'Cancel render':'Render and download MP4'}</button>
   </div>
 </div>
};

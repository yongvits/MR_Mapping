import * as THREE from 'three';
import type {LayerData,MediaItem,OutputResolution} from '../types';
import {createOutputCamera,rebuildCleanOutput} from './outputFrame';
import {buildGeneratorTextures,configureColorTexture,disposeObject3DGroup,detectSoftwareWebGL} from './mediaUtils';
import {createCheckerboardCanvas,createCyberPulseCanvas,createSMPTEBarsCanvas,createTargetAlignmentCanvas,drawCyberPulseCanvas} from './generators';

interface RenderOptions {
  resolution: OutputResolution;
  layers: LayerData[];
  mediaPool: Record<string,MediaItem>;
  checkerActive: boolean;
  seconds: number;
  fps: number;
  signal: AbortSignal;
  onProgress: (frame:number,total:number)=>void;
}
function checkAbort(signal:AbortSignal) {if(signal.aborted)throw new DOMException('Render cancelled','AbortError');}
function waitVideo(video:HTMLVideoElement,event:string,signal:AbortSignal,trigger?:()=>void) {
  return new Promise<void>((resolve,reject)=>{
    const clean=()=>{clearTimeout(timeout);video.removeEventListener(event,done);video.removeEventListener('error',fail);signal.removeEventListener('abort',aborted)};
    const done=()=>{clean();resolve()};
    const fail=()=>{clean();reject(new Error('A source video could not be decoded. Check its format.'))};
    const aborted=()=>{clean();reject(new DOMException('Render cancelled','AbortError'))};
    const timeout=setTimeout(fail,12000);
    video.addEventListener(event,done,{once:true});video.addEventListener('error',fail,{once:true});signal.addEventListener('abort',aborted,{once:true});
    if(signal.aborted){aborted();return;}
    try{trigger?.()}catch(e){clean();reject(e);}
  });
}
export async function renderOutputMp4(options:RenderOptions):Promise<Blob>{
  const {resolution,layers,mediaPool,checkerActive,seconds,fps,signal,onProgress}=options;
  const {width,height}=resolution;
  if(width%2||height%2)throw new Error('H.264 MP4 needs even width and height. Change the output resolution.');
  const {Output,Mp4OutputFormat,BufferTarget,CanvasSource,Quality,canEncodeVideo}=await import('mediabunny');
  const bitrate=Math.min(24000000,Math.max(2500000,Math.round(width*height*fps*.17)));
  const quality=new Quality({bitrate});
  if(!await canEncodeVideo('avc',{width,height,frameRate:fps,quality}))throw new Error('H.264 rendering is unavailable at this resolution in this browser. Try HD / 1080p or use Record.');
  checkAbort(signal);
  const renderer=new THREE.WebGLRenderer({alpha:false,antialias:!detectSoftwareWebGL(),preserveDrawingBuffer:true});
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setPixelRatio(1);renderer.setSize(width,height,false);
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x000000);
  const group=new THREE.Group();scene.add(group);
  const camera=createOutputCamera(resolution);
  const generators=buildGeneratorTextures({checker:createCheckerboardCanvas,smpte:createSMPTEBarsCanvas,target:createTargetAlignmentCanvas,cyber:createCyberPulseCanvas},1);
  const textures=new Map<string,THREE.Texture>();
  const videos: Map<string,{video:HTMLVideoElement,texture:THREE.VideoTexture,paused:boolean,time:number}> = new Map();
  const output=new Output({format:new Mp4OutputFormat(),target:new BufferTarget()});
  const videoSource=new CanvasSource(renderer.domElement,{codec:'avc',quality});
  output.addVideoTrack(videoSource,{frameRate:fps});
  try {
    const activeIds=[...new Set(layers.filter(l=>l.visible!==false&&!l.isMask&&l.mediaId).map(l=>l.mediaId as string))];
    if(!checkerActive)for(const id of activeIds){
      checkAbort(signal);const m=mediaPool[id];if(!m||m.type==='generator')continue;
      if(m.type==='image'){
        const img=new Image();img.src=m.url;await img.decode();checkAbort(signal);
        const tex=configureColorTexture(new THREE.Texture(img),1);tex.needsUpdate=true;textures.set(id,tex);
      }else{
        const video=document.createElement('video');video.muted=true;video.playsInline=true;video.preload='auto';
        await waitVideo(video,'loadeddata',signal,()=>{video.src=m.url;video.load();});
        const texture=configureColorTexture(new THREE.VideoTexture(video),1) as THREE.VideoTexture;
        videos.set(id,{video,texture,paused:Boolean(m.userPaused),time:m.element instanceof HTMLVideoElement?m.element.currentTime:0});textures.set(id,texture);
      }
    }
    rebuildCleanOutput(group,layers,layer=>{
      const m=layer.mediaId?mediaPool[layer.mediaId]:undefined;const aspect=m?.aspect||1;
      if(checkerActive)return {texture:generators.checker,aspect};
      if(!m)return {texture:null,aspect};
      return {texture:m.type==='generator'?(generators.map[(m.generatorType||'checkerboard').toLowerCase()]||generators.checker):textures.get(m.id)||null,aspect};
    });
    await output.start();
    const frames=Math.max(1,Math.round(seconds*fps));
    for(let i=0;i<frames;i++){
      checkAbort(signal);const t=i/fps;
      await Promise.all([...videos.values()].map(async item=>{
        const {video,texture}=item;
        const duration=video.duration;
        if(!Number.isFinite(duration)||duration<=0)throw new Error('Source duration is unavailable.');
        const target=item.paused?Math.max(0,Math.min(duration-.001,item.time)):t%duration;
        if(Math.abs(video.currentTime-target)>.0001)await waitVideo(video,'seeked',signal,()=>{video.currentTime=target});
        texture.needsUpdate=true;
      }));
      drawCyberPulseCanvas(generators.cyberCanvas,t);generators.map.cyber.needsUpdate=true;
      renderer.render(scene,camera);await videoSource.add(t,1/fps);
      if(i%3===0 || i===frames-1){onProgress(i+1,frames);await new Promise<void>(resolve=>setTimeout(resolve,0));}
    }
    checkAbort(signal);await output.finalize();
    if(!output.target.buffer)throw new Error('The MP4 output was empty.');
    return new Blob([output.target.buffer],{type:'video/mp4'});
  }catch(err){if(output.state!=='finalized')await output.cancel().catch(()=>{});throw err;}
  finally{
    for(const {video} of videos.values()){video.pause();video.removeAttribute('src');video.load();}
    textures.forEach(t=>t.dispose());generators.dispose();disposeObject3DGroup(group);
    renderer.dispose();renderer.forceContextLoss();
  }
}

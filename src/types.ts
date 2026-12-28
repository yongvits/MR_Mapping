export type NodeType = 'linear' | 'smooth';
export type BlendMode = 'normal' | 'additive';

export interface PointData {
  pos: [number, number, number];
  h1: [number, number, number];
  h2: [number, number, number];
  type: NodeType;
  isCorner: boolean;
}

export interface LayerData {
  id: number;
  name: string;
  isMask: boolean;
  mediaId: string | null;
  outPoints: PointData[];
  inPoints: PointData[];
  opacity?: number;
  visible?: boolean;
  locked?: boolean;
  blendMode?: BlendMode;
}

export type MediaType = 'video' | 'image' | 'generator';

export interface MediaItem {
  id: string;
  name: string;
  type: MediaType;
  url: string;
  aspect: number;
  element?: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  texture?: any;
  blob?: Blob;
  generatorType?: string;
  userPaused?: boolean;
  muted?: boolean;
}

export type AppMode = 'INPUT' | 'OUTPUT';

export interface MediaMeta {
  id: string;
  name: string;
  type: MediaType;
  aspect: number;
  generatorType?: string;
  userPaused?: boolean;
  muted?: boolean;
}

export interface OutputResolution { width: number; height: number; }

export interface ProjectData {
  outputResolution?: OutputResolution;
  version: string;
  layerCounter: number;
  activeId: number | null;
  layers: LayerData[];
  mediaPoolMeta?: Record<string, MediaMeta>;
}

export interface PlaybackState {
  id: string;
  paused: boolean;
  muted: boolean;
  currentTime: number;
}

export interface BroadcastMsg {
  type: 'sync_full_reload' | 'sync_fast' | 'playback_states' | 'request_sync';
  state?: {
    layers: LayerData[];
    outputResolution?: OutputResolution;
    checkerActive?: boolean;
    layerCounter: number;
    activeId: number | null;
  };
  states?: PlaybackState[];
}

export interface ToastMessage {
  id: number;
  text: string;
  kind: 'info' | 'success' | 'warning' | 'error';
}

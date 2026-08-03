export type NodeType = 'linear' | 'smooth';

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
}

export type AppMode = 'INPUT' | 'OUTPUT';

export interface ProjectData {
  version: string;
  layerCounter: number;
  activeId: number | null;
  layers: LayerData[];
  mediaPoolMeta?: Record<string, {
    id: string;
    name: string;
    type: MediaType;
    aspect: number;
    generatorType?: string;
  }>;
}

export interface BroadcastMsg {
  type: 'sync_full_reload' | 'sync_fast' | 'playback_states' | 'request_sync';
  state?: {
    layers: LayerData[];
    layerCounter: number;
    activeId: number | null;
  };
  states?: Array<{
    id: string;
    paused: boolean;
    muted: boolean;
    currentTime: number;
  }>;
}

import * as THREE from 'three';
import type { PointData, LayerData, AppMode } from '../types';
import { cubicBezier, pointsToNodes, getEffectiveH1, getEffectiveH2 } from './bezierMath';

function controls(points: PointData[], i: number) {
  const [a,b] = pointsToNodes([points[i], points[(i+1)%points.length]]);
  return [a.pos, a.pos.clone().add(getEffectiveH2(a,b)),b.pos.clone().add(getEffectiveH1(b,a)),b.pos] as const;
}
export function boundaryPoint(points: PointData[], i: number, t: number) {
  return cubicBezier(...controls(points,i),t);
}
/** Closest location on a straight or curved boundary segment. */
export function nearestBoundary(points: PointData[], query: THREE.Vector3) {
  let best: {point: THREE.Vector3; edge: number; t: number; distance: number} | null = null;
  for (let i=0;i<points.length;i++) {
    const c=controls(points,i);
    const straight=points[i].type!=='smooth' && points[(i+1)%points.length].type!=='smooth';
    let t=0;
    if (straight) {
      const v=c[3].clone().sub(c[0]);
      t=v.lengthSq()>1e-10?THREE.MathUtils.clamp(query.clone().sub(c[0]).dot(v)/v.lengthSq(),0,1):0;
    } else {
      let bestD=Infinity, step=0;
      for(let j=0;j<=32;j++){
        const d=cubicBezier(...c,j/32).distanceToSquared(query);
        if(d<bestD){bestD=d;step=j;}
      }
      let lo=Math.max(0,(step-1)/32), hi=Math.min(1,(step+1)/32);
      for(let j=0;j<14;j++){
        const a=lo+(hi-lo)/3, b=hi-(hi-lo)/3;
        if(cubicBezier(...c,a).distanceToSquared(query)<cubicBezier(...c,b).distanceToSquared(query))hi=b;else lo=a;
      }
      t=(lo+hi)/2;
      // Preserve exact endpoints rather than an approximate near-end result.
      if(c[0].distanceToSquared(query)<cubicBezier(...c,t).distanceToSquared(query))t=0;
      if(c[3].distanceToSquared(query)<cubicBezier(...c,t).distanceToSquared(query))t=1;
    }
    const point=cubicBezier(...c,t), distance=point.distanceTo(query);
    if(!best||distance<best.distance)best={point,edge:i,t,distance};
  }
  return best;
}
/** Snap to a nearby visible surface boundary, excluding the edited surface. */
export function nearestSurfaceSnap(layers: LayerData[], mode: AppMode, activeId:number, query: THREE.Vector3, threshold:number) {
  let vertex: THREE.Vector3|null=null, vertexDist=threshold;
  let edge: THREE.Vector3|null=null, edgeDist=threshold;
  for(const layer of layers){
    if(layer.id===activeId||layer.visible===false)continue;
    const points=mode==='OUTPUT'?layer.outPoints:layer.inPoints;
    for(const p of points){
      const v=new THREE.Vector3().fromArray(p.pos), d=v.distanceTo(query);
      if(d<vertexDist){vertex=v;vertexDist=d;}
    }
    const hit=nearestBoundary(points,query);
    if(hit&&hit.distance<edgeDist){edge=hit.point;edgeDist=hit.distance;}
  }
  // Prefer a nearby corner across the small vertex capture zone; otherwise the edge.
  if(vertex && vertexDist<=Math.min(threshold,edgeDist+threshold*0.3))return vertex;
  return edge;
}

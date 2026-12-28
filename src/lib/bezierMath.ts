import * as THREE from 'three';
import { LayerData, PointData } from '../types';

export function cubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3 = new THREE.Vector3()
): THREE.Vector3 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = mt2 * t * 3;
  const c = mt * t2 * 3;
  const d = t * t2;
  return out.set(
    a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    a * p0.y + b * p1.y + c * p2.y + d * p3.y,
    0
  );
}

export interface NodeLike {
  pos: THREE.Vector3;
  h1: THREE.Vector3;
  h2: THREE.Vector3;
  type?: 'linear' | 'smooth';
  isCorner?: boolean;
}

export function pointsToNodes(pts: PointData[]): NodeLike[] {
  return pts.map((p) => ({
    pos: new THREE.Vector3().fromArray(p.pos),
    h1: new THREE.Vector3().fromArray(p.h1),
    h2: new THREE.Vector3().fromArray(p.h2),
    type: p.type,
    isCorner: p.isCorner,
  }));
}

export function getEffectiveH2(n0: NodeLike, n1: NodeLike): THREE.Vector3 {
  if (n0.type === 'smooth' && n0.h2 && n0.h2.lengthSq() > 0.000001) {
    return n0.h2.clone();
  }
  return n1.pos.clone().sub(n0.pos).multiplyScalar(1 / 3);
}

export function getEffectiveH1(n1: NodeLike, n0: NodeLike): THREE.Vector3 {
  if (n1.type === 'smooth' && n1.h1 && n1.h1.lengthSq() > 0.000001) {
    return n1.h1.clone();
  }
  return n0.pos.clone().sub(n1.pos).multiplyScalar(1 / 3);
}

export function evalEdgeBezier(pts: NodeLike[], t: number): THREE.Vector3 {
  if (pts.length === 0) return new THREE.Vector3();
  if (pts.length === 1) return pts[0].pos.clone();
  const nSeg = pts.length - 1;
  let scaledT = Math.max(0, Math.min(1, t)) * nSeg;
  let i = Math.floor(scaledT);
  if (i >= nSeg) {
    i = nSeg - 1;
    scaledT = nSeg;
  }
  const localT = scaledT - i;

  const n0 = pts[i];
  const n1 = pts[i + 1];
  const p0 = n0.pos;
  const p1 = new THREE.Vector3().addVectors(n0.pos, getEffectiveH2(n0, n1));
  const p2 = new THREE.Vector3().addVectors(n1.pos, getEffectiveH1(n1, n0));
  const p3 = n1.pos;

  return cubicBezier(p0, p1, p2, p3, localT);
}

export interface Edges<T extends NodeLike = NodeLike> {
  T: T[];
  R: T[];
  B: T[];
  L: T[];
}

export function evalCoons<T extends NodeLike>(edges: Edges<T>, u: number, v: number): THREE.Vector3 {
  const cTL = edges.T[0].pos;
  const cTR = edges.T[edges.T.length - 1].pos;
  const cBR = edges.B[0].pos;
  const cBL = edges.B[edges.B.length - 1].pos;

  const ptTop = evalEdgeBezier(edges.T, u);
  const ptBot = evalEdgeBezier(edges.B, 1 - u);
  const ptLft = evalEdgeBezier(edges.L, v);
  const ptRgt = evalEdgeBezier(edges.R, 1 - v);

  const x =
    (1 - v) * ptBot.x +
    v * ptTop.x +
    (1 - u) * ptLft.x +
    u * ptRgt.x -
    ((1 - u) * (1 - v) * cBL.x +
      u * (1 - v) * cBR.x +
      (1 - u) * v * cTL.x +
      u * v * cTR.x);

  const y =
    (1 - v) * ptBot.y +
    v * ptTop.y +
    (1 - u) * ptLft.y +
    u * ptRgt.y -
    ((1 - u) * (1 - v) * cBL.y +
      u * (1 - v) * cBR.y +
      (1 - u) * v * cTL.y +
      u * v * cTR.y);

  return new THREE.Vector3(x, y, 0);
}

export function getClosestPointOnSegment(p: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3): THREE.Vector3 {
  const line = new THREE.Line3(v, w);
  const closest = new THREE.Vector3();
  line.closestPointToPoint(p, true, closest);
  return closest;
}

export function getEdges<T extends NodeLike>(pts: T[]): Edges<T> {
  if (pts.length === 0) {
    const z = { pos: new THREE.Vector3(), h1: new THREE.Vector3(), h2: new THREE.Vector3() } as T;
    return { T: [z, z], R: [z, z], B: [z, z], L: [z, z] };
  }

  // Special safe handling for triangles (3 points): collapse one edge gracefully
  if (pts.length === 3) {
    return {
      T: [pts[0], pts[1]],
      R: [pts[1], pts[2]],
      B: [pts[2], pts[2]],
      L: [pts[2], pts[0]],
    };
  }

  const corners: number[] = [];
  pts.forEach((p, i) => {
    if (p.isCorner) corners.push(i);
  });

  const getSlice = (start: number, end: number): T[] => {
    if (start < end) return pts.slice(start, end + 1);
    return [...pts.slice(start), ...pts.slice(0, end + 1)];
  };

  if (corners.length < 4) {
    const n = pts.length;
    const c0 = 0;
    const c1 = Math.max(1, Math.floor(n / 4));
    const c2 = Math.max(c1 + 1, Math.floor(n / 2));
    const c3 = Math.max(c2 + 1, Math.floor((n * 3) / 4));
    if (c3 >= n) {
      return {
        T: [pts[0], pts[1 % n]],
        R: [pts[1 % n], pts[2 % n]],
        B: [pts[2 % n], pts[3 % n]],
        L: [pts[3 % n], pts[0]],
      };
    }
    return {
      T: getSlice(c0, c1),
      R: getSlice(c1, c2),
      B: getSlice(c2, c3),
      L: getSlice(c3, c0),
    };
  }

  return {
    T: getSlice(corners[0], corners[1]),
    R: getSlice(corners[1], corners[2]),
    B: getSlice(corners[2], corners[3]),
    L: getSlice(corners[3], corners[0]),
  };
}

/**
 * Compute world dimensions for the source media plane in INPUT mode
 * so INPUT crop points map accurately to OUTPUT UVs.
 */
export function getInputFrameSize(aspect: number): { width: number; height: number } {
  const safeAspect = aspect && isFinite(aspect) && aspect > 0.05 ? aspect : 1.0;
  const base = 12;
  return {
    width: base,
    height: base / safeAspect,
  };
}

/**
 * Populate a PlaneGeometry with Coons patch vertices and optional INPUT-cropped UVs.
 */
export function buildCoonsGeometry(
  layer: LayerData,
  mode: 'INPUT' | 'OUTPUT',
  mediaAspect: number,
  segments = 24
): { geometry: THREE.PlaneGeometry; outEdges: Edges<NodeLike> } {
  const geo = new THREE.PlaneGeometry(1, 1, segments, segments);
  const activePts = mode === 'OUTPUT' ? layer.outPoints : layer.inPoints;
  const activeNodes = pointsToNodes(activePts);
  const activeEdges = getEdges(activeNodes);

  const inNodes = pointsToNodes(layer.inPoints);
  const inEdges = getEdges(inNodes);
  const frame = getInputFrameSize(mediaAspect);

  const posAttr = geo.attributes.position;
  const uvAttr = geo.attributes.uv;
  const wVerts = segments + 1;

  for (let i = 0; i < posAttr.count; i++) {
    const ix = i % wVerts;
    const iy = Math.floor(i / wVerts);
    const u = ix / segments;
    const v = 1 - iy / segments;

    const pos = evalCoons(activeEdges, u, v);
    posAttr.setXYZ(i, pos.x, pos.y, 0);

    if (!layer.isMask) {
      // Sample UV from input crop polygon normalized to the source media frame
      const inPos = evalCoons(inEdges, u, v);
      const cropU = (inPos.x + frame.width / 2) / frame.width;
      const cropV = (inPos.y + frame.height / 2) / frame.height;
      uvAttr.setXY(i, cropU, cropV);
    }
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  geo.computeBoundingSphere();

  return { geometry: geo, outEdges: activeEdges };
}

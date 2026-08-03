import * as THREE from 'three';
import { PointData, LayerData } from '../types';

export function cubicBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number
): THREE.Vector3 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = mt2 * t * 3;
  const c = mt * t2 * 3;
  const d = t * t2;
  return new THREE.Vector3(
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
  let scaledT = t * nSeg;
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
  const corners: number[] = [];
  pts.forEach((p, i) => {
    if (p.isCorner) corners.push(i);
  });

  const getSlice = (start: number, end: number): T[] => {
    return start < end
      ? pts.slice(start, end + 1)
      : [...pts.slice(start), pts[0]];
  };

  if (corners.length < 4) {
    // Fallback if somehow corners aren't 4
    const fourth = Math.floor(pts.length / 4);
    return {
      T: pts.slice(0, fourth + 1),
      R: pts.slice(fourth, fourth * 2 + 1),
      B: pts.slice(fourth * 2, fourth * 3 + 1),
      L: [...pts.slice(fourth * 3), pts[0]],
    };
  }

  return {
    T: getSlice(corners[0], corners[1]),
    R: getSlice(corners[1], corners[2]),
    B: getSlice(corners[2], corners[3]),
    L: getSlice(corners[3], corners[0]),
  };
}

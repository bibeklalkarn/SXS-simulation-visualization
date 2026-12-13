import * as THREE from "three";

/** z-up latitude/longitude unit sphere with explicit (theta, phi) per vertex (poles keep one vertex per longitude, so phi is never undefined). */
export function waveSphereGeometry(nTheta: number, nPhi: number) {
  const nv = (nTheta + 1) * (nPhi + 1);
  const pos = new Float32Array(nv * 3), phis = new Float32Array(nv), thetas = new Float32Array(nv);
  let k = 0;
  for (let i = 0; i <= nTheta; i++) {
    const th = (i / nTheta) * Math.PI;
    for (let j = 0; j <= nPhi; j++, k++) {
      const ph = (j / nPhi) * 2 * Math.PI;
      pos.set([Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)], 3 * k);
      phis[k] = ph; thetas[k] = th;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < nTheta; i++) for (let j = 0; j < nPhi; j++) {
    const a = i * (nPhi + 1) + j, b = a + nPhi + 1;
    if (i > 0) idx.push(a, b, a + 1);
    if (i < nTheta - 1) idx.push(a + 1, b, b + 1);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aPhi", new THREE.BufferAttribute(phis, 1));
  g.setIndex(idx);
  return { geometry: g, thetas };
}

/** Radii of the concentric shells (M). */
export const shellRadii = (count: number, r0 = 12, r1 = 112) =>
  Float32Array.from({ length: count }, (_, k) => (count === 1 ? r0 : r0 + (k * (r1 - r0)) / (count - 1)));

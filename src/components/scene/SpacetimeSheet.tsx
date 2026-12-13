"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore } from "@/store/useViewStore";
import { liveSample as s } from "@/lib/liveSample";
import type { Sim } from "@/lib/sxsLoader";
import { modeUniforms, packSheetTextures } from "@/lib/gwSheet";
import { gwSheetFrag, gwSheetVert } from "./shaders/gwSheet";

const RADIUS = 120;
const INNER = 10; // near-zone mask radius (M): the 1/r radiative field is not valid inside

export function makeMaterial(sim: Sim) {
  const tex = packSheetTextures(sim).map(({ data, width, rows }) => {
    const t = new THREE.DataTexture(data, width, rows, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; // manual lerp in GLSL (no OES_texture_float_linear)
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  });
  const modes = modeUniforms(sim).map((m) => new THREE.Vector4(...m));
  const mat = new THREE.ShaderMaterial({
    vertexShader: gwSheetVert,
    fragmentShader: gwSheetFrag,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTex0: { value: tex[0] }, uTex1: { value: tex[1] }, uTex2: { value: tex[2] }, uTex3: { value: tex[3] },
      uMode: { value: modes },
      uTime: { value: 0 }, uT0: { value: sim.t0 }, uDt: { value: sim.dt }, uN: { value: sim.n },
      uAmp: { value: 90 }, uSpeed: { value: 1 }, uInner: { value: INNER }, uWell: { value: 1.6 }, uRamp: { value: 60 },
      uPol: { value: 0 }, uBH: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uOpacity: { value: 0.9 }, uRadius: { value: RADIUS }, uSpacing: { value: 4 }, uTint: { value: 1.2 },
    },
  });
  return { mat, tex };
}

function updateSheet(mat: THREE.ShaderMaterial, mesh: THREE.Mesh | null) {
  const v = useViewStore.getState();
  const u = mat.uniforms;
  u.uTime.value = s.t;
  u.uAmp.value = v.amp;
  u.uSpeed.value = v.speed;
  u.uWell.value = v.well;
  u.uOpacity.value = v.opacity;
  u.uPol.value = v.pol;
  const bh = u.uBH.value as THREE.Vector4[];
  for (let k = 0; k < 3; k++) bh[k].set(s.pos[3 * k], s.pos[3 * k + 1], 2 * s.mass[k], s.fade[k]);
  if (mesh) mesh.visible = v.sheet;
}

export function SpacetimeSheet() {
  const sim = useSimStore((st) => st.sim);
  const built = useMemo(() => (sim ? makeMaterial(sim) : null), [sim]);
  const lowPower = useViewStore((st) => st.lowPower);
  // low-power tier: ~4x fewer vertices
  const geometry = useMemo(() => (lowPower ? new THREE.RingGeometry(0.01, RADIUS, 192, 90) : new THREE.RingGeometry(0.01, RADIUS, 384, 180)), [lowPower]);

  useEffect(() => () => { built?.tex.forEach((t) => t.dispose()); built?.mat.dispose(); }, [built]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const meshRef = useRef<THREE.Mesh>(null);
  useFrame(() => { if (built) updateSheet(built.mat, meshRef.current); });

  if (!built) return null;
  return <mesh ref={meshRef} geometry={geometry} material={built.mat} frustumCulled={false} />;
}

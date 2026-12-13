"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore, type VolMode } from "@/store/useViewStore";
import { liveSample as s } from "@/lib/liveSample";
import type { Sim } from "@/lib/sxsLoader";
import { modeUniforms, packAngular, packSheetTextures } from "@/lib/gwSheet";
import { shellRadii, waveSphereGeometry } from "@/lib/waveSphere";
import { gwVolumeFrag, gwVolumeVert } from "./shaders/gwVolume";

const RADIUS = 120;
const INNER = 10;
export const LOBE_RADIUS = 14;

export function makeVolumeMaterial(sim: Sim, lobe: boolean) {
  const tex = packSheetTextures(sim).map(({ data, width, rows }) => {
    const t = new THREE.DataTexture(data, width, rows, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; // manual lerp in GLSL
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  });
  const modes = modeUniforms(sim).map((m) => new THREE.Vector4(...m));
  const mat = new THREE.ShaderMaterial({
    vertexShader: gwVolumeVert,
    fragmentShader: gwVolumeFrag,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: lobe,
    blending: lobe ? THREE.NormalBlending : THREE.AdditiveBlending,
    uniforms: {
      uTex0: { value: tex[0] }, uTex1: { value: tex[1] }, uTex2: { value: tex[2] }, uTex3: { value: tex[3] },
      uMode: { value: modes },
      uTime: { value: 0 }, uT0: { value: sim.t0 }, uDt: { value: sim.dt }, uN: { value: sim.n },
      uAmp: { value: 90 }, uSpeed: { value: 1 }, uInner: { value: INNER }, uRamp: { value: 60 },
      uPol: { value: 0 }, uLobe: { value: lobe ? 1 : 0 }, uLobeGain: { value: 2.8 },
      uOpacity: { value: 0.6 }, uRadius: { value: RADIUS }, uTint: { value: 1.4 },
    },
  });
  return { mat, tex };
}

/** Sphere geometry for a simulation: per-vertex {}_{-2}Y_lm factors for its stored modes, instanced over the shell radii. */
export function makeVolumeGeometry(sim: Sim, radii: Float32Array, nTheta: number, nPhi: number) {
  const { geometry, thetas } = waveSphereGeometry(nTheta, nPhi);
  packAngular(sim, thetas).forEach((a, k) => geometry.setAttribute(`aAng${k}`, new THREE.BufferAttribute(a, 4)));
  geometry.setAttribute("aShell", new THREE.InstancedBufferAttribute(radii, 1));
  geometry.instanceCount = radii.length;
  return geometry;
}

function updateVolume(mat: THREE.ShaderMaterial) {
  const v = useViewStore.getState();
  const u = mat.uniforms;
  u.uTime.value = s.t;
  u.uAmp.value = v.amp;
  u.uSpeed.value = v.speed;
  u.uOpacity.value = v.volOpacity;
  u.uPol.value = v.pol;
}

export function WaveVolume() {
  const sim = useSimStore((st) => st.sim);
  const mode: VolMode = useViewStore((st) => st.vol);
  const lowPower = useViewStore((st) => st.lowPower);

  const built = useMemo(() => {
    if (!sim || mode === "off") return null;
    const lobe = mode === "lobes";
    const radii = lobe ? Float32Array.of(LOBE_RADIUS) : shellRadii(lowPower ? 14 : 28);
    const geometry = lobe ? makeVolumeGeometry(sim, radii, lowPower ? 48 : 96, lowPower ? 96 : 192)
      : makeVolumeGeometry(sim, radii, lowPower ? 32 : 64, lowPower ? 64 : 128);
    return { geometry, ...makeVolumeMaterial(sim, lobe) };
  }, [sim, mode, lowPower]);

  useEffect(() => () => { built?.geometry.dispose(); built?.tex.forEach((t) => t.dispose()); built?.mat.dispose(); }, [built]);
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => { if (built) updateVolume(built.mat); });
  if (!built) return null;
  return <mesh ref={ref} geometry={built.geometry} material={built.mat} frustumCulled={false} />;
}

"use client";
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { packAngular, sheetWave, volumeWave } from "@/lib/gwSheet";
import { makeMaterial } from "./SpacetimeSheet";
import { gwSheetFrag, gwSheetVert } from "./shaders/gwSheet";
import { gwVolumeFrag, gwVolumeVert } from "./shaders/gwVolume";
import { makeVolumeMaterial } from "./WaveVolume";

export interface ProbeResult { gpu: number[]; cpu: number[]; t0: number; tPeak: number }
declare global { interface Window {
  __probeSheet?: (pts: [number, number][], t: number, pol: 0 | 1 | 2) => ProbeResult;
  /** dirs are (theta, phi) pairs; r is the shell radius. */
  __probeVolume?: (dirs: [number, number][], r: number, t: number, pol: 0 | 1 | 2) => ProbeResult;
} }

/**
 * Test hook (only with `?probe=1`): runs the real sheet vertex shader once per sample point into a float
 * render target and returns the GPU wave height next to the CPU reference (`sheetWave`) for the same points.
 */
export function SheetProbe() {
  const gl = useThree((st) => st.gl);
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("probe")) return;
    window.__probeSheet = (pts, t, pol) => {
      const sim = useSimStore.getState().sim;
      if (!sim) throw new Error("no simulation loaded");
      const { mat, tex } = makeMaterial(sim);
      const u = mat.uniforms;
      u.uTime.value = t; u.uPol.value = pol; u.uAmp.value = 1; u.uSpeed.value = 1;
      const n = pts.length;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pts.flatMap(([x, y]) => [x, y, 0]), 3));
      geo.setAttribute("aSlot", new THREE.Float32BufferAttribute(pts.map((_, i) => ((i + 0.5) / n) * 2 - 1), 1));
      const probe = new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: gwSheetVert
          .replace("void main(){", "attribute float aSlot;\nvoid main(){")
          .replace(/gl_Position = [^;]+;/, "gl_Position = vec4(aSlot, 0.0, 0.0, 1.0); gl_PointSize = 1.0;"),
        fragmentShader: gwSheetFrag.replace(/void main\(\)\{[\s\S]*\}\s*$/, "void main(){ gl_FragColor = vec4(vWave, 0.0, 0.0, 1.0); }"),
        blending: THREE.NoBlending, depthTest: false, depthWrite: false,
      });
      const rt = new THREE.WebGLRenderTarget(n, 1, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const scene = new THREE.Scene();
      scene.add(new THREE.Points(geo, probe));
      const prevTarget = gl.getRenderTarget(), prevClear = gl.getClearColor(new THREE.Color()), prevAlpha = gl.getClearAlpha();
      gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.clear();
      gl.render(scene, new THREE.Camera());
      const px = new Float32Array(n * 4);
      gl.readRenderTargetPixels(rt, 0, 0, n, 1, px);
      gl.setRenderTarget(prevTarget); gl.setClearColor(prevClear, prevAlpha);
      const cpu = pts.map(([x, y]) => sheetWave(sim, t, x, y, { amp: 1, speed: 1, pol, inner: u.uInner.value as number }));
      rt.dispose(); geo.dispose(); probe.dispose(); mat.dispose(); tex.forEach((x) => x.dispose());
      return { gpu: Array.from({ length: n }, (_, i) => px[4 * i]), cpu, t0: sim.t0, tPeak: sim.meta.tPeak };
    };
    window.__probeVolume = (dirs, r, t, pol) => {
      const sim = useSimStore.getState().sim;
      if (!sim) throw new Error("no simulation loaded");
      const { mat, tex } = makeVolumeMaterial(sim, false);
      const u = mat.uniforms;
      u.uTime.value = t; u.uPol.value = pol; u.uAmp.value = 1; u.uSpeed.value = 1;
      const n = dirs.length;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(dirs.flatMap(([th, ph]) => [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)]), 3));
      geo.setAttribute("aPhi", new THREE.Float32BufferAttribute(dirs.map(([, ph]) => ph), 1));
      geo.setAttribute("aShell", new THREE.Float32BufferAttribute(dirs.map(() => r), 1));
      geo.setAttribute("aSlot", new THREE.Float32BufferAttribute(dirs.map((_, i) => ((i + 0.5) / n) * 2 - 1), 1));
      packAngular(sim, dirs.map(([th]) => th)).forEach((a, k) => geo.setAttribute(`aAng${k}`, new THREE.BufferAttribute(a, 4)));
      const probe = new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader: gwVolumeVert
          .replace("void main(){", "attribute float aSlot;\nvoid main(){")
          .replace(/gl_Position = [^;]+;/, "gl_Position = vec4(aSlot, 0.0, 0.0, 1.0); gl_PointSize = 1.0;"),
        fragmentShader: gwVolumeFrag.replace(/void main\(\)\{[\s\S]*\}\s*$/, "void main(){ gl_FragColor = vec4(vWave, 0.0, 0.0, 1.0); }"),
        blending: THREE.NoBlending, depthTest: false, depthWrite: false,
      });
      const rt = new THREE.WebGLRenderTarget(n, 1, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const scene = new THREE.Scene();
      scene.add(new THREE.Points(geo, probe));
      const prevTarget = gl.getRenderTarget(), prevClear = gl.getClearColor(new THREE.Color()), prevAlpha = gl.getClearAlpha();
      gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.clear();
      gl.render(scene, new THREE.Camera());
      const px = new Float32Array(n * 4);
      gl.readRenderTargetPixels(rt, 0, 0, n, 1, px);
      gl.setRenderTarget(prevTarget); gl.setClearColor(prevClear, prevAlpha);
      const cpu = dirs.map(([th, ph]) => volumeWave(sim, t, r, th, ph, { amp: 1, speed: 1, pol, inner: u.uInner.value as number }));
      rt.dispose(); geo.dispose(); probe.dispose(); mat.dispose(); tex.forEach((x) => x.dispose());
      return { gpu: Array.from({ length: n }, (_, i) => px[4 * i]), cpu, t0: sim.t0, tPeak: sim.meta.tPeak };
    };
    return () => { delete window.__probeSheet; delete window.__probeVolume; };
  }, [gl]);
  return null;
}

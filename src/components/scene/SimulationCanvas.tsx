"use client";
import { useEffect, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import type * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { useViewStore } from "@/store/useViewStore";
import { SimDriver } from "./SimDriver";
import { BlackHolePair } from "./BlackHolePair";
import { OrbitalTrails } from "./OrbitalTrails";
import { SpacetimeSheet } from "./SpacetimeSheet";
import { liveSample } from "@/lib/liveSample";
import { sampleAt, createSample } from "@/lib/sxsLoader";
import { captureApi } from "@/lib/capture";
import type { CamMode } from "@/lib/urlState";

type Controls = { target: THREE.Vector3; update: () => void } | null;

function applyPose(camera: THREE.Camera, controls: Controls, cam: CamMode) {
  const d = Math.max(camera.position.length(), 12);
  if (cam === "top") camera.position.set(0, -0.002 * d, d);     // nearly straight down; avoids the pole singularity
  else if (cam === "edge") camera.position.set(0, -d, 0.02 * d); // in the orbital plane
  if (controls) { controls.target.set(0, 0, 0); controls.update(); }
}

/** Rotates the camera about z by the change in the A→B line angle, so the binary stays fixed on screen. */
function followRotation(camera: THREE.Camera, last: { a: number | null }) {
  if (liveSample.merged) return;
  const a = Math.atan2(liveSample.pos[1] - liveSample.pos[4], liveSample.pos[0] - liveSample.pos[3]);
  if (last.a !== null) {
    let da = a - last.a;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const c = Math.cos(da), s = Math.sin(da), { x, y } = camera.position;
    camera.position.x = x * c - y * s;
    camera.position.y = x * s + y * c;
  }
  last.a = a;
}

/** Frames the camera on load, applies camera modes, and follows the binary in co-rotating mode. */
function CameraRig() {
  const camera = useThree((st) => st.camera);
  const controls = useThree((st) => st.controls) as unknown as Controls;
  const sim = useSimStore((st) => st.sim);
  const cam = useViewStore((st) => st.cam);
  const last = useRef<{ a: number | null }>({ a: null });

  useEffect(() => {
    if (!sim) return;
    const s0 = sampleAt(sim, sim.t0, createSample());
    const d = Math.max(30, s0.sep * 2.4);
    camera.position.set(0, -d, d * 0.55);
    camera.lookAt(0, 0, 0);
    sampleAt(sim, sim.t0, liveSample);
    last.current.a = null;
    applyPose(camera, controls, useViewStore.getState().cam);
  }, [sim, camera, controls]);

  useEffect(() => {
    last.current.a = null;
    applyPose(camera, controls, cam);
  }, [cam, camera, controls]);

  useFrame(() => { if (cam === "co") followRotation(camera, last.current); });
  return null;
}

/** Registers PNG / stream capture for the toolbar. */
function CaptureBridge() {
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  const camera = useThree((st) => st.camera);
  useEffect(() => {
    captureApi.png = () => {
      gl.render(scene, camera); // draw right before reading: no need for preserveDrawingBuffer
      return new Promise((res) => gl.domElement.toBlob(res, "image/png"));
    };
    captureApi.stream = () => gl.domElement.captureStream(60);
    return () => { captureApi.png = null; captureApi.stream = null; };
  }, [gl, scene, camera]);
  return null;
}

export function SimulationCanvas() {
  const lowPower = useViewStore((s) => s.lowPower);
  return (
    <Canvas
      camera={{ position: [0, -40, 25], up: [0, 0, 1], fov: 45, near: 0.1, far: 3000 }}
      dpr={lowPower ? [1, 1.25] : [1, 2]}
      gl={{ antialias: !lowPower }}
    >
      <color attach="background" args={["#02030a"]} />
      <Stars radius={600} depth={100} count={lowPower ? 1500 : 4000} factor={6} fade speed={0} />
      <SimDriver />
      <CameraRig />
      <CaptureBridge />
      <SpacetimeSheet />
      <BlackHolePair />
      <OrbitalTrails />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={4} maxDistance={400} />
    </Canvas>
  );
}

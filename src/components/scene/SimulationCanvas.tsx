"use client";
import { useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import { useSimStore } from "@/store/useSimStore";
import { SimDriver } from "./SimDriver";
import { BlackHolePair } from "./BlackHolePair";
import { OrbitalTrails } from "./OrbitalTrails";
import { liveSample } from "@/lib/liveSample";
import { sampleAt, createSample } from "@/lib/sxsLoader";

/** Re-frames the camera when a new simulation loads. */
function CameraRig() {
  const camera = useThree((st) => st.camera);
  const sim = useSimStore((st) => st.sim);
  useEffect(() => {
    if (!sim) return;
    const s0 = sampleAt(sim, sim.t0, createSample());
    const d = Math.max(30, s0.sep * 2.4);
    camera.position.set(0, -d, d * 0.55);
    camera.lookAt(0, 0, 0);
    sampleAt(sim, sim.t0, liveSample);
  }, [sim, camera]);
  return null;
}

export function SimulationCanvas() {
  return (
    <Canvas
      camera={{ position: [0, -40, 25], up: [0, 0, 1], fov: 45, near: 0.1, far: 3000 }}
      dpr={[1, 2]}
      gl={{ antialias: true }}
    >
      <color attach="background" args={["#02030a"]} />
      <Stars radius={600} depth={100} count={4000} factor={6} fade speed={0} />
      <gridHelper args={[120, 60, "#1c2a44", "#101a2e"]} rotation={[Math.PI / 2, 0, 0]} />
      <SimDriver />
      <CameraRig />
      <BlackHolePair />
      <OrbitalTrails />
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={4} maxDistance={400} />
    </Canvas>
  );
}

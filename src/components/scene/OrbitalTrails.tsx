"use client";
import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { liveSample as s } from "@/lib/liveSample";
import type { Sim } from "@/lib/sxsLoader";

const K = 400;        // vertices per trail
const STEP = 1;       // samples between vertices (1 sample = dt)
const COLORS = ["#4dd0ff", "#ffb347", "#ffe9a8"] as const;

function makeLine(k: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(K * 3), 3));
  const col = new Float32Array(K * 3);
  const c = new THREE.Color(COLORS[k]);
  for (let i = 0; i < K; i++) {
    const w = Math.pow(1 - i / (K - 1), 2); // newest brightest
    col.set([c.r * w, c.g * w, c.b * w], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const l = new THREE.Line(
    g,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  l.frustumCulled = false;
  return l;
}

function updateTrail(sim: Sim, k: number, line: THREE.Line) {
  const lo = k < 2 ? 0 : sim.cLo;
  const hi = k < 2 ? sim.abHi : sim.n - 1;
  if (hi < lo || s.fade[k] < 0.01) { line.visible = false; return; }
  line.visible = true;
  const f = Math.min(Math.max((s.t - sim.t0) / sim.dt, lo), hi);
  const base = Math.floor(f);
  const p = line.geometry.attributes.position as THREE.BufferAttribute;
  const arr = p.array as Float32Array;
  arr[0] = s.pos[3 * k]; arr[1] = s.pos[3 * k + 1]; arr[2] = s.pos[3 * k + 2];
  for (let i = 1; i < K; i++) {
    const idx = Math.max(base - (i - 1) * STEP, lo);
    arr[3 * i] = sim.pos[k][0][idx]; arr[3 * i + 1] = sim.pos[k][1][idx]; arr[3 * i + 2] = sim.pos[k][2][idx];
  }
  p.needsUpdate = true;
}

function Trail({ k }: { k: number }) {
  const sim = useSimStore((st) => st.sim);
  const line = useMemo(() => makeLine(k), [k]);

  useFrame(() => {
    if (sim) updateTrail(sim, k, line);
  });
  return <primitive object={line} />;
}

export function OrbitalTrails() {
  return <>{([0, 1, 2] as const).map((k) => <Trail key={k} k={k} />)}</>;
}

"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useSimStore } from "@/store/useSimStore";
import { liveSample as s } from "@/lib/liveSample";
import type { Sim } from "@/lib/sxsLoader";

const COLORS = ["#4dd0ff", "#ffb347", "#ffe9a8"] as const;

const vert = /* glsl */ `
varying vec3 vN; varying vec3 vV;
void main(){
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const frag = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity;
varying vec3 vN; varying vec3 vV;
void main(){
  float f = 1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float rim = pow(f, 3.0);
  float halo = pow(f, 8.0) * 1.5;
  gl_FragColor = vec4(uColor * (rim + halo), uOpacity);
}`;

function updateHorizons(
  sim: Sim,
  meshes: (THREE.Mesh | null)[],
  mats: THREE.ShaderMaterial[],
  arrows: THREE.ArrowHelper[],
  tmp: THREE.Vector3,
) {
  const tCH = sim.meta.tCommonHorizon;
  for (let k = 0; k < 3; k++) {
    const m = meshes[k];
    if (!m) continue;
    const fade = s.fade[k];
    const visible = fade > 0.01;
    m.visible = visible;
    arrows[k].visible = visible;
    if (!visible) continue;
    let r = 2 * s.mass[k];
    if (k === 2 && s.t > tCH) r *= 1 + 0.05 * Math.exp(-(s.t - tCH) / 25) * Math.cos(0.6 * (s.t - tCH));
    m.position.set(s.pos[3 * k], s.pos[3 * k + 1], s.pos[3 * k + 2]);
    m.scale.setScalar(r * (0.6 + 0.4 * fade));
    mats[k].uniforms.uOpacity.value = fade;
    // spin arrow along chi, length proportional to |chi|
    tmp.set(s.chi[3 * k], s.chi[3 * k + 1], s.chi[3 * k + 2]);
    const mag = tmp.length();
    if (mag < 1e-3) { arrows[k].visible = false; continue; }
    arrows[k].position.copy(m.position);
    arrows[k].setDirection(tmp.divideScalar(mag));
    arrows[k].setLength(r + 0.5 + 2.5 * mag, 0.7, 0.4);
  }
}

export function BlackHolePair() {
  const meshes = useRef<(THREE.Mesh | null)[]>([null, null, null]);
  const sim = useSimStore((st) => st.sim);

  const mats = useMemo(
    () =>
      COLORS.map(
        (c) =>
          new THREE.ShaderMaterial({
            vertexShader: vert,
            fragmentShader: frag,
            transparent: true,
            uniforms: { uColor: { value: new THREE.Color(c) }, uOpacity: { value: 1 } },
          }),
      ),
    [],
  );
  const arrows = useMemo(
    () =>
      COLORS.map((c) => {
        const a = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(), 1, c, 0.5, 0.3);
        a.visible = false;
        return a;
      }),
    [],
  );
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    if (sim) updateHorizons(sim, meshes.current, mats, arrows, tmp);
  });

  return (
    <group>
      {[0, 1, 2].map((k) => (
        <mesh key={k} ref={(el) => { meshes.current[k] = el; }} material={mats[k]} visible={false} renderOrder={1}>
          <sphereGeometry args={[1, 48, 32]} />
        </mesh>
      ))}
      {arrows.map((a, k) => <primitive key={k} object={a} />)}
    </group>
  );
}

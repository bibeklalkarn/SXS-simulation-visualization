/**
 * GLSL for the 3D gravitational-wave field. Every vertex sits on a sphere of radius aShell in direction (theta, aPhi);
 * its strain is  h(t - r/c, theta, phi) = sum_lm h_lm(t_ret) * {}_{-2}Y_lm(theta, phi)  from the same mode textures the
 * equatorial sheet uses. The theta-dependent factors {}_{-2}Y_lm / e^{i m phi} arrive as per-vertex attributes
 * (aAng0..3, see packAngular); e^{i m phi} is evaluated here. Mirrors volumeWave() in src/lib/gwSheet.ts.
 */
export const gwVolumeVert = /* glsl */ `
#define W 4096
uniform sampler2D uTex0; uniform sampler2D uTex1; uniform sampler2D uTex2; uniform sampler2D uTex3;
uniform vec4 uMode[8];     // .x = m
uniform float uTime, uT0, uDt, uN;
uniform float uAmp, uSpeed, uInner, uRamp;
uniform float uLobe;       // 0: concentric shells coloured by strain, 1: one sphere displaced by the strain
uniform float uLobeGain;
uniform int uPol;          // 0: h+, 1: hx, 2: |h|
attribute vec4 aAng0; attribute vec4 aAng1; attribute vec4 aAng2; attribute vec4 aAng3; // (Ap, An) of slots (2k, 2k+1)
attribute float aPhi;
attribute float aShell;
varying float vWave;
varying vec3 vWorld;
varying float vR;

vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 eim(float m, float phi){ float a = m*phi; return vec2(cos(a), sin(a)); }
// A_pos * h e^{i m phi} + A_neg * conj(h) e^{-i m phi}
vec2 term(vec2 h, float m, float phi, float ap, float an){
  return cmul(h, eim(m, phi)) * ap + cmul(vec2(h.x, -h.y), eim(-m, phi)) * an;
}
ivec2 texel(int i){ return ivec2(i % W, i / W); }

void main(){
  float r = aShell;
  float tRet = uTime - r / uSpeed;
  float f = clamp((tRet - uT0) / uDt, 0.0, uN - 2.0);
  int i0 = int(floor(f));
  float u = f - float(i0);

  vec2 h = vec2(0.0);
  vec4 a, b;
  a = texelFetch(uTex0, texel(i0), 0); b = texelFetch(uTex0, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[0].x, aPhi, aAng0.x, aAng0.y) + term(a.zw, uMode[1].x, aPhi, aAng0.z, aAng0.w);
  a = texelFetch(uTex1, texel(i0), 0); b = texelFetch(uTex1, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[2].x, aPhi, aAng1.x, aAng1.y) + term(a.zw, uMode[3].x, aPhi, aAng1.z, aAng1.w);
  a = texelFetch(uTex2, texel(i0), 0); b = texelFetch(uTex2, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[4].x, aPhi, aAng2.x, aAng2.y) + term(a.zw, uMode[5].x, aPhi, aAng2.z, aAng2.w);
  a = texelFetch(uTex3, texel(i0), 0); b = texelFetch(uTex3, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[6].x, aPhi, aAng3.x, aAng3.y) + term(a.zw, uMode[7].x, aPhi, aAng3.z, aAng3.w);

  float hp = h.x, hx = -h.y;       // h = h+ - i hx
  float val = uPol == 0 ? hp : (uPol == 1 ? hx : length(h));
  float ramp = smoothstep(uT0, uT0 + uRamp, tRet);
  float radial = smoothstep(uInner * 0.5, uInner * 1.5, r) / max(r, uInner);
  float wave = uAmp * val * ramp * radial;   // same convention as the sheet (physical 1/r fall-off)

  // lobes: r*h is the radiative quantity, so it is what bends the sphere
  float rh = val * ramp;
  float rad = uLobe > 0.5 ? r * max(0.15, 1.0 + uLobeGain * (uAmp / 90.0) * rh) : r;
  vec3 dir = position;               // unit direction
  vWave = uLobe > 0.5 ? (uAmp / 90.0) * rh * 3.0 : wave;
  vR = r;
  vWorld = dir * rad;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.0);
}`;

export const gwVolumeFrag = /* glsl */ `
uniform float uOpacity, uRadius, uTint, uLobe;
uniform int uPol;
varying float vWave;
varying vec3 vWorld;
varying float vR;

void main(){
  float tint = smoothstep(0.0, 1.0, abs(vWave) * uTint);
  vec3 pos = vec3(0.15, 0.92, 1.0);
  vec3 neg = vec3(1.0, 0.28, 0.72);
  vec3 amb = vec3(1.0, 0.75, 0.3);
  vec3 sc = uPol == 2 ? amb : (vWave >= 0.0 ? pos : neg);
  if (uLobe > 0.5) {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float lit = 0.45 + 0.55 * abs(dot(n, normalize(vec3(0.3, -0.4, 0.85))));
    vec3 col = mix(vec3(0.16, 0.34, 0.62), sc, tint);
    gl_FragColor = vec4(col * lit, 0.55 * uOpacity + 0.3 * tint);
  } else {
    float fade = 1.0 - smoothstep(0.6 * uRadius, uRadius, vR);
    float camFade = smoothstep(3.0, 20.0, distance(vWorld, cameraPosition)); // no white-out around the viewer
    gl_FragColor = vec4(sc, tint * 0.15 * uOpacity * fade * camFade);
  }
}`;

/** GLSL for the xy-plane GW sheet. Mirrors src/lib/gwSheet.ts (the CPU reference). */

export const gwSheetVert = /* glsl */ `
#define W 4096
uniform sampler2D uTex0; uniform sampler2D uTex1; uniform sampler2D uTex2; uniform sampler2D uTex3;
uniform vec4 uMode[8];     // (m, A_pos, A_neg*(-1)^l, active)
uniform float uTime, uT0, uDt, uN;
uniform float uAmp, uSpeed, uInner, uWell, uRamp;
uniform int uPol;          // 0: h+, 1: hx, 2: |h|
uniform vec4 uBH[3];       // (x, y, horizon radius, fade)
varying float vWave;
varying vec3 vWorld;
varying float vR;

vec2 cmul(vec2 a, vec2 b){ return vec2(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }
vec2 eim(float m, float phi){ float a = m*phi; return vec2(cos(a), sin(a)); }
vec2 term(vec2 h, vec4 md, float phi){
  vec2 r = cmul(h, eim(md.x, phi)) * md.y;
  if (md.z != 0.0) r += cmul(vec2(h.x, -h.y), eim(-md.x, phi)) * md.z;
  return r * md.w;
}
ivec2 texel(int i){ return ivec2(i % W, i / W); }

void main(){
  vec2 p = position.xy;
  float r = length(p);
  float phi = atan(p.y, p.x);
  float tRet = uTime - r / uSpeed;
  float f = clamp((tRet - uT0) / uDt, 0.0, uN - 2.0);
  int i0 = int(floor(f));
  float u = f - float(i0);

  vec2 h = vec2(0.0);
  vec4 a, b;
  a = texelFetch(uTex0, texel(i0), 0); b = texelFetch(uTex0, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[0], phi) + term(a.zw, uMode[1], phi);
  a = texelFetch(uTex1, texel(i0), 0); b = texelFetch(uTex1, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[2], phi) + term(a.zw, uMode[3], phi);
  a = texelFetch(uTex2, texel(i0), 0); b = texelFetch(uTex2, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[4], phi) + term(a.zw, uMode[5], phi);
  a = texelFetch(uTex3, texel(i0), 0); b = texelFetch(uTex3, texel(i0 + 1), 0); a = mix(a, b, u);
  h += term(a.xy, uMode[6], phi) + term(a.zw, uMode[7], phi);

  float hp = h.x, hx = -h.y;       // h = h+ - i hx
  float val = uPol == 0 ? hp : (uPol == 1 ? hx : length(h));
  float ramp = smoothstep(uT0, uT0 + uRamp, tRet);
  float radial = smoothstep(uInner * 0.5, uInner * 1.5, r) / max(r, uInner);
  float wave = uAmp * val * ramp * radial;

  float well = 0.0;
  for (int k = 0; k < 3; k++){
    vec2 d = p - uBH[k].xy;
    float rh = uBH[k].z;
    well += uBH[k].w * rh / sqrt(dot(d, d) + rh * rh);
  }
  float z = wave - uWell * well;
  vWave = wave;
  vR = r;
  vWorld = vec3(p, z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, z, 1.0);
}`;

export const gwSheetFrag = /* glsl */ `
uniform float uOpacity, uRadius, uSpacing, uTint;
uniform int uPol;
varying float vWave;
varying vec3 vWorld;
varying float vR;

float gridLine(vec2 c){
  vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
  return 1.0 - min(min(g.x, g.y), 1.0);
}

void main(){
  float minor = gridLine(vWorld.xy / uSpacing);
  float major = gridLine(vWorld.xy / (uSpacing * 5.0));
  float line = max(minor * 0.55, major);

  float tint = smoothstep(0.0, 1.0, abs(vWave) * uTint);
  vec3 base = vec3(0.16, 0.34, 0.62);
  vec3 pos  = vec3(0.15, 0.92, 1.0);
  vec3 neg  = vec3(1.0, 0.28, 0.72);
  vec3 amb  = vec3(1.0, 0.75, 0.3);
  vec3 sc = uPol == 2 ? amb : (vWave >= 0.0 ? pos : neg);
  vec3 col = mix(base, sc, tint);

  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  float lit = 0.55 + 0.45 * abs(dot(n, normalize(vec3(0.3, -0.4, 0.85))));

  float fade = 1.0 - smoothstep(0.55 * uRadius, uRadius, vR);
  float alpha = (line * 0.85 + 0.05 + tint * 0.30) * lit * uOpacity * fade;
  gl_FragColor = vec4(col, alpha);
}`;

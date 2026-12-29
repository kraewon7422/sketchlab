/**
 * 천문학·3D 지구 상자가 함께 쓰는 작은 WebGL2 도구 — 셰이더 묶기 · 4×4 행렬 · 궤도 카메라.
 * 행렬은 열 우선(column-major, WebGL 그대로)인 Float32Array(16).
 */

export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

export function compileProgram(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) throw new Error("createShader");
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    return s;
  };
  const v = sh(gl.VERTEX_SHADER, vs);
  const f = sh(gl.FRAGMENT_SHADER, fs);
  const p = gl.createProgram();
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

/** 이름 → 위치 (없으면 null) — 매 프레임 찾지 않게 한 번 모아 둔다 */
export function uniforms<K extends string>(gl: WebGL2RenderingContext, p: WebGLProgram, names: readonly K[]): Record<K, WebGLUniformLocation | null> {
  const out = {} as Record<K, WebGLUniformLocation | null>;
  for (const n of names) out[n] = gl.getUniformLocation(p, n);
  return out;
}

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}

export function lookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  const m = new Float32Array(16);
  m[0] = x[0];
  m[4] = x[1];
  m[8] = x[2];
  m[1] = y[0];
  m[5] = y[1];
  m[9] = y[2];
  m[2] = z[0];
  m[6] = z[1];
  m[10] = z[2];
  m[12] = -dot(x, eye);
  m[13] = -dot(y, eye);
  m[14] = -dot(z, eye);
  m[15] = 1;
  return m;
}

export function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = s;
    }
  return o;
}

/** 궤도 카메라 — 목표점 둘레를 yaw(좌우)·pitch(위아래)·dist(거리)로 */
export interface Cam {
  yaw: number;
  pitch: number;
  dist: number;
}

export interface CamFrame {
  eye: Vec3;
  /** 오른쪽 · 위 · 앞 (단위 벡터) */
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  view: Mat4;
  proj: Mat4;
  viewProj: Mat4;
  tanHalf: number;
  aspect: number;
}

export const FOV = (38 * Math.PI) / 180;

export function camFrame(c: Cam, target: Vec3, aspect: number, near = 0.02, far = 400): CamFrame {
  const cp = Math.cos(c.pitch);
  const eye = add(target, [c.dist * cp * Math.sin(c.yaw), c.dist * Math.sin(c.pitch), c.dist * cp * Math.cos(c.yaw)]);
  const fwd = norm(sub(target, eye));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const view = lookAt(eye, target, [0, 1, 0]);
  const proj = perspective(FOV, aspect, near, far);
  return { eye, right, up, fwd, view, proj, viewProj: mul(proj, view), tanHalf: Math.tan(FOV / 2), aspect };
}

/** 화면 위치(CSS px) → 세계 광선 방향 */
export function rayDir(f: CamFrame, px: number, py: number, w: number, h: number): Vec3 {
  const x = ((px / w) * 2 - 1) * f.tanHalf * f.aspect;
  const y = (1 - (py / h) * 2) * f.tanHalf;
  return norm(add(add(f.fwd, scale(f.right, x)), scale(f.up, y)));
}

/** 세계 점 → 화면 CSS px (뒤에 있으면 null) */
export function project(f: CamFrame, p: Vec3, w: number, h: number): [number, number] | null {
  const m = f.viewProj;
  const x = m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!;
  const y = m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!;
  const ww = m[3]! * p[0] + m[7]! * p[1] + m[11]! * p[2] + m[15]!;
  if (ww <= 1e-6) return null;
  return [((x / ww + 1) / 2) * w, ((1 - y / ww) / 2) * h];
}

/** 광선–구 교차 (가까운 t, 없으면 −1) */
export function hitSphere(o: Vec3, d: Vec3, c: Vec3, r: number): number {
  const oc = sub(o, c);
  const b = dot(oc, d);
  const q = dot(oc, oc) - r * r;
  const h = b * b - q;
  if (h < 0) return -1;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : -1;
}

/** 셰이더가 같이 쓰는 GLSL 조각 — 해시·값 잡음·fbm·배경 별 */
export const GLSL_NOISE = /* glsl */ `
float hash13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f*f*(3.0-2.0*f);
  float n000=hash13(i), n100=hash13(i+vec3(1,0,0)), n010=hash13(i+vec3(0,1,0)), n110=hash13(i+vec3(1,1,0));
  float n001=hash13(i+vec3(0,0,1)), n101=hash13(i+vec3(1,0,1)), n011=hash13(i+vec3(0,1,1)), n111=hash13(i+vec3(1,1,1));
  return mix(mix(mix(n000,n100,f.x),mix(n010,n110,f.x),f.y), mix(mix(n001,n101,f.x),mix(n011,n111,f.x),f.y), f.z);
}
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
// 세포(보로노이) 거리 — 쌀알 무늬·크레이터
vec2 cells(vec3 p){
  vec3 i=floor(p); vec3 f=fract(p); float d1=8.0, d2=8.0;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g=vec3(x,y,z); vec3 o=vec3(hash13(i+g), hash13(i+g+17.0), hash13(i+g+41.0));
    float d=length(g+o-f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d;
  }
  return vec2(d1,d2);
}
// 배경 별 — 방향마다 드문 점 (색은 붉은~푸른 사이)
vec3 starfield(vec3 d){
  vec3 col = vec3(0.0);
  for(int k=0;k<2;k++){
    float sc = k==0 ? 90.0 : 220.0;
    vec3 p = d*sc; vec3 i = floor(p); vec3 f = fract(p)-0.5;
    float h = hash13(i + float(k)*13.1);
    float thr = k==0 ? 0.985 : 0.975;
    if(h > thr){
      vec3 o = vec3(hash13(i+3.1), hash13(i+7.7), hash13(i+11.3))-0.5;
      float r = length(f - o*0.6);
      float b = smoothstep(0.16, 0.0, r) * (k==0 ? 1.0 : 0.5) * (0.4+0.6*fract(h*97.0));
      float t = fract(h*311.0);
      vec3 c = mix(vec3(1.0,0.78,0.6), vec3(0.7,0.82,1.0), t);
      col += c*b;
    }
  }
  // 은하수 띠처럼 아주 옅은 구름
  float band = exp(-pow(d.y*3.2 + 0.4*d.x, 2.0));
  col += vec3(0.05,0.055,0.08) * band * fbm3(d*4.0);
  return col;
}
`;

/** 화면 전체 삼각형 하나 (정점 버퍼 없이 gl_VertexID로) */
export const FULLSCREEN_VS = /* glsl */ `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }
`;

/** 프래그먼트에서 쓰는 카메라 광선 (uRes·uEye·uRight·uUp·uFwd·uTan·uAspect) */
export const GLSL_RAY = /* glsl */ `
uniform vec2 uRes; uniform vec3 uEye; uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform float uTan; uniform float uAspect;
vec3 camRay(){ vec2 q = gl_FragCoord.xy/uRes*2.0-1.0; return normalize(uFwd + uRight*q.x*uTan*uAspect + uUp*q.y*uTan); }
float sphereHit(vec3 o, vec3 d, vec3 c, float r){ vec3 oc=o-c; float b=dot(oc,d); float q=dot(oc,oc)-r*r; float h=b*b-q; if(h<0.0) return -1.0; float t=-b-sqrt(h); return t>0.0 ? t : -1.0; }
`;

export const RAY_UNIFORMS = ["uRes", "uEye", "uRight", "uUp", "uFwd", "uTan", "uAspect"] as const;

export function setRayUniforms(gl: WebGL2RenderingContext, u: Record<(typeof RAY_UNIFORMS)[number], WebGLUniformLocation | null>, f: CamFrame, w: number, h: number): void {
  gl.uniform2f(u.uRes, w, h);
  gl.uniform3fv(u.uEye, f.eye);
  gl.uniform3fv(u.uRight, f.right);
  gl.uniform3fv(u.uUp, f.up);
  gl.uniform3fv(u.uFwd, f.fwd);
  gl.uniform1f(u.uTan, f.tanHalf);
  gl.uniform1f(u.uAspect, f.aspect);
}

/** 흑체 색 (sRGB 0–1, 밝기 정규화) — CIE 1931 등색 함수의 다중 가우스 근사(Wyman·Sloan·Shirley 2013)로 플랑크 분포를 적분 */
export function blackbodyRGB(T: number): Vec3 {
  const g = (x: number, mu: number, s1: number, s2: number) => {
    const t = (x - mu) / (x < mu ? s1 : s2);
    return Math.exp(-0.5 * t * t);
  };
  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const lm = l * 1e-9;
    // 플랑크: B ∝ 1/(λ⁵ (e^{hc/λkT} − 1))
    const B = 1 / (Math.pow(lm, 5) * (Math.exp(0.014387769 / (lm * T)) - 1));
    const x = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
    X += B * x;
    Y += B * y;
    Z += B * z;
  }
  // XYZ → 선형 sRGB (D65)
  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let gg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  r = Math.max(0, r);
  gg = Math.max(0, gg);
  b = Math.max(0, b);
  const m = Math.max(r, gg, b) || 1;
  const enc = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  return [enc(r / m), enc(gg / m), enc(b / m)];
}

export const css = (c: Vec3, a = 1): string => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

/**
 * 셰이더 — HYPERSLICE(index_v2.html, MIT)의 거리 함수·광선 진행을 그대로 옮기고, 배경만 SketchLab의 흰 종이에 맞췄다.
 * 표면 색 = 4차원 법선의 w 성분 (파랑: 우리 3차원 공간에 평평 · 주황: W 방향으로 빠져나가는 면 · 진한 주황: 곧 사라질 면).
 */

export const VS = `#version 300 es
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const FS = `#version 300 es
precision highp float;
out vec4 fragColor;

uniform vec2  uRes;
uniform mat4  uRot;
uniform float uW;
uniform int   uObj;
uniform int   uColor;
uniform vec4  uJc;
uniform vec3  uRo;
uniform vec4  uN600[54];

const float FAR  = 24.0;
const float D600 = 0.925614793;

vec4 qsqr(vec4 q){ return vec4(q.x*q.x - dot(q.yzw, q.yzw), 2.0 * q.x * q.yzw); }
vec4 qmul(vec4 a, vec4 b){
  return vec4(a.x*b.x - dot(a.yzw, b.yzw), a.x*b.yzw + b.x*a.yzw + cross(a.yzw, b.yzw));
}

float sdGlome(vec4 p){ return length(p) - 1.25; }
float sdTesseract(vec4 p){
  vec4 d = abs(p) - vec4(0.92);
  return length(max(d, 0.0)) + min(max(max(d.x, d.y), max(d.z, d.w)), 0.0);
}
float sdDuocyl(vec4 p){
  vec2 d = vec2(length(p.xy) - 0.92, length(p.zw) - 0.92);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdSpherinder(vec4 p){
  vec2 d = vec2(length(p.xyz) - 1.05, abs(p.w) - 0.95);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdCubinder(vec4 p){
  vec2 e = abs(p.zw) - vec2(0.85);
  float sq = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0);
  vec2 d = vec2(length(p.xy) - 1.0, sq);
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdTiger(vec4 p){
  vec2 d = vec2(length(p.xy) - 0.85, length(p.zw) - 0.85);
  return length(d) - 0.38;
}
float sd16Cell(vec4 p){
  const float s = 0.85;
  vec4 q = p / s;
  return (0.5 * (abs(q.x) + abs(q.y) + abs(q.z) + abs(q.w)) - 1.0) * s;
}
float sd24Cell(vec4 p){
  const float s = 1.32;
  vec4 q = p / s;
  float linf = max(max(abs(q.x), abs(q.y)), max(abs(q.z), abs(q.w)));
  float l1h  = 0.5 * (abs(q.x) + abs(q.y) + abs(q.z) + abs(q.w));
  return (max(linf, l1h) - 1.0) * s;
}
float sd600Cell(vec4 p){
  const float s = 1.62;
  vec4 q = abs(p) / s;
  float bound = length(q) - 1.0;
  if(bound > 0.2) return bound * s;
  float d = -1.0e9;
  for(int i = 0; i < 54; i++) d = max(d, dot(q, uN600[i]));
  return (d - D600) * s;
}
float sdJulia2(vec4 p){
  vec4 z = p; float dz2 = 1.0, m2 = dot(z, z);
  for(int i = 0; i < 12; i++){
    dz2 *= 4.0 * m2;
    z = qsqr(z) + uJc;
    m2 = dot(z, z);
    if(m2 > 6.0) break;
  }
  return 0.25 * sqrt(m2 / dz2) * log(max(m2, 1e-9));
}
float sdJulia3(vec4 p){
  vec4 z = p; float dz2 = 1.0, m2 = dot(z, z);
  for(int i = 0; i < 10; i++){
    dz2 *= 9.0 * m2 * m2;
    z = qmul(qsqr(z), z) + uJc;
    m2 = dot(z, z);
    if(m2 > 6.0) break;
  }
  return 0.25 * sqrt(m2 / dz2) * log(max(m2, 1e-9));
}
float sdFold(vec4 p){
  const float s = 0.68;
  vec4 c = p / s, z = c;
  float dr = 1.0;
  const float SC = -1.75, MR2 = 0.28;
  for(int i = 0; i < 9; i++){
    z = clamp(z, -1.0, 1.0) * 2.0 - z;
    float r2 = dot(z, z);
    if(r2 < MR2)      { float t = 1.0 / MR2; z *= t; dr *= t; }
    else if(r2 < 1.0) { float t = 1.0 / r2;  z *= t; dr *= t; }
    z = z * SC + c;
    dr = dr * abs(SC) + 1.0;
  }
  return length(z) / abs(dr) * s;
}

float sdf4(vec4 p){
  if(uObj ==  0) return sdGlome(p);
  if(uObj ==  1) return sdTesseract(p);
  if(uObj ==  2) return sdDuocyl(p);
  if(uObj ==  3) return sd24Cell(p);
  if(uObj ==  4) return sdJulia2(p);
  if(uObj ==  5) return sd16Cell(p);
  if(uObj ==  6) return sdSpherinder(p);
  if(uObj ==  7) return sdCubinder(p);
  if(uObj ==  8) return sdTiger(p);
  if(uObj ==  9) return sdJulia3(p);
  if(uObj == 10) return sdFold(p);
  return sd600Cell(p);
}

vec4 lift(vec3 p){ return uRot * vec4(p, uW); }
float map(vec3 p){ return sdf4(lift(p)); }

vec4 grad4(vec3 p){
  const float h = 0.0016;
  vec4 q = lift(p);
  float b = sdf4(q);
  vec4 g = vec4(sdf4(q + vec4(h,0,0,0)) - b, sdf4(q + vec4(0,h,0,0)) - b,
                sdf4(q + vec4(0,0,h,0)) - b, sdf4(q + vec4(0,0,0,h)) - b);
  return g * uRot;
}

float stepScale(){
  if(uObj == 4 || uObj == 9) return 0.45;
  if(uObj == 10)             return 0.33;
  return 0.9;
}

float march(vec3 ro, vec3 rd){
  float t = 0.0, k = stepScale();
  for(int i = 0; i < 200; i++){
    float d = map(ro + rd * t);
    if(d < 0.0007 * t + 0.0004) return t;
    t += d * k;
    if(t > FAR) break;
  }
  return -1.0;
}

float softShadow(vec3 ro, vec3 rd){
  float res = 1.0, t = 0.035;
  for(int i = 0; i < 30; i++){
    float h = map(ro + rd * t);
    res = min(res, 9.0 * h / t);
    t += clamp(h, 0.022, 0.32);
    if(res < 0.004 || t > 7.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

float ambOcc(vec3 p, vec3 n){
  float occ = 0.0, sca = 1.0;
  for(int i = 0; i < 5; i++){
    float hr = 0.02 + 0.11 * float(i);
    occ += (hr - map(p + n * hr)) * sca;
    sca *= 0.74;
  }
  return clamp(1.0 - 2.1 * occ, 0.0, 1.0);
}

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 ww = normalize(-uRo);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.7 * ww);

  // 흰 종이 배경 (가운데가 아주 살짝 밝게)
  vec3 bg = mix(vec3(1.0), vec3(0.955, 0.962, 0.975), clamp(length(uv) * 0.9, 0.0, 1.0));
  vec3 col = bg;

  float t = march(uRo, rd);
  bool hit = t > 0.0;

  if(hit){
    vec3 p  = uRo + rd * t;
    vec4 n4 = grad4(p);
    float g4 = length(n4);
    n4 = (g4 > 1e-7) ? n4 / g4 : vec4(0.0, 1.0, 0.0, 0.0);
    vec3 n3 = n4.xyz;
    float l3 = length(n3);
    n3 = (l3 > 1e-5) ? n3 / l3 : vec3(0.0, 1.0, 0.0);
    float esc = clamp(abs(n4.w), 0.0, 1.0);

    // SketchLab 강조색: 파랑 #2563EB · 주황 #E2733F
    vec3 COOL = vec3(0.145, 0.388, 0.922);
    vec3 HOT  = vec3(0.886, 0.451, 0.247);
    vec3 base;
    if(uColor == 0)      base = mix(COOL, HOT, smoothstep(0.08, 0.7, esc));
    else if(uColor == 1) base = mix(HOT, COOL, clamp((t - (length(uRo) - 2.2)) / 4.4, 0.0, 1.0));
    else if(uColor == 2) base = 0.5 + 0.5 * n4.xyz;
    else                 base = vec3(0.80, 0.80, 0.78);

    vec3  lig = normalize(vec3(0.58, 0.76, 0.32));
    float dif = clamp(dot(n3, lig), 0.0, 1.0);
    float sh  = softShadow(p + n3 * 0.004, lig);
    float occ = ambOcc(p, n3);
    float amb = 0.5 + 0.5 * n3.y;
    float fre = pow(clamp(1.0 + dot(rd, n3), 0.0, 1.0), 3.0);

    col  = base * (0.42 * amb * occ + 0.95 * dif * sh);
    col += vec3(1.0) * fre * 0.22 * occ;
    vec3 hv = normalize(lig - rd);
    col += vec3(1.0) * pow(clamp(dot(n3, hv), 0.0, 1.0), 44.0) * dif * sh * 0.45;
    if(uColor == 0) col += HOT * pow(smoothstep(0.72, 1.0, esc), 2.0) * 0.55;

    col = col / (1.0 + 0.35 * col);
    col = pow(max(col, 0.0), vec3(0.85));
    col = mix(col, bg, smoothstep(6.5, FAR, t));
  }

  fragColor = vec4(col, hit ? 1.0 : 0.0);
}`;

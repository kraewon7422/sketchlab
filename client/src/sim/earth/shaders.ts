import { FULLSCREEN_VS, GLSL_NOISE, GLSL_RAY } from "../astro/gl";

/**
 * 3D 지구 셰이더
 *   BG    — 화면 전체: 배경 별 · 대기 테두리 빛 · (공전 궤도 보기) 태양 · (조석) 달. 깊이도 적어 지구와 앞뒤가 맞는다.
 *   GLOBE — 구 격자 메시: 높이(ETOPO)로 산맥을 솟게, 육지 마스크(Natural Earth)로 해안선,
 *           낮·밤 · 고도별 색 · 계절 눈 · 구름 · 기온(에너지 균형 모형) · 해수면 온도(엘니뇨) · 위경도선.
 *           uShell=1이면 같은 메시로 조석 부푼 바다 껍질을 반투명하게.
 *   PTS   — 바람·해류 입자, 궤도·자전축 선.
 */

export const BG_VS = FULLSCREEN_VS;

export const BG_FS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
out vec4 o;
${GLSL_RAY}
${GLSL_NOISE}
uniform int uView;        // 0 지구본, 1 공전 궤도
uniform vec3 uSun;        // 지구본: 해 방향(단위) · 궤도: 해 위치(원점)
uniform vec3 uEarthC; uniform float uEarthR;
uniform vec3 uMoonC; uniform float uMoonR; // 반지름 0이면 없음
uniform mat4 uVP;
uniform float uTime;
float depthOf(vec3 p){ vec4 c = uVP*vec4(p,1.0); return clamp(c.z/c.w*0.5+0.5, 0.0, 1.0); }
void main(){
  vec3 d = camRay();
  vec3 col = starfield(d);
  float depth = 1.0;
  // 대기 테두리 빛 — 광선이 지구에 가장 가까이 지나는 거리로
  vec3 oc = uEarthC - uEye; float tc = dot(oc, d);
  if(tc > 0.0){
    float b = length(oc - d*tc) / uEarthR;
    if(b > 1.0){
      vec3 pc = normalize(uEye + d*tc - uEarthC);
      vec3 sd = uView==0 ? uSun : normalize(-uEarthC);
      float lit = smoothstep(-0.35, 0.6, dot(pc, sd));
      float g = exp(-(b-1.0)*(uView==0 ? 26.0 : 18.0));
      col += vec3(0.32,0.58,1.0)*g*(0.12+0.9*lit);
    }
  }
  if(uView==1){
    // 태양 (원점) — 쌀알 무늬 · 주연 감광 · 코로나
    float R = 0.22;
    float t = sphereHit(uEye, d, vec3(0.0), R);
    vec3 occ = -uEye; float tcs = dot(occ, d); float bs = length(occ - d*max(tcs,0.0))/R;
    if(t > 0.0){
      vec3 p = uEye + d*t; vec3 n = normalize(p);
      float mu = max(dot(n, -d), 0.0);
      float limb = 0.35 + 0.65*pow(mu, 0.55);
      vec2 c = cells(n*18.0 + vec3(0.0, uTime*0.05, 0.0));
      float gran = smoothstep(0.0, 0.35, c.y - c.x);
      col = vec3(1.0,0.78,0.42)*limb*(0.82+0.25*gran) + vec3(0.25,0.08,0.0)*(1.0-mu);
      depth = depthOf(p);
    } else if(tcs > 0.0){
      col += vec3(1.0,0.72,0.35)*exp(-(bs-1.0)*3.2)*0.9 + vec3(1.0,0.55,0.25)*exp(-(bs-1.0)*0.7)*0.12;
    }
  }
  if(uMoonR > 0.0){
    float t = sphereHit(uEye, d, uMoonC, uMoonR);
    if(t > 0.0){
      vec3 p = uEye + d*t; vec3 n = normalize(p - uMoonC);
      float m = fbm3(n*4.0); float cr = smoothstep(0.0, 0.08, cells(n*7.0).x);
      vec3 base = mix(vec3(0.36,0.36,0.38), vec3(0.72,0.71,0.68), smoothstep(0.38, 0.62, m))*(0.85+0.15*cr);
      col = base*(0.04 + 1.1*max(dot(n, uSun), 0.0));
      depth = depthOf(p);
    }
  }
  o = vec4(col, 1.0);
  gl_FragDepth = depth;
}
`;

export const GLOBE_VS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec2 aLL; // (경도, 위도) 라디안
uniform mat3 uModel; uniform vec3 uC; uniform float uS;
uniform mat4 uVP;
uniform sampler2D uElev;
uniform float uRelief;    // 높이 과장 (배)
uniform int uShell;       // 1이면 조석 껍질
uniform vec3 uMoonE; uniform vec3 uSunE; uniform float uTideK;
out vec3 vP; out vec3 vW;
const float PI = 3.14159265;
float elevM(float q){ q *= 255.0; if(q >= 127.5){ float k=(q-128.0)/127.0; return 8800.0*k*k; } float k=(127.0-q)/124.0; return -11000.0*k*k; }
void main(){
  vec3 p = vec3(cos(aLL.y)*cos(aLL.x), cos(aLL.y)*sin(aLL.x), sin(aLL.y));
  float r = 1.0;
  if(uShell == 1){
    float cm = dot(p, uMoonE), cs = dot(p, uSunE);
    r = 1.006 + uTideK*(1.5*cm*cm - 0.5 + 0.46*(1.5*cs*cs - 0.5));
  } else {
    vec2 uv = vec2(((aLL.x/PI*180.0+180.0)*2.0+0.5)/720.0, ((90.0-aLL.y/PI*180.0)*2.0+0.5)/361.0);
    float h = elevM(textureLod(uElev, uv, 0.0).r);
    r = 1.0 + uRelief*max(h, 0.0)/6.371e6;
  }
  vP = p;
  vW = uC + uModel*(p*r)*uS;
  gl_Position = uVP*vec4(vW, 1.0);
}
`;

export const GLOBE_FS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
in vec3 vP; in vec3 vW;
out vec4 o;
${GLSL_NOISE}
uniform sampler2D uElev; uniform sampler2D uLand;
uniform mat3 uModel;
uniform vec3 uSunE;       // 해 방향 (지구 고정 좌표)
uniform vec3 uEyeE;       // 눈 위치 (지구 고정 좌표, 지구 반지름 단위)
uniform float uRelief, uTime, uTilt, uDecl, uR, uS0, uAlbedo, uTmean, uItcz;
uniform int uShell, uClouds, uTemp, uGrid, uBathy, uEnso, uSST, uNight;
uniform vec2 uPlace;      // 고른 곳 (경도, 위도) 라디안
const float PI = 3.14159265;
float elevM(float q){ q *= 255.0; if(q >= 127.5){ float k=(q-128.0)/127.0; return 8800.0*k*k; } float k=(127.0-q)/124.0; return -11000.0*k*k; }
vec2 elevUV(float lon, float lat){ return vec2(((lon/PI*180.0+180.0)*2.0+0.5)/720.0, ((90.0-lat/PI*180.0)*2.0+0.5)/361.0); }
float H(float lon, float lat){ return elevM(texture(uElev, elevUV(lon, lat)).r); }
// 하루 평균 일사량 (W/m²)
float insol(float lat, float decl){
  float c = -tan(lat)*tan(decl); float H0 = c <= -1.0 ? PI : (c >= 1.0 ? 0.0 : acos(c));
  return uS0/PI/(uR*uR)*(H0*sin(lat)*sin(decl) + cos(lat)*cos(decl)*sin(H0));
}
// 에너지 균형 기온 (°C) — 부디코 모형: (Q(1−α) − A + γT̄)/(B+γ), 육지는 계절 변화를 크게
float tempC(float lat, float land, float h){
  float s = sin(lat); float qa = uS0/4.0*(1.0 - 0.482*(1.5*s*s-0.5));
  float w = mix(0.35, 0.75, land);
  float q = mix(qa, insol(lat, uDecl), w);
  float t0 = (q*(1.0-uAlbedo) - 203.3 + 3.8*uTmean)/(2.09+3.8);
  float a = t0 < -8.0 ? 0.62 : uAlbedo;
  float t = (q*(1.0-a) - 203.3 + 3.8*uTmean)/(2.09+3.8);
  return t - 6.5*max(h, 0.0)/1000.0*land;
}
vec3 tempMap(float t){
  // −40 보라 · −20 파랑 · 0 하늘 · 10 연두 · 20 노랑 · 30 주황 · 40 빨강
  vec3 c[7] = vec3[7](vec3(0.25,0.1,0.5), vec3(0.15,0.35,0.85), vec3(0.6,0.86,0.96), vec3(0.55,0.82,0.42), vec3(0.98,0.88,0.35), vec3(0.95,0.45,0.15), vec3(0.68,0.07,0.1));
  float T[7] = float[7](-40.0, -20.0, 0.0, 10.0, 20.0, 30.0, 40.0);
  if(t <= T[0]) return c[0];
  for(int i=0;i<6;i++) if(t < T[i+1]) return mix(c[i], c[i+1], (t-T[i])/(T[i+1]-T[i]));
  return c[6];
}
float wrapDeg(float d){ return mod(d+180.0, 360.0)-180.0; }
// 해수면 온도 모형 (geo.ts sst와 같은 식)
float sstC(float latD, float lonD){
  float s = sin(radians(latD)); float T = 28.5 - 24.0*s*s;
  float L = wrapDeg(lonD);
  float east = smoothstep(-175.0, -100.0, L)*(1.0 - smoothstep(-82.0, -76.0, L));
  float tongue = exp(-pow(latD/6.0, 2.0))*east;
  float peru = exp(-pow((L+80.0)/6.0, 2.0))*exp(-pow((latD+10.0)/9.0, 2.0));
  float k = uEnso==1 ? 0.25 : (uEnso==-1 ? 1.4 : 1.0);
  T -= 4.0*tongue*k + 3.0*peru*(uEnso==1 ? 0.3 : (uEnso==-1 ? 1.3 : 1.0));
  float west = exp(-pow(wrapDeg(L-150.0)/30.0, 2.0))*exp(-pow(latD/12.0, 2.0));
  T += west*(uEnso==-1 ? 1.2 : (uEnso==1 ? 0.6 : 1.0));
  if(uEnso==1) T += 1.2*exp(-pow((L+130.0)/40.0, 2.0))*exp(-pow(latD/8.0, 2.0));
  return T;
}
vec3 sstMap(float t){
  float x = clamp((t-21.0)/9.0, 0.0, 1.0);
  return x < 0.5 ? mix(vec3(0.06,0.2,0.5), vec3(0.4,0.82,0.9), x*2.0) : mix(vec3(0.98,0.85,0.35), vec3(0.85,0.12,0.12), (x-0.5)*2.0);
}
float desert(float latD, float lonD){
  // 큰 사막 (중심 위도·경도, 반지름) — 교과서 세계 지도 기준 대략
  float d = 0.0;
  vec4 D[11] = vec4[11](vec4(22.,10.,10.,28.), vec4(24.,47.,7.,9.), vec4(27.,71.,3.,4.), vec4(-25.,131.,8.,13.), vec4(-24.,19.,6.,6.), vec4(-23.,-69.5,7.,1.6), vec4(42.,95.,5.,18.), vec4(33.,-112.,5.,6.), vec4(-45.,-69.,5.,3.), vec4(31.,58.,4.,8.), vec4(45.,62.,4.,10.));
  for(int i=0;i<11;i++){ vec4 q=D[i]; float dx = wrapDeg(lonD-q.y)/q.w, dy=(latD-q.x)/q.z; d = max(d, exp(-(dx*dx+dy*dy)*1.1)); }
  return d;
}
void main(){
  vec3 p = normalize(vP);
  float lat = asin(clamp(p.z, -1.0, 1.0)); float lon = atan(p.y, p.x);
  float latD = degrees(lat), lonD = degrees(lon);
  vec3 sun = normalize(uSunE);
  vec3 V = normalize(uEyeE - p);
  float mu = dot(p, sun);
  if(uShell == 1){
    float f = pow(1.0 - max(dot(p, V), 0.0), 2.0);
    o = vec4(vec3(0.4,0.78,1.0)*(0.6+0.4*smoothstep(-0.2,0.3,mu)), 0.34 + 0.5*f);
    return;
  }
  float land = smoothstep(0.35, 0.65, texture(uLand, vec2((lonD+180.0)/360.0, (90.0-latD)/180.0)).r);
  float h = H(lon, lat);
  float hl = max(h, 0.0);
  // 높이 기울기로 법선 (산맥 음영) — 과장 배율만큼
  float e = 0.5*PI/180.0;
  float hx = (max(H(lon+e, lat),0.0) - max(H(lon-e, lat),0.0))/(2.0*e);
  float hy = (max(H(lon, lat+e),0.0) - max(H(lon, lat-e),0.0))/(2.0*e);
  vec3 E = normalize(vec3(-sin(lon), cos(lon), 0.0));
  vec3 N = cross(p, E);
  float k = max(uRelief, 0.0)/6.371e6;
  vec3 n = normalize(p - k*(hx/max(cos(lat),0.08))*E - k*hy*N);
  // 해저 지형 음영
  vec3 nb = p;
  if(uBathy == 1){
    float bx = (H(lon+e, lat) - H(lon-e, lat))/(2.0*e), by = (H(lon, lat+e) - H(lon, lat-e))/(2.0*e);
    nb = normalize(p - 6.0/6.371e6*(bx/max(cos(lat),0.08))*E - 6.0/6.371e6*by*N);
  }
  float T = tempC(lat, land, h);
  // ── 바탕색
  vec3 col;
  if(land > 0.5 || h > 0.0 && land > 0.2){
    float dz = desert(latD, lonD)*(0.75+0.5*fbm3(p*9.0));
    vec3 low = mix(vec3(0.20,0.40,0.16), vec3(0.36,0.47,0.22), smoothstep(10.0, 40.0, abs(latD)));
    low = mix(low, vec3(0.80,0.67,0.45), clamp(dz, 0.0, 1.0));
    vec3 c = mix(low, vec3(0.50,0.44,0.30), smoothstep(300.0, 1500.0, hl));
    c = mix(c, vec3(0.47,0.36,0.27), smoothstep(1500.0, 3000.0, hl));
    c = mix(c, vec3(0.62,0.60,0.58), smoothstep(3000.0, 4600.0, hl));
    c = mix(c, vec3(0.97,0.98,1.0), smoothstep(4600.0, 5600.0, hl));
    c *= 0.88 + 0.24*fbm3(p*22.0);
    // 빙상·눈 (그린란드·남극, 계절 눈은 기온 모형으로)
    float ice = step(lat, radians(-62.0)) + step(radians(59.5), lat)*step(-75.0, lonD)*step(lonD, -10.0)*step(0.5, land);
    float snow = clamp(max(ice, smoothstep(-1.0, -6.0, T)), 0.0, 1.0);
    col = mix(c, vec3(0.93,0.95,0.98), snow);
  } else {
    float dep = clamp(-h/6000.0, 0.0, 1.0);
    col = mix(vec3(0.07,0.32,0.5), vec3(0.015,0.08,0.2), smoothstep(0.0, 0.7, dep));
    col = mix(vec3(0.12,0.48,0.58), col, smoothstep(0.0, 0.05, dep));
    if(uBathy == 1){
      col = mix(vec3(0.62,0.86,0.95), mix(vec3(0.2,0.5,0.8), vec3(0.04,0.1,0.32), smoothstep(0.25, 0.85, dep)), smoothstep(0.0, 0.08, dep));
      col *= 0.75 + 0.5*max(dot(nb, normalize(vec3(-0.4, 0.5, 0.75))), 0.0);
    }
    // 바다 얼음
    col = mix(col, vec3(0.86,0.9,0.95), smoothstep(-2.0, -7.0, T)*smoothstep(55.0, 70.0, abs(latD)));
  }
  if(uTemp == 1) col = mix(col, tempMap(T), 0.78);
  if(uSST == 1 && land < 0.5){
    float band = smoothstep(34.0, 14.0, abs(latD));
    float L = wrapDeg(lonD);
    float pac = L > 0.0 ? smoothstep(100.0, 125.0, L) : 1.0 - smoothstep(-85.0, -70.0, L);
    col = mix(col, sstMap(sstC(latD, lonD)), 0.82*band*pac);
  }
  // 위경도선 — 적도·회귀선·극권은 색으로
  if(uGrid == 1){
    float gl = abs(fract(latD/15.0+0.5)-0.5)*15.0; float go = abs(fract(lonD/15.0+0.5)-0.5)*15.0;
    float w = fwidth(latD)*0.9 + 0.02;
    float g = max(1.0 - smoothstep(0.0, w, gl), 1.0 - smoothstep(0.0, w*1.0/max(cos(lat),0.2), go));
    col = mix(col, vec3(0.92,0.95,1.0), 0.32*g);
    float tl = degrees(uTilt);
    float tr = min(abs(abs(latD) - tl), abs(abs(latD) - (90.0-tl)));
    col = mix(col, vec3(1.0,0.8,0.3), 0.85*(1.0 - smoothstep(0.0, w*1.4, tr)));
    col = mix(col, vec3(1.0,0.45,0.35), 0.9*(1.0 - smoothstep(0.0, w*1.4, abs(latD))));
  }
  // ── 빛: 낮·밤 경계 부드럽게, 산 음영, 바다 반짝임
  float diff = max(dot(n, sun), 0.0);
  float day = smoothstep(-0.1, 0.12, mu);
  float amb = uNight == 1 ? 0.06 : 0.22;
  vec3 lit = col*(amb + (1.0-amb)*diff*1.15)*mix(0.28, 1.0, day);
  if(land < 0.5){
    vec3 Hh = normalize(sun + V);
    lit += vec3(1.0,0.92,0.8)*pow(max(dot(p, Hh), 0.0), 140.0)*0.35*day*(uTemp==1||uSST==1 ? 0.3 : 1.0);
  }
  // 낮·밤 경계 노을
  lit += vec3(0.6,0.25,0.08)*0.18*exp(-pow(mu/0.07, 2.0));
  // 구름 — 열대 수렴대·중위도 폭풍 길에 많고 아열대 고압대엔 적다
  if(uClouds == 1){
    vec3 q = p*4.6 + vec3(uTime*0.012, 0.0, uTime*0.006);
    float c = fbm(q + 0.6*vec3(fbm3(q*1.7), fbm3(q*1.7+5.0), 0.0));
    float aL = abs(latD);
    float wgt = 0.45 + 0.42*exp(-pow((latD-degrees(uItcz))/7.0, 2.0)) - 0.3*exp(-pow((aL-24.0)/8.0, 2.0)) + 0.22*exp(-pow((aL-55.0)/12.0, 2.0));
    float cl = smoothstep(0.6-0.2*wgt, 0.8-0.2*wgt, c) * (0.55 + 0.45*fbm3(p*14.0 + uTime*0.01));
    float cd = smoothstep(-0.12, 0.2, mu);
    lit = mix(lit, vec3(1.0)*(0.1 + 0.95*cd), cl*0.85);
  }
  // 가장자리 대기
  float fr = pow(1.0 - max(dot(p, V), 0.0), 3.0);
  lit += vec3(0.3,0.55,1.0)*fr*0.55*smoothstep(-0.3, 0.4, mu);
  // 고른 곳 표시 (작은 고리)
  float dp = acos(clamp(dot(p, vec3(cos(uPlace.y)*cos(uPlace.x), cos(uPlace.y)*sin(uPlace.x), sin(uPlace.y))), -1.0, 1.0));
  float ring = 1.0 - smoothstep(0.0, 0.006, abs(dp - 0.028));
  lit = mix(lit, vec3(1.0,0.86,0.2), ring);
  o = vec4(pow(lit, vec3(0.92)), 1.0);
}
`;

export const PTS_VS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 aP;    // 모형 좌표 (지구 고정 또는 세계)
layout(location=1) in vec4 aC;
layout(location=2) in float aSize;
uniform mat3 uModel; uniform vec3 uC; uniform float uS; uniform mat4 uVP; uniform float uDpr; uniform vec3 uEye; uniform int uFade;
out vec4 vC;
void main(){
  vec3 w = uC + uModel*aP*uS;
  gl_Position = uVP*vec4(w, 1.0);
  gl_PointSize = aSize*uDpr;
  vC = aC;
  if(uFade == 1) vC.a *= smoothstep(0.08, 0.45, dot(normalize(w - uC), normalize(uEye - w)));
}
`;

export const PTS_FS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
in vec4 vC; out vec4 o;
uniform int uRound;
void main(){
  float a = 1.0;
  if(uRound == 1){ vec2 q = gl_PointCoord*2.0-1.0; float r = dot(q,q); if(r > 1.0) discard; a = 1.0 - smoothstep(0.35, 1.0, r); }
  o = vec4(vC.rgb, vC.a*a);
}
`;

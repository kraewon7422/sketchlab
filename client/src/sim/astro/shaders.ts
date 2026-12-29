import { FULLSCREEN_VS, GLSL_NOISE, GLSL_RAY } from "./gl";

/**
 * 천문학 셰이더
 *   BODY  — 광선–구 교차로 그리는 천체 (태양·별·적색 왜성은 스스로 빛나고, 행성·달은 햇빛을 받는다)
 *           + 위성·행성 고리·궤도 원·생명 가능 지대 · 태양 크기 비교 원
 *   NEB   — 부피 광선 행진 성운 (fbm 잡음, Hα 빨강 · [O III] 청록)
 *   PTS   — 성단·은하·태양계 점과 궤도 선 (더하기 섞기)
 */

export const BODY_VS = FULLSCREEN_VS;

export const BODY_FS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
out vec4 o;
${GLSL_RAY}
${GLSL_NOISE}
uniform int uKind;      // 0 태양 1 지구 2 달 3 화성 4 목성 5 토성 6 별 7 프록시마
uniform vec3 uLight;    // 행성을 비추는 햇빛 방향
uniform float uTime, uRot, uFlare;
uniform vec3 uColor;    // 별 색 (흑체)
uniform sampler2D uLand;
uniform vec4 uSat[3]; uniform int uSatN;     // 위성 (위치, 반지름)
uniform float uOrb[3]; uniform int uOrbN;    // 궤도 원 반지름 (y=0 평면)
uniform vec2 uHZ;                            // 생명 가능 지대 (안, 밖)
uniform float uCmp;                          // 태양 크기 비교 원 (반지름, 0이면 없음)
const float PI = 3.14159265;
vec3 rotY(vec3 p, float a){ float c=cos(a), s=sin(a); return vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z); }

vec3 starSurface(vec3 n, vec3 d, vec3 base, float scale, float spots){
  float mu = max(dot(n, -d), 0.0);
  float limb = 0.3 + 0.7*pow(mu, 0.6);
  vec3 q = rotY(n, uRot);
  vec2 c = cells(q*scale + vec3(0.0, uTime*0.04, 0.0));
  float gran = smoothstep(0.0, 0.4, c.y - c.x);
  float big = fbm3(q*3.0 + uTime*0.01);
  vec3 col = base*(0.8 + 0.22*gran + 0.14*big);
  // 흑점 — 적도 양쪽 띠(위도 5~35°)에만
  if(spots > 0.0){
    float lat = abs(q.y);
    float band = smoothstep(0.06, 0.15, lat)*smoothstep(0.6, 0.45, lat);
    float s = smoothstep(0.74, 0.8, fbm3(q*5.5 + 3.0))*band*spots;
    float pen = smoothstep(0.7, 0.74, fbm3(q*5.5 + 3.0))*band*spots;
    col *= 1.0 - 0.45*pen - 0.5*s;
  }
  return col*limb + base*0.15*(1.0-mu)*vec3(1.0,0.5,0.2);
}

vec3 planetBase(vec3 q, out float spec){
  spec = 0.0;
  float lat = asin(clamp(q.y, -1.0, 1.0)); float lon = atan(q.x, q.z);
  if(uKind == 1){
    float land = texture(uLand, vec2(lon/(2.0*PI)+0.5, 0.5 - lat/PI)).r;
    float aL = abs(degrees(lat));
    vec3 l = mix(vec3(0.2,0.4,0.16), vec3(0.75,0.64,0.44), smoothstep(0.55,0.75,fbm3(q*6.0))*smoothstep(40.0,18.0,aL)*smoothstep(5.0,15.0,aL));
    vec3 sea = mix(vec3(0.03,0.15,0.36), vec3(0.06,0.3,0.5), fbm3(q*8.0));
    vec3 c = mix(sea, l, smoothstep(0.35,0.65,land));
    c = mix(c, vec3(0.93,0.95,0.98), smoothstep(64.0, 70.0, aL));
    spec = 1.0 - smoothstep(0.3, 0.6, land);
    float cl = smoothstep(0.55, 0.78, fbm(q*4.0 + vec3(uTime*0.01, 0.0, 0.0)));
    return mix(c, vec3(1.0), cl*0.9);
  }
  if(uKind == 2){
    float m = fbm3(q*2.5);
    vec3 c = mix(vec3(0.34,0.34,0.36), vec3(0.72,0.71,0.68), smoothstep(0.42,0.6,m));
    vec2 cr = cells(q*9.0); float rim = smoothstep(0.05,0.0,abs(cr.x-0.3))*0.25; float pit = smoothstep(0.3,0.0,cr.x)*0.12;
    vec2 cr2 = cells(q*22.0); rim += smoothstep(0.05,0.0,abs(cr2.x-0.28))*0.12;
    return c*(1.0 - pit) + rim;
  }
  if(uKind == 3){
    float m = fbm(q*3.0);
    vec3 c = mix(vec3(0.72,0.36,0.2), vec3(0.95,0.62,0.38), m);
    // 시르티스 대지 같은 어두운 무늬
    c *= 0.75 + 0.35*smoothstep(0.35, 0.6, fbm3(q*1.6+7.0));
    // 마리너스 협곡: 남위 8° 부근, 서경 30~90°에 길게
    float dlat = degrees(lat) + 8.0; float L = degrees(lon);
    float vm = exp(-dlat*dlat/3.0)*smoothstep(-100.0,-85.0,L)*smoothstep(-25.0,-40.0,L);
    c *= 1.0 - 0.55*vm;
    // 올림푸스 산 (18.6°N, 133.8°W): 둥근 방패 화산과 칼데라
    float dO = distance(vec2(degrees(lat), L), vec2(18.6, -133.8));
    c = mix(c, vec3(0.78,0.5,0.32), smoothstep(9.0, 4.0, dO)) * (1.0 - 0.4*smoothstep(1.2, 0.5, dO));
    // 극관
    c = mix(c, vec3(0.95,0.94,0.92), smoothstep(73.0, 79.0, abs(degrees(lat)) + 3.0*fbm3(q*6.0)));
    return c;
  }
  if(uKind == 4){
    float y = q.y + 0.04*fbm(q*vec3(3.0,8.0,3.0) + vec3(uTime*0.02,0.0,0.0));
    float b = sin(y*22.0)*0.5+0.5;
    vec3 c = mix(vec3(0.78,0.62,0.48), vec3(0.95,0.9,0.82), b);
    c = mix(c, vec3(0.6,0.42,0.3), smoothstep(0.5,0.9, sin(y*9.0+1.0))*0.5);
    // 대적점 (남위 22°)
    vec2 g = vec2((lon - 0.6)/0.22, (degrees(lat)+22.0)/5.5);
    float gr = length(g);
    float sw = fbm3(vec3(g*1.5, uTime*0.05));
    c = mix(c, vec3(0.78,0.36,0.24)*(0.85+0.3*sw), smoothstep(1.0, 0.7, gr));
    return c;
  }
  // 토성
  float y = q.y + 0.02*fbm3(q*vec3(3.0,10.0,3.0));
  return mix(vec3(0.82,0.72,0.52), vec3(0.95,0.9,0.75), sin(y*18.0)*0.5+0.5);
}

void main(){
  vec3 d = camRay();
  vec3 col = starfield(d)*0.9;
  float tBody = sphereHit(uEye, d, vec3(0.0), 1.0);
  bool emissive = uKind == 0 || uKind == 6 || uKind == 7;
  // 궤도 원·생명 가능 지대 (y = 0 평면)
  float tp = abs(d.y) > 1e-4 ? -uEye.y/d.y : -1.0;
  vec3 planeCol = vec3(0.0); float planeA = 0.0;
  if(tp > 0.0 && (tBody < 0.0 || tp < tBody)){
    vec3 p = uEye + d*tp; float r = length(p.xz);
    float px = tp*uTan*2.0/uRes.y*1.6;
    if(uHZ.y > 0.0 && r > uHZ.x && r < uHZ.y){ planeCol += vec3(0.2,0.8,0.45)*(0.07 + 0.25*(smoothstep(px*3.0,0.0,abs(r-uHZ.x)) + smoothstep(px*3.0,0.0,abs(r-uHZ.y)))); planeA = 1.0; }
    for(int i=0;i<3;i++) if(i < uOrbN){ float w = 1.0 - smoothstep(0.0, px, abs(r - uOrb[i])); planeCol += vec3(0.65,0.75,1.0)*0.75*w; }
    // 토성 고리 (C·B·카시니 간극·A, 행성 반지름 단위)
    if(uKind == 5 && r > 1.24 && r < 2.27){
      float a = r < 1.53 ? 0.25 : (r < 1.95 ? 0.95 : (r < 2.03 ? 0.08 : 0.7));
      a *= 0.75 + 0.25*sin(r*180.0)*sin(r*53.0);
      if(r > 2.21 && r < 2.225) a = 0.05; // 엥케 간극
      vec3 rc = mix(vec3(0.75,0.68,0.55), vec3(0.95,0.9,0.8), smoothstep(1.5, 2.0, r));
      // 행성 그림자
      float sh = sphereHit(p, uLight, vec3(0.0), 1.0) > 0.0 ? 0.15 : 1.0;
      planeCol = rc*sh*(0.35 + 0.65*abs(uLight.y)*3.0 + 0.3); planeA = a;
      col = mix(col, planeCol, a); planeA = 0.0; planeCol = vec3(0.0);
    }
  }
  col += planeCol;
  if(tBody > 0.0){
    vec3 p = uEye + d*tBody; vec3 n = normalize(p);
    vec3 c;
    if(uKind == 0) c = starSurface(n, d, vec3(1.0,0.72,0.36)*1.5, 55.0, 1.0);
    else if(uKind == 6) c = starSurface(n, d, uColor*1.2, 48.0, 0.0);
    else if(uKind == 7){
      c = starSurface(n, d, uColor*1.5, 30.0, 0.6);
      // 섬광: 밝은 반점이 번쩍
      float fl = smoothstep(0.78, 0.9, fbm3(rotY(n, uRot)*4.0 + floor(uTime*0.5)))*uFlare;
      c += vec3(1.0,0.85,0.75)*fl*1.6;
    } else {
      vec3 q = rotY(n, uRot);
      float spec;
      vec3 base = planetBase(q, spec);
      float diff = max(dot(n, uLight), 0.0);
      float shade = diff;
      // 토성: 고리 그림자
      if(uKind == 5 && abs(uLight.y) > 1e-3){
        float t = -p.y/uLight.y; if(t > 0.0){ float rr = length((p + uLight*t).xz); if(rr > 1.24 && rr < 2.27) shade *= rr < 1.95 && rr > 1.53 ? 0.35 : 0.65; }
      }
      c = base*(0.02 + 1.05*shade);
      if(uKind == 1){
        vec3 h = normalize(uLight - d); c += vec3(1.0,0.9,0.75)*pow(max(dot(n,h),0.0), 80.0)*0.5*spec*step(0.0, diff);
        c += vec3(0.3,0.55,1.0)*pow(1.0-max(dot(n,-d),0.0), 3.0)*0.6*smoothstep(-0.2,0.4,dot(n,uLight));
      }
      if(uKind == 3) c += vec3(0.9,0.5,0.3)*pow(1.0-max(dot(n,-d),0.0), 4.0)*0.25*smoothstep(-0.2,0.4,dot(n,uLight));
    }
    col = c;
  } else if(emissive){
    // 코로나·광구 바깥 빛 · 태양은 홍염
    vec3 oc = -uEye; float tc = dot(oc, d); float b = length(oc - d*tc);
    if(tc > 0.0){
      vec3 base = uKind == 0 ? vec3(1.0,0.7,0.35) : uColor;
      col += base*(uKind == 0 ? exp(-(b-1.0)*7.0)*0.9 + exp(-(b-1.0)*1.6)*0.18 : exp(-(b-1.0)*9.0)*0.6 + exp(-(b-1.0)*2.5)*0.08);
      if(uKind == 0 && b < 1.35){
        vec3 pc = normalize(uEye + d*tc);
        float ang = atan(pc.y, pc.x);
        float pr = fbm3(vec3(ang*3.0, (b-1.0)*9.0, uTime*0.05));
        float loopy = smoothstep(0.62, 0.8, pr)*smoothstep(1.32, 1.02, b);
        col += vec3(1.0,0.35,0.25)*loopy*1.4;
      }
      if(uKind == 7) col += uColor*exp(-(b-1.0)*3.0)*uFlare*0.6;
    }
  } else {
    // 행성 대기 테두리
    vec3 oc = -uEye; float tc = dot(oc, d); float b = length(oc - d*tc);
    if(tc > 0.0 && (uKind == 1 || uKind == 3)){
      vec3 pc = normalize(uEye + d*tc);
      col += (uKind == 1 ? vec3(0.3,0.55,1.0) : vec3(0.9,0.55,0.35))*exp(-(b-1.0)*(uKind==1 ? 30.0 : 45.0))*0.8*smoothstep(-0.3, 0.5, dot(pc, uLight));
    }
  }
  // 위성 (회색 바위)
  for(int i=0;i<3;i++){
    if(i >= uSatN) break;
    float t = sphereHit(uEye, d, uSat[i].xyz, uSat[i].w);
    if(t > 0.0 && (tBody < 0.0 || t < tBody)){
      vec3 n = normalize(uEye + d*t - uSat[i].xyz);
      vec3 base = uKind == 7 ? vec3(0.55,0.42,0.38) : vec3(0.5,0.46,0.43);
      base *= 0.8 + 0.4*fbm3(n*4.0 + float(i)*5.0);
      vec3 L = uKind == 7 ? normalize(-uSat[i].xyz) : uLight;
      col = base*(0.03 + max(dot(n, L), 0.0));
    }
  }
  // 태양 크기 비교 (점선 원, 화면에 평행)
  if(uCmp > 0.0){
    vec3 oc = -uEye; float tc = dot(oc, d); float b = length(oc - d*tc);
    float px = length(uEye)*uTan*2.0/uRes.y*1.4;
    float ang = atan(dot(d, uUp), dot(d, uRight));
    float dash = step(0.5, fract(ang*24.0/PI));
    col = mix(col, vec3(1.0,0.85,0.4), (1.0 - smoothstep(0.0, px, abs(b - uCmp)))*dash*0.9);
  }
  o = vec4(1.0 - exp(-col*1.25), 1.0);
}
`;

export const NEB_FS = /* glsl */ `#version 300 es
precision highp float; precision highp int;
out vec4 o;
${GLSL_RAY}
${GLSL_NOISE}
uniform int uNeb;    // 0 오리온 1 고리 2 게
uniform float uTime;
// 빛내는 양(em, 색 포함)과 빛을 가리는 먼지(ab)
void sampleNeb(vec3 p, out vec3 em, out float ab){
  float r = length(p);
  em = vec3(0.0); ab = 0.0;
  if(uNeb == 0){
    // 오리온: 가운데 뜨거운 별 쪽이 파이고(공동) 바깥 벽이 붉게 빛남, 어두운 먼지 줄기
    vec3 q = p + vec3(0.0, 0.0, uTime*0.01);
    float n = fbm(q*1.2);
    float n2 = fbm3(q*3.4 + 5.0);
    float cloud = smoothstep(0.36, 0.72, n + 0.3*n2 - 0.1*r) * smoothstep(2.3, 0.5, r);
    float core = exp(-r*r*2.2);
    vec3 ha = vec3(1.0, 0.18, 0.28);
    vec3 o3 = vec3(0.25, 0.95, 0.85);
    em = cloud*mix(ha, o3, core*0.85)*(1.4 + 3.5*core) + vec3(1.0,0.95,0.85)*core*core*0.6;
    float dust = smoothstep(0.56, 0.72, fbm3(p*1.7 + vec3(11.0, 3.0, 7.0))) * smoothstep(0.3, 1.2, r);
    ab = dust*2.2 + cloud*0.3;
  } else if(uNeb == 1){
    // 고리: 기울어진 원통 껍질 — 안쪽 [O III] 청록, 바깥 Hα 빨강, 가운데는 거의 비어 있음
    vec3 q = vec3(p.x, p.y, p.z*1.6);
    float rr = length(q.xy);
    float n = fbm3(q*3.2);
    float wall = exp(-pow((rr - 1.0 - 0.1*n)/0.2, 2.0)) * exp(-q.z*q.z*0.9);
    float halo = exp(-pow((rr - 1.55)/0.25, 2.0))*0.12*(0.6 + n);
    vec3 c = mix(vec3(0.2, 0.9, 0.85), vec3(1.0, 0.25, 0.3), smoothstep(0.85, 1.15, rr + 0.12*n));
    em = (wall*(0.7 + 0.6*n) + halo)*c*1.6 + vec3(0.15,0.55,0.6)*exp(-rr*rr*1.6)*0.25*exp(-q.z*q.z);
    ab = wall*0.5;
  } else {
    // 게: 붉은 필라멘트 그물 + 가운데 푸른 싱크로트론 안개
    vec3 q = vec3(p.x*0.78, p.y, p.z*0.9);
    float rr = length(q);
    float edge = smoothstep(1.75, 0.9, rr + 0.25*fbm3(q*1.8));
    float f1 = 1.0 - abs(fbm(q*2.2 + 3.0)*2.0 - 1.0);
    float fil = pow(f1, 9.0);
    float sync = exp(-rr*rr*1.4);
    em = edge*(fil*vec3(1.0, 0.42, 0.25)*3.2 + fil*fil*vec3(0.6, 1.0, 0.5)*1.5 + sync*vec3(0.35, 0.5, 1.0)*0.45);
    ab = edge*fil*0.8;
  }
}
void main(){
  vec3 d = camRay();
  vec3 col = starfield(d)*0.7;
  vec3 oc = uEye; float b = dot(oc, d); float c = dot(oc, oc) - 2.4*2.4; float h = b*b - c;
  if(h > 0.0){
    float t0 = max(0.0, -b - sqrt(h)), t1 = -b + sqrt(h);
    const int STEPS = 64;
    float dt = (t1 - t0)/float(STEPS);
    float T = 1.0; vec3 acc = vec3(0.0);
    float jit = hash12(gl_FragCoord.xy)*dt;
    for(int i=0;i<STEPS;i++){
      vec3 p = uEye + d*(t0 + jit + dt*float(i));
      vec3 em; float ab;
      sampleNeb(p, em, ab);
      acc += T*em*dt*0.55;
      T *= exp(-ab*dt);
      if(T < 0.02) break;
    }
    col = col*T + acc;
    vec3 cs = uNeb == 0 ? vec3(0.9,0.95,1.0) : (uNeb == 1 ? vec3(0.85,0.9,1.0) : vec3(0.7,0.8,1.0));
    vec3 pc = uEye + d*(-b); float bb = length(pc);
    float pulse = uNeb == 2 ? 0.55 + 0.45*step(0.5, fract(uTime*2.0)) : 1.0;
    col += cs*(exp(-bb*bb*2500.0)*2.0 + exp(-bb*40.0)*0.3)*pulse;
    if(uNeb == 0){
      // 사다리꼴 성단 네 별
      for(int k=0;k<4;k++){
        vec3 sp = vec3(float(k%2)*0.09-0.04, float(k/2)*0.08-0.03, 0.02*float(k));
        float tt = dot(sp - uEye, d); float e = length(uEye + d*tt - sp);
        col += vec3(0.85,0.9,1.0)*exp(-e*e*6000.0)*1.6;
      }
    }
  }
  o = vec4(1.0 - exp(-col*1.2), 1.0);
}
`;

export const PTS_VS = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aC;
layout(location=2) in vec2 aSB; // 크기, 밝기
uniform mat4 uVP; uniform float uDpr; uniform float uScale; uniform mat3 uRotM;
out vec3 vC; out float vB;
void main(){
  vec4 c = uVP*vec4(uRotM*aP, 1.0);
  gl_Position = c;
  gl_PointSize = max(1.0, aSB.x*uDpr*uScale*clamp(6.0/c.w, 0.6, 2.2));
  vC = aC; vB = aSB.y;
}
`;

export const PTS_FS = /* glsl */ `#version 300 es
precision highp float;
in vec3 vC; in float vB; out vec4 o;
uniform int uLine;
void main(){
  if(uLine == 1){ o = vec4(vC*vB, 1.0); return; }
  vec2 q = gl_PointCoord*2.0-1.0; float r = dot(q,q);
  if(r > 1.0) discard;
  float core = exp(-r*7.0); float halo = exp(-r*2.2)*0.35;
  o = vec4(vC*(core + halo)*vB, 1.0);
}
`;

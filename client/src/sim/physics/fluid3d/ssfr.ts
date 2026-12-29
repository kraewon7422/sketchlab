/**
 * 화면 공간 유체 그리기 (Screen-Space Fluid Rendering — Simon Green, NVIDIA GDC 2010; van der Laan et al. 2009)
 * + 좁은 범위 필터 (Truong & Yuksel, "A Narrow-Range Filter for Screen-Space Fluid Rendering", I3D 2018).
 *   1) 입자를 구 임포스터로 그려 "눈에서의 깊이"만 텍스처에 남긴다 (+ 빠르기). 화면 해상도가 높으면(폰 dpr 2–3)
 *      CSS 픽셀 해상도로 줄여 그린다 → 흐림 비용이 dpr² 만큼 준다.
 *   2) 좁은 범위 필터: 가운데 깊이 ±μ 안의 표본만 섞고, 뒤쪽(더 먼) 표본은 +μ 로 눌러 넣는다 → 입자 알갱이가 사라지고
 *      앞뒤 물덩어리 경계는 번지지 않는다. 가로·세로를 두 번씩 (흐림 폭 = 화면 속 입자 지름에 맞춤).
 *   3) 두께 패스(더하기 섞기, 가우스 원반) → 비어–람베르트 흡수: 얇은 곳은 투명하고 밝게, 두꺼운 곳은 진하게.
 *   4) 흐린 깊이로 표면 위치·법선을 되살려 칠한다: 프레넬 반사(하늘색) + 하이라이트 + 흡수 색 + 빠른 곳 거품.
 *      반투명으로 섞어 물속에 잠긴 물체·바닥 격자가 비쳐 보인다.
 *   float 렌더 타깃(EXT_color_buffer_float)이 없으면 구 임포스터로 바로 그린다 (모양은 알갱이지만 동작은 같다).
 */

const QUAD_VS = `#version 300 es
in vec2 q; out vec2 uv; void main(){ uv = q*0.5+0.5; gl_Position = vec4(q,0.0,1.0); }`;

const SPH_VS = `#version 300 es
in vec3 pos; in float spd;
uniform mat4 mvp; uniform mat4 mv; uniform float psize; uniform float rad;
out float vSpd; out vec3 vEye;
void main(){
  vec4 e = mv * vec4(pos,1.0);
  vEye = e.xyz; vSpd = spd;
  gl_Position = mvp * vec4(pos,1.0);
  gl_PointSize = psize * rad / -e.z;
}`;

/** 1) 깊이 패스: r = 눈 깊이(양수), g = 빠르기 */
const DEPTH_FS = `#version 300 es
precision highp float;
in float vSpd; in vec3 vEye;
uniform mat4 proj; uniform float rad;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord*2.0-1.0; c.y = -c.y;
  float r2 = dot(c,c); if(r2>1.0) discard;
  vec3 p = vEye + vec3(c, sqrt(1.0-r2))*rad;
  vec4 cl = proj*vec4(p,1.0); gl_FragDepth = cl.z/cl.w*0.5+0.5;
  o = vec4(-p.z, vSpd, 0.0, 1.0);
}`;

/** 두께 패스: 가우스 원반을 더해 쌓는다 (가장자리가 부드러워 알갱이 무늬가 덜 보인다) */
const THICK_FS = `#version 300 es
precision highp float;
uniform float rad;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord*2.0-1.0;
  float r2 = dot(c,c); if(r2>1.0) discard;
  o = vec4(exp(-2.5*r2)*rad*1.6, 0.0, 0.0, 1.0);
}`;

/** 2) 좁은 범위 필터 (한 방향). μ = 섞는 깊이 범위 (m) */
const BLUR_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D t; uniform vec2 dir; uniform float mu;
out vec4 o;
void main(){
  vec4 c0 = texture(t, uv);
  float d = c0.r;
  if(d <= 0.0){ o = c0; return; }
  float sum = 0.0, ws = 0.0, sp = c0.g;
  for(int i=-12;i<=12;i++){
    float w = exp(-float(i*i)/50.0);
    vec4 s = texture(t, uv + dir*float(i));
    float z = s.r;
    if(z <= 0.0) continue;                          // 바깥(배경)은 섞지 않는다
    else if(z > d + mu) z = d + mu;                 // 뒤쪽 물덩어리: 눌러 넣는다
    else if(z < d - mu) continue;                   // 앞쪽 물덩어리: 다른 면 → 섞지 않는다
    else sp = max(sp, s.g);
    sum += z*w; ws += w;
  }
  o = vec4(sum/ws, sp, 0.0, 1.0);
}`;

/** 두께는 그냥 가우스 흐림 */
const TBLUR_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D t; uniform vec2 dir;
out vec4 o;
void main(){
  float sum = 0.0, ws = 0.0;
  for(int i=-6;i<=6;i++){ float w = exp(-float(i*i)/18.0); sum += texture(t, uv+dir*float(i)).r*w; ws += w; }
  o = vec4(sum/ws,0.0,0.0,1.0);
}`;

/** 3) 칠하기 — 미리 곱한 알파(premultiplied)로 내보낸다 */
const SHADE_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D t; uniform sampler2D th;
uniform mat4 proj; uniform vec2 texel; uniform float tanH; uniform float asp;
uniform vec3 col; uniform float foam; uniform float clarity; uniform float opac;
out vec4 o;
vec3 eyeAt(vec2 u, float d){ vec2 n = u*2.0-1.0; return vec3(n.x*tanH*asp*d, n.y*tanH*d, -d); }
void main(){
  float d = texture(t, uv).r;
  if(d <= 0.0) discard;
  vec3 P = eyeAt(uv, d);
  vec2 ex = vec2(texel.x,0.0), ey = vec2(0.0,texel.y);
  float dr = texture(t, uv+ex).r, dl = texture(t, uv-ex).r;
  float du = texture(t, uv+ey).r, dd = texture(t, uv-ey).r;
  vec3 ddx = dr>0.0 ? eyeAt(uv+ex, dr)-P : P-eyeAt(uv-ex, dl);
  vec3 ddx2 = dl>0.0 ? P-eyeAt(uv-ex, dl) : ddx;
  if(abs(ddx2.z) < abs(ddx.z)) ddx = ddx2;
  vec3 ddy = du>0.0 ? eyeAt(uv+ey, du)-P : P-eyeAt(uv-ey, dd);
  vec3 ddy2 = dd>0.0 ? P-eyeAt(uv-ey, dd) : ddy;
  if(abs(ddy2.z) < abs(ddy.z)) ddy = ddy2;
  vec3 N = normalize(cross(ddx, ddy));
  vec3 V = normalize(-P);
  vec3 L = normalize(vec3(0.4, 0.85, 0.45));
  float thick = texture(th, uv).r;
  // 비어–람베르트: 빛깔별 흡수 (색 col 이 아닌 빛을 먹는다) + 전체 불투명도
  vec3 trans = exp(-(1.0-col)*thick*clarity);
  float alpha = 1.0 - exp(-thick*opac);
  vec3 body = mix(col*0.78, mix(col, vec3(1.0), 0.6), trans);
  float diff = max(dot(N,L),0.0);
  vec3 H = normalize(L+V);
  float spec = pow(max(dot(N,H),0.0), 120.0);
  float fr = 0.03 + 0.97*pow(1.0-max(dot(N,V),0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(vec3(0.86,0.9,0.95), vec3(0.55,0.7,0.92), clamp(R.y*0.5+0.5,0.0,1.0));
  vec3 c = body*(0.62+0.38*diff);
  c = mix(c, sky, fr*0.75);
  float sp = texture(t, uv).g;
  float fm = clamp((sp-1.2)*foam, 0.0, 0.7);
  c = mix(c, vec3(0.97,0.99,1.0), fm);
  // 가장자리(얇은 곳)는 서서히 사라지게 — 실루엣의 입자 알갱이 톱니가 안 보이게
  float edge = smoothstep(0.003, 0.03, thick);
  float a = clamp(max(alpha, fr*0.9) + fm, 0.0, 1.0) * edge;
  vec4 cl = proj*vec4(P,1.0); gl_FragDepth = cl.z/cl.w*0.5+0.5;
  o = vec4(c*a + vec3(spec*0.9*edge), a);
}`;

/** 모자랄 때(실수 렌더 타깃 없음) · 장애물·물체: 공처럼 바로 칠하기 */
const BALL_FS = `#version 300 es
precision highp float;
in float vSpd; in vec3 vEye;
uniform vec3 col; uniform mat4 proj; uniform float foam; uniform float rad; uniform float glow;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord*2.0-1.0; c.y = -c.y;
  float r2 = dot(c,c); if(r2>1.0) discard;
  vec3 n = vec3(c, sqrt(1.0-r2));
  vec3 p = vEye + n*rad;
  vec4 cl = proj*vec4(p,1.0); gl_FragDepth = cl.z/cl.w*0.5+0.5;
  vec3 L = normalize(vec3(0.35,0.8,0.5));
  float d = max(dot(n,L),0.0);
  float s = pow(max(dot(reflect(-L,n),vec3(0,0,1)),0.0),40.0);
  vec3 base = mix(col, vec3(0.93,0.97,1.0), clamp(vSpd*foam,0.0,0.75));
  vec3 c3 = base*(0.42+0.58*d) + vec3(1.0)*s*0.55;
  // 고른 물체: 가장자리를 파랗게 빛나게
  float rim = pow(1.0-n.z, 1.5);
  c3 = mix(c3, vec3(0.15,0.45,0.95), glow*clamp(rim*2.0+0.35,0.0,1.0));
  o = vec4(c3, 1.0);
}`;

const LINE_VS = `#version 300 es
in vec3 pos; uniform mat4 mvp; void main(){ gl_Position = mvp*vec4(pos,1.0); }`;
const LINE_FS = `#version 300 es
precision mediump float; uniform vec4 col; out vec4 o; void main(){ o = col; }`;

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.bindAttribLocation(p, 0, "pos");
  gl.bindAttribLocation(p, 1, "spd");
  gl.bindAttribLocation(p, 0, "q");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  r: number;
  color?: [number, number, number];
  /** 고른 것 (파란 테두리) */
  sel?: boolean;
}

export interface FrameInput {
  proj: Float32Array;
  view: Float32Array;
  mvp: Float32Array;
  /** 세로 화각의 반의 tan */
  tanH: number;
  pos: Float32Array;
  spd: Float32Array;
  n: number;
  rad: number;
  color: [number, number, number];
  foam: number;
  /** 맑기: 작을수록 투명 (물 ≈ 7, 꿀 ≈ 30) — 빛깔별 흡수 세기 (1/m) */
  clarity: number;
  /** 불투명도 (1/m): 두께 1/opac 에서 63 % 가린다 (물 ≈ 9, 꿀·용암 ≈ 60) */
  opac?: number;
  spheres: Ball[];
  lines: {
    start: number;
    count: number;
    color: [number, number, number, number];
  }[];
}

export class FluidRenderer {
  readonly smooth: boolean;
  private gl: WebGL2RenderingContext;
  private pDepth: WebGLProgram | null = null;
  private pThick: WebGLProgram | null = null;
  private pBlur: WebGLProgram | null = null;
  private pTBlur: WebGLProgram | null = null;
  private pShade: WebGLProgram | null = null;
  private pBall: WebGLProgram;
  private pLine: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private posBuf: WebGLBuffer;
  private spdBuf: WebGLBuffer;
  private lvao: WebGLVertexArrayObject;
  private qvao: WebGLVertexArrayObject;
  private bufs: WebGLBuffer[] = [];
  private tA: Target | null = null;
  private tB: Target | null = null;
  private tT: Target | null = null;
  private tT2: Target | null = null;
  private depthRb: WebGLRenderbuffer | null = null;
  private linear: boolean;
  /** 흐림용 타깃 크기 (화면보다 작을 수 있다) */
  private w = 0;
  private h = 0;
  private uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private one = new Float32Array(3);
  private zero1 = new Float32Array(1);

  constructor(gl: WebGL2RenderingContext, lines: Float32Array) {
    this.gl = gl;
    this.smooth = !!gl.getExtension("EXT_color_buffer_float");
    // 32비트 실수 텍스처의 선형 보간 — 있으면 작은 깊이 텍스처를 화면 크기로 매끈하게 늘린다
    this.linear = !!gl.getExtension("OES_texture_float_linear");
    this.pBall = program(gl, SPH_VS, BALL_FS);
    this.pLine = program(gl, LINE_VS, LINE_FS);
    if (this.smooth) {
      this.pDepth = program(gl, SPH_VS, DEPTH_FS);
      this.pThick = program(gl, SPH_VS, THICK_FS);
      this.pBlur = program(gl, QUAD_VS, BLUR_FS);
      this.pTBlur = program(gl, QUAD_VS, TBLUR_FS);
      this.pShade = program(gl, QUAD_VS, SHADE_FS);
    }
    const buf = () => {
      const b = gl.createBuffer()!;
      this.bufs.push(b);
      return b;
    };
    this.posBuf = buf();
    this.spdBuf = buf();
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spdBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
    this.lvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.lvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf());
    gl.bufferData(gl.ARRAY_BUFFER, lines, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.qvao = gl.createVertexArray()!;
    gl.bindVertexArray(this.qvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  /** 균일 변수 위치 (프로그램마다 한 번만 찾는다) */
  private u(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let m = this.uniforms.get(p);
    if (!m) this.uniforms.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name) ?? null;
  }

  private target(fmt: "rg" | "r"): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (fmt === "rg") gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, this.w, this.h, 0, gl.RG, gl.FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, this.w, this.h, 0, gl.RED, gl.FLOAT, null);
    // 32비트 실수 텍스처는 확장이 없으면 선형 보간이 안 된다 → NEAREST
    const filt = this.linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex };
  }

  private freeTargets(): void {
    const gl = this.gl;
    for (const t of [this.tA, this.tB, this.tT, this.tT2]) {
      if (!t) continue;
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    if (this.depthRb) gl.deleteRenderbuffer(this.depthRb);
  }

  private resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.freeTargets();
    this.w = w;
    this.h = h;
    const gl = this.gl;
    this.tA = this.target("rg");
    this.depthRb = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    this.tB = this.target("rg");
    this.tT = this.target("r");
    this.tT2 = this.target("r");
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawPoints(p: WebGLProgram, f: FrameInput, psize: number, pos: Float32Array, spd: Float32Array, n: number, rad: number): void {
    const gl = this.gl;
    gl.useProgram(p);
    gl.uniformMatrix4fv(this.u(p, "mvp"), false, f.mvp);
    gl.uniformMatrix4fv(this.u(p, "mv"), false, f.view);
    gl.uniformMatrix4fv(this.u(p, "proj"), false, f.proj);
    gl.uniform1f(this.u(p, "psize"), psize);
    gl.uniform1f(this.u(p, "rad"), rad);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pos.subarray(0, n * 3), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spdBuf);
    gl.bufferData(gl.ARRAY_BUFFER, spd.subarray(0, n), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, n);
  }

  /**
   * W×H 화면에 그린다. scale: 흐림 타깃 해상도 배율 (폰 dpr 2 → 0.5 로 CSS 픽셀만큼만)
   */
  render(f: FrameInput, W: number, H: number, scale = 1): void {
    const gl = this.gl;
    const psize = (H / (2 * f.tanH)) * 2;
    // 화면: 배경 · 선 · 장애물·물체 구
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(1, 1, 1, 1); // 종이와 같은 흰 바탕 (기존 그림처럼 틀 없이)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pLine);
    gl.uniformMatrix4fv(this.u(this.pLine, "mvp"), false, f.mvp);
    gl.bindVertexArray(this.lvao);
    for (const l of f.lines) {
      gl.uniform4f(this.u(this.pLine, "col"), ...l.color);
      gl.drawArrays(gl.LINES, l.start, l.count);
    }
    // 장애물·물체: 공처럼
    gl.useProgram(this.pBall);
    gl.uniform1f(this.u(this.pBall, "foam"), 0);
    for (const s of f.spheres) {
      const c = s.color ?? [0.58, 0.61, 0.66];
      gl.useProgram(this.pBall);
      gl.uniform3f(this.u(this.pBall, "col"), c[0], c[1], c[2]);
      gl.uniform1f(this.u(this.pBall, "glow"), s.sel ? 0.85 : 0);
      this.one[0] = s.x;
      this.one[1] = s.y;
      this.one[2] = s.z;
      this.drawPoints(this.pBall, f, psize, this.one, this.zero1, 1, s.r);
    }
    gl.uniform1f(this.u(this.pBall, "glow"), 0);
    if (!this.smooth || !this.pDepth || !this.pThick || !this.pBlur || !this.pTBlur || !this.pShade) {
      gl.useProgram(this.pBall);
      gl.uniform3f(this.u(this.pBall, "col"), ...f.color);
      gl.uniform1f(this.u(this.pBall, "foam"), f.foam * 0.3);
      this.drawPoints(this.pBall, f, psize, f.pos, f.spd, f.n, f.rad);
      return;
    }
    const w = Math.max(16, Math.round(W * scale));
    const h = Math.max(16, Math.round(H * scale));
    const psz = psize * (h / H);
    this.resize(w, h);
    const A = this.tA!;
    const B = this.tB!;
    // 1) 깊이
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.fb);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    this.drawPoints(this.pDepth, f, psz, f.pos, f.spd, f.n, f.rad);
    // 두께 (더하기, 깊이 검사 없음)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tT!.fb);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawPoints(this.pThick, f, psz, f.pos, f.spd, f.n, f.rad * 1.6);
    gl.disable(gl.BLEND);
    // 2) 좁은 범위 필터 — 폭은 화면 속 입자 지름(px)에 맞춘다
    gl.bindVertexArray(this.qvao);
    const pxDiam = (h / (2 * f.tanH)) * (2 * f.rad) / 1.8;
    const blur = (src: Target, dst: Target, dx: number, dy: number, mu: number) => {
      const p = this.pBlur!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.u(p, "t"), 0);
      gl.uniform2f(this.u(p, "dir"), dx, dy);
      gl.uniform1f(this.u(p, "mu"), mu);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // 탭 12개가 입자 지름 1.3배를 덮게 — 두 번째는 좁게 마무리
    const step = Math.max(0.75, (pxDiam * 1.3) / 12);
    const mu = f.rad * 2.2;
    blur(A, B, step / w, 0, mu);
    blur(B, A, 0, step / h, mu);
    blur(A, B, (step * 0.5) / w, 0, mu * 0.6);
    blur(B, A, 0, (step * 0.5) / h, mu * 0.6);
    const tblur = (src: Target, dst: Target, dx: number, dy: number) => {
      const p = this.pTBlur!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.u(p, "t"), 0);
      gl.uniform2f(this.u(p, "dir"), dx, dy);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const ts = Math.max(1, pxDiam / 5);
    tblur(this.tT!, this.tT2!, ts / w, 0);
    tblur(this.tT2!, this.tT!, 0, ts / h);
    // 3) 칠하기 (화면 깊이에 써서 상자 선·물체와 앞뒤가 맞게) — 반투명으로 섞는다
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const s = this.pShade;
    gl.useProgram(s);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.uniform1i(this.u(s, "t"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tT!.tex);
    gl.uniform1i(this.u(s, "th"), 1);
    gl.uniformMatrix4fv(this.u(s, "proj"), false, f.proj);
    // 법선은 흐린 텍스처의 한 칸 간격으로 (선형 보간이 없으면 칸이 보이지 않게 그 크기 그대로)
    gl.uniform2f(this.u(s, "texel"), 1 / w, 1 / h);
    gl.uniform1f(this.u(s, "tanH"), f.tanH);
    gl.uniform1f(this.u(s, "asp"), W / H);
    gl.uniform3f(this.u(s, "col"), ...f.color);
    gl.uniform1f(this.u(s, "foam"), f.foam);
    gl.uniform1f(this.u(s, "clarity"), f.clarity);
    gl.uniform1f(this.u(s, "opac"), f.opac ?? 9);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    const gl = this.gl;
    this.freeTargets();
    for (const b of this.bufs) gl.deleteBuffer(b);
    for (const p of [this.pDepth, this.pThick, this.pBlur, this.pTBlur, this.pShade, this.pBall, this.pLine]) if (p) gl.deleteProgram(p);
  }
}

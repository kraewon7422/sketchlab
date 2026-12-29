/**
 * 화면 공간 유체 그리기 (Screen-Space Fluid Rendering — Simon Green, NVIDIA GDC 2010; van der Laan et al. 2009).
 *   1) 입자를 구 임포스터로 그려 "눈에서의 깊이"만 텍스처에 남긴다 (+ 빠르기)
 *   2) 그 깊이를 양방향 가우스 흐림(가장자리 보존)으로 가로·세로 두 번 → 입자 알갱이가 매끈한 수면이 된다
 *   3) 흐린 깊이로 표면 위치·법선을 되살려 물처럼 칠한다: 프레넬 반사(하늘색) + 하이라이트 + 깊이에 따른 색 + 빠른 곳 거품
 *   두께 패스(더하기 섞기)로 얇은 곳은 밝고 투명하게, 두꺼운 곳은 진하게.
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

/** 두께 패스: 가운데가 두꺼운 원을 더해 쌓는다 */
const THICK_FS = `#version 300 es
precision highp float;
uniform float rad;
out vec4 o;
void main(){
  vec2 c = gl_PointCoord*2.0-1.0;
  float r2 = dot(c,c); if(r2>1.0) discard;
  o = vec4(sqrt(1.0-r2)*rad*2.0, 0.0, 0.0, 1.0);
}`;

/** 2) 양방향 흐림 (깊이 차이가 크면 섞지 않아 앞뒤 물덩어리 경계가 번지지 않는다) */
const BLUR_FS = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D t; uniform vec2 dir; uniform float falloff;
out vec4 o;
void main(){
  vec4 c0 = texture(t, uv);
  float d = c0.r;
  if(d <= 0.0){ o = c0; return; }
  float sum = 0.0, ws = 0.0, sp = c0.g;
  for(int i=-10;i<=10;i++){
    vec4 s = texture(t, uv + dir*float(i));
    if(s.r <= 0.0) continue;
    float w = exp(-float(i*i)/40.0);
    float dz = (s.r - d)*falloff;
    w *= exp(-dz*dz);
    sum += s.r*w; ws += w; sp = max(sp, s.g*w);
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

/** 3) 칠하기 */
const SHADE_FS = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D t; uniform sampler2D th;
uniform mat4 proj; uniform vec2 texel; uniform float tanH; uniform float asp;
uniform vec3 col; uniform float foam; uniform float clarity;
out vec4 o;
vec3 eyeAt(vec2 u, float d){ vec2 n = u*2.0-1.0; return vec3(n.x*tanH*asp*d, n.y*tanH*d, -d); }
void main(){
  float d = texture(t, uv).r;
  if(d <= 0.0) discard;
  vec3 P = eyeAt(uv, d);
  float dr = texture(t, uv+vec2(texel.x,0.0)).r, dl = texture(t, uv-vec2(texel.x,0.0)).r;
  float du = texture(t, uv+vec2(0.0,texel.y)).r, dd = texture(t, uv-vec2(0.0,texel.y)).r;
  vec3 ddx = dr>0.0 ? eyeAt(uv+vec2(texel.x,0.0), dr)-P : P-eyeAt(uv-vec2(texel.x,0.0), dl);
  vec3 ddx2 = dl>0.0 ? P-eyeAt(uv-vec2(texel.x,0.0), dl) : ddx;
  if(abs(ddx2.z) < abs(ddx.z)) ddx = ddx2;
  vec3 ddy = du>0.0 ? eyeAt(uv+vec2(0.0,texel.y), du)-P : P-eyeAt(uv-vec2(0.0,texel.y), dd);
  vec3 ddy2 = dd>0.0 ? P-eyeAt(uv-vec2(0.0,texel.y), dd) : ddy;
  if(abs(ddy2.z) < abs(ddy.z)) ddy = ddy2;
  vec3 N = normalize(cross(ddx, ddy));
  vec3 V = normalize(-P);
  vec3 L = normalize(vec3(0.4, 0.85, 0.45));
  float thick = texture(th, uv).r;
  // 흡수: 두꺼울수록 진하다 (비어–람베르트)
  vec3 absorb = exp(-(1.0-col)*thick*clarity);
  vec3 body = mix(col*0.55, vec3(0.92,0.96,1.0), absorb*0.85);
  float diff = max(dot(N,L),0.0);
  vec3 H = normalize(L+V);
  float spec = pow(max(dot(N,H),0.0), 90.0);
  float fr = 0.03 + 0.97*pow(1.0-max(dot(N,V),0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 sky = mix(vec3(0.86,0.9,0.95), vec3(0.55,0.7,0.92), clamp(R.y*0.5+0.5,0.0,1.0));
  vec3 c = body*(0.55+0.45*diff);
  c = mix(c, sky, fr*0.8) + spec*0.9;
  float sp = texture(t, uv).g;
  c = mix(c, vec3(0.97,0.99,1.0), clamp((sp-1.2)*foam, 0.0, 0.7));
  vec4 cl = proj*vec4(P,1.0); gl_FragDepth = cl.z/cl.w*0.5+0.5;
  o = vec4(c, 1.0);
}`;

/** 모자랄 때(실수 렌더 타깃 없음): 공처럼 바로 칠하기 */
const BALL_FS = `#version 300 es
precision highp float;
in float vSpd; in vec3 vEye;
uniform vec3 col; uniform mat4 proj; uniform float foam; uniform float rad;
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
  o = vec4(base*(0.42+0.58*d) + vec3(1.0)*s*0.55, 1.0);
}`;

const LINE_VS = `#version 300 es
in vec3 pos; uniform mat4 mvp; void main(){ gl_Position = mvp*vec4(pos,1.0); }`;
const LINE_FS = `#version 300 es
precision mediump float; uniform vec4 col; out vec4 o; void main(){ o = col; }`;

function program(
  gl: WebGL2RenderingContext,
  vs: string,
  fs: string,
): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      throw new Error(gl.getShaderInfoLog(s) ?? "shader");
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.bindAttribLocation(p, 0, "pos");
  gl.bindAttribLocation(p, 1, "spd");
  gl.bindAttribLocation(p, 0, "q");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(gl.getProgramInfoLog(p) ?? "link");
  return p;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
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
  /** 맑기: 작을수록 투명 (물 ≈ 9, 꿀 ≈ 30) */
  clarity: number;
  spheres: { x: number; y: number; z: number; r: number }[];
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
  private w = 0;
  private h = 0;

  constructor(gl: WebGL2RenderingContext, lines: Float32Array) {
    this.gl = gl;
    this.smooth = !!gl.getExtension("EXT_color_buffer_float");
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
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  private target(fmt: "rg" | "r"): Target {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (fmt === "rg")
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RG32F,
        this.w,
        this.h,
        0,
        gl.RG,
        gl.FLOAT,
        null,
      );
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R32F,
        this.w,
        this.h,
        0,
        gl.RED,
        gl.FLOAT,
        null,
      );
    // 32비트 실수 텍스처는 선형 보간이 안 될 수 있다 → NEAREST
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      tex,
      0,
    );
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
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      this.depthRb,
    );
    this.tB = this.target("rg");
    this.tT = this.target("r");
    this.tT2 = this.target("r");
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawPoints(p: WebGLProgram, f: FrameInput, psize: number): void {
    const gl = this.gl;
    gl.useProgram(p);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, "mvp"), false, f.mvp);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, "mv"), false, f.view);
    gl.uniformMatrix4fv(gl.getUniformLocation(p, "proj"), false, f.proj);
    gl.uniform1f(gl.getUniformLocation(p, "psize"), psize);
    gl.uniform1f(gl.getUniformLocation(p, "rad"), f.rad);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, f.pos.subarray(0, f.n * 3), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spdBuf);
    gl.bufferData(gl.ARRAY_BUFFER, f.spd.subarray(0, f.n), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, f.n);
  }

  render(f: FrameInput, W: number, H: number): void {
    const gl = this.gl;
    const psize = (H / (2 * f.tanH)) * 2;
    // 화면: 배경 · 선 · 장애물 구
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(1, 1, 1, 1); // 종이와 같은 흰 바탕 (기존 그림처럼 틀 없이)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pLine);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.pLine, "mvp"), false, f.mvp);
    gl.bindVertexArray(this.lvao);
    for (const l of f.lines) {
      gl.uniform4f(gl.getUniformLocation(this.pLine, "col"), ...l.color);
      gl.drawArrays(gl.LINES, l.start, l.count);
    }
    // 장애물: 공처럼 (회색)
    if (f.spheres.length) {
      const sp = new Float32Array(f.spheres.length * 3);
      f.spheres.forEach((s, i) => sp.set([s.x, s.y, s.z], i * 3));
      for (let i = 0; i < f.spheres.length; i++) {
        const one: FrameInput = {
          ...f,
          pos: sp.subarray(i * 3, i * 3 + 3),
          spd: new Float32Array(1),
          n: 1,
          rad: f.spheres[i]!.r,
        };
        gl.useProgram(this.pBall);
        gl.uniform3f(
          gl.getUniformLocation(this.pBall, "col"),
          0.58,
          0.61,
          0.66,
        );
        gl.uniform1f(gl.getUniformLocation(this.pBall, "foam"), 0);
        this.drawPoints(this.pBall, one, psize);
      }
    }
    if (
      !this.smooth ||
      !this.pDepth ||
      !this.pThick ||
      !this.pBlur ||
      !this.pTBlur ||
      !this.pShade
    ) {
      gl.useProgram(this.pBall);
      gl.uniform3f(gl.getUniformLocation(this.pBall, "col"), ...f.color);
      gl.uniform1f(gl.getUniformLocation(this.pBall, "foam"), f.foam * 0.3);
      this.drawPoints(this.pBall, f, psize);
      return;
    }
    this.resize(W, H);
    const A = this.tA!;
    const B = this.tB!;
    // 1) 깊이
    gl.bindFramebuffer(gl.FRAMEBUFFER, A.fb);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    this.drawPoints(this.pDepth, f, psize);
    // 두께 (더하기, 깊이 검사 없음)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tT!.fb);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawPoints(this.pThick, { ...f, rad: f.rad * 1.6 }, psize);
    gl.disable(gl.BLEND);
    // 2) 흐림 (가로 → 세로, 두 번 반복하면 더 매끈)
    gl.bindVertexArray(this.qvao);
    const blur = (src: Target, dst: Target, dx: number, dy: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.useProgram(this.pBlur);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(gl.getUniformLocation(this.pBlur!, "t"), 0);
      gl.uniform2f(gl.getUniformLocation(this.pBlur!, "dir"), dx, dy);
      // 깊이 차이 약 입자 2개 넘게 나면 섞지 않는다
      gl.uniform1f(
        gl.getUniformLocation(this.pBlur!, "falloff"),
        1 / (f.rad * 4),
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // 흐림 폭은 화면 속 입자 크기(지름 px)에 맞춘다
    const pxDiam = (H / (2 * f.tanH)) * (2 * f.rad) / 1.8;
    const step = Math.max(1, pxDiam / 7);
    blur(A, B, step / W, 0);
    blur(B, A, 0, step / H);
    blur(A, B, (step * 0.6) / W, 0);
    blur(B, A, 0, (step * 0.6) / H);
    const tblur = (src: Target, dst: Target, dx: number, dy: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.useProgram(this.pTBlur);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(gl.getUniformLocation(this.pTBlur!, "t"), 0);
      gl.uniform2f(gl.getUniformLocation(this.pTBlur!, "dir"), dx, dy);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    tblur(this.tT!, this.tT2!, 2 / W, 0);
    tblur(this.tT2!, this.tT!, 0, 2 / H);
    // 3) 칠하기 (화면 깊이에 써서 상자 선·장애물과 앞뒤가 맞게)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.enable(gl.DEPTH_TEST);
    const s = this.pShade;
    gl.useProgram(s);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, A.tex);
    gl.uniform1i(gl.getUniformLocation(s, "t"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tT!.tex);
    gl.uniform1i(gl.getUniformLocation(s, "th"), 1);
    gl.uniformMatrix4fv(gl.getUniformLocation(s, "proj"), false, f.proj);
    gl.uniform2f(gl.getUniformLocation(s, "texel"), 1 / W, 1 / H);
    gl.uniform1f(gl.getUniformLocation(s, "tanH"), f.tanH);
    gl.uniform1f(gl.getUniformLocation(s, "asp"), W / H);
    gl.uniform3f(gl.getUniformLocation(s, "col"), ...f.color);
    gl.uniform1f(gl.getUniformLocation(s, "foam"), f.foam);
    gl.uniform1f(gl.getUniformLocation(s, "clarity"), f.clarity);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  dispose(): void {
    const gl = this.gl;
    this.freeTargets();
    for (const b of this.bufs) gl.deleteBuffer(b);
    for (const p of [
      this.pDepth,
      this.pThick,
      this.pBlur,
      this.pTBlur,
      this.pShade,
      this.pBall,
      this.pLine,
    ])
      if (p) gl.deleteProgram(p);
  }
}

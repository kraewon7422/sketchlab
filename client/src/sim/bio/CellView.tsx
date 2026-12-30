import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import { btn, Controls, onBtn, Readout } from "../theorem/kit";
import { buildCell, CELL_PARTS, ORGANELLES, sizeOf, type CellKind, type Mesh } from "./cellMesh";
import { GREY, TopicPills, Toggle } from "./kit";
import type { BioKey, CellState, ViewProps } from "./state";

/**
 * 3D 세포 — 동물 · 식물 · 세균. WebGL2 삼각형 그물 (cellMesh.ts), 끌어서 돌리기 · 두 손가락/Ctrl+휠 확대 · 두드려 소기관 이름과 역할.
 * [자르기]를 켜면 화면 쪽 반을 잘라 속을 본다 (껍질은 가운데에서, 소기관은 조금 앞에서 잘라 단면이 보인다).
 * 고르기는 화면 밖 그림에 소기관 번호 색을 칠해 한 점을 읽는다. 상자가 사라지면 WebGL 문맥을 놓아 준다.
 */

const TOPICS: Array<{ v: BioKey; ko: string; en: string }> = [
  { v: "animalcell", ko: "동물 세포", en: "Animal cell" },
  { v: "plantcell", ko: "식물 세포", en: "Plant cell" },
  { v: "bacterium", ko: "세균", en: "Bacterium" },
];
const kindOf = (k: BioKey): CellKind => (k === "plantcell" ? "plant" : k === "bacterium" ? "bacterium" : "animal");

const VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec3 aCol;
uniform mat4 uMVP;
out vec3 vPos; out vec3 vNrm; out vec3 vCol;
void main() { vPos = aPos; vNrm = aNrm; vCol = aCol; gl_Position = uMVP * vec4(aPos, 1.0); }`;

const FS = `#version 300 es
precision highp float;
in vec3 vPos; in vec3 vNrm; in vec3 vCol;
uniform vec3 uEye; uniform float uAlpha; uniform vec4 uCut; uniform int uPick; uniform vec3 uPickCol; uniform float uHi; uniform float uDim;
out vec4 o;
void main() {
  if (uCut.w < 9.0 && dot(vPos, uCut.xyz) > uCut.w) discard;
  if (uPick == 1) { o = vec4(uPickCol, 1.0); return; }
  vec3 v = normalize(uEye - vPos);
  vec3 n = normalize(vNrm);
  if (dot(n, v) < 0.0) n = -n;
  vec3 L = normalize(vec3(0.45, 0.8, 0.55));
  float diff = max(dot(n, L), 0.0);
  float hemi = 0.5 + 0.5 * n.y;
  float spec = pow(max(dot(n, normalize(L + v)), 0.0), 36.0) * 0.22;
  float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  vec3 c = vCol * (0.42 + 0.2 * hemi + 0.5 * diff) + spec + rim * 0.12;
  c = mix(c, vec3(1.0, 0.62, 0.3), uHi * 0.4);
  c = mix(c, vec3(1.0), uDim * 0.55);
  float a = uAlpha < 0.99 ? clamp(uAlpha + rim * 0.4, 0.0, 1.0) : 1.0;
  a *= (1.0 - uDim * 0.55);
  o = vec4(c * a, a);
}`;

type M4 = Float32Array;
function mul4(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = a[i]! * b[j * 4]! + a[4 + i]! * b[j * 4 + 1]! + a[8 + i]! * b[j * 4 + 2]! + a[12 + i]! * b[j * 4 + 3]!;
  return o;
}
function persp(fov: number, asp: number, n: number, f: number): M4 {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
}
/** 보기 행렬: yaw(세로축) → pitch(가로축) → 뒤로 dist */
function viewM(yaw: number, pitch: number, dist: number): M4 {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // R = Rx(pitch)·Ry(yaw) (열 우선)
  return new Float32Array([cy, sp * sy, -cp * sy, 0, 0, cp, sp, 0, sy, -sp * cy, cp * cy, 0, 0, 0, -dist, 1]);
}
/** 카메라 위치 (물체 좌표) = Rᵀ·(0,0,dist) */
function eyeOf(yaw: number, pitch: number, dist: number): [number, number, number] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return [-cp * sy * dist, sp * dist, cp * cy * dist];
}

interface GLMesh {
  vao: WebGLVertexArrayObject;
  bufs: WebGLBuffer[];
  n: number;
}

export function CellView({ W, interactive, st, set, go, k }: ViewProps<CellState>): ReactElement {
  const kind = kindOf(k);
  const parts = CELL_PARTS[kind];
  const H = Math.round(Math.min(Math.max(W * 0.7, 260), 470));
  const hostRef = useRef<HTMLDivElement>(null);
  const [noGL, setNoGL] = useState<string | null>(null);
  const [spin, setSpin] = useState(false);
  // 보는 방향은 끄는 동안 이 안에서만 (놓을 때 한 번 기록)
  const viewRef = useRef({ yaw: st.view.yaw, pitch: st.view.pitch, zoom: st.zoom });
  useEffect(() => {
    viewRef.current = { yaw: st.view.yaw, pitch: st.view.pitch, zoom: st.zoom };
    redraw.current();
  }, [st.view.yaw, st.view.pitch, st.zoom]);
  const meshes = useMemo(() => buildCell(kind), [kind]);
  const stRef = useRef(st);
  stRef.current = st;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const redraw = useRef<() => void>(() => {});
  const pickAt = useRef<(x: number, y: number) => string>(() => "");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cv = document.createElement("canvas");
    cv.style.cssText = "display:block;width:100%;height:100%";
    host.prepend(cv);
    const gl = cv.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) {
      setNoGL(tr("이 브라우저는 WebGL2를 지원하지 않아 3D 세포를 그릴 수 없어요.", "This browser has no WebGL2, so the 3D cell can't be drawn."));
      return () => cv.remove();
    }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) setNoGL(`${tr("셰이더 오류", "Shader error")}: ${gl.getShaderInfoLog(s) ?? ""}`);
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const fs = sh(gl.FRAGMENT_SHADER, FS);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const u = { mvp: U("uMVP"), eye: U("uEye"), alpha: U("uAlpha"), cut: U("uCut"), pick: U("uPick"), pickCol: U("uPickCol"), hi: U("uHi"), dim: U("uDim") };
    const loc = { pos: gl.getAttribLocation(prog, "aPos"), nrm: gl.getAttribLocation(prog, "aNrm"), col: gl.getAttribLocation(prog, "aCol") };
    const upload = (m: Mesh): GLMesh => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const bufs: WebGLBuffer[] = [];
      const attr = (data: Float32Array, l: number) => {
        const b = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0);
        bufs.push(b);
      };
      attr(m.pos, loc.pos);
      attr(m.nrm, loc.nrm);
      attr(m.col, loc.col);
      const ib = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
      bufs.push(ib);
      gl.bindVertexArray(null);
      return { vao, bufs, n: m.idx.length };
    };
    const gm: Record<string, GLMesh> = {};
    for (const [id, m] of Object.entries(meshes)) gm[id] = upload(m);
    // 고르기용 화면 밖 그림
    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    const depth = gl.createRenderbuffer();
    let fw = 0;
    let fh = 0;
    const ensureFbo = (w: number, h: number) => {
      if (w === fw && h === fh) return;
      fw = w;
      fh = h;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };

    const setup = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(cv.clientWidth * dpr));
      const ch = Math.max(1, Math.round(cv.clientHeight * dpr));
      if (cv.width !== cw || cv.height !== ch) {
        cv.width = cw;
        cv.height = ch;
      }
      const v = viewRef.current;
      const dist = (kindRef.current === "bacterium" ? 4.1 : 3.6) / v.zoom;
      const P = persp((36 * Math.PI) / 180, cw / ch, 0.05, 30);
      gl.uniformMatrix4fv(u.mvp, false, mul4(P, viewM(v.yaw, v.pitch, dist)));
      const eye = eyeOf(v.yaw, v.pitch, dist);
      gl.uniform3f(u.eye, eye[0], eye[1], eye[2]);
      const l = Math.hypot(...eye);
      return { cw, ch, n: [eye[0] / l, eye[1] / l, eye[2] / l] as const };
    };
    const shellIds = () => partsRef.current.filter((id) => ORGANELLES[id]!.shell !== undefined && gm[id]);
    const solidIds = () => partsRef.current.filter((id) => ORGANELLES[id]!.shell === undefined && gm[id]);
    const visible = (id: string) => !stRef.current.off.includes(id);
    const cutFor = (n: readonly number[], shell: boolean) => (stRef.current.cut ? [n[0]!, n[1]!, n[2]!, shell ? 0.02 : kindRef.current === "bacterium" ? 0.03 : 0.16] : [0, 0, 1, 99]);
    const draw = () => {
      const { cw, ch, n } = setup();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.uniform1i(u.pick, 0);
      const pick = stRef.current.pick;
      // 불투명 소기관
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      for (const id of solidIds()) {
        if (!visible(id)) continue;
        const c = cutFor(n, false);
        gl.uniform4f(u.cut, c[0]!, c[1]!, c[2]!, c[3]!);
        gl.uniform1f(u.alpha, 1);
        gl.uniform1f(u.hi, pick === id ? 1 : 0);
        gl.uniform1f(u.dim, pick && pick !== id && !ORGANELLES[pick]?.shell ? 0.5 : 0);
        gl.bindVertexArray(gm[id]!.vao);
        gl.drawElements(gl.TRIANGLES, gm[id]!.n, gl.UNSIGNED_INT, 0);
      }
      // 반투명 껍질 (안쪽부터)
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      for (const id of shellIds()) {
        if (!visible(id)) continue;
        const c = cutFor(n, true);
        gl.uniform4f(u.cut, c[0]!, c[1]!, c[2]!, c[3]!);
        gl.uniform1f(u.alpha, ORGANELLES[id]!.shell! * (pick === id ? 1.8 : 1));
        gl.uniform1f(u.hi, pick === id ? 1 : 0);
        gl.uniform1f(u.dim, 0);
        gl.bindVertexArray(gm[id]!.vao);
        gl.drawElements(gl.TRIANGLES, gm[id]!.n, gl.UNSIGNED_INT, 0);
      }
      gl.depthMask(true);
      gl.bindVertexArray(null);
    };
    pickAt.current = (x: number, y: number) => {
      const { cw, ch, n } = setup();
      ensureFbo(cw, ch);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.uniform1i(u.pick, 1);
      const px = new Uint8Array(4);
      const sx = Math.round(x * (cw / Math.max(1, cv.clientWidth)));
      const sy = ch - 1 - Math.round(y * (ch / Math.max(1, cv.clientHeight)));
      const pass = (ids: string[], shell: boolean) => {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        ids.forEach((id, i) => {
          if (!visible(id)) return;
          const c = cutFor(n, shell);
          gl.uniform4f(u.cut, c[0]!, c[1]!, c[2]!, c[3]!);
          gl.uniform3f(u.pickCol, (i + 1) / 255, 0, 0);
          gl.bindVertexArray(gm[id]!.vao);
          gl.drawElements(gl.TRIANGLES, gm[id]!.n, gl.UNSIGNED_INT, 0);
        });
        gl.readPixels(sx, sy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px[3]! > 0 ? (ids[px[0]! - 1] ?? "") : "";
      };
      let hit = pass(solidIds(), false);
      // 껍질은 안쪽(액포) → 바깥 순서: 가장 안쪽에서 맞은 것
      if (!hit) for (const id of shellIds()) if (pass([id], true)) hit = id;
      gl.uniform1i(u.pick, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindVertexArray(null);
      draw();
      return hit;
    };
    let raf = 0;
    redraw.current = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    };
    draw();
    const ro = new ResizeObserver(() => redraw.current());
    ro.observe(cv);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      redraw.current = () => {};
      pickAt.current = () => "";
      for (const m of Object.values(gm)) {
        gl.deleteVertexArray(m.vao);
        m.bufs.forEach((b) => gl.deleteBuffer(b));
      }
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.deleteRenderbuffer(depth);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      cv.remove();
    };
  }, [meshes]);

  // 상태(켜고 끄기·자르기·고른 것)가 바뀌면 다시 그린다
  useEffect(() => redraw.current(), [st.off, st.cut, st.pick, W, H]);
  useLoop(spin, (dt) => {
    viewRef.current.yaw += dt * 0.35;
    redraw.current();
  });

  // ── 끌기·확대·두드리기
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ sx: number; sy: number; t: number; moved: boolean; pinch: number; zoom: number } | null>(null);
  const saveView = (label: string) => {
    const v = viewRef.current;
    set({ view: { yaw: v.yaw, pitch: v.pitch }, zoom: v.zoom }, true, label);
  };
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 실패해도 돌리기는 된다 */
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) gesture.current = { sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false, pinch: 0, zoom: viewRef.current.zoom };
    if (ptrs.current.size === 2 && gesture.current) {
      const [a, b] = [...ptrs.current.values()];
      gesture.current.pinch = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      gesture.current.zoom = viewRef.current.zoom;
      gesture.current.moved = true;
    }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = ptrs.current.get(e.pointerId);
    const g = gesture.current;
    if (!p || !g) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size >= 2 && g.pinch > 0) {
      const [a, b] = [...ptrs.current.values()];
      viewRef.current.zoom = Math.max(0.6, Math.min(3.5, (g.zoom * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / g.pinch));
      redraw.current();
      return;
    }
    if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 5) g.moved = true;
    const v = viewRef.current;
    v.yaw += (e.clientX - p.x) * 0.008;
    v.pitch = Math.max(-1.45, Math.min(1.45, v.pitch + (e.clientY - p.y) * 0.008));
    redraw.current();
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size > 0) return;
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (!g.moved && performance.now() - g.t < 400) {
      const r = hostRef.current!.getBoundingClientRect();
      const k = r.width > 0 ? W / r.width : 1;
      const id = pickAt.current((e.clientX - r.left) * k, (e.clientY - r.top) * k);
      set({ pick: id === st.pick ? "" : id }, true, tr("소기관 고르기", "Pick organelle"));
      return;
    }
    saveView(tr("세포 돌리기", "Rotate cell"));
  };
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !interactive) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      viewRef.current.zoom = Math.max(0.6, Math.min(3.5, viewRef.current.zoom * Math.exp(-e.deltaY * 0.0015)));
      redraw.current();
      clearTimeout(timer);
      timer = setTimeout(() => saveView(tr("세포 확대", "Zoom cell")), 250);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      clearTimeout(timer);
    };
  });

  const picked = st.pick && parts.includes(st.pick) ? ORGANELLES[st.pick] : undefined;
  const toggleOff = (id: string) => {
    const off = st.off.includes(id) ? st.off.filter((x) => x !== id) : [...st.off, id];
    set({ off, pick: off.includes(st.pick) ? "" : st.pick }, true, tr("소기관 켜고 끄기", "Show/hide organelle"));
  };
  return (
    <div>
      <div ref={hostRef} data-own-pinch="" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={() => (set({ view: { yaw: 0.6, pitch: 0.35 }, zoom: 1 }, true, tr("시점 처음으로", "Reset view")))} style={{ position: "relative", width: W, height: H, touchAction: "none", cursor: interactive ? "grab" : undefined }} aria-label={tr("3D 세포 — 끌어서 돌리고 두드려 이름 보기", "3D cell — drag to rotate, tap for names")} role="img">
        {noGL && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 20, textAlign: "center", fontSize: 13, color: GREY }}>{noGL}</div>}
      </div>
      <Readout style={{ minHeight: 36 }}>
        {picked ? (
          <>
            <b style={{ color: picked.color }}>{tr(picked.ko, picked.en)}</b>
            <span style={{ color: GREY }}> · </span>
            {tr(picked.roleKo, picked.roleEn)}
          </>
        ) : (
          <span style={{ color: GREY }}>
            {tr("소기관을 두드려 보세요", "Tap an organelle")}
            {" · "}
            {tr("실제 지름 ", "real size ")}
            {sizeOf[kind]}
          </span>
        )}
      </Readout>
      <Controls role="group" label={tr("소기관 보이기", "Show organelles")}>
        {parts.map((id) => {
          const o = ORGANELLES[id]!;
          const on = !st.off.includes(id);
          return (
            <button key={id} type="button" aria-pressed={on} disabled={!interactive} onClick={() => toggleOff(id)} style={{ ...(on ? btn : btn), opacity: on ? 1 : 0.5, borderColor: st.pick === id ? o.color : theme.color.sub, textDecoration: on ? undefined : "line-through" }}>
              <span aria-hidden style={{ width: 9, height: 9, borderRadius: 999, background: o.color, display: "inline-block", flexShrink: 0 }} />
              {tr(o.ko, o.en)}
            </button>
          );
        })}
      </Controls>
      <Controls>
        <Toggle on={st.cut} interactive={interactive} onClick={() => set({ cut: !st.cut }, true, tr("잘라 보기", "Cutaway"))}>
          {tr("잘라 보기", "Cutaway")}
        </Toggle>
        <button type="button" style={spin ? onBtn : btn} aria-pressed={spin} disabled={!interactive} onClick={() => (spin ? (setSpin(false), saveView(tr("세포 돌리기", "Rotate cell"))) : setSpin(true))}>
          {tr("돌리기", "Spin")}
        </button>
      </Controls>
      <TopicPills k={k} options={TOPICS} go={(v) => (setSpin(false), go(v))} />
      <Note>
        {kind === "bacterium"
          ? tr(
              "세균은 원핵세포라 핵막과 막으로 된 소기관이 없다. DNA는 세포질 가운데 핵양체로 뭉쳐 있고, 작은 고리 DNA(플라스미드)를 따로 가질 수 있다. 리보솜(70S)은 진핵세포(80S)보다 작아서 일부 항생제가 세균 리보솜만 막는다. 실제 크기는 동물 세포의 10분의 1쯤이다.",
              "Bacteria are prokaryotes: no nuclear membrane and no membrane-bound organelles. The DNA is bundled in the middle as a nucleoid, and there may be small DNA rings (plasmids). Their 70S ribosomes are smaller than the 80S ribosomes of eukaryotes, which is why some antibiotics block only bacterial ribosomes. They are about a tenth the size of an animal cell.",
            )
          : kind === "plant"
            ? tr(
                "식물 세포에는 동물 세포에 없는 세포벽·엽록체·큰 중앙 액포가 있다. 액포가 물을 머금어 세포벽을 밀면(팽압) 식물이 꼿꼿이 선다. 중심체는 보통 없다. 끌어서 돌리고, 두드려 이름과 역할을 보세요.",
                "Plant cells have a cell wall, chloroplasts and a large central vacuole, which animal cells lack. When the vacuole takes up water it presses on the wall (turgor), keeping the plant upright. They usually have no centrosome. Drag to rotate and tap to see names and roles.",
              )
            : tr(
                "동물 세포는 세포벽이 없고 세포막으로 둘러싸여 있다. 핵 → 거친면 소포체(단백질 합성) → 골지체(포장) → 소포로 이어지는 길이 단백질을 세포 밖으로 보낸다. 미토콘드리아는 ATP를 만들고, 리소좀은 분해, 중심체는 미세소관과 방추사를 만든다. 끌어서 돌리고, 두드려 이름과 역할을 보세요.",
                "Animal cells have no wall, just a cell membrane. Proteins for export travel nucleus → rough ER (made) → Golgi (packaged) → vesicles. Mitochondria make ATP, lysosomes digest, and the centrosome builds microtubules and the spindle. Drag to rotate and tap to see names and roles.",
              )}
      </Note>
    </div>
  );
}

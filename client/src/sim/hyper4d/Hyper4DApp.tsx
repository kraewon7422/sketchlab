import { Pause, Play, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import { btn, onBtn, ORANGE, Row, Seg, Slide, useAutoHeight, useUnmount } from "../theorem/kit";
import { readState, type SimAppProps } from "../types";
import { buildRot, isJulia, N600, objById, objByKey, OBJECTS, type Angles } from "./geom4";
import { FS, VS } from "./shader";

/**
 * 4차원 도형 상자 — HYPERSLICE (같은 만든이, MIT · https://github.com/kraewon7422/hyperslice)를 SketchLab 상자로.
 *   열두 도형 · 회전 평면 6개(XW·YW·ZW는 3차원에 없는 회전) · 단면 위치 w · 자동 재생(W 훑기·이중 회전·등각 회전)
 *   끌기 = 시점 돌리기, Ctrl+휠·두 손가락 = 확대, 두 번 톡 = 시점 처음으로.
 *   재생 중에는 앱 안에서만 바꾸고, 멈추거나 놓을 때 한 번 기록 (Undo 1단계).
 */

type Motion = 1 | 2 | 3;
interface S4 {
  obj: number;
  /** 도 단위 */
  ang: Angles;
  w: number;
  yaw: number;
  pitch: number;
  dist: number;
  motion: Motion;
  playing: boolean;
  spd: number;
  col: 0 | 1 | 2 | 3;
  jc: [number, number, number, number];
}

const DEG = Math.PI / 180;
const A0: Angles = { xy: 0, xz: 0, yz: 0, xw: 0, yw: 0, zw: 0 };

/** 도형마다 보기 좋은 처음 각도 (hyperslice 프리셋에서) */
const START: Record<number, { ang: Partial<Angles>; w: number }> = {
  1: { ang: { xy: 20, xz: 15, xw: 30 }, w: 0 },
  5: { ang: { xy: 20, xz: 15, xw: 30 }, w: 0.25 },
  3: { ang: { xy: 18, xz: 22, xw: 38 }, w: 0.35 },
  11: { ang: { xy: 12, xz: 20, xw: 26 }, w: 0.2 },
  8: { ang: { xz: 15, xw: 35 }, w: 0.15 },
  9: { ang: { xy: 12, xw: 30 }, w: 0.1 },
  10: { ang: { xy: 25, xw: 22 }, w: 0.12 },
  4: { ang: { xy: 12, xw: 20 }, w: 0 },
};
const JC2: [number, number, number, number] = [-0.2, 0.6, 0.2, 0.2];
const JC3: [number, number, number, number] = [-0.12, -0.26, 0.85, 0.09];

function initial(preset: string | undefined): S4 {
  const o = objByKey(preset) ?? OBJECTS[0]!;
  const st = START[o.id] ?? { ang: {}, w: 0 };
  return { obj: o.id, ang: { ...A0, ...st.ang }, w: st.w, yaw: 0.72, pitch: 0.3, dist: 7.2, motion: 1, playing: false, spd: 1, col: 0, jc: o.id === 9 ? [...JC3] : [...JC2] };
}

/** 알약에 보일 짧은 이름 */
const SHORT: Record<string, [string, string]> = {
  glome: ["초구", "Glome"],
  duocylinder: ["쌍원기둥", "Duocylinder"],
  spherinder: ["구기둥", "Spherinder"],
  julia: ["줄리아 z²+c", "Julia z²+c"],
  julia3: ["줄리아 z³+c", "Julia z³+c"],
  foldbox: ["폴드박스", "Foldbox"],
};

const ROW: CSSProperties = { gap: 8, padding: "0 8px" };
const wrapDeg = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const clampDist = (d: number) => Math.max(1.9, Math.min(15, d));

export default function Hyper4DApp({ data, width, interactive, commit, setHeight }: SimAppProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  useAutoHeight(rootRef, setHeight);
  /** 캔버스는 효과 안에서 새로 만든다 — 다시 붙을 때(StrictMode·탭 이동) 잃어버린 GL 문맥을 다시 쓰지 않게 */
  const hostRef = useRef<HTMLDivElement>(null);
  const S = useRef<S4>({ ...readState(data, initial(data.preset)), playing: false });
  const savedJson = useRef(data.state ?? "");
  const dirty = useRef(true);
  const moving = useRef(0);
  const [, setVer] = useState(0);
  const refresh = () => setVer((v) => v + 1);
  const [noGL, setNoGL] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);

  const W = Math.max(280, Math.round(width));
  const H = Math.round(Math.min(Math.max(W * 0.72, 240), 900));

  // 바깥(Undo 등)에서 상태가 바뀌면 따라간다
  useEffect(() => {
    const s = data.state ?? "";
    // 첫 변경을 되돌리면 state가 비게 된다 — 그때도 처음 예시로 돌아가야 한다
    if (s !== savedJson.current) {
      S.current = { ...readState(data, initial(data.preset)), playing: false };
      savedJson.current = s;
      dirty.current = true;
      setVer((v) => v + 1);
    }
  }, [data]);

  const save = (label: string) => {
    const json = JSON.stringify({ ...S.current, playing: false });
    if (json === savedJson.current) return;
    savedJson.current = json;
    commit({ state: json }, label);
  };
  useUnmount(() => {
    if (S.current.playing) save(tr("4차원 재생", "4D playback"));
  });

  // ── WebGL2: 처음 한 번 만들고, 상자가 사라지면 놓아 준다
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cv = document.createElement("canvas");
    cv.style.cssText = "display:block;width:100%;height:100%";
    host.prepend(cv);
    const gl = cv.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    if (!gl) {
      setNoGL(tr("이 브라우저는 WebGL2를 지원하지 않아 4차원 단면을 그릴 수 없어요.", "This browser has no WebGL2, so the 4D slice can't be drawn."));
      return () => cv.remove();
    }
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        setNoGL(`${tr("셰이더 오류", "Shader error")}: ${gl.getShaderInfoLog(sh) ?? ""}`);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VS);
    const fs = compile(gl.FRAGMENT_SHADER, FS);
    const prog = gl.createProgram();
    if (!vs || !fs) return () => cv.remove();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setNoGL(`${tr("셰이더 연결 오류", "Shader link error")}: ${gl.getProgramInfoLog(prog) ?? ""}`);
      return () => cv.remove();
    }
    gl.useProgram(prog);
    const U = (n: string) => gl.getUniformLocation(prog, n);
    const u = { res: U("uRes"), rot: U("uRot"), w: U("uW"), obj: U("uObj"), col: U("uColor"), jc: U("uJc"), ro: U("uRo"), n600: U("uN600[0]") };
    gl.uniform4fv(u.n600, N600);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    // 빈 단면 감지: 64×64 화면 밖 그림의 알파(맞음/빗나감)를 센다 (hyperslice와 같은 방법)
    const PROBE = 64;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PROBE, PROBE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const probeOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const probeBuf = new Uint8Array(PROBE * PROBE * 4);

    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    let needSharp = true;
    let n = 0;

    const setUniforms = () => {
      const s = S.current;
      const a = s.ang;
      gl.uniformMatrix4fv(u.rot, false, buildRot({ xy: a.xy * DEG, xz: a.xz * DEG, yz: a.yz * DEG, xw: a.xw * DEG, yw: a.yw * DEG, zw: a.zw * DEG }));
      gl.uniform1f(u.w, s.w);
      gl.uniform1i(u.obj, s.obj);
      gl.uniform1i(u.col, s.col);
      gl.uniform4f(u.jc, s.jc[0], s.jc[1], s.jc[2], s.jc[3]);
      const cp = Math.cos(s.pitch);
      gl.uniform3f(u.ro, s.dist * cp * Math.sin(s.yaw), s.dist * Math.sin(s.pitch), s.dist * cp * Math.cos(s.yaw));
    };

    const frameFn = (now: number) => {
      raf = requestAnimationFrame(frameFn);
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const s = S.current;
      if (s.playing) {
        const k = s.spd / DEG;
        if (s.motion === 1) {
          s.ang.xw = wrapDeg(s.ang.xw + dt * k * 0.42);
          s.ang.zw = wrapDeg(s.ang.zw + dt * k * 0.13);
        } else if (s.motion === 2) {
          s.ang.xy = wrapDeg(s.ang.xy + dt * k * 0.5);
          s.ang.zw = wrapDeg(s.ang.zw + dt * k * 0.5 * 0.618);
        } else {
          s.ang.xy = wrapDeg(s.ang.xy + dt * k * 0.5);
          s.ang.zw = wrapDeg(s.ang.zw + dt * k * 0.5);
        }
        if (now - lastUi > 120) {
          lastUi = now;
          setVer((v) => v + 1);
        }
      }
      // 움직이는 동안은 거칠게(빠르게) 매 프레임, 멈추면 선명한 한 장 그리고 쉰다
      const busy = s.playing || now - moving.current < 160;
      if (!busy && !dirty.current && !needSharp) return;
      dirty.current = false;
      needSharp = busy;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const q = busy ? 0.55 : 1;
      const cw = Math.max(1, Math.round(cv.clientWidth * dpr * q));
      const ch = Math.max(1, Math.round(cv.clientHeight * dpr * q));
      if (cv.width !== cw || cv.height !== ch) {
        cv.width = cw;
        cv.height = ch;
      }
      setUniforms();
      if (probeOk && (!busy || n % 8 === 0)) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, PROBE, PROBE);
        gl.uniform2f(u.res, PROBE, PROBE);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, PROBE, PROBE, gl.RGBA, gl.UNSIGNED_BYTE, probeBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        let hits = 0;
        for (let i = 3; i < probeBuf.length; i += 4) if (probeBuf[i]! > 127) hits++;
        setEmpty(hits === 0);
      }
      gl.viewport(0, 0, cw, ch);
      gl.uniform2f(u.res, cw, ch);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      n++;
    };
    raf = requestAnimationFrame(frameFn);
    return () => {
      cancelAnimationFrame(raf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
      gl.deleteVertexArray(vao);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      cv.remove();
    };
  }, []);

  // 상자 크기가 바뀌면 다시 그린다
  useEffect(() => {
    dirty.current = true;
  }, [W, H]);

  const touch = () => {
    dirty.current = true;
    moving.current = performance.now();
  };
  const set = (patch: Partial<S4>, done: boolean, label: string) => {
    Object.assign(S.current, patch);
    touch();
    refresh();
    if (done) save(label);
  };
  const setAng = (k: keyof Angles, v: number, done: boolean) => set({ ang: { ...S.current.ang, [k]: v } }, done, tr("4차원 회전", "4D rotation"));

  // ── 끌어서 시점 돌리기 · 두 손가락 확대
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; dist: number } | null>(null);
  const tap = useRef<{ t: number; x: number; y: number } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 캡처 실패해도 돌리기는 된다 */
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: S.current.dist };
    }
  };
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = ptrs.current.get(e.pointerId);
    if (!p) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size >= 2 && pinch.current) {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) S.current.dist = clampDist((pinch.current.dist * pinch.current.d) / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)));
      touch();
      return;
    }
    const s = S.current;
    s.yaw -= (e.clientX - p.x) * 0.006;
    s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch + (e.clientY - p.y) * 0.006));
    touch();
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) pinch.current = null;
    if (ptrs.current.size > 0) return;
    const now = performance.now();
    const t = tap.current;
    if (t && now - t.t < 320 && Math.hypot(t.x - e.clientX, t.y - e.clientY) < 12) {
      tap.current = null;
      set({ yaw: 0.72, pitch: 0.3, dist: 7.2 }, true, tr("시점 처음으로", "Reset view"));
      return;
    }
    tap.current = { t: now, x: e.clientX, y: e.clientY };
    if (!S.current.playing) save(tr("4차원 시점", "4D view"));
  };
  // Ctrl/⌘ + 휠 = 확대 (그냥 휠은 노트 스크롤에 양보)
  useEffect(() => {
    const cv = hostRef.current;
    if (!cv || !interactive) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      S.current.dist = clampDist(S.current.dist * Math.exp(e.deltaY * 0.0012));
      dirty.current = true;
      moving.current = performance.now();
      clearTimeout(timer);
      timer = setTimeout(() => {
        const json = JSON.stringify({ ...S.current, playing: false });
        if (json !== savedJson.current) {
          savedJson.current = json;
          commit({ state: json }, tr("4차원 확대", "4D zoom"));
        }
      }, 400);
    };
    cv.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cv.removeEventListener("wheel", wheel);
      clearTimeout(timer);
    };
  }, [interactive, commit]);

  const s = S.current;
  const o = objById(s.obj);
  const [group, setGroup] = useState(o.group);
  useEffect(() => setGroup(o.group), [o.group]);
  const [show3d, setShow3d] = useState(false);
  const pickObj = (id: number) => {
    if (id === s.obj) return;
    const st = START[id] ?? { ang: {}, w: 0 };
    set({ obj: id, ang: { ...A0, ...st.ang }, w: st.w, jc: id === 9 ? [...JC3] : id === 4 ? [...JC2] : s.jc }, false, "");
    // 상자 아래 제목도 고른 도형을 따라가게 preset까지 함께 기록
    const json = JSON.stringify({ ...S.current, playing: false });
    savedJson.current = json;
    commit({ state: json, preset: objById(id).key }, tr("4차원 도형 바꾸기", "Change 4D shape"));
  };
  const togglePlay = () => {
    if (s.playing) set({ playing: false }, true, tr("4차원 재생", "4D playback"));
    else set({ playing: true }, false, "");
  };
  const zoom = (k: number) => set({ dist: clampDist(s.dist * k) }, true, tr("4차원 확대", "4D zoom"));
  const two = W >= 500;
  const groups: Array<{ g: "poly" | "round" | "fractal"; label: string }> = [
    { g: "poly", label: tr("정다포체", "Polytopes") },
    { g: "round", label: tr("둥근·곱 도형", "Round & product") },
    { g: "fractal", label: tr("프랙탈", "Fractals") },
  ];
  const angRow = (k: keyof Angles, hot: boolean) => (
    <Slide
      key={k}
      label={<span style={{ color: hot ? ORANGE : theme.color.ink }}>{k.toUpperCase()}</span>}
      name={tr(`${k.toUpperCase()} 평면 회전`, `${k.toUpperCase()} plane rotation`)}
      value={Math.round(wrapDeg(s.ang[k]))}
      min={-180}
      max={180}
      step={1}
      show={`${Math.round(wrapDeg(s.ang[k]))}°`.replace("-", "−")}
      onSlide={(v, done) => setAng(k, v, done)}
    />
  );
  const sliders: CSSProperties = { display: "grid", gridTemplateColumns: two ? "1fr 1fr" : "1fr", columnGap: 18, rowGap: 4, width: "100%", maxWidth: two ? 560 : 380, justifySelf: "center", boxSizing: "border-box", padding: "0 8px" };

  return (
    <div ref={rootRef} style={{ width: W, display: "grid", gap: 8, pointerEvents: interactive ? "auto" : "none", fontFamily: theme.font.ui, color: theme.color.ink }}>
      <div
        ref={hostRef}
        role="img"
        aria-label={tr(`${o.ko}의 3차원 단면 — 끌어서 돌리기`, `3D slice of the ${o.en} — drag to orbit`)}
        data-own-pinch=""
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{ position: "relative", width: W, height: H, background: "#fff", touchAction: "none", cursor: interactive ? "grab" : undefined }}
      >
        {noGL && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, textAlign: "center", fontSize: 13, color: theme.color.asymptote, wordBreak: "keep-all" }}>{noGL}</div>}
        {!noGL && empty && (
          <div style={{ position: "absolute", left: 0, right: 0, top: "44%", textAlign: "center", fontSize: 13, color: ORANGE, wordBreak: "keep-all", padding: "0 16px", pointerEvents: "none" }}>
            {tr("빈 단면 — 우리 공간이 도형을 비껴감", "Empty slice — our 3-space misses the shape")}
          </div>
        )}
        {s.col === 0 && (
          <div style={{ position: "absolute", left: 10, bottom: 8, display: "flex", flexWrap: "wrap", gap: "2px 10px", fontSize: 11.5, color: theme.color.asymptote, alignItems: "center", pointerEvents: "none" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
              <i style={{ width: 8, height: 8, borderRadius: 8, background: theme.color.accent, display: "inline-block" }} />
              {tr("평평한 면", "flat")}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
              <i style={{ width: 8, height: 8, borderRadius: 8, background: ORANGE, display: "inline-block" }} />
              {tr("W로 기운 면", "tilted into W")}
            </span>
          </div>
        )}
      </div>

      {/* 도형 고르기: 분류 알약 줄 → 도형 알약 줄 */}
      <Row style={ROW}>
        {groups.map(({ g, label }) => (
          <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)} style={{ ...btn, ...(group === g ? { border: `1px solid ${theme.color.accent}`, color: theme.color.accent } : { color: theme.color.asymptote }) }}>
            {label}
          </button>
        ))}
      </Row>
      <Row style={ROW}>
        {OBJECTS.filter((x) => x.group === group).map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === s.obj} onClick={() => pickObj(x.id)} style={x.id === s.obj ? onBtn : btn}>
            {tr(...(SHORT[x.key] ?? [x.ko, x.en]))}
          </button>
        ))}
      </Row>
      <Note>{tr(o.noteKo, o.noteEn)}</Note>

      <div style={sliders}>
        {(["xw", "yw", "zw"] as const).map((k) => angRow(k, true))}
        <Slide label="w" name={tr("단면 위치 w", "Slice position w")} value={s.w} min={-2.2} max={2.2} step={0.01} show={s.w.toFixed(2).replace("-", "−")} onSlide={(v, done) => set({ w: v }, done, tr("단면 위치", "Slice position"))} />
        {show3d && (["xy", "xz", "yz"] as const).map((k) => angRow(k, false))}
        {isJulia(s.obj) &&
          (["1", "i", "j", "k"] as const).map((name, i) => (
            <Slide
              key={name}
              label={name === "1" ? "c" : `c·${name}`}
              name={tr(`줄리아 상수 c의 ${name} 성분`, `Julia seed c, ${name} part`)}
              value={s.jc[i]!}
              min={-1.2}
              max={1.2}
              step={0.01}
              show={s.jc[i]!.toFixed(2).replace("-", "−")}
              onSlide={(v, done) => {
                const jc: [number, number, number, number] = [...s.jc];
                jc[i] = v;
                set({ jc }, done, tr("줄리아 상수", "Julia seed"));
              }}
            />
          ))}
      </div>
      <Note>{tr("주황 XW·YW·ZW = 4차원 회전 (다른 단면이 나타남) · w = 단면 위치", "Orange XW·YW·ZW turn through 4D and bring in a new slice · w moves the slice")}</Note>

      <Row style={ROW}>
        <button type="button" onClick={togglePlay} style={s.playing ? onBtn : btn} aria-label={s.playing ? tr("멈추기", "Pause") : tr("재생", "Play")}>
          {s.playing ? <Pause size={14} /> : <Play size={14} />} {s.playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
        </button>
        <Seg<Motion>
          value={s.motion}
          label={tr("움직임", "Motion")}
          options={[
            { v: 1, label: tr("W 훑기", "Sweep W"), title: tr("XW·ZW를 돌려 단면이 W를 훑는다", "Turn XW + ZW so the slice sweeps through W") },
            { v: 2, label: tr("이중 회전", "Double"), title: tr("XY와 ZW를 다른 빠르기로", "XY and ZW at different rates") },
            { v: 3, label: tr("등각 회전", "Isoclinic"), title: tr("XY와 ZW를 같은 빠르기로 — 고정된 축이 없다", "XY and ZW at the same rate — no fixed axis") },
          ]}
          onChange={(m) => set({ motion: m, playing: true }, false, "")}
        />
        <Slide label="⏱" name={tr("재생 속도", "Speed")} value={s.spd} min={0.2} max={3} step={0.1} show={`×${s.spd.toFixed(1)}`} width={180} onSlide={(v) => set({ spd: v }, false, "")} />
      </Row>
      {s.motion === 3 && <Note>{tr("등각 회전: 가운데 한 점 말고는 모두 움직인다 (3차원엔 없는 회전)", "Isoclinic: every point but the centre moves — no 3D rotation does that")}</Note>}
      <Row style={ROW}>
        <Seg<0 | 1 | 2 | 3>
          value={s.col}
          label={tr("색", "Colour")}
          options={[
            { v: 0, label: tr("W 기울기", "W tilt") },
            { v: 1, label: tr("깊이", "Depth") },
            { v: 2, label: tr("4D 법선", "4D normal") },
            { v: 3, label: tr("단색", "Plain") },
          ]}
          onChange={(c) => set({ col: c }, true, tr("색 바꾸기", "Change colour"))}
        />
        <button type="button" aria-pressed={show3d} onClick={() => setShow3d((v) => !v)} style={show3d ? onBtn : btn}>
          {tr("3D 회전", "3D turns")}
        </button>
        <button type="button" style={{ ...btn, padding: 0 }} onClick={() => zoom(1 / 1.15)} aria-label={tr("크게 보기", "Zoom in")}>
          <ZoomIn size={14} />
        </button>
        <button type="button" style={{ ...btn, padding: 0 }} onClick={() => zoom(1.15)} aria-label={tr("작게 보기", "Zoom out")}>
          <ZoomOut size={14} />
        </button>
        <button type="button" style={btn} onClick={() => set({ ang: { ...A0 }, w: 0, yaw: 0.72, pitch: 0.3, dist: 7.2, playing: false, col: 0 }, true, tr("4차원 처음으로", "Reset 4D"))}>
          <RotateCcw size={14} /> {tr("처음으로", "Reset")}
        </button>
      </Row>
      <Note>{tr("끌기 = 시점 돌리기 · Ctrl+휠·두 손가락 = 확대 · 원작 HYPERSLICE", "Drag to orbit · Ctrl+wheel or pinch to zoom · based on HYPERSLICE")}</Note>
    </div>
  );
}

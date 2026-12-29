import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Pause, Play, RotateCcw } from "lucide-react";
import { btn, MONO, onBtn } from "../../../render/figureKit";
import { theme } from "../../../render/theme";
import { FLUIDS, PBF, type FluidPreset } from "./pbf";
import { selectPill } from "../ui";
import { FluidRenderer } from "./ssfr";

/**
 * 3D 유체 상자 — PBF 입자를 WebGL2 구 임포스터(점 하나를 빛 받는 공처럼)로 그린다.
 *   끌기: 돌려 보기 · 흔들기(상자를 끌면 그만큼 가속 → 출렁) · 공 놓기(바닥을 누른 곳에 구 장애물)
 *   장면: 둑 무너짐 · 물방울 · 출렁이는 그릇 · 두 기둥 충돌. 유체: 물·기름·꿀·용암 (실제 밀도·점성 표시)
 *   저장하는 것: 유체 종류·장면·시점·기울기·장애물 (입자 위치는 저장하지 않고 장면에서 다시 만든다)
 */

type Scene = "dam" | "drop" | "slosh" | "double";
type Mode = "orbit" | "shake" | "ball";
export interface F3State {
  fluid: FluidPreset["key"];
  scene: Scene;
  yaw: number;
  pitch: number;
  tilt: number;
  balls: { x: number; z: number; r: number }[];
}
export const F3_DEFAULT: F3State = {
  fluid: "water",
  scene: "dam",
  yaw: -0.55,
  pitch: 0.42,
  tilt: 0,
  balls: [],
};

const BX = 1;
const BY = 0.62;
const BZ = 0.55;
const PR = 0.015;

function makeScene(f: PBF, scene: Scene): void {
  f.clear();
  if (scene === "dam") f.addBlock(0, 0.34, 0, 0.5, 0, BZ);
  else if (scene === "double") {
    f.addBlock(0, 0.24, 0, 0.45, 0, BZ);
    f.addBlock(BX - 0.24, BX, 0, 0.45, 0, BZ);
  } else if (scene === "drop") {
    f.addBlock(0, BX, 0, 0.12, 0, BZ);
    f.addBall(BX / 2, 0.45, BZ / 2, 0.11);
  } else {
    f.addBlock(0, BX, 0, 0.2, 0, BZ);
  }
}

// ───── 작은 행렬 도구 (열 우선)
function persp(fov: number, asp: number, n: number, fa: number): Float32Array {
  const t = 1 / Math.tan(fov / 2);
  return new Float32Array([
    t / asp,
    0,
    0,
    0,
    0,
    t,
    0,
    0,
    0,
    0,
    (fa + n) / (n - fa),
    -1,
    0,
    0,
    (2 * fa * n) / (n - fa),
    0,
  ]);
}
function mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++)
        o[c * 4 + r] = o[c * 4 + r]! + a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}
/** 상자 가운데를 바라보는 궤도 카메라: view 행렬 + 카메라 위치 */
function orbit(
  yaw: number,
  pitch: number,
  dist: number,
): { view: Float32Array; eye: [number, number, number] } {
  const cx = BX / 2;
  const cy = BY * 0.38;
  const cz = BZ / 2;
  const ex = cx + dist * Math.cos(pitch) * Math.sin(yaw);
  const ey = cy + dist * Math.sin(pitch);
  const ez = cz + dist * Math.cos(pitch) * Math.cos(yaw);
  let fx = cx - ex;
  let fy = cy - ey;
  let fz = cz - ez;
  const fl = Math.hypot(fx, fy, fz);
  fx /= fl;
  fy /= fl;
  fz /= fl;
  // 오른쪽 = f × up
  let rx = -fz;
  let rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  const ry = 0;
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  const view = new Float32Array([
    rx,
    ux,
    -fx,
    0,
    ry,
    uy,
    -fy,
    0,
    rz,
    uz,
    -fz,
    0,
    -(rx * ex + ry * ey + rz * ez),
    -(ux * ex + uy * ey + uz * ez),
    fx * ex + fy * ey + fz * ez,
    1,
  ]);
  return { view, eye: [ex, ey, ez] };
}

/** figureKit의 알약 단추 그대로 (고른 것만 파랑) */
const pill = (on: boolean): React.CSSProperties => (on ? onBtn : btn);
/** 단추 줄 — 가운데 · 줄바꿈 */
const rowCss: React.CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", justifyContent: "center" };

export default function Fluid3D({
  width,
  height,
  interactive,
  saved,
  save,
}: {
  width: number;
  height: number;
  interactive: boolean;
  saved: F3State | undefined;
  save: (s: F3State, label: string) => void;
}): ReactElement {
  const [st, setSt] = useState<F3State>(() => ({
    ...F3_DEFAULT,
    ...(saved ?? {}),
  }));
  const cur = useRef(st);
  cur.current = st;
  const [mode, setMode] = useState<Mode>("orbit");
  const [playing, setPlaying] = useState(true);
  const playRef = useRef(playing);
  playRef.current = playing;
  const [info, setInfo] = useState({ n: 0, fps: 0 });
  const [err, setErr] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const sim = useRef<PBF | null>(null);
  const camRef = useRef({ yaw: st.yaw, pitch: st.pitch });
  const shake = useRef({ ax: 0, az: 0, t: 0 });
  const geomRef = useRef<{
    proj: Float32Array;
    view: Float32Array;
    W: number;
    H: number;
  } | null>(null);

  const fluid = FLUIDS.find((f) => f.key === st.fluid) ?? FLUIDS[0]!;
  // 조작 줄 높이를 재서 나머지를 상자에 준다 (폰에서는 줄이 여러 개로 접힌다)
  const ctrl = useRef<HTMLDivElement>(null);
  const [ctrlH, setCtrlH] = useState(78);
  useEffect(() => {
    const el = ctrl.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setCtrlH(Math.ceil(el.offsetHeight) + 6), // 노트 확대·축소와 무관한 실제 높이
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const W = Math.max(260, width);
  const H = Math.max(200, height - ctrlH);
  const sizeRef = useRef({ W, H });
  const [gen, setGen] = useState(0);
  sizeRef.current = { W, H };

  const commit = (patch: Partial<F3State>, label: string) => {
    const next = { ...cur.current, ...patch };
    cur.current = next;
    setSt(next);
    save(next, label);
  };

  // 시뮬레이터 만들기 / 장면 바꾸기
  useEffect(() => {
    const f = sim.current ?? new PBF(BX, BY, BZ, PR, 12000);
    sim.current = f;
    f.setFluid(fluid);
    makeScene(f, st.scene);
    f.spheres = st.balls.map((b) => ({
      x: b.x,
      y: b.r * 0.55,
      z: b.z,
      r: b.r,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.scene]);
  useEffect(() => {
    sim.current?.setFluid(fluid);
  }, [fluid]);
  useEffect(() => {
    if (sim.current)
      sim.current.spheres = st.balls.map((b) => ({
        x: b.x,
        y: b.r * 0.55,
        z: b.z,
        r: b.r,
      }));
  }, [st.balls]);
  useEffect(() => {
    if (sim.current) sim.current.tiltZ = st.tilt;
  }, [st.tilt]);

  // WebGL — 캔버스는 effect 안에서 만들고 정리 때 지운다 (StrictMode 재마운트에서 잃은 컨텍스트를 다시 쓰지 않게)
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const cv = document.createElement("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    // 크기가 바뀌면 캔버스만 다시 맞춘다 (높이 손잡이를 끄는 동안 셰이더를 매번 새로 만들지 않게)
    const fit = () => {
      const { W, H } = sizeRef.current;
      const pw = Math.round(W * dpr);
      const ph = Math.round(H * dpr);
      if (cv.width !== pw || cv.height !== ph) {
        cv.width = pw;
        cv.height = ph;
        cv.style.cssText = `width:${W}px;height:${H}px;display:block`;
      }
    };
    fit();
    el.appendChild(cv);
    const gl = cv.getContext("webgl2", { antialias: true });
    // 컨텍스트를 잃으면(휴대폰·상자가 많을 때) 새 캔버스로 다시 만든다
    const onLost = (e: Event) => {
      e.preventDefault();
      setTimeout(() => setGen((g) => g + 1), 300);
    };
    cv.addEventListener("webglcontextlost", onLost);
    if (!gl) {
      setErr(
        tr(
          "이 브라우저는 WebGL2를 지원하지 않아 3D 유체를 보여 줄 수 없어요",
          "This browser doesn't support WebGL2, so the 3D fluid can't be shown",
        ),
      );
      el.removeChild(cv);
      return;
    }
    // 상자 모서리 + 바닥 격자
    const lines: number[] = [];
    const E = [
      [0, 0, 0, BX, 0, 0],
      [0, 0, BZ, BX, 0, BZ],
      [0, 0, 0, 0, 0, BZ],
      [BX, 0, 0, BX, 0, BZ],
      [0, BY, 0, BX, BY, 0],
      [0, BY, BZ, BX, BY, BZ],
      [0, BY, 0, 0, BY, BZ],
      [BX, BY, 0, BX, BY, BZ],
      [0, 0, 0, 0, BY, 0],
      [BX, 0, 0, BX, BY, 0],
      [0, 0, BZ, 0, BY, BZ],
      [BX, 0, BZ, BX, BY, BZ],
    ];
    for (const e of E) lines.push(...e);
    const nEdge = lines.length / 3;
    for (let g = 0.1; g < BX - 1e-6; g += 0.1) lines.push(g, 0, 0, g, 0, BZ);
    for (let g = 0.1; g < BZ - 1e-6; g += 0.1) lines.push(0, 0, g, BX, 0, g);
    const nLine = lines.length / 3;
    let R: FluidRenderer;
    try {
      R = new FluidRenderer(gl, new Float32Array(lines));
    } catch (e) {
      setErr(String(e));
      el.removeChild(cv);
      return;
    }
    const spd = new Float32Array(12000);
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let frames = 0;
    let fpsT = last;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const f = sim.current;
      if (!f) return;
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000));
      last = now;
      fit();
      if (playRef.current) {
        // 출렁이는 그릇 장면: 그릇이 저절로 좌우로 흔들린다
        if (cur.current.scene === "slosh") {
          shake.current.t += dt;
          f.ax = 4.2 * Math.sin(shake.current.t * 3.1);
        } else f.ax = shake.current.ax;
        f.az = shake.current.az;
        shake.current.ax *= 0.9;
        shake.current.az *= 0.9;
        // 화면 주사율과 상관없이 실제 시간으로 (120 Hz 화면에서 두 배 빨라지지 않게) — 프레임당 최대 2번
        acc = Math.min(acc + dt, 2 / 60);
        while (acc >= 1 / 60 - 1e-6) {
          f.step(1 / 60, 2);
          acc -= 1 / 60;
        }
      }
      for (let a = 0; a < f.n; a++)
        spd[a] = Math.hypot(f.v[a * 3]!, f.v[a * 3 + 1]!, f.v[a * 3 + 2]!);
      // 그리기
      const asp = cv.width / cv.height;
      const proj = persp(0.75, asp, 0.05, 10);
      const { view } = orbit(camRef.current.yaw, camRef.current.pitch, 1.75);
      geomRef.current = { proj, view, W: sizeRef.current.W, H: sizeRef.current.H };
      const fl = FLUIDS.find((q) => q.key === cur.current.fluid) ?? FLUIDS[0]!;
      R.render(
        {
          proj,
          view,
          mvp: mul(proj, view),
          tanH: Math.tan(0.375),
          pos: f.x,
          spd,
          n: f.n,
          rad: PR * 1.5,
          color: fl.color,
          foam: fl.key === "water" ? 0.5 : 0.05,
          clarity: fl.key === "water" ? 7 : fl.key === "oil" ? 14 : 30,
          spheres: f.spheres,
          lines: [
            { start: 0, count: nEdge, color: [0.1, 0.1, 0.1, 0.85] },
            {
              start: nEdge,
              count: nLine - nEdge,
              color: [0.82, 0.84, 0.87, 1],
            },
          ],
        },
        cv.width,
        cv.height,
      );
      frames++;
      if (now - fpsT > 600) {
        setInfo({ n: f.n, fps: Math.round((frames * 1000) / (now - fpsT)) });
        frames = 0;
        fpsT = now;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      cv.removeEventListener("webglcontextlost", onLost);
      if (!gl.isContextLost()) R.dispose();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      el.removeChild(cv);
    };
  }, [gen]);

  // ───── 끌기
  const drag = useRef<{ x: number; y: number; t: number } | null>(null);
  /** 화면 점 → 바닥(y=r) 위 점 */
  const floorHit = (
    sx: number,
    sy: number,
    y0: number,
  ): [number, number] | null => {
    const g = geomRef.current;
    if (!g) return null;
    const nx = (sx / g.W) * 2 - 1;
    const ny = 1 - (sy / g.H) * 2;
    const { view, eye } = orbit(camRef.current.yaw, camRef.current.pitch, 1.75);
    const t = 1 / g.proj[5]!;
    const asp = g.W / g.H;
    // 카메라 좌표의 광선 → 세계 (view 의 회전은 직교 → 전치가 역)
    const cx = nx * t * asp;
    const cy = ny * t;
    const dx = view[0]! * cx + view[1]! * cy - view[2]!;
    const dy = view[4]! * cx + view[5]! * cy - view[6]!;
    const dz = view[8]! * cx + view[9]! * cy - view[10]!;
    if (Math.abs(dy) < 1e-6) return null;
    const k = (y0 - eye[1]) / dy;
    if (k <= 0) return null;
    return [eye[0] + dx * k, eye[2] + dz * k];
  };
  const onDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    // 노트 확대(zoom)가 있으면 화면 px ≠ CSS px
    const kz = r.width > 0 ? r.width / sizeRef.current.W : 1;
    if (mode === "ball") {
      const hit = floorHit((e.clientX - r.left) / kz, (e.clientY - r.top) / kz, 0.04);
      if (
        hit &&
        hit[0] > 0.05 &&
        hit[0] < BX - 0.05 &&
        hit[1] > 0.05 &&
        hit[1] < BZ - 0.05 &&
        cur.current.balls.length < 6
      ) {
        commit(
          { balls: [...cur.current.balls, { x: hit[0], z: hit[1], r: 0.075 }] },
          tr("장애물 놓기", "Place obstacle"),
        );
      }
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now() };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    const now = performance.now();
    const dtt = Math.max(8, now - d.t) / 1000;
    drag.current = { x: e.clientX, y: e.clientY, t: now };
    if (mode === "orbit") {
      camRef.current.yaw -= dx * 0.008;
      camRef.current.pitch = Math.max(
        0.05,
        Math.min(1.35, camRef.current.pitch + dy * 0.006),
      );
    } else {
      // 화면에서 끈 방향 → 상자 바닥 평면의 가속 (카메라 방향 기준)
      const yaw = camRef.current.yaw;
      const s = 0.0016 / dtt / dtt;
      const ax = Math.max(
        -40,
        Math.min(
          40,
          (dx * Math.cos(yaw) + dy * Math.sin(yaw) * 0.6) * s * 0.02,
        ),
      );
      const az = Math.max(
        -40,
        Math.min(
          40,
          (-dx * Math.sin(yaw) + dy * Math.cos(yaw) * 0.6) * s * 0.02,
        ),
      );
      shake.current.ax = ax;
      shake.current.az = az;
    }
  };
  const onUp = () => {
    if (drag.current && mode === "orbit")
      commit(
        { yaw: camRef.current.yaw, pitch: camRef.current.pitch },
        tr("돌려 보기", "Rotate view"),
      );
    drag.current = null;
  };

  const modes: [Mode, string][] = [
    ["orbit", tr("돌려 보기", "Rotate")],
    ["shake", tr("흔들기", "Shake")],
    ["ball", tr("장애물 놓기", "Add obstacle")],
  ];
  const scenes: [Scene, string][] = [
    ["dam", tr("둑 무너짐", "Dam break")],
    ["drop", tr("물방울", "Drop")],
    ["slosh", tr("출렁이는 그릇", "Sloshing tank")],
    ["double", tr("두 물기둥", "Two columns")],
  ];
  return (
    <div style={{ width: W, display: "grid", gap: 6 }}>
      <div ref={ctrl} style={{ display: "grid", gap: 6 }}>
        <div
          style={rowCss}
        >
          {FLUIDS.map((f) => (
            <button
              key={f.key}
              type="button"
              style={pill(st.fluid === f.key)}
              onClick={() =>
                commit({ fluid: f.key }, tr("유체 바꾸기", "Change fluid"))
              }
            >
              <span
                style={{
                  display: "inline-block",
                  width: 9,
                  height: 9,
                  borderRadius: 9,
                  marginRight: 5,
                  background: `rgb(${f.color.map((c) => Math.round(c * 255)).join(",")})`,
                }}
              />
              {tr(f.ko, f.en)}
            </button>
          ))}
          {/* 장면 — 알약 네 개 대신 고르기 하나 (좁은 상자에서도 짧게) */}
          <select
            aria-label={tr("장면", "Scene")}
            value={st.scene}
            onChange={(e) =>
              commit({ scene: e.target.value as Scene }, tr("장면 바꾸기", "Change scene"))
            }
            style={selectPill}
          >
            {scenes.map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div
          style={rowCss}
        >
          <button
            type="button"
            style={pill(playing)}
            aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          <button
            type="button"
            style={pill(false)}
            onClick={() => {
              if (sim.current) makeScene(sim.current, cur.current.scene);
              shake.current.t = 0;
            }}
          >
            <RotateCcw size={13} />
            {tr("처음부터", "Restart")}
          </button>
          {modes.map(([k, name]) => (
            <button
              key={k}
              type="button"
              style={pill(mode === k)}
              onClick={() => setMode(k)}
            >
              {name}
            </button>
          ))}
          <button
            type="button"
            style={{ ...pill(false), opacity: st.balls.length ? 1 : 0.45 }}
            disabled={!st.balls.length}
            onClick={() =>
              commit({ balls: [] }, tr("장애물 모두 지우기", "Clear obstacles"))
            }
          >
            {tr("모두 지우기", "Clear obstacles")}
          </button>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              color: theme.color.ink,
            }}
          >
            <i style={{ fontFamily: MONO }} title={tr("기울기", "Tilt")}>θ</i>
            <input
              type="range"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={st.tilt}
              onChange={(e) => setSt({ ...cur.current, tilt: +e.target.value })}
              onPointerUp={() => save(cur.current, tr("기울기", "Tilt"))}
              onKeyUp={() => save(cur.current, tr("기울기", "Tilt"))}
              aria-label={tr("기울기", "Tilt")}
              style={{ width: 110, accentColor: theme.color.accent, touchAction: "pan-x" }}
            />
            <span style={{ fontFamily: MONO, minWidth: 30, textAlign: "right" }}>
              {Math.round((st.tilt * 180) / Math.PI)}°
            </span>
          </label>
        </div>
      </div>
      <div
        ref={host}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        style={{
          position: "relative",
          width: W,
          height: H,
          touchAction: "none",
          cursor: interactive
            ? mode === "ball"
              ? "crosshair"
              : mode === "shake"
                ? "move"
                : "grab"
            : undefined,
          pointerEvents: interactive ? "auto" : "none",
        }}
      >
        {err && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              padding: 16,
              fontSize: 13,
              color: theme.color.asymptote,
              textAlign: "center",
            }}
          >
            {err}
          </div>
        )}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 4,
            textAlign: "center",
            fontSize: 12,
            color: theme.color.asymptote,
            pointerEvents: "none",
            fontFamily: "KaTeX_Main, serif",
          }}
        >
          {tr(fluid.ko, fluid.en)} · ρ = {fluid.rho} kg/m³ · μ = {fluid.mu} Pa·s
          · {info.n.toLocaleString()} {tr("입자", "particles")} · {info.fps} fps
        </div>
      </div>
    </div>
  );
}

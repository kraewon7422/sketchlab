import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Slider } from "../../../render/figureKit";
import { Note, useNotes } from "../../notes";
import { tr } from "../../../i18n";
import { bField, contour, electricLines, magneticLines, magnetPoles, wireLines, type FieldFn } from "../engines/b-em";
import { arrow, bar, fitCanvas, INK, local, MATH, MUTED, NEG, ORANGE, POS, readout, sci, sliders, stage, uiText, useLoop, useSize } from "../engines/b-kit";
import { fieldAt, inRect, kinetic, loopFlux, newLive, potentialEnergy, stepWorld, syncLoops, type Item, type Live } from "../engines/em-unified";
import { Btn, Line, Presets, strokeLines, Toggle, type SubProps } from "./b-em-ui";
import { useDeleteKey } from "../ui";

/**
 * 자유 실험 — 전자기의 모든 것을 한 공간에서. 전하·자유 입자·도선·자석·B 영역·E 영역(평행판)·도선 고리를 함께 놓고,
 * 모두 같은 규칙(쿨롱 장의 겹침, 로런츠 힘, 패러데이·렌츠 법칙)으로 움직인다. 다른 탭의 실험을 여기서 섞어 볼 수 있다.
 * 위치는 상자 가운데 기준 mm. 그림 배율은 상자 크기에 맞춘다 (상자를 키우면 같은 장면이 더 크게).
 */

export interface UState {
  items: Item[];
  /** 슬로 모션: 실제 1초에 흐르는 시뮬레이션 시간 = 10^slow 초 */
  slow: number;
  eLines: boolean;
  bLines: boolean;
  equi: boolean;
  trails: boolean;
  forces: boolean;
  walls: boolean;
  /** 자유 입자끼리 쿨롱 힘 */
  mutual: boolean;
  /** 마지막으로 고른 실험 (설명 글) */
  ex?: string;
}

/** 실험마다 무엇이 보이고 어떤 법칙인지 */
const EX_NOTE: Record<string, [string, string]> = {
  cyclotron: ["균일한 B 속 입자는 로런츠 힘 F = qv×B가 늘 속도에 수직이라 원을 그려요: r = mv/qB, 주기 2πm/qB. +와 −는 반대로 돕니다.", "In a uniform B the Lorentz force F = qv×B is always at right angles to v, so the particle circles: r = mv/qB, period 2πm/qB. + and − turn opposite ways."],
  selector: ["E와 B를 함께 걸면 qE = qvB인 v = E/B 입자만 곧게 지나가요. 느린 입자는 전기력 쪽, 빠른 입자는 자기력 쪽으로 휩니다.", "With E and B together only particles with qE = qvB, i.e. v = E/B, go straight; slower ones bend with the electric force, faster ones with the magnetic force."],
  spectrometer: ["같은 속력·전하라도 무거울수록 r = mv/qB가 커서 더 큰 반원을 그려요 — 질량별로 나뉩니다.", "Same speed and charge, but heavier particles have a larger r = mv/qB and trace bigger half-circles — they separate by mass."],
  scatter: ["고정된 + 전하 쪽으로 + 입자를 쏘면 쿨롱 반발로 휘어요. 정면에 가까울수록 크게 튕깁니다 (러더퍼드가 원자핵을 찾은 실험).", "+ particles fired at a fixed + charge are deflected by Coulomb repulsion; the closer to head-on, the bigger the bounce (how Rutherford found the nucleus)."],
  orbit: ["− 입자가 + 전하 둘레를 돌아요. 힘이 1/r²이라 행성처럼 타원 궤도가 되고 K + U는 그대로입니다.", "A − particle orbits a + charge. The force goes as 1/r², so like a planet it follows an ellipse, and K + U stays constant."],
  plates: ["평행판 속 균일한 E에서 입자는 일정한 힘 qE를 받아 포물선을 그려요 — 중력 속 공과 같은 꼴. +와 −는 반대로 휩니다.", "In the uniform E between plates the constant force qE bends the path into a parabola, like a ball under gravity; + and − bend opposite ways."],
  dipole: ["쌍극자 곁을 지나는 입자는 + 쪽에선 밀리고 − 쪽으론 끌려 휘어요. 선은 그 자리에서 + 입자가 받는 힘의 방향입니다.", "Passing a dipole, a particle is pushed by the + and pulled by the − charge; the lines show the force direction on a + particle."],
  wires: ["같은 방향 전류 두 도선과 막대자석의 자기력선이 겹쳐요. 종이 면 위의 B는 평면 위 입자를 휘게 하지 않아(힘이 종이에 수직) 선으로만 보여 줍니다.", "The field lines of two parallel currents and a bar magnet add up. An in-plane B pushes particles out of the page, so here it is only drawn, not felt."],
  induction: ["고리가 B 영역에 들어가면 자속이 변해 ε = −dΦ/dt만큼 전류가 흐르고, 렌츠 법칙대로 그 힘이 고리를 붙잡아 느려집니다 (자기 제동).", "As the loop enters the B region the flux changes, driving a current ε = −dΦ/dt; by Lenz's law its force holds the loop back (magnetic braking)."],
};

let nextId = 100;
const id = () => ++nextId;

/**
 * 눈금 정하기: 입자 질량 0.01 ng(= 10 pg), 전하 nC, 슬로 모션 1/10⁴ 로 두면
 * 쿨롱 궤도 (r 10 cm, 3 nC 둘레 v ≈ 5 km/s → 주기 ≈ 0.14 ms), 사이클로트론 (B 0.5 T → 주기 2πm/qB ≈ 0.13 ms),
 * 평행판 포물선이 모두 화면에서 약 1초 — 한 공간에서 함께 보인다. (대전된 먼지 알갱이·나노 입자 정도)
 */
export const U_DEFAULT: UState = {
  items: [
    { t: "bz", id: 1, x: 90, y: 10, w: 240, h: 240, B: 0.5 },
    { t: "q", id: 2, x: -190, y: 60, q: 1, free: true, m: 0.01, vx: 3000, vy: 0 },
    { t: "q", id: 3, x: -120, y: -90, q: -3, free: false, m: 0.01, vx: 0, vy: 0 },
  ],
  slow: -4,
  eLines: true,
  bLines: true,
  equi: false,
  trails: true,
  forces: true,
  walls: true,
  mutual: true,
};

const MAG_LEN = 100;
const MAG_WID = 26;
const DEG = Math.PI / 180;
const P = (x: number, y: number, q: number, vx: number, vy: number, m = 0.01): Item => ({ t: "q", id: id(), x, y, q, free: true, m, vx, vy });
const Q = (x: number, y: number, q: number): Item => ({ t: "q", id: id(), x, y, q, free: false, m: 0.01, vx: 0, vy: 0 });

function preset(k: string): Pick<UState, "items" | "slow" | "mutual"> {
  switch (k) {
    case "cyclotron":
      // r = mv/qB = 1e-14·3000/(1e-9·0.5) = 60 mm, 주기 0.13 ms
      return { mutual: false, slow: -4, items: [{ t: "bz", id: id(), x: 0, y: 0, w: 400, h: 320, B: 0.5 }, P(0, 70, 1, 3000, 0), P(0, 70, -1, 3000, 0)] };
    case "selector":
      // v = E/B = 600 / 0.2 = 3000 m/s 만 곧게. 느리면 전기력(위), 빠르면 자기력(아래) 쪽으로 휜다
      return {
        mutual: false,
        slow: -4.3,
        items: [{ t: "bz", id: id(), x: 0, y: 0, w: 320, h: 200, B: 0.2 }, { t: "ez", id: id(), x: 0, y: 0, w: 320, h: 200, E: 0.6, a: -90 }, P(-220, 0, 1, 2400, 0), P(-220, 0, 1, 3000, 0), P(-220, 0, 1, 3800, 0)],
      };
    case "spectrometer":
      // 같은 v·q, 질량 6·10·16 pg → r = 36·60·96 mm. ⊙장에서 아래로 가는 + 입자는 왼쪽으로 휜다 (F = qv×B) → 오른쪽에서 쏜다
      return { mutual: false, slow: -4, items: [{ t: "bz", id: id(), x: 0, y: 40, w: 440, h: 240, B: 0.5 }, P(190, -110, 1, 0, 3000, 0.006), P(190, -110, 1, 0, 3000, 0.01), P(190, -110, 1, 0, 3000, 0.016)] };
    case "scatter":
      // 러더퍼드: 5 nC 가까이 가장 가까운 거리 ≈ 2kqQ/(mv²) ≈ 22 mm
      return { mutual: false, slow: -5, items: [Q(60, 0, 5), ...[-60, -35, -18, -6, 6, 18, 35, 60].map((y) => P(-230, y, 1, 20000, 0))] };
    case "orbit":
      // 원 궤도 속력 √(kqQ/mr) ≈ 4950 m/s 보다 조금 느리게 → 타원 (케플러 법칙처럼)
      return { mutual: true, slow: -4, items: [Q(0, 0, 3), P(-110, 0, -1, 0, 4400)] };
    case "plates":
      // a = qE/m = 1e-9·100/1e-14 = 10⁷ m/s² → 30 cm 가는 0.1 ms 동안 50 mm 휜다 (중력 속 포물선과 같은 꼴)
      return { mutual: false, slow: -4, items: [{ t: "ez", id: id(), x: 20, y: 0, w: 320, h: 160, E: 0.1, a: 90 }, P(-200, -20, 1, 3000, 0), P(-200, 20, -1, 3000, 0)] };
    case "dipole":
      return { mutual: true, slow: -4, items: [Q(-70, 0, 3), Q(70, 0, -3), P(-180, -110, 1, 3500, 0), P(-180, 110, -1, 3500, 0)] };
    case "wires":
      return { mutual: true, slow: 0, items: [{ t: "w", id: id(), x: -60, y: 0, I: 10 }, { t: "w", id: id(), x: 60, y: 0, I: 10 }, { t: "mag", id: id(), x: 0, y: -130, a: 0, s: 1 }] };
    case "induction":
      // 실제 빠르기: 고리(8 g)가 1 T 영역에 들어가며 렌츠 제동
      return { mutual: true, slow: 0, items: [{ t: "bz", id: id(), x: 90, y: 0, w: 220, h: 240, B: 1 }, { t: "loop", id: id(), x: -200, y: 0, w: 90, h: 70, R: 0.25, m: 8, vx: 0.35, vy: 0, free: true }] };
    default:
      return { mutual: true, items: U_DEFAULT.items.map((it) => ({ ...it, id: id() })), slow: U_DEFAULT.slow };
  }
}

/** 놓을 물체 */
function make(kind: string): Item {
  switch (kind) {
    case "q+":
      return { t: "q", id: id(), x: 0, y: 0, q: 2, free: false, m: 0.01, vx: 0, vy: 0 };
    case "q-":
      return { t: "q", id: id(), x: 0, y: 0, q: -2, free: false, m: 0.01, vx: 0, vy: 0 };
    case "p+":
      return { t: "q", id: id(), x: 0, y: 0, q: 1, free: true, m: 0.01, vx: 3000, vy: 0 };
    case "p-":
      return { t: "q", id: id(), x: 0, y: 0, q: -1, free: true, m: 0.01, vx: 3000, vy: 0 };
    case "w":
      return { t: "w", id: id(), x: 0, y: 0, I: 10 };
    case "mag":
      return { t: "mag", id: id(), x: 0, y: 0, a: 0, s: 1 };
    case "bz":
      return { t: "bz", id: id(), x: 0, y: 0, w: 180, h: 160, B: 0.5 };
    case "ez":
      return { t: "ez", id: id(), x: 0, y: 0, w: 180, h: 120, E: 0.5, a: 90 };
    default:
      return { t: "loop", id: id(), x: 0, y: 0, w: 90, h: 70, R: 0.05, m: 8, vx: 0, vy: 0, free: false };
  }
}

/** 질량 글: 1 ng 미만은 pg */
const massText = (m: number) => (m < 1 ? `${Number((m * 1000).toPrecision(2))} pg` : `${Number(m.toPrecision(3))} ng`);
/** 지수 위첨자 (소수 한 자리까지) */
const sup = (v: number) => {
  const map: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", ".": "·" };
  return String(Math.round(v * 10) / 10).split("").map((c) => map[c] ?? c).join("");
};

const isRect = (it: Item): it is Extract<Item, { t: "bz" | "ez" | "loop" }> => it.t === "bz" || it.t === "ez" || it.t === "loop";

export default function Unified({ interactive, st, set }: SubProps<UState>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  // 그림 배율: 상자가 크면 같은 장면을 더 크게 (px / mm)
  const sc = Math.max(0.55, Math.min(w / 560, h / 420));
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const notes = useNotes();
  /** 실행 중 물체 (저장 상태의 복사본 — 멈추고 ↺ 하면 저장 상태로) */
  const world = useRef<Item[]>(structuredClone(st.items));
  const live = useRef<Live>(newLive());
  const [, force] = useState(0);
  const redraw = () => force((n) => n + 1);
  const drag = useRef<{ id: number; part: "body" | "corner" | "vel"; dx: number; dy: number; lastX: number; lastY: number; lastT: number; moved?: boolean } | null>(null);

  // 저장 상태가 바뀌면(되돌리기·예시) 실행 상태를 다시 맞춘다
  useEffect(() => {
    // 다시 연 저장 상태의 번호와 겹치지 않게
    for (const it of st.items) nextId = Math.max(nextId, it.id);
    world.current = structuredClone(st.items);
    live.current = newLive();
    syncLoops(world.current, live.current);
    redraw();
  }, [st.items]);

  const save = (items: Item[], label: string) => set({ items: structuredClone(items) }, label);

  const frames = useRef(0);
  useLoop(playing, (dt) => {
    stepWorld(world.current, live.current, dt * 10 ** st.slow, st.walls ? { w: w / sc, h: h / sc } : null, st.trails, st.mutual);
    draw();
    // 숫자 판(K·U·ε·I …)도 따라가게 — 매 프레임은 무거우니 6프레임마다
    if (++frames.current % 6 === 0) redraw();
  });

  // ───── 그리기
  const draw = useCallback(() => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx || !w || !h) return;
    const items = world.current;
    const cx = w / 2;
    const cy = h / 2;
    const X = (x: number) => cx + x * sc;
    const Y = (y: number) => cy + y * sc;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    // 모눈 (1 cm)
    ctx.strokeStyle = "#F2F3F5";
    ctx.lineWidth = 1;
    ctx.beginPath();
    // 칸이 너무 촘촘하면 5 cm 칸으로 (종이 위에 옅게만)
    let g = 10 * sc;
    while (g < 24) g *= 5;
    for (let x = cx % g; x < w; x += g) ctx.rect(Math.round(x) + 0.5, 0, 0, h);
    for (let y = cy % g; y < h; y += g) ctx.rect(0, Math.round(y) + 0.5, w, 0);
    ctx.stroke();

    // B 영역 (종이에 수직)
    for (const it of items) {
      if (it.t !== "bz") continue;
      const x0 = X(it.x - it.w / 2);
      const y0 = Y(it.y - it.h / 2);
      ctx.fillStyle = it.B >= 0 ? "rgba(124,58,237,0.06)" : "rgba(124,58,237,0.09)";
      ctx.fillRect(x0, y0, it.w * sc, it.h * sc);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "rgba(124,58,237,0.55)";
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, it.w * sc, it.h * sc);
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(124,58,237,0.5)";
      ctx.strokeStyle = "rgba(124,58,237,0.5)";
      const step = 26 * sc;
      for (let yy = y0 + step / 2; yy < y0 + it.h * sc; yy += step)
        for (let xx = x0 + step / 2; xx < x0 + it.w * sc; xx += step) {
          if (it.B === 0) continue;
          if (it.B > 0) {
            ctx.beginPath();
            ctx.arc(xx, yy, 1.8 * Math.min(1.4, sc), 0, 7);
            ctx.fill();
          } else {
            const r = 3.2 * Math.min(1.4, sc);
            ctx.beginPath();
            ctx.moveTo(xx - r, yy - r);
            ctx.lineTo(xx + r, yy + r);
            ctx.moveTo(xx + r, yy - r);
            ctx.lineTo(xx - r, yy + r);
            ctx.stroke();
          }
        }
      ctx.font = `13px ${MATH}`;
      ctx.fillStyle = "rgba(91,33,182,0.9)";
      ctx.fillText(`B = ${Math.abs(it.B).toFixed(2)} T ${it.B > 0 ? "⊙" : it.B < 0 ? "⊗" : ""}`, x0 + 6, y0 + 16);
    }
    // E 영역 (평행판)
    for (const it of items) {
      if (it.t !== "ez") continue;
      const x0 = X(it.x - it.w / 2);
      const y0 = Y(it.y - it.h / 2);
      ctx.fillStyle = "rgba(226,115,63,0.05)";
      ctx.fillRect(x0, y0, it.w * sc, it.h * sc);
      const a = it.a * DEG;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      // 판: E가 나오는 쪽(+)과 들어가는 쪽(−) — 직사각형에서 E 방향에 가장 가까운 두 변
      const vert = Math.abs(ux) > Math.abs(uy);
      ctx.lineWidth = 3;
      const plus = vert ? (ux > 0 ? "left" : "right") : uy > 0 ? "top" : "bottom";
      const sides: Record<string, [number, number, number, number]> = {
        left: [x0, y0, x0, y0 + it.h * sc],
        right: [x0 + it.w * sc, y0, x0 + it.w * sc, y0 + it.h * sc],
        top: [x0, y0, x0 + it.w * sc, y0],
        bottom: [x0, y0 + it.h * sc, x0 + it.w * sc, y0 + it.h * sc],
      };
      const minus = { left: "right", right: "left", top: "bottom", bottom: "top" }[plus]!;
      if (it.E !== 0) {
        for (const [side, col] of [
          [it.E > 0 ? plus : minus, POS],
          [it.E > 0 ? minus : plus, NEG],
        ] as const) {
          const [a1, b1, a2, b2] = sides[side]!;
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(a1, b1);
          ctx.lineTo(a2, b2);
          ctx.stroke();
        }
      }
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = "rgba(226,115,63,0.75)";
      ctx.fillStyle = "rgba(226,115,63,0.75)";
      const s = it.E >= 0 ? 1 : -1;
      const L = 14 * sc;
      for (let yy = y0 + 22 * sc; yy < y0 + it.h * sc - 8 * sc; yy += 34 * sc)
        for (let xx = x0 + 22 * sc; xx < x0 + it.w * sc - 8 * sc; xx += 34 * sc) if (it.E !== 0) arrow(ctx, xx - (s * ux * L) / 2, yy - (s * uy * L) / 2, xx + (s * ux * L) / 2, yy + (s * uy * L) / 2, 5);
      ctx.font = `13px ${MATH}`;
      ctx.fillStyle = "rgba(180,83,9,0.95)";
      ctx.fillText(`E = ${Math.abs(it.E).toFixed(2)} kV/m`, x0 + 6, y0 + it.h * sc - 6);
    }

    // 등전위선 (점전하만)
    const qs = items.filter((it): it is Extract<Item, { t: "q" }> => it.t === "q");
    // 입자끼리 힘이 꺼져 있으면 자유 입자는 장을 만들지 않는다 → 그 장선·등전위도 그리지 않는다
    const srcs = st.mutual ? qs : qs.filter((q) => !q.free);
    if (st.equi && srcs.length) {
      const c = 6;
      const gw = Math.ceil(w / c) + 1;
      const gh = Math.ceil(h / c) + 1;
      const grid = new Float32Array(gw * gh);
      const o = { ex: 0, ey: 0, bz: 0, v: 0 };
      const only = srcs as Item[];
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        fieldAt(only, (i * c - cx) / sc, (j * c - cy) / sc, o);
        grid[j * gw + i] = o.v;
      }
      const seg = new Float32Array(gw * gh * 4);
      ctx.lineWidth = 1;
      for (const lv of [25, 50, 100, 200, 400, 800]) {
        for (const sgn of [1, -1]) {
          const n = contour(grid, gw, gh, sgn * lv, seg);
          ctx.strokeStyle = sgn > 0 ? "rgba(214,69,69,0.45)" : "rgba(47,109,181,0.45)";
          ctx.beginPath();
          for (let k = 0; k < n; k += 4) {
            ctx.moveTo(seg[k]! * c, seg[k + 1]! * c);
            ctx.lineTo(seg[k + 2]! * c, seg[k + 3]! * c);
          }
          ctx.stroke();
        }
      }
    }
    // 전기력선 (점전하)
    if (st.eLines && srcs.length) {
      const ch = new Float64Array(srcs.length * 3);
      srcs.forEach((q, i) => ch.set([X(q.x), Y(q.y), q.q], i * 3));
      strokeLines(ctx, electricLines(ch, srcs.length, 5, 10 * sc, [0, 0, w, h], 3), w, h, "rgba(26,26,26,0.5)", 1, 100);
    }
    // 자기력선 (도선·자석 — 종이면 위의 B)
    const wires = items.filter((it): it is Extract<Item, { t: "w" }> => it.t === "w");
    const mags = items.filter((it): it is Extract<Item, { t: "mag" }> => it.t === "mag");
    if (st.bLines && wires.length && !mags.length) {
      // 도선만: 흐름 함수 ψ = Σ I ln r 의 등고선 — 고른 간격의 닫힌 고리
      const WP = new Float64Array(wires.length * 3);
      wires.forEach((wr, i) => WP.set([X(wr.x), Y(wr.y), -wr.I], i * 3));
      strokeLines(ctx, wireLines(WP, wires.length, [0, 0, w, h], 2.5, 4.5, 14 * sc), w, h, "rgba(124,58,237,0.55)", 1.1, 110);
    } else if (st.bLines && wires.length + mags.length) {
      const WB = new Float64Array(wires.length * 3 + 3);
      wires.forEach((wr, i) => WB.set([X(wr.x) * 1e-3, Y(wr.y) * 1e-3, -wr.I], i * 3));
      const PB = new Float64Array(mags.length * 18 + 6);
      let at = 0;
      for (const m of mags) at = magnetPoles(X(m.x) * 1e-3, Y(m.y) * 1e-3, MAG_LEN * sc * 1e-3, MAG_WID * sc * 1e-3, m.a * DEG, 40 * m.s * sc, 3, PB, at);
      const np = at / 3;
      const f: FieldFn = (x, y, out) => bField(WB, wires.length, PB, np, x * 1e-3, y * 1e-3, out, 3e-3);
      const nSeeds: { x: number; y: number; ax: number; ay: number }[] = [];
      for (const m of mags) {
        const a = m.a * DEG;
        const px = X(m.x) + Math.cos(a) * (MAG_LEN / 2 - MAG_WID / 2) * sc;
        const py = Y(m.y) + Math.sin(a) * (MAG_LEN / 2 - MAG_WID / 2) * sc;
        const K = Math.round(12 * Math.sqrt(m.s));
        for (let j = 0; j < K; j++) {
          const t = a + ((j + 0.5) / K - 0.5) * 5;
          nSeeds.push({ x: px + Math.cos(t) * (MAG_WID / 2 + 3) * sc, y: py + Math.sin(t) * (MAG_WID / 2 + 3) * sc, ax: Math.cos(t), ay: Math.sin(t) });
        }
      }
      const wireSeeds: { x: number; y: number; r: number }[] = [];
      for (const wr of wires) {
        if (!wr.I) continue;
        const ratio = 1 + 8 / (Math.abs(wr.I) + 4);
        for (let r = 14 * sc; r < Math.max(w, h); r *= ratio) wireSeeds.push({ x: X(wr.x) + 0.5, y: Y(wr.y) - r, r });
      }
      wireSeeds.sort((p, q) => p.r - q.r);
      const inS = (x: number, y: number) =>
        mags.some((m) => {
          const a = m.a * DEG;
          const dx = (x - X(m.x)) / sc;
          const dy = (y - Y(m.y)) / sc;
          const al = dx * Math.cos(a) + dy * Math.sin(a);
          const pe = -dx * Math.sin(a) + dy * Math.cos(a);
          return al < -MAG_LEN * 0.25 && al > -MAG_LEN / 2 - 2 && Math.abs(pe) < MAG_WID / 2 + 2;
        });
      strokeLines(ctx, magneticLines(f, nSeeds, wireSeeds, inS, [0, 0, w, h], 2.5, 13), w, h, "rgba(124,58,237,0.55)", 1.1, 110);
    }

    // 자석
    for (const m of mags) {
      ctx.save();
      ctx.translate(X(m.x), Y(m.y));
      ctx.rotate(m.a * DEG);
      const L = MAG_LEN * sc;
      const W2 = MAG_WID * sc;
      ctx.fillStyle = POS;
      ctx.fillRect(0, -W2 / 2, L / 2, W2);
      ctx.fillStyle = NEG;
      ctx.fillRect(-L / 2, -W2 / 2, L / 2, W2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = sel === m.id ? 2.2 : 1;
      ctx.strokeRect(-L / 2, -W2 / 2, L, W2);
      ctx.fillStyle = "#fff";
      ctx.font = `600 ${Math.round(13 * Math.min(1.4, sc))}px ${MATH}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", L / 4, 0);
      ctx.fillText("S", -L / 4, 0);
      ctx.restore();
    }
    // 도선 고리
    for (const lp of items) {
      if (lp.t !== "loop") continue;
      const s = live.current.loops.get(lp.id);
      const x0 = X(lp.x - lp.w / 2);
      const y0 = Y(lp.y - lp.h / 2);
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = sel === lp.id ? 4 : 3;
      ctx.strokeRect(x0, y0, lp.w * sc, lp.h * sc);
      // 전류 방향 화살표 (I > 0 = 종이에서 볼 때 반시계)
      if (s && Math.abs(s.I) > 1e-4) {
        ctx.fillStyle = ORANGE;
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 2;
        const ccw = s.I > 0;
        const mx = x0 + (lp.w * sc) / 2;
        const my = y0 + (lp.h * sc) / 2;
        const d = 12 * sc;
        // 위 변: 반시계면 왼쪽으로
        arrow(ctx, mx + (ccw ? d : -d), y0, mx + (ccw ? -d : d), y0, 7);
        arrow(ctx, mx + (ccw ? -d : d), y0 + lp.h * sc, mx + (ccw ? d : -d), y0 + lp.h * sc, 7);
        arrow(ctx, x0, my + (ccw ? -d : d), x0, my + (ccw ? d : -d), 7);
        arrow(ctx, x0 + lp.w * sc, my + (ccw ? d : -d), x0 + lp.w * sc, my + (ccw ? -d : d), 7);
      }
      if (st.forces && (lp.vx || lp.vy)) {
        ctx.strokeStyle = "#2563EB";
        ctx.fillStyle = "#2563EB";
        ctx.lineWidth = 1.6;
        const k = 160 * sc;
        arrow(ctx, X(lp.x), Y(lp.y), X(lp.x) + lp.vx * k, Y(lp.y) + lp.vy * k, 7);
      }
    }
    // 도선
    for (const wr of wires) {
      const r = 9 * Math.min(1.4, sc);
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = sel === wr.id ? 2.4 : 1.4;
      ctx.beginPath();
      ctx.arc(X(wr.x), Y(wr.y), r, 0, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      if (wr.I > 0) {
        ctx.beginPath();
        ctx.arc(X(wr.x), Y(wr.y), 2.4, 0, 7);
        ctx.fill();
      } else if (wr.I < 0) {
        ctx.beginPath();
        ctx.moveTo(X(wr.x) - r * 0.55, Y(wr.y) - r * 0.55);
        ctx.lineTo(X(wr.x) + r * 0.55, Y(wr.y) + r * 0.55);
        ctx.moveTo(X(wr.x) + r * 0.55, Y(wr.y) - r * 0.55);
        ctx.lineTo(X(wr.x) - r * 0.55, Y(wr.y) + r * 0.55);
        ctx.stroke();
      }
    }
    // 자취
    if (st.trails)
      for (const q of qs) {
        if (!q.free) continue;
        const tr = live.current.trails.get(q.id);
        if (!tr || tr.length < 4) continue;
        ctx.strokeStyle = q.q >= 0 ? "rgba(214,69,69,0.55)" : "rgba(47,109,181,0.55)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(X(tr[0]!), Y(tr[1]!));
        for (let k = 2; k < tr.length; k += 2) ctx.lineTo(X(tr[k]!), Y(tr[k + 1]!));
        ctx.stroke();
      }
    // 전하·입자
    const o = { ex: 0, ey: 0, bz: 0, v: 0 };
    for (const q of qs) {
      const r = (q.free ? 7 : 9 + 2 * Math.sqrt(Math.abs(q.q))) * Math.min(1.4, sc);
      const px = X(q.x);
      const py = Y(q.y);
      if (q.free && st.forces) {
        // 속도(파랑)와 힘(주황)
        const sp = Math.hypot(q.vx, q.vy);
        if (sp > 0) {
          ctx.strokeStyle = "#2563EB";
          ctx.fillStyle = "#2563EB";
          ctx.lineWidth = 1.6;
          const L = (22 + 14 * Math.log10(1 + sp)) * sc;
          arrow(ctx, px, py, px + (q.vx / sp) * L, py + (q.vy / sp) * L, 7);
        }
        fieldAt(items, q.x, q.y, o, q.id, 3, st.mutual);
        // F = q(E + v×B⊥): 화면 좌표에서 v×(⊙B) = (vy·B, −vx·B)
        const Fx = q.q * (o.ex + q.vy * o.bz);
        const Fy = q.q * (o.ey - q.vx * o.bz);
        const Fm = Math.hypot(Fx, Fy);
        if (Fm > 0) {
          ctx.strokeStyle = ORANGE;
          ctx.fillStyle = ORANGE;
          const L = Math.min(70, 14 + 9 * Math.log10(1 + Fm)) * sc;
          arrow(ctx, px, py, px + (Fx / Fm) * L, py + (Fy / Fm) * L, 7);
        }
      }
      ctx.fillStyle = q.q >= 0 ? POS : NEG;
      ctx.globalAlpha = q.free ? 1 : 0.92;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, 7);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (!q.free) {
        ctx.strokeStyle = "rgba(26,26,26,0.5)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (sel === q.id) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, r + 4, 0, 7);
        ctx.stroke();
      }
      ctx.fillStyle = "#fff";
      ctx.font = `700 ${Math.round(r * 1.3)}px ${MATH}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(q.q >= 0 ? "+" : "−", px, py + 0.5);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    // 선택한 영역의 크기 손잡이
    const s0 = items.find((it) => it.id === sel);
    if (s0 && isRect(s0)) {
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      ctx.fillRect(X(s0.x + s0.w / 2) - 5, Y(s0.y + s0.h / 2) - 5, 10, 10);
      ctx.strokeRect(X(s0.x + s0.w / 2) - 5, Y(s0.y + s0.h / 2) - 5, 10, 10);
    }
    uiText(ctx, `t = ${sci(live.current.t, 3)} s`, w - 8, h - 8, 12, MUTED, "right");
  }, [w, h, sc, st.eLines, st.bLines, st.equi, st.trails, st.forces, st.mutual, sel]);

  useEffect(() => {
    draw();
  }, [draw, st]);

  // ───── 고르기·끌기
  const hit = (mx: number, my: number): { it: Item; part: "body" | "corner" | "vel" } | null => {
    const x = (mx - w / 2) / sc;
    const y = (my - h / 2) / sc;
    const items = world.current;
    const s0 = items.find((it) => it.id === sel);
    if (s0 && isRect(s0) && Math.hypot(x - (s0.x + s0.w / 2), y - (s0.y + s0.h / 2)) < 10 / sc + 4) return { it: s0, part: "corner" };
    // 속도 화살표 끝 (자유 입자)
    for (const it of items) {
      if (it.t !== "q" || !it.free) continue;
      const sp = Math.hypot(it.vx, it.vy);
      if (!sp) continue;
      const L = (22 + 14 * Math.log10(1 + sp)) / 1;
      const tx = it.x + (it.vx / sp) * L;
      const ty = it.y + (it.vy / sp) * L;
      if (Math.hypot(x - tx, y - ty) < 9) return { it, part: "vel" };
    }
    // 작은 것부터 (전하·도선·자석 → 고리 → 영역)
    for (const it of [...items].reverse()) {
      if ((it.t === "q" || it.t === "w") && Math.hypot(x - it.x, y - it.y) < 16) return { it, part: "body" };
    }
    for (const it of [...items].reverse()) {
      if (it.t === "mag") {
        const a = it.a * DEG;
        const dx = x - it.x;
        const dy = y - it.y;
        if (Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < MAG_LEN / 2 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) < MAG_WID / 2) return { it, part: "body" };
      }
    }
    for (const it of [...items].reverse()) if (it.t === "loop" && inRect({ ...it, w: it.w + 12, h: it.h + 12 }, x, y) && !inRect({ ...it, w: it.w - 14, h: it.h - 14 }, x, y)) return { it, part: "body" };
    for (const it of [...items].reverse()) if ((it.t === "bz" || it.t === "ez" || it.t === "loop") && inRect(it, x, y)) return { it, part: "body" };
    return null;
  };

  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(e);
    const hh = hit(p.x, p.y);
    if (!hh) {
      setSel(null);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setSel(hh.it.id);
    const x = (p.x - w / 2) / sc;
    const y = (p.y - h / 2) / sc;
    drag.current = { id: hh.it.id, part: hh.part, dx: x - hh.it.x, dy: y - hh.it.y, lastX: x, lastY: y, lastT: performance.now() };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    const x = (p.x - w / 2) / sc;
    const y = (p.y - h / 2) / sc;
    const it = world.current.find((q) => q.id === d.id);
    if (!it) return;
    const now = performance.now();
    if (d.part === "corner" && isRect(it)) {
      const x0 = it.x - it.w / 2;
      const y0 = it.y - it.h / 2;
      it.w = Math.max(30, x - x0);
      it.h = Math.max(30, y - y0);
      it.x = x0 + it.w / 2;
      it.y = y0 + it.h / 2;
    } else if (d.part === "vel" && it.t === "q") {
      // 화살표 길이(로그 눈금)를 되돌려 속력으로: L = 22 + 14 log10(1+v)
      const dx = x - it.x;
      const dy = y - it.y;
      const L = Math.hypot(dx, dy);
      const sp = Math.min(1e5, Math.max(0, 10 ** ((L - 22) / 14) - 1)); // 속력 슬라이더 끝(10⁵ m/s)까지
      it.vx = (dx / (L || 1)) * sp;
      it.vy = (dy / (L || 1)) * sp;
    } else {
      it.x = x - d.dx;
      it.y = y - d.dy;
      // 끌고 있는 고리는 손의 속도로 움직이는 것 → 기전력이 생긴다
      if (it.t === "loop" && !playing) {
        // 재생 중에는 stepWorld가 자속 변화를 잰다 (여기서 덮으면 ε가 0이 된다)
        const dts = Math.max(1, now - d.lastT) / 1000;
        const s = live.current.loops.get(it.id);
        const phi = loopFlux(world.current, it);
        if (s) live.current.loops.set(it.id, { phi, emf: -(phi - s.phi) / dts, I: -(phi - s.phi) / dts / it.R });
      }
      if (it.t === "q" && it.free) live.current.trails.delete(it.id);
    }
    d.lastX = x;
    d.lastY = y;
    d.lastT = now;
    d.moved = true;
    if (!playing) draw();
    redraw();
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // 놓은 자리를 저장 (실행 중 다른 입자의 위치까지 시작점이 되지 않게, 끈 물체만 저장 상태에 옮긴다)
    // 톡 누르기만 했으면(움직임 없음) 저장하지 않는다 — 날아가는 입자를 골라 읽어도 시작점이 바뀌지 않게
    if (!d.moved) return;
    const moved = world.current.find((q) => q.id === d.id);
    if (!moved) return;
    const next = st.items.map((q) => {
      if (q.id !== d.id) return q;
      // 끈 부분만 저장 상태에 옮긴다 (몸통: 자리 · 모서리: 자리+크기 · 화살표: 속도). 실행 중의 속도는 시작값으로 쓰지 않는다
      if (d.part === "vel" && moved.t === "q" && q.t === "q") return { ...q, vx: moved.vx, vy: moved.vy };
      if (d.part === "corner" && isRect(moved) && isRect(q)) return { ...q, x: moved.x, y: moved.y, w: moved.w, h: moved.h } as Item;
      return { ...q, x: moved.x, y: moved.y } as Item;
    });
    save(next, d.part === "vel" ? tr("속도 바꾸기", "Set velocity") : d.part === "corner" ? tr("크기 바꾸기", "Resize") : tr("옮기기", "Move"));
  };

  const add = (kind: string) => {
    const it = make(kind);
    // 비어 있는 자리 (겹치지 않게 조금씩 옆으로)
    const n = st.items.length;
    it.x = ((n % 5) - 2) * 50;
    it.y = (Math.floor(n / 5) % 3) * 40 - 40;
    setSel(it.id);
    save([...st.items, it], tr("놓기", "Add"));
  };
  const selItem = st.items.find((q) => q.id === sel) ?? null;
  // Delete / Backspace: 고른 것 지우기 (상자 자체는 그대로)
  useDeleteKey(box, () => interactive && !!selItem, () => {
    if (!selItem) return;
    setSel(null);
    save(st.items.filter((q) => q.id !== selItem.id), tr("지우기", "Delete"));
  });
  const patchSel = (patch: Partial<Item>, done: boolean, label: string) => {
    if (!selItem) return;
    const next = st.items.map((q) => (q.id === selItem.id ? ({ ...q, ...patch } as Item) : q));
    if (done) save(next, label);
    else {
      world.current = world.current.map((q) => (q.id === selItem.id ? ({ ...q, ...patch } as Item) : q));
      draw();
      set({ items: next });
    }
  };

  // 읽기 칸: 선택한 것
  const o = { ex: 0, ey: 0, bz: 0, v: 0 };
  const wSel = world.current.find((q) => q.id === sel);
  let info: ReactElement | null = null;
  if (wSel?.t === "q") {
    fieldAt(world.current, wSel.x, wSel.y, o, wSel.id, 3, st.mutual);
    const sp = Math.hypot(wSel.vx, wSel.vy);
    info = (
      <div style={readout}>
        <Line>
          q = {wSel.q} nC{wSel.free ? ` · m = ${massText(wSel.m)}` : ` · ${tr("고정", "fixed")}`}
        </Line>
        {wSel.free && <Line>|v| = {sci(sp, 3)} m/s</Line>}
        <Line>|E| = {sci(Math.hypot(o.ex, o.ey), 3)} V/m</Line>
        {o.bz !== 0 && <Line>B⊥ = {o.bz.toFixed(2)} T</Line>}
        {wSel.free && o.bz !== 0 && (
          <Line>
            r = mv/|q|B = {sci((wSel.m * 1e-12 * sp) / Math.abs(wSel.q * 1e-9 * o.bz), 3)} m
          </Line>
        )}
      </div>
    );
  } else if (wSel?.t === "loop") {
    const s = live.current.loops.get(wSel.id);
    info = (
      <div style={readout}>
        <Line>Φ = {sci(s?.phi ?? loopFlux(world.current, wSel), 3)} Wb</Line>
        <Line>ε = −dΦ/dt = {sci(s?.emf ?? 0, 3)} V</Line>
        <Line>I = ε/R = {sci(s?.I ?? 0, 3)} A</Line>
        {notes && <Line dim>{tr("렌츠: 유도 전류는 자속 변화를 막는다", "Lenz: induced current opposes the flux change")}</Line>}
      </div>
    );
  } else if (wSel?.t === "w") {
    info = (
      <div style={readout}>
        <Line>I = {Math.abs(wSel.I)} A {wSel.I > 0 ? "⊙" : wSel.I < 0 ? "⊗" : ""}</Line>
        {notes && <Line dim>B = μ₀I / 2πr</Line>}
      </div>
    );
  } else if (world.current.some((q) => q.t === "loop")) {
    const lp = world.current.find((q) => q.t === "loop")!;
    const s = live.current.loops.get(lp.id);
    info = (
      <div style={readout}>
        <Line>Φ = {sci(s?.phi ?? 0, 3)} Wb</Line>
        <Line>ε = {sci(s?.emf ?? 0, 3)} V · I = {sci(s?.I ?? 0, 3)} A</Line>
      </div>
    );
  } else {
    const ke = kinetic(world.current);
    const pe = potentialEnergy(world.current, st.mutual);
    if (world.current.some((q) => q.t === "q" && q.free))
      info = (
        <div style={readout}>
          <Line>K = {sci(ke, 3)} J</Line>
          <Line>U = {sci(pe, 3)} J</Line>
          <Line dim>K + U = {sci(ke + pe, 3)} J</Line>
        </div>
      );
  }

  const slowLabel = st.slow === 0 ? "×1" : st.slow < 0 ? `×1/10${sup(-st.slow)}` : `×${(10 ** st.slow).toFixed(1)}`;

  return (
    <>
      <div style={bar}>
        <Toggle on={playing} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
        </Toggle>
        <Btn
          onClick={() => {
            setPlaying(false);
            world.current = structuredClone(st.items);
            live.current = newLive();
            syncLoops(world.current, live.current);
            draw();
            redraw();
          }}
        >
          <RotateCcw size={13} />
          {tr("처음으로", "Reset")}
        </Btn>
        <Presets
          label={tr("실험 고르기", "Experiments")}
          items={[
            ["cyclotron", tr("사이클로트론 (원운동)", "Cyclotron motion")],
            ["selector", tr("속도 선택기 (v = E/B)", "Velocity selector (v = E/B)")],
            ["spectrometer", tr("질량 분석기", "Mass spectrometer")],
            ["scatter", tr("러더퍼드 산란", "Rutherford scattering")],
            ["orbit", tr("전하 둘레 궤도", "Orbit around a charge")],
            ["plates", tr("평행판 속 포물선", "Parabola between plates")],
            ["dipole", tr("쌍극자 곁 입자", "Particle near a dipole")],
            ["wires", tr("평행 도선 + 자석", "Parallel wires + magnet")],
            ["induction", tr("전자기 유도 · 제동", "Induction and magnetic braking")],
          ]}
          onPick={(k) => {
            setPlaying(false);
            setSel(null);
            const p = preset(k);
            set({ items: p.items, slow: p.slow, mutual: p.mutual, ex: k }, tr("실험 고르기", "Experiment"));
          }}
        />
        {/* 놓기 — 알약 아홉 개 대신 고르기 하나 (좁은 상자에서도 한 줄) */}
        <Presets
          label={tr("+ 놓기", "+ Add")}
          items={[
            ["q+", tr("+ 고정 전하", "+ Fixed charge")],
            ["q-", tr("− 고정 전하", "− Fixed charge")],
            ["p+", tr("+ 입자", "+ Particle")],
            ["p-", tr("− 입자", "− Particle")],
            ["w", tr("도선 ⊙", "Wire ⊙")],
            ["mag", tr("막대자석", "Bar magnet")],
            ["bz", tr("B 영역", "B region")],
            ["ez", tr("E 영역 (평행판)", "E region (plates)")],
            ["loop", tr("도선 고리", "Wire loop")],
          ]}
          onPick={(k) => add(k)}
        />
        <Btn onClick={() => (setSel(null), set({ items: [], ex: undefined }, tr("모두 지우기", "Clear all")))} disabled={!st.items.length}>
          {tr("모두 지우기", "Clear all")}
        </Btn>
        <Toggle on={st.eLines} onClick={() => set({ eLines: !st.eLines }, tr("전기력선", "Electric field lines"))}>{tr("전기력선", "E lines")}</Toggle>
        <Toggle on={st.bLines} onClick={() => set({ bLines: !st.bLines }, tr("자기력선", "Magnetic field lines"))}>{tr("자기력선", "B lines")}</Toggle>
        <Toggle on={st.equi} onClick={() => set({ equi: !st.equi }, tr("등전위선", "Equipotentials"))}>{tr("등전위선", "Equipotentials")}</Toggle>
        <Toggle on={st.forces} onClick={() => set({ forces: !st.forces }, tr("속도·힘", "Velocity and force"))}>{tr("속도·힘", "v and F")}</Toggle>
        <Toggle on={st.trails} onClick={() => set({ trails: !st.trails }, tr("자취", "Trails"))}>{tr("자취", "Trails")}</Toggle>
        <Toggle on={st.mutual} onClick={() => set({ mutual: !st.mutual }, tr("입자끼리 힘", "Particle interactions"))}>{tr("입자끼리 힘", "Particles interact")}</Toggle>
        <Toggle on={st.walls} onClick={() => set({ walls: !st.walls }, tr("벽", "Walls"))}>{tr("벽에서 튕기기", "Bounce off walls")}</Toggle>
      </div>
      <div ref={box} style={stage}>
        <canvas ref={cv} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ display: "block", width: "100%", height: "100%", touchAction: "none", cursor: interactive ? "pointer" : undefined, pointerEvents: interactive ? "auto" : "none" }} />
        {info}
      </div>
      <div style={sliders(2)}>
        <Slider label="t" name={tr("시간 빠르기", "Time scale")} value={st.slow} min={-5} max={1} step={0.1} show={slowLabel} onSlide={(v, done) => set({ slow: Math.round(v * 10) / 10 }, done ? tr("시간 빠르기", "Time scale") : undefined)} />
        {selItem?.t === "q" && (
          <Slider label="q" name={tr("전하량", "Charge")} value={selItem.q} min={-10} max={10} step={0.5} show={`${selItem.q} nC`} onSlide={(v, done) => patchSel({ q: v }, done, tr("전하량", "Charge"))} />
        )}
        {selItem?.t === "q" && selItem.free && (
          <>
            <Slider label="m" name={tr("질량", "Mass")} value={Math.log10(selItem.m)} min={-3} max={2} step={0.05} show={massText(selItem.m)} onSlide={(v, done) => patchSel({ m: Number((10 ** v).toPrecision(2)) }, done, tr("질량", "Mass"))} />
            <Slider label="v" name={tr("속력", "Speed")} value={Math.log10(Math.max(0.01, Math.hypot(selItem.vx, selItem.vy)))} min={-2} max={5} step={0.02} show={`${sci(Math.hypot(selItem.vx, selItem.vy), 2)} m/s`} onSlide={(v, done) => {
              const a = Math.atan2(selItem.vy, selItem.vx);
              const sp = 10 ** v;
              patchSel({ vx: sp * Math.cos(a), vy: sp * Math.sin(a) }, done, tr("속력", "Speed"));
            }} />
            <Slider label="θ" name={tr("방향", "Direction")} value={Math.round((Math.atan2(-selItem.vy, selItem.vx) / DEG + 360) % 360)} min={0} max={359} step={1} show={`${Math.round((Math.atan2(-selItem.vy, selItem.vx) / DEG + 360) % 360)}°`} onSlide={(v, done) => {
              const sp = Math.hypot(selItem.vx, selItem.vy) || 0.5;
              patchSel({ vx: sp * Math.cos(v * DEG), vy: -sp * Math.sin(v * DEG) }, done, tr("방향", "Direction"));
            }} />
          </>
        )}
        {selItem?.t === "w" && <Slider label="I" name={tr("전류", "Current")} value={selItem.I} min={-30} max={30} step={1} show={`${Math.abs(selItem.I)} A ${selItem.I > 0 ? "⊙" : selItem.I < 0 ? "⊗" : ""}`} onSlide={(v, done) => patchSel({ I: v }, done, tr("전류", "Current"))} />}
        {selItem?.t === "mag" && (
          <>
            <Slider label="m" name={tr("자석 세기", "Magnet strength")} value={selItem.s} min={0.2} max={3} step={0.1} show={`×${selItem.s.toFixed(1)}`} onSlide={(v, done) => patchSel({ s: v }, done, tr("자석 세기", "Magnet strength"))} />
            <Slider label="θ" name={tr("방향", "Direction")} value={selItem.a} min={-180} max={180} step={5} show={`${selItem.a}°`} onSlide={(v, done) => patchSel({ a: v }, done, tr("자석 방향", "Magnet direction"))} />
          </>
        )}
        {selItem?.t === "bz" && <Slider label="B" name={tr("자기장", "Magnetic field")} value={selItem.B} min={-2} max={2} step={0.05} show={`${Math.abs(selItem.B).toFixed(2)} T ${selItem.B > 0 ? "⊙" : selItem.B < 0 ? "⊗" : ""}`} onSlide={(v, done) => patchSel({ B: v }, done, tr("자기장", "Magnetic field"))} />}
        {selItem?.t === "ez" && (
          <>
            <Slider label="E" name={tr("전기장", "Electric field")} value={selItem.E} min={0} max={3} step={0.05} show={`${selItem.E.toFixed(2)} kV/m`} onSlide={(v, done) => patchSel({ E: v }, done, tr("전기장", "Electric field"))} />
            <Slider label="θ" name={tr("방향", "Direction")} value={selItem.a} min={-180} max={180} step={90} show={`${selItem.a}°`} onSlide={(v, done) => patchSel({ a: v }, done, tr("전기장 방향", "Field direction"))} />
          </>
        )}
        {selItem?.t === "loop" && (
          <>
            <Slider label="R" name={tr("저항", "Resistance")} value={Math.log10(selItem.R)} min={-3} max={1} step={0.05} show={`${sci(selItem.R, 2)} Ω`} onSlide={(v, done) => patchSel({ R: Math.round(10 ** v * 1000) / 1000 }, done, tr("저항", "Resistance"))} />
            <Slider label="v" name={tr("밀어 주는 속력", "Push speed")} value={selItem.vx} min={-1} max={1} step={0.05} show={`${selItem.vx.toFixed(2)} m/s`} onSlide={(v, done) => patchSel({ vx: v }, done, tr("고리 속력", "Loop speed"))} />
          </>
        )}
      </div>
      {selItem && (
        <div style={bar}>
          {selItem.t === "q" && (
            <Btn onClick={() => patchSel({ free: !selItem.free }, true, tr("고정/자유", "Fixed/free"))}>{selItem.free ? tr("고정하기", "Pin in place") : tr("풀어 주기 (움직이게)", "Release (let it move)")}</Btn>
          )}
          {selItem.t === "loop" && <Btn onClick={() => patchSel({ free: !selItem.free }, true, tr("고리 자유", "Loop free"))}>{selItem.free ? tr("일정한 속력으로 밀기", "Push at constant speed") : tr("관성으로 움직이게", "Let it coast")}</Btn>}
          <Btn onClick={() => (setSel(null), save(st.items.filter((q) => q.id !== selItem.id), tr("지우기", "Delete")))}>{tr("지우기", "Delete")}</Btn>
        </div>
      )}
      <Note style={{ margin: 0 }}>
        {selItem
          ? tr("끌어 옮기기 · 파란 화살표 끝 = 처음 속도 · 모서리 □ = 크기 · Delete 키로 지우기", "Drag to move · blue arrow tip = initial velocity · corner □ = size · Delete key removes it")
          : st.ex && EX_NOTE[st.ex]
            ? tr(...EX_NOTE[st.ex]!)
            : tr("모두 F = q(E + v×B), ε = −dΦ/dt 를 따라요", "Everything follows F = q(E + v×B) and ε = −dΦ/dt")}
      </Note>
    </>
  );
}

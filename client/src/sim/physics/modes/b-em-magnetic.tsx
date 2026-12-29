import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { Slider } from "../../../render/figureKit";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { bField, magnetPoles, magneticLines, wireB, wireLines, type FieldFn } from "../engines/b-em";
import { useDeleteKey } from "../ui";
import { ACCENT, bar, fitCanvas, INK, local, mathText, MU0, NEG, ORANGE, POS, readout, sci, stage, uiText, useSize } from "../engines/b-kit";
import { Btn, Line, Presets, strokeLines, Toggle, type SubProps } from "./b-em-ui";

/**
 * 자기장 — 직선 도선(⊙ 나오는 전류 / ⊗ 들어가는 전류)과 막대자석을 놓고 끌기·돌리기.
 * 자기력선 · 나침반 격자 · 세기 색 · 도선 사이 힘 · 시험점에서 B 읽기. 1 px = 1 mm.
 * 화면 좌표(y 아래)는 거울상이라 도선 전류 부호를 뒤집어 넣으면 방향이 맞는다.
 */

export interface Wire {
  x: number;
  y: number;
  /** A, + = 종이에서 나옴 ⊙ */
  I: number;
}
export interface Mag {
  x: number;
  y: number;
  /** N극이 향하는 각 (도, 화면 기준) */
  a: number;
  /** 세기 배율 */
  s: number;
}
export interface BState {
  wires: Wire[];
  mags: Mag[];
  lines: boolean;
  compass: boolean;
  heat: boolean;
  force: boolean;
  probe: { x: number; y: number } | null;
  /** 마지막으로 고른 예시 (설명 글) — 없으면 막대자석 */
  ex?: string;
}

/** 예시마다 무엇이 보이고 어떤 법칙인지 */
const EX_NOTE: Record<string, [string, string]> = {
  bar: ["자기력선은 N극에서 나와 S극으로 들어가고 자석 안에서 S→N으로 이어져 닫힌 고리가 돼요 (자기 홀극이 없다, ∇·B = 0).", "Field lines leave N, enter S and continue inside the magnet from S to N, so every line is a closed loop (no magnetic monopoles, ∇·B = 0)."],
  attract: ["N극과 S극이 마주 보면 선이 두 자석 사이를 곧장 이어요 — 끌어당깁니다.", "With N facing S the lines run straight across the gap — the magnets attract."],
  repel: ["N극끼리 마주 보면 선이 서로 밀려 옆으로 휘고 가운데에 B = 0인 곳이 생겨요 — 밀어냅니다.", "With N facing N the lines are pushed sideways, leaving a spot with B = 0 between them — the magnets repel."],
  wire: ["직선 전류 둘레의 자기장은 동심원, B = μ₀I/2πr — 오른손 엄지를 전류 방향으로 하면 네 손가락이 B 방향이에요. 고리 간격이 바깥으로 갈수록 벌어집니다.", "Around a straight current the field lines are circles, B = μ₀I/2πr; point your right thumb along the current and your fingers curl along B. The circles spread out as B weakens."],
  same: ["같은 방향 전류: 가까이선 각자의 원, 멀리선 둘을 함께 감싸는 고리. 두 도선은 서로 끌어당겨요 (F/L = μ₀I₁I₂/2πd).", "Currents in the same direction: separate circles close in, loops around both farther out. The wires attract (F/L = μ₀I₁I₂/2πd)."],
  opp: ["반대 방향 전류: 두 도선 사이에서 장이 더해져 세지고, 두 도선은 서로 밀어냅니다.", "Opposite currents: the fields add up between the wires, and the wires push each other apart."],
  loop: ["원형 고리를 자른 단면 (⊗와 ⊙): 가운데를 지나는 선이 모두 한 방향 — 작은 막대자석과 같은 모양이에요.", "Cross-section of a current loop (⊗ and ⊙): all lines through the middle point the same way — just like a small bar magnet."],
  solenoid: ["솔레노이드 안은 선이 곧고 촘촘해 B가 거의 일정해요 (B = μ₀nI). 바깥 장은 약하고 모양은 막대자석과 같습니다.", "Inside the solenoid the lines are straight and dense, so B is nearly uniform (B = μ₀nI); outside it is weak and looks like a bar magnet's."],
};
export const B_DEFAULT: BState = { wires: [], mags: [{ x: 0, y: 0, a: 0, s: 1 }], lines: true, compass: false, heat: false, force: true, probe: null };

const MM = 1e-3;
const LEN = 112;
const WID = 30;
const P0 = 40; // 자극 세기 A·m (배율 1)
const KP = 3; // 끝면마다 자극 점 수

type Sel = { k: "w" | "m"; i: number } | null;

/** 도선만 있을 때 자기력선 간격: 흐름 함수 ψ = Σ I ln r 의 눈금 (A) — 10 A 도선 둘레 고리 반지름 비 e^0.45 ≈ 1.57 */
const DPSI = 4.5;
/** 도선 → [x, y, I] 화면 px (bField와 같은 거울상 부호) */
const wirePx = (ws: Wire[], cx: number, cy: number) => {
  const a = new Float64Array(3 * ws.length);
  ws.forEach((wr, i) => a.set([cx + wr.x, cy + wr.y, -wr.I], 3 * i));
  return a;
};

function preset(k: string): Pick<BState, "wires" | "mags"> {
  const row = (y: number, I: number) => Array.from({ length: 11 }, (_, i) => ({ x: (i - 5) * 24, y, I }));
  switch (k) {
    case "attract":
      return { wires: [], mags: [{ x: -85, y: 0, a: 0, s: 1 }, { x: 85, y: 0, a: 0, s: 1 }] };
    case "repel":
      return { wires: [], mags: [{ x: -85, y: 0, a: 0, s: 1 }, { x: 85, y: 0, a: 180, s: 1 }] };
    case "wire":
      return { wires: [{ x: 0, y: 0, I: 10 }], mags: [] };
    case "same":
      return { wires: [{ x: -55, y: 0, I: 10 }, { x: 55, y: 0, I: 10 }], mags: [] };
    case "opp":
      return { wires: [{ x: -55, y: 0, I: 10 }, { x: 55, y: 0, I: -10 }], mags: [] };
    case "loop":
      return { wires: [{ x: -70, y: 0, I: -10 }, { x: 70, y: 0, I: 10 }], mags: [] };
    case "solenoid":
      return { wires: [...row(-46, -6), ...row(46, 6)], mags: [] };
    default:
      return { wires: [], mags: [{ x: 0, y: 0, a: 0, s: 1 }] };
  }
}

export default function Magnetic({ interactive, st, set }: SubProps<BState>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  const [sel, setSel] = useState<Sel>(null);
  const live = useRef<BState>(st);
  const drag = useRef<{ kind: "w" | "m" | "rot" | "p"; i: number; dx: number; dy: number; moved: boolean } | null>(null);
  const raf = useRef(0);
  const [probeB, setProbeB] = useState<number | null>(null);
  const bufs = useRef({ wires: new Float64Array(0), poles: new Float64Array(0), o: new Float64Array(2) });

  /** 상태 → 엔진 배열 (화면 px 좌표를 m로, 도선 전류는 거울상 부호) */
  const load = (s: BState, cx: number, cy: number) => {
    const B = bufs.current;
    if (B.wires.length < 3 * s.wires.length) B.wires = new Float64Array(3 * s.wires.length + 24);
    if (B.poles.length < 6 * KP * s.mags.length) B.poles = new Float64Array(6 * KP * s.mags.length + 24);
    s.wires.forEach((wr, i) => {
      B.wires[3 * i] = (cx + wr.x) * MM;
      B.wires[3 * i + 1] = (cy + wr.y) * MM;
      B.wires[3 * i + 2] = -wr.I;
    });
    let at = 0;
    for (const m of s.mags) at = magnetPoles((cx + m.x) * MM, (cy + m.y) * MM, LEN * MM, WID * MM, (m.a * Math.PI) / 180, P0 * m.s, KP, B.poles, at);
    return { nw: s.wires.length, np: at / 3 };
  };

  const draw = useCallback(() => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const s = live.current;
    const cx = w / 2;
    const cy = h / 2;
    const B = bufs.current;
    const { nw, np } = load(s, cx, cy);
    const o = B.o;
    const at = (x: number, y: number) => bField(B.wires, nw, B.poles, np, x * MM, y * MM, o, 3 * MM);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    const empty = nw + np === 0;

    if (s.heat && !empty) {
      const c = 8;
      for (let y = 0; y < h; y += c)
        for (let x = 0; x < w; x += c) {
          const b = at(x + c / 2, y + c / 2);
          const t = Math.max(0, Math.min(1, (Math.log10(b / 1e-5) + 0.5) / 3.5));
          if (t <= 0) continue;
          ctx.fillStyle = `rgba(124,58,237,${(0.22 * t).toFixed(3)})`;
          ctx.fillRect(x, y, c, c);
        }
    }

    if (s.lines && !empty && s.mags.length === 0) {
      // 도선만: 흐름 함수 등고선 — 고른 간격의 닫힌 고리
      strokeLines(ctx, wireLines(wirePx(s.wires, cx, cy), nw, [0, 0, w, h], 2.5, DPSI, 14), w, h, "rgba(26,26,26,0.8)", 1.2, 110);
    } else if (s.lines && !empty) {
      const f: FieldFn = (x, y, out) => {
        bField(B.wires, nw, B.poles, np, x * MM, y * MM, out, 3 * MM);
      };
      const nSeeds: { x: number; y: number; ax: number; ay: number }[] = [];
      for (const m of s.mags) {
        const a = (m.a * Math.PI) / 180;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        // 씨앗은 N극 끝면 둘레(자석 바깥)에
        const px = cx + m.x + ux * (LEN / 2 - WID / 2);
        const py = cy + m.y + uy * (LEN / 2 - WID / 2);
        const K = Math.round(14 * Math.sqrt(m.s));
        for (let j = 0; j < K; j++) {
          const t = a + ((j + 0.5) / K - 0.5) * 2 * 2.5;
          nSeeds.push({ x: px + Math.cos(t) * (WID / 2 + 3), y: py + Math.sin(t) * (WID / 2 + 3), ax: Math.cos(t), ay: Math.sin(t) });
        }
      }
      const wireSeeds: { x: number; y: number; r: number }[] = [];
      for (const wr of s.wires) {
        if (wr.I === 0) continue;
        const ratio = 1 + 8 / (Math.abs(wr.I) + 4);
        const tmp = new Float64Array(2);
        for (let r = 15; r < Math.max(w, h); r *= ratio) {
          const sx = cx + wr.x + 0.5;
          const sy = cy + wr.y - r;
          // 이 도선의 장이 나머지(다른 도선·자석)보다 뚜렷한 곳까지만 고리를 그린다
          bField(B.wires, nw, B.poles, np, sx * MM, sy * MM, o, 3 * MM);
          wireB(-wr.I, (sx - cx - wr.x) * MM, (sy - cy - wr.y) * MM, tmp);
          const own = Math.hypot(tmp[0]!, tmp[1]!);
          const rest = Math.hypot(o[0]! - tmp[0]!, o[1]! - tmp[1]!);
          if (nw + np > 1 && own < 0.8 * rest) break;
          wireSeeds.push({ x: sx, y: sy, r });
        }
      }
      wireSeeds.sort((p, q) => p.r - q.r);
      const inS = (x: number, y: number) => {
        for (const m of s.mags) {
          const a = (m.a * Math.PI) / 180;
          const dx = x - cx - m.x;
          const dy = y - cy - m.y;
          const al = dx * Math.cos(a) + dy * Math.sin(a);
          const pe = -dx * Math.sin(a) + dy * Math.cos(a);
          if (al < -LEN * 0.25 && al > -LEN / 2 - 2 && Math.abs(pe) < WID / 2 + 2) return true;
        }
        return false;
      };
      // 도선이 셋 이상이면 도선 무리 가운데를 세로로 가로지르는 자유 씨앗도 둔다 (솔레노이드 속 고른 장)
      const free: { x: number; y: number }[] = [];
      if (s.wires.length >= 3) {
        const xs = s.wires.map((q) => q.x);
        const ys = s.wires.map((q) => q.y);
        const mx = cx + xs.reduce((a, b) => a + b, 0) / xs.length;
        const y0 = cy + Math.min(...ys);
        const y1 = cy + Math.max(...ys);
        for (let y = (y0 + y1) / 2, k = 0; k < 40; k++) {
          const yy = y + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 12;
          if (yy < 0 || yy > h) continue;
          free.push({ x: mx + 0.5, y: yy });
        }
      }
      strokeLines(ctx, magneticLines(f, nSeeds, wireSeeds, inS, [0, 0, w, h], 2.5, 13, free), w, h, "rgba(26,26,26,0.8)", 1.2, 110);
    }

    if (s.compass && !empty) {
      const sp = 38;
      for (let y = sp / 2; y < h; y += sp)
        for (let x = sp / 2; x < w; x += sp) {
          const b = at(x, y);
          if (!(b > 0)) continue;
          const ux = o[0]! / b;
          const uy = o[1]! / b;
          const L = 8;
          ctx.fillStyle = POS;
          ctx.beginPath();
          ctx.moveTo(x + ux * L, y + uy * L);
          ctx.lineTo(x - uy * 2.6, y + ux * 2.6);
          ctx.lineTo(x + uy * 2.6, y - ux * 2.6);
          ctx.fill();
          ctx.fillStyle = "#B8BEC8";
          ctx.beginPath();
          ctx.moveTo(x - ux * L, y - uy * L);
          ctx.lineTo(x - uy * 2.6, y + ux * 2.6);
          ctx.lineTo(x + uy * 2.6, y - ux * 2.6);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(x, y, 1.2, 0, 2 * Math.PI);
          ctx.fill();
        }
    }

    // 막대자석
    s.mags.forEach((m, i) => {
      const a = (m.a * Math.PI) / 180;
      ctx.save();
      ctx.translate(cx + m.x, cy + m.y);
      ctx.rotate(a);
      ctx.shadowColor = "rgba(0,0,0,0.12)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = POS;
      ctx.beginPath();
      ctx.roundRect(0, -WID / 2, LEN / 2, WID, [0, 5, 5, 0]);
      ctx.fill();
      ctx.fillStyle = NEG;
      ctx.beginPath();
      ctx.roundRect(-LEN / 2, -WID / 2, LEN / 2, WID, [5, 0, 0, 5]);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "rgba(0,0,0,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-LEN / 2, -WID / 2, LEN, WID, 5);
      ctx.stroke();
      // 글자는 똑바로
      ctx.rotate(-a);
      const lab = (t: string, d: number) => {
        ctx.font = `600 15px ${"Pretendard Variable, Pretendard, system-ui, sans-serif"}`;
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t, Math.cos(a) * d, Math.sin(a) * d + 1);
      };
      lab("N", LEN * 0.3);
      lab("S", -LEN * 0.3);
      ctx.restore();
      if (sel?.k === "m" && sel.i === i) {
        const hx = cx + m.x + Math.cos(a) * (LEN / 2 + 16);
        const hy = cy + m.y + Math.sin(a) * (LEN / 2 + 16);
        ctx.strokeStyle = ACCENT;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.3;
        ctx.save();
        ctx.translate(cx + m.x, cy + m.y);
        ctx.rotate(a);
        ctx.strokeRect(-LEN / 2 - 4, -WID / 2 - 4, LEN + 8, WID + 8);
        ctx.restore();
        ctx.setLineDash([]);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(hx, hy, 6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(hx, hy, 2, 0, 2 * Math.PI);
        ctx.fillStyle = ACCENT;
        ctx.fill();
      }
    });

    // 도선과 힘
    const two = s.wires.length >= 2 && s.wires.length <= 4 && s.force;
    s.wires.forEach((wr, i) => {
      const x = cx + wr.x;
      const y = cy + wr.y;
      if (two) {
        // 다른 도선들이 만든 B (자석 포함 전체에서 자기 자신 빼기)
        bField(B.wires, nw, B.poles, np, x * MM, y * MM, o, 3 * MM);
        let bx = o[0]!;
        let by = o[1]!;
        const self = new Float64Array([x * MM, y * MM, -wr.I]);
        bField(self, 1, B.poles, 0, x * MM, y * MM, o, 3 * MM);
        bx -= o[0]!;
        by -= o[1]!;
        const fx = wr.I * by;
        const fy = -wr.I * bx;
        const F = Math.hypot(fx, fy);
        if (F > 1e-9) {
          const L = 16 + 26 * Math.min(1, Math.pow(F / 4e-4, 0.4));
          ctx.strokeStyle = ctx.fillStyle = ORANGE;
          ctx.lineWidth = 2.2;
          const x1 = x + (fx / F) * 14;
          const y1 = y + (fy / F) * 14;
          const x2 = x + (fx / F) * (14 + L);
          const y2 = y + (fy / F) * (14 + L);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          const a = Math.atan2(fy, fx);
          ctx.beginPath();
          ctx.moveTo(x2 + 2 * Math.cos(a), y2 + 2 * Math.sin(a));
          ctx.lineTo(x2 - 8 * Math.cos(a - 0.4), y2 - 8 * Math.sin(a - 0.4));
          ctx.lineTo(x2 - 8 * Math.cos(a + 0.4), y2 - 8 * Math.sin(a + 0.4));
          ctx.fill();
        }
      }
      const isSel = sel?.k === "w" && sel.i === i;
      if (isSel && wr.I !== 0) {
        // 오른손 법칙: 감는 방향 화살표 (⊙ → 화면에서 반시계)
        const ccw = wr.I > 0;
        ctx.strokeStyle = ctx.fillStyle = ACCENT;
        ctx.lineWidth = 1.8;
        const R = 26;
        const a0 = ccw ? 0.3 : -0.3;
        const a1 = ccw ? -4.4 : 4.4;
        ctx.beginPath();
        ctx.arc(x, y, R, a0, a1, ccw);
        ctx.stroke();
        const ex = x + R * Math.cos(a1);
        const ey = y + R * Math.sin(a1);
        const ta = a1 + (ccw ? -Math.PI / 2 : Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(ex + 6 * Math.cos(ta), ey + 6 * Math.sin(ta));
        ctx.lineTo(ex - 4 * Math.cos(ta) + 4 * Math.cos(ta + Math.PI / 2), ey - 4 * Math.sin(ta) + 4 * Math.sin(ta + Math.PI / 2));
        ctx.lineTo(ex - 4 * Math.cos(ta) - 4 * Math.cos(ta + Math.PI / 2), ey - 4 * Math.sin(ta) - 4 * Math.sin(ta + Math.PI / 2));
        ctx.fill();
        mathText(ctx, "B", x + R + 8, y - R + 4, 14, ACCENT);
      }
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      if (wr.I > 0) {
        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, 2 * Math.PI);
        ctx.fill();
      } else if (wr.I < 0) {
        ctx.beginPath();
        ctx.moveTo(x - 5.5, y - 5.5);
        ctx.lineTo(x + 5.5, y + 5.5);
        ctx.moveTo(x + 5.5, y - 5.5);
        ctx.lineTo(x - 5.5, y + 5.5);
        ctx.stroke();
      }
      if (isSel) {
        ctx.strokeStyle = ACCENT;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(x, y, 16, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    if (s.probe) {
      const x = cx + s.probe.x;
      const y = cy + s.probe.y;
      const b = at(x, y);
      if (b > 0) {
        const L = 14 + 46 * Math.min(1, Math.pow(b / 1e-3, 0.3));
        const x2 = x + (o[0]! / b) * L;
        const y2 = y + (o[1]! / b) * L;
        ctx.strokeStyle = ctx.fillStyle = ORANGE;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const a = Math.atan2(y2 - y, x2 - x);
        ctx.beginPath();
        ctx.moveTo(x2 + 2 * Math.cos(a), y2 + 2 * Math.sin(a));
        ctx.lineTo(x2 - 8 * Math.cos(a - 0.4), y2 - 8 * Math.sin(a - 0.4));
        ctx.lineTo(x2 - 8 * Math.cos(a + 0.4), y2 - 8 * Math.sin(a + 0.4));
        ctx.fill();
        mathText(ctx, "B", x2 + 10 * Math.cos(a), y2 + 10 * Math.sin(a), 15, ORANGE, "center");
      }
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      if (probeB === null || Math.abs(probeB - b) > 1e-9 * b) setProbeB(b);
    }

    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w - 66, h - 14);
    ctx.lineTo(w - 16, h - 14);
    ctx.moveTo(w - 66, h - 18);
    ctx.lineTo(w - 66, h - 10);
    ctx.moveTo(w - 16, h - 18);
    ctx.lineTo(w - 16, h - 10);
    ctx.stroke();
    uiText(ctx, "5 cm", w - 41, h - 25, 11, INK, "center");
  }, [w, h, sel, probeB]);

  useEffect(() => {
    if (!drag.current) live.current = st;
    draw();
  }, [st, draw]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const redraw = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(draw);
  };

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(e);
    const x = p.x - w / 2;
    const y = p.y - h / 2;
    const s = live.current;
    let d: typeof drag.current = null;
    if (s.probe && Math.hypot(x - s.probe.x, y - s.probe.y) < 14) d = { kind: "p", i: 0, dx: s.probe.x - x, dy: s.probe.y - y, moved: false };
    if (!d && sel?.k === "m") {
      const m = s.mags[sel.i];
      if (m) {
        const a = (m.a * Math.PI) / 180;
        if (Math.hypot(x - m.x - Math.cos(a) * (LEN / 2 + 16), y - m.y - Math.sin(a) * (LEN / 2 + 16)) < 14) d = { kind: "rot", i: sel.i, dx: 0, dy: 0, moved: false };
      }
    }
    if (!d)
      for (let i = s.wires.length - 1; i >= 0; i--) {
        const wr = s.wires[i]!;
        if (Math.hypot(x - wr.x, y - wr.y) < 16) {
          d = { kind: "w", i, dx: wr.x - x, dy: wr.y - y, moved: false };
          setSel({ k: "w", i });
          break;
        }
      }
    if (!d)
      for (let i = s.mags.length - 1; i >= 0; i--) {
        const m = s.mags[i]!;
        const a = (m.a * Math.PI) / 180;
        const al = (x - m.x) * Math.cos(a) + (y - m.y) * Math.sin(a);
        const pe = -(x - m.x) * Math.sin(a) + (y - m.y) * Math.cos(a);
        if (Math.abs(al) < LEN / 2 + 4 && Math.abs(pe) < WID / 2 + 4) {
          d = { kind: "m", i, dx: m.x - x, dy: m.y - y, moved: false };
          setSel({ k: "m", i });
          break;
        }
      }
    if (!d) {
      setSel(null);
      return;
    }
    drag.current = d;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    const s = live.current;
    d.moved = true;
    if (d.kind === "rot") {
      const m = s.mags[d.i]!;
      let a = (Math.atan2(p.y - h / 2 - m.y, p.x - w / 2 - m.x) * 180) / Math.PI;
      if (!e.shiftKey) a = Math.round(a / 15) * 15;
      live.current = { ...s, mags: s.mags.map((q, i) => (i === d.i ? { ...q, a } : q)) };
    } else {
      const x = Math.max(-w / 2 + 8, Math.min(w / 2 - 8, p.x - w / 2 + d.dx));
      const y = Math.max(-h / 2 + 8, Math.min(h / 2 - 8, p.y - h / 2 + d.dy));
      if (d.kind === "p") live.current = { ...s, probe: { x, y } };
      else if (d.kind === "w") live.current = { ...s, wires: s.wires.map((q, i) => (i === d.i ? { ...q, x, y } : q)) };
      else live.current = { ...s, mags: s.mags.map((q, i) => (i === d.i ? { ...q, x, y } : q)) };
    }
    redraw();
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    const s = live.current;
    if (d.kind === "p") set({ probe: s.probe }, tr("시험점 옮기기", "Move probe"));
    else if (d.kind === "w") set({ wires: s.wires }, tr("도선 옮기기", "Move wire"));
    else set({ mags: s.mags }, d.kind === "rot" ? tr("자석 돌리기", "Rotate magnet") : tr("자석 옮기기", "Move magnet"));
  };

  const free = (): { x: number; y: number } => {
    const pts = [...st.wires, ...st.mags];
    for (let r = 0; r < Math.max(w, h); r += 30)
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * 2 * Math.PI + r * 0.01;
        const x = Math.round(r * Math.cos(a));
        const y = Math.round(r * Math.sin(a) * 0.7);
        if (Math.abs(x) > w / 2 - 40 || Math.abs(y) > h / 2 - 30) continue;
        if (pts.every((c) => Math.hypot(c.x - x, c.y - y) > 80)) return { x, y };
      }
    return { x: 0, y: 0 };
  };
  const addWire = (I: number) => {
    set({ wires: [...st.wires, { ...free(), I }] }, tr("도선 추가", "Add wire"));
    setSel({ k: "w", i: st.wires.length });
  };
  const addMag = () => {
    set({ mags: [...st.mags, { ...free(), a: 0, s: 1 }] }, tr("자석 추가", "Add magnet"));
    setSel({ k: "m", i: st.mags.length });
  };
  const remove = () => {
    if (!sel) return;
    if (sel.k === "w") set({ wires: st.wires.filter((_, i) => i !== sel.i) }, tr("도선 지우기", "Delete wire"));
    else set({ mags: st.mags.filter((_, i) => i !== sel.i) }, tr("자석 지우기", "Delete magnet"));
    setSel(null);
  };

  // Delete / Backspace: 고른 도선·자석 지우기 (상자 자체는 그대로)
  useDeleteKey(box, () => interactive && !!sel && (sel.k === "w" ? sel.i < st.wires.length : sel.i < st.mags.length), remove);
  const selW = sel?.k === "w" ? st.wires[sel.i] : undefined;
  const selM = sel?.k === "m" ? st.mags[sel.i] : undefined;
  const two = st.wires.length === 2 ? st.wires : null;
  const unitB = (b: number) => (b >= 1e-3 ? `${(b * 1e3).toPrecision(3)} mT` : `${(b * 1e6).toPrecision(3)} μT`);

  return (
    <>
      <div ref={box} style={stage}>
        <canvas
          ref={cv}
          aria-label={tr("자기장 그림 — 도선과 자석을 끌어 옮길 수 있어요", "Magnetic field view — drag wires and magnets")}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "pointer" : undefined }}
        />
        <div style={readout}>
          {st.probe && probeB !== null ? (
            <>
              <Line>B = {unitB(probeB)}</Line>
              {st.wires.length === 1 && st.mags.length === 0 && st.wires[0] ? (
                <Line dim>B = μ₀I / 2πr = {unitB((MU0 * Math.abs(st.wires[0].I)) / (2 * Math.PI * Math.max(1e-3, Math.hypot(st.probe.x - st.wires[0].x, st.probe.y - st.wires[0].y) * MM)))}</Line>
              ) : (
                <Line note>{tr("나침반 N극이 가리키는 쪽", "the way a compass N end points")}</Line>
              )}
            </>
          ) : selW ? (
            <>
              <Line>
                I = {Math.abs(selW.I)} A {selW.I > 0 ? "⊙" : selW.I < 0 ? "⊗" : ""}
              </Line>
              <Line note>{tr("오른손: 엄지 = 전류, 네 손가락 = B", "Right hand: thumb = I, fingers = B")}</Line>
            </>
          ) : two && st.force ? (
            <>
              <Line>
                F/L = μ₀I₁I₂ / 2πd = {sci((MU0 * Math.abs(two[0]!.I * two[1]!.I)) / (2 * Math.PI * Math.max(1e-3, Math.hypot(two[0]!.x - two[1]!.x, two[0]!.y - two[1]!.y) * MM)))} N/m
              </Line>
              <Line note>{two[0]!.I * two[1]!.I > 0 ? tr("같은 방향 전류 → 서로 끌어당김", "Same direction → attract") : tr("반대 방향 전류 → 서로 밀어냄", "Opposite directions → repel")}</Line>
            </>
          ) : (
            <Line note>{tr("자기력선은 N극에서 나와 S극으로", "Field lines leave N and enter S")}</Line>
          )}
        </div>
      </div>
      <div style={bar}>
        <Btn onClick={() => addWire(10)} disabled={!interactive}>
          ⊙ {tr("도선", "Wire")}
        </Btn>
        <Btn onClick={() => addWire(-10)} disabled={!interactive}>
          ⊗ {tr("도선", "Wire")}
        </Btn>
        <Btn onClick={addMag} disabled={!interactive}>
          <span style={{ display: "inline-flex", width: 18, height: 8, borderRadius: 2, overflow: "hidden" }}>
            <span style={{ flex: 1, background: NEG }} />
            <span style={{ flex: 1, background: POS }} />
          </span>
          {tr("자석", "Magnet")}
        </Btn>
        <Toggle on={!!st.probe} onClick={() => set({ probe: st.probe ? null : { x: 0, y: -Math.min(100, h / 2 - 30) } }, tr("시험점", "Probe"))}>
          {tr("시험점", "Probe")}
        </Toggle>
        <Btn onClick={remove} disabled={!sel}>
          {tr("지우기", "Delete")}
        </Btn>
        <Presets
          label={tr("예시", "Examples")}
          items={[
            ["bar", tr("막대자석", "Bar magnet")],
            ["attract", tr("두 자석 (N–S 끌림)", "Two magnets (N–S attract)")],
            ["repel", tr("두 자석 (N–N 밀림)", "Two magnets (N–N repel)")],
            ["wire", tr("직선 도선", "Straight wire")],
            ["same", tr("평행 도선 · 같은 방향", "Parallel wires · same way")],
            ["opp", tr("평행 도선 · 반대 방향", "Parallel wires · opposite")],
            ["loop", tr("원형 고리 단면", "Current loop (cross-section)")],
            ["solenoid", tr("솔레노이드 단면", "Solenoid (cross-section)")],
          ]}
          onPick={(k) => {
            setSel(null);
            set({ ...preset(k), ex: k }, tr("예시 고르기", "Load example"));
          }}
        />
      </div>
      <div style={bar}>
        <Toggle on={st.lines} onClick={() => set({ lines: !st.lines }, tr("자기력선", "Field lines"))}>
          {tr("자기력선", "Field lines")}
        </Toggle>
        <Toggle on={st.compass} onClick={() => set({ compass: !st.compass }, tr("나침반", "Compasses"))}>
          {tr("나침반", "Compasses")}
        </Toggle>
        <Toggle on={st.heat} onClick={() => set({ heat: !st.heat }, tr("세기 색", "Strength map"))}>
          {tr("세기 색", "Strength map")}
        </Toggle>
        <Toggle on={st.force} onClick={() => set({ force: !st.force }, tr("도선 사이 힘", "Force between wires"))}>
          {tr("도선 사이 힘", "Wire forces")}
        </Toggle>
      </div>
      <div style={{ minHeight: 28, display: "flex", alignItems: "center", gap: 8 }}>
        {selW ? (
          <Slider label="I" name={tr("전류", "Current")} value={selW.I} min={-20} max={20} step={1} show={`${Math.abs(selW.I)} A ${selW.I > 0 ? "⊙" : selW.I < 0 ? "⊗" : ""}`} onSlide={(v, done) => set({ wires: st.wires.map((q, i) => (sel?.i === i ? { ...q, I: v } : q)) }, done ? tr("전류", "Current") : undefined)} />
        ) : selM ? (
          <>
            <Btn onClick={() => set({ mags: st.mags.map((q, i) => (sel?.i === i ? { ...q, a: (q.a + 180) % 360 } : q)) }, tr("자석 뒤집기", "Flip magnet"))}>{tr("N↔S 뒤집기", "Flip N↔S")}</Btn>
            <div style={{ flex: 1 }}>
              <Slider label="m" name={tr("자석 세기", "Magnet strength")} value={selM.s} min={0.2} max={3} step={0.1} show={`×${selM.s.toFixed(1)}`} onSlide={(v, done) => set({ mags: st.mags.map((q, i) => (sel?.i === i ? { ...q, s: v } : q)) }, done ? tr("자석 세기", "Magnet strength") : undefined)} />
            </div>
          </>
        ) : (
          <Note style={{ margin: 0 }}>
            {tr(...(EX_NOTE[st.ex ?? "bar"] ?? EX_NOTE.bar!))} {tr("눌러서 고르기 · 자석은 파란 손잡이로 돌리기 · Delete 키로 지우기.", "Tap to select · turn a magnet by its blue handle · Delete key removes it.")}
          </Note>
        )}
      </div>
    </>
  );
}

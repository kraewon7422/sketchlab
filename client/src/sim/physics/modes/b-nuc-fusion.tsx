import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useReducer, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, INK, mathText, MUTED, ORANGE, plotFrame, POS, readout, sci, sliders, uiText, useLoop } from "../engines/b-kit";
import {
  coulombV,
  DT_SPLIT,
  gamowEnergyKeV,
  gamowIntegrand,
  gamowPeak,
  ignitionTriple,
  KB_KEV,
  plasma,
  PP_NU_MEAN,
  PP_STEPS,
  Q_DT,
  Q_PP_TOTAL,
  touchR,
  tripleForQ,
} from "../engines/b-nuclear";
import { clamp01, dot, drawNucleus, ease, GAMMA, glow, lerp, nucleusR, NU, POSITRON, sup, wavy } from "./b-nuc-kit";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 핵융합 — 보기 셋:
 *   D–T: 중수소 + 삼중수소 → ⁴He(3.5 MeV) + n(14.1 MeV). 오른쪽: 쿨롱 장벽 V(r) · 감마 봉우리(맥스웰 꼬리 × 터널링)
 *   pp 연쇄: 태양 속 4 p → ⁴He 세 단계, 모두 26.7 MeV
 *   로슨 조건: 온도·밀도·가둠 시간 → n·T·τ, 핵융합 출력, Q (점화 곡선과 견주기)
 */

export type FusionView = "dt" | "pp" | "lawson";
export interface FusionP {
  view: FusionView;
  /** 플라스마 온도 (keV) */
  T: number;
  /** log10 밀도 (m⁻³) */
  logn: number;
  /** log10 가둠 시간 (s) */
  logtau: number;
  /** pp 단계 0~2 */
  step: number;
}
export const FUSION0: FusionP = { view: "dt", T: 15, logn: 20, logtau: 0, step: 0 };

const B = 4.6; // 핵자 공 반지름 (px)
const B_PP = 7; // pp 연쇄 그림은 핵이 작아서 크게
const EG_DT = gamowEnergyKeV(1, 1, 2.014_102, 3.016_049);
const R_DT = touchR(2, 3);

export default function Fusion({ p, set, interactive }: SubProps<FusionP>): ReactElement {
  const s = useStage();
  const [playing, setPlaying] = useState(true);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const t = useRef(0);
  const view: FusionView = p.view === "pp" || p.view === "lawson" ? p.view : "dt";
  const step = Math.max(0, Math.min(2, Math.round(p.step) || 0));
  const T = Math.max(1, Math.min(100, p.T));
  const n = 10 ** p.logn;
  const tau = 10 ** p.logtau;
  const pl = plasma(n, T, tau);

  // pp 보기: 단계 하나 = 4초. 재생 중이면 다음 단계로 넘어간다 (화면만 — 기록은 단추로)
  const ppStep = useRef(step);
  useEffect(() => {
    ppStep.current = step;
    t.current = 0;
  }, [step, view]);

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (view === "dt") drawDT(ctx, w, h);
    else if (view === "pp") drawPP(ctx, w, h);
    else drawLawson(ctx, w, h);
  };

  // ── D–T
  const drawDT = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const wide = w >= 560;
    const aw = wide ? Math.round(w * 0.5) : w;
    const ah = wide ? h : Math.round(h * 0.46);
    const cx = aw / 2;
    const cy = Math.max(70, ah * 0.55);
    const P = 4.4;
    const tt = t.current % P;
    const L = Math.min(aw * 0.42, 180);
    const rD = nucleusR(2, B);
    const rT = nucleusR(3, B);
    const gap = rD + rT - 2;
    if (tt < 1.7) {
      // 다가오기 — 장벽 때문에 점점 느려진다
      const f = ease(tt / 1.7);
      const d = lerp(L, gap * 0.5, f);
      glow(ctx, cx, cy, 34, "139,92,246", 0.12 * f);
      drawNucleus(ctx, 1, 1, cx - d - rD * 0.3, cy, B);
      drawNucleus(ctx, 1, 2, cx + d + rT * 0.3, cy, B);
      uiText(ctx, "D", cx - d - rD * 0.3, cy - rD - 12, 12.5, INK, "center");
      uiText(ctx, "T", cx + d + rT * 0.3, cy - rT - 12, 12.5, INK, "center");
      if (f > 0.75) uiText(ctx, tr("터널링", "tunnelling"), cx, cy + 34, 11, ACCENT, "center");
    } else if (tt < 2.05) {
      const f = (tt - 1.7) / 0.35;
      glow(ctx, cx, cy, 20 + 50 * f, "255,190,80", 0.9 * (1 - f * 0.5));
      drawNucleus(ctx, 2, 3, cx, cy, B);
    } else {
      const f = clamp01((tt - 2.05) / (P - 2.05));
      const a = Math.min(1, (1 - f) * 3);
      glow(ctx, cx, cy, 70, "255,190,80", 0.35 * (1 - f) ** 3);
      // 운동량 보존: 중성자가 4배 빠르다
      const vHe = L * 0.28;
      const xHe = cx - vHe * f;
      const xN = cx + 4 * vHe * f;
      drawNucleus(ctx, 2, 2, xHe, cy, B, a);
      drawNucleus(ctx, 0, 1, Math.min(aw - 8, xN), cy, B, a);
      ctx.globalAlpha = a;
      mathText(ctx, "⁴He", xHe, cy - nucleusR(4, B) - 12, 13, INK, "center", false);
      mathText(ctx, "n", Math.min(aw - 8, xN), cy - nucleusR(1, B) - 12, 13, INK, "center");
      if (f > 0.2) {
        uiText(ctx, `${fix(DT_SPLIT[0], 1)} MeV`, xHe, cy + 24, 11, MUTED, "center");
        uiText(ctx, `${fix(DT_SPLIT[1], 1)} MeV`, Math.min(aw - 30, xN), cy + 20, 11, ORANGE, "center");
      }
      ctx.globalAlpha = 1;
      if (f < 0.6) wavy(ctx, cx, cy - 8, cx + 30 * f, cy - 30 - 40 * f, GAMMA, 7, 2, t.current * 40, 1.2);
    }
    // ── 그래프
    const kT = T;
    const E0 = gamowPeak(EG_DT, kT);
    const gx = wide ? aw + 2 : 0;
    const gw = wide ? w - aw - 2 : w;
    const top = wide ? 6 : ah + 4;
    const avail = h - top - 2;
    const showV = wide || avail > 300;
    const gh = showV ? avail / 2 - 3 : avail;
    if (showV) {
      // 쿨롱 장벽 V(r) (MeV) — 안쪽은 강한 핵력 우물
      const g = plotFrame(ctx, gx, top, gw - 6, gh, "r (fm)", "V");
      const RMAX = 40;
      const VMAX = 0.6;
      const X = (r: number) => g.x + (r / RMAX) * g.w;
      const Y = (v: number) => g.y + g.h - (Math.max(-0.05, v) / VMAX) * g.h;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(X(0), Y(-0.05));
      ctx.lineTo(X(R_DT), Y(-0.05));
      ctx.lineTo(X(R_DT), Y(coulombV(1, 1, R_DT)));
      for (let r = R_DT; r <= RMAX; r += 0.25) ctx.lineTo(X(r), Y(coulombV(1, 1, r)));
      ctx.stroke();
      const Emev = E0 / 1000;
      const rc = coulombV(1, 1, 1) / Emev;
      ctx.fillStyle = "rgba(37,99,235,0.12)";
      ctx.fillRect(X(R_DT), Y(Emev) - 3, X(Math.min(RMAX, rc)) - X(R_DT), 6);
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(X(R_DT), Y(Emev));
      ctx.lineTo(X(RMAX), Y(Emev));
      ctx.stroke();
      ctx.setLineDash([]);
      mathText(ctx, "E₀", X(RMAX) - 2, Y(Emev) - 9, 11.5, ORANGE, "right");
      uiText(ctx, `${fix(coulombV(1, 1, R_DT), 2)} MeV`, X(R_DT) + 6, Y(coulombV(1, 1, R_DT)) + 2, 10, MUTED, "left");
      for (const r of [10, 20, 30]) uiText(ctx, String(r), X(r), g.y + g.h + 9, 9, MUTED, "center");
    }
    // 감마 봉우리
    const g2 = plotFrame(ctx, gx, top + (showV ? gh + 6 : 0), gw - 6, gh, "E (keV)", "");
    const EMAX = Math.max(5 * kT, 2.4 * E0);
    const X2 = (E: number) => g2.x + (E / EMAX) * g2.w;
    const Y2 = (v: number) => g2.y + g2.h - v * g2.h * 0.92;
    const N = 160;
    const tunMax = Math.exp(-Math.sqrt(EG_DT / EMAX));
    // 맥스웰 꼬리 e^{−E/kT}
    const curve = (f: (E: number) => number, col: string, lw: number) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const E = (EMAX * i) / N;
        const y = Y2(f(E));
        if (i) ctx.lineTo(X2(E), y);
        else ctx.moveTo(X2(E), y);
      }
      ctx.stroke();
    };
    curve((E) => Math.exp(-E / kT), ACCENT, 1.5);
    curve((E) => (E > 0 ? (0.8 * Math.exp(-Math.sqrt(EG_DT / E))) / tunMax : 0), ORANGE, 1.5);
    ctx.fillStyle = "rgba(139,92,246,0.25)";
    ctx.beginPath();
    ctx.moveTo(X2(0), Y2(0));
    for (let i = 0; i <= N; i++) {
      const E = (EMAX * i) / N;
      ctx.lineTo(X2(E), Y2(gamowIntegrand(E, EG_DT, kT)));
    }
    ctx.lineTo(X2(EMAX), Y2(0));
    ctx.closePath();
    ctx.fill();
    curve((E) => gamowIntegrand(E, EG_DT, kT), GAMMA, 2);
    ctx.strokeStyle = GAMMA;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X2(E0), Y2(0));
    ctx.lineTo(X2(E0), Y2(1));
    ctx.stroke();
    ctx.setLineDash([]);
    mathText(ctx, `E₀ ≈ ${fix(E0, 0)} keV`, Math.min(X2(E0) + 5, g2.x + g2.w - 74), Y2(0.22), 11.5, GAMMA, "left", false);
    const lx = g2.x + g2.w - 2;
    uiText(ctx, `e^(−E/kT)`, lx, g2.y + 8, 10, ACCENT, "right");
    uiText(ctx, `e^(−√(E_G/E))`, lx, g2.y + 21, 10, ORANGE, "right");
    for (const e of [0.25, 0.5, 0.75]) uiText(ctx, fix(EMAX * e, 0), X2(EMAX * e), g2.y + g2.h + 9, 9, MUTED, "center");
  };

  // ── pp 연쇄
  const drawPP = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const P = 4;
    const tt = clamp01((t.current % (P + 0.8)) / P);
    const cur = ppStep.current;
    const cx = w / 2;
    const barH = 54;
    const cy = Math.max(70, (h - barH) * 0.5);
    const L = Math.min(w * 0.34, 170);
    const approach = ease(clamp01(tt / 0.45));
    const after = clamp01((tt - 0.5) / 0.5);
    // 배경: 태양 중심의 뜨거운 플라스마
    glow(ctx, cx, cy, Math.min(w, h) * 0.48, "255,190,80", 0.16);
    const lbl = (s2: string, x: number, y: number, col: string = INK) => mathText(ctx, s2, x, y - 6, 14, col, "center", false);
    const B = Math.max(B_PP, Math.min(10, w / 80));
    // 이름표는 핵 덩어리 꼭대기보다 조금 위 (핵자 수 A에 따라 덩어리가 커진다)
    const above = (A: number) => nucleusR(A, B) + 9;
    if (cur === 0) {
      // p + p → d + e⁺ + ν
      if (tt < 0.5) {
        const d = lerp(L, nucleusR(1, B) + 1, approach);
        drawNucleus(ctx, 1, 0, cx - d, cy, B);
        drawNucleus(ctx, 1, 0, cx + d, cy, B);
        if (approach < 0.8) {
          lbl("p", cx - d, cy - above(1));
          lbl("p", cx + d, cy - above(1));
        }
        if (approach > 0.8) uiText(ctx, tr("약한 상호작용: p → n", "weak force: p → n"), cx, cy + 30, 11, ACCENT, "center");
      } else {
        glow(ctx, cx, cy, 40 * (1 - after) + 10, "255,190,80", 0.6 * (1 - after));
        drawNucleus(ctx, 1, 1, cx - 18 * after, cy, B);
        lbl("d", cx - 18 * after, cy - above(2));
        // 양전자 → 전자와 만나 감마 2개
        const ex = cx + 20 + 90 * after;
        const ey = cy - 50 * after;
        if (after < 0.7) {
          dot(ctx, ex, ey, 3.2, POSITRON);
          lbl("e⁺", ex + 12, ey - 8, POSITRON);
        } else {
          const f = (after - 0.7) / 0.3;
          glow(ctx, ex, ey, 18, "226,115,63", 0.6 * (1 - f));
          wavy(ctx, ex, ey, ex + 40 * f + 6, ey - 30 * f - 4, GAMMA, 6, 2, 0, 1.3);
          wavy(ctx, ex, ey, ex - 40 * f - 6, ey + 30 * f + 4, GAMMA, 6, 2, 0, 1.3);
          lbl("2γ", ex + 18, ey + 14, GAMMA);
        }
        // 중성미자: 거의 아무것과도 부딪히지 않고 빠져나간다
        const nx = cx + 20 + 160 * after;
        const ny = cy + 60 * after;
        ctx.strokeStyle = NU;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx + 10, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        ctx.setLineDash([]);
        lbl("ν", nx + 8, ny + 8, NU);
      }
    } else if (cur === 1) {
      // d + p → ³He + γ
      if (tt < 0.5) {
        const d = lerp(L, 8, approach);
        drawNucleus(ctx, 1, 1, cx - d, cy, B);
        drawNucleus(ctx, 1, 0, cx + d, cy, B);
        if (approach < 0.8) {
          lbl("d", cx - d, cy - above(2));
          lbl("p", cx + d, cy - above(1));
        }
      } else {
        glow(ctx, cx, cy, 40 * (1 - after) + 10, "255,190,80", 0.6 * (1 - after));
        drawNucleus(ctx, 2, 1, cx, cy, B);
        lbl("³He", cx, cy - above(3));
        wavy(ctx, cx + 10, cy - 6, cx + 30 + 110 * after, cy - 10 - 50 * after, GAMMA, 7, 2.4, t.current * 30, 1.5);
        lbl("γ", cx + 40 + 110 * after, cy - 18 - 50 * after, GAMMA);
      }
    } else {
      // ³He + ³He → ⁴He + 2p
      if (tt < 0.5) {
        const d = lerp(L, 12, approach);
        drawNucleus(ctx, 2, 1, cx - d, cy, B);
        drawNucleus(ctx, 2, 1, cx + d, cy, B);
        if (approach < 0.8) {
          lbl("³He", cx - d, cy - above(3));
          lbl("³He", cx + d, cy - above(3));
        }
      } else {
        glow(ctx, cx, cy, 44 * (1 - after) + 10, "255,190,80", 0.6 * (1 - after));
        drawNucleus(ctx, 2, 2, cx, cy + 4 * after, B);
        lbl("⁴He", cx, cy + 4 * after - above(4));
        const r = 30 + 120 * after;
        drawNucleus(ctx, 1, 0, cx - r * 0.8, cy + r * 0.45, B);
        drawNucleus(ctx, 1, 0, cx + r * 0.8, cy + r * 0.45, B);
        lbl("p", cx - r * 0.8, cy + r * 0.45 - above(1));
        lbl("p", cx + r * 0.8, cy + r * 0.45 - above(1));
      }
    }
    // 아래: 단계 에너지 쌓기 막대 (MeV)
    const parts: Array<[string, number, string]> = [
      ["p+p ×2", 2 * PP_STEPS.pp, ACCENT],
      ["e⁺e⁻ ×2", 2 * PP_STEPS.annihilation, POSITRON],
      ["d+p ×2", 2 * PP_STEPS.dp, GAMMA],
      ["³He+³He", PP_STEPS.he3, POS],
    ];
    const bx = 20;
    const bw = w - 40;
    const by = h - barH + 14;
    let x = bx;
    const active = [0, 2, 3][cur]!;
    parts.forEach(([name, v, col], i) => {
      const ww = (v / Q_PP_TOTAL) * bw;
      const lit = i <= active || (cur === 0 && i === 1);
      ctx.fillStyle = col;
      ctx.globalAlpha = lit ? 0.85 : 0.18;
      ctx.fillRect(x, by, Math.max(1, ww - 1), 14);
      ctx.globalAlpha = 1;
      if (ww > 52) uiText(ctx, name, x + ww / 2, by + 24, 10, lit ? INK : MUTED, "center");
      x += ww;
    });
    mathText(ctx, `4p → ⁴He + 2e⁺ + 2ν  ·  ${fix(Q_PP_TOTAL, 2)} MeV`, cx, by - 10, 12.5, INK, "center", false);
  };

  // ── 로슨 도표
  const drawLawson = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const g = plotFrame(ctx, 4, 4, w - 10, h - 8, "T (keV)", "nTτ");
    const lx = (Tk: number) => g.x + ((Math.log10(Tk) - 0) / 2) * g.w; // 1 ~ 100 keV
    const Y0 = 18;
    const Y1 = 23;
    const ly = (v: number) => g.y + g.h - ((Math.log10(v) - Y0) / (Y1 - Y0)) * g.h;
    // 눈금
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (const tk of [1, 2, 5, 10, 20, 50, 100]) {
      ctx.beginPath();
      ctx.moveTo(lx(tk), g.y);
      ctx.lineTo(lx(tk), g.y + g.h);
      ctx.stroke();
      if (tk < 100) uiText(ctx, String(tk), lx(tk), g.y + g.h + 9, 9.5, MUTED, "center");
    }
    for (let e = Y0; e <= Y1; e++) {
      ctx.beginPath();
      ctx.moveTo(g.x, ly(10 ** e));
      ctx.lineTo(g.x + g.w, ly(10 ** e));
      ctx.stroke();
      if (e < Y1) uiText(ctx, `10${sup(e)}`, g.x - 3, ly(10 ** e), 9.5, MUTED, "right");
    }
    // 곡선: 점화 · Q = 10 · Q = 1
    const curve = (f: (Tk: number) => number, col: string, lw: number, dash: number[] = []) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i <= 200; i++) {
        const Tk = 10 ** ((2 * i) / 200);
        const v = f(Tk);
        if (!Number.isFinite(v) || v > 10 ** (Y1 + 0.5)) {
          pen = false;
          continue;
        }
        const y = Math.max(g.y - 2, ly(v));
        if (pen) ctx.lineTo(lx(Tk), y);
        else ctx.moveTo(lx(Tk), y);
        pen = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };
    // 점화 영역 옅게 칠하기
    ctx.fillStyle = "rgba(214,69,69,0.06)";
    ctx.beginPath();
    ctx.moveTo(lx(1), g.y);
    for (let i = 0; i <= 200; i++) {
      const Tk = 10 ** ((2 * i) / 200);
      const v = ignitionTriple(Tk);
      ctx.lineTo(lx(Tk), Number.isFinite(v) ? Math.max(g.y, ly(v)) : g.y);
    }
    ctx.lineTo(lx(100), g.y);
    ctx.closePath();
    ctx.fill();
    curve(ignitionTriple, POS, 2);
    curve((Tk) => tripleForQ(Tk, 10), ORANGE, 1.4, [5, 3]);
    curve((Tk) => tripleForQ(Tk, 1), ACCENT, 1.6);
    // 3×10²¹ 기준선
    ctx.strokeStyle = MUTED;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(g.x, ly(3e21));
    ctx.lineTo(g.x + g.w, ly(3e21));
    ctx.stroke();
    ctx.setLineDash([]);
    const lab = (txt: string, Tk: number, f: (x: number) => number, col: string, dy: number) => {
      const v = f(Tk);
      if (Number.isFinite(v)) uiText(ctx, txt, lx(Tk), Math.max(g.y + 8, ly(v) + dy), 10.5, col, "center");
    };
    lab(tr("점화", "ignition"), 60, ignitionTriple, POS, -10);
    lab("Q = 10", 60, (x) => tripleForQ(x, 10), ORANGE, 12);
    lab("Q = 1", 60, (x) => tripleForQ(x, 1), ACCENT, 12);
    // 지금 점
    const px = lx(T);
    const py = ly(Math.max(10 ** (Y0 - 0.3), Math.min(10 ** (Y1 + 0.2), pl.triple)));
    glow(ctx, px, py, 18, pl.ignited ? "214,69,69" : "226,115,63", 0.35 + 0.15 * Math.sin(t.current * 4));
    ctx.fillStyle = pl.ignited ? POS : ORANGE;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing && s.w > 0, (dt) => {
    t.current += dt;
    if (view === "pp" && t.current > 4.8) {
      t.current = 0;
      ppStep.current = (ppStep.current + 1) % 3;
      tick();
    }
    draw();
    if (++frame % 15 === 0 && view === "lawson") tick();
  });

  const setView = (v: FusionView) => v !== view && set({ view: v }, true, tr("핵융합 보기", "Fusion view"));
  const goStep = (d: number) => {
    const nx = (ppStep.current + d + 3) % 3;
    ppStep.current = nx;
    t.current = 0;
    set({ step: nx }, true, tr("pp 연쇄 단계", "pp-chain step"));
  };
  const curStep = ppStep.current;
  const E0 = gamowPeak(EG_DT, T);
  const MK = T / KB_KEV / 1e6;
  const narrow = s.w > 0 && s.w < 520;
  const ppQ = [
    [`p + p → d + e⁺ + ν`, `${fix(PP_STEPS.pp, 2)} MeV (+ ${fix(PP_STEPS.annihilation, 2)})`],
    [`d + p → ³He + γ`, `${fix(PP_STEPS.dp, 2)} MeV`],
    [`³He + ³He → ⁴He + 2p`, `${fix(PP_STEPS.he3, 2)} MeV`],
  ] as const;
  return (
    <>
      <Stage s={s}>
        {view === "dt" && (
          <div style={readout}>
            <div>D + T → ⁴He + n</div>
            <div>Q = {fix(Q_DT, 2)} MeV</div>
            <div style={{ color: MUTED }}>
              kT = {fix(T, 0)} keV ({fix(MK, 0)} MK)
            </div>
            <div style={{ color: "#8B5CF6" }}>E₀ = {fix(E0, 1)} keV</div>
          </div>
        )}
        {view === "pp" && (
          <div style={readout}>
            <div>
              {curStep + 1}/3 · {ppQ[curStep]![0]}
            </div>
            <div style={{ color: MUTED }}>Q = {ppQ[curStep]![1]}</div>
          </div>
        )}
        {view === "lawson" && (
          <div style={{ ...readout, left: "auto", top: "auto", right: 8, bottom: 30, maxWidth: narrow ? "70%" : "48%" }}>
            <div>
              nTτ = {sci(pl.triple, 1)} keV·s/m³
            </div>
            <div>
              P<sub>fus</sub> = {sci(pl.Pf / 1e6, 2)} MW/m³
            </div>
            <div style={{ color: pl.ignited ? POS : pl.Q >= 1 ? ORANGE : INK }}>{pl.ignited ? tr("점화! (Q → ∞)", "Ignition! (Q → ∞)") : `Q = ${pl.Q < 0.01 ? sci(pl.Q, 1) : fix(pl.Q, 2)}`}</div>
          </div>
        )}
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          {(
            [
              ["dt", "D–T"],
              ["pp", tr("pp 연쇄 (태양)", "pp chain (Sun)")],
              ["lawson", tr("로슨 조건", "Lawson criterion")],
            ] as const
          ).map(([k, name]) => (
            <button key={k} type="button" style={chip(view === k)} aria-pressed={view === k} disabled={!interactive} onClick={() => setView(k)}>
              {name}
            </button>
          ))}
          {view === "pp" && (
            <>
              <button type="button" style={chip(false)} disabled={!interactive} onClick={() => goStep(-1)} aria-label={tr("이전 단계", "Previous step")}>
                <ChevronLeft size={14} />
              </button>
              <button type="button" style={chip(false)} disabled={!interactive} onClick={() => goStep(1)} aria-label={tr("다음 단계", "Next step")}>
                <ChevronRight size={14} />
              </button>
            </>
          )}
        </div>
        {interactive && view !== "pp" && (
          <div style={sliders(view === "lawson" ? (narrow ? 1 : 3) : 1)}>
            <Slider label="T" name={tr("플라스마 온도", "Plasma temperature")} value={T} min={1} max={100} step={0.5} show={`${fix(T, 0)} keV`} onSlide={(v, d) => set({ T: v }, d, tr("온도", "Temperature"))} />
            {view === "lawson" && (
              <>
                <Slider label="n" name={tr("밀도", "Density")} value={p.logn} min={18.5} max={21.5} step={0.05} show={sci(n, 1)} onSlide={(v, d) => set({ logn: v }, d, tr("밀도", "Density"))} />
                <Slider label="τ" name={tr("에너지 가둠 시간", "Energy confinement time")} value={p.logtau} min={-2} max={1.3} step={0.05} show={`${tau < 1 ? fix(tau, 2) : fix(tau, 1)} s`} onSlide={(v, d) => set({ logtau: v }, d, tr("가둠 시간", "Confinement time"))} />
              </>
            )}
          </div>
        )}
        {view === "dt" && (
          <Note style={{ margin: 0 }}>
            {tr(
              `두 핵은 + 끼리 밀어내요(쿨롱 장벽 ≈ ${fix(coulombV(1, 1, R_DT), 2)} MeV). 플라스마 온도의 평균 에너지는 그보다 훨씬 작아서, 맥스웰 분포의 꼬리(파랑)와 양자 터널링 확률(주황)이 겹치는 좁은 감마 봉우리(보라)에서만 반응이 일어나요. 나온 에너지는 운동량 보존 때문에 가벼운 중성자가 4/5 를 가져가요.`,
              `The two nuclei repel (Coulomb barrier ≈ ${fix(coulombV(1, 1, R_DT), 2)} MeV), far above the average thermal energy. Reactions happen only in the narrow Gamow peak (violet), where the Maxwell tail (blue) overlaps the tunnelling probability (orange). Momentum conservation gives the light neutron 4/5 of the energy.`,
            )}
          </Note>
        )}
        {view === "pp" && (
          <Note style={{ margin: 0 }}>
            {tr(
              `태양 중심(약 1570만 K) 의 주된 반응. 첫 단계는 약한 상호작용이라 양성자 하나가 짝을 찾는 데 평균 수십억 년이 걸려요 — 그래서 태양이 오래 타요. 중성미자 2개가 평균 ${fix(2 * PP_NU_MEAN, 2)} MeV 를 가지고 그대로 빠져나가요.`,
              `The Sun's main reaction (core ≈ 15.7 million K). The first step goes through the weak force, so a proton waits billions of years on average — that's why the Sun burns so long. Two neutrinos carry off about ${fix(2 * PP_NU_MEAN, 2)} MeV and escape straight out.`,
            )}
          </Note>
        )}
        {view === "lawson" && (
          <Note style={{ margin: 0 }}>
            {tr(
              "알파 입자 가열(3.5 MeV)이 열 손실 3nT/τ 와 제동 복사를 메우면 점화 — 스스로 탄다. D–T 의 점화 조건은 약 15 keV 에서 nTτ ≈ 3×10²¹ keV·s/m³ 로 가장 낮아요. Q = 핵융합 출력 ÷ 밖에서 넣은 가열.",
              "Ignition: alpha heating (3.5 MeV) covers the heat loss 3nT/τ plus bremsstrahlung, so the plasma burns by itself. For D–T the minimum is about nTτ ≈ 3×10²¹ keV·s/m³ near 15 keV. Q = fusion power ÷ external heating.",
            )}
          </Note>
        )}
      </div>
    </>
  );
}

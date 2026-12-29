import { useEffect, useMemo, useRef, type PointerEvent as RPointerEvent } from "react";
import { tr } from "../../../i18n";
import { Slider } from "../../../render/figureKit";
import { ACCENT, arrow, bar, fitCanvas, fix, GRID, hint, INK, local, mathText, MUTED, ORANGE, sliders, stage, uiText, useLoop, useSize } from "../engines/b-kit";
import { computeForces, createLattice, diAmplitudes, diOmega, launchPacket, monoOmega, nearestAtom, radialPulse, resetLattice, soundSpeeds, stepLattice, type Lattice, type LatticeKind } from "../engines/b-solid";
import { Chip, HEAT, rich, Sep, type ViewProps } from "./b-solid-common";

/** 격자 진동(2차원 포논) · 1차원 사슬 분산 관계 */

// ─────────────────────────────────────────── 격자 진동

export interface LatState {
  kind: LatticeKind;
  /** 용수철 상수 (상대값) */
  K: number;
  /** 열욕 온도 (K) */
  T: number;
  /** 변위 확대 배율 (그림만) */
  exag: number;
  /** 열욕: 전체 / 없음 / 왼쪽 뜨겁고 오른쪽 차갑게 */
  bath: "all" | "off" | "grad";
  /** 운동 에너지로 색칠 */
  heat: boolean;
}

/** 원자 간격 (px) — 상자가 커지면 원자 수가 늘어난다 */
const A = 30;
/** 300 K 에 해당하는 kT (격자 단위: 질량 1, 길이 px) — 300 K에서 변위 ≈ 1.5 px */
const KT300 = 2.2;
const DT = 0.05;
/** 실제 1초 = 시뮬레이션 시간 8 */
const SPEED = 8;
const GAMMA = 0.5;

function applyBath(L: Lattice, bath: LatState["bath"], kT: number): void {
  for (let i = 0; i < L.n; i++) {
    const c = i % L.cols;
    if (bath === "all") L.bath[i] = kT;
    else if (bath === "off") L.bath[i] = -1;
    else L.bath[i] = c <= 2 ? Math.max(kT, KT300) * 1.5 : c >= L.cols - 3 ? 0 : -1;
  }
}

export function LatticeView({ st, set, playing, interactive, play }: ViewProps<LatState>) {
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const dy = st.kind === "tri" ? (A * Math.sqrt(3)) / 2 : A;
  const cols = Math.max(4, Math.floor((w - 28) / A) + 1);
  const rows = Math.max(4, Math.floor((h - 46) / dy) + 1);
  const lat = useMemo(() => {
    const gw = (cols - 1) * A + (st.kind === "tri" ? A / 2 : 0);
    const gh = (rows - 1) * dy;
    return createLattice(cols, rows, st.kind, A, Math.round((w - gw) / 2), Math.round((h - 18 - gh) / 2));
  }, [cols, rows, st.kind, dy, w, h]);
  const sim = useRef({ hold: -1, hx: 0, hy: 0, acc: 0, frame: 0, tm: 0, ek: 0 });
  const kT = (KT300 * st.T) / 300;

  useEffect(() => {
    applyBath(lat, st.bath, kT);
  }, [lat, st.bath, kT]);

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const L = lat;
    const ex = st.exag;
    ctx.clearRect(0, 0, w, h);
    if (st.bath === "grad") {
      ctx.fillStyle = "rgba(226,115,63,0.08)";
      ctx.fillRect(0, 0, L.x0[3]! - A / 2, h);
      ctx.fillStyle = "rgba(37,99,235,0.06)";
      ctx.fillRect(L.x0[L.cols - 3]! - A / 2, 0, w, h);
    }
    // 결합
    ctx.strokeStyle = "#CBD0D8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let b = 0; b < L.bi.length; b++) {
      if (L.bk[b]! < 1) continue;
      const i = L.bi[b]!;
      const j = L.bj[b]!;
      ctx.moveTo(L.x0[i]! + ex * (L.x[i]! - L.x0[i]!), L.y0[i]! + ex * (L.y[i]! - L.y0[i]!));
      ctx.lineTo(L.x0[j]! + ex * (L.x[j]! - L.x0[j]!), L.y0[j]! + ex * (L.y[j]! - L.y0[j]!));
    }
    ctx.stroke();
    // 원자
    let ek = 0;
    let free = 0;
    const r = A * 0.17;
    for (let i = 0; i < L.n; i++) {
      const sx = L.x0[i]! + ex * (L.x[i]! - L.x0[i]!);
      const sy = L.y0[i]! + ex * (L.y[i]! - L.y0[i]!);
      if (L.pin[i]) {
        ctx.fillStyle = "#D5D9E0";
      } else {
        const e = 0.5 * (L.vx[i]! ** 2 + L.vy[i]! ** 2);
        ek += e;
        free++;
        ctx.fillStyle = st.heat ? (HEAT[Math.min(63, Math.round((e / (4 * KT300)) * 63))] as string) : INK;
      }
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 끄는 원자
    const s = sim.current;
    if (s.hold >= 0) {
      const i = s.hold;
      const sx = L.x0[i]! + ex * (L.x[i]! - L.x0[i]!);
      const sy = L.y0[i]! + ex * (L.y[i]! - L.y0[i]!);
      ctx.strokeStyle = ORANGE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(L.x0[i]!, L.y0[i]!);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 읽기 칸
    if (s.frame % 12 === 0 || s.tm === 0) {
      s.ek = free ? ek / free : 0;
      s.tm = (300 * s.ek) / KT300;
    }
    s.frame++;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(8, 8, 176, 44, 8);
    ctx.fill();
    ctx.stroke();
    mathText(ctx, "T", 18, 22, 14);
    uiText(ctx, st.bath === "off" ? tr("= 열욕 없음", "= no heat bath") : st.bath === "grad" ? tr("= 왼쪽 열욕 → 오른쪽 0 K", "= hot left → 0 K right") : `= ${Math.round(st.T)} K`, 30, 22, 12, INK);
    uiText(ctx, `${tr("원자 운동 온도", "Kinetic temperature")} ≈ ${Math.round(s.tm)} K`, 18, 40, 11.5, MUTED);
    uiText(ctx, tr("원자를 끌었다 놓기 · 빈 곳 누르기 = 충격파", "Drag & release an atom · tap empty space for a pulse"), 10, h - 12, 11, MUTED);
    if (st.heat) {
      const gx = w - 104;
      for (let k = 0; k < 64; k++) {
        ctx.fillStyle = HEAT[k] as string;
        ctx.fillRect(gx + k * 1.4, h - 16, 1.6, 7);
      }
      uiText(ctx, tr("운동 에너지", "Kinetic energy"), gx + 45, h - 25, 10.5, MUTED, "center");
    }
  };

  useLoop(playing, (dt) => {
    const s = sim.current;
    s.acc = Math.min(s.acc + dt * SPEED, DT * 14);
    while (s.acc >= DT) {
      stepLattice(lat, DT, st.K, 1, GAMMA, s.hold, s.hx, s.hy);
      s.acc -= DT;
    }
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  const toModel = (p: { x: number; y: number }, i: number) => {
    const ex = st.exag;
    let dx = (p.x - lat.x0[i]!) / ex;
    let dy2 = (p.y - lat.y0[i]!) / ex;
    const d = Math.hypot(dx, dy2);
    const max = A * 0.9;
    if (d > max) {
      dx *= max / d;
      dy2 *= max / d;
    }
    sim.current.hx = lat.x0[i]! + dx;
    sim.current.hy = lat.y0[i]! + dy2;
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    let best = -1;
    let bd = 16 * 16;
    for (let i = 0; i < lat.n; i++) {
      if (lat.pin[i]) continue;
      const d = (lat.x0[i]! + st.exag * (lat.x[i]! - lat.x0[i]!) - p.x) ** 2 + (lat.y0[i]! + st.exag * (lat.y[i]! - lat.y0[i]!) - p.y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best >= 0) {
      sim.current.hold = best;
      toModel(p, best);
    } else {
      const i = nearestAtom(lat, p.x, p.y, A * 2);
      if (i >= 0) {
        radialPulse(lat, i, A * 0.35);
        computeForces(lat, st.K);
      }
    }
    play();
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (sim.current.hold >= 0) toModel(local(e), sim.current.hold);
  };
  const up = () => {
    sim.current.hold = -1;
  };

  const preset = (kind: "thermal" | "long" | "trans" | "pulse" | "grad") => {
    resetLattice(lat);
    const { cl, ct } = soundSpeeds(st.kind, st.K, 1, A);
    if (kind === "long") launchPacket(lat, false, A * 0.22, (2 * Math.PI) / (5 * A), cl);
    if (kind === "trans") launchPacket(lat, true, A * 0.22, (2 * Math.PI) / (5 * A), ct);
    if (kind === "pulse") radialPulse(lat, Math.floor(lat.rows / 2) * lat.cols + Math.floor(lat.cols / 2), A * 0.45);
    computeForces(lat, st.K);
    const bath = kind === "thermal" ? "all" : kind === "grad" ? "grad" : "off";
    set({ ...st, bath }, tr("격자 장면", "Lattice preset"));
    play();
  };
  const slCols = w >= 560 ? 3 : 2;

  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ position: "absolute", inset: 0, width: w, height: h, touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: "grab" }} />
      </div>
      <div style={bar}>
        <Chip on={st.kind === "square"} onClick={() => set({ ...st, kind: "square" }, tr("격자 모양", "Lattice type"))}>
          {tr("정사각 격자", "Square")}
        </Chip>
        <Chip on={st.kind === "tri"} onClick={() => set({ ...st, kind: "tri" }, tr("격자 모양", "Lattice type"))}>
          {tr("삼각 격자", "Triangular")}
        </Chip>
        <Sep />
        <Chip on={st.bath === "all"} onClick={() => preset("thermal")}>
          {tr("열 진동", "Thermal")}
        </Chip>
        <Chip on={false} onClick={() => preset("long")}>
          {tr("세로파", "Longitudinal")}
        </Chip>
        <Chip on={false} onClick={() => preset("trans")}>
          {tr("가로파", "Transverse")}
        </Chip>
        <Chip on={false} onClick={() => preset("pulse")}>
          {tr("충격파", "Pulse")}
        </Chip>
        <Chip on={st.bath === "grad"} onClick={() => preset("grad")}>
          {tr("열전도", "Heat flow")}
        </Chip>
        <Sep />
        <Chip on={st.heat} onClick={() => set({ ...st, heat: !st.heat }, tr("에너지 색", "Energy colours"))}>
          {tr("에너지 색", "Energy colours")}
        </Chip>
      </div>
      <div style={sliders(slCols)}>
        <Slider label="T" name={tr("온도", "Temperature")} value={st.T} min={0} max={1000} step={10} show={`${Math.round(st.T)} K`} onSlide={(v, done) => set({ ...st, T: v, bath: st.bath === "off" ? "all" : st.bath }, done ? tr("온도", "Temperature") : undefined)} />
        <Slider label="K" name={tr("용수철 상수", "Spring constant")} value={st.K} min={0.3} max={3} step={0.05} show={fix(st.K, 2)} onSlide={(v, done) => set({ ...st, K: v }, done ? tr("용수철 상수", "Spring constant") : undefined)} />
        <Slider label="×" name={tr("변위 확대", "Displacement zoom")} value={st.exag} min={1} max={6} step={0.5} show={`×${fix(st.exag, 1)}`} onSlide={(v, done) => set({ ...st, exag: v }, done ? tr("변위 확대", "Displacement zoom") : undefined)} />
      </div>
    </>
  );
}

// ─────────────────────────────────────────── 분산 관계

export interface DispState {
  diatomic: boolean;
  /** 파수 k (π/a 단위, −2 ~ 2) */
  kk: number;
  K: number;
  /** 무거운 원자 / 가벼운 원자 질량비 */
  ratio: number;
  optical: boolean;
}

/** 지금 상태의 ω (√(K/m) 단위가 아닌 실제 값, m = 1, a = 1) */
function omegaOf(s: DispState, kk: number, optical = s.optical): number {
  const k = kk * Math.PI;
  return s.diatomic ? diOmega(k, s.K, 1, s.ratio, 1, optical) : monoOmega(k, s.K, 1, 1);
}

export function DispersionView({ st, set, playing, interactive }: ViewProps<DispState>) {
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const sim = useRef({ t: 0, drag: false });
  const amp = useRef(new Float64Array(3));
  const cur = useRef(st);
  cur.current = st;

  // 그래프 칸
  const gx0 = 52;
  const gx1 = w - 18;
  const gy0 = 14;
  const gy1 = Math.round(h * 0.5);
  const wmax = st.diatomic ? Math.sqrt(2 * st.K * (1 + 1 / st.ratio)) : 2 * Math.sqrt(st.K);
  const ytop = wmax * 1.2;
  const X = (kk: number) => gx0 + ((kk + 2) / 4) * (gx1 - gx0);
  const Y = (om: number) => gy1 - (om / ytop) * (gy1 - gy0);

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    // 제1 브릴루앙 영역
    ctx.fillStyle = "rgba(37,99,235,0.06)";
    ctx.fillRect(X(-1), gy0, X(1) - X(-1), gy1 - gy0);
    ctx.strokeStyle = "rgba(37,99,235,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(-1), gy0);
    ctx.lineTo(X(-1), gy1);
    ctx.moveTo(X(1), gy0);
    ctx.lineTo(X(1), gy1);
    ctx.stroke();
    ctx.setLineDash([]);
    uiText(ctx, tr("제1 브릴루앙 영역", "1st Brillouin zone"), X(-0.5), gy0 + 9, 11, ACCENT, "center");
    // 축
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    arrow(ctx, gx0 - 4, gy1, gx1 + 6, gy1, 6);
    arrow(ctx, X(0), gy1 + 2, X(0), gy0 - 6, 6);
    mathText(ctx, "k", gx1 + 2, gy1 - 10, 14);
    mathText(ctx, "ω", X(0) + 8, gy0 + 2, 14);
    const ticks: [number, string][] = [
      [-2, "−2π/a"],
      [-1, "−π/a"],
      [1, "π/a"],
      [2, "2π/a"],
    ];
    for (const [k, s] of ticks) {
      ctx.beginPath();
      ctx.moveTo(X(k), gy1);
      ctx.lineTo(X(k), gy1 + 4);
      ctx.stroke();
      mathText(ctx, s, X(k), gy1 + 13, 12, INK, "center", false);
    }
    // 소리 직선 ω = c k (긴 파장)
    const c = Math.sqrt(st.K) * (st.diatomic ? Math.sqrt(1 / (2 * (1 + st.ratio))) : 1) * Math.PI;
    ctx.strokeStyle = MUTED;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    const kEnd = Math.min(st.diatomic ? 0.6 : 1.2, ytop / c);
    ctx.lineTo(X(kEnd), Y(c * kEnd));
    ctx.stroke();
    ctx.setLineDash([]);
    // 띠틈 (이원자)
    if (st.diatomic) {
      const lo = omegaOf(st, 1, false);
      const hi = omegaOf(st, 1, true);
      if (hi - lo > 1e-3) {
        ctx.fillStyle = "rgba(156,163,175,0.16)";
        ctx.fillRect(gx0, Y(hi), gx1 - gx0, Y(lo) - Y(hi));
        uiText(ctx, tr("띠틈 (전파 안 되는 ω)", "Gap (no waves at this ω)"), gx1 - 4, (Y(hi) + Y(lo)) / 2, 11, MUTED, "right");
      }
    }
    // 곡선: 영역 안은 실선, 밖은 주기적으로 되풀이 (점선)
    const branches = st.diatomic ? [false, true] : [false];
    for (const opt of branches) {
      const col = opt ? ORANGE : ACCENT;
      for (const inside of [false, true]) {
        ctx.strokeStyle = col;
        ctx.globalAlpha = inside ? 1 : 0.45;
        ctx.lineWidth = inside ? 2.2 : 1.5;
        ctx.setLineDash(inside ? [] : [5, 4]);
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i <= 320; i++) {
          const kk = -2 + (4 * i) / 320;
          const ins = Math.abs(kk) <= 1.0001;
          if (ins !== inside) {
            pen = false;
            continue;
          }
          const px = X(kk);
          const py = Y(omegaOf(st, kk, opt));
          if (pen) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
          pen = true;
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      if (st.diatomic) uiText(ctx, opt ? tr("광학 가지", "Optical") : tr("음향 가지", "Acoustic"), X(1) + 6, Y(omegaOf(st, 1, opt)) + (opt ? -9 : 9), 11, col);
    }
    // 고른 점
    const om = omegaOf(st, st.kk);
    const hgt = 1e-4;
    const vg = (omegaOf(st, st.kk + hgt) - omegaOf(st, st.kk - hgt)) / (2 * hgt * Math.PI);
    ctx.strokeStyle = ORANGE;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(st.kk), gy1);
    ctx.lineTo(X(st.kk), Y(om));
    ctx.lineTo(X(0), Y(om));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#fff";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(X(st.kk), Y(om), 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 읽기 줄
    const lam = Math.abs(st.kk) < 1e-3 ? "∞" : fix(2 / Math.abs(st.kk), 2);
    const sk = Math.sqrt(st.K);
    rich(ctx, [{ t: "ω" }, ` = ${fix(om / sk, 3)} √(K/m)     `, { t: "v", sub: "g" }, " = dω/dk = ", `${fix(vg / sk, 3)} a√(K/m)     `, { t: "λ" }, ` = ${lam} a`], w / 2, gy1 + 34, 13, INK, "center");

    // ── 사슬
    const top = gy1 + 50;
    const rowH = (h - top - 10) / 2;
    const y1 = top + rowH * 0.45;
    const y2 = top + rowH * 1.45;
    const x0 = 90;
    const N = Math.max(8, Math.floor((w - x0 - 24) / 30));
    const sp = (w - x0 - 24) / (N - 1);
    const om2 = omegaOf(st, st.kk);
    const t = sim.current.t;
    const a3 = amp.current;
    if (st.diatomic) diAmplitudes(st.kk * Math.PI, st.K, 1, st.ratio, 1, st.optical, a3);
    const disp = (j: number) => {
      if (!st.diatomic) return Math.cos(Math.PI * st.kk * j - om2 * t);
      const ph = Math.PI * st.kk * (j >> 1) - om2 * t;
      return j % 2 === 0 ? a3[0]! * Math.cos(ph) : a3[1]! * Math.cos(ph) - a3[2]! * Math.sin(ph);
    };
    uiText(ctx, tr("세로파", "Longitudinal"), 10, y1, 11.5, MUTED);
    uiText(ctx, tr("가로파", "Transverse"), 10, y2, 11.5, MUTED);
    const AL = sp * 0.3;
    const AT = Math.min(rowH * 0.34, sp * 0.9);
    // 연속 파동 안내선 (단원자): 영역 밖 k는 영역 안 k와 원자 자리에서 똑같다
    if (!st.diatomic) {
      const guide = (kk: number, col: string, dash: number[]) => {
        ctx.strokeStyle = col;
        ctx.setLineDash(dash);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let px = x0; px <= x0 + sp * (N - 1); px += 2) {
          const j = (px - x0) / sp;
          const yy = y2 - AT * Math.cos(Math.PI * kk * j - om2 * t);
          if (px === x0) ctx.moveTo(px, yy);
          else ctx.lineTo(px, yy);
        }
        ctx.stroke();
      };
      if (Math.abs(st.kk) > 1) {
        guide(st.kk, "rgba(226,115,63,0.7)", [4, 3]);
        guide(st.kk - 2 * Math.sign(st.kk), "rgba(37,99,235,0.5)", []);
        uiText(ctx, tr("영역 밖 k ≡ k − 2π/a : 원자 자리에서는 똑같은 움직임", "k outside the zone ≡ k − 2π/a: identical motion at every atom"), X(0), gy0 + 26, 11, ORANGE, "center");
      } else guide(st.kk, "rgba(37,99,235,0.35)", []);
      ctx.setLineDash([]);
    }
    // 세로파: 용수철(지그재그) + 원자
    ctx.strokeStyle = "#B8BEC8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 0; j < N - 1; j++) {
      const xa = x0 + j * sp + AL * disp(j);
      const xb = x0 + (j + 1) * sp + AL * disp(j + 1);
      const seg = (xb - xa) / 8;
      ctx.moveTo(xa, y1);
      for (let q = 1; q < 8; q++) ctx.lineTo(xa + q * seg, y1 + (q % 2 ? -4 : 4));
      ctx.lineTo(xb, y1);
    }
    ctx.stroke();
    // 가로파 줄
    ctx.beginPath();
    for (let j = 0; j < N; j++) {
      const px = x0 + j * sp;
      const py = y2 - AT * disp(j);
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    for (let j = 0; j < N; j++) {
      const heavy = st.diatomic && j % 2 === 1;
      const rad = heavy ? 5 + Math.min(4, st.ratio) : 5;
      const d = disp(j);
      ctx.fillStyle = heavy ? "#5B6472" : st.diatomic ? ACCENT : INK;
      // 평형 자리 눈금
      ctx.fillStyle = GRID;
      ctx.fillRect(x0 + j * sp - 0.5, y1 + 9, 1, 5);
      ctx.fillStyle = heavy ? "#5B6472" : st.diatomic ? ACCENT : INK;
      ctx.beginPath();
      ctx.arc(x0 + j * sp + AL * d, y1, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x0 + j * sp, y2 - AT * d, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  useLoop(playing, (dt) => {
    sim.current.t += dt * 2.2;
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  const pick = (e: RPointerEvent<HTMLCanvasElement>, first: boolean) => {
    const p = local(e);
    const kk = Math.max(-2, Math.min(2, Math.round((((p.x - gx0) / (gx1 - gx0)) * 4 - 2) * 100) / 100));
    const s = cur.current;
    let optical = s.optical;
    if (first && s.diatomic) optical = Math.abs(Y(omegaOf(s, kk, true)) - p.y) < Math.abs(Y(omegaOf(s, kk, false)) - p.y);
    set({ ...s, kk, optical });
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const p = local(e);
    if (p.y > gy1 + 16) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sim.current.drag = true;
    pick(e, true);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (sim.current.drag) pick(e, false);
  };
  const up = () => {
    if (!sim.current.drag) return;
    sim.current.drag = false;
    set(cur.current, tr("파수 k", "Wavenumber k"));
  };

  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ position: "absolute", inset: 0, width: w, height: h, touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: "crosshair" }} />
      </div>
      <div style={bar}>
        <Chip on={!st.diatomic} onClick={() => set({ ...st, diatomic: false }, tr("사슬 종류", "Chain type"))}>
          {tr("단원자 사슬", "Monatomic chain")}
        </Chip>
        <Chip on={st.diatomic} onClick={() => set({ ...st, diatomic: true, kk: Math.max(-1, Math.min(1, st.kk)) }, tr("사슬 종류", "Chain type"))}>
          {tr("이원자 사슬", "Diatomic chain")}
        </Chip>
        {st.diatomic && (
          <>
            <Sep />
            <Chip on={!st.optical} onClick={() => set({ ...st, optical: false }, tr("가지", "Branch"))}>
              {tr("음향 가지", "Acoustic")}
            </Chip>
            <Chip on={st.optical} onClick={() => set({ ...st, optical: true }, tr("가지", "Branch"))}>
              {tr("광학 가지", "Optical")}
            </Chip>
          </>
        )}
        <Sep />
        <Chip on={Math.abs(Math.abs(st.kk) - 1) < 1e-6} onClick={() => set({ ...st, kk: 1 }, tr("영역 끝", "Zone boundary"))}>
          {tr("영역 끝 k = π/a", "Zone edge k = π/a")}
        </Chip>
        <span style={{ ...hint, marginLeft: 4 }}>{tr("그래프를 끌어 k 고르기", "Drag on the graph to pick k")}</span>
      </div>
      <div style={sliders(st.diatomic && w >= 560 ? 3 : 2)}>
        <Slider label="k" name={tr("파수", "Wavenumber")} value={st.kk} min={-2} max={2} step={0.01} show={`${fix(st.kk, 2)}π/a`} onSlide={(v, done) => set({ ...st, kk: v }, done ? tr("파수 k", "Wavenumber k") : undefined)} />
        <Slider label="K" name={tr("용수철 상수", "Spring constant")} value={st.K} min={0.3} max={3} step={0.05} show={fix(st.K, 2)} onSlide={(v, done) => set({ ...st, K: v }, done ? tr("용수철 상수", "Spring constant") : undefined)} />
        {st.diatomic && <Slider label="M/m" name={tr("질량비", "Mass ratio")} value={st.ratio} min={1} max={5} step={0.1} show={fix(st.ratio, 1)} onSlide={(v, done) => set({ ...st, ratio: v }, done ? tr("질량비", "Mass ratio") : undefined)} />}
      </div>
    </>
  );
}

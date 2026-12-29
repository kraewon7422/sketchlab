import { Pause, Play, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { onBtn, Slider } from "../../../render/figureKit";
import { tr } from "../../../i18n";
import { borisStep, cyclotronPeriod, cyclotronRadius } from "../engines/b-em";
import { ACCENT, bar, fitCanvas, hint, INK, local, mathText, ME, MP, MUTED, NEG, ORANGE, POS, QE, readout, sci, sliders, stage, uiText, useLoop, useSize } from "../engines/b-kit";
import { Btn, Line, Sep, Toggle, type SubProps } from "./b-em-ui";

/**
 * 하전 입자 — 균일한 B(종이에 수직)와 E 속의 전자·양성자·알파 입자 (SI 값, 보리스 적분).
 *   원운동: r = mv/|q|B, T = 2πm/|q|B · E×B 표류: v = E/B · 속도 선택기: E/B 속력만 곧게 지나간다.
 * 입자마다 화면 축척과 시간 배율을 따로 둬 궤도가 보기 좋은 크기로 나온다.
 */

type Sp = "e" | "p" | "a";
type Mode = "cyc" | "exb" | "sel";
export interface QState {
  sp: Sp;
  mode: Mode;
  /** B 배율 (부호: + 종이에서 나옴 ⊙) */
  B: number;
  /** v 배율 */
  v: number;
  /** E 배율 (0~1) */
  E: number;
  /** 발사 각 (도, 화면 기준) */
  ang: number;
}
export const Q_DEFAULT: QState = { sp: "e", mode: "cyc", B: 1, v: 1, E: 0.4, ang: 0 };

interface Species {
  m: number;
  q: number;
  /** 기준 B (T), 기준 속력 (m/s) */
  B0: number;
  v0: number;
  /** 1 px = ? m */
  px: number;
  /** 실제 1초에 흐르는 모의 시간 (s) */
  tps: number;
}
const M_ALPHA = 6.644_657_3357e-27; // 알파 입자 질량 (CODATA 2018)
const SPECIES: Record<Sp, Species> = {
  e: { m: ME, q: -QE, B0: 1e-3, v0: 2e6, px: 1e-4, tps: 12e-9 },
  p: { m: MP, q: QE, B0: 0.2, v0: 1e6, px: 5e-4, tps: 110e-9 },
  a: { m: M_ALPHA, q: 2 * QE, B0: 0.2, v0: 1e6, px: 5e-4, tps: 110e-9 },
};
const NAME: Record<Sp, () => string> = {
  e: () => tr("전자 e⁻", "Electron e⁻"),
  p: () => tr("양성자 p⁺", "Proton p⁺"),
  a: () => tr("알파 입자 α²⁺", "Alpha α²⁺"),
};
const TRAIL = 3000;
const POOL = 64;

export default function Particle({ interactive, st, set }: SubProps<QState>): ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const { w, h } = useSize(box);
  const [playing, setPlaying] = useState(false);
  const sp = SPECIES[st.sp];
  const Bt = st.B * sp.B0; // T, + = ⊙
  const v0 = st.v * sp.v0;
  const Emax = 2 * sp.v0 * sp.B0;
  const Ev = st.E * Emax;

  // 시뮬레이션 상태 (매 프레임 바뀌므로 ref)
  const sim = useRef({ s: new Float64Array(4), trail: new Float32Array(2 * TRAIL), tn: 0, th: 0, t: 0, pool: new Float64Array(4 * POOL), alive: new Uint8Array(POOL), spawn: 0, passed: 0, lost: 0, rng: 1 });
  const [stats, setStats] = useState({ t: 0, passed: 0, lost: 0 });
  const live = useRef(st);
  live.current = st;
  const tip = useRef<{ x: number; y: number } | null>(null);

  /** 발사 지점 (m, 수학 좌표, 가운데 기준) */
  const launch = useCallback((): [number, number] => {
    if (st.mode === "exb") {
      // 표류 방향(E×B)의 반대쪽 끝에서, 사이클로이드가 휘는 쪽의 반대편 높이에서 출발
      const right = Bt >= 0;
      const down = sp.q < 0;
      return [(right ? -1 : 1) * (w * 0.36) * sp.px, (down ? 1 : -1) * (h * 0.32) * sp.px];
    }
    // 원운동: 예상 원의 중심이 화면 가운데 오도록 출발점을 잡는다 (원이 너무 크면 가장자리 근처에서)
    if (Bt === 0) return [0, 0];
    const a = (-st.ang * Math.PI) / 180;
    const fx = sp.q * Math.sin(a) * Bt;
    const fy = -sp.q * Math.cos(a) * Bt;
    const f = Math.hypot(fx, fy);
    const r = Math.min(cyclotronRadius(sp.m, v0, sp.q, Bt), (Math.min(w, h) / 2 - 24) * sp.px);
    return [(-fx / f) * r, (-fy / f) * r];
  }, [st.mode, st.ang, w, h, sp, Bt, v0]);

  const reset = useCallback(() => {
    const S = sim.current;
    const [x, y] = launch();
    const a = (-st.ang * Math.PI) / 180;
    S.s[0] = x;
    S.s[1] = y;
    S.s[2] = v0 * Math.cos(a);
    S.s[3] = v0 * Math.sin(a);
    if (st.mode === "exb") {
      S.s[2] = 0;
      S.s[3] = 0;
      S.s[2] = v0 * 0.25 * Math.cos(a);
      S.s[3] = v0 * 0.25 * Math.sin(a);
    }
    S.tn = 0;
    S.th = 0;
    S.t = 0;
    S.alive.fill(0);
    S.passed = 0;
    S.lost = 0;
    S.spawn = 0;
    setStats({ t: 0, passed: 0, lost: 0 });
  }, [launch, st.ang, st.mode, v0]);

  // 설정이 바뀌면 멈춘 상태에서는 처음으로
  const playRef = useRef(playing);
  playRef.current = playing;
  useEffect(() => {
    if (!playRef.current) reset();
  }, [reset, st.sp, st.B, st.E]);

  // 속도 선택기 판 위치 (px, 가운데 기준)
  const plate = { x0: -w * 0.3, x1: w * 0.3, gap: Math.min(h * 0.28, 110), wall: w * 0.38 };

  const draw = useCallback(() => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const S = sim.current;
    const cx = w / 2;
    const cy = h / 2;
    const X = (m: number) => cx + m / sp.px;
    const Y = (m: number) => cy - m / sp.px;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);

    // 장 표시
    const sym = (x: number, y: number, out: boolean) => {
      ctx.strokeStyle = ctx.fillStyle = "#C3C8D0";
      ctx.lineWidth = 1;
      if (out) {
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(x - 3.5, y - 3.5);
        ctx.lineTo(x + 3.5, y + 3.5);
        ctx.moveTo(x + 3.5, y - 3.5);
        ctx.lineTo(x - 3.5, y + 3.5);
        ctx.stroke();
      }
    };
    if (st.mode === "sel") {
      const { x0, x1, gap, wall } = plate;
      for (let x = x0 + 16; x < x1; x += 32) for (let y = -gap + 18; y < gap; y += 32) sym(cx + x, cy + y, false);
      // 전기장 화살표 (위 + 판 → 아래 − 판)
      ctx.strokeStyle = ctx.fillStyle = "rgba(226,115,63,0.35)";
      ctx.lineWidth = 1;
      for (let x = x0 + 32; x < x1; x += 64) {
        ctx.beginPath();
        ctx.moveTo(cx + x, cy - gap + 6);
        ctx.lineTo(cx + x, cy + gap - 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx + x, cy + gap - 4);
        ctx.lineTo(cx + x - 3.5, cy + gap - 11);
        ctx.lineTo(cx + x + 3.5, cy + gap - 11);
        ctx.fill();
      }
      // 판
      ctx.fillStyle = "#F3D2C6";
      ctx.strokeStyle = POS;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(cx + x0, cy - gap - 8, x1 - x0, 8, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#C9DAEE";
      ctx.strokeStyle = NEG;
      ctx.beginPath();
      ctx.roundRect(cx + x0, cy + gap, x1 - x0, 8, 2);
      ctx.fill();
      ctx.stroke();
      uiText(ctx, "+", cx + x0 - 10, cy - gap - 4, 14, POS, "center");
      uiText(ctx, "−", cx + x0 - 10, cy + gap + 4, 14, NEG, "center");
      // 출구 벽과 틈
      ctx.fillStyle = "#D1D5DB";
      ctx.fillRect(cx + wall, cy - gap - 8, 5, gap + 2);
      ctx.fillRect(cx + wall, cy + 6, 5, gap + 2);
      // 쏘는 곳
      ctx.fillStyle = "#4B5563";
      ctx.beginPath();
      ctx.roundRect(cx - w * 0.47, cy - 9, 26, 18, 4);
      ctx.fill();
      mathText(ctx, "E", cx + x1 + 10, cy - gap / 2, 14, ORANGE);
      mathText(ctx, "B ⊗", cx + x1 + 10, cy + gap / 2, 14, MUTED);
    } else {
      for (let x = 20; x < w; x += 40) for (let y = 20; y < h; y += 40) if (Bt !== 0) sym(x, y, Bt > 0);
      if (st.mode === "exb" && Ev > 0) {
        ctx.strokeStyle = ctx.fillStyle = "rgba(226,115,63,0.35)";
        for (let x = 40; x < w; x += 80) {
          ctx.beginPath();
          ctx.moveTo(x, h - 12);
          ctx.lineTo(x, 18);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(x, 10);
          ctx.lineTo(x - 3.5, 18);
          ctx.lineTo(x + 3.5, 18);
          ctx.fill();
        }
      }
    }

    // 예상 궤도 (원운동)
    if (st.mode === "cyc" && Bt !== 0 && S.tn === 0) {
      const r = cyclotronRadius(sp.m, v0, sp.q, Bt);
      const a = (-st.ang * Math.PI) / 180;
      // 중심: 힘 방향 = q v × B
      const fx = sp.q * Math.sin(a) * Bt;
      const fy = -sp.q * Math.cos(a) * Bt;
      const f = Math.hypot(fx, fy);
      const [lx, ly] = launch();
      ctx.strokeStyle = "rgba(37,99,235,0.45)";
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(X(lx + (fx / f) * r), Y(ly + (fy / f) * r), r / sp.px, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.setLineDash([]);
      // 반지름 표시
      ctx.strokeStyle = MUTED;
      ctx.beginPath();
      ctx.moveTo(X(lx), Y(ly));
      ctx.lineTo(X(lx + (fx / f) * r), Y(ly + (fy / f) * r));
      ctx.stroke();
      mathText(ctx, "r", (X(lx) + X(lx + (fx / f) * r)) / 2 + 6, (Y(ly) + Y(ly + (fy / f) * r)) / 2 - 6, 14, MUTED);
    }

    const dot = (x: number, y: number, r: number) => {
      const col = sp.q > 0 ? POS : NEG;
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0.5, x, y, r);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.3, col);
      g.addColorStop(1, col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    };

    if (st.mode === "sel") {
      const vp = Bt !== 0 ? Ev / Math.abs(Bt) : 0;
      for (let i = 0; i < POOL; i++) {
        if (!S.alive[i]) continue;
        const v = Math.hypot(S.pool[4 * i + 2]!, S.pool[4 * i + 3]!);
        const u = vp > 0 ? v / vp : 1;
        const x = X(S.pool[4 * i]!);
        const y = Y(S.pool[4 * i + 1]!);
        ctx.fillStyle = Math.abs(u - 1) < 0.06 ? "#059669" : u < 1 ? NEG : ORANGE;
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, 2 * Math.PI);
        ctx.fill();
      }
    } else {
      // 자취
      if (S.tn > 1) {
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const start = S.tn < TRAIL ? 0 : S.th;
        for (let k = 0; k < Math.min(S.tn, TRAIL); k++) {
          const j = (start + k) % TRAIL;
          const x = S.trail[2 * j]!;
          const y = S.trail[2 * j + 1]!;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      const x = X(S.s[0]!);
      const y = Y(S.s[1]!);
      const vx = S.s[2]!;
      const vy = S.s[3]!;
      const v = Math.hypot(vx, vy);
      // 힘 q(E + v×B)
      const Ey = st.mode === "exb" ? Ev : 0;
      const fx = sp.q * (vy * Bt);
      const fy = sp.q * (Ey - vx * Bt);
      const f = Math.hypot(fx, fy);
      if (v > 0) {
        const L = 22 + 22 * Math.min(1.5, v / sp.v0);
        ctx.strokeStyle = ctx.fillStyle = ACCENT;
        ctx.lineWidth = 2;
        const x2 = x + (vx / v) * L;
        const y2 = y - (vy / v) * L;
        tip.current = S.tn === 0 ? { x: x2, y: y2 } : null;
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
        mathText(ctx, "v", x2 + 9 * Math.cos(a), y2 + 9 * Math.sin(a) - 2, 15, ACCENT, "center");
        if (S.tn === 0 && interactive) {
          ctx.fillStyle = "#fff";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(x2, y2, 5, 0, 2 * Math.PI);
          ctx.fill();
          ctx.stroke();
        }
      }
      if (f > 0) {
        const L = 26;
        ctx.strokeStyle = ctx.fillStyle = ORANGE;
        ctx.lineWidth = 2;
        const x2 = x + (fx / f) * L;
        const y2 = y - (fy / f) * L;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        const a = Math.atan2(y2 - y, x2 - x);
        ctx.beginPath();
        ctx.moveTo(x2 + 2 * Math.cos(a), y2 + 2 * Math.sin(a));
        ctx.lineTo(x2 - 7 * Math.cos(a - 0.4), y2 - 7 * Math.sin(a - 0.4));
        ctx.lineTo(x2 - 7 * Math.cos(a + 0.4), y2 - 7 * Math.sin(a + 0.4));
        ctx.fill();
        mathText(ctx, "F", x2 + 9 * Math.cos(a), y2 + 9 * Math.sin(a), 15, ORANGE, "center");
      }
      dot(x, y, st.sp === "a" ? 8 : st.sp === "p" ? 6.5 : 5);
    }

    // 축척
    const bar = sp.px === 1e-4 ? 50 : 40; // 5 mm / 2 cm
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w - 16 - bar, h - 14);
    ctx.lineTo(w - 16, h - 14);
    ctx.moveTo(w - 16 - bar, h - 18);
    ctx.lineTo(w - 16 - bar, h - 10);
    ctx.moveTo(w - 16, h - 18);
    ctx.lineTo(w - 16, h - 10);
    ctx.stroke();
    uiText(ctx, sp.px === 1e-4 ? "5 mm" : "2 cm", w - 16 - bar / 2, h - 25, 11, INK, "center");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h, st, sp, Bt, Ev, v0, launch, interactive]);

  useEffect(() => {
    draw();
  }, [draw, stats]);

  const rand = () => {
    const S = sim.current;
    S.rng = (S.rng * 16807) % 2147483647;
    return S.rng / 2147483647;
  };

  useLoop(playing, (dt) => {
    const S = sim.current;
    const s = live.current;
    const T = dt * sp.tps;
    const om = Math.abs((sp.q * Bt) / sp.m) || 1e-9;
    if (s.mode === "sel") {
      const vp = Bt !== 0 ? Ev / Math.abs(Bt) : sp.v0;
      S.spawn += dt * 7;
      while (S.spawn >= 1) {
        S.spawn -= 1;
        const i = S.alive.indexOf(0);
        if (i < 0) break;
        S.alive[i] = 1;
        S.pool[4 * i] = -w * 0.44 * sp.px;
        S.pool[4 * i + 1] = 0;
        S.pool[4 * i + 2] = vp * (0.55 + 0.9 * rand());
        S.pool[4 * i + 3] = 0;
      }
      const n = Math.min(400, Math.max(1, Math.ceil((om * T) / 0.05)));
      const h1 = T / n;
      const one = new Float64Array(4);
      for (let i = 0; i < POOL; i++) {
        if (!S.alive[i]) continue;
        for (let k = 0; k < 4; k++) one[k] = S.pool[4 * i + k]!;
        for (let j = 0; j < n; j++) {
          const xp = one[0]! / sp.px;
          const inside = xp > plate.x0 && xp < plate.x1;
          borisStep(one, sp.q, sp.m, 0, inside ? -Ev : 0, inside ? -Math.abs(Bt) : 0, h1);
          const x = one[0]! / sp.px;
          const y = one[1]! / sp.px;
          if (x > plate.x0 && x < plate.x1 && Math.abs(y) > plate.gap) {
            S.alive[i] = 0;
            S.lost++;
            break;
          }
          if (x >= plate.wall && x < plate.wall + 5) {
            if (Math.abs(y) > 6) {
              S.alive[i] = 0;
              S.lost++;
              break;
            }
          }
          if (x > w / 2 + 10 || Math.abs(y) > h / 2 + 10 || x < -w / 2 - 10) {
            if (x > w / 2) S.passed++;
            S.alive[i] = 0;
            break;
          }
        }
        for (let k = 0; k < 4; k++) S.pool[4 * i + k] = one[k]!;
      }
    } else {
      const n = Math.min(400, Math.max(1, Math.ceil((om * T) / 0.03)));
      const h1 = T / n;
      const Ey = s.mode === "exb" ? Ev : 0;
      for (let j = 0; j < n; j++) borisStep(S.s, sp.q, sp.m, 0, Ey, Bt, h1);
      const x = w / 2 + S.s[0]! / sp.px;
      const y = h / 2 - S.s[1]! / sp.px;
      // 자취는 2 px 넘게 움직였을 때만
      const last = (S.th + TRAIL - 1) % TRAIL;
      if (S.tn === 0 || Math.hypot(x - S.trail[2 * last]!, y - S.trail[2 * last + 1]!) > 1.5) {
        S.trail[2 * S.th] = x;
        S.trail[2 * S.th + 1] = y;
        S.th = (S.th + 1) % TRAIL;
        S.tn++;
      }
      if (x < -w || x > 2 * w || y < -h || y > 2 * h) setPlaying(false);
    }
    S.t += T;
    setStats({ t: S.t, passed: S.passed, lost: S.lost });
  });

  // 발사 속도 화살표 끌기 (멈춰 있고 처음일 때)
  const dragging = useRef(false);
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || playing || st.mode === "sel" || !tip.current) return;
    const p = local(e);
    if (Math.hypot(p.x - tip.current.x, p.y - tip.current.y) > 16) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!dragging.current) return;
    const p = local(e);
    const [lx, ly] = launch();
    const x0 = w / 2 + lx / sp.px;
    const y0 = h / 2 - ly / sp.px;
    const L = Math.hypot(p.x - x0, p.y - y0);
    const ang = Math.round((Math.atan2(p.y - y0, p.x - x0) * 180) / Math.PI / 5) * 5;
    const v = Math.max(0.2, Math.min(3, Math.round(((L - 22) / 22) * 10) / 10));
    set({ ang, v: st.mode === "exb" ? st.v : v });
  };
  const up = () => {
    if (!dragging.current) return;
    dragging.current = false;
    set({}, tr("발사 방향", "Launch direction"));
  };

  const r = Bt !== 0 ? cyclotronRadius(sp.m, v0, sp.q, Bt) : Infinity;
  const T = Bt !== 0 ? cyclotronPeriod(sp.m, sp.q, Bt) : Infinity;
  const len = (m: number) => (m >= 0.01 ? `${(m * 100).toPrecision(3)} cm` : `${(m * 1000).toPrecision(3)} mm`);
  const time = (s: number) => (s >= 1e-6 ? `${(s * 1e6).toPrecision(3)} μs` : `${(s * 1e9).toPrecision(3)} ns`);
  const Bshow = Math.abs(Bt) >= 0.1 ? `${Math.abs(Bt).toFixed(2)} T` : `${(Math.abs(Bt) * 1e3).toFixed(2)} mT`;

  return (
    <>
      <div ref={box} style={stage}>
        <canvas
          ref={cv}
          aria-label={tr("자기장 속 하전 입자", "Charged particle in a magnetic field")}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", pointerEvents: interactive ? "auto" : "none" }}
        />
        <div style={readout}>
          {st.mode === "cyc" && (
            <>
              <Line>r = mv / |q|B = {Number.isFinite(r) ? len(r) : "∞"}</Line>
              <Line>T = 2πm / |q|B = {Number.isFinite(T) ? time(T) : "∞"}</Line>
              <Line dim>
                v = {sci(v0)} m/s · B = {Bshow} {Bt > 0 ? "⊙" : Bt < 0 ? "⊗" : ""}
              </Line>
            </>
          )}
          {st.mode === "exb" && (
            <>
              <Line>v_d = E / B = {Bt !== 0 ? sci(Ev / Math.abs(Bt)) : "∞"} m/s</Line>
              <Line dim>
                E = {sci(Ev)} V/m · B = {Bshow}
              </Line>
              <Line dim>{tr("질량·전하와 상관없이 같은 속도로 표류", "Drift doesn’t depend on mass or charge")}</Line>
            </>
          )}
          {st.mode === "sel" && (
            <>
              <Line>v = E / B = {Bt !== 0 ? sci(Ev / Math.abs(Bt)) : "∞"} m/s</Line>
              <Line dim>
                {tr("통과", "Passed")} {stats.passed} · {tr("막힘", "Blocked")} {stats.lost}
              </Line>
              <Line dim>
                <span style={{ color: NEG }}>●</span> {tr("느림", "slow")} <span style={{ color: "#059669" }}>●</span> ≈E/B <span style={{ color: ORANGE }}>●</span> {tr("빠름", "fast")}
              </Line>
            </>
          )}
          <Line dim>
            t = {time(stats.t)}
          </Line>
        </div>
      </div>
      <div style={bar}>
        <button type="button" style={onBtn} onClick={() => setPlaying((p) => !p)} disabled={!interactive}>
          {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
        </button>
        <Btn
          onClick={() => {
            setPlaying(false);
            reset();
          }}
          title={tr("처음으로", "Reset")}
        >
          <RotateCcw size={14} /> {tr("처음으로", "Reset")}
        </Btn>
        <Sep />
        {(["cyc", "exb", "sel"] as Mode[]).map((m) => (
          <Toggle key={m} on={st.mode === m} onClick={() => set({ mode: m }, tr("운동 종류", "Motion type"))}>
            {m === "cyc" ? tr("원운동", "Circular") : m === "exb" ? tr("E×B 표류", "E×B drift") : tr("속도 선택기", "Velocity selector")}
          </Toggle>
        ))}
        <Sep />
        {(["e", "p", "a"] as Sp[]).map((k) => (
          <Toggle key={k} on={st.sp === k} onClick={() => set({ sp: k }, tr("입자 종류", "Particle"))} title={NAME[k]()}>
            {k === "e" ? "e⁻" : k === "p" ? "p⁺" : "α"}
          </Toggle>
        ))}
      </div>
      <div style={sliders(st.mode === "cyc" ? 2 : 2)}>
        <Slider label="B" name={tr("자기장 세기", "Magnetic field")} value={st.B} min={st.mode === "sel" ? 0.2 : -3} max={3} step={0.1} show={Bshow} onSlide={(v, done) => set({ B: Math.round(v * 10) / 10 }, done ? tr("자기장 세기", "Magnetic field") : undefined)} />
        {st.mode === "cyc" ? (
          <Slider label="v" name={tr("속력", "Speed")} value={st.v} min={0.2} max={3} step={0.1} show={sci(v0, 1)} onSlide={(v, done) => set({ v }, done ? tr("속력", "Speed") : undefined)} />
        ) : (
          <Slider label="E" name={tr("전기장 세기", "Electric field")} value={st.E} min={0} max={1} step={0.02} show={sci(Ev, 1)} onSlide={(v, done) => set({ E: v }, done ? tr("전기장 세기", "Electric field") : undefined)} />
        )}
      </div>
      <span style={hint}>
        {st.mode === "sel"
          ? tr("위 판 +, 아래 판 −, B는 종이 안쪽 · 여러 속력의 입자를 쏜다", "Top plate +, bottom −, B into the page · particles fired at many speeds")
          : st.mode === "cyc"
            ? tr("멈춘 상태에서 파란 v 화살표 끝을 끌어 방향·속력 정하기 · 점선 = 예상 궤도", "While paused, drag the tip of the blue v arrow · dashed circle = predicted orbit")
            : tr("E는 위쪽 · 처음엔 거의 정지 → 사이클로이드를 그리며 옆으로 표류", "E points up · starts almost at rest, then drifts sideways along a cycloid")}
      </span>
    </>
  );
}

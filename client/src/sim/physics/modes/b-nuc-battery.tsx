import { Pause, Play, Rocket, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, INK, MUTED, NEG, ORANGE, plotFrame, POS, readout, sci, sliders, uiText, useLoop } from "../engines/b-kit";
import { ISOTOPES, remaining, specificActivity, specificPower, VOYAGER, type Isotope } from "../engines/b-nuclear";
import { clamp01, dot, glow } from "./b-nuc-kit";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 핵전지 — 방사성 동위원소의 붕괴 에너지로 전기를 만든다.
 *   RTG(방사성 동위원소 열전 발전기): 붕괴열 → 열전쌍(제벡 효과) → 전기. 우주 탐사선(보이저·큐리오시티).
 *   베타볼타 전지: β 전자가 반도체 p–n 접합에 들어가 전자–양공 쌍을 만들고, 접합의 전기장이 갈라 전류로.
 *   출력은 반감기를 따라 P(t) = P₀ · 2^(−t/T½) 로 준다.
 */

export interface BatP {
  kind: "rtg" | "beta";
  /** 동위원소 id */
  iso: string;
  /** 지난 시간 (년) */
  years: number;
  /** RTG 연료 질량 (kg) */
  kg: number;
  /** 베타볼타 선원 질량 (g) */
  g: number;
  /** 변환 효율 (0~1) */
  eff: number;
}
export const BAT0: BatP = { kind: "rtg", iso: "Pu-238", years: 0, kg: 4.2, g: 1, eff: 0.066 };

const isoOf = (id: string, kind: BatP["kind"]): Isotope => ISOTOPES.find((i) => i.id === id && i.use === (kind === "rtg" ? "rtg" : "beta")) ?? ISOTOPES.find((i) => i.use === (kind === "rtg" ? "rtg" : "beta"))!;
/** 시간 축 끝 = 반감기 4번 */
const spanOf = (iso: Isotope) => 4 * iso.half;
const fmtYears = (y: number, days = y > 0 && y < 1) => (days ? `${fix(y * 365.25, 0)} ${tr("일", "d")}` : y < 10 ? `${fix(y, 1)} ${tr("년", "y")}` : `${fix(y, 0)} ${tr("년", "y")}`);
const fmtW = (W: number) => (W >= 1 ? `${W >= 100 ? fix(W, 0) : fix(W, 1)} W` : W >= 1e-3 ? `${fix(W * 1e3, W >= 0.1 ? 0 : 1)} mW` : `${fix(W * 1e6, W >= 1e-4 ? 0 : 1)} μW`);

/** RTG 그림 자리 — 위 읽기 칸(≈64 px) 아래, 방열판 날개(1.45R)와 아래 글자까지 들어가게 */
function rtgGeom(aw: number, ah: number) {
  const top = 64;
  const R = Math.max(20, Math.min(aw * 0.3, (ah - top - 16) / 2.9));
  return { cx: aw * 0.42, cy: top + 1.45 * R, R };
}

export default function Battery({ p, set, interactive }: SubProps<BatP>): ReactElement {
  const s = useStage();
  const kind = p.kind === "beta" ? "beta" : "rtg";
  const iso = isoOf(p.iso, kind);
  const span = spanOf(iso);
  const [playing, setPlaying] = useState(false);
  const [liveYears, setLiveYears] = useState<number | null>(null);
  const years = Math.max(0, Math.min(span, liveYears ?? p.years));
  const yRef = useRef(years);
  yRef.current = years;
  const t = useRef(0);
  const parts = useRef<Array<{ x: number; y: number; vx: number; vy: number; life: number; kind: number }>>([]);

  const massG = kind === "rtg" ? p.kg * 1000 : p.g;
  const P0th = specificPower(iso) * massG; // 처음 붕괴열 (W)
  const frac = remaining(years, iso.half);
  const Pth = P0th * frac;
  const Pe = Pth * p.eff;
  const act = specificActivity(iso) * massG * frac; // Bq

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const wide = w >= 560;
    const aw = wide ? Math.round(w * 0.52) : w;
    const ah = wide ? h : Math.round(h * 0.56);
    if (kind === "rtg") drawRTG(ctx, aw, ah);
    else drawBeta(ctx, aw, ah);
    // ── 출력–시간 그래프
    const gx = wide ? aw + 4 : 0;
    const gy = wide ? Math.max(70, h * 0.18) : ah + 4;
    const gw = wide ? w - aw - 6 : w;
    const gh = wide ? Math.min(h - gy - 4, 300) : h - ah - 6;
    if (gw < 120 || gh < 60) return;
    const g = plotFrame(ctx, gx, gy, gw, gh, `t (${tr("년", "y")})`, "P");
    const X = (y: number) => g.x + (y / span) * g.w;
    const Y = (f: number) => g.y + g.h - f * g.h * 0.92;
    // 반감기 눈금
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (let k = 1; k <= 3; k++) {
      ctx.beginPath();
      ctx.moveTo(X(k * iso.half), g.y);
      ctx.lineTo(X(k * iso.half), g.y + g.h);
      ctx.moveTo(g.x, Y(2 ** -k));
      ctx.lineTo(g.x + g.w, Y(2 ** -k));
      ctx.stroke();
      uiText(ctx, k === 1 ? "T½" : `${k}T½`, X(k * iso.half), g.y + g.h + 9, 9.5, MUTED, "center");
      uiText(ctx, k === 1 ? "½" : k === 2 ? "¼" : "⅛", g.x - 4, Y(2 ** -k), 9.5, MUTED, "right");
    }
    uiText(ctx, "1", g.x - 4, Y(1), 9.5, MUTED, "right");
    // 곡선 (지난 부분 진하게)
    ctx.lineWidth = 2;
    for (const [a, b, col] of [
      [0, years, ACCENT],
      [years, span, "rgba(37,99,235,0.3)"],
    ] as const) {
      if (b <= a) continue;
      ctx.strokeStyle = col;
      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const yy = a + ((b - a) * i) / 80;
        const py = Y(remaining(yy, iso.half));
        if (i) ctx.lineTo(X(yy), py);
        else ctx.moveTo(X(yy), py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X(years), Y(frac), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    uiText(ctx, `${iso.id} · T½ = ${fmtYears(iso.half)}`, g.x + g.w - 2, g.y + 6, 10.5, INK, "right");
  };

  // ── RTG 단면: 가운데 연료 → 열전쌍 고리 → 방열판
  const drawRTG = (ctx: CanvasRenderingContext2D, aw: number, ah: number) => {
    const { cx, cy, R } = rtgGeom(aw, ah);
    const rFuel = R * 0.36;
    const rTc = R * 0.72;
    // 방열판 날개
    ctx.fillStyle = "#CBD2DC";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(R * 0.92, -5);
      ctx.lineTo(R * 1.45, -1.6);
      ctx.lineTo(R * 1.45, 1.6);
      ctx.lineTo(R * 0.92, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // 겉 통
    ctx.fillStyle = "#E5E9EF";
    ctx.strokeStyle = "#9AA3AE";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 열전쌍 고리 (n 파랑 · p 빨강 다리)
    const legs = 24;
    for (let k = 0; k < legs; k++) {
      const a = (k / legs) * Math.PI * 2;
      ctx.strokeStyle = k % 2 ? "rgba(214,69,69,0.75)" : "rgba(47,109,181,0.75)";
      ctx.lineWidth = Math.max(2.5, R * 0.06);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rFuel + 6), cy + Math.sin(a) * (rFuel + 6));
      ctx.lineTo(cx + Math.cos(a) * rTc, cy + Math.sin(a) * rTc);
      ctx.stroke();
    }
    // 연료 (붕괴열로 빛남 — 남은 양만큼)
    glow(ctx, cx, cy, rFuel * 1.9, "255,120,40", 0.25 + 0.45 * frac);
    const gr = ctx.createRadialGradient(cx - rFuel * 0.3, cy - rFuel * 0.3, 2, cx, cy, rFuel);
    gr.addColorStop(0, `rgba(255,${Math.round(200 + 40 * frac)},120,1)`);
    gr.addColorStop(1, `rgba(${Math.round(150 + 80 * frac)},${Math.round(60 + 30 * frac)},30,1)`);
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(cx, cy, rFuel, 0, Math.PI * 2);
    ctx.fill();
    // α(또는 β) 붕괴: 연료 안에서 짧게 멈춘다 → 열
    const P = parts.current;
    for (const q of P) {
      const a = clamp01(q.life / 0.35);
      ctx.strokeStyle = iso.kind === "alpha" ? `rgba(255,255,255,${a})` : `rgba(47,109,181,${a})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(q.x - q.vx * 0.05, q.y - q.vy * 0.05);
      ctx.stroke();
    }
    // 열 흐름 (안 → 밖) 물결 화살
    const ph = (t.current * 0.6) % 1;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      for (let j = 0; j < 2; j++) {
        const f = (ph + j * 0.5) % 1;
        const r = rFuel + 4 + f * (R * 1.35 - rFuel);
        const al = Math.sin(f * Math.PI) * (0.25 + 0.6 * frac);
        ctx.fillStyle = `rgba(226,115,63,${al})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (rFuel >= 20) {
      uiText(ctx, iso.id, cx, cy - 6, 11.5, "#5A2A0A", "center");
      uiText(ctx, tr("뜨거움", "hot"), cx, cy + 9, 10, "#7A3410", "center");
    }
    // 회로: 오른쪽으로 나가 전구
    const bx = Math.min(aw - 26, cx + R * 1.55 + 24);
    const by = cy - R * 0.25;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(cx + rTc * 0.7, cy - rTc * 0.7);
    ctx.lineTo(cx + rTc * 0.7, cy - R * 1.2);
    ctx.lineTo(bx, cy - R * 1.2);
    ctx.lineTo(bx, by - 12);
    ctx.moveTo(bx, by + 12);
    ctx.lineTo(bx, cy + R * 1.2);
    ctx.lineTo(cx + rTc * 0.7, cy + R * 1.2);
    ctx.lineTo(cx + rTc * 0.7, cy + rTc * 0.7);
    ctx.stroke();
    const on = clamp01(Pe / Math.max(1e-9, P0th * p.eff));
    glow(ctx, bx, by, 26, "255,200,60", 0.15 + 0.6 * on);
    ctx.fillStyle = `rgba(255,${Math.round(200 + 40 * on)},${Math.round(80 + 60 * on)},${0.5 + 0.5 * on})`;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 전자 흐름 점 (빠르기 ∝ 출력)
    const loop = [
      [cx + rTc * 0.7, cy - R * 1.2],
      [bx, cy - R * 1.2],
      [bx, cy + R * 1.2],
      [cx + rTc * 0.7, cy + R * 1.2],
    ];
    const segL = loop.map((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      return Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    });
    const tot = segL[0]! + segL[1]! + segL[2]!;
    for (let k = 0; k < 8; k++) {
      let d = (((t.current * 50 * (0.2 + on)) / tot + k / 8) % 1) * tot;
      let i = 0;
      while (i < 2 && d > segL[i]!) d -= segL[i++]!;
      const a = loop[i]!;
      const b = loop[i + 1]!;
      const f = d / segL[i]!;
      dot(ctx, a[0]! + (b[0]! - a[0]!) * f, a[1]! + (b[1]! - a[1]!) * f, 2.2, NEG);
    }
        if (cy + R * 1.5 + 12 < ah) uiText(ctx, tr("차가운 방열판", "cold radiator"), cx, cy + R * 1.5 + 6, 10, MUTED, "center");
  };

  // ── 베타볼타: 선원 막 → n층 · 공핍층 · p층
  const drawBeta = (ctx: CanvasRenderingContext2D, aw: number, ah: number) => {
    const x0 = Math.max(16, aw * 0.08);
    const x1 = aw - Math.max(60, aw * 0.2);
    const top = Math.max(64, ah * 0.2);
    const hS = 18;
    const hN = Math.max(16, ah * 0.1);
    const hD = Math.max(36, ah * 0.25);
    const hP = Math.max(26, ah * 0.2);
    const yS = top;
    const yN = yS + hS;
    const yD = yN + hN;
    const yP = yD + hD;
    const yE = yP + hP;
    // 선원 막
    ctx.fillStyle = `rgba(15,157,138,${0.25 + 0.5 * frac})`;
    ctx.fillRect(x0, yS, x1 - x0, hS);
    uiText(ctx, iso.id, x0 + 6, yS + hS / 2, 10.5, "#05524A", "left");
    ctx.fillStyle = "rgba(47,109,181,0.12)";
    ctx.fillRect(x0, yN, x1 - x0, hN);
    ctx.fillStyle = "rgba(37,99,235,0.05)";
    ctx.fillRect(x0, yD, x1 - x0, hD);
    ctx.fillStyle = "rgba(214,69,69,0.12)";
    ctx.fillRect(x0, yP, x1 - x0, hP);
    ctx.strokeStyle = "rgba(37,99,235,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, yD);
    ctx.lineTo(x1, yD);
    ctx.moveTo(x0, yP);
    ctx.lineTo(x1, yP);
    ctx.stroke();
    ctx.setLineDash([]);
    uiText(ctx, tr("n형", "n"), x1 - 6, yN + hN / 2, 11, NEG, "right");
    uiText(ctx, tr("공핍층", "depletion"), x1 - 6, yD + 10, 10.5, ACCENT, "right");
    uiText(ctx, tr("p형", "p"), x1 - 6, yP + hP / 2, 11, POS, "right");
    // 입자: kind 0 = β, 1 = 전자, 2 = 양공
    for (const q of parts.current) {
      if (q.kind === 0) {
        ctx.strokeStyle = "rgba(15,157,138,0.9)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.x - q.vx * 0.04, q.y - q.vy * 0.04);
        ctx.stroke();
        dot(ctx, q.x, q.y, 2, "#0F9D8A");
      } else dot(ctx, q.x, q.y, 2.3, q.kind === 1 ? NEG : POS);
    }
    // 회로: 위(n) → 오른쪽 부하 → 아래(p)
    const rx = aw - Math.max(26, aw * 0.08);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x1, yN + hN / 2);
    ctx.lineTo(rx, yN + hN / 2);
    ctx.lineTo(rx, (yN + yE) / 2 - 14);
    ctx.moveTo(rx, (yN + yE) / 2 + 14);
    ctx.lineTo(rx, yE - 4);
    ctx.lineTo(x1, yE - 4);
    ctx.stroke();
    // 부하 (지그재그 저항)
    const ry = (yN + yE) / 2;
    ctx.beginPath();
    ctx.moveTo(rx, ry - 14);
    for (let i = 0; i < 6; i++) ctx.lineTo(rx + (i % 2 ? -5 : 5), ry - 14 + ((i + 1) * 28) / 7);
    ctx.lineTo(rx, ry + 14);
    ctx.stroke();
    const on = frac;
    for (let k = 0; k < 6; k++) {
      const f = (t.current * 0.25 * (0.3 + on) + k / 6) % 1;
      const L1 = rx - x1;
      const L2 = yE - 4 - (yN + hN / 2);
      const d = f * (L1 * 2 + L2);
      let x: number;
      let y: number;
      if (d < L1) {
        x = x1 + d;
        y = yN + hN / 2;
      } else if (d < L1 + L2) {
        x = rx;
        y = yN + hN / 2 + (d - L1);
      } else {
        x = rx - (d - L1 - L2);
        y = yE - 4;
      }
      dot(ctx, x, y, 2, NEG);
    }
    // 일부 β는 위로 달아난다 (반쪽 입체각)
    uiText(ctx, "β⁻", x0 + (x1 - x0) * 0.5, yS - 12, 12, "#0F9D8A", "center");
  };

  // 입자 움직임
  const step = (dt: number) => {
    t.current += dt;
    const { w, h } = s;
    const wide = w >= 560;
    const aw = wide ? Math.round(w * 0.52) : w;
    const ah = wide ? h : Math.round(h * 0.56);
    const P = parts.current;
    if (kind === "rtg") {
      const { cx, cy, R } = rtgGeom(aw, ah);
      const rFuel = R * 0.36;
      const rate = 30 * frac;
      if (Math.random() < rate * dt * 3 && P.length < 60) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rFuel * 0.8;
        const b = Math.random() * Math.PI * 2;
        P.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: Math.cos(b) * 90, vy: Math.sin(b) * 90, life: 0.35, kind: 0 });
      }
    } else {
      const x0 = Math.max(16, aw * 0.08);
      const x1 = aw - Math.max(60, aw * 0.2);
      const top = Math.max(64, ah * 0.2);
      const yN = top + 18;
      const hN = Math.max(16, ah * 0.1);
      const yD = yN + hN;
      const hD = Math.max(36, ah * 0.25);
      const yP = yD + hD;
      const hP = Math.max(26, ah * 0.2);
      if (Math.random() < 14 * frac * dt && P.length < 120) {
        const x = x0 + 10 + Math.random() * (x1 - x0 - 20);
        P.push({ x, y: top + 9, vx: (Math.random() - 0.5) * 60, vy: 120 + Math.random() * 60, life: 1, kind: 0 });
      }
      for (const q of P) {
        if (q.kind === 0 && q.y > yD + hD * (0.2 + Math.random() * 0.4) && q.life > 0) {
          // 공핍층에서 멈추며 전자–양공 쌍 몇 개
          q.life = 0;
          for (let k = 0; k < 3; k++) {
            P.push({ x: q.x + (Math.random() - 0.5) * 12, y: q.y, vx: 0, vy: -50 - Math.random() * 20, life: 1.5, kind: 1 });
            P.push({ x: q.x + (Math.random() - 0.5) * 12, y: q.y, vx: 0, vy: 40 + Math.random() * 20, life: 1.5, kind: 2 });
          }
        }
        if (q.kind === 1 && q.y < yN + hN / 2) q.life = 0;
        if (q.kind === 2 && q.y > yP + hP * 0.8) q.life = 0;
      }
    }
    for (const q of P) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (kind === "rtg" || q.kind !== 0) q.life -= dt;
    }
    parts.current = P.filter((q) => q.life > 0);
  };

  useEffect(draw);
  useLoop(s.w > 0, (dt) => {
    step(dt);
    if (playing) {
      const ny = yRef.current + (span / 16) * dt;
      if (ny >= span) {
        setPlaying(false);
        setLiveYears(null);
        set({ years: span }, true, tr("시간", "Time"));
      } else setLiveYears(ny);
    }
    draw();
  });

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      const y = yRef.current;
      setLiveYears(null);
      set({ years: y }, true, tr("시간", "Time"));
    } else {
      if (years >= span - 1e-6) set({ years: 0 }, false, "");
      setPlaying(true);
    }
  };
  const nowYear = new Date().getFullYear() + new Date().getMonth() / 12;
  const voyager = () => {
    setPlaying(false);
    setLiveYears(null);
    const pu = ISOTOPES.find((i) => i.id === "Pu-238")!;
    set({ kind: "rtg", iso: "Pu-238", kg: Math.round((VOYAGER.Pe0 / VOYAGER.eff / specificPower(pu) / 1000) * 10) / 10, eff: VOYAGER.eff, years: Math.round((nowYear - VOYAGER.launch) * 10) / 10 }, true, tr("보이저 RTG", "Voyager RTG"));
  };
  const isos = ISOTOPES.filter((i) => i.use === (kind === "rtg" ? "rtg" : "beta"));
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            {tr("붕괴열", "decay heat")} {fmtW(Pth)}
          </div>
          <div style={{ color: ACCENT }}>
            {tr("전기", "electric")} {fmtW(Pe)}
          </div>
          <div style={{ color: MUTED }}>
            {fmtYears(years, iso.half < 2)} · {Math.round(frac * 100)}% · {sci(act, 2)} Bq
          </div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={togglePlay} aria-label={playing ? tr("멈춤", "Pause") : tr("재생", "Play")}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (setPlaying(false), setLiveYears(null), set({ years: 0 }, true, tr("처음으로", "Reset")))} aria-label={tr("처음으로", "Reset")}>
            <RotateCcw size={14} />
          </button>
          <button type="button" style={chip(kind === "rtg")} aria-pressed={kind === "rtg"} disabled={!interactive} onClick={() => kind !== "rtg" && set({ kind: "rtg", iso: "Pu-238", years: 0 }, true, tr("핵전지 종류", "Battery type"))}>
            RTG
          </button>
          <button type="button" style={chip(kind === "beta")} aria-pressed={kind === "beta"} disabled={!interactive} onClick={() => kind !== "beta" && set({ kind: "beta", iso: "Ni-63", years: 0, eff: 0.02 }, true, tr("핵전지 종류", "Battery type"))}>
            {tr("베타볼타", "Betavoltaic")}
          </button>
          {kind === "rtg" && (
            <button type="button" style={chip(false)} disabled={!interactive} onClick={voyager} title={tr("보이저 1·2호 (1977 발사, 처음 ≈ 470 W)", "Voyager 1 & 2 (launched 1977, ≈ 470 W at start)")}>
              <Rocket size={14} /> {tr("보이저", "Voyager")}
            </button>
          )}
        </div>
        <div style={bar}>
          {isos.map((i) => (
            <button key={i.id} type="button" title={`${tr(i.ko, i.en)} · T½ = ${fmtYears(i.half)} · ${i.kind === "alpha" ? "α" : "β⁻"}`} style={chip(i.id === iso.id)} disabled={!interactive} onClick={() => i.id !== iso.id && (setPlaying(false), setLiveYears(null), set({ iso: i.id, years: 0 }, true, tr("동위원소", "Isotope")))}>
              {i.id}
            </button>
          ))}
        </div>
        {interactive && (
          <div style={sliders(narrow ? 1 : 3)}>
            <Slider label="t" name={tr("지난 시간", "Elapsed time")} value={years} min={0} max={span} step={span / 400} show={fmtYears(years, iso.half < 2)} onSlide={(v, d) => (setPlaying(false), setLiveYears(d ? null : v), d && set({ years: v }, true, tr("시간", "Time")))} />
            {kind === "rtg" ? (
              <Slider label="m" name={tr("연료 질량", "Fuel mass")} value={p.kg} min={0.1} max={15} step={0.1} show={`${fix(p.kg, 1)} kg`} onSlide={(v, d) => set({ kg: v }, d, tr("연료 질량", "Fuel mass"))} />
            ) : (
              <Slider label="m" name={tr("선원 질량", "Source mass")} value={p.g} min={0.01} max={5} step={0.01} show={`${fix(p.g, 2)} g`} onSlide={(v, d) => set({ g: v }, d, tr("선원 질량", "Source mass"))} />
            )}
            <Slider label="η" name={tr("변환 효율", "Conversion efficiency")} value={p.eff * 100} min={0.5} max={kind === "rtg" ? 10 : 8} step={0.1} show={`${fix(p.eff * 100, 1)}%`} onSlide={(v, d) => set({ eff: v / 100 }, d, tr("효율", "Efficiency"))} />
          </div>
        )}
        <Note style={{ margin: 0 }}>
          {kind === "rtg"
            ? tr(
                `${iso.id}: 1 g 이 ${fix(specificPower(iso), specificPower(iso) < 1 ? 3 : 0)} W 의 열을 내요. 가운데는 뜨겁고 바깥 방열판은 차가워서, 그 사이 열전쌍(n·p 반도체 다리)에 전압이 생겨요(제벡 효과). 열전쌍 효율은 몇 % 뿐이라 열 대부분은 우주로 내보내요. 보이저의 실제 출력은 열전쌍이 낡아서 반감기 계산보다 더 빨리 줄어요(해마다 약 4 W).`,
                `${iso.id}: 1 g gives ${fix(specificPower(iso), specificPower(iso) < 1 ? 3 : 0)} W of heat. The hot core and cold radiator fins put a temperature difference across thermocouples (n/p semiconductor legs), which makes a voltage (Seebeck effect). Only a few % becomes electricity; the rest is radiated into space. Voyager's real output falls faster than the half-life alone (≈ 4 W per year) because the thermocouples age.`,
              )
            : tr(
                `β 전자 하나(평균 ${fix(iso.E * 1000, 1)} keV)가 반도체에서 전자–양공 쌍을 수천 개 만들고, 공핍층 전기장이 갈라서 전류가 돼요. 출력은 μW 수준이지만 수십 년 가요 — 심박 조율기·센서용. 실제 효율이 낮은 까닭: 선원 안에서 β가 스스로 흡수되고, 절반은 반대쪽으로 날아가요.`,
                `Each beta electron (mean ${fix(iso.E * 1000, 1)} keV) makes thousands of electron–hole pairs in the semiconductor; the depletion field separates them into a current. Power is only microwatts, but it lasts decades — for pacemakers and sensors. Efficiency is low because betas are absorbed in the source itself and half fly the wrong way.`,
              )}
        </Note>
      </div>
    </>
  );
}

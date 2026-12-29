import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, arrow, bar, fitCanvas, fix, GRID, INK, local, mathText, MUTED, NEG, ORANGE, plotFrame, readout, sliders, uiText, useLoop } from "../engines/b-kit";
import { compton, comptonShift, HC_EVNM } from "../engines/b-quantum";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 콤프턴 산란 — 광자가 (거의) 정지한 전자와 부딪혀 각 θ로 튕기면 파장이 Δλ = (h/mc)(1 − cosθ)만큼 길어진다.
 *   그림에서 끌어 θ를 바꾸고, 전자의 반동 방향 φ와 에너지 나눔을 본다.
 */

export interface ComptonP {
  /** 산란각 (도) */
  theta: number;
  src: number;
}
export const COMPTON0: ComptonP = { theta: 90, src: 0 };

const SOURCES = [
  // 콤프턴(1923)이 쓴 몰리브데넘 Kα 선 17.48 keV
  { ko: "Mo Kα X선", en: "Mo Kα X-ray", E: 17_479 },
  { ko: "X선 100 keV", en: "100 keV X-ray", E: 100_000 },
  { ko: "¹³⁷Cs 감마선", en: "¹³⁷Cs gamma ray", E: 661_657 },
] as const;

const keV = (eV: number) => (eV >= 100_000 ? `${fix(eV / 1000, 1)} keV` : eV >= 1000 ? `${fix(eV / 1000, 2)} keV` : `${fix(eV, 0)} eV`);
const DEG = Math.PI / 180;

export default function Compton({ p, set, interactive }: SubProps<ComptonP>): ReactElement {
  const s = useStage();
  const [playing, setPlaying] = useState(false);
  const tau = useRef(0);
  const src = SOURCES[Math.min(SOURCES.length - 1, Math.max(0, p.src))] ?? SOURCES[0];
  const th = p.theta * DEG;
  const r = compton(src.E, th);
  const lam = (HC_EVNM / src.E) * 1000; // pm
  const dl = comptonShift(th) * 1e12;
  const lam2 = lam + dl;

  /** 장면 중심 (끌기에 씀) */
  const geo = useRef({ cx: 0, cy: 0 });

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const gw = w >= 520 ? Math.min(w * 0.36, 300) : 0;
    const aw = w - gw;
    const cx = aw * 0.6;
    const cy = h * 0.5;
    geo.current = { cx, cy };
    const R = Math.max(40, Math.min(aw * 0.42, cy - 28, (h - cy) / 0.75 - 14));
    const t = tau.current;
    const anim = playing;
    // 앞 방향 점선
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + R, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    // 물결 (A→B, 화면 파장 L, 앞쪽 끝 f0..f1 구간만)
    const wave = (ax: number, ay: number, bx: number, by: number, L: number, color: string, f0: number, f1: number, alpha: number) => {
      const len = Math.hypot(bx - ax, by - ay);
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const n = Math.max(2, Math.round(((f1 - f0) * len) / 2));
      for (let j = 0; j <= n; j++) {
        const d = (f0 + ((f1 - f0) * j) / n) * len;
        const a = 6 * Math.sin((d / L) * Math.PI * 2);
        const x = ax + ux * d - uy * a;
        const y = ay + uy * d + ux * a;
        if (j) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    const L1 = 16;
    const L2 = Math.min(90, L1 * (lam2 / lam));
    const sx = cx + R * Math.cos(th);
    const sy = cy - R * Math.sin(th);
    const ex = cx + R * 0.75 * Math.cos(r.phi);
    const ey = cy + R * 0.75 * Math.sin(r.phi);
    const inX = Math.max(10, cx - R);
    // 들어오는 광자 / 나가는 광자 / 튕긴 전자 — 멈췄을 땐 전체 그림, 재생 중엔 흐린 길 + 움직이는 파속
    const P = 0.22; // 파속 길이 (경로 비율)
    const phaseIn = Math.min(1, t / 0.5);
    const phaseOut = Math.max(0, Math.min(1, (t - 0.55) / 0.75));
    wave(inX, cy, cx - 6, cy, L1, ACCENT, 0, 1, anim ? 0.18 : 1);
    wave(cx, cy, sx, sy, L2, ORANGE, 0.06, 1, anim ? 0.18 : 1);
    if (anim && t < 0.5) wave(inX, cy, cx - 6, cy, L1, ACCENT, Math.max(0, phaseIn - P), phaseIn, 1);
    if (anim && t >= 0.55 && t < 1.3) wave(cx, cy, sx, sy, L2, ORANGE, Math.max(0.06, phaseOut - P), Math.max(0.06, phaseOut), 1);
    // 화살촉
    ctx.fillStyle = ACCENT;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.5;
    arrow(ctx, cx - 30, cy - 16, cx - 14, cy - 16, 6);
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = ORANGE;
    const mx = cx + (R + 12) * Math.cos(th);
    const my = cy - (R + 12) * Math.sin(th);
    arrow(ctx, cx + (R - 4) * Math.cos(th), cy - (R - 4) * Math.sin(th), mx, my, 7);
    // 전자 반동
    const ef = anim ? (t >= 0.55 ? Math.min(1, phaseOut) : 0) : 1;
    ctx.strokeStyle = NEG;
    ctx.fillStyle = NEG;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!anim) arrow(ctx, cx + (ex - cx) * 0.7, cy + (ey - cy) * 0.7, ex, ey, 7);
    const exn = cx + (ex - cx) * ef;
    const eyn = cy + (ey - cy) * ef;
    // 충돌 섬광
    if (anim && t > 0.48 && t < 0.7) {
      const k = 1 - Math.abs(t - 0.56) / 0.14;
      ctx.fillStyle = `rgba(226,115,63,${0.35 * k})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 10 + 14 * k, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = NEG;
    ctx.beginPath();
    ctx.arc(exn, eyn, 7, 0, Math.PI * 2);
    ctx.fill();
    mathText(ctx, "e⁻", exn, eyn + 0.5, 10, "#fff", "center", false);
    // 각 호
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, -th, 0);
    ctx.stroke();
    const tm = th / 2;
    mathText(ctx, "θ", cx + 46 * Math.cos(tm), cy - 46 * Math.sin(tm), 15, ORANGE, "center");
    ctx.strokeStyle = NEG;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, r.phi);
    ctx.stroke();
    mathText(ctx, "φ", cx + 38 * Math.cos(r.phi / 2), cy + 38 * Math.sin(r.phi / 2) + 2, 15, NEG, "center");
    // 이름
    mathText(ctx, "λ", inX + 4, cy + 18, 14, ACCENT);
    mathText(ctx, "λ′", mx + (Math.cos(th) >= 0 ? 6 : -18), my - 6, 14, ORANGE);
    uiText(ctx, tr("정지한 전자", "electron at rest"), cx, cy + 22, 10.5, MUTED, "center");
    // 그래프 Δλ–θ
    if (gw > 0) {
      const gh = Math.min(h - 12, Math.max(200, h * 0.5));
      const g = plotFrame(ctx, aw + 2, h - gh - 6, gw - 8, gh, "θ", "Δλ");
      const X = (a: number) => g.x + (a / 180) * g.w;
      const Y = (v: number) => g.y + g.h - (v / 5.2) * g.h;
      for (const a of [45, 90, 135]) uiText(ctx, `${a}°`, X(a), g.y + g.h + 9, 9.5, MUTED, "center");
      for (const v of [1, 2, 3, 4]) uiText(ctx, String(v), g.x - 4, Y(v), 9.5, MUTED, "right");
      uiText(ctx, "(pm)", g.x - 6, g.y + 20, 9.5, MUTED, "right");
      ctx.strokeStyle = GRID;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(X(90), Y(0));
      ctx.lineTo(X(90), Y(2.426));
      ctx.lineTo(g.x, Y(2.426));
      ctx.stroke();
      ctx.setLineDash([]);
      uiText(ctx, "h/mc = 2.43 pm", g.x + 4, Y(2.426) - 8, 10, MUTED);
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let a = 0; a <= 180; a += 3) {
        const y = Y(comptonShift(a * DEG) * 1e12);
        if (a) ctx.lineTo(X(a), y);
        else ctx.moveTo(X(a), y);
      }
      ctx.stroke();
      ctx.fillStyle = ORANGE;
      ctx.beginPath();
      ctx.arc(X(p.theta), Y(dl), 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
    }
  };

  useEffect(draw);
  useLoop(playing, (dt) => {
    tau.current = (tau.current + dt * 0.55) % 1.6;
    draw();
  });

  // 끌어서 θ 바꾸기
  const dragging = useRef(false);
  const aim = (e: RPointerEvent<HTMLCanvasElement>, done: boolean) => {
    const q = local(e);
    const a = Math.atan2(geo.current.cy - q.y, q.x - geo.current.cx) / DEG;
    const v = Math.round(Math.max(0, Math.min(180, a < -90 ? 180 : a)));
    set({ theta: v }, done, tr("산란각", "Scattering angle"));
  };

  return (
    <>
      <Stage
        s={s}
        interactive={interactive}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          aim(e, false);
        }}
        onPointerMove={(e) => dragging.current && aim(e, false)}
        onPointerUp={(e) => {
          if (!dragging.current) return;
          dragging.current = false;
          aim(e, true);
        }}
      >
        <div style={{ ...readout, top: "auto", bottom: 8 }}>
          <div>
            λ = {fix(lam, 2)} pm → λ′ = {fix(lam2, 2)} pm
          </div>
          <div>
            Δλ = (h/mc)(1 − cos θ) = <b>{fix(dl, 3)} pm</b>
          </div>
          <div>
            E = {keV(src.E)} → E′ = {keV(r.E2)}
          </div>
          <div>
            K<sub>e</sub> = {keV(r.Ke)} · φ = {fix(r.phi / DEG, 1)}°
          </div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          <span style={{ width: 6 }} />
          {SOURCES.map((x, i) => (
            <button key={x.en} type="button" style={chip(i === p.src)} disabled={!interactive} onClick={() => set({ src: i }, true, tr("광원 바꾸기", "Change source"))}>
              {tr(x.ko, x.en)}
            </button>
          ))}
        </div>
        {interactive && (
          <div style={sliders(1)}>
            <Slider label="θ" name={tr("산란각", "Scattering angle")} value={p.theta} min={0} max={180} step={1} show={`${p.theta}°`} onSlide={(v, d) => set({ theta: v }, d, tr("산란각", "Scattering angle"))} />
          </div>
        )}
        <Note style={{ margin: 0 }}>{tr("그림을 끌어도 각이 바뀌어요 · 센 광자일수록 Δλ가 두드러져요", "Drag the picture to change the angle · Δλ stands out for high-energy photons")}</Note>
      </div>
    </>
  );
}

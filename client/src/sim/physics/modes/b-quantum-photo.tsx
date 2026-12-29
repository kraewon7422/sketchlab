import { Pause, Play, Sun } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, C, H, QE, fitCanvas, fix, GRID, INK, mathText, MUTED, NEG, ORANGE, plotFrame, readout, rgbCss, sliders, uiText, useLoop, wavelengthRGB } from "../engines/b-kit";
import { kMax, METALS, photoCurrent, photonEV, thresholdNm } from "../engines/b-quantum";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 광전 효과 — 빛(파장·세기) → 금속판에서 전자가 튀어나와 맞은편 판으로. 걸어 준 전압으로 전류를 막아 정지 전압을 잰다.
 *   왼쪽: 진공관·전원·전류계, 오른쪽: K_max–f 그래프(금속마다 기울기 h인 직선) · 전류–전압 곡선
 */

export interface PhotoP {
  nm: number;
  /** 빛의 세기 0~1 */
  I: number;
  metal: string;
  /** 양극 − 음극 전압 (V) */
  V: number;
}
export const PHOTO0: PhotoP = { nm: 420, I: 0.6, metal: "Na", V: 0 };

const MAXE = 220;
/** 1 eV의 운동 에너지로 판 사이(0→1)를 지나는 속도 (화면 단위/초) */
const ALPHA = 0.9;
const UV: [number, number, number] = [124, 111, 176];
const IR: [number, number, number] = [139, 44, 44];
const I_SAT_UA = 2; // 세기 100%일 때 포화 전류 (μA, 보기용)

export const lightRGB = (nm: number): [number, number, number] => (nm < 380 ? UV : nm > 750 ? IR : wavelengthRGB(nm));

export default function Photo({ p, set, interactive }: SubProps<PhotoP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(false);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const metal = METALS.find((m) => m.id === p.metal) ?? METALS[1];
  const km = kMax(p.nm, metal.phi);
  const cur = photoCurrent(p.V, km, p.I);
  const rgb = useMemo(() => lightRGB(p.nm), [p.nm]);

  // 전자: 위치 s(0=음극 → 1=양극), 세로 자리 y(−1~1), 속도 u, 살아 있음
  const e = useRef({ s: new Float32Array(MAXE), y: new Float32Array(MAXE), u: new Float32Array(MAXE), on: new Uint8Array(MAXE), acc: 0, t: 0, hits: 0 });
  const pr = useRef(p);
  pr.current = p;

  const step = (dt: number) => {
    const E = e.current;
    const q = pr.current;
    const m = METALS.find((x) => x.id === q.metal) ?? METALS[1];
    const K = kMax(q.nm, m.phi);
    E.t += dt;
    const a = (ALPHA * ALPHA * q.V) / 2;
    if (K > 0) {
      E.acc += dt * 70 * q.I;
      while (E.acc >= 1) {
        E.acc -= 1;
        const i = E.on.indexOf(0);
        if (i < 0) break;
        // P(K₀ > k) = (1 − k/K)² 와 맞도록 뽑기
        const k0 = Math.max(0.02, K * (1 - Math.sqrt(Math.random())));
        E.on[i] = 1;
        E.s[i] = 0;
        E.y[i] = (Math.random() * 2 - 1) * 0.6;
        E.u[i] = ALPHA * Math.sqrt(k0);
      }
    }
    for (let i = 0; i < MAXE; i++) {
      if (!E.on[i]) continue;
      E.u[i] = E.u[i]! + a * dt;
      E.s[i] = E.s[i]! + E.u[i]! * dt;
      if (E.s[i]! >= 1) {
        E.on[i] = 0;
        E.hits++;
      } else if (E.s[i]! < 0) E.on[i] = 0;
    }
  };

  // 처음 화면에도 전자가 보이게 1초쯤 미리 돌려 둔다
  const warm = useRef(false);
  if (!warm.current) {
    warm.current = true;
    for (let i = 0; i < 60; i++) step(1 / 60);
  }

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const gw = w >= 520 ? Math.min(w * 0.42, 360) : 0;
    const aw = w - gw;
    // ── 장치
    // 위쪽 왼편은 읽기 칸 자리 — 관은 그 아래, 램프는 오른편 위
    const tubeTop0 = Math.min(84, h * 0.24);
    const ph = Math.max(50, Math.min(h * 0.5, h - tubeTop0 - 110));
    const cy = tubeTop0 + 20 + ph / 2;
    const xc = aw * 0.24;
    const xa = aw * 0.8;
    const tubeTop = cy - ph / 2 - 20;
    const tubeBot = cy + ph / 2 + 26;
    // 유리관
    ctx.strokeStyle = "#B8C0CC";
    ctx.lineWidth = 1.5;
    ctx.fillStyle = "#F7F9FC";
    ctx.beginPath();
    ctx.roundRect(xc - 30, tubeTop, xa - xc + 60, tubeBot - tubeTop, 36);
    ctx.fill();
    ctx.stroke();
    uiText(ctx, tr("진공", "vacuum"), xa - 8, tubeTop + 12, 10.5, MUTED, "right");
    // 빛줄기 (램프 → 음극 판 앞면)
    const lx = Math.max(aw * 0.62, 200);
    const ly = Math.max(14, tubeTop - 50);
    const col = rgbCss(rgb, 0.12 + 0.35 * p.I);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(lx - 10, ly + 6);
    ctx.lineTo(lx + 10, ly + 6);
    ctx.lineTo(xc + 4, cy + ph * 0.32);
    ctx.lineTo(xc + 4, cy - ph * 0.32);
    ctx.closePath();
    ctx.fill();
    // 광자 물결
    const n = Math.round(2 + 7 * p.I);
    const bx0 = lx;
    const by0 = ly + 6;
    const bx1 = xc + 6;
    const by1 = cy;
    const L = Math.hypot(bx1 - bx0, by1 - by0);
    const ux = (bx1 - bx0) / L;
    const uy = (by1 - by0) / L;
    const wl = 4 + (8 * Math.min(800, Math.max(150, p.nm))) / 800;
    ctx.strokeStyle = rgbCss(rgb, 0.95);
    ctx.lineWidth = 1.6;
    for (let k = 0; k < n; k++) {
      const f = ((k / n + e.current.t * 0.45) % 1) * 0.86 + 0.04;
      const off = ((k * 37) % 9) - 4;
      const px = bx0 + ux * L * f - uy * off * 2;
      const py = by0 + uy * L * f + ux * off * 2;
      ctx.beginPath();
      for (let j = 0; j <= 24; j++) {
        const t = (j / 24) * 22 - 11;
        const amp = 3.2 * Math.sin((t / wl) * Math.PI * 2) * Math.exp(-(t * t) / 50);
        const qx = px + ux * t - uy * amp;
        const qy = py + uy * t + ux * amp;
        if (j) ctx.lineTo(qx, qy);
        else ctx.moveTo(qx, qy);
      }
      ctx.stroke();
    }
    // 램프
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(lx - 16, ly - 10, 32, 16, 4);
    ctx.fill();
    ctx.fillStyle = rgbCss(rgb, 1);
    ctx.fillRect(lx - 10, ly + 3, 20, 3);
    uiText(ctx, p.nm < 380 ? tr("자외선", "UV") : p.nm > 750 ? tr("적외선", "IR") : `${Math.round(p.nm)} nm`, lx + 22, ly - 2, 11, INK);
    // 판
    ctx.fillStyle = "#9AA3AE";
    ctx.fillRect(xc - 6, cy - ph / 2, 8, ph);
    ctx.fillStyle = "#C6CCD4";
    ctx.fillRect(xa - 2, cy - ph / 2, 8, ph);
    uiText(ctx, `${tr("음극", "cathode")} (${metal.id})`, xc - 2, cy + ph / 2 + 10, 10.5, INK, "center");
    uiText(ctx, tr("양극", "anode"), xa + 2, cy + ph / 2 + 10, 10.5, MUTED, "center");
    // 전자
    const E = e.current;
    const x0 = xc + 4;
    const span = xa - 4 - x0;
    ctx.fillStyle = NEG;
    for (let i = 0; i < MAXE; i++) {
      if (!E.on[i]) continue;
      ctx.beginPath();
      ctx.arc(x0 + E.s[i]! * span, cy + E.y[i]! * ph * 0.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // ── 회로: 음극·양극 → 아래 전선 → 전원 · 전류계
    const wy = Math.min(h - 22, tubeBot + 40);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(xc - 2, cy + ph / 2);
    ctx.lineTo(xc - 2, wy);
    ctx.lineTo(xa + 2, wy);
    ctx.lineTo(xa + 2, cy + ph / 2);
    ctx.stroke();
    // 전원 (긴 선 = +)
    const bxm = (xc + xa) / 2 - 30;
    ctx.fillStyle = "#fff";
    ctx.fillRect(bxm - 8, wy - 14, 16, 28);
    ctx.lineWidth = 2;
    const plusRight = p.V >= 0;
    const lng = plusRight ? bxm + 4 : bxm - 4;
    const sht = plusRight ? bxm - 4 : bxm + 4;
    ctx.beginPath();
    ctx.moveTo(lng, wy - 12);
    ctx.lineTo(lng, wy + 12);
    ctx.moveTo(sht, wy - 6);
    ctx.lineTo(sht, wy + 6);
    ctx.stroke();
    mathText(ctx, `V = ${fix(p.V, 2)} V`, bxm, wy + 0 - 24, 12.5, INK, "center");
    // 전류계
    const ax = (xc + xa) / 2 + 40;
    ctx.fillStyle = "#fff";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(ax, wy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const ang = -Math.PI / 2 - 0.9 + 1.8 * Math.min(1, cur);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ax, wy + 8);
    ctx.lineTo(ax + 13 * Math.cos(ang), wy + 8 + 13 * Math.sin(ang));
    ctx.stroke();
    mathText(ctx, "A", ax, wy + 9, 8, MUTED, "center", false);
    // ── 그래프
    if (gw > 0) {
      const gx = aw + 4;
      const gh = (h - 18) / 2;
      // K_max – f
      const g1 = plotFrame(ctx, gx, 6, gw - 10, gh, tr("f (10¹⁴ Hz)", "f (10¹⁴ Hz)"), "K");
      const FM = 20; // ×10¹⁴ Hz
      const KM = 6.5;
      const fx = (f: number) => g1.x + (f / FM) * g1.w;
      const ky = (k: number) => g1.y + g1.h - (k / KM) * g1.h;
      for (const t of [5, 10]) uiText(ctx, String(t), fx(t), g1.y + g1.h + 9, 9.5, MUTED, "center");
      for (const t of [2, 4]) uiText(ctx, String(t), g1.x - 4, ky(t), 9.5, MUTED, "right");
      const hEv = H / QE; // h (eV·s)
      const fOf = (phi: number) => phi / hEv / 1e14; // 문턱 진동수 (×10¹⁴ Hz)
      ctx.lineWidth = 1;
      for (const m of METALS) {
        if (m.id === metal.id) continue;
        ctx.strokeStyle = GRID;
        ctx.beginPath();
        ctx.moveTo(fx(fOf(m.phi)), ky(0));
        ctx.lineTo(fx(FM), ky(Math.min(KM, hEv * FM * 1e14 - m.phi)));
        ctx.stroke();
      }
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = 2;
      const f0 = fOf(metal.phi);
      ctx.beginPath();
      ctx.moveTo(fx(f0), ky(0));
      ctx.lineTo(fx(FM), ky(Math.min(KM, hEv * FM * 1e14 - metal.phi)));
      ctx.stroke();
      mathText(ctx, "f₀", fx(f0), ky(0) - 9, 11, ACCENT, "center");
      const fNow = C / (p.nm * 1e-9) / 1e14;
      if (fNow <= FM) {
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx(fNow), ky(0));
        ctx.lineTo(fx(fNow), ky(km));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = km > 0 ? ORANGE : "#fff";
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(fx(fNow), ky(km), 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      uiText(ctx, tr("기울기 = h", "slope = h"), g1.x + g1.w - 2, g1.y + 6, 10.5, MUTED, "right");
      // 전류 – 전압
      const g2 = plotFrame(ctx, gx, 12 + gh, gw - 10, gh, "V", "i");
      const V0 = -6;
      const V1 = 4;
      const vx = (v: number) => g2.x + ((v - V0) / (V1 - V0)) * g2.w;
      const iy = (i: number) => g2.y + g2.h - (i / 1.1) * g2.h;
      for (const t of [-4, -2, 0, 2]) uiText(ctx, t === 0 ? "0" : fix(t, 0), vx(t), g2.y + g2.h + 9, 9.5, MUTED, "center");
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vx(0), g2.y);
      ctx.lineTo(vx(0), g2.y + g2.h);
      ctx.stroke();
      // 세기 100% 곡선 (옅게) + 지금 세기
      for (const [I, c, lw] of [
        [1, GRID, 1],
        [p.I, ACCENT, 2],
      ] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = lw;
        ctx.beginPath();
        for (let j = 0; j <= 120; j++) {
          const v = V0 + ((V1 - V0) * j) / 120;
          const y = iy(photoCurrent(v, km, I));
          if (j) ctx.lineTo(vx(v), y);
          else ctx.moveTo(vx(v), y);
        }
        ctx.stroke();
      }
      if (km > 0 && -km > V0) {
        mathText(ctx, "−V", vx(-km) - 4, iy(0) - 9, 11, ACCENT, "center");
        mathText(ctx, "s", vx(-km) + 5, iy(0) - 6, 8, ACCENT, "left");
      }
      ctx.fillStyle = ORANGE;
      ctx.beginPath();
      ctx.arc(vx(Math.max(V0, Math.min(V1, p.V))), iy(cur), 4, 0, Math.PI * 2);
      ctx.fill();
      if (notes) uiText(ctx, tr("세기↑ → 전류만↑", "brighter → more current"), g2.x + 6, g2.y + 8, 10, MUTED, "left");
    }
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing, (dt) => {
    step(dt);
    draw();
    if (++frame % 8 === 0) tick();
  });

  const fmtI = (v: number) => (v * I_SAT_UA).toFixed(2);
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            hf = {fix(photonEV(p.nm), 2)} eV · φ = {fix(metal.phi, 2)} eV
          </div>
          <div>
            K<sub>max</sub> = {km > 0 ? `${fix(km, 2)} eV` : tr("0 (전자 안 나옴)", "0 (no electrons)")}
          </div>
          <div>
            V<sub>s</sub> = {fix(km, 2)} V · i = {fmtI(cur)} μA
          </div>
          {narrow && (
            <div style={{ color: MUTED, fontSize: 11.5 }}>
              λ₀ = {Math.round(thresholdNm(metal.phi))} nm
            </div>
          )}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("재생", "Play")}
          </button>
          {METALS.map((m) => (
            <button key={m.id} type="button" title={`${tr(m.ko, m.en)} · φ = ${m.phi} eV`} style={chip(m.id === p.metal)} disabled={!interactive} onClick={() => set({ metal: m.id }, true, tr("금속 바꾸기", "Change metal"))}>
              {m.id}
            </button>
          ))}
          <span style={{ fontSize: 12.5, color: MUTED, whiteSpace: "nowrap" }}>
            {tr(metal.ko, metal.en)} · λ₀ = {Math.round(thresholdNm(metal.phi))} nm
          </span>
        </div>
        {interactive && (
          <div style={sliders(narrow ? 2 : 3)}>
            <Slider label="λ" name={tr("파장", "Wavelength")} value={p.nm} min={150} max={750} step={1} show={`${Math.round(p.nm)} nm`} onSlide={(v, d) => set({ nm: v }, d, tr("파장", "Wavelength"))} />
            <Slider label={<Sun size={13} />} name={tr("빛의 세기", "Light intensity")} value={p.I} min={0} max={1} step={0.01} show={`${Math.round(p.I * 100)}%`} onSlide={(v, d) => set({ I: v }, d, tr("빛의 세기", "Light intensity"))} />
            <Slider label="V" name={tr("전압", "Voltage")} value={p.V} min={-6} max={4} step={0.05} show={`${fix(p.V, 2)} V`} onSlide={(v, d) => set({ V: v }, d, tr("전압", "Voltage"))} />
          </div>
        )}
      </div>
    </>
  );
}

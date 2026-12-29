import { useEffect, useMemo, useRef } from "react";
import { tr } from "../../../i18n";
import { Note } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, bar, fitCanvas, fix, GRID, INK, mathText, MUTED, NEG, ORANGE, plotFrame, POS, readout, rgbCss, sliders, stage, uiText, useLoop, useSize, wavelengthRGB } from "../engines/b-kit";
import { diodeI, j0Rad, jscSQ, kT, mpp, nmOf, ONE_SUN, operating, photonSampler, SOLAR_MATS, sqEfficiency, T_CELL, vocOf, type Diode, type SolarMat } from "../engines/b-solar";
import { Chip, rich, type ViewProps } from "./b-solid-common";

/**
 * 태양 전지 — 햇빛 광자(색 = 파장)가 p–n 접합에 들어온다.
 *   E ≥ 띠틈이면 흡수돼 전자–양공 쌍 (남는 E − Eg 는 열), 공핍층 전기장이 전자는 n쪽(위)·양공은 p쪽(아래)으로 갈라
 *   바깥 부하로 전류가 흐른다. E < 띠틈이면 그냥 지나간다.
 *   오른쪽: I–V 곡선(I = I_L − I₀(e^{qV/kT} − 1)) 위의 동작점(부하선과 만나는 곳)·최대 전력점, 쇼클리–퀘이서 한계 곡선.
 *   전지는 10 cm × 10 cm, 이상적(복사 재결합 한계) 전지로 계산한다.
 */

export interface SolarState {
  mat: SolarMat;
  /** 햇빛 세기 (1 = 1000 W/m²) */
  sun: number;
  /** log10 부하 저항 (Ω) */
  logR: number;
  /** 좁은 화면에서 보일 그래프 */
  plot?: "iv" | "sq";
}
export const SOLAR0: SolarState = { mat: "si", sun: 1, logR: -0.7, plot: "iv" };

const AREA = 0.01; // m² (10 cm × 10 cm)
const IR_RGB: [number, number, number] = [150, 40, 40];
const UV_RGB: [number, number, number] = [124, 92, 200];
const colorOf = (E: number) => {
  const nm = nmOf(E);
  return nm > 780 ? IR_RGB : nm < 380 ? UV_RGB : wavelengthRGB(nm);
};

let sampler: ((u: number) => number) | null = null;
/** 쇼클리–퀘이서 곡선 (0.5 – 2.6 eV), 한 번만 */
let sqCurve: Array<[number, number]> | null = null;
function sqTable(): Array<[number, number]> {
  if (!sqCurve) {
    sqCurve = [];
    for (let E = 0.5; E <= 2.6001; E += 0.025) sqCurve.push([E, sqEfficiency(E)]);
  }
  return sqCurve;
}

interface Ph {
  x: number;
  y: number;
  E: number;
  /** 흡수 깊이 (y) — 없으면 지나감 */
  stopY: number;
  vx: number;
  vy: number;
}
interface Car {
  x: number;
  y: number;
  /** 1 = 전자(위로), −1 = 양공(아래로) */
  q: 1 | -1;
}
interface Heat {
  x: number;
  y: number;
  t: number;
  a: number;
}

export function SolarView({ st, set, playing, interactive }: ViewProps<SolarState>) {
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const mat = SOLAR_MATS.find((m) => m.key === st.mat) ?? SOLAR_MATS[0];
  const sun = Math.max(0.05, Math.min(1, st.sun));
  const R = 10 ** st.logR;
  const d: Diode = useMemo(() => ({ IL: jscSQ(mat.eg) * AREA * sun, I0: j0Rad(mat.eg) * AREA, Vt: kT(T_CELL) }), [mat.eg, sun]);
  const voc = vocOf(d);
  const best = useMemo(() => mpp(d), [d]);
  const op = useMemo(() => operating(d, R), [d, R]);
  const ff = best.P / (voc * d.IL);
  const effMax = best.P / (ONE_SUN * sun * AREA);
  const effNow = op.P / (ONE_SUN * sun * AREA);
  const wide = w >= 620;
  const plot = wide ? "both" : st.plot === "sq" ? "sq" : "iv";

  const sim = useRef({ ph: [] as Ph[], car: [] as Car[], heat: [] as Heat[], acc: 0, t: 0, wire: 0 });
  const live = useRef({ eg: mat.eg, sun, I: op.I, IL: d.IL });
  live.current = { eg: mat.eg, sun, I: op.I, IL: d.IL };

  /** 전지 그림 자리 */
  const geom = () => {
    const aw = wide ? Math.round(w * 0.52) : w;
    const ah = wide ? h : Math.round(h * 0.52);
    const x0 = 16;
    const x1 = aw - Math.max(56, aw * 0.16);
    const top = Math.max(wide ? 70 : 92, ah * 0.3); // 좁으면 읽음값이 세 줄 넘게 접힌다
    const bot = ah - 18;
    const nEnd = top + (bot - top) * 0.2;
    const dEnd = top + (bot - top) * 0.42;
    return { aw, ah, x0, x1, top, bot, nEnd, dEnd };
  };

  const step = (dt: number) => {
    const S = sim.current;
    const g = geom();
    if (g.x1 - g.x0 < 40) return;
    sampler ??= photonSampler();
    S.t += dt;
    S.acc += dt * 15 * live.current.sun;
    while (S.acc >= 1 && S.ph.length < 90) {
      S.acc -= 1;
      const E = sampler(Math.random());
      const x = g.x0 + 10 + Math.random() * (g.x1 - g.x0 - 20);
      // 높은 에너지일수록 겉에서 흡수 (흡수 계수가 크다)
      const depth = E >= live.current.eg ? Math.min(0.95, 0.05 + 0.9 * Math.exp(-2.2 * (E - live.current.eg)) * Math.random()) : 2;
      S.ph.push({ x: x - 40, y: 6, E, stopY: depth > 1 ? Infinity : g.top + depth * (g.bot - g.top), vx: 40 / ((g.top - 6) / 220), vy: 220 });
    }
    S.acc = Math.min(S.acc, 3);
    const keep: Ph[] = [];
    for (const p of S.ph) {
      p.x += p.vx * dt * (p.y < g.top ? 1 : 0);
      p.y += p.vy * dt;
      if (p.y >= p.stopY) {
        // 흡수: 전자–양공 쌍 + 남는 에너지는 열
        S.car.push({ x: p.x, y: p.y, q: 1 }, { x: p.x + 3, y: p.y, q: -1 });
        S.heat.push({ x: p.x, y: p.y, t: 0, a: Math.min(1, (p.E - live.current.eg) / 1.5) });
        continue;
      }
      if (p.y < g.bot + 30) keep.push(p);
    }
    S.ph = keep;
    const kc: Car[] = [];
    for (const c of S.car) {
      // 공핍층 안에서는 전기장으로 빠르게, 밖에서는 확산으로 천천히
      const inField = c.y > g.nEnd && c.y < g.dEnd;
      const v = inField ? 120 : 40;
      c.y -= c.q * v * dt;
      c.x += (Math.random() - 0.5) * 30 * dt;
      if (c.q === 1 && c.y <= g.top + 3) S.wire += 1;
      else if (c.q === -1 && c.y >= g.bot - 3) {
        /* 뒤 전극에 닿음 */
      } else {
        kc.push(c);
        continue;
      }
    }
    S.car = kc.slice(-240);
    for (const hh of S.heat) hh.t += dt;
    S.heat = S.heat.filter((hh) => hh.t < 0.6);
  };

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const g = geom();
    const S = sim.current;
    // 해
    const sx = g.x0 + 8;
    const sy = 22;
    const sr = 12;
    const gl = ctx.createRadialGradient(sx, sy, 2, sx, sy, sr * 2.6);
    gl.addColorStop(0, `rgba(255,214,90,${0.5 + 0.4 * sun})`);
    gl.addColorStop(1, "rgba(255,214,90,0)");
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(sx, sy, sr * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#F7B733";
    ctx.beginPath();
    ctx.arc(sx, sy, sr * (0.7 + 0.3 * sun), 0, Math.PI * 2);
    ctx.fill();
    // 전지 층
    const { x0, x1, top, bot, nEnd, dEnd } = g;
    ctx.fillStyle = "rgba(47,109,181,0.13)";
    ctx.fillRect(x0, top, x1 - x0, nEnd - top);
    ctx.fillStyle = "rgba(37,99,235,0.05)";
    ctx.fillRect(x0, nEnd, x1 - x0, dEnd - nEnd);
    ctx.fillStyle = "rgba(214,69,69,0.11)";
    ctx.fillRect(x0, dEnd, x1 - x0, bot - dEnd);
    ctx.fillStyle = "#9AA3AE";
    ctx.fillRect(x0, bot, x1 - x0, 5);
    // 앞 전극 손가락
    ctx.fillStyle = "#B8C0CC";
    const fingers = Math.max(3, Math.floor((x1 - x0) / 60));
    for (let k = 0; k < fingers; k++) {
      const fx = x0 + ((k + 0.5) * (x1 - x0)) / fingers;
      ctx.fillRect(fx - 3, top - 4, 6, 6);
    }
    ctx.strokeStyle = "rgba(37,99,235,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, nEnd);
    ctx.lineTo(x1, nEnd);
    ctx.moveTo(x0, dEnd);
    ctx.lineTo(x1, dEnd);
    ctx.stroke();
    ctx.setLineDash([]);
    uiText(ctx, tr("n형", "n"), x1 - 5, (top + nEnd) / 2, 11, NEG, "right");
    if (dEnd - nEnd > 22) uiText(ctx, tr("공핍층", "depletion"), x1 - 5, (nEnd + dEnd) / 2, 10.5, ACCENT, "right");
    uiText(ctx, tr("p형", "p"), x1 - 5, (dEnd + bot) / 2, 11, POS, "right");
    rich(ctx, [`${mat.label} · `, { t: "E", sub: "g" }, ` = ${fix(mat.eg, 2)} eV`], x0 + 4, bot + 13, 11.5, INK);
    // 광자: 물결 꼬리
    for (const p of S.ph) {
      const c = colorOf(p.E);
      const lam = 3 + 9 / p.E;
      const L = 12;
      const sp = Math.hypot(p.vx * (p.y < top ? 1 : 0), p.vy) || 1;
      const ux = (p.vx * (p.y < top ? 1 : 0)) / sp;
      const uy = p.vy / sp;
      const pass = p.stopY === Infinity && p.y > top;
      ctx.strokeStyle = rgbCss(c, pass ? 0.45 : 0.95);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let j = 0; j <= 14; j++) {
        const t = (j / 14) * L;
        const o = 2.4 * Math.sin((t / lam) * Math.PI * 2 + S.t * 30);
        const x = p.x - ux * t - uy * o;
        const y = p.y - uy * t + ux * o;
        if (j) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    for (const hh of S.heat) {
      const a = (1 - hh.t / 0.6) * hh.a;
      if (a <= 0.02) continue;
      const gr = ctx.createRadialGradient(hh.x, hh.y, 0, hh.x, hh.y, 10);
      gr.addColorStop(0, `rgba(226,115,63,${0.6 * a})`);
      gr.addColorStop(1, "rgba(226,115,63,0)");
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(hh.x, hh.y, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of S.car) {
      ctx.fillStyle = c.q === 1 ? NEG : POS;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 바깥 회로: 앞 전극 → 부하 → 뒤 전극
    const rx = g.aw - Math.max(24, g.aw * 0.07);
    const ry = (top + bot) / 2;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x1 - 4, top - 1);
    ctx.lineTo(x1 - 4, top - 14);
    ctx.lineTo(rx, top - 14);
    ctx.lineTo(rx, ry - 16);
    ctx.moveTo(rx, ry + 16);
    ctx.lineTo(rx, bot + 2);
    ctx.lineTo(x1, bot + 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rx, ry - 16);
    for (let i = 0; i < 6; i++) ctx.lineTo(rx + (i % 2 ? -6 : 6), ry - 16 + ((i + 1) * 32) / 7);
    ctx.lineTo(rx, ry + 16);
    ctx.stroke();
    mathText(ctx, "R", rx - 12, ry, 12, INK, "right");
    // 전선 속 전자 (빠르기 ∝ 전류)
    const L1 = rx - (x1 - 4);
    const L2 = bot + 2 - (top - 14);
    const tot = L1 + L2 + (rx - x1);
    const speed = 14 + 90 * (live.current.I / Math.max(1e-9, live.current.IL));
    for (let k = 0; k < 9; k++) {
      let dd = ((S.t * speed + (k * tot) / 9) % tot + tot) % tot;
      let x: number;
      let y: number;
      if (dd < L1) {
        x = x1 - 4 + dd;
        y = top - 14;
      } else if ((dd -= L1) < L2) {
        x = rx;
        y = top - 14 + dd;
      } else {
        dd -= L2;
        x = rx - dd;
        y = bot + 2;
      }
      ctx.fillStyle = NEG;
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 그래프
    const gx = wide ? g.aw + 6 : 0;
    const gw = wide ? w - g.aw - 8 : w;
    const gy0 = wide ? 4 : g.ah + 4;
    const gH = wide ? (h - 10) / 2 : h - g.ah - 6;
    if (gw < 120 || gH < 70) return;
    if (plot === "both" || plot === "iv") drawIV(ctx, gx, gy0, gw, gH);
    if (plot === "both" || plot === "sq") drawSQ(ctx, gx, plot === "both" ? gy0 + gH + 4 : gy0, gw, gH);
  };

  const drawIV = (ctx: CanvasRenderingContext2D, x: number, y: number, gw: number, gh: number) => {
    const g = plotFrame(ctx, x, y, gw, gh, "V", "I");
    const VM = 1.1 * vocOf({ ...d, IL: jscSQ(mat.eg) * AREA });
    const IM = 1.12 * jscSQ(mat.eg) * AREA;
    const X = (v: number) => g.x + (v / VM) * g.w;
    const Y = (i: number) => g.y + g.h - (Math.max(0, i) / IM) * g.h;
    // 최대 전력 직사각형
    ctx.fillStyle = "rgba(226,115,63,0.12)";
    ctx.fillRect(X(0), Y(best.I), X(best.V) - X(0), Y(0) - Y(best.I));
    // 부하선 I = V/R
    ctx.strokeStyle = MUTED;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(0));
    const vEnd = Math.min(VM, IM * R);
    ctx.lineTo(X(vEnd), Y(vEnd / R));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let k = 0; k <= 160; k++) {
      const v = (voc * k) / 160;
      const py = Y(diodeI(d, v));
      if (k) ctx.lineTo(X(v), py);
      else ctx.moveTo(X(v), py);
    }
    ctx.stroke();
    // 최대 전력점 · 동작점
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(X(best.V), Y(best.I), 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X(op.V), Y(op.I), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    rich(ctx, [{ t: "V", sub: "oc" }], X(voc) - 4, Y(0) - 10, 11.5, MUTED, "right");
    rich(ctx, [{ t: "I", sub: "sc" }], X(0) + 4, Y(d.IL) - 9, 11.5, MUTED);
    uiText(ctx, "MPP", X(best.V) + 7, Y(best.I) - 8, 10, ORANGE, "left");
    for (const v of [0.25, 0.5, 0.75, 1, 1.25, 1.5]) if (v < VM * 0.97) uiText(ctx, String(v), X(v), g.y + g.h + 9, 9, MUTED, "center");
  };

  const drawSQ = (ctx: CanvasRenderingContext2D, x: number, y: number, gw: number, gh: number) => {
    const g = plotFrame(ctx, x, y, gw, gh, "Eg (eV)", "η");
    const E0 = 0.5;
    const E1 = 2.6;
    const X = (E: number) => g.x + ((E - E0) / (E1 - E0)) * g.w;
    const Y = (e: number) => g.y + g.h - (e / 0.36) * g.h;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    for (const e of [0.1, 0.2, 0.3]) {
      ctx.beginPath();
      ctx.moveTo(g.x, Y(e));
      ctx.lineTo(g.x + g.w, Y(e));
      ctx.stroke();
      uiText(ctx, `${e * 100}%`, g.x - 3, Y(e), 9, MUTED, "right");
    }
    for (const E of [1, 1.5, 2]) uiText(ctx, String(E), X(E), g.y + g.h + 9, 9, MUTED, "center");
    const tab = sqTable();
    ctx.fillStyle = "rgba(37,99,235,0.08)";
    ctx.beginPath();
    ctx.moveTo(X(E0), Y(0));
    for (const [E, e] of tab) ctx.lineTo(X(E), Y(e));
    ctx.lineTo(X(E1), Y(0));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    tab.forEach(([E, e], i) => (i ? ctx.lineTo(X(E), Y(e)) : ctx.moveTo(X(E), Y(e))));
    ctx.stroke();
    // 실제 최고 기록 (회색 네모) · 고른 재료 (주황)
    for (const m of SOLAR_MATS) {
      ctx.strokeStyle = MUTED;
      ctx.lineWidth = 1;
      ctx.strokeRect(X(m.eg) - 3, Y(m.record / 100) - 3, 6, 6);
    }
    const on = sqEfficiency(mat.eg);
    ctx.fillStyle = ORANGE;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(X(mat.eg), Y(on), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    uiText(ctx, mat.label, X(mat.eg), Y(on) - 13, 10.5, ORANGE, "center");
    uiText(ctx, tr("□ 실제 최고 기록", "□ record cells"), g.x + g.w - 2, g.y + 6, 9.5, MUTED, "right");
  };

  useLoop(playing && w > 0, (dt) => {
    step(dt);
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  const fmtA = (i: number) => `${fix(i, 2)} A`;
  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} style={{ position: "absolute", inset: 0, width: w, height: h }} />
        <div style={{ ...readout, maxWidth: wide ? "50%" : "70%", left: wide ? 56 : 52 }}>
          <div>
            V = {fix(op.V, 3)} V · I = {fmtA(op.I)}
          </div>
          <div style={{ color: ORANGE }}>
            P = {fix(op.P, 2)} W · η = {fix(effNow * 100, 1)}%
          </div>
          <div style={{ color: MUTED }}>
            V<sub>oc</sub> {fix(voc, 2)} V · FF {fix(ff, 2)} · η<sub>max</sub> {fix(effMax * 100, 1)}%
          </div>
        </div>
      </div>
      <div style={bar}>
        {SOLAR_MATS.map((m) => (
          <Chip key={m.key} on={m.key === mat.key} disabled={!interactive} title={`${tr(m.ko, m.en)} · E_g = ${m.eg} eV`} onClick={() => m.key !== mat.key && set({ ...st, mat: m.key }, tr("전지 재료", "Cell material"))}>
            {m.label}
          </Chip>
        ))}
        <Chip on={Math.abs(R - best.V / best.I) / R < 0.03} disabled={!interactive} onClick={() => set({ ...st, logR: Math.log10(best.V / best.I) }, tr("최대 전력점", "Max power point"))}>
          MPP
        </Chip>
        {!wide && (
          <Chip on={plot === "sq"} disabled={!interactive} onClick={() => set({ ...st, plot: plot === "sq" ? "iv" : "sq" }, tr("그래프 바꾸기", "Switch plot"))}>
            {plot === "sq" ? "I–V" : tr("SQ 한계", "SQ limit")}
          </Chip>
        )}
      </div>
      <div style={sliders(2)}>
        <Slider label="☀" name={tr("햇빛 세기", "Sunlight")} value={sun} min={0.05} max={1} step={0.01} show={`${Math.round(sun * 100)}%`} onSlide={(v, done) => set({ ...st, sun: v }, done ? tr("햇빛 세기", "Sunlight") : undefined)} />
        <Slider label="R" name={tr("부하 저항", "Load resistance")} value={st.logR} min={-2} max={1} step={0.01} show={R < 1 ? `${fix(R, 2)} Ω` : `${fix(R, 1)} Ω`} onSlide={(v, done) => set({ ...st, logR: v }, done ? tr("부하 저항", "Load resistance") : undefined)} />
      </div>
      <Note style={{ margin: 0 }}>
        {tr(
          `띠틈(${fix(mat.eg, 2)} eV)보다 에너지가 작은 광자(파장 > ${Math.round(nmOf(mat.eg))} nm)는 그냥 지나가고, 큰 광자는 흡수되지만 남는 에너지는 열이 돼요. 그래서 띠틈이 너무 작아도 커도 손해 — 그 균형이 쇼클리–퀘이서 한계(파란 곡선, 이상적 전지)예요. 부하 저항을 바꾸면 동작점이 I–V 곡선 위를 움직이고, 직사각형 V×I 가 가장 클 때가 최대 전력점(MPP)이에요. 햇빛은 5778 K 흑체를 1000 W/m² 로 맞춘 근사라, 실제 표준 스펙트럼(AM1.5G: 1.34 eV 에서 33.7%)보다 한계가 조금 낮게 나와요.`,
          `Photons with less energy than the gap (${fix(mat.eg, 2)} eV, wavelength > ${Math.round(nmOf(mat.eg))} nm) pass straight through; bigger ones are absorbed but the extra energy turns into heat. Too small or too large a gap both lose — the balance is the Shockley–Queisser limit (blue curve, ideal cell). Changing the load moves the operating point along the I–V curve; the V×I rectangle is largest at the maximum power point (MPP). Sunlight is a 5778 K blackbody scaled to 1000 W/m², so the limit comes out a bit below the standard-spectrum value (AM1.5G: 33.7% at 1.34 eV).`,
        )}
      </Note>
    </>
  );
}

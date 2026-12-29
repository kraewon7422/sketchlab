import { Pause, Play, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../i18n";
import { Note, useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { bar, fitCanvas, fix, GRID, INK, mathText, MUTED, NEG, ORANGE, readout, rgbCss, sliders, uiText, useLoop, wavelengthRGB } from "../engines/b-kit";
import { dgAngle, electronLambda, NI_ROW_M, ringRadius, slitIntensity } from "../engines/b-quantum";
import { chip, controls, Stage, useStage, type SubProps } from "./b-quantum-kit";

/**
 * 이중 슬릿 — 광자/전자가 하나씩 도착해 무늬를 쌓는다. 어느 슬릿을 지났는지 재면(검출기) 간섭무늬가 사라진다.
 * 전자 회절 — 흑연 가루 고리(2d sinθ = λ)와 데이비슨–거머 니켈 실험(D sinφ = λ).
 */

// ───────────────────────────────────────────── 이중 슬릿

export interface SlitP {
  src: "photon" | "electron";
  /** 광자 파장 (nm) */
  nm: number;
  /** 전자 가속 전압 (kV) */
  kv: number;
  /** 슬릿 폭·간격 (광자: μm, 전자: μm) */
  aP: number;
  dP: number;
  aE: number;
  dE: number;
  detector: boolean;
  /** 초당 도착 수의 log10 */
  rate: number;
  theory: boolean;
}
export const SLIT0: SlitP = { src: "photon", nm: 550, kv: 50, aP: 40, dP: 250, aE: 0.4, dE: 1.6, detector: false, rate: 1.6, theory: true };

const NB = 320;
const MAXD = 7000;
const MAXF = 28;
const SCREEN_L = 1; // 슬릿 → 화면 (m)
const Y_PHOTON = 25e-3; // 화면 반폭 (m)
const Y_ELECTRON = 30e-6;
const ECOL: [number, number, number] = [120, 230, 170];

function slitSetup(p: SlitP) {
  const ph = p.src === "photon";
  return {
    lam: ph ? p.nm * 1e-9 : electronLambda(p.kv * 1e3),
    a: (ph ? p.aP : p.aE) * 1e-6,
    d: (ph ? p.dP : p.dE) * 1e-6,
    Y: ph ? Y_PHOTON : Y_ELECTRON,
  };
}

export function DoubleSlit({ p, set, interactive }: SubProps<SlitP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const [playing, setPlaying] = useState(false);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const g = slitSetup(p);
  const rgb = useMemo<[number, number, number]>(() => (p.src === "photon" ? wavelengthRGB(p.nm) : ECOL), [p.src, p.nm]);
  const dotCol = useMemo(() => rgbCss(rgb, 0.85), [rgb]);

  // 이론 분포 (칸마다 확률, 합 1)
  const pdfAll = useMemo(() => {
    const f = new Float64Array(NB);
    let sum = 0;
    for (let b = 0; b < NB; b++) {
      const y = ((b + 0.5) / NB) * 2 - 1;
      f[b] = slitIntensity(y * g.Y, g.lam, g.a, g.d, SCREEN_L, p.detector);
      sum += f[b]!;
    }
    for (let b = 0; b < NB; b++) f[b] = f[b]! / sum;
    return { f, Z: sum };
  }, [g.lam, g.a, g.d, g.Y, p.detector]);
  const pdf = pdfAll.f;
  const pdfZ = pdfAll.Z;

  const st = useRef({ hist: new Float32Array(NB), dy: new Float32Array(MAXD), dx: new Float32Array(MAXD), n: 0, acc: 0, fy: new Float32Array(MAXF), ft: new Float32Array(MAXF), fs: new Int8Array(MAXF), fon: new Uint8Array(MAXF), flash: new Float32Array(2) });
  const gr = useRef(g);
  gr.current = g;
  const pr = useRef(p);
  pr.current = p;

  const clear = () => {
    const S = st.current;
    S.hist.fill(0);
    S.n = 0;
    S.acc = 0;
    S.fon.fill(0);
  };
  // 조건이 바뀌면 쌓인 무늬를 비운다
  const key = `${p.src}|${p.nm}|${p.kv}|${p.aP}|${p.dP}|${p.aE}|${p.dE}|${p.detector}`;
  const lastKey = useRef(key);
  if (lastKey.current !== key) {
    lastKey.current = key;
    clear();
  }

  /** 세기 분포에서 화면 위치 하나 뽑기 (−1~1) */
  const sample = () => {
    const q = gr.current;
    const wp = pr.current.detector;
    for (let k = 0; k < 400; k++) {
      const y = Math.random() * 2 - 1;
      if (Math.random() < slitIntensity(y * q.Y, q.lam, q.a, q.d, SCREEN_L, wp)) return y;
    }
    return 0;
  };
  const hit = (y: number) => {
    const S = st.current;
    const b = Math.min(NB - 1, Math.max(0, Math.floor(((y + 1) / 2) * NB)));
    S.hist[b] = S.hist[b]! + 1;
    const i = S.n % MAXD;
    S.dy[i] = y;
    S.dx[i] = Math.random();
    S.n++;
  };
  const many = (k: number) => {
    for (let i = 0; i < k; i++) hit(sample());
  };
  // 처음 화면에도 무늬가 조금 보이게
  const warm = useRef(false);
  if (!warm.current) {
    warm.current = true;
    many(600);
  }

  const step = (dt: number) => {
    const S = st.current;
    const rate = Math.pow(10, pr.current.rate);
    S.acc += dt * rate;
    S.flash[0] = Math.max(0, S.flash[0]! - dt * 4);
    S.flash[1] = Math.max(0, S.flash[1]! - dt * 4);
    while (S.acc >= 1) {
      S.acc -= 1;
      const f = S.fon.indexOf(0);
      if (f < 0) {
        hit(sample());
        continue;
      }
      S.fon[f] = 1;
      S.ft[f] = 0;
      S.fy[f] = sample();
      S.fs[f] = Math.random() < 0.5 ? -1 : 1;
    }
    for (let f = 0; f < MAXF; f++) {
      if (!S.fon[f]) continue;
      const before = S.ft[f]!;
      S.ft[f] = before + dt / 0.7;
      if (before < 0.5 && S.ft[f]! >= 0.5 && pr.current.detector) S.flash[S.fs[f]! < 0 ? 0 : 1] = 1;
      if (S.ft[f]! >= 1) {
        S.fon[f] = 0;
        hit(S.fy[f]!);
      }
    }
  };

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const S = st.current;
    const top = 12;
    const bot = h - 26;
    const sh = bot - top;
    const cy = (top + bot) / 2;
    const xs = Math.max(150, w * 0.4); // 화면 줄 x
    const sw = Math.round(Math.max(42, Math.min(72, w * 0.055)));
    const xb = xs * 0.58; // 슬릿 판 x
    const x0 = 22; // 광원
    // 슬릿 그림 (실제 비율 아님): 간격·폭은 슬라이더 범위에 맞춰
    const ph = p.src === "photon";
    const dRel = ph ? (p.dP - 100) / 500 : (p.dE - 0.8) / 2.2;
    const aRel = ph ? (p.aP - 15) / 65 : (p.aE - 0.2) / 0.8;
    const gap = sh * (0.12 + 0.22 * dRel);
    const slitH = 5 + 12 * aRel;
    const ys = [cy - gap / 2, cy + gap / 2] as const;
    // 퍼지는 길 (옅게)
    ctx.strokeStyle = rgbCss(rgb, 0.18);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const y of ys) {
      ctx.moveTo(x0 + 18, cy);
      ctx.lineTo(xb, y);
      for (const t of [top + 4, cy, bot - 4]) {
        ctx.moveTo(xb, y);
        ctx.lineTo(xs, t);
      }
    }
    ctx.stroke();
    // 광원 / 전자총
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.roundRect(x0 - 12, cy - 13, 30, 26, 5);
    ctx.fill();
    ctx.fillStyle = rgbCss(rgb, 1);
    ctx.fillRect(x0 + 14, cy - 5, 4, 10);
    uiText(ctx, ph ? tr("광원", "source") : tr("전자총", "electron gun"), x0 + 3, cy + 24, 10.5, MUTED, "center");
    // 슬릿 판
    ctx.fillStyle = "#4B5563";
    ctx.fillRect(xb - 3, top, 6, ys[0] - slitH / 2 - top);
    ctx.fillRect(xb - 3, ys[0] + slitH / 2, 6, ys[1] - ys[0] - slitH);
    ctx.fillRect(xb - 3, ys[1] + slitH / 2, 6, bot - ys[1] - slitH / 2);
    // 검출기
    if (p.detector) {
      for (let k = 0; k < 2; k++) {
        const y = ys[k]!;
        const fl = S.flash[k]!;
        ctx.fillStyle = fl > 0 ? `rgba(226,115,63,${0.3 + 0.7 * fl})` : "#fff";
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(xb + 7, y - 7, 14, 14, 3);
        ctx.fill();
        ctx.stroke();
      }
      uiText(ctx, tr("검출기", "detector"), xb + 6, ys[0] - 16, 10.5, ORANGE, "left");
    }
    // 날아가는 입자
    ctx.fillStyle = rgbCss(rgb, 1);
    for (let f = 0; f < MAXF; f++) {
      if (!S.fon[f]) continue;
      const t = S.ft[f]!;
      const ysel = p.detector ? ys[S.fs[f]! < 0 ? 0 : 1] : cy;
      if (t < 0.5) {
        const k = t / 0.5;
        if (p.detector) {
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(x0 + 18 + (xb - x0 - 18) * k, cy + (ysel - cy) * k, 2.6, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // 검출기가 없으면 어느 길인지 정해지지 않는다 — 두 길에 흐리게
          ctx.globalAlpha = 0.45;
          for (const y of ys) {
            ctx.beginPath();
            ctx.arc(x0 + 18 + (xb - x0 - 18) * k, cy + (y - cy) * k, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      } else {
        const k = (t - 0.5) / 0.5;
        const ty = cy + S.fy[f]! * (sh / 2);
        if (!p.detector) {
          ctx.globalAlpha = 0.45;
          for (const y of ys) {
            ctx.beginPath();
            ctx.arc(xb + (xs - xb) * k, y + (ty - y) * k, 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        } else {
          ctx.beginPath();
          ctx.arc(xb + (xs - xb) * k, ysel + (ty - ysel) * k, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // 화면 (검은 띠에 도착 점)
    ctx.fillStyle = "#0F1115";
    ctx.beginPath();
    ctx.roundRect(xs, top, sw, sh, 4);
    ctx.fill();
    ctx.fillStyle = dotCol;
    const nd = Math.min(S.n, MAXD);
    for (let i = 0; i < nd; i++) ctx.fillRect(xs + 2 + S.dx[i]! * (sw - 5), cy + S.dy[i]! * (sh / 2) - 0.75, 1.6, 1.6);
    uiText(ctx, tr("화면", "screen"), xs + sw / 2, bot + 12, 10.5, MUTED, "center");
    // 히스토그램 + 이론 곡선
    const hx = xs + sw + 10;
    const hw = w - hx - 12;
    if (hw > 30) {
      let mx = 0;
      for (let b = 0; b < NB; b++) mx = Math.max(mx, S.hist[b]!);
      let pm = 0;
      for (let b = 0; b < NB; b++) pm = Math.max(pm, pdf[b]!);
      const exp = S.n > 0 ? pm * S.n : 0;
      const scale = Math.max(mx, exp, 1);
      const bh = sh / NB;
      ctx.fillStyle = rgbCss(ph ? rgb : [70, 140, 110], 0.55);
      for (let b = 0; b < NB; b++) {
        const v = S.hist[b]!;
        if (v > 0) ctx.fillRect(hx, top + b * bh, (v / scale) * hw, Math.max(1, bh - 0.3));
      }
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx + 0.5, top);
      ctx.lineTo(hx + 0.5, bot);
      ctx.stroke();
      if (p.theory) {
        // 칸 확률 = I(y)/Z (Z = 칸 가운데 세기의 합) — 화소마다 그려 매끄럽게
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const k = S.n > 0 ? S.n / pdfZ / scale : 1 / (pm * pdfZ);
        for (let py = 0; py <= sh; py++) {
          const yr = (py / sh) * 2 - 1;
          const x = hx + slitIntensity(yr * g.Y, g.lam, g.a, g.d, SCREEN_L, p.detector) * k * hw;
          if (py) ctx.lineTo(x, top + py);
          else ctx.moveTo(x, top + py);
        }
        ctx.stroke();
      }
      // 화면 눈금
      const Yshow = ph ? g.Y * 1e3 : g.Y * 1e6;
      const unit = ph ? "mm" : "μm";
      for (const k of [-1, 0, 1]) uiText(ctx, k === 0 ? "0" : `${fix(k * Yshow, 0)} ${unit}`, xs - 5, cy - k * (sh / 2 - 6), 9.5, MUTED, "right");
    }
  };

  useEffect(draw);
  let frame = 0;
  useLoop(playing, (dt) => {
    step(dt);
    draw();
    if (++frame % 10 === 0) tick();
  });

  const ph = p.src === "photon";
  const fringe = (g.lam * SCREEN_L) / g.d;
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s}>
        <div style={{ ...readout, top: "auto", bottom: 8, maxWidth: "40%" }}>
          <div>
            N = {st.current.n.toLocaleString()}
          </div>
          <div>
            λ = {ph ? `${Math.round(p.nm)} nm` : `${fix(g.lam * 1e12, 2)} pm`}
          </div>
          <div>
            Δy = λL/d = {ph ? `${fix(fringe * 1e3, 2)} mm` : `${fix(fringe * 1e6, 2)} μm`}
          </div>
          <div style={{ color: p.detector ? ORANGE : MUTED, fontFamily: "inherit", fontSize: 11.5, display: notes || p.detector ? undefined : "none" }}>{p.detector ? tr("어느 슬릿인지 측정 → 간섭 사라짐", "Which-path measured → no fringes") : tr("두 길이 겹쳐 간섭", "Both paths interfere")}</div>
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(playing)} disabled={!interactive} onClick={() => setPlaying((v) => !v)}>
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈춤", "Pause") : tr("쏘기", "Fire")}
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (many(1000), tick())} title={tr("한 번에 1000개", "Add 1000 at once")}>
            <Plus size={14} /> 1000
          </button>
          <button type="button" style={chip(false)} disabled={!interactive} onClick={() => (clear(), tick())} aria-label={tr("지우기", "Clear")}>
            <RotateCcw size={14} />
          </button>
          <span style={{ width: 4 }} />
          <button type="button" style={chip(ph)} disabled={!interactive} onClick={() => set({ src: "photon" }, true, tr("광자", "Photons"))}>
            {tr("광자", "Photons")}
          </button>
          <button type="button" style={chip(!ph)} disabled={!interactive} onClick={() => set({ src: "electron" }, true, tr("전자", "Electrons"))}>
            {tr("전자", "Electrons")}
          </button>
          <span style={{ width: 4 }} />
          <button type="button" style={chip(p.detector)} disabled={!interactive} onClick={() => set({ detector: !p.detector }, true, tr("검출기", "Detector"))}>
            {tr("검출기", "Detector")} {p.detector ? tr("켬", "on") : tr("끔", "off")}
          </button>
          <button type="button" style={chip(p.theory)} disabled={!interactive} onClick={() => set({ theory: !p.theory }, true, tr("이론 곡선", "Theory curve"))}>
            {tr("이론 곡선", "Theory")}
          </button>
        </div>
        {interactive && (
          <div style={sliders(narrow ? 2 : 4)}>
            {ph ? (
              <Slider label="λ" name={tr("파장", "Wavelength")} value={p.nm} min={380} max={700} step={1} show={`${Math.round(p.nm)} nm`} onSlide={(v, d) => set({ nm: v }, d, tr("파장", "Wavelength"))} />
            ) : (
              <Slider label="V" name={tr("가속 전압", "Accelerating voltage")} value={p.kv} min={10} max={100} step={1} show={`${p.kv} kV`} onSlide={(v, d) => set({ kv: v }, d, tr("가속 전압", "Accelerating voltage"))} />
            )}
            {ph ? (
              <Slider label="d" name={tr("슬릿 간격", "Slit separation")} value={p.dP} min={100} max={600} step={10} show={`${p.dP} μm`} onSlide={(v, d) => set({ dP: v }, d, tr("슬릿 간격", "Slit separation"))} />
            ) : (
              <Slider label="d" name={tr("슬릿 간격", "Slit separation")} value={p.dE} min={0.8} max={3} step={0.1} show={`${fix(p.dE, 1)} μm`} onSlide={(v, d) => set({ dE: v }, d, tr("슬릿 간격", "Slit separation"))} />
            )}
            {ph ? (
              <Slider label="a" name={tr("슬릿 폭", "Slit width")} value={p.aP} min={15} max={80} step={1} show={`${p.aP} μm`} onSlide={(v, d) => set({ aP: v }, d, tr("슬릿 폭", "Slit width"))} />
            ) : (
              <Slider label="a" name={tr("슬릿 폭", "Slit width")} value={p.aE} min={0.2} max={1} step={0.05} show={`${fix(p.aE, 2)} μm`} onSlide={(v, d) => set({ aE: v }, d, tr("슬릿 폭", "Slit width"))} />
            )}
            <Slider label="ν" name={tr("초당 개수", "Rate")} value={p.rate} min={0} max={2.7} step={0.05} show={`${Math.round(Math.pow(10, p.rate))}/s`} onSlide={(v, d) => set({ rate: v }, d, tr("초당 개수", "Rate"))} />
          </div>
        )}
      </div>
    </>
  );
}

// ───────────────────────────────────────────── 전자 회절

export interface DiffP {
  view: "ring" | "dg";
  /** 흑연: 가속 전압 kV */
  kv: number;
  /** 데이비슨–거머: 가속 전압 V */
  dgV: number;
}
export const DIFF0: DiffP = { view: "ring", kv: 3.5, dgV: 54 };

/** 흑연 면간 거리 (nm) — 고리 두 개 */
const GRAPHITE = [0.213, 0.123] as const;
const TUBE_L = 0.135; // 흑연 → 화면 (m), 교실용 전자 회절관
const SCREEN_R = 0.04; // 보이는 화면 반지름 (m)

/** 데이비슨–거머 세기 (보기용 단순 모형): 넓은 바탕 + D sinφ = λ 방향의 봉우리 (54 V에서 가장 뚜렷) */
function dgIntensity(phi: number, V: number): number {
  const pk = dgAngle(V);
  const base = 0.42 * Math.pow(Math.max(0, Math.cos(phi)), 0.8) + 0.08;
  if (!Number.isFinite(pk)) return base;
  const A = 0.85 * Math.exp(-(((V - 54) / 10) ** 2)) + 0.12;
  return base + A * Math.exp(-(((phi - pk) / 0.13) ** 2));
}

export function Diffraction({ p, set, interactive }: SubProps<DiffP>): ReactElement {
  const notes = useNotes();
  const s = useStage();
  const V = p.view === "ring" ? p.kv * 1e3 : p.dgV;
  const lam = electronLambda(V);
  const radii = GRAPHITE.map((d) => ringRadius(lam, d * 1e-9, TUBE_L));
  const pk = dgAngle(p.dgV);

  const draw = () => {
    const { w, h } = s;
    const ctx = fitCanvas(s.cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (p.view === "ring") {
      const R = Math.max(40, Math.min(h / 2 - 14, w * 0.3));
      const cx = w - R - 18;
      const cy = h / 2;
      // 관 그림 (왼쪽)
      const gx = 26;
      const fx = Math.max(gx + 70, cx - R - Math.min(220, (cx - R) * 0.55));
      if (cx - R > 150) {
        ctx.strokeStyle = "#B8C0CC";
        ctx.fillStyle = "#F7F9FC";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(gx - 12, cy - 14);
        ctx.lineTo(fx + 6, cy - 14);
        ctx.lineTo(cx - R * 0.25, cy - R * 0.95);
        ctx.lineTo(cx - R * 0.25, cy + R * 0.95);
        ctx.lineTo(fx + 6, cy + 14);
        ctx.lineTo(gx - 12, cy + 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.fillRect(gx - 6, cy - 7, 16, 14);
        ctx.strokeStyle = "rgba(47,109,181,0.8)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx + 10, cy);
        ctx.lineTo(fx, cy);
        ctx.stroke();
        ctx.fillStyle = "#6B7280";
        ctx.fillRect(fx - 1.5, cy - 9, 3, 18);
        // 고리로 가는 원뿔
        ctx.strokeStyle = "rgba(47,109,181,0.35)";
        ctx.lineWidth = 1;
        const sxl = cx - R * 0.25;
        ctx.beginPath();
        for (const r of radii) {
          if (!Number.isFinite(r)) continue;
          const pr = (r / SCREEN_R) * R;
          ctx.moveTo(fx, cy);
          ctx.lineTo(sxl, cy - pr);
          ctx.moveTo(fx, cy);
          ctx.lineTo(sxl, cy + pr);
        }
        ctx.stroke();
        uiText(ctx, tr("전자총", "electron gun"), gx - 12, cy + 26, 10.5, MUTED, "left");
        uiText(ctx, tr("흑연 박막", "graphite film"), fx, cy - 22, 10.5, MUTED, "center");
        mathText(ctx, `L = ${fix(TUBE_L * 100, 1)} cm`, (fx + sxl) / 2, cy + R * 0.55 + 10, 12, INK, "center");
      }
      // 형광 화면
      ctx.fillStyle = "#0C1610";
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.shadowColor = "rgba(120,255,160,0.9)";
      ctx.shadowBlur = 10;
      radii.forEach((r, i) => {
        if (!Number.isFinite(r)) return;
        const pr = (r / SCREEN_R) * R;
        ctx.strokeStyle = `rgba(140,255,175,${i === 0 ? 0.85 : 0.55})`;
        ctx.lineWidth = i === 0 ? 3.2 : 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, pr, 0, Math.PI * 2);
        ctx.stroke();
      });
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.18);
      glow.addColorStop(0, "rgba(220,255,230,1)");
      glow.addColorStop(1, "rgba(120,255,160,0)");
      ctx.shadowBlur = 0;
      ctx.fillStyle = glow;
      ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();
      // 반지름 표시
      const r1 = radii[0]!;
      if (Number.isFinite(r1)) {
        const pr = (r1 / SCREEN_R) * R;
        ctx.strokeStyle = ORANGE;
        ctx.fillStyle = ORANGE;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + pr * 0.7071, cy + pr * 0.7071);
        ctx.stroke();
        mathText(ctx, "r₁", cx + pr * 0.7071 + 8, cy + pr * 0.7071 + 6, 13, ORANGE);
      }
    } else {
      // 데이비슨–거머: 수직으로 들어온 전자 → 니켈 표면 → 각마다 세기 (극좌표)
      const cx = w * (w > 520 ? 0.42 : 0.5);
      const cy = h - 40;
      const R = Math.min(h - 70, w * 0.36);
      // 결정 표면 원자
      ctx.fillStyle = "#9AA3AE";
      for (let i = -9; i <= 9; i++) {
        ctx.beginPath();
        ctx.arc(cx + i * 12, cy + 8, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + i * 12 + 6, cy + 18, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
      uiText(ctx, tr("니켈 결정", "nickel crystal"), cx + 9 * 12 + 14, cy + 12, 10.5, MUTED);
      // 들어오는 전자선
      ctx.strokeStyle = NEG;
      ctx.fillStyle = NEG;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, 10);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 2);
      ctx.lineTo(cx - 5, cy - 12);
      ctx.lineTo(cx + 5, cy - 12);
      ctx.closePath();
      ctx.fill();
      uiText(ctx, `e⁻  ${p.dgV} V`, cx + 8, 18, 11, NEG);
      // 각도 눈금
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      for (const a of [0, 30, 60, 90]) {
        const t = (a * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(t), cy - R * Math.cos(t));
        ctx.stroke();
        uiText(ctx, `${a}°`, cx + (R + 12) * Math.sin(t), cy - (R + 12) * Math.cos(t), 10, MUTED, "center");
      }
      ctx.beginPath();
      ctx.arc(cx, cy, R, -Math.PI / 2, 0);
      ctx.stroke();
      // 세기 곡선 (오른쪽 = 측정, 왼쪽 = 대칭 흐리게)
      let mx = 0;
      for (let a = 0; a <= 90; a++) mx = Math.max(mx, dgIntensity((a * Math.PI) / 180, p.dgV));
      const curve = (side: number, alpha: number) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let a = 0; a <= 90; a++) {
          const t = (a * Math.PI) / 180;
          const r = (dgIntensity(t, p.dgV) / Math.max(1.1, mx)) * R;
          ctx.lineTo(cx + side * r * Math.sin(t), cy - r * Math.cos(t));
        }
        ctx.closePath();
        ctx.fillStyle = `rgba(37,99,235,${0.12 * alpha})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(37,99,235,${alpha})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      };
      curve(-1, 0.25);
      curve(1, 1);
      if (Number.isFinite(pk)) {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = ORANGE;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + R * Math.sin(pk), cy - R * Math.cos(pk));
        ctx.stroke();
        ctx.setLineDash([]);
        mathText(ctx, `φ = ${fix((pk * 180) / Math.PI, 1)}°`, cx + (R + 8) * Math.sin(pk) + 4, cy - (R + 8) * Math.cos(pk) - 6, 13, ORANGE);
        // 검출기
        ctx.fillStyle = ORANGE;
        ctx.save();
        ctx.translate(cx + (R + 2) * Math.sin(pk), cy - (R + 2) * Math.cos(pk));
        ctx.rotate(pk);
        ctx.fillRect(-7, -5, 14, 10);
        ctx.restore();
      }
    }
  };
  useEffect(draw);

  const ring = p.view === "ring";
  const narrow = s.w > 0 && s.w < 520;
  return (
    <>
      <Stage s={s}>
        <div style={readout}>
          <div>
            λ = h/p = {ring ? `${fix(lam * 1e12, 2)} pm` : `${fix(lam * 1e9, 3)} nm`}
          </div>
          {ring ? (
            <>
              <div>
                r₁ = {fix(radii[0]! * 1e3, 1)} mm <span style={{ color: MUTED }}>(d = 0.213 nm)</span>
              </div>
              <div>
                r₂ = {fix(radii[1]! * 1e3, 1)} mm <span style={{ color: MUTED }}>(d = 0.123 nm)</span>
              </div>
              {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>2d sin θ = λ · r ≈ Lλ/d ∝ 1/√V</div>}
            </>
          ) : (
            <>
              <div>D sin φ = λ (D = {fix(NI_ROW_M * 1e9, 3)} nm)</div>
              <div>φ = {Number.isFinite(pk) ? `${fix((pk * 180) / Math.PI, 1)}°` : "—"}</div>
              {notes && <div style={{ color: MUTED, fontSize: 11.5 }}>{tr("1927년 실험: 54 V에서 50° 봉우리", "1927 experiment: peak at 50° for 54 V")}</div>}
            </>
          )}
        </div>
      </Stage>
      <div style={controls}>
        <div style={bar}>
          <button type="button" style={chip(ring)} disabled={!interactive} onClick={() => set({ view: "ring" }, true, tr("흑연 고리", "Graphite rings"))}>
            {tr("흑연 고리", "Graphite rings")}
          </button>
          <button type="button" style={chip(!ring)} disabled={!interactive} onClick={() => set({ view: "dg" }, true, tr("데이비슨–거머", "Davisson–Germer"))}>
            {tr("데이비슨–거머", "Davisson–Germer")}
          </button>
        </div>
        <Note style={{ margin: 0 }}>{ring ? tr("전압↑ → 파장↓ → 고리가 작아져요", "Higher voltage → shorter wavelength → smaller rings") : tr("세기 곡선은 단순화한 모형", "Intensity curve is a simplified model")}</Note>
        {interactive && (
          <div style={sliders(narrow ? 1 : 1)}>
            {ring ? (
              <Slider label="V" name={tr("가속 전압", "Accelerating voltage")} value={p.kv} min={1.5} max={5} step={0.1} show={`${fix(p.kv, 1)} kV`} onSlide={(v, d) => set({ kv: v }, d, tr("가속 전압", "Accelerating voltage"))} />
            ) : (
              <Slider label="V" name={tr("가속 전압", "Accelerating voltage")} value={p.dgV} min={34} max={100} step={1} show={`${p.dgV} V`} onSlide={(v, d) => set({ dgV: v }, d, tr("가속 전압", "Accelerating voltage"))} />
            )}
          </div>
        )}
      </div>
    </>
  );
}

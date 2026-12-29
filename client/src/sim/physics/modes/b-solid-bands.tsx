import { useEffect, useMemo, useRef, type PointerEvent as RPointerEvent } from "react";
import { tr } from "../../../i18n";
import { useNotes } from "../../notes";
import { Slider } from "../../../render/figureKit";
import { ACCENT, arrow, bar, fitCanvas, fix, GRID, INK, local, mathText, MUTED, NEG, ORANGE, plotFrame, POS, sci, sliders, stage, uiText, useLoop, useSize } from "../engines/b-kit";
import { braggAngles, braggIntensity } from "../engines/b-solid";
import { bandShape, fermiDirac, junction, kTeV, MATERIALS, shockley, solveCarriers, type Material } from "../engines/b-solid-semi";
import { Chip, pow10, rich, Sep, supNum, type ViewProps } from "./b-solid-common";

/** 에너지 띠 · p–n 접합 · 브래그 회절 */

const OK = "#059669";

/** 미리 뽑아 둔 난수 (점 위치가 그릴 때마다 흔들리지 않게) — 감마(3/2) 표본 = 지수 + ½·정규² */
const NDOT = 90;
const RX = new Float64Array(NDOT);
const RE = new Float64Array(NDOT);
const RP = new Float64Array(NDOT);
{
  let s = 12345;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < NDOT; i++) {
    RX[i] = rnd();
    const g = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    RE[i] = -Math.log(rnd() + 1e-12) + 0.5 * g * g;
    RP[i] = rnd() * Math.PI * 2;
  }
}

/** 농도 → 그릴 점 수 (로그 눈금, 10⁷ cm⁻³ 밑은 0) */
const dots = (n: number) => Math.max(0, Math.min(NDOT - 10, Math.round(5 * (Math.log10(Math.max(1, n)) - 7))));

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  // 읽기 바탕 — 테두리 없이 옅은 흰 바탕만
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
}

/** 기울임 글자 + 아래 첨자 (예: E_F) — 끝 x를 돌려준다 */
function sub(ctx: CanvasRenderingContext2D, base: string, s: string, x: number, y: number, size: number, color: string, align: "left" | "right" = "left"): number {
  ctx.font = `italic ${size}px KaTeX_Main, 'Times New Roman', serif`;
  const bw = ctx.measureText(base).width;
  ctx.font = `italic ${size * 0.72}px KaTeX_Main, 'Times New Roman', serif`;
  const sw = ctx.measureText(s).width;
  const x0 = align === "right" ? x - bw - sw : x;
  mathText(ctx, base, x0, y, size, color);
  mathText(ctx, s, x0 + bw + 0.5, y + size * 0.28, size * 0.72, color);
  return x0 + bw + sw + 1;
}

// ─────────────────────────────────────────── 에너지 띠

export interface BandState {
  mat: "metal" | "si" | "ge" | "gaas" | "diamond";
  /** 띠틈 (eV) */
  eg: number;
  T: number;
  dope: "i" | "n" | "p";
  /** 도핑 농도 log₁₀(cm⁻³) */
  logN: number;
}

/** 구리 페르미 에너지 7.0 eV (Ashcroft & Mermin, Solid State Physics, 표 2.1) */
const CU_EF = 7.0;

export function BandView({ st, set, playing }: ViewProps<BandState>) {
  const notes = useNotes();
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const t = useRef(0);
  const metal = st.mat === "metal";
  const mat: Material = st.mat === "metal" ? MATERIALS.si : MATERIALS[st.mat];
  const N = 10 ** st.logN;
  const car = useMemo(() => solveCarriers(mat, st.T, st.eg, st.dope === "n" ? N : 0, st.dope === "p" ? N : 0), [mat, st.T, st.eg, st.dope, N]);
  const kT = kTeV(st.T);

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const foot = 40;
    const y0 = 16;
    const y1 = h - foot - 8;
    const c1 = Math.round(w * 0.44);
    const c2 = Math.round(w * 0.71);
    const bx0 = 56;
    // 에너지 범위
    const pad = metal ? 1.5 : Math.max(0.7, st.eg * 0.4);
    const elo = metal ? -0.8 : -pad;
    const ehi = metal ? CU_EF + 3.5 : st.eg + pad;
    const Y = (E: number) => y1 - ((E - elo) / (ehi - elo)) * (y1 - y0);
    const ef = metal ? CU_EF : car.ef;
    const ec = metal ? 0 : st.eg;
    const ev = 0;
    // 세로 축 (에너지)
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    arrow(ctx, 30, y1 + 4, 30, y0 - 6, 6);
    mathText(ctx, "E", 18, y0 + 2, 14);
    // 띠
    if (metal) {
      // 한 띠가 절반쯤 차 있다
      ctx.fillStyle = "rgba(47,109,181,0.08)";
      ctx.fillRect(bx0, Y(ehi), c1 - 20 - bx0, Y(0) - Y(ehi));
      ctx.fillStyle = "rgba(47,109,181,0.30)";
      ctx.fillRect(bx0, Y(ef), c1 - 20 - bx0, Y(0) - Y(ef));
      ctx.strokeStyle = INK;
      ctx.strokeRect(bx0 + 0.5, Y(ehi) + 0.5, c1 - 20 - bx0, Y(0) - Y(ehi));
      uiText(ctx, tr("반쯤 찬 띠 (4s)", "Partly filled band (4s)"), (bx0 + c1 - 20) / 2, Y(0) + 14, 11.5, INK, "center");
    } else {
      ctx.fillStyle = "rgba(47,109,181,0.30)";
      ctx.fillRect(bx0, Y(ev), c1 - 20 - bx0, Y(elo) - Y(ev));
      ctx.fillStyle = "rgba(47,109,181,0.06)";
      ctx.fillRect(bx0, Y(ehi), c1 - 20 - bx0, Y(ec) - Y(ehi));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx0, Y(ec));
      ctx.lineTo(c1 - 20, Y(ec));
      ctx.moveTo(bx0, Y(ev));
      ctx.lineTo(c1 - 20, Y(ev));
      ctx.stroke();
      sub(ctx, "E", "c", 34, Y(ec), 13, INK);
      sub(ctx, "E", "v", 34, Y(ev), 13, INK);
      uiText(ctx, tr("전도띠", "Conduction band"), (bx0 + c1 - 20) / 2, Y(ehi) + 12, 11.5, INK, "center");
      uiText(ctx, tr("원자가띠", "Valence band"), (bx0 + c1 - 20) / 2, Y(elo) - 10, 11.5, INK, "center");
      // 띠틈 화살표
      const gx = c1 - 34;
      ctx.strokeStyle = MUTED;
      ctx.fillStyle = MUTED;
      ctx.lineWidth = 1;
      if (Y(ev) - Y(ec) > 26) {
        arrow(ctx, gx, (Y(ec) + Y(ev)) / 2, gx, Y(ec) + 1, 5);
        arrow(ctx, gx, (Y(ec) + Y(ev)) / 2, gx, Y(ev) - 1, 5);
      }
      // 도너·억셉터 준위
      const lvl = (E: number, frac: number, sign: "+" | "−") => {
        const n = 7;
        const span = (c1 - 20 - bx0 - 30) / n;
        for (let i = 0; i < n; i++) {
          const x = bx0 + 10 + i * span;
          ctx.strokeStyle = sign === "+" ? POS : NEG;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, Y(E));
          ctx.lineTo(x + span * 0.5, Y(E));
          ctx.stroke();
          if (i / n < frac) mathText(ctx, sign, x + span * 0.25, Y(E) + (sign === "+" ? 8 : -8), 11, sign === "+" ? POS : NEG, "center", false);
          else {
            ctx.fillStyle = sign === "+" ? INK : "#fff";
            ctx.strokeStyle = INK;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(x + span * 0.25, Y(E) - 4, 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      };
      if (st.dope === "n") lvl(st.eg - Math.min(0.045, st.eg / 3), car.ndIon / N, "+");
      if (st.dope === "p") lvl(Math.min(0.045, st.eg / 3), car.naIon / N, "−");
    }
    // 운반자 점
    const tt = t.current;
    const bandW = c1 - 20 - bx0 - 8;
    const jig = (i: number) => (playing ? 3 * Math.sin(tt * 1.7 + (RP[i] as number)) : 0);
    if (metal) {
      for (let i = 0; i < 70; i++) {
        // 상태 밀도 ∝ √E 를 E_F까지 채움 + 페르미 꼬리
        const u = (i + 0.5) / 70;
        const E = CU_EF * Math.pow(u, 2 / 3) + kT * ((RE[i] as number) - 1.5) * (u > 0.9 ? 1 : 0);
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(bx0 + 4 + (RX[i] as number) * bandW + jig(i), Y(E), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const ne = dots(car.n);
      const np = dots(car.p);
      for (let i = 0; i < ne; i++) {
        const E = Math.min(ehi - 0.05, ec + kT * (RE[i] as number) + 0.012 * (ehi - elo));
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(bx0 + 4 + (RX[i] as number) * bandW + jig(i), Y(E), 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < np; i++) {
        const j = NDOT - 1 - i;
        const E = Math.max(elo + 0.05, ev - kT * (RE[j] as number) - 0.012 * (ehi - elo));
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx0 + 4 + (RX[j] as number) * bandW + jig(j), Y(E), 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    // 상태 밀도 g(E) · 운반자 분포 n(E) = g f
    const gx0 = c1;
    const gw = c2 - c1 - 18;
    const gE = (E: number) => (metal ? Math.sqrt(Math.max(0, E)) : E >= ec ? Math.sqrt(E - ec) : E <= ev ? Math.sqrt(ev - E) : 0);
    const gmax = metal ? Math.sqrt(ehi) : Math.sqrt(pad);
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx0, y0);
    ctx.lineTo(gx0, y1);
    ctx.stroke();
    // 채움: 금속은 g f, 반도체는 (작으니까) 확대해 그린다
    let scaleN = 1;
    let scaleP = 1;
    if (!metal) {
      let mn = 0;
      let mp = 0;
      for (let i = 0; i <= 120; i++) {
        const E = elo + ((ehi - elo) * i) / 120;
        mn = Math.max(mn, gE(E) * (E >= ec ? fermiDirac(E, ef, kT) : 0));
        mp = Math.max(mp, gE(E) * (E <= ev ? 1 - fermiDirac(E, ef, kT) : 0));
      }
      scaleN = mn > 0 ? (0.6 * gmax) / mn : 0;
      scaleP = mp > 0 ? (0.6 * gmax) / mp : 0;
    }
    const fillDist = (hole: boolean, scale: number, col: string) => {
      if (scale <= 0) return;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(gx0, Y(elo));
      for (let i = 0; i <= 240; i++) {
        const E = elo + ((ehi - elo) * i) / 240;
        const f = fermiDirac(E, ef, kT);
        const inBand = metal || (hole ? E <= ev : E >= ec);
        const v = inBand ? gE(E) * (hole ? 1 - f : f) * scale : 0;
        ctx.lineTo(gx0 + (Math.min(v, gmax * 1.05) / gmax) * gw, Y(E));
      }
      ctx.lineTo(gx0, Y(ehi));
      ctx.closePath();
      ctx.fill();
    };
    fillDist(false, scaleN, "rgba(37,99,235,0.28)");
    if (!metal) fillDist(true, scaleP, "rgba(226,115,63,0.28)");
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= 240; i++) {
      const E = elo + ((ehi - elo) * i) / 240;
      const g = gE(E);
      if (!metal && E > ev && E < ec) {
        pen = false;
        continue;
      }
      const px = gx0 + (g / gmax) * gw;
      if (pen) ctx.lineTo(px, Y(E));
      else ctx.moveTo(px, Y(E));
      pen = true;
    }
    ctx.stroke();
    mathText(ctx, "g(E)", gx0 + 8, y0 + 4, 13, INK);
    if (!metal && scaleN > 0) {
      const k = Math.round(Math.log10(scaleN));
      if (k > 0) rich(ctx, [{ t: "n" }, `(E) ×10${supNum(String(k))}`], gx0 + 4, Y(ec) - 10, 11, ACCENT);
    }
    // 페르미–디랙 f(E)
    const fx0 = c2;
    const fw = w - 16 - c2;
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx0, y0);
    ctx.lineTo(fx0, y1);
    ctx.moveTo(fx0 + fw, y0);
    ctx.lineTo(fx0 + fw, y1);
    ctx.stroke();
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(fx0 + fw / 2, y0);
    ctx.lineTo(fx0 + fw / 2, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 300; i++) {
      const E = elo + ((ehi - elo) * i) / 300;
      const px = fx0 + fermiDirac(E, ef, kT) * fw;
      if (i === 0) ctx.moveTo(px, Y(E));
      else ctx.lineTo(px, Y(E));
    }
    ctx.stroke();
    mathText(ctx, "f(E)", fx0 + fw - 2, y0 + 4, 13, ACCENT, "right");
    mathText(ctx, "0", fx0, y1 + 10, 11, MUTED, "center", false);
    mathText(ctx, "½", fx0 + fw / 2, y1 + 10, 11, MUTED, "center", false);
    mathText(ctx, "1", fx0 + fw, y1 + 10, 11, MUTED, "center", false);
    // 페르미 준위 (세 칸을 가로지름)
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(bx0, Y(ef));
    ctx.lineTo(w - 16, Y(ef));
    ctx.stroke();
    ctx.setLineDash([]);
    sub(ctx, "E", "F", 34, Y(ef) + (metal ? 0 : Math.abs(Y(ef) - Y(ec)) < 14 ? 10 : Math.abs(Y(ef) - Y(ev)) < 14 ? -10 : 0), 13, ORANGE);
    // 아래 읽기 줄
    const ly = h - foot + 8;
    if (metal) {
      rich(ctx, [{ t: "E", sub: "F" }, ` = ${fix(CU_EF, 1)} eV  ≫  `, { t: "kT" }, ` = ${fix(kT * 1000, 1)} meV`], 12, ly, 12.5, INK);
      if (notes) uiText(ctx, tr("E_F 바로 위가 비어 있어 전자가 쉽게 움직여요 (도체)", "Empty states just above E_F let electrons move (conductor)"), 12, ly + 18, 11.5, MUTED);
    } else {
      const ni = car.ni;
      rich(ctx, [{ t: "n" }, ` = ${sci(car.n)}    `, { t: "p" }, ` = ${sci(car.p)}    `, { t: "n", sub: "i" }, ` = ${sci(ni)}  cm⁻³`], 12, ly, 12.5, INK);
      rich(ctx, [{ t: "E", sub: "F" }, " − ", { t: "E", sub: "i" }, ` = ${fix(car.ef - car.ei, 3)} eV    `, { t: "E", sub: "g" }, ` = ${fix(st.eg, 2)} eV    `, { t: "kT" }, ` = ${fix(kT * 1000, 1)} meV`], 12, ly + 18, 12, MUTED);
    }
  };

  useLoop(playing, (dt) => {
    t.current += dt;
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  const MATS: [BandState["mat"], string][] = [
    ["metal", tr("금속 (구리)", "Metal (Cu)")],
    ["si", "Si"],
    ["ge", "Ge"],
    ["gaas", "GaAs"],
    ["diamond", tr("다이아몬드 (부도체)", "Diamond (insulator)")],
  ];
  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} style={{ position: "absolute", inset: 0, width: w, height: h }} />
      </div>
      <div style={bar}>
        {MATS.map(([k, name]) => (
          <Chip key={k} on={st.mat === k} onClick={() => set({ ...st, mat: k, eg: k === "metal" ? st.eg : MATERIALS[k].eg }, tr("물질", "Material"))}>
            {name}
          </Chip>
        ))}
        <Sep />
        <Chip on={st.dope === "i"} disabled={metal} onClick={() => set({ ...st, dope: "i" }, tr("도핑", "Doping"))}>
          {tr("진성", "Intrinsic")}
        </Chip>
        <Chip on={st.dope === "n"} disabled={metal} onClick={() => set({ ...st, dope: "n" }, tr("도핑", "Doping"))}>
          {tr("n형", "n-type")}
        </Chip>
        <Chip on={st.dope === "p"} disabled={metal} onClick={() => set({ ...st, dope: "p" }, tr("도핑", "Doping"))}>
          {tr("p형", "p-type")}
        </Chip>
      </div>
      <div style={sliders(w >= 560 ? 3 : 2)}>
        <Slider
          label={
            <>
              E<sub>g</sub>
            </>
          }
          name={tr("띠틈", "Band gap")}
          value={st.eg}
          min={0.1}
          max={6}
          step={0.01}
          show={metal ? "—" : `${fix(st.eg, 2)} eV`}
          onSlide={(v, done) => !metal && set({ ...st, eg: v }, done ? tr("띠틈", "Band gap") : undefined)}
        />
        <Slider label="T" name={tr("온도", "Temperature")} value={st.T} min={10} max={1000} step={5} show={`${Math.round(st.T)} K`} onSlide={(v, done) => set({ ...st, T: v }, done ? tr("온도", "Temperature") : undefined)} />
        <Slider
          label={
            <>
              N<sub>{st.dope === "p" ? "A" : "D"}</sub>
            </>
          }
          name={tr("도핑 농도", "Doping density")}
          value={st.logN}
          min={12}
          max={19}
          step={0.1}
          show={st.dope === "i" || metal ? "—" : pow10(st.logN)}
          onSlide={(v, done) => set({ ...st, logN: v }, done ? tr("도핑 농도", "Doping density") : undefined)}
        />
      </div>
    </>
  );
}

// ─────────────────────────────────────────── p–n 접합

export interface PNState {
  /** 걸어 준 전압 (V, + = 순방향) */
  bias: number;
  logNa: number;
  logNd: number;
  T: number;
}

/** 운반자 알갱이: 0 = 전자, 1 = 양공 · 위치 u ∈ [0, 1] (창 안 비율) · 단계 0 돌아다님, 1 건너는 중, 2 재결합(사라짐) */
const NP = 56;

export function PNView({ st, set, playing }: ViewProps<PNState>) {
  const notes = useNotes();
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const parts = useRef<{ u: Float64Array; ph: Uint8Array; life: Float64Array; e: Float64Array } | null>(null);
  parts.current ??= { u: new Float64Array(NP), ph: new Uint8Array(NP), life: new Float64Array(NP), e: new Float64Array(NP) };
  const si = MATERIALS.si;
  const NA = 10 ** st.logNa;
  const ND = 10 ** st.logNd;
  const J = useMemo(() => junction(si, st.T, NA, ND, st.bias), [si, st.T, NA, ND, st.bias]);
  const J0 = useMemo(() => junction(si, st.T, NA, ND, 0), [si, st.T, NA, ND]);
  const cn = useMemo(() => solveCarriers(si, st.T, si.eg, ND, 0), [si, st.T, ND]);
  const cp = useMemo(() => solveCarriers(si, st.T, si.eg, 0, NA), [si, st.T, NA]);
  /** 화면 창 반폭 (m) — 0 V 공핍층의 3.5배 */
  const half = 3.5 * J0.w;
  const I0 = 1e-12;

  const init = () => {
    const P = parts.current;
    if (!P) return;
    for (let i = 0; i < NP; i++) {
      const hole = i >= NP / 2;
      P.e[i] = hole ? 1 : 0;
      P.u[i] = hole ? Math.random() * 0.35 : 0.65 + Math.random() * 0.35;
      P.ph[i] = 0;
      P.life[i] = 0;
    }
  };
  useEffect(init, []);

  const barrier = Math.max(0.02, J.vbi - st.bias);
  const step = (dt: number) => {
    const P = parts.current;
    if (!P) return;
    const ue = 0.5 + J.xn / (2 * half); // n쪽 공핍 가장자리 (u)
    const up = 0.5 - J.xp / (2 * half);
    // 넘을 확률: 보기 좋게 kT를 키운 볼츠만 인자
    const pass = Math.exp(-barrier / 0.11);
    for (let i = 0; i < NP; i++) {
      const hole = P.e[i] === 1;
      if (P.ph[i] === 2) {
        P.life[i]! -= dt;
        if (P.life[i]! <= 0) {
          // 접점에서 새로 들어온다
          P.ph[i] = 0;
          P.u[i] = hole ? Math.random() * 0.08 : 1 - Math.random() * 0.08;
        }
        continue;
      }
      if (P.ph[i] === 1) {
        // 건너는 중: 반대쪽으로 흘러가다 재결합
        P.u[i]! += (hole ? 1 : -1) * dt * 0.18;
        P.life[i]! -= dt;
        if (P.life[i]! <= 0 || P.u[i]! < 0.02 || P.u[i]! > 0.98) {
          P.ph[i] = 2;
          P.life[i] = 0.4 + Math.random() * 0.6;
        }
        continue;
      }
      // 돌아다님 (확산)
      P.u[i]! += (Math.random() - 0.5) * dt * 1.6 + (hole ? 1 : -1) * dt * 0.05;
      if (!hole) {
        if (P.u[i]! > 1) P.u[i] = 1;
        if (P.u[i]! < ue) {
          if (Math.random() < pass * 3) {
            P.ph[i] = 1;
            P.life[i] = 1.2 + Math.random() * 1.4;
          } else P.u[i] = ue + Math.random() * 0.02;
        }
      } else {
        if (P.u[i]! < 0) P.u[i] = 0;
        if (P.u[i]! > up) {
          if (Math.random() < pass * 3) {
            P.ph[i] = 1;
            P.life[i] = 1.2 + Math.random() * 1.4;
          } else P.u[i] = up - Math.random() * 0.02;
        }
      }
    }
  };

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    const P = parts.current;
    ctx.clearRect(0, 0, w, h);
    const wide = w >= 620;
    const bandH = wide ? h - 18 : Math.round(h * 0.6);
    const x0 = 44;
    const x1 = wide ? Math.round(w * 0.6) : w - 14;
    const X = (x: number) => x0 + ((x + half) / (2 * half)) * (x1 - x0);
    const U = (u: number) => x0 + u * (x1 - x0);
    // 에너지: 전자 에너지 위쪽 (Ec_n = 0)
    const shift = barrier;
    const eg = si.eg;
    const efn = -(eg - cn.ef); // n쪽 E_Fn (Ec_n = 0 기준)
    const efp = shift - eg + cp.ef; // p쪽 E_Fp
    const etop = shift + 0.35;
    const ebot = -eg - 0.8;
    const y0 = 24;
    const y1 = bandH - 26;
    const Y = (E: number) => y1 - ((E - ebot) / (etop - ebot)) * (y1 - y0);
    const ecAt = (x: number) => shift * bandShape(x, J);
    // 공핍층
    const dl = X(-J.xp);
    const dr = X(J.xn);
    ctx.fillStyle = "rgba(37,99,235,0.06)";
    ctx.fillRect(dl, y0 - 14, dr - dl, y1 - y0 + 22);
    ctx.strokeStyle = "rgba(37,99,235,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dl, y0 - 14);
    ctx.lineTo(dl, y1 + 8);
    ctx.moveTo(dr, y0 - 14);
    ctx.lineTo(dr, y1 + 8);
    ctx.stroke();
    ctx.setLineDash([]);
    uiText(ctx, tr("p형", "p-type"), (x0 + dl) / 2, y0 - 6, 12.5, INK, "center");
    uiText(ctx, tr("n형", "n-type"), (dr + x1) / 2, y0 - 6, 12.5, INK, "center");
    if (dr - dl > 60) uiText(ctx, tr("공핍층", "Depletion"), (dl + dr) / 2, y0 - 6, 11.5, ACCENT, "center");
    // 이온 (공핍층 안 고정 전하)
    const ionRows = 3;
    for (let r = 0; r < ionRows; r++) {
      const yy = Y(-eg - 0.3) + r * 13 + 4;
      for (let x = dl + 6; x < X(0) - 3; x += 11) mathText(ctx, "−", x, yy, 12, NEG, "center", false);
      for (let x = X(0) + 6; x < dr - 3; x += 11) mathText(ctx, "+", x, yy, 12, POS, "center", false);
    }
    uiText(ctx, tr("고정 이온 (공간 전하)", "Fixed ions (space charge)"), dl - 8, Y(-eg - 0.3) + 17, 11, MUTED, "right");
    // 띠 가장자리
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (const off of [0, -eg]) {
      ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const x = -half + (2 * half * i) / 200;
        const px = X(x);
        const py = Y(ecAt(x) + off);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    sub(ctx, "E", "c", x1 + 4, Y(0), 13, INK);
    sub(ctx, "E", "v", x1 + 4, Y(-eg), 13, INK);
    // 페르미 준위 (바이어스가 있으면 둘로 갈라짐)
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, Y(efp));
    ctx.lineTo(dr, Y(efp));
    ctx.moveTo(dl, Y(efn));
    ctx.lineTo(x1, Y(efn));
    ctx.stroke();
    ctx.setLineDash([]);
    if (Math.abs(st.bias) < 0.01) sub(ctx, "E", "F", x1 + 4, Y(efn), 13, ORANGE);
    else {
      sub(ctx, "E", "Fn", x1 + 4, Y(efn), 13, ORANGE);
      sub(ctx, "E", "Fp", x0 - 4, Y(efp), 13, ORANGE, "right");
    }
    // 장벽 높이 화살표 q(V_bi − V)
    const ax = x0 + 14;
    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(ax - 6, Y(0));
    ctx.lineTo(x1, Y(0));
    ctx.stroke();
    ctx.setLineDash([]);
    if (Y(0) - Y(shift) > 18) {
      arrow(ctx, ax, Y(0), ax, Y(shift) + 1, 5);
      rich(ctx, [{ t: "q", i: true }, "(", { t: "V", sub: "bi" }, " − ", { t: "V" }, ")"], ax + 6, (Y(0) + Y(shift)) / 2, 12.5, INK);
    }
    // 운반자
    if (P) {
      for (let i = 0; i < NP; i++) {
        if (P.ph[i] === 2) continue;
        const hole = P.e[i] === 1;
        const u = P.u[i]!;
        const xm = -half + u * 2 * half;
        const jy = ((i * 37) % 9) - 4;
        const px = U(u);
        if (!hole) {
          const py = Y(ecAt(xm)) - 7 - Math.abs(jy);
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(px, py, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const py = Y(ecAt(xm) - eg) + 7 + Math.abs(jy);
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    // 아래 x 눈금 (μm)
    mathText(ctx, `W = ${fix(J.w * 1e6, 3)} μm`, (dl + dr) / 2, y1 + 18, 12, ACCENT, "center", false);

    // I–V 곡선
    const iv = wide ? { x: x1 + 40, y: 14, w: w - x1 - 52, h: Math.min(h - 28, 230) } : { x: w * 0.42, y: bandH + 4, w: w * 0.58 - 10, h: h - bandH - 10 };
    const p = plotFrame(ctx, iv.x, iv.y, iv.w, iv.h, "V", "I");
    const vmin = -1;
    const vmax = 0.8;
    const imax = shockley(0.75, I0, st.T);
    const PX = (v: number) => p.x + ((v - vmin) / (vmax - vmin)) * p.w;
    const PY = (i: number) => p.y + p.h * 0.9 - (i / imax) * p.h * 0.9;
    ctx.strokeStyle = GRID;
    ctx.beginPath();
    ctx.moveTo(PX(0), p.y);
    ctx.lineTo(PX(0), p.y + p.h);
    ctx.moveTo(p.x, PY(0));
    ctx.lineTo(p.x + p.w, PY(0));
    ctx.stroke();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    let first = true;
    for (let k = 0; k <= 160; k++) {
      const v = vmin + ((vmax - vmin) * k) / 160;
      const i = shockley(v, I0, st.T);
      if (i > imax * 1.05) break;
      if (first) ctx.moveTo(PX(v), PY(i));
      else ctx.lineTo(PX(v), PY(i));
      first = false;
    }
    ctx.stroke();
    const vb = Math.max(vmin, Math.min(vmax, st.bias));
    const ib = shockley(st.bias, I0, st.T);
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(PX(vb), PY(Math.min(imax * 1.05, ib)), 5, 0, Math.PI * 2);
    ctx.fill();
    mathText(ctx, "0", PX(0) - 4, p.y + p.h + 12, 11, MUTED, "center", false);
    rich(ctx, [{ t: "I" }, " = ", { t: "I", sub: "0" }, "(", { t: "e", sup: "qV/kT", i: true }, " − 1)"], p.x + 8, p.y + 10, 12, INK);
    // 읽기 줄
    const ry = wide ? iv.y + iv.h + 18 : bandH + 14;
    const rx = wide ? iv.x : 12;
    const lines = [
      "",
      "",
      st.bias > 0.05 ? tr("순방향: 장벽이 낮아져 확산 전류가 흐른다", "Forward: lower barrier, diffusion current flows") : st.bias < -0.05 ? tr("역방향: 장벽이 높아지고 공핍층이 넓어진다", "Reverse: higher barrier, wider depletion region") : tr("평형: 확산과 표류가 맞선다", "Equilibrium: diffusion balances drift"),
    ];
    if (wide || ry < h - 30) {
      rich(ctx, [{ t: "V", sub: "bi" }, ` = ${fix(J.vbi, 3)} V    `, { t: "V" }, ` = ${fix(st.bias, 2)} V`], rx, ry, 12.5, INK);
      rich(ctx, [{ t: "I" }, ` = ${sci(ib)} A    `, { t: "W" }, ` = ${fix(J.w * 1e6, 3)} μm`], rx, ry + 18, 12.5, INK);
      if (wide && notes) {
        uiText(ctx, lines[2] as string, rx, ry + 38, 11.5, MUTED);
      }
    }
    if (!wide && notes) uiText(ctx, lines[2] as string, 12, h - 10, 11.5, MUTED);
  };

  useLoop(playing, (dt) => {
    step(dt);
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} style={{ position: "absolute", inset: 0, width: w, height: h }} />
      </div>
      <div style={bar}>
        <Chip on={Math.abs(st.bias) < 0.01} onClick={() => set({ ...st, bias: 0 }, tr("전압", "Bias"))}>
          {tr("평형 0 V", "Equilibrium 0 V")}
        </Chip>
        <Chip on={Math.abs(st.bias - 0.6) < 0.01} onClick={() => set({ ...st, bias: 0.6 }, tr("전압", "Bias"))}>
          {tr("순방향 +0.6 V", "Forward +0.6 V")}
        </Chip>
        <Chip on={Math.abs(st.bias + 3) < 0.01} onClick={() => set({ ...st, bias: -3 }, tr("전압", "Bias"))}>
          {tr("역방향 −3 V", "Reverse −3 V")}
        </Chip>
        {notes && <span style={{ fontSize: 12, color: MUTED }}>Si · {tr("계단 접합", "abrupt junction")}</span>}
      </div>
      <div style={sliders(2)}>
        <Slider label="V" name={tr("전압", "Bias voltage")} value={st.bias} min={-5} max={0.7} step={0.01} show={`${fix(st.bias, 2)} V`} onSlide={(v, done) => set({ ...st, bias: v }, done ? tr("전압", "Bias") : undefined)} />
        <Slider label="T" name={tr("온도", "Temperature")} value={st.T} min={200} max={500} step={5} show={`${Math.round(st.T)} K`} onSlide={(v, done) => set({ ...st, T: v }, done ? tr("온도", "Temperature") : undefined)} />
        <Slider
          label={
            <>
              N<sub>A</sub>
            </>
          }
          name={tr("억셉터 농도 (p쪽)", "Acceptor density (p side)")}
          value={st.logNa}
          min={14}
          max={18}
          step={0.1}
          show={pow10(st.logNa)}
          onSlide={(v, done) => set({ ...st, logNa: v }, done ? tr("도핑 농도", "Doping density") : undefined)}
        />
        <Slider
          label={
            <>
              N<sub>D</sub>
            </>
          }
          name={tr("도너 농도 (n쪽)", "Donor density (n side)")}
          value={st.logNd}
          min={14}
          max={18}
          step={0.1}
          show={pow10(st.logNd)}
          onSlide={(v, done) => set({ ...st, logNd: v }, done ? tr("도핑 농도", "Doping density") : undefined)}
        />
      </div>
    </>
  );
}

// ─────────────────────────────────────────── 브래그 회절

export interface BraggState {
  /** 스치는 각 (도) */
  theta: number;
  /** 면 간격 (Å) */
  d: number;
  /** X선 파장 (Å) */
  lam: number;
  /** 반사하는 면 수 */
  N: number;
}

export function BraggView({ st, set, playing, interactive }: ViewProps<BraggState>) {
  const notes = useNotes();
  const wrap = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrap);
  const cv = useRef<HTMLCanvasElement>(null);
  const t = useRef(0);
  const drag = useRef(false);
  const cur = useRef(st);
  cur.current = st;
  const split = Math.round(w * 0.58);
  const peaks = useMemo(() => braggAngles(st.d, st.lam), [st.d, st.lam]);

  const draw = () => {
    const ctx = fitCanvas(cv.current, w, h);
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    const th = (st.theta * Math.PI) / 180;
    const cw = split;
    // 1 Å 의 화면 길이
    const sc = Math.min((h * 0.55) / (2.4 * 4), cw / 20);
    const D = st.d * sc;
    const lamPx = st.lam * sc;
    const py0 = Math.round(h * 0.56);
    const cx = cw / 2;
    // 결정 (면 + 원자)
    ctx.fillStyle = "#F7F8FA";
    ctx.fillRect(0, py0 - D * 0.5, cw, h);
    for (let r = 0; py0 + r * D < h + D; r++) {
      const yy = py0 + r * D;
      ctx.strokeStyle = r < 2 ? "#9AA3B0" : GRID;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(cw, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = r < 2 ? INK : "#9AA3B0";
      for (let x = cx - Math.floor(cx / D) * D; x < cw; x += D) {
        ctx.beginPath();
        ctx.arc(x, yy, Math.max(2.2, Math.min(4.5, D * 0.16)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 두 광선: 1번 면 (cx, py0), 2번 면 (cx, py0 + D)
    const ci = Math.cos(th);
    const si = Math.sin(th);
    const Lin = Math.min(cx - 10, (py0 - 20) / Math.max(0.15, si)) * 0.95;
    const amp = Math.max(2.5, Math.min(5, D * 0.16));
    const ph = playing ? -t.current * 5 : 0;
    const wave = (sx: number, sy: number, dx: number, dy: number, len: number, s0: number, col: string) => {
      // 광선을 따라 사인파 (s0 = 시작점까지 이미 지난 경로)
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const nx = -dy;
      const ny = dx;
      for (let s = 0; s <= len; s += 1.5) {
        const a = amp * Math.sin((2 * Math.PI * (s0 + s)) / lamPx + ph);
        const px = sx + dx * s + nx * a;
        const pyy = sy + dy * s + ny * a;
        if (s === 0) ctx.moveTo(px, pyy);
        else ctx.lineTo(px, pyy);
      }
      ctx.stroke();
      ctx.strokeStyle = "rgba(26,26,26,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx * len, sy + dy * len);
      ctx.stroke();
    };
    const extra = D * si; // d sinθ
    const Lout = Lin;
    // 들어오는 파면이 같도록: 2번 광선은 extra 만큼 더 길게 시작
    wave(cx - ci * Lin, py0 - si * Lin, ci, si, Lin, 0, ACCENT);
    wave(cx - ci * (Lin + extra), py0 + D - si * (Lin + extra), ci, si, Lin + extra, 0, NEG);
    wave(cx, py0, ci, -si, Lout, Lin, ACCENT);
    wave(cx, py0 + D, ci, -si, Lout + extra, Lin + extra, NEG);
    // 경로 차 2d sinθ (주황 굵은 선) — 발에서 2번 면까지, 2번 면에서 나가는 파면까지
    // 1번 점에서 2번 들어오는 광선에 내린 수선의 발
    const ax = cx - ci * extra;
    const ay = py0 + D - si * extra;
    const bxp = cx + ci * extra;
    const byp = py0 + D - si * extra;
    ctx.strokeStyle = MUTED;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(cx, py0);
    ctx.lineTo(ax, ay);
    ctx.moveTo(cx, py0);
    ctx.lineTo(bxp, byp);
    ctx.moveTo(cx, py0);
    ctx.lineTo(cx, py0 + D);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(cx, py0 + D);
    ctx.lineTo(bxp, byp);
    ctx.stroke();
    ctx.lineCap = "butt";
    mathText(ctx, "d", cx + 5, py0 + D / 2, 13);
    // θ 호
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, py0, 26, Math.PI, Math.PI + th);
    ctx.stroke();
    mathText(ctx, "θ", cx - 36, py0 - 8, 13);
    ctx.beginPath();
    ctx.arc(cx, py0, 26, -th, 0);
    ctx.stroke();
    mathText(ctx, "θ", cx + 30, py0 - 8, 13);
    // 판정
    const m = (2 * st.d * si) / st.lam;
    const near = Math.abs(m - Math.round(m)) < 0.04 && Math.round(m) >= 1;
    box(ctx, 8, 8, Math.min(cw - 16, 232), near || notes ? 52 : 32);
    mathText(ctx, `2d sinθ = ${fix(2 * st.d * si, 3)} Å = ${fix(m, 2)} λ`, 18, 24, 13, INK);
    if (near || notes) uiText(ctx, near ? tr(`보강 간섭 (n = ${Math.round(m)}) — 강한 반사!`, `Constructive (n = ${Math.round(m)}) — strong reflection!`) : tr("위상이 어긋나 반사가 약하다", "Out of phase — weak reflection"), 18, 44, 12, near ? OK : MUTED);

    // 세기 그래프
    const gx = split + 12;
    const pf = plotFrame(ctx, gx, 10, w - gx - 10, Math.min(h - 20, Math.max(160, h * 0.7)), "θ", "I");
    const PX = (deg: number) => pf.x + (deg / 90) * pf.w;
    const PY = (I: number) => pf.y + pf.h - I * pf.h * 0.9;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const n = Math.max(200, Math.round(pf.w * 3));
    for (let k = 0; k <= n; k++) {
      // θ → 0 은 스치기만 하는 자명한 경우라 2°부터
      const deg = 2 + (88 * k) / n;
      const I = braggIntensity(deg, st.d, st.lam, st.N);
      if (k === 0) ctx.moveTo(PX(deg), PY(I));
      else ctx.lineTo(PX(deg), PY(I));
    }
    ctx.stroke();
    for (let k = 0; k < peaks.length; k++) {
      const a = peaks[k] as number;
      rich(ctx, [{ t: "n" }, ` = ${k + 1}`], PX(a), PY(1) - 9, 11, MUTED, "center");
    }
    for (const a of [0, 30, 60]) mathText(ctx, `${a}°`, PX(a), pf.y + pf.h + 12, 11, MUTED, "center", false);
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(PX(st.theta), pf.y);
    ctx.lineTo(PX(st.theta), pf.y + pf.h);
    ctx.stroke();
    ctx.fillStyle = ORANGE;
    ctx.beginPath();
    ctx.arc(PX(st.theta), PY(braggIntensity(st.theta, st.d, st.lam, st.N)), 4.5, 0, Math.PI * 2);
    ctx.fill();
    const ty = pf.y + pf.h + 30;
    if (ty < h - 8) {
      mathText(ctx, "2d sinθ = nλ", gx + 4, ty, 13, INK);
      if (ty + 18 < h - 4)
        uiText(
          ctx,
          `${tr("피크", "Peaks")}: ${peaks
            .slice(0, 4)
            .map((a) => `${fix(a, 1)}°`)
            .join(", ")}`,
          gx + 4,
          ty + 18,
          11.5,
          MUTED,
        );
    }
  };

  useLoop(playing, (dt) => {
    t.current += dt;
    draw();
  });
  useEffect(() => {
    if (!playing) draw();
  });

  // 그래프를 끌어 θ 고르기
  const pickTheta = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    const gx = split + 12 + 30;
    const gw = w - split - 22 - 42;
    const deg = Math.max(1, Math.min(89, ((p.x - gx) / gw) * 90));
    set({ ...cur.current, theta: Math.round(deg * 10) / 10 });
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive || local(e).x < split + 12) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = true;
    pickTheta(e);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (drag.current) pickTheta(e);
  };
  const up = () => {
    if (!drag.current) return;
    drag.current = false;
    set(cur.current, tr("입사각", "Glancing angle"));
  };
  const snap = () => {
    if (!peaks.length) return;
    let best = peaks[0] as number;
    for (const a of peaks) if (Math.abs(a - st.theta) < Math.abs(best - st.theta)) best = a;
    set({ ...st, theta: Math.round(best * 100) / 100 }, tr("브래그 각", "Bragg angle"));
  };

  return (
    <>
      <div ref={wrap} style={stage}>
        <canvas ref={cv} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ position: "absolute", inset: 0, width: w, height: h, touchAction: "none", pointerEvents: interactive ? "auto" : "none" }} />
      </div>
      <div style={bar}>
        <Chip on={Math.abs(st.lam - 1.54) < 0.005} onClick={() => set({ ...st, lam: 1.54 }, tr("X선 종류", "X-ray line"))}>
          Cu Kα 1.54 Å
        </Chip>
        <Chip on={Math.abs(st.lam - 0.71) < 0.005} onClick={() => set({ ...st, lam: 0.71 }, tr("X선 종류", "X-ray line"))}>
          Mo Kα 0.71 Å
        </Chip>
        <Sep />
        <Chip on={Math.abs(st.d - 2.82) < 0.005} onClick={() => set({ ...st, d: 2.82 }, tr("결정", "Crystal"))}>
          NaCl (200)
        </Chip>
        <Chip on={Math.abs(st.d - 3.14) < 0.005} onClick={() => set({ ...st, d: 3.14 }, tr("결정", "Crystal"))}>
          Si (111)
        </Chip>
        <Sep />
        <Chip on={false} disabled={!peaks.length} onClick={snap}>
          {tr("브래그 각에 맞추기", "Snap to Bragg angle")}
        </Chip>
      </div>
      <div style={sliders(w >= 560 ? 4 : 2)}>
        <Slider label="θ" name={tr("입사각", "Glancing angle")} value={st.theta} min={1} max={89} step={0.1} show={`${fix(st.theta, 1)}°`} onSlide={(v, done) => set({ ...st, theta: v }, done ? tr("입사각", "Glancing angle") : undefined)} />
        <Slider label="d" name={tr("면 간격", "Plane spacing")} value={st.d} min={1} max={4} step={0.01} show={`${fix(st.d, 2)} Å`} onSlide={(v, done) => set({ ...st, d: v }, done ? tr("면 간격", "Plane spacing") : undefined)} />
        <Slider label="λ" name={tr("X선 파장", "X-ray wavelength")} value={st.lam} min={0.5} max={3} step={0.01} show={`${fix(st.lam, 2)} Å`} onSlide={(v, done) => set({ ...st, lam: v }, done ? tr("파장", "Wavelength") : undefined)} />
        <Slider label="N" name={tr("면 수", "Number of planes")} value={st.N} min={2} max={30} step={1} show={`${st.N}`} onSlide={(v, done) => set({ ...st, N: v }, done ? tr("면 수", "Number of planes") : undefined)} />
      </div>
    </>
  );
}

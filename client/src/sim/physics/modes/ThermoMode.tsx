import { Pause, Play, RotateCcw } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode } from "react";
import { tr } from "../../../i18n";
import { GasBox, kTm, mb2d } from "../engines/gas";
import { cycle, exchange, HeatRod, lnOmega, ROD_MATS, rng, shareTable, steamDome, type Cycle, type EngineKey, type RodMat, type Step, type TState } from "../engines/thermo";
import type { ModeProps } from "../modeTypes";
import { Note, useNotes } from "../../notes";
import { C, fitCanvas, fmt, localPoint, Pick, Pill, Range, Row, Seg, SERIF, Tex, Toggle, useElementSize, useLoop } from "../ui";

/**
 * 열역학 — 세 갈래:
 *   열기관: 카르노·스털링·오토·디젤·브레이턴·랭킨. P–V(알짜 일 칠하기)·T–S 그림, 움직이는 상태 점, 피스톤 그림, 과정 표(Q·W·ΔU·ΔS), 효율 vs 카르노 한계
 *   기체 상자: 단단한 원판 수백 개 + 피스톤(끌기) + 열욕. 맥스웰-볼츠만 분포, 잰 압력 vs PA = NkT, U·H·S
 *   통계역학: 아인슈타인 고체 둘 — 무작위로 에너지를 주고받으면 Ω_AΩ_B가 가장 큰 쪽(엔트로피 최대)으로, 볼츠만 분포
 *   열전도: 옆면을 막은 막대 (구리·알루미늄·스테인리스·유리·나무) — 한쪽 끝을 데우면 T(x)가 직선(정상 상태)으로, 열 흐름 kAΔT/L
 */

type Sub = "engine" | "gas" | "stat" | "heat";

interface Opts {
  sub: Sub;
  engine: EngineKey;
  Th: number;
  Tc: number;
  r: number;
  gamma: number;
  n: number;
  regen: boolean;
  gasN: number;
  Tbath: number;
  bathOn: boolean;
  NA: number;
  NB: number;
  q: number;
  /** 열전도 막대: 재료 · 길이 (m) · 뜨거운 끝 · 차가운 끝 (°C) · 오른쪽 끝 */
  rodMat: RodMat;
  rodL: number;
  rodTh: number;
  rodTc: number;
  rodEnd: "cold" | "ins";
}

const DEF: Opts = { sub: "engine", engine: "carnot", Th: 800, Tc: 300, r: 3, gamma: 1.4, n: 1, regen: true, gasN: 300, Tbath: 300, bathOn: true, NA: 100, NB: 200, q: 300, rodMat: "copper", rodL: 0.3, rodTh: 100, rodTc: 20, rodEnd: "cold" };

/** 기관마다 알맞은 처음 값 */
const ENGINE_DEF: Record<EngineKey, Partial<Opts>> = {
  carnot: { Th: 800, Tc: 300, r: 3 },
  stirling: { Th: 800, Tc: 300, r: 3 },
  otto: { Th: 2000, Tc: 300, r: 8 },
  diesel: { Th: 2200, Tc: 300, r: 18 },
  brayton: { Th: 1400, Tc: 300, r: 10 },
  rankine: { Th: 573, Tc: 313 },
};

const ENGINES: Array<{ key: EngineKey; ko: string; en: string }> = [
  { key: "carnot", ko: "카르노 기관", en: "Carnot engine" },
  { key: "stirling", ko: "스털링 기관", en: "Stirling engine" },
  { key: "otto", ko: "오토 기관 (가솔린)", en: "Otto cycle (gasoline)" },
  { key: "diesel", ko: "디젤 기관", en: "Diesel cycle" },
  { key: "brayton", ko: "브레이턴 (가스 터빈)", en: "Brayton (gas turbine)" },
  { key: "rankine", ko: "랭킨 (증기 터빈, 간이)", en: "Rankine (steam, simplified)" },
];

export default function ThermoMode(props: ModeProps): ReactElement {
  const { width, height, saved, save } = props;
  const [o, setO] = useState<Opts>(() => ({ ...DEF, ...((saved ?? {}) as Partial<Opts>) }));
  const oRef = useRef(o);
  oRef.current = o;
  const set = (patch: Partial<Opts>, done: boolean, label: string) => {
    const next = { ...oRef.current, ...patch };
    oRef.current = next;
    setO(next);
    if (done) save(next, label);
  };
  return (
    <div style={{ width, height, display: "flex", flexDirection: "column" }}>
      <Row style={{ padding: "6px 8px 4px" }}>
        <Seg
          value={o.sub}
          options={[
            { key: "engine", label: tr("열기관", "Heat engines") },
            { key: "gas", label: tr("기체 상자", "Gas in a box") },
            { key: "stat", label: tr("통계역학", "Statistical mechanics") },
            { key: "heat", label: tr("열전도", "Heat conduction") },
          ]}
          onChange={(k) => set({ sub: k }, true, tr("열역학 보기", "Thermo view"))}
        />
        {o.sub === "engine" && <Pick name={tr("기관", "Engine")} value={o.engine} options={ENGINES.map((e) => ({ key: e.key, label: tr(e.ko, e.en) }))} onChange={(k) => set({ engine: k, ...ENGINE_DEF[k] }, true, tr("기관 바꾸기", "Switch engine"))} />}
        {o.sub === "heat" && <Pick<RodMat> name={tr("재료", "Material")} value={o.rodMat} options={(Object.keys(ROD_MATS) as RodMat[]).map((k) => ({ key: k, label: tr(ROD_MATS[k].ko, ROD_MATS[k].en) }))} onChange={(k) => set({ rodMat: k }, true, tr("재료 바꾸기", "Change material"))} />}
      </Row>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        {o.sub === "engine" && <Engines o={o} set={set} width={width} />}
        {o.sub === "gas" && <GasView o={o} set={set} width={width} interactive={props.interactive} />}
        {o.sub === "stat" && <StatView o={o} set={set} width={width} height={height - 90} />}
        {o.sub === "heat" && <HeatView o={o} set={set} width={width} />}
      </div>
    </div>
  );
}

type SetFn = (patch: Partial<Opts>, done: boolean, label: string) => void;

// ─────────────────────────────────────────────────────────── 열기관

const KIND_NAME: Record<string, [string, string]> = {
  isothermal: ["등온", "Isothermal"],
  adiabatic: ["단열", "Adiabatic"],
  isochoric: ["등적", "Isochoric"],
  isobaric: ["등압", "Isobaric"],
  pump: ["펌프 (단열 압축)", "Pump (adiabatic)"],
  boiler: ["보일러 (등압 가열)", "Boiler (isobaric)"],
  turbine: ["터빈 (단열 팽창)", "Turbine (adiabatic)"],
  condenser: ["응축기 (등압 냉각)", "Condenser (isobaric)"],
};

const procColor = (s: Step) => (s.internal ? C.orange : s.Q > 1e-9 * Math.max(1, Math.abs(s.W)) && Math.abs(s.Q) > 1e-6 ? C.red : s.Q < -1e-6 ? C.accent : C.ink);

function Engines({ o, set, width }: { o: Opts; set: SetFn; width: number }) {
  const c = useMemo(() => cycle(o.engine, { Th: o.Th, Tc: o.Tc, r: o.r, gamma: o.gamma, n: o.n, regen: o.regen }), [o.engine, o.Th, o.Tc, o.r, o.gamma, o.n, o.regen]);
  const [phase, setPhase] = useState(0);
  const [playing, setPlaying] = useState(true);
  useLoop(playing, (dt) => setPhase((p) => (p + dt * 0.75) % c.steps.length));
  const ph = Number.isFinite(phase) && phase >= 0 ? phase % c.steps.length : 0;
  const si = Math.min(c.steps.length - 1, Math.floor(ph));
  const step = c.steps[si]!;
  const k = ph - si;
  const pt = step.path[Math.min(step.path.length - 1, Math.round(k * (step.path.length - 1)))]!;
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(stageRef);
  const steam = c.steam;
  const w = size.w || width;
  const hd = Math.max(150, Math.min(440, (size.h || 300) - (w < 560 ? 340 : 214)));
  const cylW = Math.min(130, w * 0.2);
  const plotW = (w - cylW - 24) / 2;
  const isRankine = o.engine === "rankine";
  const rLabel = o.engine === "carnot" || o.engine === "stirling" ? ["부피비 V₂/V₁", "Volume ratio V₂/V₁"] : o.engine === "brayton" ? ["압력비 r_p", "Pressure ratio r_p"] : ["압축비 r", "Compression ratio r"];
  const unitE = steam ? "kJ/kg" : "J";
  const unitS = steam ? "kJ/(kg·K)" : "J/K";
  const e = (v: number) => fmt(steam ? v / 1000 : v, Math.abs(steam ? v / 1000 : v) < 10 ? 2 : Math.abs(steam ? v / 1000 : v) < 1000 ? 1 : 0);
  const sv = (v: number) => fmt(steam ? v / 1000 : v, 3);
  const name = (s: Step) => tr(...(KIND_NAME[s.role ?? s.kind] ?? ["", ""]));
  const sum = (f: (s: Step) => number) => c.steps.reduce((a, s) => a + f(s), 0);

  return (
    <div ref={stageRef} style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", padding: "6px 8px", gap: 6, boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8, height: hd, flex: "none" }}>
        {isRankine ? <RankineLoop w={cylW} h={hd} role={step.role} /> : <Cylinder w={cylW} h={hd} c={c} step={step} pt={pt} />}
        <Diagram w={plotW} h={hd} c={c} xk="V" yk="P" pt={pt} logX={steam} title={tr("P–V 그림", "P–V diagram")} si={si} />
        <Diagram w={plotW} h={hd} c={c} xk="S" yk="T" pt={pt} title={tr("T–S 그림", "T–S diagram")} si={si} />
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap", flex: 1, minHeight: 0, overflow: "hidden" }}>
        <table style={{ borderCollapse: "collapse", fontSize: 12, fontVariantNumeric: "tabular-nums", flex: "1 1 360px" }}>
          <thead>
            <tr style={{ color: C.muted, textAlign: "right" }}>
              <th style={{ textAlign: "left", fontWeight: 500, padding: "1px 4px" }}>{tr("과정", "Process")}</th>
              <th style={{ fontWeight: 500, padding: "1px 4px", fontFamily: SERIF }}>
                <i>Q</i>
              </th>
              <th style={{ fontWeight: 500, padding: "1px 4px", fontFamily: SERIF }}>
                <i>W</i>
              </th>
              <th style={{ fontWeight: 500, padding: "1px 4px", fontFamily: SERIF }}>{steam ? <>Δ<i>H</i></> : <>Δ<i>U</i></>}</th>
              <th style={{ fontWeight: 500, padding: "1px 4px", fontFamily: SERIF }}>
                Δ<i>S</i>
              </th>
            </tr>
          </thead>
          <tbody>
            {c.steps.map((s, i) => (
              <tr key={i} style={{ background: i === si ? "rgba(226,115,63,0.09)" : undefined, textAlign: "right", fontFamily: SERIF }}>
                <td style={{ textAlign: "left", padding: "1px 4px", fontFamily: "inherit", whiteSpace: "nowrap" }}>
                  <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: procColor(s), marginRight: 5 }} />
                  <span style={{ fontFamily: SERIF }}>
                    {i + 1}→{((i + 1) % c.steps.length) + 1}
                  </span>{" "}
                  <span style={{ fontFamily: "var(--sl-font-ui, sans-serif)" }}>{name(s)}</span>
                  {s.internal && <span style={{ color: C.orange, fontSize: 11 }}> · {tr("재생기", "regenerator")}</span>}
                </td>
                <td style={{ padding: "1px 4px", color: s.Q > 1e-6 ? C.red : s.Q < -1e-6 ? C.accent : C.ink }}>{e(s.Q)}</td>
                <td style={{ padding: "1px 4px" }}>{e(s.W)}</td>
                <td style={{ padding: "1px 4px" }}>{e(s.dU)}</td>
                <td style={{ padding: "1px 4px" }}>{sv(s.dS)}</td>
              </tr>
            ))}
            <tr style={{ borderTop: `1px solid ${C.line}`, textAlign: "right", fontFamily: SERIF, fontWeight: 600 }}>
              <td style={{ textAlign: "left", padding: "2px 4px", fontFamily: "var(--sl-font-ui, sans-serif)" }}>
                Σ <span style={{ fontWeight: 400, color: C.muted, fontSize: 11 }}>({unitE}, {unitS})</span>
              </td>
              <td style={{ padding: "2px 4px" }}>{e(sum((s) => s.Q))}</td>
              <td style={{ padding: "2px 4px" }}>{e(sum((s) => s.W))}</td>
              <td style={{ padding: "2px 4px" }}>{e(Math.abs(sum((s) => s.dU)) < 1e-6 ? 0 : sum((s) => s.dU))}</td>
              <td style={{ padding: "2px 4px" }}>{sv(Math.abs(sum((s) => s.dS)) < 1e-6 ? 0 : sum((s) => s.dS))}</td>
            </tr>
          </tbody>
        </table>
        <div style={{ flex: "1 1 200px", minWidth: 190, fontSize: 12 }}>
          <EtaBar label={tr("효율", "Efficiency")} sym="η" v={c.eta} color={C.accent} />
          <EtaBar label={tr("카르노 한계", "Carnot limit")} sym="η_C" v={c.carnot} color={C.muted} />
          <div style={{ marginTop: 4, color: C.ink }}>
            <Tex tex={`\\eta=W_{\\text{net}}/Q_{\\text{in}}=${e(c.W)}/${e(c.Qin)}`} size={12} />
          </div>
          {c.warn && (
            <div style={{ marginTop: 3, color: C.orange, fontSize: 11.5 }}>
              {c.warn === "thLow" ? tr("T_H를 압축 끝 온도까지 올렸어요", "T_H raised to the end-of-compression temperature") : isRankine ? tr("보일러 100~350 °C · 응축기 20~80 °C로 맞춤", "Clamped to 100–350 °C boiler · 20–80 °C condenser") : tr("차단비를 압축비 아래로 맞춤", "Cut-off ratio kept below the compression ratio")}
            </div>
          )}
          {isRankine && <Note style={{ textAlign: "left", margin: "3px 0 0" }}>{tr("물 1 kg 기준 · 포화 증기 (간이 모형)", "Per 1 kg of water · saturated steam (simplified)")}</Note>}
        </div>
      </div>
      <Row style={{ flex: "none" }}>
        <Pill title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} on={playing} onClick={() => setPlaying(!playing)} style={{ minWidth: 36 }}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Range label={<>T<sub>H</sub></>} name={tr("고온 열원 온도", "Hot reservoir temperature")} value={o.Th} min={isRankine ? 373 : 320} max={isRankine ? 623 : 2600} step={1} show={`${Math.round(o.Th)} K`} width={170} onChange={(v, d) => set({ Th: Math.max(v, o.Tc + 5) }, d, tr("고온 열원", "Hot reservoir"))} />
        <Range label={<>T<sub>C</sub></>} name={tr("저온 열원 온도", "Cold reservoir temperature")} value={o.Tc} min={isRankine ? 293 : 100} max={isRankine ? 353 : 700} step={1} show={`${Math.round(o.Tc)} K`} width={160} onChange={(v, d) => set({ Tc: Math.min(v, o.Th - 5) }, d, tr("저온 열원", "Cold reservoir"))} />
        {!isRankine && <Range label="r" name={tr(...(rLabel as [string, string]))} value={o.r} min={1.2} max={o.engine === "diesel" ? 25 : 16} step={0.1} show={fmt(o.r, 1)} width={140} onChange={(v, d) => set({ r: v }, d, tr(...(rLabel as [string, string])))} />}
        {!isRankine && <Range label="γ" name={tr("비열비 γ = Cp/Cv", "Heat capacity ratio γ = Cp/Cv")} value={o.gamma} min={1.1} max={1.67} step={0.01} show={fmt(o.gamma, 2)} width={130} onChange={(v, d) => set({ gamma: v }, d, tr("비열비", "Heat capacity ratio"))} />}
        {!isRankine && <Range label="n" name={tr("몰수", "Amount (mol)")} value={o.n} min={0.1} max={5} step={0.1} show={`${fmt(o.n, 1)} mol`} width={140} onChange={(v, d) => set({ n: v }, d, tr("몰수", "Amount"))} />}
        {o.engine === "stirling" && (
          <Toggle on={o.regen} onChange={(v) => set({ regen: v }, true, tr("재생기", "Regenerator"))}>
            {tr("재생기", "Regenerator")}
          </Toggle>
        )}
      </Row>
    </div>
  );
}

function EtaBar({ label, sym, v, color }: { label: string; sym: string; v: number; color: string }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "auto 1fr 46px", alignItems: "center", gap: 6, marginBottom: 3 }}>
      <span style={{ whiteSpace: "nowrap" }}>
        {label} <i style={{ fontFamily: SERIF }}>{sym.replace("_C", "")}</i>
        {sym.endsWith("_C") && <sub style={{ fontFamily: SERIF }}>C</sub>}
      </span>
      <span style={{ height: 8, background: C.grid, borderRadius: 4, position: "relative" }}>
        <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(0, Math.min(1, v)) * 100}%`, background: color, borderRadius: 4 }} />
      </span>
      <b style={{ fontFamily: SERIF, textAlign: "right" }}>{fmt(v * 100, 1)}%</b>
    </div>
  );
}

/** 보기 좋은 눈금 */
function ticks(a: number, b: number, n = 4): number[] {
  const span = b - a;
  if (!(span > 0)) return [a];
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out: number[] = [];
  for (let t = Math.ceil(a / step) * step; t <= b + 1e-9 * span; t += step) out.push(t);
  return out;
}

function Diagram({ w, h, c, xk, yk, pt, logX, title, si }: { w: number; h: number; c: Cycle; xk: keyof TState; yk: keyof TState; pt: TState; logX?: boolean; title: string; si: number }) {
  const steam = c.steam;
  const pad = { l: 40, r: 10, t: 32, b: 26 };
  // 축 값 변환 (단위)
  const conv = (k: keyof TState, v: number) => (k === "P" ? v / 1000 : k === "V" ? (steam ? v : v * 1000) : k === "S" ? (steam ? v / 1000 : v) : v);
  const fx = (v: number) => (logX ? Math.log10(conv(xk, v)) : conv(xk, v));
  const fy = (v: number) => conv(yk, v);
  const pts = c.steps.flatMap((s) => s.path);
  const dome = steam ? steamDome() : null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, fx(p[xk]));
    x1 = Math.max(x1, fx(p[xk]));
    y0 = Math.min(y0, fy(p[yk]));
    y1 = Math.max(y1, fy(p[yk]));
  }
  if (dome && xk === "S") {
    x0 = Math.min(x0, 0);
    x1 = Math.max(x1, 8.8);
  }
  if (yk === "T" || (yk === "P" && !steam)) y0 = Math.min(y0, 0);
  const dx = (x1 - x0 || 1) * 0.06;
  const dy = (y1 - y0 || 1) * 0.08;
  x0 -= dx;
  x1 += dx;
  y1 += dy;
  if (y0 !== 0) y0 -= dy;
  const X = (v: number) => pad.l + ((fx(v) - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Xr = (lv: number) => pad.l + ((lv - x0) / (x1 - x0)) * (w - pad.l - pad.r);
  const Y = (v: number) => h - pad.b - ((fy(v) - y0) / (y1 - y0)) * (h - pad.t - pad.b);
  const Yr = (lv: number) => h - pad.b - ((lv - y0) / (y1 - y0)) * (h - pad.t - pad.b);
  const line = (ps: TState[]) => ps.map((p, i) => `${i ? "L" : "M"}${X(p[xk]).toFixed(1)},${Y(p[yk]).toFixed(1)}`).join("");
  const area = c.steps.map((s) => line(s.path).replace(/^M/, "L")).join("").replace(/^L/, "M") + "Z";
  const xt = logX ? ticks(Math.ceil(x0), Math.floor(x1), 4).filter((t) => Number.isInteger(t)) : ticks(x0, x1);
  const yt = ticks(y0, y1);
  const lab: Record<string, [string, string]> = { P: ["P", steam ? "kPa" : "kPa"], V: [steam ? "v" : "V", steam ? "m³/kg" : "L"], T: ["T", "K"], S: [steam ? "s" : "S", steam ? "kJ/kg·K" : "J/K"] };
  const tf = (t: number) => (Math.abs(t) >= 1000 ? `${Math.round(t / 1000)}k` : Math.abs(t) < 1 && t !== 0 ? t.toFixed(Math.abs(t) < 0.1 ? 2 : 1) : String(Math.round(t * 10) / 10));
  const clip = `clip-${xk}${yk}-${c.engine}`;
  return (
    <svg width={w} height={h} style={{ display: "block", flex: "none", overflow: "visible" }}>
      <defs>
        <clipPath id={clip}>
          <rect x={pad.l} y={pad.t - 6} width={w - pad.l - pad.r + 4} height={h - pad.b - pad.t + 6} />
        </clipPath>
      </defs>
      <text x={pad.l} y={12} fontSize={11.5} fill={C.ink} fontWeight={600}>
        {title}
      </text>
      {/* 눈금 */}
      {xt.map((t) => (
        <g key={`x${t}`}>
          <line x1={Xr(t)} x2={Xr(t)} y1={pad.t} y2={h - pad.b} stroke={C.grid} />
          <text x={Xr(t)} y={h - pad.b + 12} fontSize={10} textAnchor="middle" fill={C.muted} fontFamily={SERIF}>
            {logX ? `10${t < 0 ? "⁻" : ""}${String(Math.abs(t)).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)] ?? d)}` : tf(t)}
          </text>
        </g>
      ))}
      {yt.map((t) => (
        <g key={`y${t}`}>
          <line x1={pad.l} x2={w - pad.r} y1={Yr(t)} y2={Yr(t)} stroke={C.grid} />
          <text x={pad.l - 4} y={Yr(t) + 3} fontSize={10} textAnchor="end" fill={C.muted} fontFamily={SERIF}>
            {tf(t)}
          </text>
        </g>
      ))}
      {/* 포화 돔 */}
      {dome && (
        <path
          d={
            (xk === "S" ? dome.map((d, i) => `${i ? "L" : "M"}${Xr(d.sf / 1000)},${Yr(d.T)}`).join("") + [...dome].reverse().map((d) => `L${Xr(d.sg / 1000)},${Yr(d.T)}`).join("") : dome.map((d, i) => `${i ? "L" : "M"}${Xr(Math.log10(d.vf))},${Yr(d.P / 1000)}`).join("") + [...dome].reverse().map((d) => `L${Xr(Math.log10(d.vg))},${Yr(d.P / 1000)}`).join(""))
          }
          fill="none"
          stroke={C.muted}
          strokeWidth={1}
          strokeDasharray="3 3"
          clipPath={`url(#${clip})`}
        />
      )}
      <path d={area} fill={C.accent} fillOpacity={0.1} stroke="none" />
      {c.steps.map((s, i) => (
        <path key={i} d={line(s.path)} fill="none" stroke={procColor(s)} strokeWidth={i === si ? 2.6 : 1.8} strokeDasharray={s.internal ? "5 3" : undefined} strokeLinejoin="round" />
      ))}
      {c.steps.map((s, i) => (
        <g key={`n${i}`}>
          <circle cx={X(s.a[xk])} cy={Y(s.a[yk])} r={7} fill="#fff" stroke={C.ink} strokeWidth={1} />
          <text x={X(s.a[xk])} y={Y(s.a[yk]) + 3.5} fontSize={9.5} textAnchor="middle" fontFamily={SERIF} fill={C.ink}>
            {i + 1}
          </text>
        </g>
      ))}
      <circle cx={X(pt[xk])} cy={Y(pt[yk])} r={4.5} fill={C.orange} stroke="#fff" strokeWidth={1.5} />
      {/* 축 */}
      <path d={`M${pad.l},${pad.t - 6}V${h - pad.b}H${w - pad.r + 4}`} fill="none" stroke={C.ink} strokeWidth={1.2} />
      <text x={w - pad.r + 4} y={h - pad.b + 22} fontSize={11} textAnchor="end" fontFamily={SERIF} fill={C.ink}>
        <tspan fontStyle="italic">{lab[xk]![0]}</tspan> ({lab[xk]![1]})
      </text>
      <text x={pad.l + 4} y={pad.t - 8} fontSize={11} fontFamily={SERIF} fill={C.ink}>
        <tspan fontStyle="italic">{lab[yk]![0]}</tspan> ({lab[yk]![1]})
      </text>
    </svg>
  );
}

/** 피스톤 · 실린더 그림 (기체 색 = 온도, 밑판 = 지금 닿은 열원) */
function Cylinder({ w, h, c, step, pt }: { w: number; h: number; c: Cycle; step: Step; pt: TState }) {
  const Vs = c.steps.flatMap((s) => s.path.map((p) => p.V));
  const Vmin = Math.min(...Vs);
  const Vmax = Math.max(...Vs);
  const Ts = c.steps.flatMap((s) => s.path.map((p) => p.T));
  const Tmin = Math.min(...Ts);
  const Tmax = Math.max(...Ts);
  const cx = w / 2;
  const cw = Math.min(70, w * 0.62);
  const base = h - 34;
  const top = 22;
  const gasH = 14 + ((pt.V - Vmin) / (Vmax - Vmin || 1)) * (base - top - 40);
  const pistonY = base - gasH;
  const k = (pt.T - Tmin) / (Tmax - Tmin || 1);
  const gas = `rgb(${Math.round(37 + (220 - 37) * k)},${Math.round(99 + (90 - 99) * k)},${Math.round(235 + (60 - 235) * k)})`;
  const heatIn = !step.internal && step.Q > 1e-6;
  const heatOut = !step.internal && step.Q < -1e-6;
  const adiabatic = step.kind === "adiabatic";
  return (
    <svg width={w} height={h} style={{ display: "block", flex: "none" }}>
      {/* 기체 */}
      <rect x={cx - cw / 2} y={pistonY} width={cw} height={gasH} fill={gas} fillOpacity={0.28} />
      {Array.from({ length: 14 }, (_, i) => {
        const fx = ((i * 37) % 100) / 100;
        const fy = ((i * 61) % 100) / 100;
        const j = 2 + 3 * k;
        return <circle key={i} cx={cx - cw / 2 + 6 + fx * (cw - 12) + Math.sin(pt.V * 9e3 + i) * j} cy={pistonY + 5 + fy * (gasH - 10) + Math.cos(pt.T * 0.07 + i * 2) * j} r={2} fill={gas} />;
      })}
      {/* 실린더 벽 */}
      <path d={`M${cx - cw / 2},${top}V${base}H${cx + cw / 2}V${top}`} fill="none" stroke={C.ink} strokeWidth={2} />
      {/* 피스톤 + 막대 */}
      <rect x={cx - cw / 2 + 2} y={pistonY - 10} width={cw - 4} height={10} fill="#E5E7EB" stroke={C.ink} strokeWidth={1.3} rx={1.5} />
      <line x1={cx} y1={pistonY - 10} x2={cx} y2={top - 14} stroke={C.ink} strokeWidth={3} strokeLinecap="round" />
      {/* 밑판 */}
      {adiabatic ? (
        <g>
          <rect x={cx - cw / 2 - 6} y={base + 2} width={cw + 12} height={10} fill="#F3F4F6" stroke={C.muted} />
          <path d={Array.from({ length: Math.ceil((cw + 12) / 6) }, (_, i) => `M${cx - cw / 2 - 6 + i * 6},${base + 12}l6,-10`).join("")} stroke={C.muted} strokeWidth={0.8} />
          <text x={cx} y={base + 26} fontSize={10.5} textAnchor="middle" fill={C.muted}>
            {tr("단열", "Insulated")}
          </text>
        </g>
      ) : (
        <g>
          <rect x={cx - cw / 2 - 6} y={base + 2} width={cw + 12} height={10} rx={2} fill={heatIn ? "#FCA5A5" : heatOut ? "#93C5FD" : step.internal ? "#FDBA74" : "#E5E7EB"} stroke={heatIn ? C.red : heatOut ? C.accent : C.orange} />
          <text x={cx} y={base + 26} fontSize={10.5} textAnchor="middle" fill={heatIn ? C.red : heatOut ? C.accent : C.orange} fontFamily={SERIF}>
            {step.internal ? tr("재생기", "Regenerator") : heatIn ? <>T<tspan fontSize={8} dy={2}>H</tspan></> : <>T<tspan fontSize={8} dy={2}>C</tspan></>}
          </text>
          {(heatIn || heatOut) && <path d={heatIn ? `M${cx + cw / 2 + 12},${base + 6}v-26l-4,6m4,-6l4,6` : `M${cx + cw / 2 + 12},${base - 20}v26l-4,-6m4,6l4,-6`} fill="none" stroke={heatIn ? C.red : C.accent} strokeWidth={1.6} strokeLinecap="round" />}
        </g>
      )}
      <text x={2} y={12} fontSize={10.5} fill={C.ink} fontFamily={SERIF}>
        <tspan fontStyle="italic">T</tspan> = {Math.round(pt.T)} K
      </text>
    </svg>
  );
}

/** 랭킨: 보일러 → 터빈 → 응축기 → 펌프 고리 (지금 단계 강조) */
function RankineLoop({ w, h, role }: { w: number; h: number; role?: Step["role"] }) {
  const bw = Math.min(68, w * 0.44);
  const box = (x: number, y: number, label: string, on: boolean, color: string) => (
    <g>
      <rect x={x - bw / 2} y={y - 13} width={bw} height={26} rx={6} fill={on ? color : "#fff"} fillOpacity={on ? 0.16 : 1} stroke={on ? color : C.ink} strokeWidth={on ? 1.8 : 1.1} />
      <text x={x} y={y + 4} fontSize={10.5} textAnchor="middle" fill={C.ink}>
        {label}
      </text>
    </g>
  );
  const L = w * 0.25;
  const Rr = w * 0.75;
  const T = h * 0.22;
  const B = h * 0.78;
  return (
    <svg width={w} height={h} style={{ display: "block", flex: "none" }}>
      <path d={`M${L},${T + 13}V${B - 13}M${Rr},${T + 13}V${B - 13}M${L + bw / 2},${T}H${Rr - bw / 2}M${L + bw / 2},${B}H${Rr - bw / 2}`} stroke={C.muted} strokeWidth={1.2} />
      <path d={`M${(L + Rr) / 2 + 4},${T}l-6,-4v8z M${(L + Rr) / 2 - 4},${B}l6,-4v8z M${Rr},${(T + B) / 2 + 4}l-4,-6h8z M${L},${(T + B) / 2 - 4}l-4,6h8z`} fill={C.muted} />
      {box(L, T, tr("보일러", "Boiler"), role === "boiler", C.red)}
      {box(Rr, T, tr("터빈", "Turbine"), role === "turbine", C.green)}
      {box(Rr, B, tr("응축기", "Condenser"), role === "condenser", C.accent)}
      {box(L, B, tr("펌프", "Pump"), role === "pump", C.orange)}
    </svg>
  );
}

// ─────────────────────────────────────────────────────────── 기체 상자

const GAS_H = 30; // nm
const BINS = 26;

function GasView({ o, set, width, interactive }: { o: Opts; set: SetFn; width: number; interactive: boolean }) {
  const notes = useNotes();
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(stageRef);
  const wide = width >= 560;
  const hw = wide ? 210 : Math.min(width - 16, 320);
  const cw = Math.max(180, (size.w || width) - 16 - (wide ? hw + 10 : 0));
  const ch = Math.max(120, (size.h || 260) - 6 - (wide ? 0 : 290));
  const scale = (ch - 16) / GAS_H; // px per nm
  const Lmax = (cw - 40) / scale;
  const gasRef = useRef<GasBox | null>(null);
  const [gen, setGen] = useState(0);
  if (!gasRef.current || gasRef.current.N !== o.gasN) {
    gasRef.current = new GasBox(o.gasN, Math.min(Lmax, 50), GAS_H, o.Tbath, 7 + gen);
  }
  const g = gasRef.current;
  g.Tbath = o.Tbath;
  g.bath = o.bathOn;
  const target = useRef<number | null>(null);
  const hist = useRef(new Float64Array(BINS));
  const [playing, setPlaying] = useState(true);
  const [, bump] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);
  const vmax = 4 * Math.sqrt(kTm(Math.max(o.Tbath, g.temperature())));

  const draw = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = fitCanvas(cv, cw, ch);
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);
    const ox = 16;
    const oy = 8;
    const s0 = Math.sqrt(kTm(g.temperature()));
    // 열욕 벽
    ctx.fillStyle = g.bath ? "rgba(220,38,38,0.12)" : "#F3F4F6";
    ctx.fillRect(ox - 10, oy, 10, GAS_H * scale);
    ctx.fillStyle = "#F8FAFD";
    ctx.fillRect(ox, oy, g.L * scale, GAS_H * scale);
    for (let i = 0; i < g.N; i++) {
      const v = Math.hypot(g.vx[i]!, g.vy[i]!) / (2 * s0);
      const k = Math.max(0, Math.min(1, v));
      ctx.fillStyle = `rgb(${Math.round(37 + (226 - 37) * k)},${Math.round(99 + (115 - 99) * k)},${Math.round(235 + (63 - 235) * k)})`;
      ctx.beginPath();
      ctx.arc(ox + g.x[i]! * scale, oy + (GAS_H - g.y[i]!) * scale, Math.max(1.6, g.r * scale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox + g.L * scale + 1, oy);
    ctx.lineTo(ox, oy);
    ctx.lineTo(ox, oy + GAS_H * scale);
    ctx.lineTo(ox + g.L * scale + 1, oy + GAS_H * scale);
    ctx.stroke();
    // 피스톤
    const px = ox + g.L * scale;
    ctx.fillStyle = "#E5E7EB";
    ctx.fillRect(px, oy - 4, 9, GAS_H * scale + 8);
    ctx.strokeRect(px, oy - 4, 9, GAS_H * scale + 8);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px + 9, oy + (GAS_H * scale) / 2);
    ctx.lineTo(cw - 4, oy + (GAS_H * scale) / 2);
    ctx.stroke();
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(px + 4.5, oy + (GAS_H * scale) / 2, 3, 0, Math.PI * 2);
    ctx.fill();
  };

  useLoop(playing, (dt) => {
    const simT = dt * 40; // ps
    const n = Math.max(1, Math.ceil(simT / 0.2));
    const h = simT / n;
    for (let i = 0; i < n; i++) {
      if (target.current !== null) {
        const d = target.current - g.L;
        g.movePiston(g.L + Math.max(-0.08 * h, Math.min(0.08 * h, d)), h);
      } else if (g.L > Lmax) g.movePiston(Lmax, h);
      else g.u = 0;
      g.step(h, 6, Lmax);
    }
    // 속력 막대그림 (지수 평균)
    const H = hist.current;
    for (let b = 0; b < BINS; b++) H[b] = H[b]! * 0.94;
    for (let i = 0; i < g.N; i++) {
      const b = Math.floor((Math.hypot(g.vx[i]!, g.vy[i]!) / vmax) * BINS);
      if (b < BINS) H[b] = H[b]! + 0.06;
    }
    draw();
    if (++frame.current % 8 === 0) bump((x) => x + 1);
  });
  useEffect(() => {
    if (!playing) draw();
  });

  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x] = localPoint(e.currentTarget, e.clientX, e.clientY, cw);
    target.current = Math.max(6, Math.min(Lmax, (x - 16) / scale));
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (target.current === null) return;
    const [x] = localPoint(e.currentTarget, e.clientX, e.clientY, cw);
    target.current = Math.max(6, Math.min(Lmax, (x - 16) / scale));
  };
  const onUp = () => {
    target.current = null;
  };

  const T = g.temperature();
  const Pm = g.P * 1000;
  const Pi = g.idealP() * 1000;
  const U = g.energy();
  const H = hist.current;
  const hsum = H.reduce((a, b) => a + b, 0) || 1;
  const hh = wide ? Math.max(100, Math.min(220, ch - 170)) : 110;
  const zJ = (j: number) => fmt(j / 1e-21, 0);

  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
      <div ref={stageRef} style={{ flex: 1, minHeight: 0, display: "flex", gap: 10, padding: "6px 8px 0", flexWrap: wide ? "nowrap" : "wrap", position: "relative", overflow: "hidden" }}>
        {interactive && notes && <span style={{ position: "absolute", left: 30, top: 10, fontSize: 12, color: C.muted, pointerEvents: "none", background: "rgba(248,250,253,0.85)", padding: "0 4px", borderRadius: 4 }}>{tr("상자 안을 끌어 피스톤 밀기", "Drag in the box to move the piston")}</span>}
        <canvas ref={canvasRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ width: cw, height: ch, display: "block", touchAction: "none", cursor: interactive ? "ew-resize" : undefined, flex: "none" }} />
        <div style={{ width: hw, flex: "none", fontSize: 12, lineHeight: 1.45 }}>
          <svg width={hw} height={hh} style={{ display: "block" }}>
            <text x={0} y={11} fontSize={11.5} fontWeight={600} fill={C.ink}>
              {tr("속력 분포", "Speed distribution")}
            </text>
            {Array.from(H, (c, b) => {
              const bw = (hw - 10) / BINS;
              const hgt = ((c / hsum / ((vmax / BINS) * 1)) * (hh - 34)) / (1.4 / Math.sqrt(kTm(Math.max(1, T))));
              return <rect key={b} x={4 + b * bw} y={hh - 16 - Math.min(hh - 30, hgt)} width={bw - 1} height={Math.min(hh - 30, hgt)} fill={C.accent} fillOpacity={0.35} />;
            })}
            <path
              d={Array.from({ length: 61 }, (_, i) => {
                const v = (i / 60) * vmax;
                const f = mb2d(v, T);
                const y = hh - 16 - (f * (hh - 34)) / (1.4 / Math.sqrt(kTm(Math.max(1, T))));
                return `${i ? "L" : "M"}${4 + (i / 60) * (hw - 10)},${Math.max(14, y)}`;
              }).join("")}
              fill="none"
              stroke={C.orange}
              strokeWidth={1.8}
            />
            <line x1={4} x2={hw - 4} y1={hh - 16} y2={hh - 16} stroke={C.ink} />
            <text x={4} y={hh - 4} fontSize={10} fill={C.muted} fontFamily={SERIF}>
              0
            </text>
            <text x={hw - 4} y={hh - 4} fontSize={10} fill={C.muted} textAnchor="end" fontFamily={SERIF}>
              {Math.round(vmax * 1000)} m/s
            </text>
          </svg>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 11, color: C.muted, margin: "1px 0 3px" }}>
            <span>
              <span style={{ display: "inline-block", width: 10, height: 8, background: C.accent, opacity: 0.35, marginRight: 3 }} />
              {tr("시뮬레이션", "Simulation")}
            </span>
            <span>
              <span style={{ display: "inline-block", width: 12, height: 2, background: C.orange, verticalAlign: "middle", marginRight: 3 }} />
              {tr("맥스웰-볼츠만", "Maxwell–Boltzmann")}
            </span>
          </div>
          <div style={{ fontFamily: SERIF }}>
            <div>
              <i>T</i> = {fmt(T, 0)} K
            </div>
            <div>
              <i>P</i>
              <sub>{tr("잰 값", "meas")}</sub> = {fmt(Pm, 3)} <span style={{ color: C.muted }}>mN/m</span>
            </div>
            <div>
              <i>NkT</i>/<i>A</i> = {fmt(Pi, 3)} <span style={{ color: C.muted }}>mN/m</span>
            </div>
            <div>
              <i>U</i> = <i>NkT</i> = {zJ(U)} zJ
            </div>
            <div>
              <i>H</i> = <i>U</i> + <i>PA</i> = {zJ(U + g.P * g.area())} zJ
            </div>
            <div>
              <i>S</i>/<i>Nk</i> = {fmt(g.entropyPerNk(), 2)}
            </div>
            <div style={{ color: C.muted, fontSize: 11 }}>
              {tr("피스톤 일", "Piston work")} {zJ(g.work)} zJ · {tr("열욕 열", "Heat from bath")} {zJ(g.heat)} zJ
            </div>
          </div>
        </div>
      </div>
      <Row style={{ padding: "4px 8px 6px" }}>
        <Pill title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} on={playing} onClick={() => setPlaying(!playing)} style={{ minWidth: 36 }}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Pill
          title={tr("처음부터", "Restart")}
          onClick={() => {
            gasRef.current = null;
            hist.current.fill(0);
            setGen((x) => x + 1);
          }}
        >
          <RotateCcw size={13} />
        </Pill>
        <Seg
          size="s"
          value={o.bathOn ? "bath" : "adia"}
          options={[
            { key: "bath", label: tr("열욕 (등온)", "Heat bath (isothermal)") },
            { key: "adia", label: tr("단열", "Insulated") },
          ]}
          onChange={(k) => set({ bathOn: k === "bath" }, true, tr("벽", "Walls"))}
        />
        <Range label={<>T<sub>{tr("욕", "bath")}</sub></>} name={tr("열욕 온도", "Bath temperature")} value={o.Tbath} min={50} max={1500} step={10} show={`${o.Tbath} K`} width={180} onChange={(v, d) => set({ Tbath: v }, d, tr("열욕 온도", "Bath temperature"))} />
        <Range label="N" name={tr("입자 수", "Number of atoms")} value={o.gasN} min={50} max={800} step={10} show={`${o.gasN}`} width={150} onChange={(v, d) => d && set({ gasN: v }, true, tr("입자 수", "Number of atoms"))} />
      </Row>
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 통계역학 (아인슈타인 고체)

function StatView({ o, set, width, height }: { o: Opts; set: SetFn; width: number; height: number }) {
  const N = o.NA + o.NB;
  const oscRef = useRef<Int32Array | null>(null);
  const randRef = useRef(rng(42));
  const [, bump] = useState(0);
  const [playing, setPlaying] = useState(true);
  const reset = () => {
    const a = new Int32Array(N);
    // 처음엔 에너지를 모두 A에
    for (let k = 0; k < o.q; k++) a[k % o.NA] = a[k % o.NA]! + 1;
    oscRef.current = a;
  };
  if (!oscRef.current || oscRef.current.length !== N || oscRef.current.reduce((s, v) => s + v, 0) !== o.q) reset();
  const osc = oscRef.current!;
  useLoop(playing, () => {
    exchange(osc, Math.max(20, Math.round(N / 4)), randRef.current);
    bump((x) => (x + 1) % 1e6);
  });
  let qa = 0;
  for (let i = 0; i < o.NA; i++) qa += osc[i]!;
  const qb = o.q - qa;
  const table = useMemo(() => shareTable(o.NA, o.NB, o.q), [o.NA, o.NB, o.q]);
  const mx = Math.max(...table);
  const best = table.indexOf(mx);
  const SA = lnOmega(o.NA, qa);
  const SB = lnOmega(o.NB, qb);
  // 온도 kT/ε = 1 / (∂lnΩ/∂q)
  const kT = (Nn: number, q: number) => 1 / Math.max(1e-9, lnOmega(Nn, q + 1) - lnOmega(Nn, q));
  const TA = kT(o.NA, qa);
  const TB = kT(o.NB, qb);
  // 볼츠만: B의 진동자별 양자 수 분포
  const nmax = 12;
  const cnt = new Array<number>(nmax + 1).fill(0);
  for (let i = o.NA; i < N; i++) cnt[Math.min(nmax, osc[i]!)]! += 1;
  const nbar = qb / o.NB;
  const x = nbar / (1 + nbar);

  const blockW = Math.min(210, (width - 40) * 0.36);
  const cell = (Nn: number) => Math.max(4, Math.floor(Math.sqrt((blockW * 90) / Nn)));
  const Block = ({ from, to, label, color, T }: { from: number; to: number; label: ReactNode; color: string; T: number }) => {
    const n = to - from;
    const cs = cell(Math.max(o.NA, o.NB));
    const cols = Math.max(1, Math.floor(blockW / cs));
    const rows = Math.ceil(n / cols);
    return (
      <div>
        <div style={{ fontSize: 12, marginBottom: 2 }}>
          {label} <span style={{ fontFamily: SERIF, color: C.muted }}>kT/ε ≈ {fmt(T, 2)}</span>
        </div>
        <svg width={cols * cs} height={rows * cs} style={{ display: "block" }}>
          {Array.from({ length: n }, (_, i) => {
            const v = osc[from + i]!;
            return <rect key={i} x={(i % cols) * cs} y={Math.floor(i / cols) * cs} width={cs - 1} height={cs - 1} rx={1} fill={v === 0 ? "#F3F4F6" : color} fillOpacity={v === 0 ? 1 : Math.min(1, 0.18 + 0.16 * v)} />;
          })}
        </svg>
      </div>
    );
  };
  // 좁으면 그래프가 블록 아래로 내려가므로 높이를 나눠 쓰고, 막대그래프는 숨긴다
  const narrow = width < 480;
  const cw = narrow ? Math.max(160, width - 24) : width - blockW - 40;
  const ch = narrow ? Math.max(100, Math.round((height - 70) * 0.28)) : Math.max(120, Math.round((height - 70) * 0.52));
  const bh = narrow ? 0 : Math.max(96, Math.round((height - 70) * 0.36));
  const P = (q: number) => Math.exp(table[q]! - mx);
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", padding: "6px 8px", gap: 6, boxSizing: "border-box", overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 14, flex: 1, minHeight: 0, flexWrap: "wrap", overflowX: "hidden", overflowY: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Block from={0} to={o.NA} label={<b>A · {tr(`진동자 ${o.NA}개`, `${o.NA} oscillators`)}</b>} color={C.orange} T={TA} />
          <div style={{ fontSize: 11.5, color: TA > TB * 1.05 ? C.red : TB > TA * 1.05 ? C.accent : C.green }}>{TA > TB * 1.05 ? tr("열이 A → B로 흘러요", "Heat flows A → B") : TB > TA * 1.05 ? tr("열이 B → A로 흘러요", "Heat flows B → A") : tr("열평형 (온도가 같아요)", "Thermal equilibrium")}</div>
          <Block from={o.NA} to={N} label={<b>B · {tr(`진동자 ${o.NB}개`, `${o.NB} oscillators`)}</b>} color={C.accent} T={TB} />
        </div>
        <div style={{ flex: 1, minWidth: 180, fontSize: 12 }}>
          <svg width={cw} height={ch} style={{ display: "block" }}>
            <text x={0} y={11} fontSize={11.5} fontWeight={600} fill={C.ink}>
              {tr("미시 상태 수 Ω (A의 에너지별)", "Microstates Ω vs. A's energy")}
            </text>
            <path d={table.map((_, q) => `${q ? "L" : "M"}${4 + (q / o.q) * (cw - 8)},${ch - 14 - P(q) * (ch - 34)}`).join("") + `L${cw - 4},${ch - 14}L4,${ch - 14}Z`} fill={C.accent} fillOpacity={0.12} stroke={C.accent} strokeWidth={1.5} />
            <line x1={4} x2={cw - 4} y1={ch - 14} y2={ch - 14} stroke={C.ink} />
            <line x1={4 + (qa / o.q) * (cw - 8)} x2={4 + (qa / o.q) * (cw - 8)} y1={18} y2={ch - 14} stroke={C.orange} strokeWidth={2} />
            <line x1={4 + (best / o.q) * (cw - 8)} x2={4 + (best / o.q) * (cw - 8)} y1={18} y2={ch - 14} stroke={C.ink} strokeDasharray="3 3" />
            <text x={4} y={ch - 2} fontSize={10} fill={C.muted} fontFamily={SERIF}>
              0
            </text>
            <text x={cw - 4} y={ch - 2} fontSize={10} fill={C.muted} textAnchor="end" fontFamily={SERIF}>
              {o.q}
            </text>
          </svg>
          <div style={{ fontFamily: SERIF, lineHeight: 1.55, marginTop: 2 }}>
            <div>
              <i>q</i>
              <sub>A</sub> = <b style={{ color: C.orange }}>{qa}</b>, <i>q</i>
              <sub>B</sub> = {qb} · {tr("가장 그럴듯한", "most likely")} <i>q</i>
              <sub>A</sub> = {best}
            </div>
            <div>
              <i>S</i>/<i>k</i> = ln Ω: A {fmt(SA, 1)} + B {fmt(SB, 1)} = <b>{fmt(SA + SB, 1)}</b> <span style={{ color: C.muted }}>({tr("최대", "max")} {fmt(mx, 1)})</span>
            </div>
          </div>
          <svg width={cw} height={bh} style={{ display: bh ? "block" : "none", marginTop: 4 }}>
            <text x={0} y={11} fontSize={11.5} fontWeight={600} fill={C.ink}>
              {tr("B 진동자의 양자 수", "Quanta per oscillator in B")}
            </text>
            {bh > 0 && cnt.map((c, n) => {
              const bw = (cw - 8) / (nmax + 1);
              const top = bh - 12;
              const span = bh - 30;
              const hgt = (c / o.NB) * span * 2;
              const th = (1 - x) * x ** n * span * 2;
              return (
                <g key={n}>
                  <rect x={4 + n * bw + 1} y={top - Math.min(span, hgt)} width={bw - 3} height={Math.min(span, hgt)} fill={C.accent} fillOpacity={0.35} />
                  <circle cx={4 + n * bw + bw / 2} cy={top - Math.min(span, th)} r={2.5} fill={C.orange} />
                  <text x={4 + n * bw + bw / 2} y={bh - 1} fontSize={9.5} textAnchor="middle" fill={C.muted} fontFamily={SERIF}>
                    {n === nmax ? `${n}+` : n}
                  </text>
                </g>
              );
            })}
          </svg>
          <Note style={{ textAlign: "left", margin: "2px 0 0", color: C.ink }}>
            <Tex tex={`\\Omega(N,q)=\\binom{q+N-1}{q},\\quad S=k\\ln\\Omega,\\quad P(n)\\propto e^{-n\\varepsilon/kT}`} size={12} />
          </Note>
        </div>
      </div>
      <Row style={{ flex: "none" }}>
        <Pill title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} on={playing} onClick={() => setPlaying(!playing)} style={{ minWidth: 36 }}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Pill title={tr("에너지를 모두 A에", "Put all energy in A")} onClick={reset}>
          <RotateCcw size={13} /> {tr("모두 A에", "All in A")}
        </Pill>
        <Range label={<>N<sub>A</sub></>} name={tr("A의 진동자 수", "Oscillators in A")} value={o.NA} min={10} max={400} step={10} show={`${o.NA}`} width={150} onChange={(v, d) => set({ NA: v }, d, tr("A 크기", "Size of A"))} />
        <Range label={<>N<sub>B</sub></>} name={tr("B의 진동자 수", "Oscillators in B")} value={o.NB} min={10} max={400} step={10} show={`${o.NB}`} width={150} onChange={(v, d) => set({ NB: v }, d, tr("B 크기", "Size of B"))} />
        <Range label="q" name={tr("전체 에너지 양자 수", "Total energy quanta")} value={o.q} min={10} max={800} step={10} show={`${o.q}`} width={150} onChange={(v, d) => set({ q: v }, d, tr("에너지", "Energy"))} />
      </Row>
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 열전도 막대 (푸리에 법칙)

const ROD_N = 61;
/** 막대 단면적 — 지름 약 1.1 cm (1 cm²) */
const ROD_A = 1e-4;
type RodSpeed = "0.5" | "1" | "4";

/** 차가움(파랑) → 빨강 → 뜨거움(노랑) */
function heatColor(t: number): string {
  const k = Math.max(0, Math.min(1, t));
  const a = k < 0.55 ? [59, 130, 246] : [220, 38, 38];
  const b = k < 0.55 ? [220, 38, 38] : [250, 204, 21];
  const u = k < 0.55 ? k / 0.55 : (k - 0.55) / 0.45;
  return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * u)).join(",")})`;
}

/** 시간 읽기 좋게 */
function timeText(t: number): string {
  if (t < 120) return `${fmt(t, t < 10 ? 1 : 0)} s`;
  if (t < 7200) return `${fmt(t / 60, t < 600 ? 1 : 0)} min`;
  return `${fmt(t / 3600, 1)} h`;
}

function HeatView({ o, set, width }: { o: Opts; set: SetFn; width: number }) {
  // 그림 자리만 재서 그 안에 막대 + 그래프를 맞춘다 (읽기 줄·설명은 아래에 제 높이대로)
  const plotRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(plotRef);
  const w = Math.max(200, size.w || width - 16);
  const hAll = Math.max(150, size.h || 260);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<RodSpeed>("1");
  const [gen, setGen] = useState(0);
  const [, bump] = useState(0);
  const rodRef = useRef<HeatRod | null>(null);
  const keyRef = useRef("");
  const key = `${o.rodMat}|${o.rodL}|${gen}`;
  if (!rodRef.current || keyRef.current !== key) {
    rodRef.current = new HeatRod(o.rodMat, o.rodL, ROD_N, o.rodTh, o.rodTc);
    keyRef.current = key;
  }
  const rod = rodRef.current;
  rod.Th = o.rodTh;
  rod.Tc = o.rodTc;
  rod.insulated = o.rodEnd === "ins";
  // 화면 1초 = 확산 시간 τ의 1/40 — 가장 느린 모드가 화면에서 약 4초에 e배로 준다 (재료마다 실제 시간 배율이 달라 설명에 보여 준다)
  const rate = (rod.tau / 40) * Number(speed);
  useLoop(playing, (dt) => {
    rod.advance(dt * rate);
    bump((x) => (x + 1) % 1e6);
  });

  const m = ROD_MATS[o.rodMat];
  const lo = Math.min(o.rodTh, o.rodTc);
  const hi = Math.max(o.rodTh, o.rodTc);
  const span = Math.max(1, hi - lo);
  const tn = (T: number) => (T - lo) / span;
  // 막대 그림
  const capW = 34;
  const rodX0 = capW + 4;
  const rodX1 = w - capW - 4;
  const rodH = 26;
  const segW = (rodX1 - rodX0) / ROD_N;
  // T(x) 그래프
  const gTop = rodH + 30;
  const gh = Math.max(70, hAll - gTop - 2);
  const px = (i: number) => rodX0 + (i / (ROD_N - 1)) * (rodX1 - rodX0);
  const py = (T: number) => gTop + 8 + (1 - tn(T)) * (gh - 26);
  const curve = Array.from(rod.T, (T, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(T).toFixed(1)}`).join("");
  const steadyEnd = rod.insulated ? o.rodTh : o.rodTc;
  const qIn = rod.fluxIn();
  const qOut = rod.insulated ? 0 : rod.fluxOut();
  const Pss = rod.insulated ? 0 : (m.k * ROD_A * (o.rodTh - o.rodTc)) / o.rodL;
  const W = (q: number) => fmt(q * ROD_A, Math.abs(q * ROD_A) < 10 ? 2 : 1);
  const tick = (T: number) => `${fmt(T, 0)}°C`;

  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, minHeight: 0, padding: "6px 8px 0", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div ref={plotRef} style={{ flex: 1, minHeight: 0 }}>
        <svg width={w} height={gTop + gh} style={{ display: "block" }}>
          {/* 뜨거운 쪽 (열원) */}
          <rect x={0} y={4} width={capW} height={rodH + 8} rx={4} fill={heatColor(tn(o.rodTh))} stroke={C.ink} />
          <text x={capW / 2} y={4 + (rodH + 8) / 2 + 4} fontSize={11} textAnchor="middle" fill="#fff" fontFamily={SERIF}>
            {fmt(o.rodTh, 0)}°
          </text>
          {/* 막대 — 마디마다 색 */}
          {Array.from(rod.T, (T, i) => (
            <rect key={i} x={rodX0 + i * segW} y={8} width={segW + 0.6} height={rodH} fill={heatColor(tn(T))} />
          ))}
          <rect x={rodX0} y={8} width={rodX1 - rodX0} height={rodH} fill="none" stroke={C.ink} />
          {/* 차가운 쪽 · 막은 끝 */}
          {rod.insulated ? (
            <rect x={rodX1 + 4} y={4} width={capW} height={rodH + 8} rx={4} fill="#F3F4F6" stroke={C.ink} strokeDasharray="3 2" />
          ) : (
            <rect x={rodX1 + 4} y={4} width={capW} height={rodH + 8} rx={4} fill={heatColor(tn(o.rodTc))} stroke={C.ink} />
          )}
          <text x={rodX1 + 4 + capW / 2} y={4 + (rodH + 8) / 2 + 4} fontSize={11} textAnchor="middle" fill={rod.insulated ? C.muted : "#fff"} fontFamily={SERIF}>
            {rod.insulated ? "" : `${fmt(o.rodTc, 0)}°`}
          </text>
          {/* 그래프 */}
          <text x={rodX0} y={gTop + 2} fontSize={11.5} fontWeight={600} fill={C.ink}>
            {tr("온도 T(x)", "Temperature T(x)")}
          </text>
          <line x1={rodX0} x2={rodX1} y1={gTop + gh - 18} y2={gTop + gh - 18} stroke={C.ink} />
          <line x1={rodX0} x2={rodX0} y1={gTop + 6} y2={gTop + gh - 18} stroke={C.ink} />
          <line x1={px(0)} x2={px(ROD_N - 1)} y1={py(o.rodTh)} y2={py(steadyEnd)} stroke={C.muted} strokeDasharray="4 3" strokeWidth={1.3} />
          <path d={curve} fill="none" stroke={C.orange} strokeWidth={2} />
          <text x={rodX0 - 3} y={py(hi) + 4} fontSize={10} textAnchor="end" fill={C.muted} fontFamily={SERIF}>
            {fmt(hi, 0)}
          </text>
          <text x={rodX0 - 3} y={py(lo) + 4} fontSize={10} textAnchor="end" fill={C.muted} fontFamily={SERIF}>
            {fmt(lo, 0)}
          </text>
          <text x={rodX0} y={gTop + gh - 4} fontSize={10} fill={C.muted} fontFamily={SERIF}>
            0
          </text>
          <text x={rodX1} y={gTop + gh - 4} fontSize={10} textAnchor="end" fill={C.muted} fontFamily={SERIF}>
            {fmt(o.rodL * 100, 0)} cm
          </text>
          <g fontSize={10.5} fill={C.muted}>
            <line x1={rodX1 - 118} x2={rodX1 - 104} y1={gTop - 2} y2={gTop - 2} stroke={C.orange} strokeWidth={2} />
            <text x={rodX1 - 100} y={gTop + 2}>
              {tr("지금", "Now")}
            </text>
            <line x1={rodX1 - 60} x2={rodX1 - 46} y1={gTop - 2} y2={gTop - 2} stroke={C.muted} strokeDasharray="4 3" />
            <text x={rodX1 - 42} y={gTop + 2}>
              {tr("정상 상태", "Steady")}
            </text>
          </g>
        </svg>
        </div>
        <div style={{ flex: "none", fontFamily: SERIF, fontSize: 12, lineHeight: 1.5, display: "flex", flexWrap: "wrap", columnGap: 14, justifyContent: "center", fontVariantNumeric: "tabular-nums" }}>
          <span>
            <i>t</i> = {timeText(rod.t)} <span style={{ color: C.muted }}>(τ = {timeText(rod.tau)})</span>
          </span>
          <span>
            {tr("들어오는 열", "Heat in")} {W(qIn)} W · {tr("나가는 열", "out")} {W(qOut)} W
          </span>
          {!rod.insulated && (
            <span>
              <i>kA</i>Δ<i>T</i>/<i>L</i> = {fmt(Pss, Math.abs(Pss) < 10 ? 2 : 1)} W
            </span>
          )}
        </div>
        <Note style={{ flex: "none", margin: "2px 0 0", fontSize: 11.5 }}>
          <Tex tex={"\\frac{\\partial T}{\\partial t}=\\alpha\\frac{\\partial^2 T}{\\partial x^2},\\ \\alpha=\\frac{k}{\\rho c},\\quad P=kA\\frac{\\Delta T}{L}"} size={11.5} />{" "}
          <span style={{ color: C.muted }}>
            {[`${tr(m.ko, m.en)}: k = ${m.k} W/(m·K)`, tr("단면 1 cm²", "1 cm² cross-section"), tr(`화면 1초 = 실제 ${timeText(rate)}`, `1 s on screen = ${timeText(rate)}`)].map((t, i) => (
              <Fragment key={i}>
                {i ? " · " : ""}
                <span style={{ whiteSpace: "nowrap" }}>{t}</span>
              </Fragment>
            ))}
          </span>
        </Note>
      </div>
      <Row style={{ padding: "4px 8px 6px" }}>
        <Pill title={playing ? tr("멈춤", "Pause") : tr("재생", "Play")} on={playing} onClick={() => setPlaying(!playing)} style={{ minWidth: 36 }}>
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </Pill>
        <Pill title={tr("처음부터 (막대 전체를 차갑게)", "Restart (whole rod cold)")} onClick={() => setGen((g) => g + 1)}>
          <RotateCcw size={13} />
        </Pill>
        <Seg
          size="s"
          value={o.rodEnd}
          options={[
            { key: "cold", label: tr("끝을 차갑게", "Cold end") },
            { key: "ins", label: tr("끝을 막기", "Insulated end") },
          ]}
          onChange={(k) => set({ rodEnd: k }, true, tr("막대 끝", "Rod end"))}
        />
        <Pick<RodSpeed>
          name={tr("빠르기", "Speed")}
          value={speed}
          options={[
            { key: "0.5", label: "½×" },
            { key: "1", label: "1×" },
            { key: "4", label: "4×" },
          ]}
          onChange={setSpeed}
        />
        <Range label={<>T<sub>H</sub></>} name={tr("뜨거운 끝 온도 (°C)", "Hot end temperature (°C)")} value={o.rodTh} min={-20} max={300} step={5} show={tick(o.rodTh)} width={170} onChange={(v, d) => set({ rodTh: v }, d, tr("뜨거운 끝 온도", "Hot end temperature"))} />
        {!rod.insulated && <Range label={<>T<sub>C</sub></>} name={tr("차가운 끝 온도 (°C)", "Cold end temperature (°C)")} value={o.rodTc} min={-20} max={100} step={5} show={tick(o.rodTc)} width={170} onChange={(v, d) => set({ rodTc: v }, d, tr("차가운 끝 온도", "Cold end temperature"))} />}
        <Range label="L" name={tr("막대 길이", "Rod length")} value={o.rodL * 100} min={5} max={100} step={5} show={`${fmt(o.rodL * 100, 0)} cm`} width={150} onChange={(v, d) => d && set({ rodL: v / 100 }, true, tr("막대 길이", "Rod length"))} />
      </Row>
    </div>
  );
}

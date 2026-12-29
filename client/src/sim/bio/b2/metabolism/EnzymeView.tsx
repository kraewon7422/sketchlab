import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import type { EnzymeState } from "./state";
import { Axes, K, KeyRow, makeScale, narrow, Note, Num, Pills, Readout, Slide, SliderBox, pathOf, ticks, useTick, type ViewProps } from "../kit";
import { apparent, ENZYMES, lbLine, mm, optimumTemp, phActivity, tempActivity, type Inhib, type Kin } from "./enzyme";

/**
 * 효소 — 위: 효소·기질·저해제 분자 그림 (움직인다), 아래: 속도 곡선 / 라인웨버–버크 / 온도·pH.
 * 계산은 enzyme.ts (시험 있음).
 */


const KI = 1; // mM

const S_MAX = 20;

/** 효소 한 개 (팩맨 모양) — 홈이 기질 자리. 비경쟁적 저해제가 붙으면 홈이 일그러진다 */
function Enzyme({ x, y, r, bound, inhib, kind, open }: { x: number; y: number; r: number; bound: boolean; inhib: boolean; kind: Inhib; open: number }) {
  const deform = inhib && (kind === "noncomp" || kind === "uncomp");
  const a = (deform ? 0.18 : 0.42) * open; // 홈 각도
  const p = `M${x},${y} L${x + r * Math.cos(-a)},${y + r * Math.sin(-a)} A${r},${r} 0 1 0 ${x + r * Math.cos(a)},${y + r * Math.sin(a)} Z`;
  return (
    <g>
      <path d={p} fill={K.blue} fillOpacity={0.16} stroke={K.blue} strokeWidth={1.3} />
      {/* 다른자리 (알로스테릭) — 비경쟁적 저해제가 붙는 곳 */}
      <circle cx={x - r * 0.98} cy={y} r={r * 0.17} fill="#fff" stroke={K.blue} strokeWidth={1} />
      {inhib && deform && <rect x={x - r * 1.16} y={y - r * 0.18} width={r * 0.36} height={r * 0.36} rx={2} fill={K.orange} />}
      {inhib && kind === "comp" && <path d={`M${x + r * 0.25},${y} L${x + r * 0.85},${y - r * 0.3} L${x + r * 0.85},${y + r * 0.3} Z`} fill={K.orange} />}
      {bound && !inhib && <circle cx={x + r * 0.55} cy={y} r={r * 0.27} fill={K.green} />}
    </g>
  );
}

function Molecules({ W, st, k }: { W: number; st: EnzymeState; k: Kin }) {
  const H = 96;
  const root = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  useTick(true, root, (dt) => setT((x) => (x + dt) % 1000));
  const n = narrow(W) ? 4 : 6;
  const r = 19;
  const gap = W / n;
  const fI = st.inh === "none" ? 0 : st.I / (st.I + KI);
  const nInh = Math.round(n * fI);
  // 기질이 많을수록 효소가 자주 차 있다: 차 있는 비율 = v/Vmax (겉보기 값 기준)
  const busy = mm(st.S, k) / Math.max(1e-9, k.Vmax);
  const nS = Math.round(4 + (st.S / S_MAX) * 22);
  const items = [];
  for (let i = 0; i < n; i++) {
    const x = gap * (i + 0.5) - 6;
    const y = H / 2 + (i % 2 ? 8 : -8);
    // 각 효소는 자기 박자로 결합 → 생성물 방출
    const phase = (t * (0.6 + 0.9 * busy) + i * 0.37) % 1;
    const bound = phase < busy;
    const inhib = st.inh !== "none" && (i * 7) % n < nInh;
    items.push(<Enzyme key={i} x={x} y={y} r={r} bound={bound && !(inhib && st.inh !== "uncomp")} inhib={inhib} kind={st.inh} open={1} />);
    // 막 떨어져 나가는 생성물 두 조각
    if (!inhib && phase > busy && phase < busy + 0.25) {
      const d = ((phase - busy) / 0.25) * 22;
      items.push(<circle key={`p${i}a`} cx={x + r + d} cy={y - d * 0.5} r={3.6} fill={K.purple} fillOpacity={1 - d / 30} />, <circle key={`p${i}b`} cx={x + r + d} cy={y + d * 0.5} r={3.6} fill={K.purple} fillOpacity={1 - d / 30} />);
    }
  }
  const subs = [];
  for (let j = 0; j < nS; j++) {
    const sx = ((j * 97.3 + t * (14 + (j % 5) * 3)) % (W + 20)) - 10;
    const sy = 10 + ((j * 53.7) % (H - 20)) + Math.sin(t * 1.7 + j) * 4;
    subs.push(<circle key={j} cx={sx} cy={sy} r={4.5} fill={K.green} fillOpacity={0.55} />);
  }
  const inhs = [];
  if (st.inh !== "none") {
    const nI = Math.round(2 + (st.I / 10) * 10);
    for (let j = 0; j < nI; j++) {
      const sx = ((j * 131.1 + 40 - t * (11 + (j % 3) * 4)) % (W + 20) + W + 20) % (W + 20) - 10;
      const sy = 12 + ((j * 71.3) % (H - 24));
      inhs.push(st.inh === "comp" ? <path key={j} d={`M${sx - 5},${sy} l9,-5 l0,10 Z`} fill={K.orange} fillOpacity={0.7} /> : <rect key={j} x={sx - 4} y={sy - 4} width={8} height={8} rx={1.5} fill={K.orange} fillOpacity={0.7} />);
    }
  }
  return (
    <div ref={root}>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("효소와 기질 분자", "Enzyme and substrate molecules")}>
        {subs}
        {inhs}
        {items}
      </svg>
    </div>
  );
}

export default function EnzymeView({ st, set, W, interactive }: ViewProps<EnzymeState>): ReactElement {
  const base: Kin = { Vmax: st.Vmax, Km: st.Km };
  const k = apparent(base, st.inh, st.I, KI);
  const nar = narrow(W);
  const enzK = ENZYMES.find((e) => e.key === st.enz) ?? ENZYMES[1]!;
  const lab = (ko: string, en: string) => tr(ko, en);

  let plot: ReactElement;
  if (st.plot === "mm") {
    const H = Math.round(Math.min(320, Math.max(220, W * 0.42)));
    const s = makeScale({ x: 0, y: 0, w: W, h: H }, { l: 44, r: 16, t: 22, b: 32 }, [0, S_MAX], [0, 160]);
    const curve = (kk: Kin) => pathOf(Array.from({ length: 161 }, (_, i) => (i / 160) * S_MAX).map((S) => [s.x(S), s.y(mm(S, kk))]));
    const v = mm(st.S, k);
    plot = (
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("기질 농도에 따른 반응 속도", "Reaction rate against substrate concentration")}>
        <Axes s={s} xt={ticks(0, S_MAX, 4).map((x) => [x, String(x)])} yt={ticks(0, 160, 4).map((y) => [y, String(y)])} xName={tr("[S] (mM)", "[S] (mM)")} yName={tr("반응 속도 v", "Rate v")} />
        {/* Vmax, Vmax/2, Km 표시 */}
        <line x1={s.l} x2={s.r} y1={s.y(k.Vmax)} y2={s.y(k.Vmax)} stroke={K.blue} strokeDasharray="5 4" strokeWidth={1} />
        <text x={s.r - 2} y={s.y(k.Vmax) - 5} textAnchor="end" style={{ fontSize: 11.5, fill: K.blue }}>
          Vmax
        </text>
        <line x1={s.l} x2={s.x(k.Km)} y1={s.y(k.Vmax / 2)} y2={s.y(k.Vmax / 2)} stroke={K.grey} strokeDasharray="3 3" />
        {k.Km <= S_MAX && <line x1={s.x(k.Km)} x2={s.x(k.Km)} y1={s.y(k.Vmax / 2)} y2={s.b} stroke={K.grey} strokeDasharray="3 3" />}
        {k.Km <= S_MAX && (
          <text x={s.x(k.Km) + 4} y={s.b - 5} style={{ fontSize: 11.5, fill: K.ink }}>
            Km
          </text>
        )}
        {st.inh !== "none" && <path d={curve(base)} fill="none" stroke={K.grey} strokeWidth={1.5} strokeDasharray="5 4" />}
        <path d={curve(k)} fill="none" stroke={st.inh === "none" ? K.blue : K.orange} strokeWidth={2.2} />
        <circle cx={s.x(st.S)} cy={s.y(v)} r={4.5} fill="#fff" stroke={K.ink} strokeWidth={1.5} />
      </svg>
    );
  } else if (st.plot === "lb") {
    const H = Math.round(Math.min(320, Math.max(220, W * 0.42)));
    const L0 = lbLine(base);
    const L1 = lbLine(k);
    const xMin = Math.min(-1.2, L1.xInt * 1.15, L0.xInt * 1.15);
    const xMax = 3;
    const yMax = Math.max(L0.slope * xMax + L0.yInt, L1.slope * xMax + L1.yInt) * 1.1;
    const s = makeScale({ x: 0, y: 0, w: W, h: H }, { l: 50, r: 16, t: 22, b: 32 }, [xMin, xMax], [0, yMax]);
    const line = (L: { slope: number; yInt: number; xInt: number }) => pathOf([[s.x(L.xInt), s.y(0)], [s.x(xMax), s.y(L.slope * xMax + L.yInt)]]);
    const pts = [0.4, 0.6, 1, 1.5, 2.5, 5].map((S) => [1 / S, 1 / mm(S, k)] as const);
    const yt = ticks(0, yMax, 4);
    plot = (
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("라인웨버–버크 그래프", "Lineweaver–Burk plot")}>
        <Axes s={{ ...s, l: s.x(0) }} xt={[]} yt={yt.map((y) => [y, y.toFixed(yMax < 0.1 ? 3 : 2)])} grid={false} />
        <line x1={s.l} x2={s.r} y1={s.b} y2={s.b} stroke={K.ink} />
        {ticks(xMin, xMax, 5).map((x) => (
          <g key={x}>
            <line x1={s.x(x)} x2={s.x(x)} y1={s.b} y2={s.b + 3} stroke={K.ink} />
            <text x={s.x(x)} y={s.b + 14} textAnchor="middle" style={{ fontSize: 11, fill: K.grey }}>
              {String(Math.round(x * 10) / 10).replace("-", "−")}
            </text>
          </g>
        ))}
        <text x={s.r} y={s.b - 6} textAnchor="end" style={{ fontSize: 11.5, fill: K.ink }}>
          1/[S]
        </text>
        <text x={s.x(0) + 5} y={s.t - 6} style={{ fontSize: 11.5, fill: K.ink }}>
          1/v
        </text>
        {st.inh !== "none" && <path d={line(L0)} stroke={K.grey} strokeWidth={1.5} strokeDasharray="5 4" fill="none" />}
        <path d={line(L1)} stroke={st.inh === "none" ? K.blue : K.orange} strokeWidth={2.2} fill="none" />
        {pts.map(([x, y], i) => (x <= xMax ? <circle key={i} cx={s.x(x)} cy={s.y(y)} r={3.5} fill="#fff" stroke={st.inh === "none" ? K.blue : K.orange} strokeWidth={1.5} /> : null))}
        {/* 절편 */}
        <circle cx={s.x(L1.xInt)} cy={s.y(0)} r={3} fill={K.ink} />
        <text x={s.x(L1.xInt)} y={s.b - 8} textAnchor="middle" style={{ fontSize: 11.5, fill: K.ink }}>
          −1/Km
        </text>
        <circle cx={s.x(0)} cy={s.y(L1.yInt)} r={3} fill={K.ink} />
        <text x={s.x(0) - 6} y={s.y(L1.yInt) - 6} textAnchor="end" style={{ fontSize: 11.5, fill: K.ink }}>
          1/Vmax
        </text>
      </svg>
    );
  } else {
    const pw = nar ? W : Math.floor(W / 2);
    const H = Math.round(nar ? 200 : 240);
    const sT = makeScale({ x: 0, y: 0, w: pw, h: H }, { l: 38, r: 12, t: 22, b: 32 }, [0, 70], [0, 1.1]);
    const sP = makeScale({ x: 0, y: 0, w: pw, h: H }, { l: 38, r: 12, t: 22, b: 32 }, [0, 14], [0, 1.1]);
    const tCurve = pathOf(Array.from({ length: 141 }, (_, i) => i * 0.5).map((T) => [sT.x(T), sT.y(tempActivity(T, enzK.Tm))]));
    const yt: Array<[number, string]> = [
      [0, "0"],
      [0.5, "0.5"],
      [1, "1"],
    ];
    const opt = optimumTemp(enzK.Tm);
    plot = (
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center" }}>
        <svg width={pw} height={H} style={{ display: "block" }} role="img" aria-label={tr("온도에 따른 활성", "Activity against temperature")}>
          <Axes s={sT} xt={[0, 20, 40, 60].map((x) => [x, String(x)])} yt={yt} xName={tr("온도 (°C)", "Temperature (°C)")} yName={tr("상대 활성", "Relative activity")} />
          <line x1={sT.x(opt)} x2={sT.x(opt)} y1={sT.y(1)} y2={sT.b} stroke={K.grey} strokeDasharray="3 3" />
          <path d={tCurve} fill="none" stroke={K.red} strokeWidth={2.2} />
          <circle cx={sT.x(st.T)} cy={sT.y(tempActivity(st.T, enzK.Tm))} r={4.5} fill="#fff" stroke={K.ink} strokeWidth={1.5} />
        </svg>
        <svg width={pw} height={H} style={{ display: "block" }} role="img" aria-label={tr("pH에 따른 활성", "Activity against pH")}>
          <Axes s={sP} xt={[0, 2, 4, 6, 8, 10, 12, 14].map((x) => [x, String(x)])} yt={yt} xName="pH" yName={tr("상대 활성", "Relative activity")} />
          {ENZYMES.map((e) => (
            <path key={e.key} d={pathOf(Array.from({ length: 141 }, (_, i) => i * 0.1).map((p) => [sP.x(p), sP.y(phActivity(p, e))]))} fill="none" stroke={e.key === "pepsin" ? K.purple : e.key === "amylase" ? K.teal : K.gold} strokeWidth={e.key === st.enz ? 2.4 : 1.2} strokeOpacity={e.key === st.enz ? 1 : 0.45} />
          ))}
          <circle cx={sP.x(st.pH)} cy={sP.y(phActivity(st.pH, enzK))} r={4.5} fill="#fff" stroke={K.ink} strokeWidth={1.5} />
        </svg>
      </div>
    );
  }

  const act = tempActivity(st.T, enzK.Tm) * phActivity(st.pH, enzK);
  return (
    <div>
      <Molecules W={W} st={st} k={k} />
      <Pills
        label={tr("그래프", "Graph")}
        value={st.plot}
        onChange={(v) => set({ plot: v }, true, tr("그래프 바꾸기", "Change graph"))}
        options={[
          { v: "mm", label: tr("속도 곡선", "Rate curve") },
          { v: "lb", label: tr("라인웨버–버크", "Lineweaver–Burk") },
          { v: "tp", label: tr("온도·pH", "Temperature & pH") },
        ]}
      />
      <div style={{ marginTop: 6 }}>{plot}</div>
      {st.plot !== "tp" ? (
        <>
          <KeyRow
            items={[
              { color: K.green, label: tr("기질", "Substrate"), dot: true },
              { color: K.purple, label: tr("생성물", "Product"), dot: true },
              ...(st.inh !== "none" ? [{ color: K.orange, label: tr("저해제", "Inhibitor"), dot: true }, { color: K.grey, label: tr("저해제 없음", "No inhibitor"), dash: true }] : []),
            ]}
          />
          <Readout>
            {"Vmax "}
            <Num>{k.Vmax.toFixed(0)}</Num>
            {" · Km "}
            <Num>{k.Km.toFixed(2)}</Num>
            {" mM · v "}
            <Num color={K.blue}>{mm(st.S, k).toFixed(1)}</Num>
          </Readout>
          <Pills
            label={tr("저해제", "Inhibitor")}
            value={st.inh}
            onChange={(v) => set({ inh: v }, true, tr("저해제 바꾸기", "Change inhibitor"))}
            options={[
              { v: "none", label: tr("저해제 없음", "No inhibitor") },
              { v: "comp", label: tr("경쟁적", "Competitive") },
              { v: "noncomp", label: tr("비경쟁적", "Non-competitive") },
            ]}
          />
          <SliderBox interactive={interactive} width={W}>
            <Slide label="[S]" name={tr("기질 농도", "Substrate concentration")} value={st.S} min={0.2} max={S_MAX} step={0.2} show={`${st.S.toFixed(1)} mM`} onSlide={(v, d) => set({ S: v }, d, tr("기질 농도", "Substrate concentration"))} />
            <Slide label="Vmax" name="Vmax" value={st.Vmax} min={20} max={150} step={1} show={st.Vmax.toFixed(0)} onSlide={(v, d) => set({ Vmax: v }, d, "Vmax")} />
            <Slide label="Km" name="Km" value={st.Km} min={0.5} max={8} step={0.1} show={`${st.Km.toFixed(1)} mM`} onSlide={(v, d) => set({ Km: v }, d, "Km")} />
            {st.inh !== "none" && <Slide label="[I]" name={tr("저해제 농도", "Inhibitor concentration")} value={st.I} min={0} max={10} step={0.1} show={`${st.I.toFixed(1)} mM`} onSlide={(v, d) => set({ I: v }, d, tr("저해제 농도", "Inhibitor concentration"))} />}
          </SliderBox>
        </>
      ) : (
        <>
          <Readout>
            {lab("활성 ", "Activity ")}
            <Num color={K.blue}>{(act * 100).toFixed(0)}%</Num>
            {lab(" · 최적 온도 ", " · optimum ")}
            <Num>{optimumTemp(enzK.Tm).toFixed(0)} °C</Num>
          </Readout>
          <Pills
            label={tr("효소", "Enzyme")}
            value={st.enz}
            onChange={(v) => set({ enz: v }, true, tr("효소 바꾸기", "Change enzyme"))}
            options={ENZYMES.map((e) => ({ v: e.key, label: tr(e.ko, e.en) }))}
          />
          <SliderBox interactive={interactive} width={W}>
            <Slide label="T" name={tr("온도", "Temperature")} value={st.T} min={0} max={70} step={1} show={`${st.T} °C`} onSlide={(v, d) => set({ T: v }, d, tr("온도", "Temperature"))} />
            <Slide label="pH" name="pH" value={st.pH} min={0} max={14} step={0.1} show={st.pH.toFixed(1)} onSlide={(v, d) => set({ pH: v }, d, "pH")} />
          </SliderBox>
        </>
      )}
      <Note>
        {st.plot === "tp"
          ? tr(
              "온도가 오르면 분자가 빨리 움직여 반응이 빨라지지만, 너무 뜨거우면 효소 단백질의 입체 구조가 풀려(변성) 활성이 급히 떨어진다. 효소마다 일하는 곳의 pH에 맞는 최적 pH가 있다: 위의 펩신 ≈2, 입의 아밀레이스 ≈7, 작은창자의 트립신 ≈8.",
              "Warmer means faster-moving molecules and faster reactions, until the enzyme's 3D shape unfolds (denatures) and activity collapses. Each enzyme has an optimum pH that matches where it works: pepsin in the stomach ≈2, salivary amylase ≈7, trypsin in the small intestine ≈8.",
            )
          : st.inh === "comp"
            ? tr(
                "경쟁적 저해제는 기질과 모양이 비슷해 활성 부위를 두고 기질과 다툰다. 기질을 아주 많이 넣으면 이길 수 있어 Vmax는 그대로, Km만 커진다 (라인웨버–버크에서 y절편이 같다).",
                "A competitive inhibitor looks like the substrate and competes for the active site. Enough substrate outcompetes it, so Vmax stays the same and only Km rises (same y-intercept on the Lineweaver–Burk plot).",
              )
            : st.inh === "noncomp"
              ? tr(
                  "비경쟁적 저해제는 활성 부위가 아닌 다른 자리(알로스테릭 자리)에 붙어 활성 부위 모양을 바꾼다. 기질을 늘려도 되찾을 수 없어 Vmax가 줄고 Km은 그대로 (x절편이 같다).",
                  "A non-competitive inhibitor binds elsewhere (an allosteric site) and distorts the active site. More substrate can't undo it, so Vmax falls while Km stays put (same x-intercept).",
                )
              : tr(
                  "효소는 기질과 결합해 효소–기질 복합체를 만든 뒤 생성물을 내놓고 다시 쓰인다. 기질이 많아지면 모든 효소가 바빠져 속도가 Vmax에 다가간다. Km은 속도가 Vmax의 절반일 때 기질 농도로, 작을수록 기질과 잘 붙는다.",
                  "An enzyme binds its substrate, forms an enzyme–substrate complex, releases product and is reused. With plenty of substrate every enzyme is busy and the rate approaches Vmax. Km is the substrate concentration at half Vmax; smaller Km means tighter binding.",
                )}
      </Note>
    </div>
  );
}

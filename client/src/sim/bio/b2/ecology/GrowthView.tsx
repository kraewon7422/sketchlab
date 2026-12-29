import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Axes, Controls, K, KeyRow, makeScale, narrow, Note, Num, PlayBtn, Readout, ResetBtn, Slide, SliderBox, ticks, useTick, type ViewProps } from "../kit";
import { expN, inflectionT, logisticN, logisticRate } from "./growth";
import { GrowthDefaults, type GrowthState } from "./state";

const J = K.orange;
const S = K.blue;

export default function GrowthView({ st, set, W, interactive }: ViewProps<GrowthState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const nar = narrow(W);
  const H = Math.round(Math.min(W * (nar ? 0.85 : 0.5), 360));
  const { r, K: cap, N0 } = st;
  const tEnd = Math.max(4, Math.log(((cap - N0) / N0) * 60) / r);
  const yMax = cap * 1.5;
  const s = makeScale({ x: 0, y: 0, w: W, h: H }, { l: 46, r: 14, t: 22, b: 34 }, [0, tEnd], [0, yMax]);
  const n = 160;
  const tAt = (i: number) => (i / n) * tEnd;
  const logi: Array<[number, number]> = [];
  const expo: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) logi.push([s.x(tAt(i)), s.y(logisticN(N0, r, cap, tAt(i)))]);
  const tTop = Math.log(yMax / N0) / r; // J 곡선이 그림 위로 나가는 시각
  for (let i = 0; i <= n; i++) {
    const t = Math.min(tAt(i), tTop);
    expo.push([s.x(t), s.y(expN(N0, r, t))]);
    if (t >= tTop) break;
  }
  const pts = (a: Array<[number, number]>) => a.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  // 환경 저항: J 곡선과 S 곡선 사이 (J가 위로 나갈 때까지)
  const tcut = Math.log(yMax / N0) / r;
  const resist: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.min(tAt(i), tcut);
    resist.push([s.x(t), s.y(Math.min(yMax, expN(N0, r, t)))]);
    if (t >= tcut) break;
  }
  const back: Array<[number, number]> = [];
  for (let i = resist.length - 1; i >= 0; i--) {
    const t = Math.min(tAt(i), tcut);
    back.push([s.x(t), s.y(logisticN(N0, r, cap, t))]);
  }
  const ti = inflectionT(N0, r, cap);

  const [play, setPlay] = useState(false);
  const [cur, setCur] = useState(0.35);
  useTick(play, root, (dt) => setCur((c) => (c + dt / 8) % 1));
  const tc = cur * tEnd;
  const nL = logisticN(N0, r, cap, tc);
  const nJ = expN(N0, r, tc);

  // 작은 그림: dN/dt – N
  const iw = Math.min(W * 0.34, 190);
  const ih = Math.min(H * 0.34, 110);
  const ix = s.l + 8; // 왼쪽 위 — 두 곡선이 지나지 않는 빈 곳
  const iy = s.t + 2;
  const rMax = (r * cap) / 4;
  const is = makeScale({ x: ix, y: iy, w: iw, h: ih }, { l: 6, r: 4, t: 14, b: 12 }, [0, cap], [0, rMax * 1.15]);
  const rate: Array<[number, number]> = [];
  for (let i = 0; i <= 60; i++) {
    const N = (i / 60) * cap;
    rate.push([is.x(N), is.y(logisticRate(N, r, cap))]);
  }

  const done = (k: keyof GrowthState, name: string) => (v: number, d: boolean) => set({ [k]: v } as Partial<GrowthState>, d, name);
  return (
    <div ref={root}>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("J자 곡선과 S자 곡선", "J-shaped and S-shaped growth curves")}>
        <Axes s={s} xt={ticks(0, tEnd, nar ? 4 : 6).map((v) => [v, v.toFixed(0)])} yt={ticks(0, yMax, 4).map((v) => [v, v.toFixed(0)])} xName={tr("시간", "time")} yName={tr("개체 수 N", "population N")} />
        <path d={pts(resist) + pts(back).replace("M", "L") + "Z"} fill={K.orange} fillOpacity={0.1} />
        <line x1={s.l} x2={s.r} y1={s.y(cap)} y2={s.y(cap)} stroke={K.ink} strokeDasharray="6 4" strokeWidth={1} />
        <text x={s.r - 4} y={s.y(cap) - 5} textAnchor="end" style={{ fontSize: 12, fill: K.ink }}>
          K
        </text>
        <path d={pts(expo)} fill="none" stroke={J} strokeWidth={2} />
        <path d={pts(logi)} fill="none" stroke={S} strokeWidth={2} />
        {ti > 0 && ti < tEnd && (
          <g>
            <line x1={s.x(ti)} x2={s.x(ti)} y1={s.y(cap / 2)} y2={s.b} stroke={S} strokeOpacity={0.4} strokeDasharray="3 3" />
            <circle cx={s.x(ti)} cy={s.y(cap / 2)} r={3.5} fill="#fff" stroke={S} strokeWidth={1.5} />
            <text x={s.x(ti) - 7} y={s.y(cap / 2) - 6} textAnchor="end" style={{ fontSize: 11.5, fill: S }}>
              K/2
            </text>
          </g>
        )}
        <line x1={s.x(tc)} x2={s.x(tc)} y1={s.t} y2={s.b} stroke={K.grey} strokeDasharray="3 3" />
        {nJ <= yMax && <circle cx={s.x(tc)} cy={s.y(nJ)} r={4} fill={J} />}
        <circle cx={s.x(tc)} cy={s.y(nL)} r={4} fill={S} />
        {/* dN/dt 작은 그림 */}
        <rect x={ix} y={iy} width={iw} height={ih} fill="#fff" stroke={K.line} rx={6} />
        <line x1={is.l} x2={is.r} y1={is.b} y2={is.b} stroke={K.grey} />
        <path d={pts(rate)} fill="none" stroke={S} strokeWidth={1.5} />
        <circle cx={is.x(Math.min(nL, cap))} cy={is.y(logisticRate(Math.min(nL, cap), r, cap))} r={3} fill={S} />
        <text x={ix + 6} y={iy + 12} style={{ fontSize: 11, fill: K.ink }}>
          dN/dt
        </text>
        <text x={is.r} y={is.b + 10} textAnchor="end" style={{ fontSize: 10.5, fill: K.grey }}>
          N → K
        </text>
      </svg>
      <KeyRow
        items={[
          { color: J, label: tr("J자 (지수 성장)", "J curve (exponential)") },
          { color: S, label: tr("S자 (로지스틱)", "S curve (logistic)") },
          { color: "rgba(226,115,63,0.35)", label: tr("환경 저항", "Environmental resistance"), dot: true },
        ]}
      />
      <Readout>
        {"t = "}
        <Num>{tc.toFixed(1)}</Num>
        {" · J "}
        <Num color={J}>{nJ > 1e5 ? nJ.toExponential(1) : nJ.toFixed(0)}</Num>
        {" · S "}
        <Num color={S}>{nL.toFixed(0)}</Num>
        {tr(" · 증가 속도 ", " · growth rate ")}
        <Num>{logisticRate(nL, r, cap).toFixed(1)}</Num>
      </Readout>
      <Controls>
        <PlayBtn on={play} onClick={() => setPlay(!play)} disabled={!interactive} />
        <ResetBtn disabled={!interactive} onClick={() => (setPlay(false), setCur(0), set({ ...GrowthDefaults }, true, tr("처음 값으로", "Reset values")))} />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label="r" name={tr("내적 증가율", "Intrinsic growth rate")} value={r} min={0.1} max={1.2} step={0.05} show={r.toFixed(2)} onSlide={done("r", tr("증가율", "Growth rate"))} />
        <Slide label="K" name={tr("환경 수용력", "Carrying capacity")} value={cap} min={100} max={1000} step={10} show={cap.toFixed(0)} onSlide={done("K", tr("환경 수용력", "Carrying capacity"))} />
        <Slide label="N₀" name={tr("처음 개체 수", "Starting population")} value={N0} min={2} max={100} step={1} show={N0.toFixed(0)} onSlide={done("N0", tr("처음 개체 수", "Starting population"))} />
      </SliderBox>
      <Note>
        {tr(
          "먹이·공간이 무한하면 개체 수는 J자로 끝없이 늘지만, 실제로는 먹이 부족·천적·질병 같은 환경 저항(주황 칸) 때문에 S자를 그리며 환경 수용력 K에 머문다. 증가 속도 dN/dt = rN(1 − N/K)는 N = K/2일 때 가장 빠르다 (오른쪽 아래 작은 그림).",
          "With unlimited food and space a population grows in a J curve forever. Real ones meet environmental resistance (shaded) — food shortage, predators, disease — and level off in an S curve at the carrying capacity K. The growth rate dN/dt = rN(1 − N/K) peaks at N = K/2 (small chart).",
        )}
      </Note>
    </div>
  );
}

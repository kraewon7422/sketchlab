import { Shuffle } from "lucide-react";
import { useMemo, useRef, useState, type ReactElement } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { btn, Controls, Num, Pills, Readout, SliderBox } from "../theorem/kit";
import { BLUE, GREEN, GREY, GRID, INK, ORANGE, PlayBtn, PURPLE, small } from "./kit";
import { fates, hwGenotypes, meanHet, simulate, type HwParams } from "./hw";
import type { HwState, ViewProps } from "./state";

/**
 * 하디–바인베르크 · 유전적 부동 — 같은 조건의 집단 여러 개가 세대마다 대립유전자 A의 빈도 p를 어떻게 바꾸는지.
 * 굵은 주황 점선 = 부동 없는 기대(하디–바인베르크 + 선택·돌연변이·이주), 가는 선 = 집단마다 실제(무작위 표본). 계산은 hw.ts.
 */

const LINE_COLORS = ["#2563EB", "#2FA37A", "#E2733F", "#8B5FBF", "#DC4A3F", "#0EA5B7", "#B5487A", "#6B8E23", "#C27C0E", "#4B5563"];

/** 집단 크기 슬라이더: 0~1 → 5~2000 (로그) */
const nFrom = (u: number) => Math.round(5 * 400 ** u);
const uFrom = (N: number) => Math.log(N / 5) / Math.log(400);

export function HwView({ W, interactive, st, set }: ViewProps<HwState>): ReactElement {
  const P: HwParams = { p0: st.p0, N: st.N, gens: st.gens, reps: st.reps, s: st.s, h: st.h, u: st.u, m: st.m, pm: st.pm, event: st.event, Nb: st.Nb, seed: st.seed };
  const run = useMemo(() => simulate(P), [st.p0, st.N, st.gens, st.reps, st.s, st.h, st.u, st.m, st.pm, st.event, st.Nb, st.seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const [play, setPlay] = useState(false);
  const shownRef = useRef(st.shown);
  shownRef.current = st.shown;
  useLoop(play, (dt) => {
    const g = shownRef.current + dt * Math.max(20, st.gens / 5);
    if (g >= st.gens) {
      setPlay(false);
      set({ shown: st.gens }, true, tr("세대 재생", "Play generations"));
      return;
    }
    set({ shown: g }, false, "");
  });
  const G = Math.min(st.gens, Math.floor(st.shown));
  const H = Math.round(Math.min(Math.max(W * 0.5, 220), 330));
  const pad = { l: 34, r: 12, t: 10, b: 24 };
  const gx = (g: number) => pad.l + (g / st.gens) * (W - pad.l - pad.r);
  const gy = (p: number) => pad.t + (1 - p) * (H - pad.t - pad.b);
  const path = (L: Float32Array, upto: number) => {
    const step = Math.max(1, Math.floor(st.gens / 300));
    const pts: string[] = [];
    for (let g = 0; g <= upto; g += step) pts.push(`${gx(g).toFixed(1)},${gy(L[g]!).toFixed(1)}`);
    if (upto % step) pts.push(`${gx(upto).toFixed(1)},${gy(L[upto]!).toFixed(1)}`);
    return pts.join(" ");
  };
  const g0 = Math.round(st.gens / 3);
  const graph = (
    <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("세대별 대립유전자 빈도", "Allele frequency by generation")}>
      {st.event === "bottleneck" && <rect x={gx(g0)} y={pad.t} width={Math.max(2, gx(g0 + 5) - gx(g0))} height={H - pad.t - pad.b} fill={PURPLE} fillOpacity={0.12} />}
      {[0, 0.25, 0.5, 0.75, 1].map((p) => (
        <g key={p}>
          <line x1={pad.l} x2={W - pad.r} y1={gy(p)} y2={gy(p)} stroke={GRID} />
          <text x={pad.l - 5} y={gy(p) + 4} textAnchor="end" style={small}>
            {p}
          </text>
        </g>
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <text key={f} x={gx(f * st.gens)} y={H - 6} textAnchor={f === 1 ? "end" : f === 0 ? "start" : "middle"} style={small}>
          {Math.round(f * st.gens)}
        </text>
      ))}
      <text x={pad.l + 4} y={pad.t + 12} style={{ ...small, fill: INK, fontStyle: "italic" }}>
        p
      </text>
      {run.lines.map((L, i) => (
        <polyline key={i} points={path(L, G)} fill="none" stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeOpacity={st.reps > 20 ? 0.45 : 0.75} strokeWidth={st.reps > 20 ? 1 : 1.4} strokeLinejoin="round" />
      ))}
      <polyline points={path(run.expect, st.gens)} fill="none" stroke={ORANGE} strokeWidth={2.4} strokeDasharray="6 4" />
    </svg>
  );

  // 지금 세대의 평균 p로 유전자형 막대
  const meanP = run.lines.reduce((a, L) => a + L[G]!, 0) / Math.max(1, run.lines.length);
  const [AA, Aa, aa] = hwGenotypes(meanP);
  const bw = Math.min(W - 24, 480);
  const geno = (
    <svg width={bw} height={30} style={{ display: "block", margin: "6px auto 0" }} role="img" aria-label={tr("유전자형 비율", "Genotype frequencies")}>
      {(
        [
          [AA, "AA", BLUE],
          [Aa, "Aa", GREEN],
          [aa, "aa", ORANGE],
        ] as const
      ).reduce<{ x: number; els: ReactElement[] }>(
        (acc, [f, name, col]) => {
          const w = f * bw;
          acc.els.push(
            <g key={name}>
              <rect x={acc.x} y={2} width={Math.max(0, w - 1)} height={24} rx={4} fill={col} fillOpacity={0.8} />
              {w > 24 && (
                <text x={acc.x + w / 2} y={18} textAnchor="middle" fontSize={11.5} fill="#fff" fontWeight={600}>
                  {w > 54 ? `${name} ${Math.round(f * 100)}%` : name}
                </text>
              )}
            </g>,
          );
          acc.x += w;
          return acc;
        },
        { x: 0, els: [] },
      ).els}
    </svg>
  );
  const f = fates(run, G);
  const H0 = 2 * (st.event === "founder" ? st.p0 : st.p0) * (1 - st.p0);
  const expH = H0 * (1 - 1 / (2 * st.N)) ** G;

  const sl = (label: string, name: string, key: keyof HwState, min: number, max: number, step: number, show: string, value = st[key] as number) => (
    <Slider key={key} label={label} name={name} value={value} min={min} max={max} step={step} show={show} onSlide={(v, done) => set({ [key]: v, shown: st.gens } as Partial<HwState>, done, name)} />
  );
  return (
    <div>
      {graph}
      {geno}
      <Readout>
        {tr("세대 ", "Gen ")}
        <Num>{G}</Num>
        {" · p̄ "}
        <Num>{meanP.toFixed(2)}</Num>
        {tr(" · 고정 ", " · fixed ")}
        <Num color={BLUE}>{f.fixed}</Num>
        {tr(" · 소실 ", " · lost ")}
        <Num color={ORANGE}>{f.lost}</Num>
        {" · H̄ "}
        <Num>{meanHet(run, G).toFixed(2)}</Num>
        {st.s === 0 && st.u === 0 && st.m === 0 && st.event === "none" && <span style={{ color: GREY }}>{` (${tr("기대", "expected")} ${expH.toFixed(2)})`}</span>}
      </Readout>
      <Pills
        value={st.panel}
        options={[
          { v: "basic", label: tr("집단", "Population") },
          { v: "select", label: tr("자연 선택", "Selection") },
          { v: "flow", label: tr("돌연변이·이주", "Mutation & migration") },
        ]}
        onChange={(v) => set({ panel: v }, true, tr("조절 묶음", "Controls"))}
      />
      <SliderBox interactive={interactive} width={W - 24}>
        {st.panel === "basic" && (
          <>
            {sl("p₀", tr("처음 A 빈도", "Starting A frequency"), "p0", 0.01, 0.99, 0.01, st.p0.toFixed(2))}
            <Slider label="N" name={tr("집단 크기", "Population size")} value={uFrom(st.N)} min={0} max={1} step={0.01} show={`${st.N}`} onSlide={(v, done) => set({ N: nFrom(v), shown: st.gens }, done, tr("집단 크기", "Population size"))} />
            {sl("#", tr("집단 수", "Populations"), "reps", 1, 50, 1, `${st.reps}`)}
            {sl("t", tr("세대 수", "Generations"), "gens", 20, 500, 10, `${st.gens}`)}
          </>
        )}
        {st.panel === "select" && (
          <>
            {sl("s", tr("aa에 대한 선택 계수", "Selection against aa"), "s", 0, 1, 0.01, st.s.toFixed(2))}
            {sl("h", tr("우성도 (Aa의 불리함)", "Dominance of the cost (Aa)"), "h", 0, 1, 0.05, st.h.toFixed(2))}
          </>
        )}
        {st.panel === "flow" && (
          <>
            {sl("μ", tr("돌연변이율 A→a", "Mutation rate A→a"), "u", 0, 0.02, 0.0005, st.u.toFixed(4))}
            {sl("m", tr("이주율", "Migration rate"), "m", 0, 0.2, 0.005, st.m.toFixed(3))}
            {sl("pₘ", tr("이주자의 A 빈도", "Migrants' A frequency"), "pm", 0, 1, 0.01, st.pm.toFixed(2))}
          </>
        )}
      </SliderBox>
      <Pills
        value={st.event}
        options={[
          { v: "none", label: tr("사건 없음", "No event") },
          { v: "bottleneck", label: tr("병목", "Bottleneck") },
          { v: "founder", label: tr("창시자", "Founder") },
        ]}
        onChange={(v) => set({ event: v, shown: st.gens }, true, tr("집단 사건", "Population event"))}
      />
      {st.event !== "none" && (
        <SliderBox interactive={interactive} width={W - 24}>
          {sl("Nᵦ", st.event === "bottleneck" ? tr("병목 때 개체 수", "Bottleneck size") : tr("창시자 수", "Founders"), "Nb", 2, 50, 1, `${st.Nb}`)}
        </SliderBox>
      )}
      <Controls>
        <PlayBtn
          on={play}
          interactive={interactive}
          label={tr("세대 재생", "Play")}
          onClick={() => {
            if (play) {
              setPlay(false);
              set({}, true, tr("세대 재생", "Play generations"));
            } else {
              set({ shown: 0 }, false, "");
              setPlay(true);
            }
          }}
        />
        <button type="button" style={btn} disabled={!interactive} onClick={() => (setPlay(false), set({ seed: st.seed + 1, shown: st.gens }, true, tr("다시 뽑기", "Resample")))}>
          <Shuffle size={14} /> {tr("다시 뽑기", "Resample")}
        </button>
      </Controls>
      <Note>
        {tr(
          "무작위 교배를 하고 아무 힘도 없으면 p는 그대로이고 유전자형은 p² : 2pq : q²로 유지된다(하디–바인베르크 평형, 주황 점선이 수평). 하지만 실제 집단은 유한해서 세대마다 무작위로 뽑힌 만큼만 다음 세대로 가 p가 흔들린다(유전적 부동) — 작을수록 크게 흔들리고 결국 A가 고정되거나 사라진다. 고정될 확률은 처음 빈도 p₀와 같다. 병목(잠깐 줄었다 회복)과 창시자 효과(몇 개체가 새 집단을 만듦)는 우연만으로 빈도를 크게 바꾼다. 선택·돌연변이·이주는 기대 곡선 자체를 움직인다.",
          "With random mating and no other forces, p stays put and genotypes stay at p² : 2pq : q² (Hardy–Weinberg equilibrium — the orange dashed line is flat). Real populations are finite, so each generation is a random sample of the last and p wanders (genetic drift) — more so in small populations, until A is fixed or lost. The chance A becomes fixed equals its starting frequency p₀. A bottleneck (a brief crash) or a founder event (a few individuals start a new population) can shift frequencies a lot by chance alone. Selection, mutation and migration move the expected curve itself.",
        )}
      </Note>
    </div>
  );
}

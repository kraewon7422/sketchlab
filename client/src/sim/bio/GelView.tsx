import { Shuffle } from "lucide-react";
import { useMemo, useRef, useState, type ReactElement } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { btn, Controls, Num, Pills, Readout, SliderBox } from "../theorem/kit";
import { BLUE, GREEN, GREY, INK, ORANGE, PlayBtn, RED, small, svgXY } from "./kit";
import { fitStandard, makePuzzle, mobility } from "./pcr";
import type { GelState, ViewProps } from "./state";

/**
 * 전기 영동 — DNA 조각이 (−)에서 (+)로, 작을수록 멀리 간다. 사다리로 표준 곡선(log bp ↔ 거리)을 그려 띠 크기를 잰다.
 * 퍼즐: 현장 DNA와 같은 용의자 찾기 · 아이 띠를 엄마와 함께 설명할 수 있는 아빠 찾기 (STR 3자리).
 * 계산은 pcr.ts.
 */

export function GelView({ W, interactive, st, set }: ViewProps<GelState>): ReactElement {
  const pz = useMemo(() => makePuzzle(st.kind, st.seed), [st.kind, st.seed]);
  const [play, setPlay] = useState(false);
  const runRef = useRef(st.run);
  runRef.current = st.run;
  useLoop(play, (dt) => {
    const r = runRef.current + dt / 6;
    if (r >= 1) {
      setPlay(false);
      set({ run: 1 }, true, tr("전기 영동", "Run gel"));
      return;
    }
    set({ run: r }, false, "");
  });
  const svgRef = useRef<SVGSVGElement>(null);
  const nL = pz.lanes.length;
  const H = Math.round(Math.min(Math.max(W * 0.62, 280), 420));
  const pad = { l: 10, r: 10, t: 36, b: 22 };
  const gelX0 = pad.l;
  const gelX1 = W - pad.r;
  const laneW = (gelX1 - gelX0) / nL;
  const wellY = pad.t + 8;
  const gelLen = H - pad.b - wellY - 10;
  const laneX = (i: number) => gelX0 + (i + 0.5) * laneW;
  const bandY = (bp: number) => wellY + 6 + mobility(bp, st.agarose) * st.run * gelLen;
  const ladder = pz.lanes[0]!;
  const ladderPts = ladder.bands.map((bp) => ({ bp, d: mobility(bp, st.agarose) * st.run * gelLen }));
  const fit = fitStandard(ladderPts.filter((p) => p.d > 4));
  const estimate = (d: number) => 10 ** (fit.a + fit.b * d);

  const onTap = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    const [x, y] = svgXY(e, svgRef.current, W, H);
    const li = Math.floor((x - gelX0) / laneW);
    const lane = pz.lanes[li];
    if (!lane) return;
    // 띠를 눌렀나?
    let best: number | null = null;
    let bd = 7;
    for (const bp of lane.bands) {
      const d = Math.abs(bandY(bp) - y);
      if (d < bd) {
        bd = d;
        best = bp;
      }
    }
    if (best !== null && st.run > 0.15) {
      set({ probe: [lane.id, best] }, true, tr("띠 크기 재기", "Measure band"));
      return;
    }
    if (y < wellY + 2 && /^[SF]\d$/.test(lane.id)) set({ pick: lane.id }, true, tr("답 고르기", "Pick answer"));
  };

  const picked = st.pick ? pz.lanes.find((l) => l.id === st.pick) : undefined;
  const correct = picked ? picked.id === pz.answer : false;
  const probeLane = st.probe ? pz.lanes.find((l) => l.id === st.probe![0]) : undefined;
  const probeD = st.probe ? mobility(st.probe[1], st.agarose) * st.run * gelLen : 0;
  const ladderMin = Math.min(...ladder.bands);
  const ladderMax = Math.max(...ladder.bands);
  const lbl = (l: (typeof pz.lanes)[number]) => tr(l.ko, l.en);
  const shortLbl = (l: (typeof pz.lanes)[number]) => (laneW < 62 ? (l.ladder ? "M" : l.id === "E" ? tr("현장", "Scene") : l.id === "M" ? tr("엄마", "Mom") : l.id === "C" ? tr("아이", "Child") : l.id) : lbl(l));

  return (
    <div>
      <svg ref={svgRef} width={W} height={H} style={{ display: "block", touchAction: "manipulation", cursor: interactive ? "pointer" : undefined }} onPointerDown={onTap} role="img" aria-label={tr("아가로스 겔", "Agarose gel")}>
        <rect x={gelX0} y={wellY - 6} width={gelX1 - gelX0} height={H - pad.b - wellY + 6} rx={8} fill="#E9EFF6" stroke="#C9D3E0" />
        <text x={gelX0 + 4} y={wellY - 12} style={{ ...small, fontWeight: 700 }}>
          −
        </text>
        <text x={gelX0 + 4} y={H - 6} style={{ ...small, fontWeight: 700 }}>
          +
        </text>
        {pz.lanes.map((l, i) => {
          const x = laneX(i);
          const sel = st.pick === l.id;
          const isAns = picked && sel;
          return (
            <g key={l.id}>
              {sel && <rect x={x - laneW / 2 + 2} y={wellY - 4} width={laneW - 4} height={H - pad.b - wellY + 2} rx={6} fill={isAns ? (correct ? GREEN : RED) : BLUE} fillOpacity={0.08} />}
              <text x={x} y={pad.t - 14} textAnchor="middle" fontSize={11.5} fontWeight={sel ? 700 : 500} fill={sel ? (correct ? GREEN : RED) : /^[SF]\d$/.test(l.id) ? INK : GREY}>
                {shortLbl(l)}
              </text>
              <rect x={x - laneW * 0.32} y={wellY - 3} width={laneW * 0.64} height={6} rx={1.5} fill="#B8C4D3" />
              {l.bands.map((bp) => {
                const y = bandY(bp);
                const isProbe = st.probe && st.probe[0] === l.id && st.probe[1] === bp;
                return <rect key={bp} x={x - laneW * 0.3} y={y - 2} width={laneW * 0.6} height={l.ladder ? 3 : 4} rx={1.5} fill={isProbe ? ORANGE : l.ladder ? "#5B6472" : "#1E3A6E"} fillOpacity={l.ladder ? 0.75 : 0.9} />;
              })}
            </g>
          );
        })}
        {/* 사다리 크기 (넓을 때만) */}
        {laneW >= 46 &&
          ladder.bands
            .filter((b) => [1517, 1000, 500, 300, 100].includes(b))
            .map((bp) => (
              <text key={bp} x={laneX(0) - laneW * 0.34} y={bandY(bp) + 3.5} textAnchor="end" style={{ ...small, fontSize: 9.5 }}>
                {bp}
              </text>
            ))}
        {st.probe && probeLane && (
          <line x1={gelX0} x2={gelX1} y1={wellY + 6 + probeD} y2={wellY + 6 + probeD} stroke={ORANGE} strokeWidth={0.8} strokeDasharray="4 3" />
        )}
      </svg>
      <Readout style={{ minHeight: 18 }}>
        {picked ? (
          correct ? (
            <b style={{ color: GREEN }}>
              {lbl(picked)} — {tr("맞아요!", "Correct!")}
            </b>
          ) : (
            <b style={{ color: RED }}>
              {lbl(picked)} — {tr("아니에요, 띠를 다시 맞춰 보세요", "Not this one — compare the bands again")}
            </b>
          )
        ) : (
          <span style={{ color: GREY }}>{pz.kind === "crime" ? tr("현장 DNA와 같은 사람의 이름을 두드리세요", "Tap the name whose DNA matches the scene") : tr("아이의 아빠를 찾아 이름을 두드리세요", "Find the child's father and tap the name")}</span>
        )}
      </Readout>
      {st.probe && probeLane && st.run > 0.15 && (
        <Readout style={{ marginTop: 0 }}>
          {lbl(probeLane)}
          {tr(" 띠 ≈ ", " band ≈ ")}
          <Num color={ORANGE}>{Math.round(estimate(probeD))}</Num>
          {" bp"}
          {(st.probe[1] < ladderMin || st.probe[1] > ladderMax) && <span style={{ color: GREY }}>{tr(" (사다리 범위 밖)", " (outside ladder)")}</span>}
          <span style={{ color: GREY }}>
            {tr(" · 표준 곡선 R² ", " · standard curve R² ")}
            {fit.r2.toFixed(3)}
          </span>
        </Readout>
      )}
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="t" name={tr("전기 영동 시간", "Run time")} value={st.run} min={0} max={1} step={0.01} show={`${Math.round(st.run * 100)}%`} onSlide={(v, done) => (setPlay(false), set({ run: v }, done, tr("전기 영동", "Run gel")))} />
        <Slider label="%" name={tr("아가로스 농도", "Agarose")} value={st.agarose} min={0.7} max={3} step={0.1} show={`${st.agarose.toFixed(1)}%`} onSlide={(v, done) => set({ agarose: v }, done, tr("아가로스 농도", "Agarose"))} />
      </SliderBox>
      <Controls>
        <PlayBtn
          on={play}
          interactive={interactive}
          label={tr("전기 영동", "Run")}
          onClick={() => {
            if (play) {
              setPlay(false);
              set({}, true, tr("전기 영동", "Run gel"));
            } else {
              if (st.run >= 0.999) set({ run: 0 }, false, "");
              setPlay(true);
            }
          }}
        />
        <button type="button" style={btn} disabled={!interactive} onClick={() => (setPlay(false), set({ seed: st.seed + 1, pick: "", probe: null, run: 0 }, true, tr("새 문제", "New puzzle")))}>
          <Shuffle size={14} /> {tr("새 문제", "New puzzle")}
        </button>
      </Controls>
      <Pills
        value={st.kind}
        options={[
          { v: "crime", label: tr("범인 찾기", "Crime scene") },
          { v: "paternity", label: tr("친자 확인", "Paternity") },
        ]}
        onChange={(v) => (setPlay(false), set({ kind: v, pick: "", probe: null }, true, tr("문제 종류", "Puzzle type")))}
      />
      <Note>
        {tr(
          "DNA는 인산기 때문에 음전하라 (+)극으로 끌려가고, 겔의 그물 사이를 작은 조각일수록 쉽게 빠져나가 멀리 간다. 이동 거리는 log(크기)에 거의 직선이라, 크기를 아는 사다리(M)로 표준 곡선을 그려 모르는 띠의 크기를 잰다(띠를 두드려 보세요). DNA 지문은 사람마다 반복 횟수가 다른 STR 자리를 PCR로 늘려 비교한다. 아이의 띠는 자리마다 하나는 엄마, 하나는 아빠에게서 온다. 아가로스가 진할수록 작은 조각이 잘 갈린다.",
          "DNA is negatively charged (phosphate groups), so it moves toward the + electrode, and smaller pieces slip through the gel mesh faster and travel further. Distance is nearly linear in log(size), so a ladder (M) of known sizes gives a standard curve to size unknown bands — tap a band. DNA fingerprinting compares STR loci, whose repeat counts differ between people, after PCR. At each locus a child has one band from the mother and one from the father. Denser agarose separates small fragments better.",
        )}
      </Note>
    </div>
  );
}

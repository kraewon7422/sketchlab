import { Flame } from "lucide-react";
import { useMemo, useRef, useState, type ReactElement } from "react";
import { getLang, tr } from "../../../../i18n";
import { Axes, btn, Controls, FONT, K, makeScale, narrow, Note, Num, Pills, PlayBtn, Readout, rng, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import type { SuccessionState } from "./state";
import { cover, dominant, groundLight, soilDepth, STAGES, type Kind } from "./succession";

/** 생태계 천이 — 해마다 바뀌는 풍경 + 단계별 덮개 그래프 (계산은 succession.ts) */

const YEARS = 300;
const SLOTS = [50, 50, 90, 30, 24, 22];

interface Item {
  stage: number;
  i: number;
  x: number;
  y: number;
  s: number;
}

export default function SuccessionView({ st, set, W, interactive }: ViewProps<SuccessionState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const nar = narrow(W);
  const H = Math.round(nar ? W * 0.72 : Math.min(W * 0.42, 330));
  const en = getLang() === "en";
  const year = st.year;
  const c = cover(st.kind, year);
  const soil = soilDepth(st.kind, year);
  const light = groundLight(st.kind, year);
  const dom = dominant(st.kind, year);

  const [play, setPlay] = useState(false);
  const yr = useRef(year);
  yr.current = year;
  useTick(play, root, (dt) => {
    const y = yr.current + dt * 22;
    if (y >= YEARS) {
      setPlay(false);
      set({ year: YEARS }, true, tr("천이 재생", "Play succession"));
      return;
    }
    set({ year: y }, false, "");
  });
  const togglePlay = () => {
    if (play) {
      setPlay(false);
      set({ year: Math.round(yr.current) }, true, tr("천이 재생", "Play succession"));
    } else {
      if (yr.current >= YEARS - 1) set({ year: 0 }, false, "");
      setPlay(true);
    }
  };

  // 풍경 요소 (시드 고정, 뒤 → 앞 순서)
  const groundY = 0.55;
  const items = useMemo(() => {
    const r = rng(st.seed * 7919 + 13);
    const out: Item[] = [];
    SLOTS.forEach((n, stage) => {
      for (let i = 0; i < n; i++) out.push({ stage, i, x: 0.02 + r() * 0.96, y: groundY + 0.04 + r() * 0.32, s: 0.75 + r() * 0.5 });
    });
    return out.sort((a, b) => a.y - b.y);
  }, [st.seed]);

  const drawItem = (it: Item) => {
    const cv = c[it.stage]!;
    if ((it.i + 0.5) / SLOTS[it.stage]! >= cv) return null;
    const x = it.x * W;
    const y = it.y * H;
    const k = it.s * (nar ? 0.75 : 1) * (0.55 + 0.45 * Math.min(1, cv * 1.6));
    const col = STAGES[it.stage]!.color;
    switch (it.stage) {
      case 0: // 지의류 — 바위 위 얼룩
        return <ellipse key={`${it.stage}-${it.i}`} cx={x} cy={y} rx={7 * k} ry={3 * k} fill={col} fillOpacity={0.75} />;
      case 1: // 이끼
        return <ellipse key={`${it.stage}-${it.i}`} cx={x} cy={y} rx={9 * k} ry={4 * k} fill={col} fillOpacity={0.85} />;
      case 2: // 풀
        return (
          <path key={`${it.stage}-${it.i}`} d={`M${x - 5 * k},${y} Q${x - 4 * k},${y - 10 * k} ${x - 7 * k},${y - 16 * k} M${x},${y} L${x},${y - 18 * k} M${x + 5 * k},${y} Q${x + 4 * k},${y - 10 * k} ${x + 8 * k},${y - 15 * k}`} stroke={col} strokeWidth={2} fill="none" strokeLinecap="round" />
        );
      case 3: // 관목
        return (
          <g key={`${it.stage}-${it.i}`}>
            <circle cx={x - 7 * k} cy={y - 8 * k} r={8 * k} fill={col} />
            <circle cx={x + 6 * k} cy={y - 9 * k} r={9 * k} fill={col} />
            <circle cx={x} cy={y - 15 * k} r={9 * k} fill={col} fillOpacity={0.92} />
          </g>
        );
      case 4: {
        // 소나무 (양수)
        const h = 62 * k;
        return (
          <g key={`${it.stage}-${it.i}`}>
            <rect x={x - 2.5 * k} y={y - h * 0.3} width={5 * k} height={h * 0.3} fill="#7A4E2D" />
            <path d={`M${x},${y - h} L${x - 14 * k},${y - h * 0.48} L${x + 14 * k},${y - h * 0.48} Z M${x},${y - h * 0.8} L${x - 18 * k},${y - h * 0.25} L${x + 18 * k},${y - h * 0.25} Z`} fill={col} />
          </g>
        );
      }
      default: {
        // 참나무 (음수, 극상)
        const h = 70 * k;
        return (
          <g key={`${it.stage}-${it.i}`}>
            <rect x={x - 3.5 * k} y={y - h * 0.42} width={7 * k} height={h * 0.42} fill="#6B4226" />
            <circle cx={x - 12 * k} cy={y - h * 0.62} r={15 * k} fill={col} />
            <circle cx={x + 12 * k} cy={y - h * 0.62} r={15 * k} fill={col} />
            <circle cx={x} cy={y - h * 0.82} r={17 * k} fill={col} />
          </g>
        );
      }
    }
  };

  // 바위 조각 (1차 천이 초기에 보인다)
  const rocks = useMemo(() => {
    const r = rng(st.seed * 31 + 5);
    return Array.from({ length: 16 }, () => ({ x: r(), y: groundY + 0.05 + r() * 0.3, w: 0.05 + r() * 0.08 }));
  }, [st.seed]);

  // 그래프
  const gH = nar ? 170 : 160;
  const gs = makeScale({ x: 0, y: 0, w: W, h: gH }, { l: 36, r: 12, t: 16, b: 30 }, [0, YEARS], [0, 1]);
  const stack = useMemo(() => {
    const N = 120;
    const rows = Array.from({ length: N + 1 }, (_, i) => cover(st.kind, (i / N) * YEARS));
    return STAGES.map((_, si) => {
      const top: string[] = [];
      const bot: string[] = [];
      rows.forEach((cv, i) => {
        const below = cv.slice(0, si).reduce((a, b) => a + b, 0);
        const t = (i / N) * YEARS;
        top.push(`${gs.x(t).toFixed(1)},${gs.y(below + cv[si]!).toFixed(1)}`);
        bot.unshift(`${gs.x(t).toFixed(1)},${gs.y(below).toFixed(1)}`);
      });
      return `M${top.join("L")}L${bot.join("L")}Z`;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.kind, W]);
  const lineOf = (f: (k: Kind, t: number) => number) => {
    const pts: string[] = [];
    for (let i = 0; i <= 100; i++) {
      const t = (i / 100) * YEARS;
      pts.push(`${i ? "L" : "M"}${gs.x(t).toFixed(1)},${gs.y(f(st.kind, t)).toFixed(1)}`);
    }
    return pts.join("");
  };

  const rockShow = st.kind === "primary" ? Math.max(0, 1 - soil * 1.6) : 0;
  const domName = dom < 0 ? tr(st.kind === "primary" ? "맨 바위" : "맨땅", st.kind === "primary" ? "Bare rock" : "Bare soil") : en ? STAGES[dom]!.en : STAGES[dom]!.ko;
  return (
    <div ref={root}>
      <svg width={W} height={H} style={{ display: "block", borderRadius: 10 }} role="img" aria-label={tr("천이 풍경", "Succession landscape")}>
        <defs>
          <linearGradient id="sc-sky" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#DCEEFB" />
            <stop offset="1" stopColor="#F8FBFE" />
          </linearGradient>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="url(#sc-sky)" />
        <circle cx={W * 0.9} cy={H * 0.16} r={Math.min(22, H * 0.08)} fill="#FCD34D" />
        {/* 먼 언덕 — 숲이 자랄수록 푸르게 */}
        <path d={`M0,${groundY * H} C${W * 0.2},${(groundY - 0.16) * H} ${W * 0.38},${(groundY - 0.05) * H} ${W * 0.55},${(groundY - 0.12) * H} S${W * 0.85},${(groundY - 0.2) * H} ${W},${(groundY - 0.08) * H} L${W},${groundY * H} Z`} fill="#A9A39A" />
        <path d={`M0,${groundY * H} C${W * 0.2},${(groundY - 0.16) * H} ${W * 0.38},${(groundY - 0.05) * H} ${W * 0.55},${(groundY - 0.12) * H} S${W * 0.85},${(groundY - 0.2) * H} ${W},${(groundY - 0.08) * H} L${W},${groundY * H} Z`} fill="#4F7F52" fillOpacity={Math.min(0.9, c[3]! * 0.5 + (c[4]! + c[5]!) * 1.1)} />
        <rect x={0} y={groundY * H} width={W} height={(1 - groundY) * H} fill="#B9B3A9" />
        <rect x={0} y={groundY * H} width={W} height={(1 - groundY) * H} fill="#8B6B47" fillOpacity={Math.min(1, soil * 1.1)} />
        <rect x={0} y={groundY * H} width={W} height={(1 - groundY) * H} fill="#7FA650" fillOpacity={Math.min(0.85, c[1]! * 0.5 + c[2]! * 0.8 + c[3]! * 0.6 + (c[4]! + c[5]!) * 0.5)} />
        {rocks.map((r, i) => (
          <ellipse key={i} cx={r.x * W} cy={r.y * H} rx={r.w * W * 0.5} ry={r.w * W * 0.18} fill="#9C968C" opacity={rockShow} />
        ))}
        {items.map(drawItem)}
        {/* 땅에 닿는 빛 */}
        <rect x={0} y={groundY * H} width={W} height={(1 - groundY) * H} fill="#000" fillOpacity={(1 - light) * 0.28} pointerEvents="none" />
        <text x={10} y={20} style={{ fontSize: 13, fontWeight: 600, fill: K.ink, fontFamily: FONT }}>
          {Math.round(year)}
          {tr("년", " yr")}
        </text>
      </svg>
      <svg width={W} height={gH} style={{ display: "block", marginTop: 6 }} role="img" aria-label={tr("단계별 덮개", "Cover by stage")}>
        <Axes s={gs} xt={[0, 50, 100, 150, 200, 250, 300].filter((v) => !nar || v % 100 === 0).map((v) => [v, `${v}`])} yt={[0, 0.5, 1].map((v) => [v, `${v * 100}%`])} xName={tr("년", "years")} grid={false} />
        {stack.map((d, i) => (
          <path key={i} d={d} fill={STAGES[i]!.color} fillOpacity={0.55} />
        ))}
        <path d={lineOf(groundLight)} fill="none" stroke={K.gold} strokeWidth={1.6} strokeDasharray="5 3" />
        <path d={lineOf(soilDepth)} fill="none" stroke={K.brown} strokeWidth={1.6} strokeDasharray="2 3" />
        <line x1={gs.x(year)} x2={gs.x(year)} y1={gs.t} y2={gs.b} stroke={K.ink} strokeWidth={1.2} />
      </svg>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "2px 12px", fontSize: 12, color: K.ink, marginTop: 2 }}>
        {STAGES.map((s, i) => (
          <span key={s.id} style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap", opacity: st.kind === "secondary" && i < 2 ? 0.35 : 1 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, opacity: 0.75, display: "inline-block" }} />
            {en ? s.en : s.ko}
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          <span style={{ width: 16, borderTop: `2px dashed ${K.gold}`, display: "inline-block" }} />
          {tr("땅에 닿는 빛", "Light at ground")}
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
          <span style={{ width: 16, borderTop: `2px dotted ${K.brown}`, display: "inline-block" }} />
          {tr("흙 깊이", "Soil depth")}
        </span>
      </div>
      <Readout>
        <Num>{Math.round(year)}</Num>
        {tr("년 · 우점 ", " yr · dominant: ")}
        <b>{domName}</b>
        {tr(" · 빛 ", " · light ")}
        <Num>{Math.round(light * 100)}%</Num>
      </Readout>
      <Pills
        label={tr("천이 종류", "Type of succession")}
        value={st.kind}
        options={[
          { v: "primary" as Kind, label: tr("1차 천이 (맨 바위)", "Primary (bare rock)") },
          { v: "secondary" as Kind, label: tr("2차 천이 (산불 뒤)", "Secondary (after fire)") },
        ]}
        onChange={(v) => (setPlay(false), set({ kind: v, year: 0 }, true, tr("천이 종류", "Type of succession")))}
      />
      <Controls>
        <PlayBtn on={play} onClick={togglePlay} disabled={!interactive} />
        <button type="button" style={btn} disabled={!interactive || year < 1} onClick={() => (setPlay(false), set({ kind: "secondary", year: 0, seed: st.seed + 1 }, true, tr("산불", "Wildfire")))}>
          <Flame size={14} color={K.red} /> {tr("산불", "Wildfire")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("연도", "Year")} name={tr("연도", "Year")} value={Math.round(year)} min={0} max={YEARS} step={1} show={`${Math.round(year)}`} onSlide={(v, d) => (setPlay(false), set({ year: v }, d, tr("연도", "Year")))} />
      </SliderBox>
      <Note>
        {tr(
          "1차 천이는 흙이 없는 맨 바위에서 시작한다 — 지의류가 바위를 부수고 유기물을 남겨 흙이 생기면 이끼, 풀, 관목이 차례로 들어온다. 키 큰 양수(소나무)가 숲을 이루면 땅이 그늘져 양수의 어린나무는 자라지 못하고, 그늘에서도 자라는 음수(참나무)가 자리를 차지해 극상을 이룬다. 산불·벌목 뒤처럼 흙이 남은 곳에서는 풀부터 시작하는 2차 천이가 일어나 훨씬 빠르다. 연도는 보기 좋게 줄인 상대 시간 (실제 1차 천이는 수백~수천 년).",
          "Primary succession starts on bare rock with no soil. Lichens break the rock and leave organic matter; as soil builds up, mosses, grasses and shrubs move in. Once tall sun-loving trees (pines) form a forest, the ground gets too shady for their own seedlings, and shade-tolerant trees (oaks) take over as the climax community. Where soil survives — after a fire or logging — secondary succession starts from grasses and is much faster. Years are compressed; real primary succession takes centuries or more.",
        )}
      </Note>
    </div>
  );
}

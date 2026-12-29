import { useEffect, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Controls, fit2d, FONT, K, MONO, narrow, Note, Num, pathOf, PlayBtn, Readout, ResetBtn, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { cost, MAX_POP, newWorld, step, type CreaturesState, type World } from "./creatures";

/**
 * 진화하는 생물 — 속도·크기·시야 세 형질. 먹이를 찾아 먹고, 에너지가 넘치면 돌연변이 자식을 낳는다.
 *   빠르면 먹이를 먼저 차지하지만 에너지를 많이 쓰고(½·크기³·속도²), 크면 작은 생물을 먹지만 비싸다.
 *   먹이가 적으면 아끼는 쪽이, 많으면 빠른 쪽이 늘어난다. 색 = 속도 (파랑 느림 → 빨강 빠름).
 */

const TRAITS: Array<{ i: 2 | 3 | 4; ko: string; en: string; col: string }> = [
  { i: 2, ko: "속도", en: "Speed", col: K.red },
  { i: 3, ko: "크기", en: "Size", col: K.purple },
  { i: 4, ko: "시야", en: "Sight", col: K.teal },
];

function speedColor(v: number): string {
  // 느림 파랑 → 보라 → 빠름 빨강 (먹이 초록과 헷갈리지 않게)
  const t = Math.max(0, Math.min(1, (v - 0.4) / 1.6));
  const h = 215 + 140 * t;
  return `hsl(${h % 360},68%,${56 - 6 * t}%)`;
}

export default function CreaturesView({ st, set, W, interactive }: ViewProps<CreaturesState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const nr = narrow(W);
  const H = Math.round(Math.min(W * 0.6, 420));
  const world = useRef<World | null>(null);
  const seedRef = useRef(-1);
  if (!world.current || seedRef.current !== st.seed) {
    world.current = newWorld(st.seed);
    seedRef.current = st.seed;
  }
  const [play, setPlay] = useState(false);
  const [, setFrame] = useState(0);
  const acc = useRef(0);

  const paint = () => {
    const c = cv.current;
    const wd = world.current;
    if (!c || !wd) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    const k = W / wd.w;
    g.fillStyle = "#FBFBF7";
    g.fillRect(0, 0, W, H);
    g.strokeStyle = "#EFEFEA";
    g.lineWidth = 1;
    for (let x = 0; x <= wd.w; x += 10) {
      g.beginPath();
      g.moveTo(x * k, 0);
      g.lineTo(x * k, H);
      g.stroke();
    }
    for (let y = 0; y <= wd.h; y += 10) {
      g.beginPath();
      g.moveTo(0, y * k);
      g.lineTo(W, y * k);
      g.stroke();
    }
    g.fillStyle = K.leaf;
    for (const [fx, fy] of wd.food) {
      g.beginPath();
      g.arc(fx * k, fy * k, Math.max(1.6, 0.45 * k), 0, Math.PI * 2);
      g.fill();
    }
    for (const cr of wd.critters) {
      const x = cr.x * k;
      const y = cr.y * k;
      const r = Math.max(2.2, 0.9 * cr.size * k);
      g.strokeStyle = "rgba(13,148,136,0.10)";
      g.beginPath();
      g.arc(x, y, 9 * cr.sight * k, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = speedColor(cr.speed);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "rgba(0,0,0,0.35)";
      g.lineWidth = 0.8;
      g.stroke();
      // 눈 (가는 방향)
      g.fillStyle = "#fff";
      const ex = x + Math.cos(cr.dir) * r * 0.5;
      const ey = y + Math.sin(cr.dir) * r * 0.5;
      g.beginPath();
      g.arc(ex, ey, Math.max(0.9, r * 0.3), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#111";
      g.beginPath();
      g.arc(ex + Math.cos(cr.dir) * r * 0.1, ey + Math.sin(cr.dir) * r * 0.1, Math.max(0.5, r * 0.14), 0, Math.PI * 2);
      g.fill();
    }
  };
  useEffect(paint);

  useTick(play, root, (dt) => {
    const wd = world.current!;
    let left = dt * 2;
    while (left > 1e-6) {
      const h = Math.min(0.05, left);
      step(wd, h, st.food, st.mut);
      left -= h;
    }
    paint();
    acc.current += dt;
    if (acc.current > 0.4) {
      acc.current = 0;
      setFrame((f) => f + 1);
    }
    if (wd.critters.length === 0) setPlay(false);
  });

  const wd = world.current;
  const hist = wd.hist;
  const last = hist[hist.length - 1]!;
  const maxGen = wd.critters.reduce((m, c) => Math.max(m, c.gen), 0);

  // 작은 그래프 4개
  const cols = nr ? 2 : 4;
  const pw = Math.floor((W - (cols - 1) * 10) / cols);
  const ph = 74;
  const tMin = hist[0]![0];
  const tMax = Math.max(tMin + 10, last[0]);
  const mini = (title: string, col: string, idx: 1 | 2 | 3 | 4, lo: number, hi: number, fmtv: (v: number) => string) => {
    const l = 4;
    const r = pw - 4;
    const t = 20;
    const b = ph - 6;
    const X = (v: number) => l + ((v - tMin) / (tMax - tMin)) * (r - l);
    const Y = (v: number) => b - ((v - lo) / (hi - lo)) * (b - t);
    const pts = hist.map((h) => [X(h[0]), Y(Math.max(lo, Math.min(hi, h[idx])))] as [number, number]);
    const cur = last[idx];
    return (
      <svg key={idx} width={pw} height={ph} style={{ display: "block" }}>
        <rect x={0.5} y={0.5} width={pw - 1} height={ph - 1} rx={8} fill="#fff" stroke={K.line} />
        <text x={8} y={14} style={{ fontSize: 11.5, fill: K.ink, fontFamily: FONT }}>
          {title}
        </text>
        <text x={pw - 8} y={14} textAnchor="end" style={{ fontSize: 12, fill: col, fontFamily: MONO }}>
          {Number.isFinite(cur) ? fmtv(cur) : "–"}
        </text>
        {idx !== 1 && <line x1={l} x2={r} y1={Y(1)} y2={Y(1)} stroke={K.grid} strokeDasharray="3 3" />}
        <path d={pathOf(pts)} fill="none" stroke={col} strokeWidth={1.6} />
      </svg>
    );
  };

  return (
    <div ref={root}>
      <canvas ref={cv} style={{ display: "block", width: W, height: H, borderRadius: 8, border: `1px solid ${K.line}`, boxSizing: "border-box" }} role="img" aria-label={tr("먹이를 찾는 생물들", "Creatures searching for food")} />
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${pw}px)`, gap: 10, justifyContent: "center", marginTop: 8 }}>
        {mini(tr("개체 수", "Population"), K.ink, 1, 0, MAX_POP, (v) => String(Math.round(v)))}
        {TRAITS.map((t) => mini(tr(t.ko, t.en), t.col, t.i, 0.3, 2.2, (v) => v.toFixed(2)))}
      </div>
      <Readout>
        {tr("시간 ", "Time ")}
        <Num>{Math.round(wd.t)}</Num>
        {tr("초 · 최고 세대 ", "s · latest generation ")}
        <Num>{maxGen}</Num>
        {tr(" · 평균 비용 ", " · mean cost ")}
        <Num>{wd.critters.length ? (wd.critters.reduce((s, c) => s + cost(c), 0) / wd.critters.length).toFixed(2) : "–"}</Num>
        {wd.critters.length === 0 && <span style={{ color: K.red }}>{tr(" · 멸종", " · extinct")}</span>}
      </Readout>
      <Controls>
        <PlayBtn on={play} disabled={!interactive || wd.critters.length === 0} onClick={() => setPlay(!play)} />
        <ResetBtn
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            set({ seed: st.seed + 1 }, true, tr("새 무리", "New population"));
          }}
        />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("먹이", "Food rate")} name={tr("초당 먹이 수", "Food per second")} value={st.food} min={2} max={30} step={1} show={`${st.food}/s`} onSlide={(v, d) => set({ food: v }, d, tr("먹이 양", "Food supply"))} />
        <Slide label={tr("변이", "Mutation")} name={tr("돌연변이 크기", "Mutation size")} value={st.mut} min={0} max={0.4} step={0.01} show={st.mut.toFixed(2)} onSlide={(v, d) => set({ mut: v }, d, tr("돌연변이 크기", "Mutation size"))} />
      </SliderBox>
      <Note>
        {tr(
          "모두 속도·크기·시야 1에서 시작합니다. 에너지가 20을 넘으면 10을 떼어 자식을 낳고, 자식의 형질은 조금씩 달라집니다(돌연변이). 비용 = ½·크기³·속도² + 시야 (초당). 크기가 1.25배 넘게 크면 작은 생물을 잡아먹을 수 있습니다. 먹이 양을 바꾸며 어떤 형질이 살아남는지 보세요. 착안: Primer의 자연 선택 시뮬레이션.",
          "Everyone starts with speed, size and sight 1. Above 20 energy a creature spends 10 to make a child whose traits differ slightly (mutation). Cost per second = ½·size³·speed² + sight. A creature more than 1.25× bigger can eat a smaller one. Change the food supply and watch which traits win. Idea from Primer's natural-selection simulations.",
        )}
      </Note>
    </div>
  );
}

import { Pause, Play, StepForward } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode } from "react";
import { tr } from "../i18n";
import type { ObjectItem } from "../ink/types";
import {
  chaosGame,
  figureNote,
  figureTitle,
  gcd,
  genusSdf,
  golden,
  inMandelbrot,
  julia,
  koch,
  kochStats,
  LIFE_CELLS_MAX,
  LIFE_MAX,
  LIFE_MIN,
  LIFE_PATTERNS,
  lifeGrow,
  lifeRandom,
  lifeResize,
  lifeSize,
  lifeStamp,
  lifeStep,
  logistic,
  logisticOrbit,
  logisticSeries,
  lorenz,
  LORENZ0,
  lorenzParams,
  lorenzRegime,
  mandelbrot,
  paintMesh,
  sierpinski,
  sierpinskiArea,
  surfaceMesh,
} from "../math/figures";
import { renderSdf } from "../math/topology";
import { rotate, type View3 } from "../solid/project";
import { sessionStore } from "../store/session";
import { isFresh } from "./Shape2DView";
import { theme } from "./theme";
import { useTurntable } from "./useTurntable";
import { ScienceFigure } from "./ScienceFigures";
import { btn, current, DEG, MONO, num, onBtn, Slider, Stepper, Turn, useCommit, useImage, useProgress, useSlide, type FigData, type FigIR } from "./figureKit";

/**
 * 유명한 그림 (수학·과학·컴퓨터) — 그림마다 직접 해 볼 수 있는 것:
 *   모든 그림: 이름을 톡 → 밑 설명 접기/펴기
 *   3D 곡면·종수·로렌츠: 돌리기  · 띠 꼬임 수 · 매듭 p·q · 종수 −/+
 *   로렌츠: σ·ρ·β 슬라이더 + 지금 모습(원점/고정점/혼돈) · 나비 효과(두 길) · 그려지는 모습 재생
 *   로지스틱: 끌어서 r 구간 확대 · 톡/슬라이더로 r 고르기 → 주기·랴푸노프 지수·xₙ 그래프
 *   만델브로: 톡 확대 · 줄리아 모드(톡/끌기로 c 고르기 → 줄리아 집합)
 *   코흐·시에르핀스키·황금 나선: 단계 −/+ 와 수치 · 혼돈 게임 재생
 *   오일러: 점 끌기·θ 슬라이더   라이프 게임: 칸 칠하기 · 재생 속도 · 무작위 · 무늬 찍기 · 판 넓히기(자동) · 확대·이동 · 개체 수 그래프
 * 바꾼 것은 IR에 저장 (Undo 1단계). 화소 그림은 <svg><image>(data URL)라 내보내기에도 그대로.
 */

export default memo(function FigureObject({ item, interactive = false }: { item: ObjectItem; interactive?: boolean }): ReactElement | null {
  if (item.ir.kind !== "figure") return null;
  return <FigureBox item={item} ir={item.ir} interactive={interactive} />;
});

const nextQ = (p: number, q: number, dir: number) => {
  for (let x = q + dir; x >= p + 1 && x <= 9; x += dir) if (gcd(p, x) === 1) return x;
  return q;
};
const fixQ = (p: number, q: number) => {
  for (let x = Math.max(q, p + 1); x <= 11; x++) if (gcd(p, x) === 1) return x;
  return p + 1;
};

function FigureBox({ item, ir, interactive }: { item: ObjectItem; ir: FigIR; interactive: boolean }) {
  const W = item.transform.scale;
  const d = ir.data;
  const commit = useCommit(item);
  const slide = useSlide(item);
  const [prog, play, stopPlay] = useProgress();
  const [chaosOn, setChaosOn] = useState(false);
  const fresh = isFresh(item.id);
  const setP = (kv: Record<string, number>, label: string) => commit({ p: { ...d.p, ...kv } }, label);
  const slideP = (key: string, label: string) => (v: number, done: boolean) => slide((x) => ({ p: { ...x.p, [key]: v } }), done, label);
  let body: ReactNode;
  let controls: ReactNode = null;
  let analysis: ReactNode = null;
  let hint = "";
  let stats = "";

  switch (d.name) {
    case "mobius":
    case "klein":
    case "trefoil":
      body = <Surface item={item} data={d} interactive={interactive} W={W} />;
      hint = tr("드래그해서 돌리기", "Drag to rotate");
      if (d.name === "mobius") controls = <Stepper label={tr("반 꼬임", "Half-twists")} value={d.p?.tw ?? 1} min={1} max={5} onChange={(tw) => setP({ tw }, tr("꼬임 수", "Twists"))} />;
      if (d.name === "trefoil") {
        const kp = d.p?.p ?? 2;
        const kq = d.p?.q ?? 3;
        controls = (
          <>
            <Stepper label={tr("둘레 p", "Winds p")} value={kp} min={2} max={5} onChange={(p) => setP({ p, q: fixQ(p, kq) }, tr("매듭 p", "Knot p"))} />
            <Stepper label={tr("구멍 q", "Loops q")} value={kq} min={kp + 1} max={9} onChange={(v) => setP({ q: nextQ(kp, kq, Math.sign(v - kq)) }, tr("매듭 q", "Knot q"))} />
          </>
        );
        hint = tr("드래그해서 돌리기 · p·q는 서로소만", "Drag to rotate · p and q must be coprime");
      }
      break;
    case "genus":
      body = <Genus item={item} data={d} interactive={interactive} W={W} />;
      controls = <Stepper label={tr("구멍", "Holes")} value={d.n ?? 2} min={0} max={4} onChange={(n) => commit({ n }, tr("구멍 수", "Holes"))} />;
      hint = tr("드래그해서 돌리기", "Drag to rotate");
      break;
    case "lorenz": {
      const L = lorenzParams(d);
      const bf = !!d.p?.bf;
      const res = lorenz(L, bf);
      const reg = lorenzRegime(L);
      body = <Lorenz item={item} data={d} res={res} interactive={interactive} W={W} prog={prog} />;
      analysis = (
        <>
          <div>{reg.text}</div>
          {bf && <div style={{ color: "#C8622A" }}>{res.split === null ? tr("두 길이 갈라지지 않는다 — 혼돈이 아니면 처음 차이가 사라진다", "The two paths stay together — without chaos the initial gap dies out") : tr(`처음 차이 0.00001 → t ≈ ${res.split.toFixed(1)} 에 완전히 다른 길`, `Initial gap 0.00001 → completely different paths by t ≈ ${res.split.toFixed(1)}`)}</div>}
        </>
      );
      controls = (
        <>
          <Slider label="σ" name={tr("σ (시그마)", "σ (sigma)")} value={L.s} min={0.5} max={30} step={0.5} show={num(L.s, 1)} onSlide={slideP("s", "σ")} />
          <Slider label="ρ" name={tr("ρ (로)", "ρ (rho)")} value={L.r} min={0.5} max={120} step={0.5} show={num(L.r, 1)} onSlide={slideP("r", "ρ")} />
          <Slider label="β" name={tr("β (베타)", "β (beta)")} value={L.b} min={0.2} max={6} step={0.01} show={num(L.b, 2)} onSlide={slideP("b", "β")} />
          <button type="button" aria-pressed={bf} style={bf ? onBtn : btn} onClick={() => setP({ bf: bf ? 0 : 1 }, tr("나비 효과", "Butterfly effect"))}>
            {tr("나비 효과", "Butterfly effect")}
          </button>
          <button type="button" style={btn} onClick={() => (prog < 1 ? stopPlay() : play(6000))}>
            {prog < 1 ? <Pause size={14} /> : <Play size={14} />} {prog < 1 ? tr("멈추기", "Pause") : tr("그려지는 모습", "Animate")}
          </button>
          <button type="button" style={btn} onClick={() => commit({ p: { ...d.p, s: LORENZ0.s, r: LORENZ0.r, b: LORENZ0.b } }, tr("처음 값", "Reset values"))}>
            {tr("처음 값", "Reset")}
          </button>
        </>
      );
      hint = tr("드래그해서 돌리기 · ρ를 1, 24.7 넘게 바꿔 보기", "Drag to rotate · try pushing ρ past 1 and 24.7");
      break;
    }
    case "mandelbrot": {
      const jm = !!d.p?.jm;
      const c = d.p?.jx !== undefined ? { x: d.p.jx, y: d.p.jy ?? 0 } : null;
      body = <Mandel data={d} interactive={interactive} W={W} julia={jm} c={c} onZoom={(zoom) => commit({ zoom }, tr("확대", "Zoom in"))} onPick={(cx, cy, done) => slide((x) => ({ p: { ...x.p, jx: cx, jy: cy } }), done, tr("줄리아 c", "Julia c"))} />;
      if (c) analysis = <div>{`c = ${num(c.x)} ${c.y < 0 ? "−" : "+"} ${Math.abs(c.y).toFixed(3)}i — ${inMandelbrot(c) ? tr("c가 집합 안: 줄리아 집합이 한 덩어리", "c is inside the set: the Julia set is connected") : tr("c가 집합 밖: 먼지처럼 흩어짐", "c is outside the set: the Julia set breaks into dust")}`}</div>;
      controls = (
        <>
          <button type="button" aria-pressed={!jm} style={!jm ? onBtn : btn} onClick={() => jm && setP({ jm: 0 }, tr("톡 = 확대", "Tap = zoom"))}>
            {tr("톡 = 확대", "Tap = zoom")}
          </button>
          <button type="button" aria-pressed={jm} style={jm ? onBtn : btn} onClick={() => !jm && setP({ jm: 1 }, tr("톡 = 줄리아", "Tap = Julia"))}>
            {tr("톡 = 줄리아 c", "Tap = Julia c")}
          </button>
          <button type="button" style={btn} onClick={() => d.zoom && commit({ zoom: { ...d.zoom, s: Math.min(4, d.zoom.s * 2.5) } }, tr("축소", "Zoom out"))}>
            {tr("축소", "Zoom out")}
          </button>
          <button type="button" style={btn} onClick={() => commit({ zoom: { cx: -0.6, cy: 0, s: 3.2 } }, tr("처음 크기", "Reset zoom"))}>
            {tr("처음으로", "Reset")}
          </button>
          {c && (
            <button
              type="button"
              style={btn}
              onClick={() => {
                commit({ p: Object.fromEntries(Object.entries(d.p ?? {}).filter(([k]) => k !== "jx" && k !== "jy")) }, tr("줄리아 끄기", "Hide Julia"));
              }}
            >
              {tr("줄리아 끄기", "Hide Julia")}
            </button>
          )}
        </>
      );
      hint = jm ? tr("톡하거나 끌어서 c 고르기 → 오른쪽 아래 줄리아 집합", "Tap or drag to pick c → Julia set at bottom right") : tr(`톡 하면 그 자리를 2.5배 확대 · 지금 ×${(3.2 / (d.zoom?.s ?? 3.2)).toPrecision(3)}`, `Tap to zoom 2.5× there · now ×${(3.2 / (d.zoom?.s ?? 3.2)).toPrecision(3)}`);
      break;
    }
    case "logistic": {
      const r0 = d.p?.r0 ?? 2.5;
      const r1 = d.p?.r1 ?? 4;
      const rc = Math.min(r1, Math.max(r0, d.p?.rc ?? 3.5));
      const o = logisticOrbit(rc);
      const uniq = o.period && o.period <= 8 ? [...o.values.slice(0, o.period)].sort((a, b) => a - b) : [];
      body = <Logistic data={d} interactive={interactive} W={W} orbit={uniq} slide={slide} />;
      analysis = (
        <>
          <div>
            {`r = ${rc.toFixed(4)} · `}
            {o.period ? tr(`주기 ${o.period}`, `Period ${o.period}`) : o.lyap < 0 ? tr("주기 판정 어려움 (분기점 근처 — 아주 천천히 모임)", "Period unclear (near a bifurcation — converges very slowly)") : tr("혼돈 (주기 없음)", "Chaos (no period)")}
            {` · λ = ${num(o.lyap)} ${o.lyap < 0 ? tr("(안정)", "(stable)") : tr("(혼돈: 가까운 두 점이 멀어진다)", "(chaotic: nearby points drift apart)")}`}
          </div>
          {uniq.length > 0 && <div>{`x → ${uniq.map((v) => v.toFixed(3)).join(", ")}`}</div>}
          <Series r={rc} W={W} />
        </>
      );
      const span = (a: number, b: number, label: string) => commit({ p: { ...d.p, r0: a, r1: b, rc: rc >= a && rc <= b ? rc : (a + b) / 2 } }, label);
      controls = (
        <>
          <Slider label="r" name={tr("r 고르기", "Choose r")} value={rc} min={r0} max={r1} step={(r1 - r0) / 1000} show={rc.toFixed(3)} onSlide={slideP("rc", tr("r 고르기", "Choose r"))} />
          <button type="button" style={btn} onClick={() => span(2.5, 4, tr("처음 구간", "Reset range"))}>
            {tr("처음으로", "Reset")}
          </button>
          <button type="button" style={btn} onClick={() => span(0, 4, tr("전체 구간", "Full range"))}>
            {tr("전체 0~4", "All 0–4")}
          </button>
          <button type="button" style={btn} onClick={() => span(2.9, 3.6, tr("주기 배가", "Period doubling"))}>
            {tr("주기 2·4·8…", "Period 2·4·8…")}
          </button>
          <button type="button" style={btn} onClick={() => span(3.82, 3.86, tr("주기 3 창", "Period-3 window"))}>
            {tr("주기 3 창", "Period-3 window")}
          </button>
        </>
      );
      hint = tr("옆으로 끌면 그 r 구간 확대 · 톡 하면 그 r 분석", "Drag sideways to zoom into an r range · tap to analyze that r");
      break;
    }
    case "koch":
    case "sierpinski":
    case "golden": {
      const n = d.n ?? 3;
      const max = d.name === "golden" ? 12 : d.name === "koch" ? 6 : 7;
      const chaos = d.name === "sierpinski" && chaosOn ? Math.round(5000 * prog) : null;
      body = <Flat data={d} W={W} chaos={chaos} />;
      if (d.name === "koch") {
        const k = kochStats(n);
        stats = tr(`둘레 ×${k.perimeter.toFixed(3)} (→ ∞) · 넓이 ×${k.area.toFixed(4)} (→ 8/5 = 1.6)`, `Perimeter ×${k.perimeter.toFixed(3)} (→ ∞) · area ×${k.area.toFixed(4)} (→ 8/5 = 1.6)`);
      } else if (d.name === "sierpinski") stats = chaosOn ? tr(`점 ${chaos ?? 0}개 — 무작위로 찍어도 같은 모양이 나타난다`, `${chaos ?? 0} points — random dots still make the same shape`) : tr(`남은 넓이 (3/4)ⁿ = ${sierpinskiArea(n).toFixed(4)} (→ 0)`, `Remaining area (3/4)ⁿ = ${sierpinskiArea(n).toFixed(4)} (→ 0)`);
      else {
        const sq = golden(n).squares;
        const a = sq[sq.length - 1]?.s ?? 1;
        const b = sq[sq.length - 2]?.s ?? 1;
        const phi = (1 + Math.sqrt(5)) / 2;
        stats = sq.length > 1 ? `${a}/${b} = ${(a / b).toFixed(5)} · φ = ${phi.toFixed(5)} (${tr("차이", "diff")} ${Math.abs(a / b - phi).toExponential(1)})` : "φ = 1.61803…";
      }
      controls = (
        <>
          <Stepper label={d.name === "golden" ? tr("정사각형", "Squares") : tr("단계", "Steps")} value={n} min={d.name === "golden" ? 1 : 0} max={max} onChange={(v) => commit({ n: v }, tr("단계", "Steps"))} />
          {d.name === "sierpinski" && (
            <button
              type="button"
              aria-pressed={chaosOn}
              style={chaosOn ? onBtn : btn}
              onClick={() => {
                if (chaosOn) {
                  setChaosOn(false);
                  stopPlay();
                } else {
                  setChaosOn(true);
                  play(5000);
                }
              }}
            >
              {tr("혼돈 게임", "Chaos game")}
            </button>
          )}
        </>
      );
      break;
    }
    case "euler": {
      const t = d.t ?? Math.PI / 4;
      body = <Euler data={d} W={W} interactive={interactive} onDrag={(v, done) => slide(() => ({ t: v }), done, tr("각 θ", "Angle θ"))} />;
      controls = <Slider label="θ" name={tr("각 θ", "Angle θ")} value={t} min={0} max={2 * Math.PI} step={Math.PI / 180} show={`${Math.round(t / DEG)}°`} onSlide={(v, done) => slide(() => ({ t: v }), done, tr("각 θ", "Angle θ"))} />;
      hint = tr("점을 끌거나 슬라이더 — 15°마다 살짝 붙는다", "Drag the point or use the slider — snaps every 15°");
      break;
    }
    case "life":
      body = <Life item={item} ir={ir} interactive={interactive} W={W} />;
      break;
    case "gd":
    case "orbital":
    case "emwave":
    case "det":
    case "euclid":
      // 그림·분석·단추를 한 덩어리로 (ScienceFigures.tsx)
      body = <ScienceFigure item={item} ir={ir} interactive={interactive} W={W} />;
      break;
  }

  return (
    <div data-overlay-id={item.id} className={fresh ? "sl-fade-in" : undefined} style={{ position: "absolute", left: item.transform.x, top: item.transform.y, width: W, pointerEvents: "none" }}>
      {body}
      <button
        type="button"
        aria-expanded={!d.hideInfo}
        aria-label={`${figureTitle(d)} — ${d.hideInfo ? tr("설명 펴기", "Show description") : tr("설명 접기", "Hide description")}`}
        onClick={() => commit({ hideInfo: !d.hideInfo }, d.hideInfo ? tr("설명 펴기", "Show description") : tr("설명 접기", "Hide description"))}
        style={{ display: "block", margin: "4px auto 0", padding: "1px 8px", border: "none", borderRadius: 8, background: "transparent", color: theme.color.ink, fontSize: 15, fontWeight: 600, fontFamily: "inherit", cursor: interactive ? "pointer" : "default", pointerEvents: interactive ? "auto" : "none" }}
      >
        {figureTitle(d)}
        {interactive && (
          <span data-export-skip style={{ marginLeft: 5, fontSize: 11, color: theme.color.asymptote }}>
            {d.hideInfo ? "▸" : "▾"}
          </span>
        )}
      </button>
      {!d.hideInfo && (
        <>
          <div style={{ textAlign: "center", fontSize: 12.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>{figureNote(d)}</div>
          {stats && <div style={{ textAlign: "center", fontSize: 12, color: theme.color.ink, fontFamily: MONO, marginTop: 2, wordBreak: "keep-all" }}>{stats}</div>}
        </>
      )}
      {analysis && <div style={{ display: "grid", gap: 2, textAlign: "center", fontSize: 12.5, color: theme.color.ink, marginTop: 4, wordBreak: "keep-all" }}>{analysis}</div>}
      {interactive && controls && (
        <div data-export-skip style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 8, marginTop: 6 }}>
          {controls}
        </div>
      )}
      {interactive && hint && (
        <div data-export-skip style={{ textAlign: "center", fontSize: 12, color: theme.color.asymptote, marginTop: 3 }}>
          {hint}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────── 3D

const HUES: Record<string, number> = { mobius: 205, klein: 280, trefoil: 18 };

function Surface({ item, data, interactive, W }: { item: ObjectItem; data: FigData; interactive: boolean; W: number }) {
  const { view, handlers } = useTurntable(item, data.view, { yaw: 25 * DEG, pitch: 28 * DEG });
  const name = data.name as "mobius" | "klein" | "trefoil";
  const a = name === "mobius" ? (data.p?.tw ?? 1) : name === "trefoil" ? (data.p?.p ?? 2) : 0;
  const b = name === "trefoil" ? (data.p?.q ?? 3) : 0;
  const patches = useMemo(() => paintMesh(surfaceMesh(name, a, b), view, W * 0.44, W / 2, W / 2, HUES[name] ?? 200), [name, a, b, view, W]);
  return (
    <Turn handlers={handlers} interactive={interactive} W={W} H={W}>
      <g strokeWidth={0.4} strokeLinejoin="round">
        {patches.map((p, i) => (
          <path key={i} d={p.d} fill={p.fill} stroke={p.fill} />
        ))}
      </g>
    </Turn>
  );
}

function Genus({ item, data, interactive, W }: { item: ObjectItem; data: FigData; interactive: boolean; W: number }) {
  const { view, handlers } = useTurntable(item, data.view, { yaw: 0, pitch: 55 * DEG });
  const n = data.n ?? 2;
  const half = n >= 3 ? 2.3 : 1.75;
  const href = useImage((w, h) => renderSdf(genusSdf(n), view, w, h, [222, 160, 96], half), W, W * 0.7, `${n}|${view.yaw.toFixed(3)}|${view.pitch.toFixed(3)}`);
  return (
    <Turn handlers={handlers} interactive={interactive} W={W} H={W * 0.7}>
      {href && <image href={href} x={0} y={0} width={W} height={W * 0.7} />}
    </Turn>
  );
}

type V3 = [number, number, number];

function Lorenz({ item, data, res, interactive, W, prog }: { item: ObjectItem; data: FigData; res: { a: V3[]; b: V3[] | null }; interactive: boolean; W: number; prog: number }) {
  // 두 날개가 겹치지 않고 나비 모양으로 보이는 쪽에서 시작
  const { view, handlers } = useTurntable(item, data.view, { yaw: 38 * DEG, pitch: 12 * DEG });
  const drawn = useMemo(() => {
    const s = W * 0.46;
    const xy = (p: V3): [number, number] => {
      const r = rotate(p, view as View3);
      return [W / 2 + r[0] * s, W / 2 - r[1] * s];
    };
    const proj = (p: V3) => xy(p).map((v) => v.toFixed(1)).join(",");
    const cut = (pts: V3[]) => (prog < 1 ? pts.slice(0, Math.max(2, Math.round(pts.length * prog))) : pts);
    const A = cut(res.a);
    const B = res.b ? cut(res.b) : null;
    // 시간에 따라 색이 바뀌게 6조각으로
    const parts = 6;
    const per = Math.ceil(A.length / parts);
    return {
      a: Array.from({ length: parts }, (_, k) => ({ d: `M${A.slice(k * per, (k + 1) * per + 1).map(proj).join("L")}`, color: `hsl(${200 + k * 22} 70% ${45 + k * 3}%)` })).filter((p) => p.d.length > 1),
      b: B ? `M${B.map(proj).join("L")}` : null,
      heads: prog < 1 ? [A[A.length - 1], B?.[B.length - 1]].filter((p): p is V3 => !!p).map(xy) : [],
    };
  }, [res, view, W, prog]);
  return (
    <Turn handlers={handlers} interactive={interactive} W={W} H={W}>
      <g fill="none" strokeWidth={0.8} strokeLinejoin="round">
        {drawn.a.map((p, i) => (
          <path key={i} d={p.d} stroke={p.color} />
        ))}
        {drawn.b && <path d={drawn.b} stroke="#E8743B" strokeOpacity={0.85} />}
      </g>
      {drawn.heads.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={4} fill={i === 0 ? "#2F6DB5" : "#E8743B"} stroke="#fff" strokeWidth={1.5} />
      ))}
    </Turn>
  );
}

// ─────────────────────────────────────────────────────────── 화소 그림

function Mandel({
  data,
  interactive,
  W,
  julia: pickMode,
  c,
  onZoom,
  onPick,
}: {
  data: FigData;
  interactive: boolean;
  W: number;
  julia: boolean;
  c: { x: number; y: number } | null;
  onZoom: (z: { cx: number; cy: number; s: number }) => void;
  onPick: (x: number, y: number, done: boolean) => void;
}) {
  const zoom = data.zoom ?? { cx: -0.6, cy: 0, s: 3.2 };
  const H = W * 0.75;
  const href = useImage((w, h) => mandelbrot(zoom, w, h), W, H, `${zoom.cx}|${zoom.cy}|${zoom.s}`);
  const JW = Math.round(W * 0.4);
  const JH = Math.round(JW * 0.75);
  const jc = c ?? { x: 0, y: 0 };
  const jhref = useImage((w, h) => julia(jc, w, h), JW, JH, `${jc.x}|${jc.y}`);
  const pressed = useRef(false);
  const toC = (e: RPointerEvent<SVGSVGElement> | RMouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width - 0.5;
    const fy = (e.clientY - r.top) / r.height - 0.5;
    return { x: zoom.cx + fx * zoom.s, y: zoom.cy - fy * zoom.s * (H / W) };
  };
  const mark = c && { x: W * ((c.x - zoom.cx) / zoom.s + 0.5), y: H * (-(c.y - zoom.cy) / (zoom.s * (H / W)) + 0.5) };
  return (
    <svg
      width={W}
      height={H}
      style={{ display: "block", pointerEvents: interactive ? "auto" : "none", cursor: interactive ? (pickMode ? "crosshair" : "zoom-in") : undefined, borderRadius: 8, touchAction: pickMode ? "none" : undefined }}
      onClick={(e) => {
        if (pickMode) return;
        const p = toC(e);
        onZoom({ cx: p.x, cy: p.y, s: Math.max(1e-12, zoom.s / 2.5) });
      }}
      onPointerDown={(e) => {
        if (!pickMode) return;
        pressed.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* 합성 이벤트 */
        }
        const p = toC(e);
        onPick(p.x, p.y, false);
      }}
      onPointerMove={(e) => {
        if (!pickMode || !pressed.current) return;
        const p = toC(e);
        onPick(p.x, p.y, false);
      }}
      onPointerUp={(e) => {
        if (!pickMode || !pressed.current) return;
        pressed.current = false;
        const p = toC(e);
        onPick(p.x, p.y, true);
      }}
    >
      <rect width={W} height={H} fill="#141830" />
      {href && <image href={href} x={0} y={0} width={W} height={H} />}
      {mark && mark.x >= 0 && mark.x <= W && mark.y >= 0 && mark.y <= H && (
        <g stroke="#fff" strokeWidth={1.5} fill="none">
          <circle cx={mark.x} cy={mark.y} r={6} />
          <path d={`M${mark.x - 10},${mark.y}h6M${mark.x + 4},${mark.y}h6M${mark.x},${mark.y - 10}v6M${mark.x},${mark.y + 4}v6`} />
        </g>
      )}
      {c && jhref && (
        <g>
          <rect x={W - JW - 7} y={H - JH - 7} width={JW + 2} height={JH + 2} fill="none" stroke="#fff" strokeWidth={2} rx={4} />
          <image href={jhref} x={W - JW - 6} y={H - JH - 6} width={JW} height={JH} />
          <text x={W - JW - 2} y={H - JH + 6} fontSize={11} fill="#fff" stroke="#141830" strokeWidth={3} paintOrder="stroke" fontFamily={MONO}>
            {tr("줄리아", "Julia")}
          </text>
        </g>
      )}
    </svg>
  );
}

function Logistic({ data, interactive, W, orbit, slide }: { data: FigData; interactive: boolean; W: number; orbit: number[]; slide: ReturnType<typeof useSlide> }) {
  const r0 = data.p?.r0 ?? 2.5;
  const r1 = data.p?.r1 ?? 4;
  const rc = data.p?.rc ?? 3.5;
  const H = W * 0.62;
  const L = 34;
  const B = 22;
  const PW = W - L;
  const PH = H - B;
  const href = useImage((w, h) => logistic(w, h, r0, r1), PW, PH, `${r0}|${r1}`);
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const down = useRef<number | null>(null);
  const toR = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const fx = ((e.clientX - rect.left) / rect.width) * W;
    return r0 + Math.min(1, Math.max(0, (fx - L) / PW)) * (r1 - r0);
  };
  const xOf = (r: number) => L + ((r - r0) / (r1 - r0)) * PW;
  const digits = Math.max(1, Math.min(6, Math.ceil(-Math.log10(r1 - r0)) + 2));
  const showRc = rc >= r0 && rc <= r1;
  return (
    <svg
      width={W}
      height={H}
      style={{ display: "block", pointerEvents: interactive ? "auto" : "none", touchAction: interactive ? "none" : undefined, cursor: interactive ? "col-resize" : undefined }}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* 합성 이벤트 */
        }
        const r = toR(e);
        down.current = r;
        setBrush([r, r]);
      }}
      onPointerMove={(e) => {
        if (down.current !== null) setBrush([down.current, toR(e)]);
      }}
      onPointerUp={(e) => {
        const a = down.current;
        down.current = null;
        setBrush(null);
        if (a === null) return;
        const r = toR(e);
        if (Math.abs(xOf(r) - xOf(a)) < 6) {
          slide((x) => ({ p: { ...x.p, rc: r } }), true, tr("r 고르기", "Choose r"));
          return;
        }
        const lo = Math.min(a, r);
        const hi = Math.max(a, r);
        if (hi - lo < 1e-6) return;
        slide((x) => {
          const old = x.p?.rc ?? 3.5;
          return { p: { ...x.p, r0: lo, r1: hi, rc: old >= lo && old <= hi ? old : (lo + hi) / 2 } };
        }, true, tr("구간 확대", "Zoom range"));
      }}
      onPointerCancel={() => {
        down.current = null;
        setBrush(null);
      }}
    >
      <rect x={L} y={0} width={PW} height={PH} fill="transparent" />
      {href && <image href={href} x={L} y={0} width={PW} height={PH} preserveAspectRatio="none" />}
      {brush && <rect x={Math.min(xOf(brush[0]), xOf(brush[1]))} y={0} width={Math.abs(xOf(brush[1]) - xOf(brush[0]))} height={PH} fill={theme.color.accent} fillOpacity={0.15} stroke={theme.color.accent} />}
      {showRc && (
        <g>
          <line x1={xOf(rc)} y1={0} x2={xOf(rc)} y2={PH} stroke="#D64545" strokeWidth={1.2} strokeDasharray="4 3" />
          {orbit.map((v, i) => (
            <circle key={i} cx={xOf(rc)} cy={(1 - v) * PH} r={3.2} fill="#D64545" stroke="#fff" strokeWidth={1} />
          ))}
        </g>
      )}
      <line x1={L} y1={PH} x2={W} y2={PH} stroke={theme.color.ink} strokeWidth={1} />
      <line x1={L} y1={0} x2={L} y2={PH} stroke={theme.color.ink} strokeWidth={1} />
      <g fontSize={11} fontFamily={MONO} fill={theme.color.asymptote}>
        <text x={L} y={H - 6} textAnchor="start">
          {r0.toFixed(digits)}
        </text>
        <text x={L + PW / 2} y={H - 6} textAnchor="middle">
          {((r0 + r1) / 2).toFixed(digits)}
        </text>
        <text x={W} y={H - 6} textAnchor="end">
          r = {r1.toFixed(digits)}
        </text>
        <text x={L - 4} y={10} textAnchor="end">
          1
        </text>
        <text x={L - 4} y={PH} textAnchor="end">
          0
        </text>
        <text x={L - 4} y={PH / 2} textAnchor="end" fontStyle="italic">
          x
        </text>
      </g>
    </svg>
  );
}

/** 한 r에서 xₙ이 시간에 따라 어떻게 움직이는지 (n = 0…50) */
function Series({ r, W }: { r: number; W: number }) {
  const H = 48;
  const L = 34;
  const xs = logisticSeries(r, 50);
  const px = (n: number) => L + (n / 50) * (W - L - 4);
  const py = (v: number) => 4 + (1 - v) * (H - 8);
  return (
    <svg width={W} height={H + 12} style={{ display: "block", marginTop: 2 }}>
      <line x1={L} y1={H - 4} x2={W - 4} y2={H - 4} stroke={theme.color.sub} />
      <polyline points={xs.map((v, n) => `${px(n).toFixed(1)},${py(v).toFixed(1)}`).join(" ")} fill="none" stroke="#2F6DB5" strokeWidth={1} />
      {xs.map((v, n) => (
        <circle key={n} cx={px(n)} cy={py(v)} r={1.6} fill="#2F6DB5" />
      ))}
      <g fontSize={10.5} fontFamily={MONO} fill={theme.color.asymptote}>
        <text x={L - 4} y={10} textAnchor="end" fontStyle="italic">
          xₙ
        </text>
        <text x={W - 4} y={H + 9} textAnchor="end">
          n = 50
        </text>
        <text x={L} y={H + 9}>
          0
        </text>
      </g>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────── 평면 그림

function Flat({ data, W, chaos }: { data: FigData; W: number; chaos: number | null }) {
  const n = data.n ?? 3;
  const chaosPts = useMemo(() => (data.name === "sierpinski" ? chaosGame(5000) : []), [data.name]);
  if (data.name === "koch") {
    const pts = koch(n);
    const s = W * 0.42;
    const d = `M${pts.map(([x, y]) => `${(W / 2 + x * s).toFixed(2)},${(W * 0.52 - y * s).toFixed(2)}`).join("L")}Z`;
    return (
      <svg width={W} height={W} style={{ display: "block" }}>
        <path d={d} fill="#DCEBFB" stroke="#2F6DB5" strokeWidth={1} strokeLinejoin="round" />
      </svg>
    );
  }
  if (data.name === "sierpinski") {
    const tris = sierpinski(n);
    const s = W * 0.48;
    const X = (x: number) => W / 2 + x * s;
    const Y = (y: number) => W * 0.58 - y * s;
    const d = tris.map((t) => `M${t.map(([x, y]) => `${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join("L")}Z`).join("");
    const dots = chaos === null ? "" : chaosPts.slice(0, chaos).map(([x, y]) => `M${X(x).toFixed(1)},${Y(y).toFixed(1)}h1.4v1.4h-1.4z`).join("");
    return (
      <svg width={W} height={W * 0.92} style={{ display: "block" }}>
        <path d={d} fill="#E2733F" fillOpacity={chaos === null ? 1 : 0.18} />
        {dots && <path d={dots} fill="#8A3412" />}
      </svg>
    );
  }
  // 황금 나선
  const g = golden(n);
  const xs = g.squares.flatMap((q) => [q.x, q.x + q.s]);
  const ys = g.squares.flatMap((q) => [q.y, q.y + q.s]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const H = W * 0.7;
  const k = Math.min((W - 16) / spanX, (H - 16) / spanY);
  const ox = (W - spanX * k) / 2 - minX * k;
  const oy = (H - spanY * k) / 2 - minY * k;
  return (
    <svg width={W} height={H} style={{ display: "block" }}>
      <g transform={`translate(${ox} ${oy}) scale(${k})`}>
        {g.squares.map((q, i) => (
          <g key={i}>
            <rect x={q.x} y={q.y} width={q.s} height={q.s} fill={`hsl(${40 + i * 18} 80% 92%)`} stroke="#B98A2E" strokeWidth={1 / k} />
            {q.s * k > 18 && (
              <text x={q.x + q.s / 2} y={q.y + q.s / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(q.s * 0.4, 28 / k)} fill="#8A6A1F" fontFamily={MONO}>
                {q.f}
              </text>
            )}
          </g>
        ))}
        <path d={g.arcs.join("")} fill="none" stroke="#C0392B" strokeWidth={2.2 / k} />
      </g>
    </svg>
  );
}

function Euler({ data, W, interactive, onDrag }: { data: FigData; W: number; interactive: boolean; onDrag: (t: number, done: boolean) => void }) {
  const t = data.t ?? Math.PI / 4;
  const H = W * 0.86;
  const r = W * 0.32;
  const cx = W / 2;
  const cy = H / 2;
  const px = cx + r * Math.cos(t);
  const py = cy - r * Math.sin(t);
  const f = (v: number) => v.toFixed(3).replace("-", "−");
  const pressed = useRef(false);
  const toT = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W - cx;
    const y = ((e.clientY - rect.top) / rect.height) * H - cy;
    let a = Math.atan2(-y, x);
    if (a < 0) a += 2 * Math.PI;
    // 15°마다 살짝 붙기 (2° 안)
    const snap = Math.round(a / (15 * DEG)) * 15 * DEG;
    return Math.abs(a - snap) < 2 * DEG ? snap % (2 * Math.PI) : a;
  };
  const special = Math.abs(t - Math.PI) < 0.005 ? "e^(iπ) + 1 = 0" : null;
  return (
    <svg
      width={W}
      height={H}
      style={{ display: "block", overflow: "visible", pointerEvents: interactive ? "auto" : "none", touchAction: interactive ? "none" : undefined, cursor: interactive ? "pointer" : undefined }}
      onPointerDown={(e) => {
        pressed.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* 합성 이벤트 */
        }
        onDrag(toT(e), false);
      }}
      onPointerMove={(e) => pressed.current && onDrag(toT(e), false)}
      onPointerUp={(e) => {
        if (!pressed.current) return;
        pressed.current = false;
        onDrag(toT(e), true);
      }}
    >
      <rect width={W} height={H} fill="transparent" />
      <line x1={8} y1={cy} x2={W - 8} y2={cy} stroke={theme.color.ink} strokeWidth={1} />
      <line x1={cx} y1={H - 4} x2={cx} y2={4} stroke={theme.color.ink} strokeWidth={1} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#9AA3B2" strokeWidth={1.4} />
      <path d={`M${cx + 22},${cy}A22,22 0 ${t > Math.PI ? 1 : 0} 0 ${cx + 22 * Math.cos(t)},${cy - 22 * Math.sin(t)}`} fill="none" stroke="#D9772B" strokeWidth={1.6} />
      <line x1={cx} y1={cy} x2={px} y2={py} stroke={theme.color.accent} strokeWidth={2.2} />
      <line x1={px} y1={py} x2={px} y2={cy} stroke="#3E9B6B" strokeWidth={1.6} strokeDasharray="4 3" />
      <line x1={cx} y1={cy} x2={px} y2={cy} stroke="#D9772B" strokeWidth={2.4} />
      <circle cx={px} cy={py} r={interactive ? 8 : 5} fill={theme.color.accent} stroke="#fff" strokeWidth={interactive ? 2 : 0} />
      <g fontFamily={MONO} fontSize={13} fill={theme.color.ink} stroke={theme.color.bg} strokeWidth={3} paintOrder="stroke">
        <text x={8} y={H - 8}>
          e^(iθ) = {f(Math.cos(t))} {Math.sin(t) < -5e-4 ? "−" : "+"} {f(Math.abs(Math.sin(t)))} i
        </text>
        <text x={cx + 26} y={cy - 6} fill="#D9772B">
          θ = {Math.round((t * 180) / Math.PI)}°
        </text>
        <text x={W - 10} y={cy + 16} textAnchor="end">
          Re
        </text>
        <text x={cx + 6} y={14}>
          Im
        </text>
        {special && (
          <text x={W - 8} y={H - 8} textAnchor="end" fill="#C0392B" fontSize={15}>
            {special}
          </text>
        )}
      </g>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────── 라이프 게임

interface LifeRun {
  cells: Array<[number, number]>;
  rows: number;
  cols: number;
  gen: number;
}

/**
 * 라이프 게임 — 판 크기를 늘이고 줄이며(가로·세로 따로, 재생 중 가장자리에서 자동으로 넓히기),
 * 상자 안에서 확대·이동(두 손가락·Ctrl+휠·−/+), 유명한 무늬 찍기, 세대·산 칸 수·개체 수 그래프.
 * 판 크기·옵션은 data.p (rows·cols·auto·wrap)에 — 예전 노트는 p가 없어 26×40 그대로 열린다.
 */
function Life({ item, ir, interactive, W }: { item: ObjectItem; ir: FigIR; interactive: boolean; W: number }) {
  const saved = lifeSize(ir.data);
  const auto = (ir.data.p?.auto ?? 0) > 0;
  const wrap = (ir.data.p?.wrap ?? 0) > 0;
  const [run, setRun] = useState<LifeRun | null>(null);
  const [draft, setDraft] = useState<Array<[number, number]> | null>(null);
  const playing = run !== null;
  const cells = run?.cells ?? draft ?? ir.data.cells ?? [];
  const rows = run?.rows ?? saved.rows;
  const cols = run?.cols ?? saved.cols;
  const gen = run?.gen ?? ir.data.gen ?? 0;
  const [speed, setSpeed] = useState(130);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const [hist, setHist] = useState<number[]>([]);
  const [brush, setBrush] = useState<string | null>(null);
  const [mode, setMode] = useState<"draw" | "pan">("draw");
  const [view, setView] = useState({ z: 1, cx: 0, cy: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loop = useRef<LifeRun | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 보이는 창: 판 비율을 따르되 너무 납작하거나 길지 않게
  const Hv = Math.round(W * Math.min(0.8, Math.max(0.45, rows / cols)));
  const fit = Math.min(W / cols, Hv / rows);
  const cs = fit * view.z;
  // 확대 1배면 늘 가운데, 아니면 보는 곳(cx, cy) 중심
  const cx = view.z <= 1.001 ? cols / 2 : view.cx;
  const cy = view.z <= 1.001 ? rows / 2 : view.cy;
  const SX = (c: number) => W / 2 + (c - cx) * cs;
  const SY = (r: number) => Hv / 2 + (r - cy) * cs;

  const save = (next: Array<[number, number]>, g: number, label: string, size?: { rows: number; cols: number }) => {
    const now = current(item);
    if (!now) return;
    const p = { ...now.data.p, rows: size?.rows ?? saved.rows, cols: size?.cols ?? saved.cols };
    sessionStore.getState().commitObjectIR(item.id, now, { ...now, data: { ...now.data, cells: next.slice(0, LIFE_CELLS_MAX), gen: g, p } }, label);
  };
  const setOpt = (k: "auto" | "wrap", v: boolean, label: string) => {
    const now = current(item);
    if (now) sessionStore.getState().commitObjectIR(item.id, now, { ...now, data: { ...now.data, p: { ...now.data.p, rows: saved.rows, cols: saved.cols, [k]: v ? 1 : 0 } } }, label);
  };

  const play = () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      const L = loop.current;
      if (L) save(L.cells, L.gen, tr("라이프 게임", "Game of Life"), { rows: L.rows, cols: L.cols });
      loop.current = null;
      setRun(null);
      return;
    }
    setBrush(null);
    loop.current = { cells: ir.data.cells ?? [], rows: saved.rows, cols: saved.cols, gen: ir.data.gen ?? 0 };
    setRun({ ...loop.current });
    setHist([loop.current.cells.length]);
    const tick = () => {
      const L = loop.current;
      if (!L) return;
      L.cells = lifeStep(L.cells, L.rows, L.cols, wrap);
      if (auto && !wrap) {
        const g = lifeGrow(L.cells, L.rows, L.cols);
        if (g) {
          // 위·왼쪽으로 넓혔으면 보던 자리도 같이 민다
          if (g.dr || g.dc) setView((v) => ({ ...v, cx: v.cx + g.dc, cy: v.cy + g.dr }));
          L.cells = g.cells;
          L.rows = g.rows;
          L.cols = g.cols;
        }
      }
      if (L.cells.length > LIFE_CELLS_MAX) L.cells = L.cells.slice(0, LIFE_CELLS_MAX);
      L.gen += 1;
      setRun({ ...L });
      setHist((h) => [...h.slice(-239), L.cells.length]);
      timer.current = setTimeout(tick, speedRef.current);
    };
    timer.current = setTimeout(tick, speedRef.current);
  };

  // ── 판 좌표 ↔ 화면
  const cellAt = (clientX: number, clientY: number, el: Element): [number, number] => {
    const b = el.getBoundingClientRect();
    const sx = ((clientX - b.left) / b.width) * W;
    const sy = ((clientY - b.top) / b.height) * Hv;
    return [Math.floor(cy + (sy - Hv / 2) / cs), Math.floor(cx + (sx - W / 2) / cs)];
  };
  const inBoard = ([r, c]: [number, number]) => r >= 0 && c >= 0 && r < rows && c < cols;
  const zoomTo = (z: number, ax?: number, ay?: number) => {
    const nz = Math.max(1, Math.min(24, z));
    // 화면 점 (ax, ay) 아래의 칸이 그대로 있게
    const px = ax ?? W / 2;
    const py = ay ?? Hv / 2;
    const c = cx + (px - W / 2) / cs;
    const r = cy + (py - Hv / 2) / cs;
    const ncs = fit * nz;
    setView({ z: nz, cx: Math.max(0, Math.min(cols, c - (px - W / 2) / ncs)), cy: Math.max(0, Math.min(rows, r - (py - Hv / 2) / ncs)) });
  };

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "paint"; value: boolean; last: string } | { kind: "pan"; x: number; y: number } | { kind: "pinch"; d: number; z: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!interactive) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) gesture.current = { kind: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), z: view.z };
      setDraft(null);
      return;
    }
    const at = cellAt(e.clientX, e.clientY, e.currentTarget);
    if (mode === "pan" || playing) {
      gesture.current = { kind: "pan", x: e.clientX, y: e.clientY };
      return;
    }
    if (!inBoard(at)) return;
    if (brush) {
      const shape = LIFE_PATTERNS.find((p) => p.key === brush);
      if (shape) save(lifeStamp(cells, shape.cells, at[0], at[1], rows, cols), gen, tr(`${shape.ko} 놓기`, `Place ${shape.en}`));
      return;
    }
    const has = cells.some(([a, b]) => a === at[0] && b === at[1]);
    const value = !has;
    gesture.current = { kind: "paint", value, last: `${at[0]},${at[1]}` };
    setDraft(value ? [...cells, at] : cells.filter(([a, b]) => !(a === at[0] && b === at[1])));
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const p = ptrs.current.get(e.pointerId);
    if (!p) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch") {
      const [a, b] = [...ptrs.current.values()];
      if (a && b) {
        const rect = e.currentTarget.getBoundingClientRect();
        zoomTo((g.z * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(10, g.d), ((a.x + b.x) / 2 - rect.left) * (W / rect.width), ((a.y + b.y) / 2 - rect.top) * (Hv / rect.height));
      }
      return;
    }
    if (g.kind === "pan") {
      if (view.z <= 1.001) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      g.x = e.clientX;
      g.y = e.clientY;
      setView((v) => ({ ...v, cx: Math.max(0, Math.min(cols, v.cx - dx / cs)), cy: Math.max(0, Math.min(rows, v.cy - dy / cs)) }));
      return;
    }
    const at = cellAt(e.clientX, e.clientY, e.currentTarget);
    const key = `${at[0]},${at[1]}`;
    if (key === g.last || !inBoard(at)) return;
    g.last = key;
    setDraft((d) => {
      const base = d ?? cells;
      const has = base.some(([a, b]) => a === at[0] && b === at[1]);
      if (g.value && !has) return [...base, at];
      if (!g.value && has) return base.filter(([a, b]) => !(a === at[0] && b === at[1]));
      return base;
    });
  };
  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    ptrs.current.delete(e.pointerId);
    const g = gesture.current;
    if (ptrs.current.size > 0) return;
    gesture.current = null;
    if (g?.kind === "paint" && draft) {
      save(draft, gen, tr("칸 칠하기", "Paint cells"));
      setDraft(null);
    }
  };
  // Ctrl/⌘ + 휠 = 확대 (그냥 휠은 노트 스크롤)
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !interactive) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const b = el.getBoundingClientRect();
      zoomTo(view.z * Math.exp(-e.deltaY * 0.0025), ((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * Hv);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // ── 그리기: 보이는 칸만, 한 경로로
  const r0 = Math.max(0, Math.floor(cy - Hv / 2 / cs) - 1);
  const r1 = Math.min(rows, Math.ceil(cy + Hv / 2 / cs) + 1);
  const c0 = Math.max(0, Math.floor(cx - W / 2 / cs) - 1);
  const c1 = Math.min(cols, Math.ceil(cx + W / 2 / cs) + 1);
  const gap = cs > 7 ? Math.min(1, cs * 0.08) : 0;
  const side = Math.max(1, cs - 2 * gap);
  let live = "";
  for (const [r, c] of cells) if (r >= r0 && r < r1 && c >= c0 && c < c1) live += `M${(SX(c) + gap).toFixed(1)},${(SY(r) + gap).toFixed(1)}h${side.toFixed(1)}v${side.toFixed(1)}h${(-side).toFixed(1)}z`;
  let gridPath = "";
  if (cs >= 5) {
    for (let c = c0; c <= c1; c++) gridPath += `M${SX(c).toFixed(1)},${SY(r0).toFixed(1)}V${SY(r1).toFixed(1)}`;
    for (let r = r0; r <= r1; r++) gridPath += `M${SX(c0).toFixed(1)},${SY(r).toFixed(1)}H${SX(c1).toFixed(1)}`;
  }
  const pop = cells.length;
  const hmax = Math.max(1, ...hist);
  const spark = hist.length > 1 ? hist.map((v, i) => `${i ? "L" : "M"}${((i / (hist.length - 1)) * 120).toFixed(1)},${(26 - (v / hmax) * 22).toFixed(1)}`).join("") : "";
  const resize = (dr: number, dc: number) => {
    const nr = Math.max(LIFE_MIN, Math.min(LIFE_MAX, rows + dr));
    const nc = Math.max(LIFE_MIN, Math.min(LIFE_MAX, cols + dc));
    if (nr === rows && nc === cols) return;
    save(lifeResize(cells, nr, nc), gen, dr + dc > 0 ? tr("판 넓히기", "Grow board") : tr("판 줄이기", "Shrink board"), { rows: nr, cols: nc });
  };
  const brushInfo = LIFE_PATTERNS.find((p) => p.key === brush);
  const small = { ...btn, padding: 0, minWidth: 26, minHeight: 26 } as const;
  const dis = (d: boolean) => ({ opacity: d ? 0.4 : 1 });

  return (
    <>
      <svg
        ref={svgRef}
        width={W}
        height={Hv}
        role="img"
        aria-label={tr(`라이프 게임 판 ${cols}×${rows}`, `Game of Life board ${cols}×${rows}`)}
        style={{ display: "block", pointerEvents: interactive ? "auto" : "none", touchAction: "none", cursor: interactive ? (mode === "pan" || playing ? "grab" : brush ? "copy" : "crosshair") : undefined, background: "#fff", borderRadius: 6, overflow: "hidden" }}
        data-own-pinch=""
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <rect x={SX(0)} y={SY(0)} width={cols * cs} height={rows * cs} fill="#F7F8FA" stroke={theme.color.sub} strokeWidth={1} />
        {gridPath && <path d={gridPath} stroke="#E3E6EB" strokeWidth={0.6} />}
        <path d={live} fill="#2F6DB5" />
        {view.z > 1.001 && (
          <text x={W - 8} y={16} textAnchor="end" fontSize={11.5} fill={theme.color.asymptote}>
            ×{view.z.toFixed(1)}
          </text>
        )}
      </svg>
      {interactive && (
        <div data-export-skip style={{ display: "grid", gap: 6, marginTop: 6 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6 }}>
            <button type="button" aria-label={playing ? tr("멈추기", "Pause") : tr("재생", "Play")} onClick={play} style={onBtn}>
              {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? tr("멈추기", "Pause") : tr("재생", "Play")}
            </button>
            <button type="button" disabled={playing} onClick={() => save(lifeStep(cells, rows, cols, wrap), gen + 1, tr("한 세대", "One generation"))} style={{ ...btn, ...dis(playing) }}>
              <StepForward size={14} /> {tr("한 세대", "Step")}
            </button>
            <button type="button" disabled={playing} onClick={() => save([], 0, tr("모두 지우기", "Clear all"))} style={{ ...btn, ...dis(playing) }}>
              {tr("지우기", "Clear")}
            </button>
            <button type="button" disabled={playing} onClick={() => save(lifeRandom(0.3, Date.now() % 1e9, rows, cols), 0, tr("무작위 채우기", "Random fill"))} style={{ ...btn, ...dis(playing) }}>
              {tr("무작위", "Random")}
            </button>
            <span style={{ width: 200 }}>
              <Slider label="⏱" name={tr("재생 속도", "Speed")} value={440 - speed} min={40} max={430} step={10} show={tr(`${Math.round(1000 / speed)}/초`, `${Math.round(1000 / speed)}/s`)} onSlide={(v) => setSpeed(440 - v)} />
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 10, fontSize: 12.5, color: theme.color.asymptote }}>
            <span>
              {tr("세대", "Gen")} <b style={{ color: theme.color.ink, fontFamily: MONO }}>{gen}</b>
            </span>
            <span>
              {tr("산 칸", "Alive")} <b style={{ color: theme.color.ink, fontFamily: MONO }}>{pop}</b>
            </span>
            {spark && (
              <svg width={120} height={28} aria-label={tr("산 칸 수 그래프", "Population graph")}>
                <path d={spark} fill="none" stroke={theme.color.accent} strokeWidth={1.4} />
              </svg>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 4 }}>
            <span style={{ fontSize: 12, color: theme.color.asymptote, marginRight: 2 }}>{tr("무늬 찍기", "Stamp")}</span>
            {LIFE_PATTERNS.map((p) => (
              <button key={p.key} type="button" disabled={playing} aria-pressed={brush === p.key} onClick={() => setBrush(brush === p.key ? null : p.key)} style={{ ...(brush === p.key ? onBtn : btn), ...dis(playing) }}>
                {tr(p.ko, p.en)}
              </button>
            ))}
          </div>
          {brushInfo && <div style={{ textAlign: "center", fontSize: 12, color: theme.color.accent }}>{tr(`판을 톡 하면 그 자리에 ${brushInfo.ko}를 놓아요 (다시 누르면 그만)`, `Tap the board to place a ${brushInfo.en} there (tap the button again to stop)`)}</div>}
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6, fontSize: 12.5, color: theme.color.ink }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {tr("가로", "Cols")}
              <button type="button" style={{ ...small, ...dis(playing || cols <= LIFE_MIN) }} disabled={playing || cols <= LIFE_MIN} onClick={() => resize(0, -10)} aria-label={tr("가로 줄이기", "Fewer columns")}>
                −
              </button>
              <b style={{ fontFamily: MONO, minWidth: 26, textAlign: "center" }}>{cols}</b>
              <button type="button" style={{ ...small, ...dis(playing || cols >= LIFE_MAX) }} disabled={playing || cols >= LIFE_MAX} onClick={() => resize(0, 10)} aria-label={tr("가로 늘리기", "More columns")}>
                +
              </button>
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {tr("세로", "Rows")}
              <button type="button" style={{ ...small, ...dis(playing || rows <= LIFE_MIN) }} disabled={playing || rows <= LIFE_MIN} onClick={() => resize(-10, 0)} aria-label={tr("세로 줄이기", "Fewer rows")}>
                −
              </button>
              <b style={{ fontFamily: MONO, minWidth: 26, textAlign: "center" }}>{rows}</b>
              <button type="button" style={{ ...small, ...dis(playing || rows >= LIFE_MAX) }} disabled={playing || rows >= LIFE_MAX} onClick={() => resize(10, 0)} aria-label={tr("세로 늘리기", "More rows")}>
                +
              </button>
            </span>
            <button type="button" aria-pressed={auto} disabled={playing || wrap} onClick={() => setOpt("auto", !auto, tr("가장자리에서 넓히기", "Auto-grow at edges"))} style={{ ...(auto ? onBtn : btn), ...dis(playing || wrap) }}>
              {tr("가장자리에서 넓히기", "Auto-grow")}
            </button>
            <button type="button" aria-pressed={wrap} disabled={playing} onClick={() => setOpt("wrap", !wrap, tr("가장자리 잇기", "Wrap edges"))} style={{ ...(wrap ? onBtn : btn), ...dis(playing) }}>
              {tr("가장자리 잇기 (도넛)", "Wrap (torus)")}
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 6 }}>
            <button type="button" aria-pressed={mode === "draw"} onClick={() => setMode("draw")} style={mode === "draw" ? onBtn : btn}>
              {tr("칠하기", "Draw")}
            </button>
            <button type="button" aria-pressed={mode === "pan"} onClick={() => setMode("pan")} style={mode === "pan" ? onBtn : btn}>
              {tr("옮겨 보기", "Pan")}
            </button>
            <button type="button" style={small} onClick={() => zoomTo(view.z / 1.4)} aria-label={tr("작게 보기", "Zoom out")} disabled={view.z <= 1.001}>
              −
            </button>
            <button type="button" style={small} onClick={() => zoomTo(view.z * 1.4)} aria-label={tr("크게 보기", "Zoom in")}>
              +
            </button>
            <button type="button" style={btn} onClick={() => setView({ z: 1, cx: 0, cy: 0 })} disabled={view.z <= 1.001}>
              {tr("전체 보기", "Fit")}
            </button>
          </div>
          <div style={{ textAlign: "center", fontSize: 11.5, color: theme.color.asymptote, wordBreak: "keep-all" }}>{tr("끌어서 칸 칠하기 · 두 손가락이나 Ctrl+휠로 확대 · 확대하면 '옮겨 보기'로 이동", "Drag to paint · pinch or Ctrl+wheel to zoom · use Pan to move when zoomed")}</div>
        </div>
      )}
    </>
  );
}

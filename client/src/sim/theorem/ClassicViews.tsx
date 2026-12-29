import { Pause, Play, Plus, RotateCcw, Minus } from "lucide-react";
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { tr } from "../../i18n";
import { Slider } from "../../render/figureKit";
import { theme } from "../../render/theme";
import { Note } from "../notes";
import {
  BASEL,
  baselSum,
  boundaryPoints,
  buffonPi,
  circleImage,
  diceMean,
  diceRun,
  diceVar,
  dist,
  interiorPoints,
  isSimple,
  napoleon,
  normalPdf,
  POLYS,
  rollTo,
  shoelace,
  throwNeedles,
  windingNumber,
  type DiceRun,
  type P2,
} from "./classics";
import { btn, Controls, Num, onBtn, ORANGE, overlayText, Pills, Readout, SliderBox, useLoop } from "./kit";
import type { BaselState, BuffonState, CltState, FtaState, NapoleonState, PickState, ViewProps } from "./state";

/**
 * 고전 수학 정리 6개 — 그림 객체와 같은 모양 (그림 먼저 · 가운데 알약 · 슬라이더 · 설명은 <Note>).
 * 계산은 classics.ts (시험 있음).
 */

const BLUE = theme.color.accent;
const GREY = theme.color.asymptote;
const INK = theme.color.ink;
const GRID = "#EEF0F3";

/** 화면 좌표 → SVG 좌표 (노트 확대·축소와 무관) */
function svgPoint(e: RPointerEvent<SVGElement>, svg: SVGSVGElement | null, W: number, H: number): P2 {
  const r = svg?.getBoundingClientRect();
  if (!r || r.width === 0) return [0, 0];
  return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height];
}

const playBtn = (on: boolean, onClick: () => void, label: string, interactive: boolean) => (
  <button type="button" style={on ? onBtn : btn} onClick={onClick} disabled={!interactive}>
    {on ? <Pause size={14} /> : <Play size={14} />} {on ? tr("멈추기", "Pause") : label}
  </button>
);

// ─────────────────────────── 중심극한정리
const CLT_MAX = 20000;
export function CltView({ W, interactive, st, set }: ViewProps<CltState>): ReactElement {
  const H = Math.round(Math.min(W * 0.58, 360));
  const [play, setPlay] = useState(false);
  const run = useRef<DiceRun | null>(null);
  if (!run.current || run.current.n !== st.n || run.current.seed !== st.seed || run.current.count > st.count) run.current = diceRun(st.n, st.seed);
  rollTo(run.current, st.count);
  const hist = run.current.hist;
  const cnt = useRef(st.count);
  cnt.current = st.count;
  useLoop(
    play,
    () => {
      const c = cnt.current;
      if (c >= CLT_MAX) return false;
      set({ count: Math.min(CLT_MAX, c + Math.max(10, Math.round(c * 0.04))) }, false, "");
      return true;
    },
    () => {
      setPlay(false);
      set({}, true, tr("주사위 굴리기", "Roll dice"));
    },
  );
  const n = st.n;
  const mu = diceMean(n);
  const v = diceVar(n);
  // 잰 평균·표준편차
  let m = 0;
  let m2 = 0;
  hist.forEach((c, i) => {
    m += c * (i + n);
    m2 += c * (i + n) ** 2;
  });
  const N = Math.max(1, st.count);
  m /= N;
  const sd = Math.sqrt(Math.max(0, m2 / N - m * m));
  const peak = Math.max(...hist, st.count * normalPdf(mu, mu, v) * 1.02, 1);
  const padL = 10;
  const padB = 22;
  const bw = (W - 2 * padL) / hist.length;
  const X = (s: number) => padL + (s - n + 0.5) * bw;
  const Y = (c: number) => H - padB - (c / peak) * (H - padB - 14);
  const curve = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 200; i++) {
      const s = n - 0.5 + (i / 200) * (5 * n + 1);
      pts.push(`${X(s).toFixed(1)},${Y(st.count * normalPdf(s, mu, v)).toFixed(1)}`);
    }
    return pts.join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, st.count, W, H, peak]);
  const ticks = [n, Math.round(mu), 6 * n];
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("주사위 합 히스토그램", "Histogram of dice sums")}>
        <line x1={padL} x2={W - padL} y1={H - padB} y2={H - padB} stroke={INK} strokeWidth={1} />
        {hist.map((c, i) => (c > 0 ? <rect key={i} x={padL + i * bw + 0.5} y={Y(c)} width={Math.max(0.8, bw - 1)} height={H - padB - Y(c)} fill={BLUE} fillOpacity={0.28} /> : null))}
        {st.count > 0 && <polyline points={curve} fill="none" stroke={ORANGE} strokeWidth={2} />}
        {ticks.map((t) => (
          <text key={t} x={X(t)} y={H - 6} textAnchor="middle" style={overlayText}>
            {t}
          </text>
        ))}
      </svg>
      <Readout>
        {tr("주사위 ", "")}
        <Num>{n}</Num>
        {tr("개 합 · 표본 ", " dice · samples ")}
        <Num color={BLUE}>{st.count.toLocaleString("en-US")}</Num>
        {" · μ "}
        <Num>{m.toFixed(2)}</Num>
        <span style={{ color: GREY }}>{` (${mu})`}</span>
        {" · σ "}
        <Num>{sd.toFixed(2)}</Num>
        <span style={{ color: GREY }}>{` (${Math.sqrt(v).toFixed(2)})`}</span>
      </Readout>
      <Controls>
        {playBtn(play, () => (play ? set({}, true, tr("주사위 굴리기", "Roll dice")) : null, setPlay(!play)), tr("굴리기", "Roll"), interactive)}
        <button type="button" style={btn} disabled={!interactive || st.count >= CLT_MAX} onClick={() => set({ count: Math.min(CLT_MAX, st.count + 1000) }, true, tr("주사위 굴리기", "Roll dice"))}>
          <Plus size={14} /> 1000
        </button>
        <button type="button" style={btn} disabled={!interactive} onClick={() => (setPlay(false), set({ count: 0, seed: st.seed + 1 }, true, tr("처음부터", "Start over")))}>
          <RotateCcw size={14} /> {tr("처음부터", "Start over")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="n" name={tr("주사위 개수", "Number of dice")} value={n} min={1} max={30} step={1} show={`${n}`} onSlide={(x, done) => set({ n: Math.round(x) }, done, tr("주사위 개수", "Number of dice"))} />
      </SliderBox>
      <Note>
        {tr(
          "어떤 분포든 독립인 값을 많이 더하면 합은 정규분포(주황 곡선)에 가까워진다. 주사위 1개는 평평하지만 n이 커질수록 종 모양.",
          "Add up many independent values of any distribution and the sum approaches a normal curve (orange). One die is flat; more dice make a bell.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────── 뷔퐁의 바늘
const BUFFON_MAX = 5000;
export function BuffonView({ W, interactive, st, set }: ViewProps<BuffonState>): ReactElement {
  const H = Math.round(Math.min(W * 0.6, 380));
  const gap = Math.max(34, Math.min(56, W / 9)); // 선 간격 (px)
  const wU = W / gap;
  const hU = H / gap;
  const [play, setPlay] = useState(false);
  const needles = useMemo(() => throwNeedles(st.count, st.L, wU, hU, st.seed), [st.count, st.L, wU, hU, st.seed]);
  const hits = needles.reduce((a, b) => a + (b.hit ? 1 : 0), 0);
  const est = buffonPi(st.L, st.count, hits);
  const cnt = useRef(st.count);
  cnt.current = st.count;
  useLoop(
    play,
    () => {
      const c = cnt.current;
      if (c >= BUFFON_MAX) return false;
      set({ count: Math.min(BUFFON_MAX, c + Math.max(5, Math.round(c * 0.03))) }, false, "");
      return true;
    },
    () => {
      setPlay(false);
      set({}, true, tr("바늘 던지기", "Drop needles"));
    },
  );
  const lines: number[] = [];
  for (let k = 0; k <= Math.ceil(hU); k++) lines.push(k * gap);
  const show = needles.length > 1500 ? needles.slice(needles.length - 1500) : needles; // 그림은 최근 1500개만
  const half = (st.L * gap) / 2;
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("평행선 위에 떨어진 바늘", "Needles dropped on parallel lines")}>
        {lines.map((y) => (
          <line key={y} x1={0} x2={W} y1={y} y2={y} stroke={INK} strokeWidth={1} strokeOpacity={0.55} />
        ))}
        {show.map((nd, i) => {
          const cx = nd.x * gap;
          const cy = nd.y * gap;
          const dx = Math.cos(nd.a) * half;
          const dy = Math.sin(nd.a) * half;
          return <line key={i} x1={cx - dx} y1={cy - dy} x2={cx + dx} y2={cy + dy} stroke={nd.hit ? ORANGE : BLUE} strokeOpacity={nd.hit ? 0.9 : 0.45} strokeWidth={1.3} strokeLinecap="round" />;
        })}
      </svg>
      <Readout>
        {tr("바늘 ", "Needles ")}
        <Num>{st.count.toLocaleString("en-US")}</Num>
        {tr(" · 걸침 ", " · crossing ")}
        <Num color={ORANGE}>{hits.toLocaleString("en-US")}</Num>
        {" · π ≈ "}
        <Num color={BLUE}>{Number.isFinite(est) ? est.toFixed(4) : "—"}</Num>
        {Number.isFinite(est) && <span style={{ color: GREY }}>{` (${tr("오차", "error")} ${(Math.abs(est - Math.PI) / Math.PI * 100).toFixed(2)}%)`}</span>}
      </Readout>
      <Controls>
        {playBtn(play, () => (play ? set({}, true, tr("바늘 던지기", "Drop needles")) : null, setPlay(!play)), tr("던지기", "Drop"), interactive)}
        <button type="button" style={btn} disabled={!interactive || st.count >= BUFFON_MAX} onClick={() => set({ count: Math.min(BUFFON_MAX, st.count + 100) }, true, tr("바늘 던지기", "Drop needles"))}>
          <Plus size={14} /> 100
        </button>
        <button type="button" style={btn} disabled={!interactive} onClick={() => (setPlay(false), set({ count: 0, seed: st.seed + 1 }, true, tr("처음부터", "Start over")))}>
          <RotateCcw size={14} /> {tr("처음부터", "Start over")}
        </button>
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="L" name={tr("바늘 길이 (선 간격 1)", "Needle length (line gap 1)")} value={st.L} min={0.2} max={1} step={0.05} show={st.L.toFixed(2)} onSlide={(x, done) => set({ L: x }, done, tr("바늘 길이", "Needle length"))} />
      </SliderBox>
      <Note>
        {tr(
          "간격 1인 평행선에 길이 L(≤ 1)인 바늘을 던지면 선에 걸칠 확률은 2L/π. 그래서 π ≈ 2L × 던진 수 ÷ 걸친 수 (뷔퐁, 1777).",
          "Drop a needle of length L (≤ 1) on lines 1 apart: it crosses a line with probability 2L/π, so π ≈ 2L × drops ÷ crossings (Buffon, 1777).",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────── 바젤 문제
export function BaselView({ W, interactive, st, set }: ViewProps<BaselState>): ReactElement {
  const H = Math.round(Math.min(W * 0.55, 340));
  const n = st.n;
  const S = baselSum(n);
  // 왼쪽: 한 변 1/k 정사각형을 폭 1.7인 선반에 차례로 쌓는다 (전체 넓이 = 부분합)
  const leftW = Math.round(W * 0.46);
  const shelf = 1.7;
  const squares = useMemo(() => {
    const out: Array<{ x: number; y: number; s: number; k: number }> = [];
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (let k = 1; k <= n; k++) {
      const s = 1 / k;
      if (x + s > shelf + 1e-9) {
        y += rowH;
        x = 0;
        rowH = 0;
      }
      out.push({ x, y, s, k });
      x += s;
      rowH = Math.max(rowH, s);
    }
    return out;
  }, [n]);
  const unit = Math.min((leftW - 16) / shelf, (H - 30) / 1.75);
  // 오른쪽: 부분합 S_k 와 π²/6
  const rx0 = leftW + 14;
  const rW = W - rx0 - 8;
  const kMax = Math.max(n, 10);
  const RX = (k: number) => rx0 + ((k - 1) / Math.max(1, kMax - 1)) * rW;
  const RY = (v: number) => H - 22 - ((v - 1) / (1.75 - 1)) * (H - 40);
  const pts: string[] = [];
  let acc = 0;
  for (let k = 1; k <= n; k++) {
    acc += 1 / (k * k);
    pts.push(`${RX(k).toFixed(1)},${RY(acc).toFixed(1)}`);
  }
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("1/k² 정사각형과 부분합", "Squares of side 1/k and partial sums")}>
        {squares.map((q) => (
          <rect key={q.k} x={8 + q.x * unit} y={8 + q.y * unit} width={Math.max(0.6, q.s * unit - 0.6)} height={Math.max(0.6, q.s * unit - 0.6)} fill={BLUE} fillOpacity={0.12 + 0.5 / q.k} stroke={BLUE} strokeWidth={0.6} />
        ))}
        <text x={8} y={H - 6} style={overlayText}>
          {tr("정사각형 넓이 합 = 부분합", "total square area = partial sum")}
        </text>
        <line x1={rx0} x2={rx0 + rW} y1={RY(BASEL)} y2={RY(BASEL)} stroke={ORANGE} strokeWidth={1.5} strokeDasharray="5 3" />
        <text x={rx0 + rW} y={RY(BASEL) - 5} textAnchor="end" style={{ ...overlayText, fill: ORANGE }}>
          π²/6
        </text>
        <line x1={rx0} x2={rx0 + rW} y1={RY(1)} y2={RY(1)} stroke={GRID} />
        <polyline points={pts.join(" ")} fill="none" stroke={BLUE} strokeWidth={1.8} />
        {n <= 40 && pts.map((p, i) => <circle key={i} cx={Number(p.split(",")[0])} cy={Number(p.split(",")[1])} r={2.2} fill={BLUE} />)}
        <text x={rx0} y={H - 6} style={overlayText}>
          k = 1
        </text>
        <text x={rx0 + rW} y={H - 6} textAnchor="end" style={overlayText}>
          {kMax}
        </text>
      </svg>
      <Readout>
        <Num>{`S${toSub(n)}`}</Num>
        {" = "}
        <Num color={BLUE}>{S.toFixed(6)}</Num>
        {" · π²/6 = "}
        <Num color={ORANGE}>{BASEL.toFixed(6)}</Num>
        <span style={{ color: GREY }}>{` · ${tr("차이", "gap")} ${(BASEL - S).toFixed(4)} ≈ 1/${n}`}</span>
      </Readout>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="n" name={tr("더한 항의 수", "Number of terms")} value={n} min={1} max={200} step={1} show={`${n}`} onSlide={(x, done) => set({ n: Math.round(x) }, done, tr("항의 수", "Terms"))} />
      </SliderBox>
      <Note>
        {tr(
          "1 + 1/4 + 1/9 + 1/16 + … = π²/6 (오일러, 1734). 한 변 1/k인 정사각형을 아무리 많이 모아도 넓이는 π²/6 ≈ 1.645를 넘지 않는다. 남은 차이는 약 1/n.",
          "1 + 1/4 + 1/9 + 1/16 + … = π²/6 (Euler, 1734). However many squares of side 1/k you collect, their area never passes π²/6 ≈ 1.645; the gap left is about 1/n.",
        )}
      </Note>
    </div>
  );
}
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const toSub = (n: number) => String(n).replace(/\d/g, (d) => SUB[Number(d)]!);

// ─────────────────────────── 대수학의 기본 정리
export function FtaView({ W, interactive, st, set }: ViewProps<FtaState>): ReactElement {
  const half = Math.floor(W / 2);
  const H = Math.round(Math.min(half * 1.02, 330));
  const poly = POLYS.find((p) => p.key === st.poly) ?? POLYS[0]!;
  const img = useMemo(() => circleImage(poly.roots, st.R), [poly, st.R]);
  const wind = windingNumber(img);
  const inside = poly.roots.filter(([a, b]) => Math.hypot(a, b) < st.R).length;
  // 왼쪽 z 평면 (−2.6..2.6)
  const zs = (Math.min(half, H) - 16) / 5.2;
  const ZX = (x: number) => half / 2 + x * zs;
  const ZY = (y: number) => H / 2 - y * zs;
  // 오른쪽 w 평면: 곡선 크기에 맞춤
  const big = Math.max(1e-9, ...img.map(([a, b]) => Math.hypot(a, b)));
  const ws = (Math.min(half, H) / 2 - 12) / big;
  const WX = (x: number) => half + half / 2 + x * ws;
  const WY = (y: number) => H / 2 - y * ws;
  const path = img.map(([a, b], i) => `${i ? "L" : "M"}${WX(a).toFixed(1)},${WY(b).toFixed(1)}`).join("");
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr("원과 그 상", "A circle and its image")}>
        <line x1={half} x2={half} y1={6} y2={H - 6} stroke={GRID} />
        {/* z 평면 */}
        <line x1={6} x2={half - 6} y1={ZY(0)} y2={ZY(0)} stroke={GRID} />
        <line x1={ZX(0)} x2={ZX(0)} y1={6} y2={H - 6} stroke={GRID} />
        <circle cx={ZX(0)} cy={ZY(0)} r={st.R * zs} fill={BLUE} fillOpacity={0.06} stroke={BLUE} strokeWidth={1.8} />
        {poly.roots.map(([a, b], i) => {
          const inn = Math.hypot(a, b) < st.R;
          return <circle key={i} cx={ZX(a)} cy={ZY(b)} r={4.5} fill={inn ? ORANGE : "#fff"} stroke={ORANGE} strokeWidth={1.6} />;
        })}
        <text x={8} y={16} style={overlayText}>
          {tr("z 평면 · 근", "z-plane · roots")}
        </text>
        {/* w 평면 */}
        <line x1={half + 6} x2={W - 6} y1={WY(0)} y2={WY(0)} stroke={GRID} />
        <line x1={WX(0)} x2={WX(0)} y1={6} y2={H - 6} stroke={GRID} />
        <path d={path} fill="none" stroke={BLUE} strokeWidth={1.5} />
        <circle cx={WX(0)} cy={WY(0)} r={4} fill={INK} />
        <text x={half + 8} y={16} style={overlayText}>
          {tr("p(z) 평면 (크기 맞춤)", "p(z)-plane (scaled)")}
        </text>
      </svg>
      <Readout>
        {tr("0을 감은 횟수 ", "Winds around 0: ")}
        <Num color={BLUE}>{wind}</Num>
        {tr(" = 원 안의 근 ", " = roots inside: ")}
        <Num color={ORANGE}>{inside}</Num>
        <span style={{ color: GREY }}>{tr(` · 전체 ${poly.roots.length}개`, ` · ${poly.roots.length} in all`)}</span>
      </Readout>
      <div inert={!interactive}>
        <Pills value={poly.key} options={POLYS.map((p) => ({ v: p.key, label: tr(p.ko, p.en) }))} onChange={(k) => set({ poly: k }, true, tr("다항식 바꾸기", "Change polynomial"))} label={tr("다항식", "Polynomial")} />
      </div>
      <SliderBox interactive={interactive} width={W}>
        <Slider label="R" name={tr("원의 반지름", "Circle radius")} value={st.R} min={0.1} max={3} step={0.02} show={st.R.toFixed(2)} onSlide={(x, done) => set({ R: x }, done, tr("반지름", "Radius"))} />
      </SliderBox>
      <Note>
        {tr(
          "n차 다항식은 복소수 근을 정확히 n개 가진다. 원 |z| = R을 p로 옮긴 곡선이 0을 감는 횟수 = 원 안의 근 수 — R을 키우면 결국 n번 감는다.",
          "A degree-n polynomial has exactly n complex roots. The image of the circle |z| = R winds around 0 once per root inside it — make R large and it winds n times.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────── 나폴레옹 정리
export function NapoleonView({ W, interactive, st, set }: ViewProps<NapoleonState>): ReactElement {
  const H = Math.round(Math.min(W * 0.75, 440));
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  // 그림 맞춤: 삼각형 + 바깥 정삼각형이 모두 보이게 (끄는 동안엔 고정 — 놓으면 다시 맞춘다)
  const fitOf = (TT: NapoleonState["T"]) => {
    const { apexes: ap } = napoleon(TT, st.outward);
    const all = [...TT, ...ap];
    const x0 = Math.min(...all.map((p) => p[0]));
    const x1 = Math.max(...all.map((p) => p[0]));
    const y0 = Math.min(...all.map((p) => p[1]));
    const y1 = Math.max(...all.map((p) => p[1]));
    const s = Math.min((W - 24) / Math.max(1e-6, x1 - x0), (H - 24) / Math.max(1e-6, y1 - y0));
    return { s, ox: W / 2 - ((x0 + x1) / 2) * s, oy: H / 2 - ((y0 + y1) / 2) * s };
  };
  const view = useRef(fitOf(st.T));
  if (drag.current === null) view.current = fitOf(st.T);
  const vw = view.current;
  const toPx = (p: P2): P2 => [vw.ox + p[0] * vw.s, vw.oy + p[1] * vw.s];
  const T = st.T.map(toPx) as [P2, P2, P2];
  const { apexes, centers } = napoleon(T, st.outward);
  const d = [dist(centers[0]!, centers[1]!), dist(centers[1]!, centers[2]!), dist(centers[2]!, centers[0]!)].map((x) => x / vw.s);
  const poly = (ps: P2[]) => ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const move = (e: RPointerEvent<SVGSVGElement>, done: boolean) => {
    const i = drag.current;
    if (i === null) return;
    const [x, y] = svgPoint(e, svg.current, W, H);
    const cx = Math.min(W - 10, Math.max(10, x));
    const cy = Math.min(H - 10, Math.max(10, y));
    const u: P2 = [(cx - vw.ox) / vw.s, (cy - vw.oy) / vw.s];
    const next = st.T.map((p, k) => (k === i ? u : p)) as NapoleonState["T"];
    if (done) drag.current = null;
    set({ T: next }, done, tr("꼭짓점 옮기기", "Move vertex"));
  };
  const sides: Array<[P2, P2]> = [
    [T[0], T[1]],
    [T[1], T[2]],
    [T[2], T[0]],
  ];
  return (
    <div>
      <svg
        ref={svg}
        width={W}
        height={H}
        style={{ display: "block", touchAction: "none" }}
        role="img"
        aria-label={tr("나폴레옹 정리 그림", "Napoleon's theorem")}
        onPointerMove={(e) => move(e, false)}
        onPointerUp={(e) => move(e, true)}
        onPointerCancel={(e) => move(e, true)}
      >
        {sides.map(([p, q], i) => (
          <polygon key={i} points={poly([p, q, apexes[i]!])} fill={BLUE} fillOpacity={0.07} stroke={BLUE} strokeOpacity={0.45} strokeWidth={1} />
        ))}
        <polygon points={poly(T)} fill={BLUE} fillOpacity={0.12} stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        <polygon points={poly(centers)} fill={ORANGE} fillOpacity={0.14} stroke={ORANGE} strokeWidth={2} strokeLinejoin="round" />
        {centers.map((c, i) => (
          <circle key={i} cx={c[0]} cy={c[1]} r={3.5} fill={ORANGE} />
        ))}
        {T.map((p, i) => (
          <circle
            key={i}
            cx={p[0]}
            cy={p[1]}
            r={9}
            fill="#fff"
            stroke={INK}
            strokeWidth={1.6}
            style={{ cursor: interactive ? "grab" : undefined }}
            onPointerDown={(e) => {
              if (!interactive) return;
              drag.current = i;
              (e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(e.pointerId);
            }}
          />
        ))}
        {T.map((p, i) => (
          <text key={`t${i}`} x={p[0]} y={p[1] + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={INK} pointerEvents="none">
            {"ABC"[i]}
          </text>
        ))}
      </svg>
      <Readout>
        {tr("주황 삼각형의 세 변 ", "Orange triangle sides ")}
        {d.map((x, i) => (
          <span key={i}>
            {i ? " · " : ""}
            <Num color={ORANGE}>{x.toFixed(3)}</Num>
          </span>
        ))}
        <span style={{ color: GREY }}>{tr(" — 언제나 정삼각형", " — always equilateral")}</span>
      </Readout>
      <div inert={!interactive}>
        <Pills
          value={st.outward ? "out" : "in"}
          options={[
            { v: "out", label: tr("바깥쪽", "Outward") },
            { v: "in", label: tr("안쪽", "Inward") },
          ]}
          onChange={(v) => set({ outward: v === "out" }, true, tr("정삼각형 방향", "Triangle side"))}
          label={tr("정삼각형을 세우는 쪽", "Which side to build on")}
        />
      </div>
      <Note>
        {tr(
          "어떤 삼각형이든 세 변에 정삼각형을 세우고 그 중심을 이으면 정삼각형이 된다. 꼭짓점 A·B·C를 끌어 보세요.",
          "Build an equilateral triangle on each side of any triangle; their centres always form an equilateral triangle. Drag A, B and C.",
        )}
      </Note>
    </div>
  );
}

// ─────────────────────────── 픽의 정리
const PICK_W = 10;
const PICK_H = 7;
export function PickView({ W, interactive, st, set }: ViewProps<PickState>): ReactElement {
  const cell = Math.min((W - 24) / PICK_W, 46);
  const H = Math.round(cell * PICK_H + 24);
  const ox = (W - cell * PICK_W) / 2;
  const oy = 12;
  const X = (gx: number) => ox + gx * cell;
  const Y = (gy: number) => oy + (PICK_H - gy) * cell;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const P = st.P;
  const simple = isSimple(P);
  const A = shoelace(P);
  const B = boundaryPoints(P);
  const inner = useMemo(() => (simple ? interiorPoints(P) : []), [P, simple]);
  const I = inner.length;
  // 경계 격자점
  const bpts: P2[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i]!;
    const b = P[(i + 1) % P.length]!;
    const g = gcdAbs(b[0] - a[0], b[1] - a[1]) || 1;
    for (let k = 0; k < g; k++) bpts.push([a[0] + ((b[0] - a[0]) * k) / g, a[1] + ((b[1] - a[1]) * k) / g]);
  }
  const move = (e: RPointerEvent<SVGSVGElement>, done: boolean) => {
    const i = drag.current;
    if (i === null) return;
    const [x, y] = svgPoint(e, svg.current, W, H);
    const gx = Math.min(PICK_W, Math.max(0, Math.round((x - ox) / cell)));
    const gy = Math.min(PICK_H, Math.max(0, Math.round(PICK_H - (y - oy) / cell)));
    const cur = P[i]!;
    const clash = P.some((p, k) => k !== i && p[0] === gx && p[1] === gy);
    if (!clash && (cur[0] !== gx || cur[1] !== gy || done)) set({ P: P.map((p, k) => (k === i ? ([gx, gy] as P2) : p)) }, done, tr("꼭짓점 옮기기", "Move vertex"));
    // 다른 꼭짓점 위에서 손을 떼도, 끌던 중 보여 준 자리는 기록한다
    else if (clash && done) set({ P }, true, tr("꼭짓점 옮기기", "Move vertex"));
    if (done) drag.current = null;
  };
  const addVertex = () => {
    // 가장 긴 변의 가운데 근처 격자점에 꼭짓점을 끼운다
    let best = 0;
    let bestL = -1;
    for (let i = 0; i < P.length; i++) {
      const l = dist(P[i]!, P[(i + 1) % P.length]!);
      if (l > bestL) [best, bestL] = [i, l];
    }
    const a = P[best]!;
    const b = P[(best + 1) % P.length]!;
    let m: P2 = [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)];
    if (P.some((p) => p[0] === m[0] && p[1] === m[1])) m = [Math.min(PICK_W, m[0] + 1), m[1]];
    const next = [...P.slice(0, best + 1), m, ...P.slice(best + 1)];
    set({ P: next }, true, tr("꼭짓점 더하기", "Add vertex"));
  };
  const removeVertex = () => {
    if (P.length <= 3) return;
    const i = sel ?? P.length - 1;
    setSel(null);
    set({ P: P.filter((_, k) => k !== i) }, true, tr("꼭짓점 빼기", "Remove vertex"));
  };
  return (
    <div>
      <svg
        ref={svg}
        width={W}
        height={H}
        tabIndex={interactive ? 0 : -1}
        style={{ display: "block", touchAction: "none", outline: "none" }}
        role="img"
        aria-label={tr("격자 다각형", "Lattice polygon")}
        onPointerMove={(e) => move(e, false)}
        onPointerUp={(e) => move(e, true)}
        onPointerCancel={(e) => move(e, true)}
        onKeyDown={(e) => {
          if ((e.key === "Delete" || e.key === "Backspace") && sel !== null && P.length > 3) {
            e.preventDefault();
            e.stopPropagation();
            removeVertex();
          }
        }}
      >
        {Array.from({ length: PICK_W + 1 }, (_, gx) => Array.from({ length: PICK_H + 1 }, (_, gy) => <circle key={`${gx}-${gy}`} cx={X(gx)} cy={Y(gy)} r={1.6} fill="#C9CED6" />))}
        <polygon points={P.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")} fill={simple ? BLUE : theme.color.danger} fillOpacity={0.1} stroke={simple ? BLUE : theme.color.danger} strokeWidth={1.8} strokeLinejoin="round" />
        {inner.map((p, i) => (
          <circle key={`i${i}`} cx={X(p[0])} cy={Y(p[1])} r={3.6} fill={BLUE} />
        ))}
        {bpts.map((p, i) => (
          <circle key={`b${i}`} cx={X(p[0])} cy={Y(p[1])} r={3.6} fill={ORANGE} />
        ))}
        {P.map((p, i) => (
          <circle
            key={`v${i}`}
            cx={X(p[0])}
            cy={Y(p[1])}
            r={8}
            fill={sel === i ? ORANGE : "#fff"}
            fillOpacity={sel === i ? 0.35 : 1}
            stroke={INK}
            strokeWidth={1.5}
            style={{ cursor: interactive ? "grab" : undefined }}
            onPointerDown={(e) => {
              if (!interactive) return;
              drag.current = i;
              setSel(i);
              svg.current?.focus({ preventScroll: true });
              svg.current?.setPointerCapture?.(e.pointerId);
            }}
          />
        ))}
      </svg>
      <Readout>
        {simple ? (
          <>
            {tr("넓이 ", "Area ")}
            <Num color={BLUE}>{A}</Num>
            {" = I + B/2 − 1 = "}
            <Num color={BLUE}>{I}</Num>
            {" + "}
            <Num color={ORANGE}>{B}</Num>
            {"/2 − 1 = "}
            <Num>{I + B / 2 - 1}</Num>
          </>
        ) : (
          <span style={{ color: theme.color.danger }}>{tr("변이 꼬였어요 — 꼭짓점을 옮겨 풀어 주세요", "The sides cross — move a vertex to untangle")}</span>
        )}
      </Readout>
      <Controls>
        <button type="button" style={btn} disabled={!interactive || P.length >= 12} onClick={addVertex}>
          <Plus size={14} /> {tr("꼭짓점", "Vertex")}
        </button>
        <button type="button" style={btn} disabled={!interactive || P.length <= 3} onClick={removeVertex}>
          <Minus size={14} /> {sel !== null ? tr("고른 꼭짓점", "Selected vertex") : tr("꼭짓점", "Vertex")}
        </button>
      </Controls>
      <Note>
        {tr(
          "꼭짓점이 모두 격자점인 다각형의 넓이 = 안쪽 점 I(파랑) + 경계 점 B(주황)/2 − 1 (픽, 1899). 꼭짓점을 끌어 모양을 바꿔 보세요.",
          "A polygon with all vertices on grid points has area = interior points I (blue) + boundary points B (orange)/2 − 1 (Pick, 1899). Drag the vertices.",
        )}
      </Note>
    </div>
  );
}
const gcdAbs = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcdAbs(b, a % b));

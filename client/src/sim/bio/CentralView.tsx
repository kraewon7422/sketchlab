import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { Controls, Readout, SliderBox } from "../theorem/kit";
import { AA, CLS_COLOR, CODE, complementDNA } from "./codon";
import { BASE_COLOR } from "./dna";
import { BLUE, clamp01, ease, GREEN, GREY, ORANGE, PlayBtn, PURPLE, RED, seg, TopicPills } from "./kit";
import type { CentralState, ViewProps } from "./state";

/**
 * 복제 · 전사 · 번역 — 진행(0~1)을 끌어서 앞뒤로 보는 그림. 그림은 진행 t의 순수 함수라 되감기가 그대로 된다.
 * 가닥은 교과서 그림처럼 '뼈대 줄 + 염기 막대'로 그린다 (옛 가닥 회색, 새 DNA 파랑, RNA 자주, RNA 프라이머 빨강).
 * 출처: Alberts, Molecular Biology of the Cell 6판 5–6장 (복제 분기점, 오카자키 절편 100–200 nt(진핵) · 1000–2000 nt(세균),
 *   RNA 프라이머 ≈ 10 nt, 전사 거품 ≈ 14 bp, RNA–DNA 혼성 ≈ 8 bp, 리보솜 E·P·A 자리, 방출 인자);
 *   Okazaki et al., PNAS 59:598 (1968). 그림의 길이는 보기 좋게 줄였다(절편 6 nt, 프라이머 2 nt).
 * 서열: 사람 HBB 유전자 앞부분 (NM_000518.5) — 번역은 Met-Val-His-Leu-Thr-Pro-Glu-Glu 다음에 종결 코돈을 붙였다.
 */

const DNA_TOP = "ATGGTGCATCTGACTCCTGAGGAG"; // 5'→3'
const TOPICS = [
  { v: "replication" as const, ko: "복제", en: "Replication" },
  { v: "transcription" as const, ko: "전사", en: "Transcription" },
  { v: "translation" as const, ko: "번역", en: "Translation" },
];
const SPEED = { replication: 1 / 24, transcription: 1 / 18, translation: 1 / 26 };
const OLD = "#5B6472";
const RNA_C = "#B5487A";
const UI = "inherit";

export function CentralView({ W, interactive, st, set, go, k }: ViewProps<CentralState>): ReactElement {
  const [play, setPlay] = useState(false);
  const tRef = useRef(st.t);
  tRef.current = st.t;
  const stage = k === "transcription" ? "transcription" : k === "translation" ? "translation" : "replication";
  useLoop(play, (dt) => {
    const t = tRef.current + dt * SPEED[stage];
    if (t >= 1) {
      setPlay(false);
      set({ t: 1 }, true, tr("재생", "Play"));
      return;
    }
    set({ t }, false, "");
  });
  const toggle = () => {
    if (play) {
      setPlay(false);
      set({}, true, tr("재생", "Play"));
    } else {
      if (st.t >= 0.999) set({ t: 0 }, false, "");
      setPlay(true);
    }
  };
  const t = st.t;
  const H = Math.round(stage === "replication" ? Math.min(Math.max(W * 0.5, 250), 340) : stage === "transcription" ? Math.min(Math.max(W * 0.42, 230), 300) : Math.min(Math.max(W * 0.5, 270), 345));
  const drawn = stage === "replication" ? replication(W, H, t) : stage === "transcription" ? transcription(W, H, t) : translation(W, H, t);
  const topic = TOPICS.find((x) => x.v === stage)!;
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr(topic.ko, topic.en)}>
        {drawn.svg}
      </svg>
      <Readout style={{ minHeight: 18 }}>{drawn.caption}</Readout>
      <SliderBox interactive={interactive} width={W - 24}>
        <Slider label="t" name={tr("진행", "Progress")} value={t} min={0} max={1} step={0.001} show={`${Math.round(t * 100)}%`} onSlide={(v, done) => (setPlay(false), set({ t: v }, done, tr("진행", "Progress")))} />
      </SliderBox>
      <Controls>
        <PlayBtn on={play} onClick={toggle} interactive={interactive} />
      </Controls>
      <TopicPills k={stage} options={TOPICS} go={(v) => (setPlay(false), go(v))} />
      <Note>{drawn.note}</Note>
    </div>
  );
}

interface Drawn {
  svg: ReactNode;
  caption: ReactNode;
  note: ReactNode;
}

// ─────────────────────────────────────── 그리기 부품

/** 칸 너비에 맞춘 크기: 염기 막대 굵기 bw · 길이 bl · 짝 지은 두 뼈대 사이 g */
function dims(cw: number) {
  const bw = Math.max(3, Math.min(15, cw * 0.62));
  const bl = Math.max(8, Math.min(17, cw * 0.72));
  return { bw, bl, g: 2 * bl + 2, letter: bw >= 11 };
}

interface Nt {
  x: number;
  y: number;
  /** 염기가 뻗는 방향 (단위 벡터) */
  nx: number;
  ny: number;
  b: string;
  op?: number;
}

/** 염기 막대 (+ 글자) */
function Bases({ id, nts, bl, bw, letter }: { id: string; nts: Nt[]; bl: number; bw: number; letter: boolean }): ReactElement {
  const fs = Math.min(11, bw * 0.82);
  return (
    <g>
      {nts.map((n, i) => (
        <g key={`${id}${i}`} opacity={n.op ?? 1}>
          <line x1={n.x + n.nx * 1.5} y1={n.y + n.ny * 1.5} x2={n.x + n.nx * bl} y2={n.y + n.ny * bl} stroke={BASE_COLOR[n.b] ?? GREY} strokeWidth={bw} strokeLinecap="round" />
          {letter && (
            <text x={n.x + n.nx * (bl * 0.58)} y={n.y + n.ny * (bl * 0.58) + fs * 0.36} textAnchor="middle" fontSize={fs} fontWeight={700} fill="#fff" pointerEvents="none" style={{ fontFamily: UI }}>
              {n.b}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}

const pathOf = (pts: Array<[number, number]>) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
function Backbone({ pts, color, w = 3, op = 1 }: { pts: Array<[number, number]>; color: string; w?: number; op?: number }): ReactElement | null {
  if (pts.length < 2) return null;
  return <path d={pathOf(pts)} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" opacity={op} />;
}

function Tag({ x, y, children, anchor = "middle", color = GREY, weight }: { x: number; y: number; children: ReactNode; anchor?: "start" | "middle" | "end"; color?: string; weight?: number }): ReactElement {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={11.5} fontWeight={weight} fill={color} stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ fontFamily: UI }}>
      {children}
    </text>
  );
}

/** 단백질(효소) 덩어리 — 옅은 칠 + 테두리 */
function Blob({ cx, cy, rx, ry, color, op = 1 }: { cx: number; cy: number; rx: number; ry: number; color: string; op?: number }): ReactElement {
  return <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={color} fillOpacity={0.16 * op} stroke={color} strokeOpacity={0.75 * op} strokeWidth={1.4} />;
}

// ─────────────────────────────────────── 복제

function replication(W: number, H: number, t: number): Drawn {
  const top = DNA_TOP;
  const bot = complementDNA(top);
  const n = top.length;
  const pad = 18;
  const cw = (W - 2 * pad) / n;
  const { bw, bl, g, letter } = dims(cw);
  const X = (i: number) => pad + (i + 0.5) * cw;
  const yMid = H * 0.5;
  const D = Math.max(g * 1.1, H * 0.5 - g / 2 - bl - 26);
  // 분기점 위치 (칸 단위) — 왼쪽에서 오른쪽으로, 끝에는 화면 밖까지 가서 두 이중 나선이 다 떨어진다
  const F = -3 + (n + 10) * seg(t, 0.03, 0.93);
  const RAMP = 5;
  const open = (i: number) => ease(clamp01((F - i) / RAMP));
  const yT = (i: number) => yMid - g / 2 - D * open(i);
  const yB = (i: number) => yMid + g / 2 + D * open(i);
  // 가닥의 법선 (짝 쪽을 향한다)
  const nT = (i: number): [number, number] => {
    const dy = yT(i + 0.3) - yT(i - 0.3);
    const L = Math.hypot(cw * 0.6, dy);
    return [-dy / L, (cw * 0.6) / L];
  };
  const nB = (i: number): [number, number] => {
    const dy = yB(i + 0.3) - yB(i - 0.3);
    const L = Math.hypot(cw * 0.6, dy);
    return [dy / L, -(cw * 0.6) / L];
  };
  const line = (y: (i: number) => number, a: number, b: number, off = 0, nf?: (i: number) => [number, number]) => {
    const pts: Array<[number, number]> = [];
    for (let i = a; i <= b + 1e-6; i += 0.25) {
      const nn = nf ? nf(i) : [0, 0];
      pts.push([X(i) + nn[0]! * off, y(i) + nn[1]! * off]);
    }
    return pts;
  };
  const els: ReactElement[] = [];
  // 옛 가닥 (주형)
  const ntT: Nt[] = [];
  const ntB: Nt[] = [];
  for (let i = 0; i < n; i++) {
    const a = nT(i);
    const b = nB(i);
    ntT.push({ x: X(i), y: yT(i), nx: a[0], ny: a[1], b: top[i]! });
    ntB.push({ x: X(i), y: yB(i), nx: b[0], ny: b[1], b: bot[i]! });
  }
  els.push(<Backbone key="bT" pts={line(yT, -0.45, n - 0.55)} color={OLD} />, <Backbone key="bB" pts={line(yB, -0.45, n - 0.55)} color={OLD} />);
  els.push(<Bases key="nT" id="t" nts={ntT} bl={bl} bw={bw} letter={letter} />, <Bases key="nB" id="b" nts={ntB} bl={bl} bw={bw} letter={letter} />);

  // 새 가닥: 주형에서 g만큼 안쪽, 염기는 주형 쪽으로
  const newNt = (i: number, onTop: boolean, b: string): Nt => {
    const nn = onTop ? nT(i) : nB(i);
    const y = onTop ? yT(i) : yB(i);
    return { x: X(i) + nn[0] * g, y: y + nn[1] * g, nx: -nn[0], ny: -nn[1], b };
  };
  const newLine = (a: number, b: number, onTop: boolean) => line(onTop ? yT : yB, a, b, g, onTop ? nT : nB);
  const done = F >= n + 6.6;
  const GROW = 1.6; // 지연 가닥 중합 속도 (분기점 속도의 배)
  // 선도 가닥 — 아래 주형 위에서 분기점을 따라 이어서 (처음 2칸은 RNA 프라이머)
  const lead = Math.min(n - 1, F - 2.2);
  if (lead >= 0) {
    const nts: Nt[] = [];
    for (let i = 0; i <= lead; i++) nts.push(newNt(i, false, top[i]!));
    els.push(<Backbone key="Ld" pts={newLine(-0.42, Math.floor(lead) + 0.42, false)} color={BLUE} />);
    if (!done) els.push(<Backbone key="Lp" pts={newLine(-0.42, Math.min(1, Math.floor(lead)) + 0.42, false)} color={RED} w={4.5} />);
    els.push(<Bases key="Ln" id="L" nts={nts} bl={bl} bw={bw} letter={letter} />);
  }
  // 지연 가닥 — 절편 k는 [S·k, S·k+S−1]: 오른쪽 끝 2칸에 프라이머를 놓고 왼쪽으로 자란다
  const S = 6;
  const nk = Math.ceil(n / S);
  const frag = (kk: number) => {
    const a = S * kk;
    const b = Math.min(n - 1, a + S - 1);
    const laid = F - 2.2 - b; // 프라이머를 놓은 뒤 분기점이 간 거리
    const need = b - a - 1;
    const grown = Math.min(need, Math.max(0, laid) * GROW);
    const after = laid - need / GROW; // 다 자란 뒤 지난 거리
    return { a, b, laid, grown, full: grown >= need, after };
  };
  let lagPol: Nt | null = null;
  let primase: Nt | null = null;
  let ligase: Nt | null = null;
  for (let kk = 0; kk < nk; kk++) {
    const fr = frag(kk);
    if (fr.laid < 0) continue;
    if (fr.laid < 1.4) primase = newNt(fr.b - 0.5, true, "A");
    const from = fr.b - 1 - Math.floor(fr.grown);
    // 왼쪽 절편과의 틈: 이 절편이 다 자라 닿으면 왼쪽 절편의 프라이머가 DNA로 바뀌고(0.8) 연결 효소가 잇는다(2)
    const sealed = kk > 0 && fr.full && fr.after > 2;
    if (kk > 0 && fr.full && fr.after > 0.8 && fr.after < 3.4) ligase = newNt(fr.a - 0.5, true, "A");
    if (!fr.full) lagPol = newNt(from - 0.6, true, "A");
    const nts: Nt[] = [];
    for (let i = from; i <= fr.b; i++) nts.push(newNt(i, true, bot[i]!));
    els.push(<Backbone key={`G${kk}`} pts={newLine(sealed ? fr.a - 0.58 : from - 0.42, fr.b + 0.42, true)} color={BLUE} />);
    const right = kk < nk - 1 ? frag(kk + 1) : null;
    const primerGone = right ? right.full && right.after > 0.8 : done;
    if (!primerGone) els.push(<Backbone key={`Gp${kk}`} pts={newLine(fr.b - 1.42, fr.b + 0.42, true)} color={RED} w={4.5} />);
    els.push(<Bases key={`Gn${kk}`} id={`G${kk}`} nts={nts} bl={bl} bw={bw} letter={letter} />);
  }
  // 효소
  const names = W >= 440;
  if (F > -1 && F < n + 1.5) {
    const fx = X(F - 1.4);
    els.push(
      <g key="hel">
        <polygon points={hexPts(fx, yMid, g * 0.62)} fill={ORANGE} fillOpacity={0.88} stroke="#fff" strokeWidth={1.4} />
        {names && (
          <Tag x={fx + cw * 0.9} y={yMid - g / 2 - 9} anchor="start" color={ORANGE}>
            {tr("헬리케이스", "helicase")}
          </Tag>
        )}
      </g>,
    );
  }
  const pols: Nt[] = [];
  if (lead >= 0 && lead < n - 1) pols.push(newNt(lead + 0.4, false, "A"));
  if (lagPol) pols.push(lagPol);
  pols.forEach((p, i) => els.push(<Blob key={`pol${i}`} cx={p.x} cy={p.y + p.ny * bl * 0.3} rx={cw * 1.15 + 5} ry={bl + 5} color={BLUE} />));
  // 이름은 Y 안쪽 빈 곳에 하나, 가는 선으로 두 효소를 가리킨다
  if (names && pols.length && F > 8 && F < n + 4) {
    const lx = X(Math.min(n - 1, F) - 6.5);
    const ly = yMid + 4;
    els.push(
      <g key="polT">
        {pols.map((p, i) => (
          <line key={i} x1={lx} y1={ly + (p.y < ly ? -12 : 4)} x2={p.x} y2={p.y + p.ny * bl * 0.3 + (p.y < ly ? bl + 5 : -bl - 5)} stroke={BLUE} strokeOpacity={0.45} strokeWidth={1} />
        ))}
        <Tag x={lx} y={ly} color={BLUE}>
          {tr("DNA 중합 효소", "DNA polymerase")}
        </Tag>
      </g>,
    );
  }
  if (primase) {
    const p = primase;
    els.push(
      <g key="pri">
        <Blob cx={p.x} cy={p.y + p.ny * bl * 0.2} rx={cw + 4} ry={bl + 3} color={RED} />
        {names && (
          <Tag x={p.x} y={p.y + bl + 18} color={RED}>
            {tr("프라이메이스", "primase")}
          </Tag>
        )}
      </g>,
    );
  }
  if (ligase && !done) {
    const p = ligase;
    els.push(
      <g key="lig">
        <circle cx={p.x} cy={p.y} r={Math.max(6, bl * 0.55)} fill={GREEN} fillOpacity={0.85} stroke="#fff" strokeWidth={1.2} />
        {names && (
          <Tag x={p.x} y={p.y + bl + 16} color={GREEN}>
            {tr("DNA 연결 효소", "DNA ligase")}
          </Tag>
        )}
      </g>,
    );
  }
  // 이름표: 가닥 끝(5′·3′)과 새 가닥 이름
  const lab: ReactElement[] = [
    <Tag key="e1" x={4} y={yT(0) - 8} anchor="start">
      5′
    </Tag>,
    <Tag key="e2" x={4} y={yB(0) + 16} anchor="start">
      3′
    </Tag>,
    <Tag key="e3" x={W - 4} y={yT(n - 1) - 8} anchor="end">
      3′
    </Tag>,
    <Tag key="e4" x={W - 4} y={yB(n - 1) + 16} anchor="end">
      5′
    </Tag>,
  ];
  if (open(0) > 0.9 && lead > 9) {
    const p = newNt(0, false, "A");
    lab.push(
      <Tag key="lead" x={X(0) - cw * 0.4} y={p.y - 9} anchor="start" color={BLUE} weight={600}>
        {tr("선도 가닥", "leading strand")}
      </Tag>,
    );
  }
  if (open(0) > 0.9 && frag(1).laid > 0) {
    const p = newNt(0, true, "A");
    lab.push(
      <Tag key="lag" x={X(0) - cw * 0.4} y={p.y + 17} anchor="start" color={BLUE} weight={600}>
        {tr("지연 가닥", "lagging strand")}
      </Tag>,
    );
  }
  const phase = t < 0.06 ? 0 : !done ? 1 : 2;
  const caption = [
    tr("이중 나선 — 헬리케이스가 곧 수소 결합을 끊는다", "Double helix — helicase is about to break the hydrogen bonds"),
    tr("선도 가닥은 이어서, 지연 가닥은 오카자키 절편으로 (빨강 = RNA 프라이머)", "Leading strand made in one piece, lagging strand in Okazaki fragments (red = RNA primer)"),
    tr("프라이머가 DNA로 바뀌고 틈이 이어졌다 — 반보존적 복제", "Primers replaced by DNA and nicks sealed — semiconservative replication"),
  ][phase];
  return {
    svg: (
      <>
        {els}
        {lab}
      </>
    ),
    caption,
    note: tr(
      "DNA 중합 효소는 3′ 끝에만 뉴클레오타이드를 붙일 수 있어 새 가닥은 늘 5′→3′로 자란다. 분기점과 같은 방향인 선도 가닥은 한 번에 이어지고, 반대 방향인 지연 가닥은 프라이머마다 짧은 오카자키 절편으로 만들어진 뒤 프라이머가 DNA로 바뀌고 DNA 연결 효소가 이어 붙인다. 새 이중 나선마다 옛 가닥(회색) 하나와 새 가닥(파랑) 하나가 들어 있다.",
      "DNA polymerase can only add nucleotides to a 3′ end, so new strands always grow 5′→3′. The leading strand runs the same way as the fork and is made in one piece; the lagging strand runs the other way and is made as short Okazaki fragments, each started by a primer. The primers are later replaced by DNA and DNA ligase joins the pieces. Each new double helix keeps one old strand (grey) and one new strand (blue).",
    ),
  };
}
const hexPts = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i;
    return `${(cx + r * 0.8 * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

// ─────────────────────────────────────── 전사

function transcription(W: number, H: number, t: number): Drawn {
  // 앞 6칸 프로모터(TATA 상자 꼴), 뒤 3칸 종결 부위 — 전사되는 곳은 그 사이
  const top = "TATAAA" + DNA_TOP.slice(0, 15) + "AAA";
  const bot = complementDNA(top);
  const n = top.length;
  const g0 = 6;
  const g1 = n - 3;
  const pad = 18;
  const cw = (W - 2 * pad) / n;
  const { bw, bl, g, letter } = dims(cw);
  const X = (i: number) => pad + (i + 0.5) * cw;
  const yMid = H * 0.62;
  const bind = seg(t, 0, 0.1);
  const P = g0 - 1 + (g1 - g0 + 1) * seg(t, 0.12, 0.86); // 활성 자리 = RNA 3′ 끝 (칸)
  const leave = seg(t, 0.88, 1);
  const c0 = P - 3;
  const bub = (i: number) => (bind < 1 ? 0 : (1 - leave) * Math.max(0, 1 - (Math.abs(i - c0) / 6.2) ** 4));
  const Du = bl * 1.25;
  const Dd = bl * 1.05;
  const yT = (i: number) => yMid - g / 2 - Du * bub(i);
  const yB = (i: number) => yMid + g / 2 + Dd * bub(i);
  const line = (y: (i: number) => number, a: number, b: number) => {
    const pts: Array<[number, number]> = [];
    for (let i = a; i <= b + 1e-6; i += 0.25) pts.push([X(i), y(i)]);
    return pts;
  };
  const els: ReactElement[] = [];
  // 프로모터·종결 부위 띠 (주형 아래)
  const yBar = yMid + g / 2 + 7;
  els.push(<rect key="prom" x={X(0) - cw / 2} y={yBar} width={cw * g0} height={3.5} rx={1.75} fill={ORANGE} />);
  els.push(<rect key="term" x={X(g1) - cw / 2} y={yBar} width={cw * 3} height={3.5} rx={1.75} fill={GREY} />);
  // RNA 중합 효소 (뒤에)
  const polX = X(c0);
  const polY = yMid - (1 - ease(bind)) * H * 0.45 - leave * H * 0.2;
  const prx = cw * 6.4;
  const pry = g / 2 + Du + bl * 0.9;
  els.push(<Blob key="pol" cx={polX} cy={polY + (Dd - Du) / 2} rx={prx} ry={pry} color={BLUE} op={1 - leave * 0.9} />);
  // DNA
  const ntT: Nt[] = [];
  const ntB: Nt[] = [];
  for (let i = 0; i < n; i++) {
    ntT.push({ x: X(i), y: yT(i), nx: 0, ny: 1, b: top[i]! });
    ntB.push({ x: X(i), y: yB(i), nx: 0, ny: -1, b: bot[i]! });
  }
  els.push(<Backbone key="bT" pts={line(yT, -0.45, n - 0.55)} color={OLD} />, <Backbone key="bB" pts={line(yB, -0.45, n - 0.55)} color={OLD} />);
  els.push(<Bases key="nT" id="t" nts={ntT} bl={bl} bw={bw} letter={letter} />, <Bases key="nB" id="b" nts={ntB} bl={bl} bw={bw} letter={letter} />);
  // mRNA — 주형(아래)과 짝, 서열은 암호 가닥과 같다 (T → U)
  const made = Math.min(g1 - g0, Math.floor(P) - g0 + 1);
  const exitI = P - 7.5; // 거품 안에서 RNA 8개쯤이 주형과 짝
  const ex = X(exitI);
  const ey = yB(exitI) - g;
  const yRow = 8 + bl * 0.2;
  // 거품 밖으로 나온 RNA가 따라가는 길: 왼쪽 위로 비스듬히 → 꼭대기에서 왼쪽으로. [x, y, 염기 방향 x, y]
  const along = (s: number): [number, number, number, number] => {
    const dx = -0.55;
    const dy = -0.835;
    const s1 = Math.max(0, (ey - yRow) / -dy);
    if (s <= s1) return [ex + dx * s, ey + dy * s, dy, -dx];
    return [ex + dx * s1 - (s - s1), yRow, 0, 1];
  };
  const rnaPts: Array<[number, number]> = [];
  const rnaNt: Nt[] = [];
  for (let j = 0; j < made; j++) {
    const i = g0 + j;
    const b = top[i] === "T" ? "U" : top[i]!;
    let [x, y, nx, ny] = i > exitI ? [X(i), yB(i) - g, 0, 1] : along((exitI - i) * cw);
    // 끝나면 꼭대기 줄로 (암호 가닥과 나란히 읽히게)
    if (leave > 0) {
      const u = ease(leave);
      x += (X(i) - x) * u;
      y += (yRow - y) * u;
      nx *= 1 - u;
      ny = Math.sqrt(1 - nx * nx);
    }
    rnaPts.push([x, y]);
    rnaNt.push({ x, y, nx, ny, b });
  }
  if (rnaPts.length > 0) {
    const f = rnaPts[0]!;
    const l = rnaPts[rnaPts.length - 1]!;
    els.push(<Backbone key="rna" pts={rnaPts.length > 1 ? rnaPts : [[f[0] - cw * 0.4, f[1]], [f[0] + cw * 0.4, f[1]]]} color={RNA_C} />);
    els.push(<Bases key="rn" id="r" nts={rnaNt} bl={bl} bw={bw} letter={letter} />);
    els.push(
      <Tag key="r5" x={f[0] - cw * 0.6} y={f[1] + 4} anchor="end" color={RNA_C} weight={600}>
        {"5′"}
      </Tag>,
    );
    if (leave > 0.6)
      els.push(
        <Tag key="r3" x={l[0] + cw * 0.6} y={l[1] + 4} anchor="start" color={RNA_C} weight={600}>
          {"3′ mRNA"}
        </Tag>,
      );
  }
  const names = W >= 440;
  if (names && leave < 0.5)
    els.push(
      <Tag key="polL" x={polX} y={polY + (Dd - Du) / 2 - pry - 6} color={BLUE}>
        {tr("RNA 중합 효소", "RNA polymerase")}
      </Tag>,
    );
  const lab = (
    <g>
      <Tag x={4} y={yMid - g / 2 - 6} anchor="start">
        5′
      </Tag>
      <Tag x={4} y={yMid + g / 2 + 14} anchor="start">
        3′
      </Tag>
      <Tag x={W - 4} y={yMid - g / 2 - 6} anchor="end">
        3′
      </Tag>
      <Tag x={W - 4} y={yMid + g / 2 + 14} anchor="end">
        5′
      </Tag>
      <Tag x={X(0) - cw / 2} y={yBar + 17} anchor="start" color={ORANGE}>
        {tr("프로모터", "promoter")}
      </Tag>
      {names && bub(n - 1) < 0.05 && (
        <>
          <Tag x={W - 18} y={yBar + 19} anchor="end">
            {tr("주형 가닥", "template strand")}
          </Tag>
          <Tag x={W - 18} y={yMid - g / 2 - 13} anchor="end">
            {tr("암호 가닥", "coding strand")}
          </Tag>
        </>
      )}
    </g>
  );
  const phase = t < 0.11 ? 0 : t < 0.87 ? 1 : 2;
  const caption = [
    tr("개시 — RNA 중합 효소가 프로모터에 붙는다", "Initiation — RNA polymerase binds the promoter"),
    tr("신장 — 주형 가닥을 3′→5′로 읽으며 mRNA를 5′→3′로 (A→U, T→A, G→C, C→G)", "Elongation — reads the template 3′→5′ and builds mRNA 5′→3′ (A→U, T→A, G→C, C→G)"),
    tr("종결 — mRNA와 효소가 떨어진다. mRNA는 암호 가닥과 같은 서열 (T 대신 U)", "Termination — mRNA and enzyme come off. The mRNA matches the coding strand (U for T)"),
  ][phase];
  return {
    svg: (
      <>
        {els}
        {lab}
      </>
    ),
    caption,
    note: tr(
      "전사는 DNA 두 가닥 중 주형 가닥 하나만 읽는다. 만들어진 mRNA는 주형과 상보적이고, 반대쪽 암호 가닥과는 T 대신 U인 것만 다르다. 거품처럼 벌어진 곳(약 14 bp)이 효소와 함께 움직이며 안에서 RNA 8개쯤이 주형과 짝을 이루고, 지나간 DNA는 다시 감긴다. 진핵세포에서는 이 뒤에 5′ 모자·폴리 A 꼬리·스플라이싱을 거쳐 핵 밖으로 나간다.",
      "Transcription reads only one strand, the template. The mRNA is complementary to the template and matches the coding strand except that it has U instead of T. A bubble of about 14 bp travels with the enzyme; inside it about 8 RNA bases stay paired with the template, and the DNA rewinds behind it. In eukaryotes the transcript then gets a 5′ cap, a poly-A tail and splicing before it leaves the nucleus.",
    ),
  };
}

// ─────────────────────────────────────── 번역

const MRNA = "GCC" + "AUGGUGCAUCUGACUCCUGAGGAG" + "UAA" + "GCA"; // 5′ UTR · 8 코돈 · 종결 · 3′ UTR
const START = 3;
const NCOD = 9; // 종결 포함
const ANTI: Record<string, string> = { A: "U", U: "A", G: "C", C: "G" };

function translation(W: number, H: number, t: number): Drawn {
  const n = MRNA.length;
  const cw = Math.max(12, Math.min(26, (W - 20) / 17));
  const { bw, bl, g, letter } = dims(cw);
  const cx = W / 2;
  const yM = H * 0.76;
  // 시간표: 개시 0–0.1 · 신장 7단계 · 종결 0.85–1
  const el = 0.1;
  const stepF = clamp01((t - el) / 0.75) * 7;
  const k = Math.min(6, Math.floor(stepF));
  const f = t >= el + 0.75 ? 1 : stepF - k;
  const termU = seg(t, 0.85, 1);
  const enter = ease(seg(f, 0, 0.35));
  const bondU = seg(f, 0.4, 0.52);
  const move = ease(seg(f, 0.56, 0.92));
  const elong = t >= el && t < el + 0.75;
  // P 자리에 있는 코돈 번호 (연속) — 리보솜은 가만히, mRNA가 왼쪽으로 3칸씩 밀린다
  const pCod = t < el ? 0 : t >= el + 0.75 ? 7 : k + move;
  const X = (i: number) => cx + (i - START - 1 - pCod * 3) * cw;
  const codonX = (c: number) => X(START + c * 3 + 1);
  const els: ReactElement[] = [];
  // 리보솜 치수
  const tH = Math.max(32, Math.min(58, H * 0.15));
  const r = Math.max(6, Math.min(10, cw * 0.42));
  const yAnti = yM - g; // tRNA 안티코돈 뼈대
  const yBead = yAnti - tH - 9 - r;
  const yLtop = yBead - r - 20;
  const ribW = cw * 10.4;
  const largeIn = ease(seg(t, 0.06, 0.1));
  const lift = (1 - largeIn) * (yLtop + H * 0.1) + termU * H * 0.5;
  const drop = termU * H * 0.25;
  const ribOp = 1 - seg(t, 0.9, 1);
  // 작은 소단위
  els.push(<rect key="small" x={cx - ribW / 2} y={yM + 5 + drop} width={ribW} height={Math.max(22, H * 0.1)} rx={Math.max(11, H * 0.05)} fill="#C7D6F2" stroke={BLUE} strokeOpacity={0.45} opacity={ribOp} />);
  // 큰 소단위 (자리 E·P·A 홈)
  els.push(
    <g key="large" opacity={largeIn * ribOp} transform={`translate(0 ${(-lift).toFixed(1)})`}>
      <rect x={cx - ribW / 2 - cw * 0.2} y={yLtop} width={ribW + cw * 0.4} height={yM - 3 - yLtop} rx={cw * 1.6} fill="#DCE6F7" stroke={BLUE} strokeOpacity={0.45} />
      {(["E", "P", "A"] as const).map((s, i) => (
        <g key={s}>
          <rect x={cx + (i - 1) * 3 * cw - cw * 1.35} y={yLtop + 18} width={cw * 2.7} height={yM - 8 - yLtop - 18} rx={cw * 0.6} fill="#F3F6FC" />
          <text x={cx + (i - 1) * 3 * cw} y={yLtop + 14} textAnchor="middle" fontSize={12} fontWeight={700} fill={BLUE} style={{ fontFamily: UI }}>
            {s}
          </text>
        </g>
      ))}
    </g>,
  );
  // mRNA (화면에 보이는 칸만)
  const mPts: Array<[number, number]> = [];
  const mNt: Nt[] = [];
  for (let i = 0; i < n; i++) {
    const x = X(i);
    if (x < -cw || x > W + cw) continue;
    const c = Math.floor((i - START) / 3);
    const coding = i >= START && c < NCOD;
    mPts.push([x, yM]);
    mNt.push({ x, y: yM, nx: 0, ny: -1, b: MRNA[i]!, op: coding ? 1 : 0.45 });
  }
  if (mPts.length) {
    const first = mPts[0]!;
    const last = mPts[mPts.length - 1]!;
    els.push(<Backbone key="m" pts={[[first[0] - cw * 0.45, yM], ...mPts, [last[0] + cw * 0.45, yM]]} color={RNA_C} />);
  }
  for (let c = 1; c <= NCOD; c++) {
    const x = X(START + c * 3) - cw / 2;
    if (x > 0 && x < W) els.push(<line key={`tick${c}`} x1={x} x2={x} y1={yM + 3} y2={yM + 8} stroke={RNA_C} strokeOpacity={0.6} strokeWidth={1.2} />);
  }
  els.push(<Bases key="mn" id="m" nts={mNt} bl={bl} bw={bw} letter={letter} />);
  const x5 = X(0) - cw * 0.7;
  if (x5 > 14)
    els.push(
      <Tag key="m5" x={x5} y={yM + 4} anchor="end" color={RNA_C} weight={600}>
        {"5′"}
      </Tag>,
    );
  const x3 = X(n - 1) + cw * 0.7;
  if (x3 < W - 14)
    els.push(
      <Tag key="m3" x={x3} y={yM + 4} anchor="start" color={RNA_C} weight={600}>
        {"3′"}
      </Tag>,
    );

  // tRNA 하나: x = 코돈 가운데, dy = 위로 뜬 거리
  const trna = (key: string, codon: number, x: number, dy: number, op: number, aa: boolean) => {
    const cod = MRNA.slice(START + codon * 3, START + codon * 3 + 3);
    const anti = [...cod].map((b) => ANTI[b] ?? "N").join("");
    const y0 = yAnti - dy;
    const nts: Nt[] = [...anti].map((b, i) => ({ x: x + (i - 1) * cw, y: y0, nx: 0, ny: 1, b }));
    const a = CODE[cod] ?? "*";
    const w = cw * 2.3;
    return (
      <g key={key} opacity={op}>
        <path d={`M ${x - w / 2} ${y0} L ${x - w / 2} ${y0 - tH * 0.45} Q ${x - w * 0.62} ${y0 - tH * 0.8} ${x - w * 0.18} ${y0 - tH} L ${x + w * 0.18} ${y0 - tH} Q ${x + w * 0.62} ${y0 - tH * 0.8} ${x + w / 2} ${y0 - tH * 0.45} L ${x + w / 2} ${y0} Z`} fill="#F4E7C8" stroke="#C9A660" strokeWidth={1.1} />
        <line x1={x - cw * 1.45} x2={x + cw * 1.45} y1={y0} y2={y0} stroke="#C9A660" strokeWidth={3} strokeLinecap="round" />
        <Bases id={key} nts={nts} bl={bl} bw={bw} letter={letter} />
        <line x1={x} x2={x} y1={y0 - tH} y2={y0 - tH - 9} stroke="#C9A660" strokeWidth={1.6} />
        {aa && a !== "*" && <Bead x={x} y={y0 - tH - 9 - r} r={r} a={a} />}
      </g>
    );
  };
  const tr0: ReactElement[] = [];
  const up = H * 0.55;
  let chainAt: [number, number] | null = null;
  let chainLen = 0;
  if (t < el) {
    // 개시: Met-tRNA가 P 자리로
    const u = ease(seg(t, 0.02, 0.06));
    tr0.push(trna("ini", 0, codonX(0), (1 - u) * up, u, true));
  } else if (elong) {
    const pc = k;
    // P 자리 tRNA — 사슬을 넘긴 뒤 빈 채로 E 자리로 밀려나 떠난다
    const out = seg(f, 0.86, 1);
    tr0.push(trna(`p${pc}`, pc, codonX(pc) - out * cw * 2, out * up * 0.5, 1 - out, false));
    // A 자리로 들어오는 tRNA (+ 아미노산)
    const dy = (1 - enter) * up;
    tr0.push(trna(`a${pc + 1}`, pc + 1, codonX(pc + 1), dy, enter, false));
    const xa = codonX(pc + 1);
    const xp = codonX(pc);
    if (bondU < 1) {
      const aa = CODE[MRNA.slice(START + (pc + 1) * 3, START + (pc + 1) * 3 + 3)] ?? "*";
      if (aa !== "*") tr0.push(<Bead key="incoming" x={xa} y={yBead - dy} r={r} a={aa} op={enter} />);
    }
    // 사슬: P의 tRNA 위 → (펩타이드 결합) → A의 tRNA 위
    chainLen = pc + 1 + (bondU >= 1 ? 1 : 0);
    chainAt = [xp + (xa - xp) * ease(bondU), yBead];
  } else {
    // 종결: P에 마지막 tRNA, A의 종결 코돈에 방출 인자
    tr0.push(trna("last", 7, codonX(7), termU * up * 0.4, 1 - seg(t, 0.88, 0.96), false));
    const u = ease(seg(t, 0.85, 0.89));
    const x = codonX(8);
    const y0 = yAnti - (1 - u) * up;
    tr0.push(
      <g key="rf" opacity={u * (1 - seg(t, 0.94, 1))}>
        <rect x={x - cw * 1.2} y={y0 - tH} width={cw * 2.4} height={tH + bl * 0.6} rx={cw * 0.6} fill="#EADCF2" stroke={PURPLE} strokeWidth={1.1} />
        {W >= 440 && (
          <Tag x={x + cw * 1.5} y={y0 - tH + 4} anchor="start" color={PURPLE}>
            {tr("방출 인자", "release factor")}
          </Tag>
        )}
      </g>,
    );
    chainLen = 8;
    chainAt = [codonX(7), yBead];
  }
  // 폴리펩타이드 — 새 아미노산이 tRNA 위, 앞쪽(N 말단)은 터널로 위로 나가 왼쪽으로
  const beads: ReactElement[] = [];
  if (chainAt && chainLen > 0) {
    const free = seg(t, 0.89, 1);
    const seq = "MVHLTPEE".slice(0, chainLen);
    const step = r * 1.9;
    let x = chainAt[0];
    let y = chainAt[1];
    const pts: Array<[number, number, string]> = [];
    for (let j = seq.length - 1, m = 0; j >= 0; j--, m++) {
      pts.push([x, y, seq[j]!]);
      if (y > yLtop - r * 0.5) y -= step;
      else {
        x -= step * 0.86;
        y = Math.max(r + 2, y + (m % 2 ? step * 0.5 : -step * 0.5));
      }
    }
    const offX = -free * W * 0.12;
    const offY = -free * H * 0.25;
    beads.push(<polyline key="pb" points={pts.map((p) => `${(p[0] + offX).toFixed(1)},${(p[1] + offY).toFixed(1)}`).join(" ")} fill="none" stroke="#9AA3AE" strokeWidth={2} />);
    pts.forEach((p, i) => beads.push(<Bead key={`c${i}`} x={p[0] + offX} y={p[1] + offY} r={r} a={p[2]} />));
  }
  const phase = t < el ? 0 : elong ? 1 : 2;
  const cur = Math.min(8, k + 1);
  const codonNow = MRNA.slice(START + cur * 3, START + cur * 3 + 3);
  const caption = [
    tr("개시 — 작은 소단위가 AUG를 찾고, 개시 tRNA(Met)와 큰 소단위가 붙는다", "Initiation — the small subunit finds AUG; initiator tRNA (Met) and the large subunit join"),
    <>
      {tr("신장 — A 자리 코돈 ", "Elongation — A-site codon ")}
      <b>{codonNow}</b>
      {" → "}
      <b>{AA[CODE[codonNow] ?? ""]?.t3 ?? "—"}</b>
      {tr(" · 펩타이드 결합 → 한 코돈 이동", " · peptide bond → shift one codon")}
    </>,
    tr("종결 — 종결 코돈 UAA에 방출 인자가 붙어 사슬이 떨어진다", "Termination — a release factor binds the stop codon UAA and the chain is freed"),
  ][phase];
  return {
    svg: (
      <>
        {els}
        {tr0}
        {beads}
      </>
    ),
    caption,
    note: tr(
      "리보솜은 mRNA를 5′→3′로 코돈(염기 3개)씩 읽는다. 안티코돈이 코돈과 짝이 맞는 tRNA가 A 자리로 들어오면, P 자리의 사슬이 그 아미노산에 펩타이드 결합으로 옮겨 붙고, 리보솜이 한 코돈 옮겨 가며 빈 tRNA는 E 자리로 나간다(그림에서는 리보솜을 세워 두고 mRNA를 움직였다). 종결 코돈(UAA·UAG·UGA)에는 맞는 tRNA가 없어 방출 인자가 사슬을 떼어 낸다. 구슬 색은 아미노산 성질(소수성·극성·+·−·특수).",
      "The ribosome reads mRNA 5′→3′, one codon (three bases) at a time. A tRNA whose anticodon pairs with the codon enters the A site, the chain held in the P site is joined onto its amino acid by a peptide bond, and the ribosome shifts one codon so the empty tRNA leaves from the E site (here the ribosome stays put and the mRNA moves). Stop codons (UAA, UAG, UGA) have no tRNA, so a release factor frees the chain. Bead colours show the amino-acid type (hydrophobic, polar, +, −, special).",
    ),
  };
}

function Bead({ x, y, r, a, op = 1 }: { x: number; y: number; r: number; a: string; op?: number }): ReactElement {
  return (
    <g opacity={op}>
      <circle cx={x} cy={y} r={r} fill={CLS_COLOR[AA[a]?.cls ?? "sp"]} stroke="#fff" strokeWidth={1.2} />
      <text x={x} y={y + r * 0.38} textAnchor="middle" fontSize={r * 1.08} fontWeight={700} fill="#fff" style={{ fontFamily: UI }}>
        {a}
      </text>
    </g>
  );
}

import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { Slider } from "../../render/figureKit";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { Note } from "../notes";
import { Controls, Readout, SliderBox } from "../theorem/kit";
import { AA, CLS_COLOR, CODE, complementDNA } from "./codon";
import { BASE_COLOR } from "./dna";
import { BLUE, clamp01, ease, GREY, INK, ORANGE, PlayBtn, RED, seg, SERIF, TopicPills } from "./kit";
import type { CentralState, ViewProps } from "./state";

/**
 * 복제 · 전사 · 번역 — 진행(0~1)을 끌어서 앞뒤로 보는 그림. 그림은 진행 t의 순수 함수라 되감기가 그대로 된다.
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

const SPEED = { replication: 1 / 22, transcription: 1 / 18, translation: 1 / 26 };

export function CentralView({ W, interactive, st, set, go, k }: ViewProps<CentralState>): ReactElement {
  const H = Math.round(Math.min(Math.max(W * 0.56, 250), 360));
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
  const drawn = stage === "replication" ? replication(W, H, t) : stage === "transcription" ? transcription(W, H, t) : translation(W, H, t);
  return (
    <div>
      <svg width={W} height={H} style={{ display: "block" }} role="img" aria-label={tr(TOPICS.find((x) => x.v === stage)!.ko, TOPICS.find((x) => x.v === stage)!.en)}>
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

/** 뉴클레오타이드 한 칸 */
function Nt({ x, y, w, h, b, rna, newStrand, letter, opacity = 1 }: { x: number; y: number; w: number; h: number; b: string; rna?: boolean; newStrand?: boolean; letter: boolean; opacity?: number }): ReactElement {
  const col = rna && b === "U" ? BASE_COLOR.U! : (BASE_COLOR[b] ?? GREY);
  return (
    <g opacity={opacity}>
      <rect x={x - w / 2 + 0.6} y={y - h / 2} width={Math.max(1, w - 1.2)} height={h} rx={Math.min(3, w / 4)} fill={newStrand ? "#fff" : col} stroke={col} strokeWidth={newStrand ? 1.4 : 0} />
      {letter && (
        <text x={x} y={y + h * 0.3} textAnchor="middle" fontSize={Math.min(11, h * 0.78)} fontWeight={700} fontFamily={SERIF} fill={newStrand ? col : "#fff"}>
          {b}
        </text>
      )}
    </g>
  );
}

function Tag({ x, y, children, anchor = "middle", color = GREY }: { x: number; y: number; children: ReactNode; anchor?: "start" | "middle" | "end"; color?: string }): ReactElement {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={11} fill={color} stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ fontFamily: "inherit" }}>
      {children}
    </text>
  );
}

// ─────────────────────────────────────── 복제

function replication(W: number, H: number, t: number): Drawn {
  const top = DNA_TOP;
  const bot = complementDNA(top);
  const n = top.length;
  const pad = 14;
  const cw = (W - 2 * pad) / n;
  const th = Math.max(9, Math.min(14, cw * 0.95));
  const letter = cw >= 12;
  const X = (i: number) => pad + (i + 0.5) * cw;
  const yMid = H * 0.5;
  const gap = th + 4;
  const D = Math.max(th * 2.6, H * 0.2);
  // 분기점 위치 (칸 단위) — 왼쪽에서 오른쪽으로
  const F = -1.5 + (n + 3) * seg(t, 0.03, 0.88);
  const open = (i: number) => ease(clamp01((F - i) / 3));
  const yTop = (i: number) => yMid - gap / 2 - D * open(i);
  const yBot = (i: number) => yMid + gap / 2 + D * open(i);
  const S = 6; // 오카자키 절편 길이 (그림용)
  const fill: ReactElement[] = [];
  // 부모 가닥
  for (let i = 0; i < n; i++) {
    fill.push(<Nt key={`t${i}`} x={X(i)} y={yTop(i)} w={cw} h={th} b={top[i]!} letter={letter} />);
    fill.push(<Nt key={`b${i}`} x={X(i)} y={yBot(i)} w={cw} h={th} b={bot[i]!} letter={letter} />);
    if (open(i) < 0.05) fill.push(<line key={`h${i}`} x1={X(i)} x2={X(i)} y1={yTop(i) + th / 2} y2={yBot(i) - th / 2} stroke={INK} strokeOpacity={0.35} strokeWidth={0.8} strokeDasharray="1.5 1.5" />);
  }
  // 선도 가닥 (아래 주형 위에서 분기점을 따라 이어서) — 처음 2칸은 RNA 프라이머
  const lead = F - 1.6;
  for (let i = 0; i < n; i++) {
    if (i > lead) break;
    const primer = i < 2 && F < n + 0.5 + 3;
    fill.push(<Nt key={`L${i}`} x={X(i)} y={yBot(i) - th - 2} w={cw} h={th} b={top[i]!} newStrand letter={letter} rna={primer} />);
    if (primer) fill.push(<rect key={`Lp${i}`} x={X(i) - cw / 2 + 0.6} y={yBot(i) - th - 2 - th / 2} width={cw - 1.2} height={th} rx={2} fill={RED} fillOpacity={0.85} />);
  }
  // 지연 가닥 — 절편 k는 [S·k, S·k+S−1], 오른쪽 끝 2칸에 프라이머, 왼쪽으로 자란다
  const nk = Math.ceil(n / S);
  let lagPolX = -1;
  let primaseX = -1;
  let ligaseX = -1;
  for (let k = 0; k < nk; k++) {
    const a = S * k;
    const b = Math.min(n - 1, a + S - 1);
    const laid = F - (b + 1.2); // 프라이머를 놓은 뒤 지난 거리
    if (laid < 0) continue;
    if (laid < 1) primaseX = X(b - 0.5);
    const filled = Math.min(b - a - 1, laid * 1.3); // 자란 DNA 칸 수
    // 다음 절편(오른쪽, k+1)이 다 자라면 이 절편의 프라이머가 DNA로 바뀌고(DNA 중합 효소 I) 틈이 메워진다(연결 효소)
    const nextLaid = F - (Math.min(n - 1, a + 2 * S - 1) + 1.2);
    const nextDone = nextLaid - (S - 2) / 1.3;
    const primerGone = k < nk - 1 && nextDone > 0.6;
    const sealed = k < nk - 1 && nextDone > 1.6;
    if (k < nk - 1 && nextDone > 0.6 && nextDone < 2.4) ligaseX = X(b + 0.5);
    for (let i = b; i >= a; i--) {
      const isPrimer = i >= b - 1;
      if (!isPrimer && b - 1 - i > filled) continue;
      const y = yTop(i) + th + 2;
      fill.push(<Nt key={`G${i}`} x={X(i)} y={y} w={cw} h={th} b={bot[i]!} newStrand letter={letter} />);
      if (isPrimer && !primerGone) fill.push(<rect key={`Gp${i}`} x={X(i) - cw / 2 + 0.6} y={y - th / 2} width={cw - 1.2} height={th} rx={2} fill={RED} fillOpacity={0.85} />);
    }
    if (filled < b - a - 1) lagPolX = X(b - 1 - filled - 1);
    // 틈(닉) — 아직 안 이어졌으면 작은 주황 표시
    if (k < nk - 1 && !sealed && nextDone > 0) fill.push(<line key={`nick${k}`} x1={X(b) + cw / 2} x2={X(b) + cw / 2} y1={yTop(b) + 2} y2={yTop(b) + th * 2 + 4} stroke={ORANGE} strokeWidth={1.4} />);
  }
  // 단백질
  const fx = pad + Math.max(0, Math.min(n, F + 0.5)) * cw;
  const prot: ReactElement[] = [];
  const showNames = W >= 460;
  if (F > -0.5 && F < n + 0.5) {
    // 헬리케이스 — 분기점의 고리
    prot.push(
      <g key="hel">
        <polygon points={hex(fx + cw * 0.3, yMid, th * 1.25)} fill={ORANGE} fillOpacity={0.9} stroke="#fff" strokeWidth={1.2} />
        {showNames && <Tag x={fx + cw * 0.3} y={yMid - th * 1.6}>{tr("헬리케이스", "helicase")}</Tag>}
      </g>,
    );
  }
  if (lead > 1 && lead < n) {
    const x = X(lead);
    const y = yBot(Math.floor(lead)) - th - 2;
    prot.push(
      <g key="polL">
        <ellipse cx={x} cy={y} rx={th * 1.25} ry={th * 1.05} fill={BLUE} fillOpacity={0.82} stroke="#fff" strokeWidth={1.2} />
        {showNames && <Tag x={x} y={y + th * 2.6}>{tr("DNA 중합 효소", "DNA polymerase")}</Tag>}
      </g>,
    );
  }
  if (lagPolX > 0) {
    const i = (lagPolX - pad) / cw - 0.5;
    const y = yTop(Math.max(0, Math.round(i))) + th + 2;
    prot.push(<ellipse key="polG" cx={lagPolX} cy={y} rx={th * 1.15} ry={th * 0.98} fill={BLUE} fillOpacity={0.82} stroke="#fff" strokeWidth={1.2} />);
  }
  if (primaseX > 0) {
    const i = (primaseX - pad) / cw - 0.5;
    const y = yTop(Math.max(0, Math.round(i))) + th * 0.2;
    prot.push(
      <g key="pri">
        <circle cx={primaseX} cy={y} r={th * 0.75} fill={RED} fillOpacity={0.75} stroke="#fff" strokeWidth={1} />
        {showNames && <Tag x={primaseX} y={y - th * 1.2}>{tr("프라이메이스", "primase")}</Tag>}
      </g>,
    );
  }
  if (ligaseX > 0) {
    const i = (ligaseX - pad) / cw - 0.5;
    const y = yTop(Math.max(0, Math.round(i))) + th * 2.4;
    prot.push(
      <g key="lig">
        <circle cx={ligaseX} cy={y} r={th * 0.6} fill="#2FA37A" fillOpacity={0.9} stroke="#fff" strokeWidth={1} />
        {showNames && <Tag x={ligaseX} y={y + th * 1.6}>{tr("DNA 연결 효소", "DNA ligase")}</Tag>}
      </g>,
    );
  }
  const labels = (
    <g>
      <Tag x={pad} y={yMid - gap / 2 - D - th * 0.9} anchor="start">
        {"5′ "}
        {tr("지연 가닥 쪽", "lagging side")}
      </Tag>
      <Tag x={pad} y={yMid + gap / 2 + D + th * 1.6} anchor="start">
        {"3′ "}
        {tr("선도 가닥 쪽", "leading side")}
      </Tag>
      <Tag x={W - pad} y={yMid - gap / 2 - th * 0.9} anchor="end">
        3′
      </Tag>
      <Tag x={W - pad} y={yMid + gap / 2 + th * 1.6} anchor="end">
        5′
      </Tag>
    </g>
  );
  const phase = t < 0.03 ? 0 : F < n + 0.5 ? 1 : 2;
  const caption = [
    tr("이중 나선 — 헬리케이스가 곧 수소 결합을 끊는다", "Double helix — helicase is about to break the hydrogen bonds"),
    tr("선도 가닥은 이어서, 지연 가닥은 오카자키 절편으로 (빨강 = RNA 프라이머)", "Leading strand made continuously, lagging strand in Okazaki fragments (red = RNA primer)"),
    tr("프라이머가 DNA로 바뀌고 연결 효소가 틈을 이었다 — 반보존적 복제", "Primers replaced by DNA, nicks sealed by ligase — semiconservative replication"),
  ][phase];
  return {
    svg: (
      <>
        {fill}
        {prot}
        {labels}
      </>
    ),
    caption,
    note: tr(
      "DNA 중합 효소는 3′ 끝에만 뉴클레오타이드를 붙일 수 있어 새 가닥은 늘 5′→3′로 자란다. 분기점이 나아가는 쪽과 같은 방향인 선도 가닥은 한 번에 이어지고, 반대 방향인 지연 가닥은 프라이머마다 짧은 오카자키 절편으로 만들어진 뒤 프라이머가 DNA로 바뀌고 DNA 연결 효소가 이어 붙인다. 새 이중 나선마다 옛 가닥 하나와 새 가닥 하나(흰 칸)가 들어 있다.",
      "DNA polymerase can only add nucleotides to a 3′ end, so new strands always grow 5′→3′. The leading strand runs the same way as the fork and is made in one piece; the lagging strand runs the other way and is made as short Okazaki fragments, each started by a primer. The primers are later replaced by DNA and DNA ligase joins the pieces. Each new double helix keeps one old strand and one new strand (white tiles).",
    ),
  };
}
const hex = (cx: number, cy: number, r: number) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

// ─────────────────────────────────────── 전사

function transcription(W: number, H: number, t: number): Drawn {
  // 앞 5칸 프로모터(TATA 상자 꼴), 뒤 3칸 종결 부위 — 전사되는 곳은 그 사이
  const top = "TATAAA" + DNA_TOP.slice(0, 15) + "AAA";
  const bot = complementDNA(top);
  const n = top.length;
  const g0 = 6;
  const g1 = n - 3;
  const pad = 14;
  const cw = (W - 2 * pad) / n;
  const th = Math.max(9, Math.min(14, cw * 0.95));
  const letter = cw >= 12;
  const X = (i: number) => pad + (i + 0.5) * cw;
  const yMid = H * 0.6;
  const gap = th + 4;
  // RNA 중합 효소 위치 (칸)
  const bind = seg(t, 0, 0.1);
  const P = g0 - 1 + (g1 - g0 + 1) * seg(t, 0.12, 0.86);
  const leave = seg(t, 0.88, 1);
  const bubble = (i: number) => {
    if (bind < 1 || leave > 0.3) return 0;
    const d = i - (P - 4.5);
    return Math.max(0, 1 - (Math.abs(d) / 5.5) ** 4);
  };
  const D = th * 1.2;
  const yTop = (i: number) => yMid - gap / 2 - D * bubble(i);
  const yBot = (i: number) => yMid + gap / 2 + D * bubble(i);
  const fill: ReactElement[] = [];
  // 프로모터 띠
  fill.push(<rect key="prom" x={pad} y={yMid + gap / 2 + th * 0.9} width={cw * g0} height={3} rx={1.5} fill={ORANGE} />);
  fill.push(<rect key="term" x={pad + cw * g1} y={yMid + gap / 2 + th * 0.9} width={cw * 3} height={3} rx={1.5} fill={GREY} />);
  for (let i = 0; i < n; i++) {
    fill.push(<Nt key={`t${i}`} x={X(i)} y={yTop(i)} w={cw} h={th} b={top[i]!} letter={letter} />);
    fill.push(<Nt key={`b${i}`} x={X(i)} y={yBot(i)} w={cw} h={th} b={bot[i]!} letter={letter} />);
  }
  // mRNA — 주형(아래)과 상보적, 암호 가닥과 같은 서열 (T → U)
  const made = Math.floor(P) - g0 + 1;
  const yRow = yMid - gap / 2 - th * 3.6 - leave * H * 0.25;
  const rna: ReactElement[] = [];
  const pts: string[] = [];
  for (let j = 0; j < made && g0 + j < g1; j++) {
    const i = g0 + j;
    const fromPol = P - i;
    // 마지막 ~3칸은 아직 거품 안 (주형과 혼성), 그 앞은 위로 빠져나온다
    const inside = leave > 0 ? 0 : clamp01(1 - (fromPol - 1) / 3);
    const y = yRow + (yBot(i) - th - 2 - yRow) * ease(inside);
    pts.push(`${X(i).toFixed(1)},${y.toFixed(1)}`);
    rna.push(<Nt key={`r${j}`} x={X(i)} y={y} w={cw} h={th} b={top[i] === "T" ? "U" : top[i]!} rna letter={letter} opacity={1 - leave * 0.2} />);
  }
  // 중합 효소
  const px = X(P - 1.5);
  const pr = th * 2.6;
  const polY = yMid - (1 - bind) * H * 0.35 - leave * H * 0.3;
  const prot = (
    <g opacity={1 - leave * 0.85}>
      <ellipse cx={px} cy={polY} rx={Math.max(pr * 1.25, cw * 4.4)} ry={pr} fill={BLUE} fillOpacity={0.16} stroke={BLUE} strokeOpacity={0.7} strokeWidth={1.3} />
      {W >= 460 && <Tag x={px} y={polY - pr - 4} color={BLUE}>{tr("RNA 중합 효소", "RNA polymerase")}</Tag>}
    </g>
  );
  const labels = (
    <g>
      <Tag x={pad} y={yMid - gap / 2 - th * 0.9} anchor="start">
        {"5′ "}
        {tr("암호 가닥", "coding strand")}
      </Tag>
      <Tag x={pad} y={yMid + gap / 2 + th * 2.6} anchor="start">
        {"3′ "}
        {tr("주형 가닥", "template strand")}
      </Tag>
      <Tag x={pad + (cw * g0) / 2} y={yMid + gap / 2 + th * 2.6 + 13} color={ORANGE}>
        {tr("프로모터", "promoter")}
      </Tag>
      {made > 0 && (
        <Tag x={X(g0) - cw * 0.6} y={yRow + 4} anchor="end" color="#B5487A">
          {"5′ mRNA"}
        </Tag>
      )}
    </g>
  );
  const phase = t < 0.11 ? 0 : t < 0.87 ? 1 : 2;
  const caption = [
    tr("개시 — RNA 중합 효소가 프로모터에 붙는다", "Initiation — RNA polymerase binds the promoter"),
    tr("신장 — 주형 가닥을 3′→5′로 읽으며 mRNA를 5′→3′로 (A→U, T→A, G→C, C→G)", "Elongation — reads the template 3′→5′ and builds mRNA 5′→3′ (A→U, T→A, G→C, C→G)"),
    tr("종결 — 종결 부위에서 mRNA와 효소가 떨어진다", "Termination — the mRNA and enzyme come off at the terminator"),
  ][phase];
  return {
    svg: (
      <>
        {fill}
        {pts.length > 1 && <polyline points={pts.join(" ")} fill="none" stroke="#B5487A" strokeOpacity={0.35} strokeWidth={1.2} />}
        {rna}
        {prot}
        {labels}
      </>
    ),
    caption,
    note: tr(
      "전사는 DNA 두 가닥 중 주형 가닥 하나만 읽는다. 만들어진 mRNA는 주형과 상보적이고, 반대쪽 암호 가닥과는 T 대신 U인 것만 다르다. 거품처럼 벌어진 곳(약 14 bp)이 효소와 함께 움직이고, 지나간 DNA는 다시 감긴다. 진핵세포에서는 이 뒤에 5′ 모자·폴리 A 꼬리·스플라이싱을 거쳐 핵 밖으로 나간다.",
      "Transcription reads only one strand, the template. The mRNA is complementary to the template and matches the coding strand except that it has U instead of T. A bubble of about 14 bp opens and travels with the enzyme, and the DNA rewinds behind it. In eukaryotes the transcript then gets a 5′ cap, a poly-A tail and splicing before it leaves the nucleus.",
    ),
  };
}

// ─────────────────────────────────────── 번역

const MRNA = "GCC" + "AUGGUGCAUCUGACUCCUGAGGAG" + "UAA" + "GC"; // 5' UTR · 8 코돈 · 종결 · 3' UTR
const START = 3;
const NCOD = 9; // 종결 포함

function translation(W: number, H: number, t: number): Drawn {
  const n = MRNA.length;
  const pad = 14;
  const cw = (W - 2 * pad) / n;
  const th = Math.max(9, Math.min(14, cw * 0.95));
  const letter = cw >= 12;
  const X = (i: number) => pad + (i + 0.5) * cw;
  const yM = H * 0.74;
  const codonX = (c: number) => X(START + c * 3 + 1);
  // 시간표: 개시 0–0.1 · 신장 7단계 · 종결 0.85–1
  const initU = seg(t, 0, 0.1);
  const el = 0.1;
  const stepF = clamp01((t - el) / 0.75) * 7; // 0..7
  const k = Math.min(6, Math.floor(stepF));
  const f = t >= el + 0.75 ? 1 : stepF - k;
  const termU = seg(t, 0.85, 1);
  // 리보솜 P 자리의 코돈 번호 (연속값)
  const done = t < el ? 0 : Math.min(7, k + (f > 0.55 ? ease(clamp01((f - 0.55) / 0.4)) : 0));
  const pCod = done;
  const ribX = codonX(pCod);
  const chainLen = t < 0.06 ? 0 : 1 + (t < el ? 0 : Math.min(7, k + (f > 0.45 ? 1 : 0)));
  const fill: ReactElement[] = [];
  // mRNA
  for (let i = 0; i < n; i++) {
    const c = Math.floor((i - START) / 3);
    const isCodon = i >= START && c < NCOD;
    fill.push(<Nt key={`m${i}`} x={X(i)} y={yM} w={cw} h={th} b={MRNA[i]!} rna letter={letter} opacity={isCodon ? 1 : 0.55} />);
    if (isCodon && (i - START) % 3 === 0 && c > 0) fill.push(<line key={`cd${i}`} x1={X(i) - cw / 2} x2={X(i) - cw / 2} y1={yM + th / 2 + 1} y2={yM + th / 2 + 5} stroke={GREY} strokeWidth={1} />);
  }
  // 리보솜 (작은 소단위 아래, 큰 소단위 위)
  const rw = cw * 9.6;
  const smallY = yM + th * 0.2 + (1 - initU) * 0 + termU * H * 0.15;
  const bigY = yM - th * 3.2 - (1 - seg(t, 0.07, 0.1)) * H * 0.4 - termU * H * 0.3;
  const ribAlpha = 1 - termU * 0.8;
  const rib = (
    <g opacity={ribAlpha}>
      <rect x={ribX - rw / 2} y={smallY} width={rw} height={th * 1.6} rx={th * 0.8} fill="#9DB6E3" fillOpacity={0.55} stroke={BLUE} strokeOpacity={0.5} />
      <rect x={ribX - rw / 2 - cw * 0.3} y={bigY - th * 3.2} width={rw + cw * 0.6} height={th * 5.4} rx={th * 2} fill="#9DB6E3" fillOpacity={0.35} stroke={BLUE} strokeOpacity={0.5} />
      {(["E", "P", "A"] as const).map((s, i) => (
        <text key={s} x={ribX + (i - 1) * cw * 3} y={bigY - th * 2.1} textAnchor="middle" fontSize={11.5} fontWeight={700} fill={BLUE} fontFamily={SERIF}>
          {s}
        </text>
      ))}
    </g>
  );
  // tRNA 그리기
  const trna = (key: string, codon: number, x: number, y: number, op: number, withAA: boolean) => {
    const cod = MRNA.slice(START + codon * 3, START + codon * 3 + 3);
    const anti = [...cod].map((b) => ({ A: "U", U: "A", G: "C", C: "G" })[b] ?? "N").join("");
    const aa = CODE[cod] ?? "*";
    const w3 = cw * 3 - 2;
    const stemH = th * 2.2;
    return (
      <g key={key} opacity={op}>
        <path d={`M ${x - w3 * 0.32} ${y - th / 2} L ${x - w3 * 0.32} ${y - th / 2 - stemH * 0.55} Q ${x - w3 * 0.5} ${y - th / 2 - stemH * 0.75} ${x - w3 * 0.2} ${y - th / 2 - stemH} L ${x + w3 * 0.2} ${y - th / 2 - stemH} Q ${x + w3 * 0.5} ${y - th / 2 - stemH * 0.75} ${x + w3 * 0.32} ${y - th / 2 - stemH * 0.55} L ${x + w3 * 0.32} ${y - th / 2} Z`} fill="#F2E6C9" stroke="#C9A660" strokeWidth={1} />
        {[...anti].map((b, i) => (
          <Nt key={i} x={x + (i - 1) * cw} y={y} w={cw} h={th} b={b} rna letter={letter} />
        ))}
        <line x1={x} x2={x} y1={y - th / 2 - stemH} y2={y - th / 2 - stemH - th * 0.6} stroke="#C9A660" strokeWidth={1.4} />
        {withAA && aa !== "*" && <circle cx={x} cy={y - th / 2 - stemH - th * 1.1} r={th * 0.62} fill={CLS_COLOR[AA[aa]!.cls]} stroke="#fff" strokeWidth={1} />}
      </g>
    );
  };
  const tr0: ReactElement[] = [];
  const yT = yM - th - 1;
  // 개시 tRNA (Met)
  if (t < el) {
    const u = seg(t, 0.02, 0.06);
    tr0.push(trna("ini", 0, codonX(0), yT - (1 - u) * H * 0.4, u, chainLen === 0));
  } else if (t < 0.85 || termU < 0.5) {
    const leaveE = (c: number, u: number) => trna(`e${c}`, c, codonX(c) - u * cw * 4, yT - u * H * 0.4, 1 - u, false);
    // P 자리 (지금 리보솜이 있는 코돈)
    const pc = k;
    const enter = seg(f, 0, 0.35);
    const move = f > 0.55 ? ease(clamp01((f - 0.55) / 0.4)) : 0;
    const bonded = f > 0.45;
    const inStop = t >= el + 0.75 || k + 1 >= NCOD - 1;
    if (t >= el + 0.75) {
      // 종결: P에 마지막 tRNA, A에 종결 코돈 + 방출 인자
      tr0.push(trna("last", 7, codonX(7), yT, 1 - termU, false));
    } else {
      // P의 tRNA (이동하면 E로 가서 떠난다)
      if (move > 0) {
        tr0.push(leaveE(pc, Math.max(0, move - 0.6) / 0.4));
        if (move < 1) tr0.push(trna(`p${pc}`, pc, codonX(pc), yT, 1 - Math.max(0, move - 0.6) / 0.4, false));
      } else tr0.push(trna(`p${pc}`, pc, codonX(pc), yT, 1, !bonded && pc === 0 && chainLen <= 1));
      // A로 들어오는 tRNA
      if (!inStop || k + 1 < NCOD - 1) tr0.push(trna(`a${pc + 1}`, pc + 1, codonX(pc + 1), yT - (1 - ease(enter)) * H * 0.42, ease(enter), !bonded));
    }
  }
  // 방출 인자
  if (t >= el + 0.75 - 0.001) {
    const u = seg(t, 0.85, 0.9);
    const x = codonX(8);
    tr0.push(
      <g key="rf" opacity={1 - seg(t, 0.95, 1)}>
        <rect x={x - cw * 1.4} y={yT - th * 2.6 - (1 - u) * H * 0.3} width={cw * 2.8} height={th * 3} rx={th * 0.6} fill="#E7D3EE" stroke="#8B5FBF" />
        {W >= 460 && <Tag x={x} y={yT - th * 3.2 - (1 - u) * H * 0.3} color="#8B5FBF">{tr("방출 인자", "release factor")}</Tag>}
      </g>,
    );
  }
  // 폴리펩타이드 사슬 — 지금 tRNA(P 또는 A) 위에서 왼쪽 위로
  const chain = "MVHLTPEE".slice(0, chainLen);
  let anchorX = codonX(Math.min(7, k));
  // 펩타이드 결합 때 사슬이 P의 tRNA에서 A의 tRNA로 옮겨 간다
  if (t >= el && t < el + 0.75 && f > 0.45) anchorX = f <= 0.55 ? codonX(k) + (codonX(k + 1) - codonX(k)) * ((f - 0.45) / 0.1) : codonX(k + 1);
  const free = termU > 0.4 ? (termU - 0.4) / 0.6 : 0;
  const ay = yT - th / 2 - th * 2.2 - th * 1.1 - free * H * 0.2;
  const beads: ReactElement[] = [];
  const r = Math.max(5, th * 0.62);
  for (let j = chain.length - 1, m = 0; j >= 0; j--, m++) {
    const a = chain[j]!;
    const bx = anchorX - m * r * 1.75 - free * W * 0.1;
    const by = ay - m * r * 0.9 + (m % 2 ? -r * 0.5 : r * 0.3);
    beads.push(
      <g key={`c${j}`}>
        <circle cx={bx} cy={by} r={r} fill={CLS_COLOR[AA[a]!.cls]} stroke="#fff" strokeWidth={1} />
        <text x={bx} y={by + r * 0.36} textAnchor="middle" fontSize={r * 1.05} fontWeight={700} fill="#fff" fontFamily={SERIF}>
          {a}
        </text>
      </g>,
    );
  }
  const labels = (
    <g>
      <Tag x={pad} y={yM + th * 1.9} anchor="start" color="#B5487A">
        {"5′ mRNA"}
      </Tag>
      <Tag x={W - pad} y={yM + th * 1.9} anchor="end" color="#B5487A">
        3′
      </Tag>
    </g>
  );
  const phase = t < el ? 0 : t < el + 0.75 ? 1 : 2;
  const cur = Math.min(8, k + 1);
  const codonNow = MRNA.slice(START + cur * 3, START + cur * 3 + 3);
  const caption = [
    tr("개시 — 작은 소단위가 AUG를 찾고, 개시 tRNA(Met)와 큰 소단위가 붙는다", "Initiation — the small subunit finds AUG; initiator tRNA (Met) and the large subunit join"),
    <>
      {tr("신장 — A 자리 코돈 ", "Elongation — A-site codon ")}
      <b style={{ fontFamily: SERIF }}>{codonNow}</b>
      {" → "}
      <b>{AA[CODE[codonNow] ?? ""]?.t3 ?? "—"}</b>
      {tr(" · 펩타이드 결합 → 한 코돈 이동", " · peptide bond → move one codon")}
    </>,
    tr("종결 — 종결 코돈 UAA에 방출 인자가 붙어 사슬이 떨어진다", "Termination — a release factor binds the stop codon UAA and the chain is freed"),
  ][phase];
  return {
    svg: (
      <>
        {rib}
        {fill}
        {tr0}
        {beads}
        {labels}
      </>
    ),
    caption,
    note: tr(
      "리보솜은 mRNA를 5′→3′로 코돈(염기 3개)씩 읽는다. 안티코돈이 코돈과 짝이 맞는 tRNA가 A 자리로 들어오면, P 자리 사슬이 그 아미노산에 펩타이드 결합으로 옮겨 붙고, 리보솜이 한 코돈 옮겨 가며 빈 tRNA는 E 자리로 나간다. 종결 코돈(UAA·UAG·UGA)에는 맞는 tRNA가 없어 방출 인자가 사슬을 떼어 낸다. 구슬 색은 아미노산 성질(소수성·극성·+·−·특수).",
      "The ribosome reads mRNA 5′→3′, one codon (three bases) at a time. A tRNA whose anticodon pairs with the codon enters the A site, the growing chain in the P site is moved onto its amino acid by a peptide bond, and the ribosome shifts one codon so the empty tRNA leaves from the E site. Stop codons (UAA, UAG, UGA) have no tRNA, so a release factor frees the chain. Bead colours show the amino-acid type (hydrophobic, polar, +, −, special).",
    ),
  };
}

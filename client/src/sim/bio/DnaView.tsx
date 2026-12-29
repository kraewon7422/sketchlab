import { Shuffle } from "lucide-react";
import { useMemo, useRef, useState, type ReactElement } from "react";
import { useLoop } from "../physics/ui";
import { tr } from "../../i18n";
import { useOrbit } from "../material/Scene3D";
import { Note } from "../notes";
import { btn, Controls, Num, Readout } from "../theorem/kit";
import { B_DNA, BASE_COLOR, gcContent, helix, meltingTemp } from "./dna";
import { GREY, INK, label, SERIF, Toggle } from "./kit";
import type { DnaState, ViewProps } from "./state";

/**
 * DNA 이중 나선 3D — 가로로 누운 B형 나선. 끌어서 돌리기, 염기쌍 두드리기, 서열 직접 치기.
 * 그림은 SVG (깊이 순서로 겹쳐 그리기) — 재료 상자와 같은 방법이라 글자가 선명하고 WebGL이 필요 없다.
 */

const DEF_VIEW = { yaw: 0.3, pitch: 0 };
type P3 = [number, number, number];

function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t)));
  return `rgb(${ch.join(",")})`;
}

export function DnaView({ W, interactive, st, set }: ViewProps<DnaState>): ReactElement {
  const H = Math.round(Math.min(Math.max(W * 0.44, 210), 330));
  const [spin, setSpin] = useState(0);
  const [pick, setPick] = useState(-1);
  const [draft, setDraft] = useState<string | null>(null);
  const bps = useMemo(() => helix(st.seq), [st.seq]);
  useLoop(st.spin, (dt) => setSpin((s) => (s + dt * 0.9) % (Math.PI * 2)));

  // 축은 화면 가로. 돌리기 = 나선 축(roll, spin) → yaw(세로축) → pitch(가로축)
  const len = Math.max(1, (bps.length - 1) * B_DNA.rise);
  const projRef = useRef<(p: P3) => { x: number; y: number; z: number; k: number }>(() => ({ x: 0, y: 0, z: 0, k: 1 }));
  const orbit = useOrbit(st.view, DEF_VIEW, (v) => set({ view: v }, true, tr("DNA 돌리기", "Rotate DNA")), (x, y) => {
    // 가장 가까운 염기쌍 가운데
    let best = -1;
    let bd = 26;
    bps.forEach((b, i) => {
      const q = projRef.current([(b.p1[0] + b.p2[0]) / 2, (b.p1[1] + b.p2[1]) / 2, b.z]);
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setPick(best === pick ? -1 : best);
  });
  const view = orbit.view;
  const s = Math.min((W - 40) / (len + 24), (H - 30) / 30);
  const proj = (p: P3) => {
    // 나선 좌표 (x, y 단면 · z 축) → 화면 X = 축. 세로로 끌기(pitch)는 축을 중심으로 굴리기, 가로로 끌기(yaw)는 세로축 둘레로 돌리기
    const roll = spin + view.pitch;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const X = p[2];
    const Y = p[0] * cr - p[1] * sr;
    const Z = p[0] * sr + p[1] * cr;
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const x1 = X * cy + Z * sy;
    const z1 = -X * sy + Z * cy;
    const k = 1 + z1 / 220;
    return { x: W / 2 + x1 * s * k, y: H / 2 - Y * s * k, z: z1, k };
  };
  projRef.current = proj;

  type Piece = { z: number; el: ReactElement };
  const pieces: Piece[] = [];
  const Q1 = bps.map((b) => proj(b.p1));
  const Q2 = bps.map((b) => proj(b.p2));
  const back = "#5B6472";
  const back2 = "#8A6BB8";
  // 뼈대 (당-인산) — 이웃 염기쌍 사이를 짧은 곡선 조각으로
  const strand = (Q: typeof Q1, B: typeof bps, which: 1 | 2, col: string) => {
    for (let i = 0; i < B.length - 1; i++) {
      // 두 염기쌍 사이를 4토막으로 나눠 나선을 따라간다
      const b0 = B[i]!;
      const b1 = B[i + 1]!;
      const a0 = which === 1 ? b0.a1 : b0.a2;
      const a1 = which === 1 ? b1.a1 : b1.a2;
      const pts: Array<ReturnType<typeof proj>> = [];
      for (let k = 0; k <= 4; k++) {
        const u = k / 4;
        const a = a0 + (a1 - a0) * u;
        pts.push(proj([B_DNA.radius * Math.cos(a), B_DNA.radius * Math.sin(a), b0.z + (b1.z - b0.z) * u]));
      }
      for (let k = 0; k < 4; k++) {
        const p = pts[k]!;
        const q = pts[k + 1]!;
        const z = (p.z + q.z) / 2;
        const lit = 0.25 * (z / 12);
        pieces.push({ z, el: <line key={`s${which}-${i}-${k}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={shade(col, lit)} strokeWidth={Math.max(1.6, 1.25 * s * p.k)} strokeLinecap="round" /> });
      }
    }
    void Q;
  };
  strand(Q1, bps, 1, back);
  strand(Q2, bps, 2, back2);
  // 염기쌍 막대
  bps.forEach((b, i) => {
    const A = Q1[i]!;
    const B = Q2[i]!;
    const mx = (A.x + B.x) / 2;
    const my = (A.y + B.y) / 2;
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const L = Math.hypot(dx, dy) || 1;
    const ux = dx / L;
    const uy = dy / L;
    const gap = Math.min(5, L * 0.08);
    const w = Math.max(1.8, 1.35 * s * ((A.k + B.k) / 2));
    const z = (A.z + B.z) / 2 - 0.5;
    const nb = b.b1 === "G" || b.b1 === "C" ? 3 : 2;
    const sel = i === pick;
    pieces.push({
      z,
      el: (
        <g key={`bp${i}`} opacity={pick >= 0 && !sel ? 0.55 : 1}>
          <line x1={A.x} y1={A.y} x2={mx - ux * gap} y2={my - uy * gap} stroke={BASE_COLOR[b.b1]} strokeWidth={w} strokeLinecap="round" />
          <line x1={mx + ux * gap} y1={my + uy * gap} x2={B.x} y2={B.y} stroke={BASE_COLOR[b.b2]} strokeWidth={w} strokeLinecap="round" />
          {st.hbonds &&
            Array.from({ length: nb }, (_, h) => {
              const o = (h - (nb - 1) / 2) * Math.max(2.2, w * 0.45);
              return <line key={h} x1={mx - ux * gap - uy * o} y1={my - uy * gap + ux * o} x2={mx + ux * gap - uy * o} y2={my + uy * gap + ux * o} stroke={INK} strokeWidth={0.9} strokeDasharray="1.6 1.4" />;
            })}
          {sel && <circle cx={mx} cy={my} r={L / 2 + 5} fill="none" stroke="#E2733F" strokeWidth={1.6} strokeDasharray="4 3" />}
        </g>
      ),
    });
    if (st.letters && L > 26) {
      const t1x = A.x + dx * 0.24;
      const t1y = A.y + dy * 0.24;
      const t2x = B.x - dx * 0.24;
      const t2y = B.y - dy * 0.24;
      pieces.push({
        z: z + 0.4,
        el: (
          <g key={`t${i}`} fontFamily={SERIF} fontWeight={700} fontSize={Math.max(8.5, Math.min(12, 1.5 * s))} textAnchor="middle" pointerEvents="none">
            <text x={t1x} y={t1y + 4} fill="#fff" stroke={BASE_COLOR[b.b1]} strokeWidth={3} paintOrder="stroke">
              {b.b1}
            </text>
            <text x={t2x} y={t2y + 4} fill="#fff" stroke={BASE_COLOR[b.b2]} strokeWidth={3} paintOrder="stroke">
              {b.b2}
            </text>
          </g>
        ),
      });
    }
  });
  // 인산 공
  [Q1, Q2].forEach((Q, w) =>
    Q.forEach((q, i) => {
      const r = Math.max(1.8, 1.05 * s * q.k);
      pieces.push({ z: q.z + 0.2, el: <circle key={`p${w}-${i}`} cx={q.x} cy={q.y} r={r} fill={w === 0 ? "#E8A020" : "#E8A020"} stroke="#fff" strokeWidth={0.8} /> });
    }),
  );
  pieces.sort((a, b) => a.z - b.z);

  // 홈 표시: 화면 앞을 보는 큰 홈·작은 홈 가운데에 이름
  const grooveLabels: ReactElement[] = [];
  if (st.grooves && bps.length > 8) {
    const mid = Math.floor(bps.length / 2);
    const b = bps[mid]!;
    const half = (B_DNA.minorDeg * Math.PI) / 360;
    const minorA = b.a1 + half;
    const majorA = minorA + Math.PI;
    const R = B_DNA.radius * 1.55;
    for (const [a, ko, en] of [
      [minorA, "작은 홈", "minor groove"],
      [majorA, "큰 홈", "major groove"],
    ] as const) {
      const q = proj([R * Math.cos(a), R * Math.sin(a), b.z]);
      const c = proj([0, 0, b.z]);
      grooveLabels.push(
        <g key={ko} pointerEvents="none">
          <line x1={c.x + (q.x - c.x) * 0.62} y1={c.y + (q.y - c.y) * 0.62} x2={q.x} y2={q.y} stroke={GREY} strokeWidth={0.8} />
          <text x={q.x} y={q.y + (q.y > c.y ? 13 : -5)} textAnchor="middle" style={{ ...label, fill: q.z > 0 ? INK : GREY }}>
            {tr(ko, en)}
          </text>
        </g>,
      );
    }
  }
  // 5'·3' 끝 표시
  const ends: ReactElement[] = [];
  if (bps.length > 1) {
    const f = Q1[0]!;
    const l = Q1[bps.length - 1]!;
    const f2 = Q2[0]!;
    const l2 = Q2[bps.length - 1]!;
    const lab = (q: { x: number; y: number }, t: string, right: boolean, key: string) => (
      <text key={key} x={q.x + (right ? 9 : -9)} y={q.y + 4} textAnchor={right ? "start" : "end"} fontSize={11.5} fontFamily={SERIF} fill={GREY}>
        {t}
      </text>
    );
    ends.push(lab(f, "5′", false, "a"), lab(l, "3′", true, "b"), lab(f2, "3′", false, "c"), lab(l2, "5′", true, "d"));
  }

  const seq = st.seq;
  const gc = gcContent(seq);
  const hb = [...seq].reduce((a, c) => a + (c === "G" || c === "C" ? 3 : 2), 0);
  const picked = pick >= 0 ? bps[pick] : undefined;
  const commitSeq = (raw: string) => {
    setDraft(null);
    const v = raw.toUpperCase().replace(/U/g, "T").replace(/[^ACGT]/g, "").slice(0, 30);
    if (v.length >= 4 && v !== st.seq) {
      setPick(-1);
      set({ seq: v }, true, tr("DNA 서열", "DNA sequence"));
    }
  };
  const randomSeq = () => {
    const n = 12 + Math.floor(Math.random() * 13);
    let v = "";
    for (let i = 0; i < n; i++) v += "ACGT"[Math.floor(Math.random() * 4)];
    setPick(-1);
    set({ seq: v }, true, tr("무작위 서열", "Random sequence"));
  };

  return (
    <div>
      <svg width={W} height={H} style={{ display: "block", touchAction: "none", cursor: interactive ? "grab" : undefined }} {...(interactive ? orbit.handlers : {})} role="img" aria-label={tr("DNA 이중 나선", "DNA double helix")}>
        <rect width={W} height={H} fill="transparent" />
        {pieces.map((p) => p.el)}
        {ends}
        {grooveLabels}
      </svg>
      <Readout>
        {picked ? (
          <>
            <b style={{ color: BASE_COLOR[picked.b1] }}>{picked.b1}</b>–<b style={{ color: BASE_COLOR[picked.b2] }}>{picked.b2}</b>
            {tr(" · 수소 결합 ", " · ")}
            <Num>{picked.b1 === "G" || picked.b1 === "C" ? 3 : 2}</Num>
            {tr("개", " hydrogen bonds")}
            {tr(` · ${pick + 1}번째 염기쌍`, ` · base pair ${pick + 1}`)}
          </>
        ) : (
          <>
            <Num>{seq.length}</Num>
            {" bp · GC "}
            <Num>{Math.round(gc * 100)}%</Num>
            {tr(" · 수소 결합 ", " · H-bonds ")}
            <Num>{hb}</Num>
            {" · Tm ≈ "}
            <Num>{Math.round(meltingTemp(seq))}</Num>
            {" °C · "}
            <Num>{(seq.length / 10.5).toFixed(1)}</Num>
            {tr("바퀴", " turns")}
          </>
        )}
      </Readout>
      <Controls>
        <input
          aria-label={tr("DNA 서열 (A, C, G, T)", "DNA sequence (A, C, G, T)")}
          value={draft ?? seq}
          disabled={!interactive}
          spellCheck={false}
          onChange={(e) => setDraft(e.target.value.toUpperCase())}
          onBlur={(e) => commitSeq(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            e.stopPropagation();
          }}
          style={{ ...btn, width: Math.min(W - 70, 300), justifyContent: "flex-start", fontFamily: "ui-monospace, Consolas, monospace", letterSpacing: "0.08em", textAlign: "center", cursor: "text" }}
        />
        <button type="button" style={btn} onClick={randomSeq} disabled={!interactive} title={tr("무작위 서열", "Random sequence")} aria-label={tr("무작위 서열", "Random sequence")}>
          <Shuffle size={14} />
        </button>
      </Controls>
      <Controls>
        <Toggle on={st.letters} interactive={interactive} onClick={() => set({ letters: !st.letters }, true, tr("염기 글자", "Base letters"))}>
          {tr("염기 글자", "Letters")}
        </Toggle>
        <Toggle on={st.hbonds} interactive={interactive} onClick={() => set({ hbonds: !st.hbonds }, true, tr("수소 결합", "Hydrogen bonds"))}>
          {tr("수소 결합", "H-bonds")}
        </Toggle>
        <Toggle on={st.grooves} interactive={interactive} onClick={() => set({ grooves: !st.grooves }, true, tr("큰 홈·작은 홈", "Grooves"))}>
          {tr("홈", "Grooves")}
        </Toggle>
        <Toggle on={st.spin} interactive={interactive} onClick={() => set({ spin: !st.spin }, true, tr("나선 돌리기", "Spin helix"))}>
          {tr("돌리기", "Spin")}
        </Toggle>
      </Controls>
      <Note>
        {tr(
          "두 가닥은 방향이 반대(5′→3′ ↔ 3′→5′)이고, A는 T와 수소 결합 2개, G는 C와 3개로 짝짓는다. 한 바퀴는 10.5 염기쌍(3.4 Å씩, 약 36 Å). 두 뼈대가 정반대가 아니라 한쪽으로 치우쳐 넓은 큰 홈과 좁은 작은 홈이 생기고, 단백질은 주로 큰 홈에서 염기를 읽는다. 끌어서 돌리고, 염기쌍을 두드려 보세요.",
          "The two strands run in opposite directions (5′→3′ and 3′→5′). A pairs with T through 2 hydrogen bonds, G with C through 3. One turn is 10.5 base pairs (3.4 Å each, about 36 Å). The backbones are not directly opposite, so a wide major groove and a narrow minor groove appear; proteins mostly read bases from the major groove. Drag to rotate and tap a base pair.",
        )}
      </Note>
    </div>
  );
}

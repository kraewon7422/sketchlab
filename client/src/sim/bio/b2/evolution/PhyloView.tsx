import { useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { FONT, K, MONO, narrow, Note, Num, PlayBtn, Readout, ResetBtn, Controls, Slide, SliderBox, useTick, type ViewProps } from "../kit";
import { leafOrder, nextBase, pDistanceCounts, phyloDefaults, SPECIES, upgma, type PhyloState } from "./phylo";

/**
 * 계통수 — 정렬된 염기 서열 → 차이 수 표 → UPGMA로 가까운 것부터 묶기 → 계통수.
 *   염기를 톡 누르면 A→C→G→T로 바뀐다 (Undo 1단계). 단계 슬라이더로 묶는 순서를 하나씩 본다.
 *   서열은 설명용으로 만든 예시 (실제 유전자 아님).
 */

const BASE_COL: Record<string, string> = { A: "#16A34A", C: "#2563EB", G: "#CA8A04", T: "#DC2626" };
const BASE_BG: Record<string, string> = { A: "#E8F6EC", C: "#E6EEFD", G: "#FBF3DC", T: "#FDE8E8" };

export default function PhyloView({ st, set, W, interactive }: ViewProps<PhyloState>): ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const nr = narrow(W);
  const seqs = st.seqs?.length ? st.seqs : phyloDefaults.seqs;
  const n = seqs.length;
  const L = seqs[0]!.length;
  const names = SPECIES.map(([ko, en]) => tr(ko, en));
  const D = pDistanceCounts(seqs);
  const merges = upgma(D);
  const step = Math.max(0, Math.min(n - 1, Math.round(st.step)));
  const order = leafOrder(n, merges);
  const [play, setPlay] = useState(false);
  const acc = useRef(0);

  useTick(play, root, (dt) => {
    acc.current += dt;
    if (acc.current < 0.8) return;
    acc.current = 0;
    if (step >= n - 1) {
      setPlay(false);
      set({}, true, tr("묶기 재생", "Play merges"));
      return;
    }
    set({ step: step + 1 }, false, "");
  });

  // ── 정렬
  const nameW = nr ? 66 : 92;
  const cw = Math.max(11, Math.min(28, Math.floor((W - nameW - 8) / L)));
  const ch = nr ? 20 : 24;
  const alW = nameW + cw * L;
  // 열마다 가장 흔한 염기 (그와 다르면 색칠)
  const consensus = Array.from({ length: L }, (_, i) => {
    const cnt: Record<string, number> = {};
    for (const s of seqs) cnt[s[i]!] = (cnt[s[i]!] ?? 0) + 1;
    return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]![0];
  });

  // 두 잎이 몇 번째 합치기에서 만나는가
  const meet = (a: number, b: number): number => {
    const members = new Map<number, Set<number>>();
    for (let i = 0; i < n; i++) members.set(i, new Set([i]));
    for (let k = 0; k < merges.length; k++) {
      const m = merges[k]!;
      const s = new Set([...members.get(m.a)!, ...members.get(m.b)!]);
      members.set(m.id, s);
      if (s.has(a) && s.has(b)) return k;
    }
    return n;
  };
  const next = merges[step];

  // ── 표
  const tcell = nr ? 30 : 34;
  const tNameW = nr ? 66 : 80;
  const tW = tNameW + tcell * n;
  const tH = 20 + tcell * n * 0.72;
  const rowH = tcell * 0.72;

  // ── 나무
  const treeW = nr ? W : Math.max(280, W - tW - 28);
  const treeH = Math.max(tH, n * 30 + 34);
  const maxH = merges.length ? merges[merges.length - 1]!.height : 1;
  const leafX = treeW - (nr ? 86 : 100);
  const x0 = 16;
  const hx = (h: number) => leafX - (h / (maxH || 1)) * (leafX - x0);
  const leafY = (i: number) => 14 + (order.indexOf(i) + 0.5) * ((treeH - 40) / n);
  const pos = new Map<number, { x: number; y: number }>();
  for (let i = 0; i < n; i++) pos.set(i, { x: leafX, y: leafY(i) });
  const branches: ReactElement[] = [];
  merges.forEach((m, k) => {
    const a = pos.get(m.a)!;
    const b = pos.get(m.b)!;
    const x = hx(m.height);
    const y = (a.y + b.y) / 2;
    pos.set(m.id, { x, y });
    if (k > step) return;
    const now = k === step && step < n - 1;
    const col = now ? K.orange : K.ink;
    const dash = now ? "4 3" : undefined;
    branches.push(
      <g key={k}>
        <path d={`M${a.x},${a.y}H${x}V${b.y}H${b.x}`} fill="none" stroke={col} strokeWidth={now ? 1.6 : 1.4} strokeDasharray={dash} />
        <circle cx={x} cy={y} r={3} fill={now ? K.orange : K.blue} />
        <text x={x + 5} y={y - 5} textAnchor="start" style={{ fontSize: 10.5, fill: K.grey, fontFamily: MONO }}>
          {m.height.toFixed(m.height % 1 ? 2 : 0)}
        </text>
      </g>,
    );
  });
  const scaleTicks = [0, maxH / 2, maxH];

  const mutate = (r: number, c: number) => {
    if (!interactive) return;
    const s = seqs.slice();
    const row = s[r]!;
    s[r] = row.slice(0, c) + nextBase(row[c]!) + row.slice(c + 1);
    set({ seqs: s }, true, tr("염기 바꾸기", "Change a base"));
  };

  return (
    <div ref={root}>
      <div style={{ overflowX: "auto" }}>
        <svg width={Math.max(alW, 10)} height={ch * n + 8} style={{ display: "block", margin: "0 auto" }} role="img" aria-label={tr("정렬된 염기 서열", "Aligned DNA sequences")}>
          {seqs.map((s, r) => (
            <g key={r} transform={`translate(0,${4 + r * ch})`}>
              <text x={nameW - 8} y={ch / 2 + 4} textAnchor="end" style={{ fontSize: nr ? 11.5 : 12.5, fill: K.ink, fontFamily: FONT }}>
                {names[r]}
              </text>
              {s.split("").map((b, c) => (
                <g key={c} onClick={() => mutate(r, c)} style={{ cursor: interactive ? "pointer" : undefined }}>
                  <rect x={nameW + c * cw + 0.5} y={1} width={cw - 1} height={ch - 2} rx={3} fill={b !== consensus[c] ? BASE_BG[b] : "#FAFAFB"} stroke={b !== consensus[c] ? BASE_COL[b] : K.line} strokeOpacity={0.5} />
                  <text x={nameW + c * cw + cw / 2} y={ch / 2 + 4} textAnchor="middle" style={{ fontSize: nr ? 10.5 : 12.5, fill: BASE_COL[b], fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600, pointerEvents: "none" }}>
                    {b}
                  </text>
                </g>
              ))}
            </g>
          ))}
        </svg>
      </div>
      <div style={{ display: "flex", flexWrap: nr ? "wrap" : "nowrap", justifyContent: "center", alignItems: "flex-start", gap: 16, marginTop: 8 }}>
        <svg width={tW} height={tH} style={{ display: "block", flex: "none" }} role="img" aria-label={tr("서로 다른 염기 수", "Number of differing bases")}>
          {names.map((nm, j) => (
            <text key={`c${j}`} x={tNameW + j * tcell + tcell / 2} y={12} textAnchor="middle" style={{ fontSize: 10.5, fill: K.grey, fontFamily: FONT }}>
              {nm.slice(0, tr("ko", "en") === "ko" ? 2 : 3)}
            </text>
          ))}
          {D.map((row, i) => (
            <g key={i} transform={`translate(0,${18 + i * rowH})`}>
              <text x={tNameW - 6} y={rowH / 2 + 4} textAnchor="end" style={{ fontSize: 11.5, fill: K.ink, fontFamily: FONT }}>
                {names[i]}
              </text>
              {row.map((d, j) => {
                if (j === i) return <rect key={j} x={tNameW + j * tcell + 1} y={1} width={tcell - 2} height={rowH - 2} rx={3} fill={K.soft} />;
                const at = meet(i, j);
                const isNext = next && step < n - 1 && at === step;
                const done = at < step;
                return (
                  <g key={j}>
                    <rect x={tNameW + j * tcell + 1} y={1} width={tcell - 2} height={rowH - 2} rx={3} fill={isNext ? "#FCE9DF" : done ? "#E6EEFD" : "#FFFFFF"} stroke={isNext ? K.orange : K.line} />
                    <text x={tNameW + j * tcell + tcell / 2} y={rowH / 2 + 4} textAnchor="middle" style={{ fontSize: 12, fill: isNext ? K.orange : K.ink, fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>
                      {d}
                    </text>
                  </g>
                );
              })}
            </g>
          ))}
        </svg>
        <svg width={treeW} height={treeH} style={{ display: "block", flex: "none" }} role="img" aria-label={tr("UPGMA 계통수", "UPGMA tree")}>
          {branches}
          {Array.from({ length: n }, (_, i) => {
            const p = pos.get(i)!;
            return (
              <text key={i} x={leafX + 8} y={p.y + 4} style={{ fontSize: 12.5, fill: K.ink, fontFamily: FONT }}>
                {names[i]}
              </text>
            );
          })}
          {Array.from({ length: n }, (_, i) => (
            <circle key={`l${i}`} cx={leafX} cy={pos.get(i)!.y} r={2.5} fill={K.ink} />
          ))}
          <line x1={x0} x2={leafX} y1={treeH - 22} y2={treeH - 22} stroke={K.grey} />
          {scaleTicks.map((t, i) => (
            <text key={i} x={hx(t)} y={treeH - 8} textAnchor="middle" style={{ fontSize: 10.5, fill: K.grey, fontFamily: MONO }}>
              {t.toFixed(t % 1 ? 1 : 0)}
            </text>
          ))}
        </svg>
      </div>
      <Readout>
        {step < n - 1 && next ? (
          <>
            {tr("다음 묶기: 거리 ", "Next merge: distance ")}
            <Num color={K.orange}>{next.d.toFixed(next.d % 1 ? 2 : 0)}</Num>
            {tr(" → 가지 높이 ", " → node height ")}
            <Num color={K.orange}>{next.height.toFixed(next.height % 1 ? 2 : 0)}</Num>
          </>
        ) : (
          <>
            {tr("뿌리(공통 조상) 높이 ", "Root (common ancestor) height ")}
            <Num color={K.blue}>{maxH.toFixed(maxH % 1 ? 2 : 0)}</Num>
            {tr(" · 염기 ", " · bases ")}
            <Num>{L}</Num>
          </>
        )}
      </Readout>
      <Controls>
        <PlayBtn
          on={play}
          disabled={!interactive}
          label={tr("묶기 재생", "Play merges")}
          onClick={() => {
            if (play) set({}, true, tr("묶기 재생", "Play merges"));
            else if (step >= n - 1) set({ step: 0 }, false, "");
            acc.current = 0;
            setPlay(!play);
          }}
        />
        <ResetBtn
          label={tr("예시 서열로", "Sample sequences")}
          disabled={!interactive}
          onClick={() => {
            setPlay(false);
            set({ seqs: phyloDefaults.seqs, step: n - 1 }, true, tr("예시 서열로", "Sample sequences"));
          }}
        />
      </Controls>
      <SliderBox interactive={interactive} width={W}>
        <Slide label={tr("단계", "Step")} name={tr("묶기 단계", "Merge step")} value={step} min={0} max={n - 1} step={1} show={`${step}/${n - 1}`} onSlide={(v, d) => set({ step: Math.round(v) }, d, tr("묶기 단계", "Merge step"))} />
      </SliderBox>
      <Note>
        {tr(
          "서열은 설명용으로 만든 예시입니다. 표의 숫자는 두 종 사이에 다른 염기 수. UPGMA는 가장 가까운 두 무리를 묶고(가지 높이 = 거리 ÷ 2), 새 무리와 나머지의 거리는 구성원 거리의 평균으로 다시 계산해 하나가 남을 때까지 되풀이합니다. 돌연변이 속도가 일정하다(분자 시계)고 가정하므로 가지 높이가 공통 조상까지의 시간에 비례합니다. 염기를 눌러 바꿔 보세요.",
          "These sequences are made-up examples. Each number counts the bases that differ between two species. UPGMA joins the two closest groups (node height = distance ÷ 2), averages the distances from the new group to the others, and repeats until one group is left. It assumes a steady mutation rate (a molecular clock), so node height is proportional to time since the common ancestor. Tap a base to change it.",
        )}
      </Note>
    </div>
  );
}

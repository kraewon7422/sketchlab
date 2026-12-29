import type React from "react";
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { tr } from "../../../../i18n";
import { Controls, fit2d, K, localXY, narrow, Note, Num, PlayBtn, Readout, ResetBtn, TogglePill, useTick, type ViewProps } from "../kit";
import { makeMaze, mazeEdges, mazePath, stepTero, type Edge } from "./physarum";
import type { SlimeState } from "./state";

/**
 * 점균류 미로 — 미로를 가득 채운 점균(노란 관)의 두 곳에 먹이를 두면, 막다른 관이 가늘어져 사라지고
 * 먹이를 잇는 가장 짧은 관만 남는다. 관 굵기는 Tero 2007 흐름 모형 (physarum.ts, 시험 있음).
 * 미로 칸을 누르면 두 번째 먹이를 옮긴다 (기록). 관 상태는 저장하지 않는다 (다시 열면 처음부터).
 */

export default function SlimeView({ st, set, W, interactive }: ViewProps<SlimeState>): ReactElement {
  const nar = narrow(W);
  const cw = nar ? 6 : 12;
  const ch = nar ? 7 : 6;
  const n = cw * ch;
  const maze = useMemo(() => makeMaze(cw, ch, st.seed, 0.14), [cw, ch, st.seed]);
  const goal = st.goal !== null && st.goal > 0 && st.goal < n ? st.goal : n - 1;
  const path = useMemo(() => mazePath(maze, 0, goal), [maze, goal]);
  const pad = 6;
  const cs = (W - pad * 2) / cw; // 칸 크기 (화면 px)
  const H = Math.round(cs * ch + pad * 2);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const edges = useRef<Edge[]>([]);
  const [info, setInfo] = useState({ t: 0, alive: 0, len: 0 });
  const tRef = useRef(0);

  const paint = () => {
    const c = canvas.current;
    if (!c) return;
    const g = fit2d(c, W, H);
    if (!g) return;
    g.fillStyle = "#FBFAF4";
    g.fillRect(0, 0, W, H);
    const C = (k: number): [number, number] => [pad + ((k % cw) + 0.5) * cs, pad + (Math.floor(k / cw) + 0.5) * cs];
    const wOf = (D: number) => cs * (0.1 + 0.42 * Math.sqrt(Math.min(1.6, D) / 1.6));
    // 마디마다 가장 굵은 관 → 이음새를 둥글게
    const nodeW = new Float32Array(n);
    for (const e of edges.current) {
      if (e.D < 0.01) continue;
      nodeW[e.a] = Math.max(nodeW[e.a]!, wOf(e.D));
      nodeW[e.b] = Math.max(nodeW[e.b]!, wOf(e.D));
    }
    g.lineCap = "round";
    for (const pass of [0, 1]) {
      for (const e of edges.current) {
        if (e.D < 0.01) continue;
        const [x1, y1] = C(e.a);
        const [x2, y2] = C(e.b);
        const a = Math.min(1, e.D * 4);
        g.globalAlpha = a;
        g.strokeStyle = pass ? "#F2C230" : "#C9930A";
        g.lineWidth = wOf(e.D) + (pass ? 0 : 2);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      }
      for (let k = 0; k < n; k++) {
        if (nodeW[k]! <= 0) continue;
        const [x, y] = C(k);
        g.globalAlpha = 1;
        g.fillStyle = pass ? "#F2C230" : "#C9930A";
        g.beginPath();
        g.arc(x, y, nodeW[k]! / 2 + (pass ? 0 : 1), 0, Math.PI * 2);
        g.fill();
      }
    }
    // 원형질 흐름 (오가는 셔틀) — 굵은 관 위 밝은 점선
    g.globalAlpha = 0.85;
    g.strokeStyle = "#FFF3B0";
    g.setLineDash([3, 7]);
    const dir = Math.floor(tRef.current / 40) % 2 ? 1 : -1;
    g.lineDashOffset = ((tRef.current * 0.6) % 10) * dir;
    for (const e of edges.current) {
      if (e.D < 0.25) continue;
      const [x1, y1] = C(e.a);
      const [x2, y2] = C(e.b);
      const sgn = e.Q >= 0 ? 1 : -1;
      g.lineWidth = Math.max(1.2, wOf(e.D) * 0.25);
      g.beginPath();
      if (sgn > 0) {
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
      } else {
        g.moveTo(x2, y2);
        g.lineTo(x1, y1);
      }
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
    // 벽
    g.strokeStyle = "#57534E";
    g.lineWidth = 2;
    g.beginPath();
    const P = (v: number) => pad + v * cs;
    g.rect(P(0), P(0), cw * cs, ch * cs);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        const k = y * cw + x;
        if (x + 1 < cw && maze.right[k]) {
          g.moveTo(P(x + 1), P(y));
          g.lineTo(P(x + 1), P(y + 1));
        }
        if (y + 1 < ch && maze.down[k]) {
          g.moveTo(P(x), P(y + 1));
          g.lineTo(P(x + 1), P(y + 1));
        }
      }
    g.stroke();
    // 최단 경로 (비교)
    if (st.showPath) {
      g.strokeStyle = K.blue;
      g.lineWidth = 2;
      g.setLineDash([5, 4]);
      g.beginPath();
      path.forEach((k, i) => {
        const [x, y] = C(k);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
      g.setLineDash([]);
    }
    // 먹이 (귀리 조각)
    for (const k of [0, goal]) {
      const [x, y] = C(k);
      g.fillStyle = "#EADBB0";
      g.strokeStyle = "#8A5A00";
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(x, y, cs * 0.26, cs * 0.17, 0.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  };

  const measure = () => {
    let alive = 0;
    let len = 0;
    for (const e of edges.current) {
      if (e.D > 0.05) alive++;
      len += Math.min(1, e.D);
    }
    setInfo({ t: tRef.current, alive, len });
  };

  useEffect(() => {
    edges.current = mazeEdges(maze);
    tRef.current = 0;
    measure();
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maze, goal]);
  useEffect(paint);

  useTick(st.play, root, () => {
    // 천천히 — 미로를 채운 관이 하나씩 가늘어지는 게 보이게 (약 30초)
    // 처음엔 느리게(막다른 관이 사라지는 게 보이게), 그다음 빠르게(고리 중 긴 쪽이 지는 데 오래 걸린다)
    stepTero(n, edges.current, 0, goal, tRef.current < 500 ? 0.012 : 0.05, 1, tRef.current % 2 === 1);
    tRef.current += 1;
    paint();
    if (tRef.current % 10 === 0) measure();
  });
  const tap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    const [x, y] = localXY(e, e.currentTarget, W, H);
    const cx = Math.floor((x - pad) / cs);
    const cy = Math.floor((y - pad) / cs);
    if (cx < 0 || cy < 0 || cx >= cw || cy >= ch) return;
    const c = cy * cw + cx;
    if (c === 0 || c === goal) return;
    set({ goal: c }, true, tr("먹이 옮기기", "Move food"));
  };

  return (
    <div ref={root}>
      <canvas ref={canvas} onPointerDown={tap} style={{ width: W, height: H, display: "block", borderRadius: 10, cursor: interactive ? "pointer" : undefined }} aria-label={tr("점균류 미로 (칸을 누르면 먹이를 옮긴다)", "Slime mould maze (tap a cell to move the food)")} />
      <Readout>
        {tr("남은 관 ", "Tubes left ")}
        <Num color={K.gold}>{info.alive}</Num>
        {tr(" · 관 길이 ", " · tube length ")}
        <Num color={K.gold}>{info.len.toFixed(1)}</Num>
        {tr(" · 최단 길 ", " · shortest route ")}
        <Num>{path.length - 1}</Num>
      </Readout>
      <Controls>
        <PlayBtn on={st.play} disabled={!interactive} onClick={() => set({ play: !st.play }, true, st.play ? tr("멈추기", "Pause") : tr("재생", "Play"))} />
        <ResetBtn disabled={!interactive} onClick={() => set({ seed: st.seed + 1, goal: null }, true, tr("새 미로", "New maze"))} label={tr("새 미로", "New maze")} />
        <TogglePill on={st.showPath} onClick={() => set({ showPath: !st.showPath }, true, tr("최단 경로 보기", "Show shortest path"))}>
          {tr("최단 경로", "Shortest path")}
        </TogglePill>
      </Controls>
      <Note>
        {tr(
          "황색망사점균은 뇌가 없다. 그런데 미로를 가득 채운 점균의 두 곳에 먹이를 두면, 막다른 길의 관은 사라지고 먹이를 잇는 가장 짧은 관만 남는다 (Nakagaki 2000, Nature). 원형질이 많이 흐르는 관은 굵어지고 덜 흐르는 관은 가늘어진다는 규칙 하나로 설명된다 (Tero 2007). 칸을 누르면 두 번째 먹이를 옮긴다.",
          "Physarum has no brain. Yet if it fills a maze and you put food at two spots, the tubes in dead ends vanish and only the shortest tube linking the food survives (Nakagaki 2000, Nature). One rule explains it: tubes that carry more flow thicken, the rest thin out (Tero 2007). Tap a cell to move the second food source.",
        )}
      </Note>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement, type ReactNode, type WheelEvent as RWheelEvent } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import type { PolymerId } from "./chains";
import { cof } from "./frameworks";
import { diffraction, penrose, PHI, vertices } from "./penrose";
import { colorOf } from "./Scene3D";

/** 2D 그림들 — 고분자 반복 단위 · 펜로즈 타일링(+회절) · COF 층. 선명한 SVG, 끌어서 옮기고 휠·단추로 확대 */

export const SERIF = "KaTeX_Main, 'Times New Roman', serif";
const INK = theme.color.ink;

/** "CH2" → C H₂ (숫자는 아래첨자) */
function Label({ x, y, t, size, color = INK, anchor = "middle" }: { x: number; y: number; t: string; size: number; color?: string; anchor?: "middle" | "start" | "end" }) {
  const parts = t.match(/[^\d]+|\d+/g) ?? [t];
  return (
    <text x={x} y={y + size * 0.34} textAnchor={anchor} fontSize={size} fontFamily={SERIF} fill={color}>
      {parts.map((p, i) =>
        /^\d+$/.test(p) ? (
          <tspan key={i} fontSize={size * 0.68} dy={size * 0.26}>
            {p}
          </tspan>
        ) : (
          <tspan key={i} dy={i > 0 && /^\d+$/.test(parts[i - 1]!) ? -size * 0.26 : 0}>
            {p}
          </tspan>
        ),
      )}
    </text>
  );
}

// ─────────────────────────────────────────── 고분자 반복 단위 (교과서 구조식)

interface N2 {
  x: number;
  y: number;
  /** 글자 ("" = 골격 꼭짓점, 결합만 만난다) */
  t: string;
}
interface Lay {
  n: N2[];
  b: Array<[number, number, number]>;
  /** 괄호 x 위치와 높이 */
  br: [number, number, number, number];
  rings?: Array<{ c: [number, number]; r: number; rot: number }>;
}

const H2 = (x: number, top: string, bot: string): N2[] => [
  { x, y: 0, t: "C" },
  { x, y: -1, t: top },
  { x, y: 1, t: bot },
];

function layout(id: PolymerId): Lay {
  const vinyl = (a: [string, string], b: [string, string]): Lay => ({
    n: [{ x: -1.15, y: 0, t: "" }, ...H2(0, a[0], a[1]), ...H2(1.25, b[0], b[1]), { x: 2.4, y: 0, t: "" }],
    b: [[0, 1, 1], [1, 2, 1], [1, 3, 1], [1, 4, 1], [4, 5, 1], [4, 6, 1], [4, 7, 1]],
    br: [-0.6, 1.85, -1.45, 1.45],
  });
  switch (id) {
    case "pe":
      return vinyl(["H", "H"], ["H", "H"]);
    case "pvc":
      return vinyl(["H", "H"], ["Cl", "H"]);
    case "ptfe":
      return vinyl(["F", "F"], ["F", "F"]);
    case "pvdf":
      return vinyl(["H", "H"], ["F", "F"]);
    case "ps": {
      const L = vinyl(["H", "H"], ["H", ""]);
      // C2 아래로 벤젠 고리 (위 꼭짓점이 붙는다)
      L.n[6] = { x: 1.25, y: 1, t: "" };
      L.rings = [{ c: [1.25, 1.85], r: 0.85, rot: 90 }];
      L.br = [-0.6, 1.85, -1.45, 2.9];
      return L;
    }
    case "nylon66":
      return {
        n: [
          { x: -1, y: 0, t: "" },
          { x: 0, y: 0, t: "N" },
          { x: 0, y: -1, t: "H" },
          { x: 1.55, y: 0, t: "(CH2)6" },
          { x: 3.1, y: 0, t: "N" },
          { x: 3.1, y: -1, t: "H" },
          { x: 4.2, y: 0, t: "C" },
          { x: 4.2, y: -1.05, t: "O" },
          { x: 5.75, y: 0, t: "(CH2)4" },
          { x: 7.3, y: 0, t: "C" },
          { x: 7.3, y: -1.05, t: "O" },
          { x: 8.3, y: 0, t: "" },
        ],
        b: [[0, 1, 1], [1, 2, 1], [1, 3, 1], [3, 4, 1], [4, 5, 1], [4, 6, 1], [6, 7, 2], [6, 8, 1], [8, 9, 1], [9, 10, 2], [9, 11, 1]],
        br: [-0.5, 7.8, -1.5, 0.6],
      };
    case "pet":
      return {
        n: [
          { x: -1, y: 0, t: "" },
          { x: 0, y: 0, t: "O" },
          { x: 1.1, y: 0, t: "C" },
          { x: 1.1, y: -1.05, t: "O" },
          { x: 2.15, y: 0, t: "" },
          { x: 3.85, y: 0, t: "" },
          { x: 4.9, y: 0, t: "C" },
          { x: 4.9, y: -1.05, t: "O" },
          { x: 6.0, y: 0, t: "O" },
          { x: 7.15, y: 0, t: "CH2" },
          { x: 8.45, y: 0, t: "CH2" },
          { x: 9.5, y: 0, t: "" },
        ],
        b: [[0, 1, 1], [1, 2, 1], [2, 3, 2], [2, 4, 1], [5, 6, 1], [6, 7, 2], [6, 8, 1], [8, 9, 1], [9, 10, 1], [10, 11, 1]],
        br: [-0.5, 9.05, -1.5, 1.05],
        rings: [{ c: [3.0, 0], r: 0.85, rot: 0 }],
      };
  }
}

export function Formula2D({ id, width }: { id: PolymerId; width: number }): ReactElement {
  const L = layout(id);
  const xs = L.n.map((n) => n.x);
  const minX = Math.min(...xs, L.br[0]) - 0.5;
  const maxX = Math.max(...xs, L.br[1]) + 0.9;
  const minY = L.br[2] - 0.3;
  const maxY = L.br[3] + 0.3;
  const u = Math.max(22, Math.min(40, (width - 24) / (maxX - minX)));
  const W = (maxX - minX) * u;
  const H = (maxY - minY) * u;
  const X = (x: number) => (x - minX) * u;
  const Y = (y: number) => (y - minY) * u;
  const fs = Math.round(u * 0.5);
  // 글자가 있는 끝은 결합을 짧게 (글자와 안 닿게)
  const trim = (n: N2) => (n.t ? (n.t.length > 2 ? 0.75 : 0.3) : 0);
  const bondEls = L.b.map(([a, b, o], i) => {
    const A = L.n[a]!;
    const B = L.n[b]!;
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const len = Math.hypot(dx, dy);
    const ux = dx / len;
    const uy = dy / len;
    const ta = Math.min(trim(A) * (Math.abs(ux) > 0.5 ? 1 : 0.6), len / 2 - 0.1);
    const tb = Math.min(trim(B) * (Math.abs(ux) > 0.5 ? 1 : 0.6), len / 2 - 0.1);
    const x1 = A.x + ux * ta;
    const y1 = A.y + uy * ta;
    const x2 = B.x - ux * tb;
    const y2 = B.y - uy * tb;
    const off = o === 2 ? [-0.07, 0.07] : [0];
    return off.map((d, k) => <line key={`${i}-${k}`} x1={X(x1 - uy * d)} y1={Y(y1 + ux * d)} x2={X(x2 - uy * d)} y2={Y(y2 + ux * d)} stroke={INK} strokeWidth={1.4} strokeLinecap="round" />);
  });
  const ringEls = (L.rings ?? []).map((r, i) => {
    const v = Array.from({ length: 6 }, (_, k) => {
      const a = ((r.rot + 180 + k * 60) * Math.PI) / 180;
      return [r.c[0] + r.r * Math.cos(a), r.c[1] + r.r * Math.sin(a)] as const;
    });
    // 첫 꼭짓점 쪽(붙는 자리)에서 시작해 이중결합을 안쪽 선으로 (케쿨레)
    return (
      <g key={`r${i}`}>
        <polygon points={v.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")} fill="none" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
        {[1, 3, 5].map((k) => {
          const p = v[k]!;
          const q = v[(k + 1) % 6]!;
          const s = 0.2;
          const mx = (p[0] + q[0]) / 2;
          const my = (p[1] + q[1]) / 2;
          const ix = (r.c[0] - mx) * s;
          const iy = (r.c[1] - my) * s;
          const t = 0.16;
          return <line key={k} x1={X(p[0] + ix + (q[0] - p[0]) * t)} y1={Y(p[1] + iy + (q[1] - p[1]) * t)} x2={X(q[0] + ix - (q[0] - p[0]) * t)} y2={Y(q[1] + iy - (q[1] - p[1]) * t)} stroke={INK} strokeWidth={1.4} strokeLinecap="round" />;
        })}
      </g>
    );
  });
  const [bl, br, bt, bb] = L.br;
  const bracket = (x: number, dir: 1 | -1) => <path d={`M ${X(x) + dir * 6} ${Y(bt)} L ${X(x)} ${Y(bt)} L ${X(x)} ${Y(bb)} L ${X(x) + dir * 6} ${Y(bb)}`} fill="none" stroke={INK} strokeWidth={1.4} />;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: "block", overflow: "visible" }} role="img" aria-label={tr("반복 단위 구조식", "Repeat-unit structure")}>
      {bondEls}
      {ringEls}
      {L.n.map((n, i) => (n.t ? <Label key={i} x={X(n.x)} y={Y(n.y)} t={n.t} size={fs} color={["F", "Cl", "O", "N"].includes(n.t) ? shadeText(n.t) : INK} /> : null))}
      {bracket(bl, 1)}
      {bracket(br, -1)}
      <text x={X(br) + 4} y={Y(bb) + 2} fontSize={fs * 0.9} fontStyle="italic" fontFamily={SERIF} fill={INK}>
        n
      </text>
    </svg>
  );
}

/** 구조식 글자 색: 원소 색을 글씨에 맞게 어둡게 (F 초록, Cl 초록, O 빨강, N 파랑) */
function shadeText(el: string): string {
  return { F: "#3E8A1E", Cl: "#1E7A3A", O: "#C0322D", N: "#2448A8" }[el] ?? colorOf(el);
}

// ─────────────────────────────────────────── 끌기·확대 틀

export interface Pan {
  zoom: number;
  x: number;
  y: number;
}

/** 내용(월드 좌표, 가운데 0,0)을 W×H에 맞춰 그리고, 끌면 옮기고 휠로 확대 */
export function PanZoom({ W, H, world, pan, onPan, interactive, children, label }: { W: number; H: number; world: number; pan: Pan; onPan: (p: Pan, done: boolean) => void; interactive: boolean; children: (scale: number) => ReactNode; label: string }): ReactElement {
  const [live, setLive] = useState<Pan | null>(null);
  const p = live ?? pan;
  const drag = useRef<{ x: number; y: number; start: Pan } | null>(null);
  const base = (Math.min(W, H) * 0.92) / (2 * world);
  const s = base * p.zoom;
  const ref = useRef<SVGSVGElement>(null);
  const wheelEnd = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (wheelEnd.current) clearTimeout(wheelEnd.current);
  }, []);
  const set = (q: Pan, done: boolean) => {
    const c = { zoom: Math.max(0.6, Math.min(12, q.zoom)), x: q.x, y: q.y };
    if (done) {
      setLive(null);
      onPan(c, true);
    } else setLive(c);
  };
  return (
    <svg
      ref={ref}
      width={W}
      height={H}
      role="img"
      aria-label={label}
      style={{ display: "block", touchAction: "none", pointerEvents: interactive ? "auto" : "none", cursor: interactive ? "grab" : undefined }}
      onPointerDown={(e: RPointerEvent<SVGSVGElement>) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* 무시 */
        }
        drag.current = { x: e.clientX, y: e.clientY, start: p };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        set({ ...d.start, x: d.start.x + (e.clientX - d.x) / s, y: d.start.y + (e.clientY - d.y) / s }, false);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) set({ ...d.start, x: d.start.x + (e.clientX - d.x) / s, y: d.start.y + (e.clientY - d.y) / s }, true);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setLive(null);
      }}
      onWheel={(e: RWheelEvent<SVGSVGElement>) => {
        if (!interactive) return;
        const k = Math.exp(-e.deltaY * 0.0015);
        set({ ...p, zoom: p.zoom * k }, false);
        if (wheelEnd.current) clearTimeout(wheelEnd.current);
        const next = { ...p, zoom: p.zoom * k };
        wheelEnd.current = setTimeout(() => set(next, true), 250);
      }}
      onDoubleClick={() => set({ zoom: 1, x: 0, y: 0 }, true)}
    >
      <rect width={W} height={H} fill="transparent" />
      <g transform={`translate(${W / 2 + p.x * s} ${H / 2 + p.y * s}) scale(${s})`}>{children(s)}</g>
    </svg>
  );
}

// ─────────────────────────────────────────── 펜로즈

export function usePenrose(gen: number) {
  return useMemo(() => {
    const { tris, rhombs } = penrose(gen, 1);
    const thick = rhombs.filter((r) => r.thick).length;
    const thinTri = tris.filter((t) => t.color === 0).length;
    const thickTri = tris.length - thinTri;
    return { rhombs, thick, thin: rhombs.length - thick, thickTri, thinTri };
  }, [gen]);
}

export function PenroseTiles({ gen, sym, s }: { gen: number; sym: boolean; s: number }): ReactElement {
  const { rhombs } = usePenrose(gen);
  const lw = 1 / s; // 화면에서 1 px
  const path = (thick: boolean) =>
    rhombs
      .filter((r) => r.thick === thick)
      .map((r) => `M${r.pts.map((p) => `${p[0].toFixed(5)},${(-p[1]).toFixed(5)}`).join("L")}Z`)
      .join("");
  const both = rhombs.map((r) => `M${r.pts.map((p) => `${p[0].toFixed(5)},${(-p[1]).toFixed(5)}`).join("L")}Z`).join("");
  return (
    <g>
      <path d={path(true)} fill="#DCE6FA" />
      <path d={path(false)} fill="#FBE2D3" />
      <path d={both} fill="none" stroke={INK} strokeWidth={lw * 0.9} strokeLinejoin="round" strokeOpacity={0.85} />
      {sym && (
        // 5회 대칭: 거울선 5개 (36°마다 한 번씩 번갈아 꼭짓점·변을 지난다) — 72° 돌려도 똑같다
        <g stroke="#E2733F" strokeWidth={lw * 1.4} strokeDasharray={`${6 * lw} ${4 * lw}`} strokeOpacity={0.9}>
          {[0, 1, 2, 3, 4].map((k) => {
            const a = (k * Math.PI) / 5 + Math.PI / 2;
            return <line key={k} x1={-1.05 * Math.cos(a)} y1={-1.05 * Math.sin(a)} x2={1.05 * Math.cos(a)} y2={1.05 * Math.sin(a)} />;
          })}
        </g>
      )}
      <circle cx={0} cy={0} r={lw * 3} fill="#E2733F" />
    </g>
  );
}

/** 회절 무늬 — 어두운 건판에 밝은 점 (Shechtman의 사진처럼) */
export function Diffraction({ gen, size }: { gen: number; size: number }): ReactElement {
  const cv = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    setBusy(true);
    const t = setTimeout(() => {
      const g = Math.min(5, Math.max(3, gen));
      const { rhombs } = penrose(g, 1);
      const pts = vertices(rhombs);
      const N = 121;
      const I = diffraction(pts, 1 / PHI ** g, N, 1.5);
      const c = cv.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      c.width = N;
      c.height = N;
      const img = ctx.createImageData(N, N);
      for (let i = 0; i < N * N; i++) {
        const v = Math.max(0, (I[i]! - 0.18) / 0.82) ** 2.2;
        // 남색 바탕 → 흰 점 (살짝 푸른 빛)
        img.data[i * 4] = 14 + v * 241;
        img.data[i * 4 + 1] = 18 + v * 237;
        img.data[i * 4 + 2] = 30 + v * 225;
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      setBusy(false);
    }, 30);
    return () => clearTimeout(t);
  }, [gen]);
  return (
    <div style={{ position: "relative", width: size, height: size, borderRadius: 12, overflow: "hidden", background: "#0E121E", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)" }}>
      <canvas ref={cv} style={{ width: size, height: size, imageRendering: "auto", display: "block", filter: "blur(0.3px)" }} aria-label={tr("회절 무늬", "Diffraction pattern")} />
      <span style={{ position: "absolute", left: 10, top: 8, fontSize: 11.5, color: "rgba(255,255,255,0.72)", letterSpacing: 0.2 }}>{busy ? tr("계산 중…", "Computing…") : tr("회절 무늬 · 10회 대칭", "Diffraction · 10-fold")}</span>
    </div>
  );
}

// ─────────────────────────────────────────── COF 층 (2D 골격식)

export function useCof(k: "cof1" | "cof5") {
  return useMemo(() => cof(k, 2.7, 1), [k]);
}

export function CofSheet({ k, s }: { k: "cof1" | "cof5"; s: number }): ReactElement {
  const f = useCof(k);
  const lw = 1 / s;
  const lines: string[] = [];
  const dbl: string[] = [];
  for (const [a, b, o] of f.bonds) {
    const A = f.atoms[a]!;
    const B = f.atoms[b]!;
    if (A.el === "H" || B.el === "H") continue;
    const trimA = A.el === "C" ? 0 : 0.42;
    const trimB = B.el === "C" ? 0 : 0.42;
    const dx = B.p[0] - A.p[0];
    const dy = B.p[1] - A.p[1];
    const L = Math.hypot(dx, dy);
    const ux = dx / L;
    const uy = dy / L;
    const x1 = A.p[0] + ux * trimA;
    const y1 = -(A.p[1] + uy * trimA);
    const x2 = B.p[0] - ux * trimB;
    const y2 = -(B.p[1] - uy * trimB);
    lines.push(`M${x1.toFixed(3)},${y1.toFixed(3)}L${x2.toFixed(3)},${y2.toFixed(3)}`);
    if (o === 2) {
      // 두 번째 선은 고리 안쪽으로: 법선 양쪽 중 원자가 더 많이 모인 쪽
      const mx = (A.p[0] + B.p[0]) / 2;
      const my = (A.p[1] + B.p[1]) / 2;
      const side = (sg: number) => f.atoms.filter((q) => q.el !== "H" && Math.hypot(q.p[0] - (mx - uy * sg * 1.2), q.p[1] - (my + ux * sg * 1.2)) < 1.6).length;
      const sg = side(1) >= side(-1) ? 1 : -1;
      const ox = -uy * sg * 0.24;
      const oy = ux * sg * 0.24;
      const ax = A.p[0] + ux * 0.22 + ox;
      const ay = A.p[1] + uy * 0.22 + oy;
      const bx = B.p[0] - ux * 0.22 + ox;
      const by = B.p[1] - uy * 0.22 + oy;
      dbl.push(`M${ax.toFixed(3)},${(-ay).toFixed(3)}L${bx.toFixed(3)},${(-by).toFixed(3)}`);
    }
  }
  const pore = f.pore!;
  return (
    <g>
      <circle cx={0} cy={0} r={pore.r} fill="#FFF6D6" stroke="#E0A526" strokeOpacity={0.6} strokeWidth={lw} strokeDasharray={`${4 * lw} ${3 * lw}`} />
      <path d={lines.join("")} stroke={INK} strokeWidth={lw * 1.3} strokeLinecap="round" fill="none" />
      <path d={dbl.join("")} stroke={INK} strokeWidth={lw * 1.1} strokeLinecap="round" fill="none" />
      {f.atoms.map((a, i) =>
        a.el === "B" || a.el === "O" ? (
          <text key={i} x={a.p[0]} y={-a.p[1] + 0.36} textAnchor="middle" fontSize={1.0} fontFamily={SERIF} fill={a.el === "O" ? "#C0322D" : "#B0605C"} fontWeight={a.el === "B" ? 600 : 400}>
            {a.el}
          </text>
        ) : null,
      )}
      <text x={0} y={0.4} textAnchor="middle" fontSize={k === "cof5" ? 2.2 : 1.1} fontStyle="italic" fontFamily={SERIF} fill="#B07A10">
        {k === "cof5" ? "27 Å" : tr("기공", "pore")}
      </text>
    </g>
  );
}

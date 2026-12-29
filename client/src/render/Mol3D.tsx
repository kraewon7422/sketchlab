import { useMemo, type ReactElement } from "react";
import type { EMol } from "../chem/editor";
import { embed3d } from "../chem/embed3d";
import { tr } from "../i18n";
import type { ObjectItem } from "../ink/types";
import { Turn } from "./figureKit";
import { theme } from "./theme";
import { useTurntable } from "./useTurntable";

/**
 * 분자 3D 공-막대 모형 — 선택 막대 [3D]. 끌어서 돌리고, 놓으면 관성, 두 번 톡 = 처음 각도.
 * 원자 색은 교과서 CPK (탄소 회색 · 수소 흰색 · 산소 빨강 · 질소 파랑 …), 이중·삼중 결합은 막대 2·3개.
 * 앞에 있는 것을 나중에 그린다 (깊이 순서). 공에는 빛 반사 하이라이트.
 */
const DEG = Math.PI / 180;
const CPK: Record<string, string> = {
  H: "#F4F5F7", C: "#3B3F46", N: "#2F5BD3", O: "#E0413B", F: "#7CC34F", Cl: "#2FA84F", Br: "#9A4A2A", I: "#7B3FA0",
  S: "#E8C23A", P: "#EE8A1C", B: "#E8A3A0", Si: "#C8A878", Na: "#8C6BD8", K: "#8C6BD8", Mg: "#5FAE5F", Ca: "#5FAE5F",
  Fe: "#D06A2E", Cu: "#C77C3A", Zn: "#7E8DAA", Pt: "#B8BCC4", Co: "#6C7FD0", Ni: "#58A35C", Al: "#B9A6A6", Li: "#B07DE0",
};
/** 공 반지름 (Å, 반데르발스 반지름의 약 1/4 — 막대가 보이게) */
const BALL: Record<string, number> = { H: 0.24, C: 0.36, N: 0.35, O: 0.34, F: 0.32, Cl: 0.42, Br: 0.46, I: 0.52, S: 0.44, P: 0.44 };

export function Mol3D({ item, molblock, view: irView, interactive, width }: { item: ObjectItem; molblock: EMol; view: { yaw: number; pitch: number } | undefined; interactive: boolean; width: number }): ReactElement {
  const mol = useMemo(() => embed3d(molblock), [molblock]);
  const { view, handlers } = useTurntable(item, irView, { yaw: 25 * DEG, pitch: 18 * DEG });
  const W = Math.max(240, width);
  // 크기: 가장 먼 원자가 상자에 들어오게
  const R = useMemo(() => Math.max(1.2, ...mol.atoms.map((a) => Math.hypot(a.x, a.y, a.z) + (BALL[a.el] ?? 0.45))), [mol]);
  const H = Math.round(W * 0.78);
  const s = (Math.min(W, H) * 0.46) / R;

  const scene = useMemo(() => {
    const cy = Math.cos(view.yaw);
    const sy = Math.sin(view.yaw);
    const cp = Math.cos(view.pitch);
    const sp = Math.sin(view.pitch);
    // 2D 그림과 같은 방향에서 시작 (y는 아래로) → yaw(세로축) → pitch(가로축)
    const P = mol.atoms.map((a) => {
      const x1 = a.x * cy + a.z * sy;
      const z1 = -a.x * sy + a.z * cy;
      const y2 = -a.y * cp - z1 * sp;
      const z2 = -a.y * sp + z1 * cp;
      // 약한 원근 (앞이 조금 크다)
      const k = 1 + (z2 / (R * 6));
      return { x: W / 2 + x1 * s * k, y: H / 2 - y2 * s * k, z: z2, k };
    });
    type Piece = { z: number; el: ReactElement };
    const pieces: Piece[] = [];
    mol.bonds.forEach((b, i) => {
      const A = P[b.a];
      const B = P[b.b];
      if (!A || !B) return;
      const ea = mol.atoms[b.a]!.el;
      const eb = mol.atoms[b.b]!.el;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L;
      const ny = dx / L;
      const w = Math.max(2, s * 0.11 * ((A.k + B.k) / 2));
      const gap = b.order > 1 ? w * 1.25 : 0;
      const offs = b.order === 3 ? [-gap, 0, gap] : b.order === 2 ? [-gap / 2, gap / 2] : [0];
      // 반은 a 색, 반은 b 색 (교과서 모형처럼)
      const mx = (A.x + B.x) / 2;
      const my = (A.y + B.y) / 2;
      const bw = b.order > 1 ? w * 0.7 : w;
      pieces.push({
        z: (A.z + B.z) / 2 - 0.01,
        el: (
          <g key={`b${i}`} strokeLinecap="round">
            {offs.map((o, k) => (
              <g key={k}>
                <line x1={A.x + nx * o} y1={A.y + ny * o} x2={mx + nx * o} y2={my + ny * o} stroke={shade(CPK[ea] ?? "#9AA3B2", -0.15)} strokeWidth={bw} />
                <line x1={mx + nx * o} y1={my + ny * o} x2={B.x + nx * o} y2={B.y + ny * o} stroke={shade(CPK[eb] ?? "#9AA3B2", -0.15)} strokeWidth={bw} />
              </g>
            ))}
          </g>
        ),
      });
    });
    mol.atoms.forEach((a, i) => {
      const p = P[i]!;
      const r = (BALL[a.el] ?? 0.45) * s * p.k;
      pieces.push({
        z: p.z,
        el: <circle key={`a${i}`} cx={p.x} cy={p.y} r={r} fill={`url(#m3-${a.el})`} stroke={a.el === "H" ? "#C9CED6" : "rgba(26,26,26,0.35)"} strokeWidth={0.8} />,
      });
    });
    pieces.sort((p, q) => p.z - q.z);
    return pieces.map((p) => p.el);
  }, [mol, view, W, H, s, R]);

  const els = useMemo(() => [...new Set(mol.atoms.map((a) => a.el))], [mol]);
  return (
    <div style={{ display: "grid", justifyItems: "center" }}>
      <Turn handlers={handlers} interactive={interactive} W={W} H={H}>
        <defs>
          {els.map((e) => (
            <radialGradient key={e} id={`m3-${e}`} cx="35%" cy="32%" r="70%">
              <stop offset="0%" stopColor={shade(CPK[e] ?? "#9AA3B2", 0.55)} />
              <stop offset="45%" stopColor={CPK[e] ?? "#9AA3B2"} />
              <stop offset="100%" stopColor={shade(CPK[e] ?? "#9AA3B2", -0.35)} />
            </radialGradient>
          ))}
        </defs>
        {scene}
      </Turn>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "2px 10px", fontSize: 12, color: theme.color.asymptote }}>
        {els.map((e) => (
          <span key={e} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: "50%", background: CPK[e] ?? "#9AA3B2", boxShadow: "inset 0 0 0 1px rgba(26,26,26,0.25)" }} />
            {e}
          </span>
        ))}
        <span>· {tr("끌어서 돌리기 · 근사 모형", "Drag to rotate · approximate model")}</span>
      </div>
    </div>
  );
}

/** 색을 밝게(+)·어둡게(−) */
function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t)));
  return `rgb(${ch.join(",")})`;
}

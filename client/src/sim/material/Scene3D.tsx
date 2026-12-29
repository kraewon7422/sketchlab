import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactElement } from "react";
import { theme } from "../../render/theme";
import type { V3 } from "./lattice";

/**
 * 재료 3D 그림 — SVG, 깊이 순서로 겹쳐 그린다 (Mol3D와 같은 CPK 색·빛 반사 공·약한 원근).
 * 원자·결합·상자 모서리·다면체 면·밀러 면·기공 구·화살표를 한 목록에 넣고 깊이로 정렬한다.
 * 회전은 useOrbit: 끄는 동안은 이 그림만 다시 그리고, 멈추면 한 번 기록 (Undo 1단계).
 */

export const CPK: Record<string, string> = {
  H: "#F4F5F7", C: "#3B3F46", N: "#2F5BD3", O: "#E0413B", F: "#7CC34F", Cl: "#2FA84F", Br: "#9A4A2A", I: "#7B3FA0",
  S: "#E8C23A", P: "#EE8A1C", B: "#E8A3A0", Si: "#C8A878", Na: "#8C6BD8", K: "#8C6BD8", Mg: "#5FAE5F", Ca: "#5FAE5F",
  Fe: "#D06A2E", Cu: "#C77C3A", Zn: "#7E8DAA", Pt: "#B8BCC4", Co: "#6C7FD0", Ni: "#58A35C", Al: "#B9A6A6", Li: "#B07DE0",
  // Mol3D에 없는 원소 — 같은 채도·밝기로 맞췄다
  Cs: "#6A4FB0", Ba: "#2E9C78", Ti: "#A3ADBA", Zr: "#4FA9A4", Pb: "#5E6470", Mn: "#9C7AC7",
};
export const colorOf = (el: string) => CPK[el] ?? "#9AA3B2";

/** 색을 밝게(+)·어둡게(−) */
export function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t)));
  return `rgb(${ch.join(",")})`;
}

export interface View3 {
  yaw: number;
  pitch: number;
}

export interface SAtom {
  el: string;
  alt?: string;
  p: V3;
  /** 그릴 반지름 (Å) */
  r: number;
}
export interface Scene {
  atoms: SAtom[];
  bonds: Array<[number, number, number]>;
  /** 굵은 선(상자), 얇은 선(안쪽 세포), 점선(이웃) */
  lines: Array<{ a: V3; b: V3; kind: "box" | "inner" | "nn" | "axis" }>;
  faces: Array<{ pts: V3[]; color: string; alpha: number; edge?: boolean }>;
  planes: V3[][];
  spheres: Array<{ c: V3; r: number }>;
  arrows: Array<{ a: V3; b: V3; color: string; label?: string; width?: number; tail?: boolean }>;
  glyphs: Array<{ p: V3; text: string; color: string }>;
  /** 결합 막대 굵기 (Å) */
  stick: number;
  /** 축 표시 (a, b, c 방향) */
  axes?: [V3, V3, V3];
}

export interface Projector {
  pt: (p: V3) => { x: number; y: number; z: number; k: number };
  s: number;
}

/** 돌리기·관성·두 번 톡 = 처음 시점 */
export function useOrbit(saved: View3, def: View3, onCommit: (v: View3) => void, onTap: (x: number, y: number) => void) {
  const [view, setView] = useState<View3>(saved);
  const viewRef = useRef(view);
  viewRef.current = view;
  const anim = useRef<number | null>(null);
  const drag = useRef<{ x: number; y: number; t: number; wy: number; wp: number; sx: number; sy: number; t0: number } | null>(null);
  // 바깥(Undo·다른 항목)에서 바뀌면 따라간다
  const sy = saved.yaw;
  const sp = saved.pitch;
  useEffect(() => setView({ yaw: sy, pitch: sp }), [sy, sp]);
  const stop = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };
  useEffect(() => stop, []);
  const clampP = (p: number) => Math.max(-1.48, Math.min(1.48, p));
  const commitSoon = () => requestAnimationFrame(() => onCommit({ ...viewRef.current }));
  const animateTo = (to: View3) => {
    stop();
    const from = viewRef.current;
    let dy = (to.yaw - from.yaw) % (2 * Math.PI);
    if (dy > Math.PI) dy -= 2 * Math.PI;
    if (dy <= -Math.PI) dy += 2 * Math.PI;
    const t0 = performance.now();
    const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
    const step = (t: number) => {
      const u = Math.min(1, (t - t0) / 420);
      const e = ease(u);
      setView({ yaw: from.yaw + dy * e, pitch: from.pitch + (to.pitch - from.pitch) * e });
      if (u < 1) anim.current = requestAnimationFrame(step);
      else {
        anim.current = null;
        commitSoon();
      }
    };
    anim.current = requestAnimationFrame(step);
  };
  const handlers = {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      stop();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* 캡처 실패 — 상자 밖으로 나가면 끊기는 정도 */
      }
      const now = performance.now();
      drag.current = { x: e.clientX, y: e.clientY, t: now, wy: 0, wp: 0, sx: e.clientX, sy: e.clientY, t0: now };
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      if (!d) return;
      const now = performance.now();
      const dt = Math.max(1, now - d.t) / 1000;
      const v = viewRef.current;
      const ny = v.yaw + (e.clientX - d.x) * 0.0085;
      const np = clampP(v.pitch + (e.clientY - d.y) * 0.0085);
      const a = Math.min(1, dt / 0.05);
      d.wy = d.wy * (1 - a) + ((ny - v.yaw) / dt) * a;
      d.wp = d.wp * (1 - a) + ((np - v.pitch) / dt) * a;
      d.x = e.clientX;
      d.y = e.clientY;
      d.t = now;
      setView({ yaw: ny, pitch: np });
    },
    onPointerUp: (e: RPointerEvent<SVGSVGElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      if (Math.hypot(d.x - d.sx, d.y - d.sy) < 6 && performance.now() - d.t0 < 350) {
        const r = e.currentTarget.getBoundingClientRect();
        onTap(d.sx - r.left, d.sy - r.top);
        return;
      }
      if (performance.now() - d.t > 80) {
        commitSoon();
        return;
      }
      // 관성 (시간 기반 — 60·120 Hz에서 같은 손맛)
      let wy = d.wy;
      let wp = d.wp;
      let last = performance.now();
      const step = (t: number) => {
        const dt = Math.min(0.05, (t - last) / 1000);
        last = t;
        const v = viewRef.current;
        setView({ yaw: v.yaw + wy * dt, pitch: clampP(v.pitch + wp * dt) });
        const k = Math.exp(-4.5 * dt);
        wy *= k;
        wp *= k;
        if (Math.hypot(wy, wp) < 0.05) {
          anim.current = null;
          commitSoon();
          return;
        }
        anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    onPointerCancel: () => {
      drag.current = null;
    },
    onDoubleClick: () => animateTo(def),
  };
  return { view, handlers, animateTo };
}

/** 회전 + 약한 원근. 화면 위 = +z, yaw는 z축, pitch는 화면 가로축 */
export function projector(view: View3, center: V3, R: number, W: number, H: number, wide = false): Projector {
  const cy = Math.cos(view.yaw);
  const sy = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);
  // 긴 사슬(wide)은 가로 폭에 맞춘다
  const s = ((wide ? Math.min(W, H * 2) : Math.min(W, H)) * 0.48) / R;
  return {
    s,
    pt: (p: V3) => {
      const x = p[0] - center[0];
      const y = p[1] - center[1];
      const z = p[2] - center[2];
      const x1 = x * cy - y * sy;
      const y1 = x * sy + y * cy;
      const depth = -y1 * cp + z * sp;
      const up = y1 * sp + z * cp;
      const k = 1 + depth / (R * 7);
      return { x: W / 2 + x1 * s * k, y: H / 2 - up * s * k, z: depth, k };
    },
  };
}

/** 가장 앞의 원자 중 (x, y)를 덮는 것 */
export function pickAtom(scene: Scene, P: Projector, x: number, y: number): number {
  let best = -1;
  let bz = -Infinity;
  scene.atoms.forEach((a, i) => {
    const q = P.pt(a.p);
    const r = Math.max(7, a.r * P.s * q.k);
    if (Math.hypot(q.x - x, q.y - y) <= r && q.z > bz) {
      bz = q.z;
      best = i;
    }
  });
  return best;
}

export function Scene3DView({ scene, P, H, sel, uid, axesView }: { scene: Scene; P: Projector; H: number; sel: number; uid: string; axesView: View3 }): ReactElement {
  const els = useMemo(() => [...new Set(scene.atoms.flatMap((a) => (a.alt ? [a.el, a.alt] : [a.el])))], [scene.atoms]);
  const pieces = useMemo(() => {
    type Piece = { z: number; el: ReactElement };
    const out: Piece[] = [];
    const Q = scene.atoms.map((a) => P.pt(a.p));
    // 다면체 면
    scene.faces.forEach((f, i) => {
      const q = f.pts.map((p) => P.pt(p));
      const z = q.reduce((s, v) => s + v.z, 0) / q.length;
      out.push({
        z: z - 0.02,
        el: <polygon key={`f${i}`} points={q.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(" ")} fill={f.color} fillOpacity={f.alpha} stroke={f.edge === false ? "none" : shade(f.color.startsWith("#") ? f.color : "#9AA3B2", -0.35)} strokeOpacity={0.55} strokeWidth={0.8} strokeLinejoin="round" />,
      });
    });
    // 밀러 면
    scene.planes.forEach((pl, i) => {
      const q = pl.map((p) => P.pt(p));
      const z = q.reduce((s, v) => s + v.z, 0) / q.length;
      out.push({ z: 5e5 + i, el: <polygon key={`plo${i}`} points={q.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(" ")} fill="none" stroke={theme.color.accent} strokeOpacity={0.55} strokeWidth={1} strokeDasharray="5 4" strokeLinejoin="round" /> });
      out.push({ z, el: <polygon key={`pl${i}`} points={q.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(" ")} fill={theme.color.accent} fillOpacity={0.17} stroke={theme.color.accent} strokeOpacity={0.75} strokeWidth={1.1} strokeLinejoin="round" /> });
    });
    // 기공 구
    scene.spheres.forEach((sp, i) => {
      const q = P.pt(sp.c);
      out.push({ z: q.z, el: <circle key={`sp${i}`} cx={q.x} cy={q.y} r={sp.r * P.s * q.k} fill={`url(#${uid}-pore)`} stroke="#E0A526" strokeOpacity={0.45} strokeWidth={1} /> });
    });
    // 선
    scene.lines.forEach((l, i) => {
      const a = P.pt(l.a);
      const b = P.pt(l.b);
      const style =
        l.kind === "box"
          ? { stroke: theme.color.ink, strokeOpacity: 0.62, strokeWidth: 1.1 }
          : l.kind === "inner"
            ? { stroke: theme.color.ink, strokeOpacity: 0.22, strokeWidth: 0.8, strokeDasharray: "3 3" }
            : { stroke: "#E2733F", strokeOpacity: 0.95, strokeWidth: 1.4, strokeDasharray: "4 3" };
      out.push({ z: (a.z + b.z) / 2 - (l.kind === "nn" ? -0.5 : 0.05), el: <line key={`l${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeLinecap="round" {...style} /> });
    });
    // 결합 — 반은 a 색, 반은 b 색
    scene.bonds.forEach(([ia, ib, order], i) => {
      const A = Q[ia];
      const B = Q[ib];
      if (!A || !B) return;
      const ea = scene.atoms[ia]!.el;
      const eb = scene.atoms[ib]!.el;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L;
      const ny = dx / L;
      const w = Math.max(1.4, scene.stick * P.s * ((A.k + B.k) / 2));
      const gap = order > 1 ? w * 1.15 : 0;
      const offs = order >= 3 ? [-gap, 0, gap] : order === 2 ? [-gap / 2, gap / 2] : [0];
      const bw = order > 1 ? w * 0.62 : w;
      const mx = (A.x + B.x) / 2;
      const my = (A.y + B.y) / 2;
      out.push({
        z: (A.z + B.z) / 2 - 0.01,
        el: (
          <g key={`b${i}`} strokeLinecap="round">
            {offs.map((o, k) => (
              <g key={k}>
                <line x1={A.x + nx * o} y1={A.y + ny * o} x2={mx + nx * o} y2={my + ny * o} stroke={shade(colorOf(ea), -0.12)} strokeWidth={bw} />
                <line x1={mx + nx * o} y1={my + ny * o} x2={B.x + nx * o} y2={B.y + ny * o} stroke={shade(colorOf(eb), -0.12)} strokeWidth={bw} />
              </g>
            ))}
          </g>
        ),
      });
    });
    // 원자
    scene.atoms.forEach((a, i) => {
      const q = Q[i]!;
      const r = Math.max(1.5, a.r * P.s * q.k);
      const ring = a.el === "H" ? "#C9CED6" : "rgba(26,26,26,0.32)";
      out.push({
        z: q.z,
        el: (
          <g key={`a${i}`}>
            <circle cx={q.x} cy={q.y} r={r} fill={`url(#${uid}-${a.el})`} stroke={ring} strokeWidth={0.8} />
            {a.alt && <path d={`M ${q.x} ${q.y - r} A ${r} ${r} 0 0 1 ${q.x} ${q.y + r} Z`} fill={`url(#${uid}-${a.alt})`} stroke={ring} strokeWidth={0.6} />}
            {i === sel && <circle cx={q.x} cy={q.y} r={r + 3.5} fill="none" stroke="#E2733F" strokeWidth={2} />}
          </g>
        ),
      });
    });
    // 화살표·전하 표시는 맨 앞에
    scene.arrows.forEach((ar, i) => {
      const a = P.pt(ar.a);
      const b = P.pt(ar.b);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const L = Math.hypot(dx, dy);
      if (L < 2) return;
      const ux = dx / L;
      const uy = dy / L;
      const w = ar.width ?? 3;
      const hl = Math.min(14, 4 + w * 2.6);
      const hx = b.x - ux * hl;
      const hy = b.y - uy * hl;
      out.push({
        z: 1e6 + i,
        el: (
          <g key={`ar${i}`}>
            <line x1={a.x} y1={a.y} x2={hx} y2={hy} stroke={ar.color} strokeWidth={w} strokeLinecap="round" />
            <polygon points={`${b.x},${b.y} ${hx - uy * hl * 0.5},${hy + ux * hl * 0.5} ${hx + uy * hl * 0.5},${hy - ux * hl * 0.5}`} fill={ar.color} />
            {ar.label && (
              <text x={ar.tail ? a.x - ux * 8 + 6 : b.x + ux * 10 + 4} y={ar.tail ? a.y - uy * 8 + 4 : b.y + uy * 10 + 4} fontSize={13} fontStyle="italic" fontFamily="KaTeX_Main, 'Times New Roman', serif" fill={ar.color} stroke="#fff" strokeWidth={3} paintOrder="stroke">
                {ar.label}
              </text>
            )}
          </g>
        ),
      });
    });
    scene.glyphs.forEach((g, i) => {
      const q = P.pt(g.p);
      out.push({
        z: 1e6 + 100 + i,
        el: (
          <g key={`g${i}`}>
            <circle cx={q.x} cy={q.y} r={7} fill="#fff" stroke={g.color} strokeWidth={1.2} />
            <text x={q.x} y={q.y + 4} textAnchor="middle" fontSize={12} fontWeight={600} fill={g.color} fontFamily="KaTeX_Main, 'Times New Roman', serif">
              {g.text}
            </text>
          </g>
        ),
      });
    });
    out.sort((p, q) => p.z - q.z);
    return out.map((p) => p.el);
  }, [scene, P, sel, uid]);

  return (
    <>
      <defs>
        {els.map((e) => (
          <radialGradient key={e} id={`${uid}-${e}`} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor={shade(colorOf(e), 0.55)} />
            <stop offset="45%" stopColor={colorOf(e)} />
            <stop offset="100%" stopColor={shade(colorOf(e), -0.35)} />
          </radialGradient>
        ))}
        <radialGradient id={`${uid}-pore`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFF4C2" stopOpacity={0.55} />
          <stop offset="70%" stopColor="#F5C542" stopOpacity={0.28} />
          <stop offset="100%" stopColor="#E0A526" stopOpacity={0.38} />
        </radialGradient>
      </defs>
      {pieces}
      {scene.axes && <Triad axes={scene.axes} view={axesView} H={H} />}
    </>
  );
}

/** 왼쪽 아래 a·b·c 축 */
function Triad({ axes, view, H }: { axes: [V3, V3, V3]; view: View3; H: number }) {
  const P = projector(view, [0, 0, 0], 1, 2, 2);
  const o = { x: 30, y: H - 30 };
  const names = ["a", "b", "c"];
  const colors = ["#E2733F", "#059669", theme.color.accent];
  const items = axes.map((v, i) => {
    const L = Math.hypot(v[0], v[1], v[2]) || 1;
    const q = P.pt([v[0] / L, v[1] / L, v[2] / L]);
    // P는 가운데 (1,1), 반지름 1 → 화면 단위로 바꾸기
    const dx = (q.x - 1) / P.s;
    const dy = (q.y - 1) / P.s;
    return { i, dx, dy, z: q.z };
  });
  items.sort((p, q) => p.z - q.z);
  return (
    <g pointerEvents="none">
      <circle cx={o.x} cy={o.y} r={2} fill={theme.color.ink} />
      {items.map(({ i, dx, dy }) => (
        <g key={i}>
          <line x1={o.x} y1={o.y} x2={o.x + dx * 20} y2={o.y + dy * 20} stroke={colors[i]} strokeWidth={1.6} strokeLinecap="round" />
          <text x={o.x + dx * 28} y={o.y + dy * 28 + 4} textAnchor="middle" fontSize={12.5} fontStyle="italic" fontFamily="KaTeX_Main, 'Times New Roman', serif" fill={colors[i]}>
            {names[i]}
          </text>
        </g>
      ))}
    </g>
  );
}

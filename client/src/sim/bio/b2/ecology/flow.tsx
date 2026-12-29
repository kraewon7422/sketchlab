import type { ReactElement } from "react";

/**
 * 순환 그림의 흐르는 화살표 — 2차 베지어 곡선 위로 점들이 흐른다 (속도·개수 ∝ 흐름).
 * 탄소·질소 순환이 함께 쓴다.
 */
export type Pt = [number, number];

export function bez(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

export function Flow({ id, a, c, b, color, width, phase, dots, dim, dash }: { id: string; a: Pt; c: Pt; b: Pt; color: string; width: number; phase: number; dots: number; dim?: boolean; dash?: boolean }): ReactElement {
  const d = `M${a[0].toFixed(1)},${a[1].toFixed(1)} Q${c[0].toFixed(1)},${c[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`;
  const dd: ReactElement[] = [];
  if (!dim)
    for (let i = 0; i < dots; i++) {
      const t = (phase + i / dots) % 1;
      const [x, y] = bez(a, c, b, 0.04 + t * 0.88);
      dd.push(<circle key={i} cx={x} cy={y} r={Math.max(1.6, width * 0.5)} fill={color} opacity={0.85 * Math.sin(Math.PI * t) + 0.1} />);
    }
  return (
    <g opacity={dim ? 0.22 : 1}>
      <path d={d} fill="none" stroke={color} strokeOpacity={0.35} strokeWidth={width} strokeLinecap="round" strokeDasharray={dash ? "5 4" : undefined} markerEnd={`url(#${id})`} />
      {dd}
    </g>
  );
}

export function ArrowDef({ id, color }: { id: string; color: string }): ReactElement {
  return (
    <marker id={id} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto">
      <path d="M0,0 L10,5 L0,10 Z" fill={color} fillOpacity={0.7} />
    </marker>
  );
}

import type { CSSProperties, ReactNode } from "react";
import { btn, onBtn } from "../../../render/figureKit";
import { useNotes } from "../../notes";
import type { Line as FieldLine } from "../engines/b-em";
import { INK, MUTED, UI } from "../engines/b-kit";

/** 전자기 모드 하위 화면들이 함께 쓰는 작은 부품 */

export interface SubProps<S> {
  interactive: boolean;
  st: S;
  /** 상태 바꾸기 — label이 있으면 저장(Undo 1단계)까지 */
  set: (patch: Partial<S>, label?: string) => void;
}

/** 켜고 끄는 알약 단추 */
export function Toggle({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button type="button" title={title} aria-pressed={on} onClick={onClick} style={on ? onBtn : btn}>
      {children}
    </button>
  );
}

/** 그냥 단추 */
export function Btn({ onClick, children, disabled, title, style }: { onClick: () => void; children: ReactNode; disabled?: boolean; title?: string; style?: CSSProperties }) {
  return (
    <button type="button" title={title} disabled={disabled} onClick={onClick} style={{ ...btn, opacity: disabled ? 0.4 : 1, ...style }}>
      {children}
    </button>
  );
}

/** 예시 고르기 (알약 모양 select) */
export function Presets({ label, items, onPick }: { label: string; items: [string, string][]; onPick: (key: string) => void }) {
  return (
    <select
      aria-label={label}
      value=""
      onChange={(e) => {
        if (e.target.value) onPick(e.target.value);
      }}
      style={{ ...btn, appearance: "none", paddingRight: 22, backgroundImage: `linear-gradient(45deg, transparent 50%, ${MUTED} 50%), linear-gradient(135deg, ${MUTED} 50%, transparent 50%)`, backgroundPosition: "calc(100% - 12px) 55%, calc(100% - 8px) 55%", backgroundSize: "4px 4px", backgroundRepeat: "no-repeat", fontFamily: UI }}
    >
      <option value="">{label}</option>
      {items.map(([k, name]) => (
        <option key={k} value={k}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** 묶음 사이 — 가운데 정렬 줄에서는 선을 긋지 않는다 (기존 그림 말투) */
export const Sep = () => null;

/** 캔버스 위 읽기 칸의 한 줄 (수식은 기울임 없이 MATH 글꼴). note면 설명 — 설명을 켰을 때만 */
export function Line({ children, dim, note }: { children: ReactNode; dim?: boolean; note?: boolean }) {
  const notes = useNotes();
  if (note && !notes) return null;
  return <div style={{ color: dim || note ? MUTED : INK, whiteSpace: "nowrap" }}>{children}</div>;
}

/**
 * 장선 그리기 — 선 전체를 한 번에 긋고, 화면 안에서 every px마다 화살촉 (선의 방향 dir을 따라).
 * 화면 밖으로 크게 돌아 나간 부분은 캔버스가 알아서 잘라 낸다.
 */
export function strokeLines(ctx: CanvasRenderingContext2D, lines: FieldLine[], w: number, h: number, color: string, width: number, every: number, arrows = true): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.beginPath();
  for (const l of lines) {
    ctx.moveTo(l.pts[0]!, l.pts[1]!);
    for (let k = 1; k < l.n; k++) ctx.lineTo(l.pts[2 * k]!, l.pts[2 * k + 1]!);
  }
  ctx.stroke();
  if (arrows) {
    const s = 3.4 + width;
    for (const l of lines) {
      let acc = 0;
      // 첫 화살은 선마다 조금씩 다른 자리 (여러 선의 화살이 한 줄로 늘어서지 않게)
      let next = every * 0.4;
      for (let k = 1; k < l.n; k++) {
        const x0 = l.pts[2 * k - 2]!;
        const y0 = l.pts[2 * k - 1]!;
        const x1 = l.pts[2 * k]!;
        const y1 = l.pts[2 * k + 1]!;
        const inside = x1 > 4 && y1 > 4 && x1 < w - 4 && y1 < h - 4;
        if (inside) acc += Math.hypot(x1 - x0, y1 - y0);
        if (acc < next) continue;
        next += every;
        const a = Math.atan2(y1 - y0, x1 - x0) + (l.dir < 0 ? Math.PI : 0);
        ctx.beginPath();
        ctx.moveTo(x1 + s * Math.cos(a), y1 + s * Math.sin(a));
        ctx.lineTo(x1 - s * Math.cos(a) + 0.85 * s * Math.sin(a), y1 - s * Math.sin(a) - 0.85 * s * Math.cos(a));
        ctx.lineTo(x1 - s * Math.cos(a) - 0.85 * s * Math.sin(a), y1 - s * Math.sin(a) + 0.85 * s * Math.cos(a));
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

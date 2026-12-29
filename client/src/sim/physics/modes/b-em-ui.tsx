import type { CSSProperties, ReactNode } from "react";
import { btn, onBtn } from "../../../render/figureKit";
import { GRID, INK, MUTED, UI } from "../engines/b-kit";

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

/** 세로 구분선 */
export const Sep = () => <span style={{ width: 1, alignSelf: "stretch", background: GRID, margin: "2px 2px" }} />;

/** 캔버스 위 읽기 칸의 한 줄 (수식은 기울임 없이 MATH 글꼴) */
export function Line({ children, dim }: { children: ReactNode; dim?: boolean }) {
  return <div style={{ color: dim ? MUTED : INK, whiteSpace: "nowrap" }}>{children}</div>;
}

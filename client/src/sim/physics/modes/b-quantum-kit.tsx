import { useRef, type CSSProperties, type DOMAttributes, type ReactNode, type RefObject } from "react";
import { btn, onBtn } from "../../../render/figureKit";
import { stage, useSize } from "../engines/b-kit";

/** 양자 모드의 하위 화면이 받는 것 */
export interface SubProps<P> {
  p: P;
  /** 값 바꾸기 — done이면 기록 (Undo 1단계) */
  set: (patch: Partial<P>, done: boolean, label: string) => void;
  interactive: boolean;
}

/** 캔버스 상자: ref 둘과 실제 크기 */
export function useStage(): { box: RefObject<HTMLDivElement | null>; cv: RefObject<HTMLCanvasElement | null>; w: number; h: number } {
  const box = useRef<HTMLDivElement | null>(null);
  const cv = useRef<HTMLCanvasElement | null>(null);
  const { w, h } = useSize(box);
  return { box, cv, w, h };
}

const canvasCss: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" };

export function Stage({ s, children, interactive = false, ...ev }: { s: ReturnType<typeof useStage>; children?: ReactNode; interactive?: boolean } & Pick<DOMAttributes<HTMLCanvasElement>, "onPointerDown" | "onPointerMove" | "onPointerUp">) {
  return (
    <div ref={s.box} style={stage}>
      <canvas ref={s.cv} style={{ ...canvasCss, touchAction: interactive ? "none" : "auto", pointerEvents: interactive ? "auto" : "none" }} {...ev} />
      {children}
    </div>
  );
}

export const chip = (on: boolean): CSSProperties => (on ? onBtn : btn);
/** 아래 조작 칸 */
export const controls: CSSProperties = { display: "flex", flexDirection: "column", gap: 4 };

import type { SceneIR } from "@sketchlab/shared";
import type { ObjectItem } from "../ink/types";

/**
 * 시뮬레이션 상자 앱의 약속 (render/SimObject.tsx가 앱을 불러 이렇게 넘긴다).
 *   상자 폭 = width (= item.transform.scale, 손잡이로 키우면 커진다), 높이는 앱이 setHeight로 맞춘다.
 *   상태는 앱 마음대로 JSON — 바뀐 걸 남기려면 commit(Undo 1단계), 끄는 중 미리보기는 preview.
 *   재생 중 매 프레임 상태는 기록하지 말고(Undo가 넘친다) 앱 안 state로 들고 있다가, 멈출 때 한 번 commit.
 */
export type SimIR = Extract<SceneIR, { kind: "sim" }>;
export type SimData = SimIR["data"];

export interface SimAppProps {
  item: ObjectItem;
  data: SimData;
  width: number;
  /** 손가락·마우스 조작을 받아도 되는가 (선택 중이면 false — 그땐 상자를 옮긴다) */
  interactive: boolean;
  /** 앱 상태 저장 (Undo 1단계) */
  commit: (patch: Partial<SimData>, label: string) => void;
  /** 저장 없이 보이기만 (슬라이더 끄는 중) */
  preview: (patch: Partial<SimData>) => void;
  /** 상자 높이 맞추기 (px) */
  setHeight: (h: number) => void;
  /** 상자 폭(과 높이 data.h)을 함께 바꿔 기록 (Undo 1단계) — 옆 손잡이로 넓힐 때. h가 null이면 높이는 그대로 */
  resize?: (w: number, h: number | null, label: string) => void;
}

/** state JSON 읽기 — 깨졌으면 기본값 */
export function readState<T>(data: SimData, fallback: T): T {
  if (!data.state) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(data.state) as Partial<T>) };
  } catch {
    return fallback;
  }
}

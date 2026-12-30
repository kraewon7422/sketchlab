import type { ComponentType, LazyExoticComponent } from "react";
import type { ViewProps } from "./kit";

/** 생명과학 B2 주제 하나 — 상자 하나 = 주제 하나 */
export type B2Group = "molecule" | "metabolism" | "body" | "ecology" | "evolution" | "alife";

export interface B2Subject {
  /** 저장·프리셋 이름 (바꾸지 말 것 — 노트에 저장된다) */
  key: string;
  ko: string;
  en: string;
  /** 말로 찾기 (공식 시트·자연어 입력). 서로 다른 주제와 겹치지 않게 */
  alias: RegExp;
  group: B2Group;
  /** 처음 상태 (JSON으로 저장 가능해야 한다) */
  defaults: unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  View: LazyExoticComponent<ComponentType<ViewProps<any>>>;
}

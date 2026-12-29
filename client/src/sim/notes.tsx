import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { theme } from "../render/theme";

/**
 * 시뮬 상자의 설명 글 — 기본은 숨김. 상자를 선택했을 때 [설명] 단추나 제목 ▸로 켠다 (data.notes).
 * 앱 안의 긴 설명·도움말은 <Note>로 감싸면 꺼져 있을 때 그려지지 않는다.
 * 짧은 숫자 읽기(측정값)는 설명이 아니므로 감싸지 않는다.
 */
export const NotesContext = createContext(false);

export function useNotes(): boolean {
  return useContext(NotesContext);
}

export function Note({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  if (!useNotes()) return null;
  return (
    <div data-export-skip style={{ textAlign: "center", fontSize: 12, lineHeight: 1.45, color: theme.color.asymptote, wordBreak: "keep-all", margin: "3px 6px 0", ...style }}>
      {children}
    </div>
  );
}

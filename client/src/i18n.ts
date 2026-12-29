import { useSyncExternalStore } from "react";

/**
 * 한국어 / English 전환 — 문구는 쓰는 자리에서 두 언어를 나란히 적는다: tr("저장", "Save").
 *   키 목록을 따로 두지 않아 문구와 번역이 떨어지지 않고, 빠진 번역이 코드에서 바로 보인다.
 * 바꾸면 앱 전체를 다시 그린다 (Root가 lang을 key로 쓴다). 고른 언어는 기기에 저장된다.
 */

export type Lang = "ko" | "en";
const KEY = "sketchlab.lang";

function initial(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "ko" || v === "en") return v;
  } catch {
    /* 저장소를 못 쓰면 기본값 */
  }
  return typeof navigator !== "undefined" && !/^ko\b/i.test(navigator.language || "ko") ? "en" : "ko";
}

let current: Lang = initial();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* 무시 */
  }
  document.documentElement.lang = lang;
  for (const l of listeners) l();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => current,
  );
}

/** 지금 언어의 문구 */
export function tr(ko: string, en: string): string {
  return current === "en" ? en : ko;
}

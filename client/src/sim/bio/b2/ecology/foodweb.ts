/**
 * 먹이 그물 — 한 종을 없앴을 때의 연쇄.
 *   아래에서 위로(bottom-up): 먹이가 모두 사라진 소비자는 굶어 사라진다 (2차 멸종).
 *   위에서 아래로(top-down): 포식자가 사라진 피식자는 늘어난다(↑), 먹이 일부를 잃은 종은 줄어든다(↓).
 * 에너지 피라미드 — 영양 단계마다 약 10 %만 다음 단계로 (Lindeman 1942, "10 % 법칙"; 실제 5–20 %).
 * 종과 먹이 관계는 교과서식 온대 숲·초원 예시 (Campbell Biology 12e, Ch. 54).
 */
export interface Species {
  id: string;
  ko: string;
  en: string;
  emoji: string;
  level: 1 | 2 | 3 | 4;
  eats: string[];
}

export const SPECIES: Species[] = [
  { id: "grass", ko: "풀", en: "Grass", emoji: "🌾", level: 1, eats: [] },
  { id: "oak", ko: "참나무", en: "Oak", emoji: "🌳", level: 1, eats: [] },
  { id: "grasshopper", ko: "메뚜기", en: "Grasshopper", emoji: "🦗", level: 2, eats: ["grass"] },
  { id: "rabbit", ko: "토끼", en: "Rabbit", emoji: "🐇", level: 2, eats: ["grass"] },
  { id: "mouse", ko: "쥐", en: "Mouse", emoji: "🐁", level: 2, eats: ["grass", "oak"] },
  { id: "deer", ko: "사슴", en: "Deer", emoji: "🦌", level: 2, eats: ["grass", "oak"] },
  { id: "sparrow", ko: "참새", en: "Sparrow", emoji: "🐦", level: 3, eats: ["grasshopper"] },
  { id: "frog", ko: "개구리", en: "Frog", emoji: "🐸", level: 3, eats: ["grasshopper"] },
  { id: "snake", ko: "뱀", en: "Snake", emoji: "🐍", level: 3, eats: ["frog", "mouse"] },
  { id: "fox", ko: "여우", en: "Fox", emoji: "🦊", level: 3, eats: ["rabbit", "mouse", "sparrow"] },
  { id: "hawk", ko: "매", en: "Hawk", emoji: "🦅", level: 4, eats: ["snake", "sparrow", "mouse"] },
  { id: "wolf", ko: "늑대", en: "Wolf", emoji: "🐺", level: 4, eats: ["deer", "fox", "rabbit"] },
];

export type Fate = "removed" | "extinct" | "up" | "down" | "ok";

/** 없앤 종들 → 각 종의 운명 */
export function cascade(removed: string[], species: Species[] = SPECIES): Record<string, Fate> {
  const gone = new Set(removed);
  const fate: Record<string, Fate> = {};
  for (const s of species) fate[s.id] = gone.has(s.id) ? "removed" : "ok";
  // 먹이가 하나도 남지 않은 소비자는 사라진다 — 더 바뀌지 않을 때까지
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of species) {
      if (fate[s.id] !== "ok" || s.eats.length === 0) continue;
      if (s.eats.every((f) => gone.has(f))) {
        fate[s.id] = "extinct";
        gone.add(s.id);
        changed = true;
      }
    }
  }
  for (const s of species) {
    if (gone.has(s.id)) continue;
    const lostFood = s.eats.some((f) => gone.has(f));
    const lostPredator = species.some((p) => gone.has(p.id) && p.eats.includes(s.id));
    if (lostFood) fate[s.id] = "down";
    else if (lostPredator) fate[s.id] = "up";
  }
  return fate;
}

/** 영양 단계별 에너지 (생산자 E1, 전달 효율 eff) */
export function pyramid(E1: number, eff: number, levels = 4): number[] {
  return Array.from({ length: levels }, (_, i) => E1 * Math.pow(eff, i));
}

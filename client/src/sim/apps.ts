import type { SimData } from "./types";

/**
 * 시뮬레이션 상자 목록 — 입력 이름(한·영) → 앱 + 처음 장면.
 * 수식 시트의 예시 칩과 직접 입력이 모두 여기를 거친다 (math/build.ts).
 */

type App = SimData["app"];

export interface SimPreset {
  app: App;
  preset: string;
  ko: string;
  en: string;
  /** 처음 상자 크기 (px) */
  w: number;
  h: number;
  alias: RegExp;
}

export const SIM_PRESETS: SimPreset[] = [
  // ── 물리 샌드박스 (한 상자 안에서 위쪽 탭으로 갈아탈 수 있다)
  { app: "physics", preset: "mechanics", ko: "물리 샌드박스 · 역학", en: "Physics sandbox · Mechanics", w: 760, h: 600, alias: /^(물리\s*샌드박스|physics\s*sandbox|역학(\s*샌드박스)?|고전\s*역학|mechanics|classical\s*mechanics)$/i },
  { app: "physics", preset: "fluid", ko: "물리 샌드박스 · 유체", en: "Physics sandbox · Fluids", w: 760, h: 600, alias: /^(유체(역학)?(\s*샌드박스)?|물\s*시뮬레이션|fluids?(\s*dynamics)?|navier[-\s]*stokes|나비에[-\s]*스토크스)$/i },
  { app: "physics", preset: "thermo", ko: "물리 샌드박스 · 열역학", en: "Physics sandbox · Thermodynamics", w: 760, h: 600, alias: /^(열역학|열기관|카르노(\s*기관)?|스털링(\s*기관)?|thermodynamics|heat\s*engines?|carnot(\s*engine)?|stirling(\s*engine)?)$/i },
  { app: "physics", preset: "em", ko: "물리 샌드박스 · 전자기", en: "Physics sandbox · Electromagnetism", w: 760, h: 600, alias: /^(전자기(학)?|전기장|자기장|electromagnetism|electric\s*field|magnetic\s*field)$/i },
  { app: "physics", preset: "optics", ko: "물리 샌드박스 · 광학", en: "Physics sandbox · Optics", w: 760, h: 600, alias: /^(광학|프리즘|렌즈|optics|prism|lens)$/i },
  { app: "physics", preset: "quantum", ko: "물리 샌드박스 · 양자", en: "Physics sandbox · Quantum", w: 760, h: 600, alias: /^(양자(역학)?|광전\s*효과|이중\s*슬릿|양자\s*터널링|콤프턴(\s*효과)?|전자\s*회절|quantum(\s*mechanics)?|photoelectric(\s*effect)?|double\s*slit|tunneling|compton(\s*effect)?|electron\s*diffraction)$/i },
  { app: "physics", preset: "solid", ko: "물리 샌드박스 · 고체", en: "Physics sandbox · Solid state", w: 760, h: 600, alias: /^(고체(\s*물리(학)?)?|띠\s*구조|에너지\s*띠|solid[-\s]*state(\s*physics)?|band\s*structure|phonons?)$/i },
  // ── 4차원 도형 (hyperslice)
  { app: "hyper4d", preset: "tesseract", ko: "4차원 도형 · 테서랙트", en: "4D shape · Tesseract", w: 520, h: 600, alias: /^(4\s*차원(\s*도형)?|사차원(\s*도형)?|테서랙트|초입방체|4d(\s*shapes?)?|tesseract|hypercube)$/i },
  { app: "hyper4d", preset: "julia", ko: "4차원 도형 · 사원수 줄리아 집합", en: "4D shape · Quaternion Julia set", w: 520, h: 600, alias: /^((사원수\s*)?줄리아(\s*집합)?|quaternion\s*julia|julia(\s*set)?)$/i },
  { app: "hyper4d", preset: "cell600", ko: "4차원 도형 · 600포체", en: "4D shape · 600-cell", w: 520, h: 600, alias: /^(600\s*(포체|셀)|600[-\s]*cell)$/i },
  { app: "hyper4d", preset: "16cell", ko: "4차원 도형 · 16포체", en: "4D shape · 16-cell", w: 520, h: 600, alias: /^(16\s*(포체|셀)|16[-\s]*cell|hexadecachoron)$/i },
  { app: "hyper4d", preset: "24cell", ko: "4차원 도형 · 24포체", en: "4D shape · 24-cell", w: 520, h: 600, alias: /^(24\s*(포체|셀)|24[-\s]*cell|icositetrachoron)$/i },
  { app: "hyper4d", preset: "glome", ko: "4차원 도형 · 초구 (3-구)", en: "4D shape · Glome (3-sphere)", w: 520, h: 600, alias: /^(초구|3\s*-?\s*구|글롬|glome|3[-\s]*sphere|hypersphere)$/i },
  { app: "hyper4d", preset: "duocylinder", ko: "4차원 도형 · 쌍원기둥", en: "4D shape · Duocylinder", w: 520, h: 600, alias: /^(쌍원기둥|듀오\s*실린더|duocylinder)$/i },
  { app: "hyper4d", preset: "spherinder", ko: "4차원 도형 · 구기둥", en: "4D shape · Spherinder", w: 520, h: 600, alias: /^(구기둥|스페린더|spherinder)$/i },
  { app: "hyper4d", preset: "cubinder", ko: "4차원 도형 · 큐빈더", en: "4D shape · Cubinder", w: 520, h: 600, alias: /^(큐빈더|cubinder)$/i },
  { app: "hyper4d", preset: "tiger", ko: "4차원 도형 · 타이거", en: "4D shape · Tiger", w: 520, h: 600, alias: /^(타이거|tiger)$/i },
  { app: "hyper4d", preset: "julia3", ko: "4차원 도형 · 사원수 줄리아 z³+c", en: "4D shape · Quaternion Julia z³+c", w: 520, h: 600, alias: /^((사원수\s*)?줄리아\s*(z\^?3|3차|세제곱)|julia\s*(z\^?3|cubic))$/i },
  { app: "hyper4d", preset: "foldbox", ko: "4차원 도형 · 4D 폴드박스 (만델박스)", en: "4D shape · 4D foldbox (Mandelbox)", w: 520, h: 600, alias: /^(폴드\s*박스|만델\s*박스|foldbox|mandelbox)$/i },
  // ── 컴퓨터 과학
  { app: "turing", preset: "turing", ko: "튜링 기계", en: "Turing machine", w: 600, h: 460, alias: /^(튜링\s*(기계|머신)|turing\s*machine)$/i },
  { app: "turing", preset: "bb", ko: "바쁜 비버", en: "Busy Beaver", w: 600, h: 460, alias: /^(바쁜\s*비버|비지\s*비버|busy\s*beaver|bb)$/i },
  { app: "turing", preset: "inc", ko: "튜링 기계 · 이진수 1 더하기", en: "Turing machine · binary increment", w: 600, h: 460, alias: /^(이진수\s*(1\s*)?더하기|binary\s*increment)$/i },
  { app: "turing", preset: "unary", ko: "튜링 기계 · 단항 덧셈", en: "Turing machine · unary addition", w: 600, h: 460, alias: /^(단항\s*덧셈|unary\s*addition)$/i },
  { app: "turing", preset: "pal", ko: "튜링 기계 · 회문 판별", en: "Turing machine · palindrome checker", w: 600, h: 460, alias: /^(회문(\s*판별)?|palindrome(\s*checker)?)$/i },
  { app: "turing", preset: "bb2", ko: "바쁜 비버 BB(2)", en: "Busy Beaver BB(2)", w: 600, h: 460, alias: /^((바쁜\s*비버|busy\s*beaver)\s*\(?2\)?|bb\s*\(\s*2\s*\)|bb2)$/i },
  { app: "turing", preset: "bb3", ko: "바쁜 비버 BB(3) · 가장 긴 실행", en: "Busy Beaver BB(3) · longest run", w: 600, h: 460, alias: /^((바쁜\s*비버|busy\s*beaver)\s*\(?3\)?|bb\s*\(\s*3\s*\)|bb3)$/i },
  { app: "turing", preset: "bb4", ko: "바쁜 비버 BB(4)", en: "Busy Beaver BB(4)", w: 600, h: 460, alias: /^((바쁜\s*비버|busy\s*beaver)\s*\(?4\)?|bb\s*\(\s*4\s*\)|bb4)$/i },
  { app: "turing", preset: "bb5", ko: "바쁜 비버 BB(5) · 2024 증명", en: "Busy Beaver BB(5) · proved 2024", w: 600, h: 460, alias: /^((바쁜\s*비버|busy\s*beaver)\s*\(?5\)?|bb\s*\(\s*5\s*\)|bb5)$/i },
  // ── 새로 증명된 정리 (그리고 아직 안 풀린 리만 가설)
  { app: "theorem", preset: "kakeya", ko: "카케야 추측 (3차원, 2025 증명)", en: "Kakeya conjecture (3D, proved 2025)", w: 560, h: 560, alias: /^(카케야(\s*추측)?|kakeya(\s*conjecture)?)$/i },
  { app: "theorem", preset: "sofa", ko: "소파 옮기기 문제 (2024 해결)", en: "Moving sofa problem (solved 2024)", w: 560, h: 520, alias: /^((움직이는\s*)?소파(\s*(옮기기\s*)?문제)?|moving\s*sofa(\s*problem)?)$/i },
  { app: "theorem", preset: "hat", ko: "아인슈타인 타일 · 모자 (2023)", en: "Einstein tile · the hat (2023)", w: 560, h: 520, alias: /^(아인슈타인\s*타일|모자\s*타일|비주기\s*타일|einstein\s*tile|hat\s*tile|aperiodic\s*monotile)$/i },
  { app: "theorem", preset: "riemann", ko: "리만 가설 (미해결)", en: "Riemann hypothesis (open)", w: 560, h: 560, alias: /^(리만\s*가설|riemann\s*hypothesis)$/i },
];

export function parseSim(input: string): SimPreset | null {
  const t = input.trim();
  if (!t) return null;
  return SIM_PRESETS.find((p) => p.alias.test(t)) ?? null;
}

/**
 * 멘델 교배기 — 부모 유전자형 → 생식세포 → 퍼넷 사각형 → 자손 표현형 비율, 그리고 실제로 여러 번 교배해 χ² 검정.
 * 독립 유전(유전자끼리 연관 없음)과 무작위 수정을 가정한다 (Mendel 1866, "Versuche über Pflanzen-Hybriden").
 * 불완전 우성: 금어초 꽃 색 (Correns 1912 실험 계통 — 붉은색×흰색 → 분홍).
 * 반성 유전: 초파리 흰 눈 w (Morgan, Science 32:120, 1910) — X 염색체 위.
 * ABO 혈액형: IA·IB 공동 우성, i 열성 (Landsteiner 1901; 복대립 유전).
 * χ² 검정: Pearson (1900). p 값은 정칙화 불완전 감마 함수 Q(k/2, χ²/2) (Numerical Recipes 6.2).
 */

export type Mode = "mono" | "di" | "tri" | "incomplete" | "abo" | "xlinked";

export interface Trait {
  /** 화면에 보일 이름 */
  ko: string;
  en: string;
  /** 그림 색 */
  color: string;
}

export interface GeneDef {
  /** 대립유전자 기호 (0번이 우성 또는 첫째) */
  alleles: string[];
  /** 유전자형 [a, b] → 표현형 번호 */
  pheno: (a: number, b: number) => number;
  traits: Trait[];
  /** X 염색체 위 (아버지 둘째 칸 = Y) */
  x?: boolean;
  /** 이 유전자의 이름 */
  ko: string;
  en: string;
}

const complete = (a: number, b: number) => (a === 0 || b === 0 ? 0 : 1);

export const GENES: Record<"shape" | "color" | "flower" | "snap" | "abo" | "eye", GeneDef> = {
  shape: { ko: "씨 모양", en: "Seed shape", alleles: ["R", "r"], pheno: complete, traits: [{ ko: "둥근", en: "Round", color: "#E8C23A" }, { ko: "주름진", en: "Wrinkled", color: "#E8C23A" }] },
  color: { ko: "씨 색", en: "Seed colour", alleles: ["Y", "y"], pheno: complete, traits: [{ ko: "노란", en: "Yellow", color: "#F2C531" }, { ko: "초록", en: "Green", color: "#7DB548" }] },
  flower: { ko: "꽃 색", en: "Flower colour", alleles: ["P", "p"], pheno: complete, traits: [{ ko: "보라 꽃", en: "Purple", color: "#8B5FBF" }, { ko: "흰 꽃", en: "White", color: "#F4F1F8" }] },
  snap: {
    ko: "금어초 꽃 색",
    en: "Snapdragon colour",
    alleles: ["R", "W"],
    // 불완전 우성: RR 붉은 · RW 분홍 · WW 흰
    pheno: (a, b) => a + b,
    traits: [{ ko: "붉은", en: "Red", color: "#D83A4A" }, { ko: "분홍", en: "Pink", color: "#F29BB0" }, { ko: "흰", en: "White", color: "#F7F4F2" }],
  },
  abo: {
    ko: "ABO 혈액형",
    en: "ABO blood type",
    alleles: ["A", "B", "O"],
    // IA·IB 공동 우성, i(O) 열성 → A, B, AB, O
    pheno: (a, b) => {
      const s = new Set([a, b]);
      if (s.has(0) && s.has(1)) return 2;
      if (s.has(0)) return 0;
      if (s.has(1)) return 1;
      return 3;
    },
    traits: [{ ko: "A형", en: "Type A", color: "#E2733F" }, { ko: "B형", en: "Type B", color: "#2563EB" }, { ko: "AB형", en: "Type AB", color: "#8B5FBF" }, { ko: "O형", en: "Type O", color: "#2FA37A" }],
  },
  eye: { ko: "초파리 눈 색", en: "Fruit-fly eye colour", alleles: ["R", "r"], x: true, pheno: complete, traits: [{ ko: "붉은 눈", en: "Red eyes", color: "#C8312F" }, { ko: "흰 눈", en: "White eyes", color: "#F3EEE8" }] },
};

export const MODE_GENES: Record<Mode, Array<keyof typeof GENES>> = {
  mono: ["shape"],
  di: ["shape", "color"],
  tri: ["shape", "color", "flower"],
  incomplete: ["snap"],
  abo: ["abo"],
  xlinked: ["eye"],
};

/** 한 부모의 유전자형: 유전자마다 [a, b] (X 연관 아버지는 b = −1 = Y) */
export type Genotype = Array<[number, number]>;

export interface Gamete {
  alleles: number[];
  p: number;
}

/** 생식세포 목록 (같은 것은 합쳐 확률을 더한다) — 독립 유전 */
export function gametes(g: Genotype): Gamete[] {
  let out: Gamete[] = [{ alleles: [], p: 1 }];
  for (const [a, b] of g) {
    const next = new Map<string, Gamete>();
    for (const gm of out) {
      for (const x of [a, b]) {
        const al = [...gm.alleles, x];
        const k = al.join(",");
        const cur = next.get(k);
        if (cur) cur.p += gm.p / 2;
        else next.set(k, { alleles: al, p: gm.p / 2 });
      }
    }
    out = [...next.values()];
  }
  return out;
}

/** 두 생식세포가 만나 생긴 자손의 유전자형 (엄마 쪽 먼저) */
export const fuse = (m: Gamete, f: Gamete): Genotype => m.alleles.map((a, i) => [a, f.alleles[i]!] as [number, number]);

/** 표현형 열쇠 — 유전자마다 형질 번호, X 연관이면 맨 앞에 성별(0 암컷, 1 수컷) */
export function phenoKey(defs: GeneDef[], g: Genotype): number[] {
  const out: number[] = [];
  const xi = defs.findIndex((d) => d.x);
  if (xi >= 0) out.push(g[xi]![1] < 0 ? 1 : 0);
  defs.forEach((d, i) => {
    const [a, b] = g[i]!;
    // 수컷(XY)은 X 하나 — 그 대립유전자가 그대로 나타난다
    out.push(b < 0 ? d.pheno(a, a) : d.pheno(a, b));
  });
  return out;
}

export interface PhenoClass {
  key: number[];
  /** 기대 비율 (합 1) */
  p: number;
}

/** 기대 표현형 비율 — 퍼넷 사각형의 칸을 확률로 더한다 */
export function expected(defs: GeneDef[], mom: Genotype, dad: Genotype): PhenoClass[] {
  const map = new Map<string, PhenoClass>();
  for (const m of gametes(mom))
    for (const f of gametes(dad)) {
      const key = phenoKey(defs, fuse(m, f));
      const k = key.join(",");
      const cur = map.get(k);
      if (cur) cur.p += m.p * f.p;
      else map.set(k, { key, p: m.p * f.p });
    }
  // 우성(번호 작은 것)부터
  return [...map.values()].sort((a, b) => cmp(a.key, b.key));
}

/** 유전자형 비율 */
export function genotypeRatios(mom: Genotype, dad: Genotype): Array<{ g: Genotype; p: number }> {
  const map = new Map<string, { g: Genotype; p: number }>();
  for (const m of gametes(mom))
    for (const f of gametes(dad)) {
      const g = fuse(m, f).map(([a, b]) => (b < 0 ? [a, b] : ([Math.min(a, b), Math.max(a, b)] as [number, number]))) as Genotype;
      const k = JSON.stringify(g);
      const cur = map.get(k);
      if (cur) cur.p += m.p * f.p;
      else map.set(k, { g, p: m.p * f.p });
    }
  return [...map.values()];
}

function cmp(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** 작은 정수 비 (예: 0.5625, 0.1875, … → 9:3:3:1) — 64까지 */
export function intRatio(ps: number[]): number[] {
  for (let d = 1; d <= 64; d++) {
    const v = ps.map((p) => p * d);
    if (v.every((x) => Math.abs(x - Math.round(x)) < 1e-9)) {
      const ints = v.map((x) => Math.round(x));
      const g = ints.reduce((a, b) => gcd(a, b));
      return ints.map((x) => x / (g || 1));
    }
  }
  return ps;
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** 씨앗 있는 난수 (mulberry32) */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n마리를 실제로 교배 — 표현형마다 센 수 (expected와 같은 순서) */
export function crossMany(defs: GeneDef[], mom: Genotype, dad: Genotype, n: number, seed: number): number[] {
  const classes = expected(defs, mom, dad);
  const index = new Map(classes.map((c, i) => [c.key.join(","), i]));
  const counts = classes.map(() => 0);
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    // 엄마·아빠에게서 유전자마다 하나씩 무작위로
    const g: Genotype = mom.map(([a, b], k) => {
      const [c, d] = dad[k]!;
      return [r() < 0.5 ? a : b, r() < 0.5 ? c : d];
    });
    const j = index.get(phenoKey(defs, g).join(","));
    if (j !== undefined) counts[j]!++;
  }
  return counts;
}

export interface Chi2 {
  chi2: number;
  df: number;
  p: number;
}

/** Pearson χ² 적합도 검정 */
export function chiSquare(observed: number[], expectedP: number[]): Chi2 {
  const n = observed.reduce((a, b) => a + b, 0);
  let chi2 = 0;
  let k = 0;
  observed.forEach((o, i) => {
    const e = n * (expectedP[i] ?? 0);
    if (e > 0) {
      chi2 += (o - e) ** 2 / e;
      k++;
    }
  });
  const df = Math.max(1, k - 1);
  return { chi2, df, p: n > 0 ? gammaQ(df / 2, chi2 / 2) : 1 };
}

/** ln Γ(x) — Lanczos (Numerical Recipes 6.1) */
function lnGamma(x: number): number {
  const c = [76.1800917294715, -86.5053203294168, 24.0140982408309, -1.23173957245015, 0.001208650973866, -0.000005395239384953];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const ci of c) s += ci / ++y;
  return -t + Math.log((Math.sqrt(2 * Math.PI) * s) / x);
}

/** 정칙화 위쪽 불완전 감마 Q(a, x) = 1 − P(a, x) */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) {
    // 급수
    let sum = 1 / a;
    let del = sum;
    let ap = a;
    for (let i = 0; i < 300; i++) {
      ap++;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  // 연분수 (Lentz)
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 300; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}

/** 유전자형 글자 (예: RrYy, XᴿXʳ, XᴿY) */
export function genoText(defs: GeneDef[], g: Genotype): string {
  return defs
    .map((d, i) => {
      const [a, b] = g[i]!;
      if (d.x) return `X${sup(d.alleles[a]!)}${b < 0 ? "Y" : `X${sup(d.alleles[b]!)}`}`;
      if (d.alleles.length === 3) return `${aboSym(a)}${aboSym(b)}`;
      const [x, y] = a <= b ? [a, b] : [b, a];
      return d.alleles[x]! + d.alleles[y]!;
    })
    .join("");
}
/** 생식세포 글자 */
export function gameteText(defs: GeneDef[], alleles: number[]): string {
  return defs
    .map((d, i) => {
      const a = alleles[i]!;
      if (d.x) return a < 0 ? "Y" : `X${sup(d.alleles[a]!)}`;
      if (d.alleles.length === 3) return aboSym(a);
      return d.alleles[a]!;
    })
    .join("");
}
const aboSym = (a: number) => (a === 0 ? "Iᴬ" : a === 1 ? "Iᴮ" : "i");
const SUP: Record<string, string> = { R: "ᴿ", r: "ʳ", W: "ᵂ", w: "ʷ" };
const sup = (s: string) => SUP[s] ?? s;

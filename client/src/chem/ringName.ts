import type { EMol } from "./editor";

/**
 * 고리 화합물 이름 (IUPAC 2013 권고, 고리 하나짜리) — 영어·한국어(대한화학회 표기).
 *   모체: 사이클로알케인(3~8각) · 사이클로알켄(고리 이중결합 1개) · 벤젠
 *   주 작용기(접미사): 카복실산 > 나이트릴 > 알데하이드 > 케톤 > 알코올 > 아민
 *     벤젠은 관용명을 모체로: 벤조산 · 벤조나이트릴 · 벤즈알데하이드 · 페놀 · 아닐린
 *   치환기(접두사): 할로젠 · 나이트로 · 알킬(사슬 6개까지, propan-2-yl, tert-butyl) · 알콕시 · 하이드록시 · 아미노 · 폼일 · 사이아노 · 카복시
 * 번호 매기기: ① 주 작용기 가장 작게 ② (알켄) 이중결합 가장 작게 ③ 치환기 번호 묶음 가장 작게 ④ 알파벳 먼저인 치환기에 작은 번호.
 * 고리가 둘 이상이거나 모르는 치환기가 있으면 null (그때는 물질 목록·PubChem 이름을 쓴다).
 */

export interface RingName {
  en: string;
  ko: string;
}

type Atom = EMol["atoms"][number];
interface Sub {
  /** 접두사 이름 (알파벳 순서 기준) */
  en: string;
  ko: string;
  /** 괄호가 필요한 복합 치환기 */
  paren?: boolean;
}
type Principal = "acid" | "nitrile" | "aldehyde" | "ketone" | "ol" | "amine";
const RANK: Principal[] = ["acid", "nitrile", "aldehyde", "ketone", "ol", "amine"];

const ALK_EN = ["", "methyl", "ethyl", "propyl", "butyl", "pentyl", "hexyl"];
const ALK_KO = ["", "메틸", "에틸", "프로필", "뷰틸", "펜틸", "헥실"];
const OXY_EN = ["", "methoxy", "ethoxy", "propoxy", "butoxy"];
const OXY_KO = ["", "메톡시", "에톡시", "프로폭시", "뷰톡시"];
const HALO: Record<string, Sub> = { F: { en: "fluoro", ko: "플루오로" }, Cl: { en: "chloro", ko: "클로로" }, Br: { en: "bromo", ko: "브로모" }, I: { en: "iodo", ko: "아이오도" } };
const MULT_EN = ["", "", "di", "tri", "tetra", "penta", "hexa"];
const MULT_KO = ["", "", "다이", "트라이", "테트라", "펜타", "헥사"];
const CYC_EN = ["", "", "", "cycloprop", "cyclobut", "cyclopent", "cyclohex", "cyclohept", "cyclooct"];
const CYC_KO_ANE = ["", "", "", "사이클로프로페인", "사이클로뷰테인", "사이클로펜테인", "사이클로헥세인", "사이클로헵테인", "사이클로옥테인"];
const CYC_KO_AN = ["", "", "", "사이클로프로판", "사이클로뷰탄", "사이클로펜탄", "사이클로헥산", "사이클로헵탄", "사이클로옥탄"];
const CYC_KO_EN = ["", "", "", "사이클로프로프", "사이클로뷰트", "사이클로펜트", "사이클로헥스", "사이클로헵트", "사이클로옥트"];
const CYC_KO_ENE = ["", "", "", "사이클로프로펜", "사이클로뷰텐", "사이클로펜텐", "사이클로헥센", "사이클로헵텐", "사이클로옥텐"];

function nbrs(m: EMol, i: number): Array<{ j: number; o: number }> {
  const out: Array<{ j: number; o: number }> = [];
  for (const b of m.bonds) {
    if (b.a === i) out.push({ j: b.b, o: b.order });
    else if (b.b === i) out.push({ j: b.a, o: b.order });
  }
  return out;
}
const el = (m: EMol, i: number) => (m.atoms[i] as Atom).el;
const chg = (m: EMol, i: number) => (m.atoms[i] as Atom).charge;

/** 고리 원자 순서 (고리가 정확히 하나일 때) */
function findRing(m: EMol): number[] | null {
  const n = m.atoms.length;
  if (m.bonds.length - n + 1 !== 1) return null;
  // 잎을 계속 떼어 내면 고리만 남는다
  const deg = m.atoms.map((_, i) => nbrs(m, i).length);
  const gone = new Set<number>();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < n; i++) {
      if (gone.has(i) || deg[i]! > 1) continue;
      gone.add(i);
      changed = true;
      for (const { j } of nbrs(m, i)) if (!gone.has(j)) deg[j]!--;
    }
  }
  const ring = m.atoms.map((_, i) => i).filter((i) => !gone.has(i));
  if (ring.length < 3 || ring.length > 8 || ring.some((i) => el(m, i) !== "C" || chg(m, i) !== 0)) return null;
  // 고리를 따라 차례대로
  const order = [ring[0] as number];
  const inRing = new Set(ring);
  while (order.length < ring.length) {
    const cur = order[order.length - 1] as number;
    const next = nbrs(m, cur).find(({ j }) => inRing.has(j) && !order.includes(j));
    if (!next) return null;
    order.push(next.j);
  }
  return order;
}

/** 고리 원자 r에 붙은 곁가지 하나 (고리 밖 원자 s에서 시작)를 읽는다 */
function readBranch(m: EMol, r: number, s: number, o: number): { principal?: Principal; sub?: Sub } | null {
  const E = el(m, s);
  const others = nbrs(m, s).filter(({ j }) => j !== r);
  if (HALO[E] && others.length === 0 && o === 1) return { sub: HALO[E] };
  if (E === "O" && o === 2 && others.length === 0) return { principal: "ketone" };
  if (E === "O" && o === 1 && chg(m, s) === 0) {
    if (others.length === 0) return { principal: "ol", sub: { en: "hydroxy", ko: "하이드록시" } };
    const len = chainLen(m, s, others);
    if (others.length === 1 && len && len < OXY_EN.length) return { sub: { en: OXY_EN[len] as string, ko: OXY_KO[len] as string } };
    return null;
  }
  if (E === "N" && o === 1) {
    if (others.length === 0 && chg(m, s) === 0) return { principal: "amine", sub: { en: "amino", ko: "아미노" } };
    // 나이트로: N⁺(=O)O⁻
    if (chg(m, s) === 1 && others.length === 2 && others.every(({ j }) => el(m, j) === "O" && nbrs(m, j).length === 1)) return { sub: { en: "nitro", ko: "나이트로" } };
    return null;
  }
  if (E !== "C" || o !== 1 || chg(m, s) !== 0) return null;
  // 탄소 곁가지: 카복실산 · 알데하이드 · 나이트릴 · 알킬
  const os = others.filter(({ j }) => el(m, j) === "O" && nbrs(m, j).length === 1);
  const dblO = os.find(({ o: bo }) => bo === 2);
  const sglO = os.find(({ o: bo }) => bo === 1);
  if (dblO && sglO && others.length === 2) return { principal: "acid", sub: { en: "carboxy", ko: "카복시" } };
  if (dblO && others.length === 1) return { principal: "aldehyde", sub: { en: "formyl", ko: "폼일" } };
  const n3 = others.find(({ j, o: bo }) => el(m, j) === "N" && bo === 3 && nbrs(m, j).length === 1);
  if (n3 && others.length === 1) return { principal: "nitrile", sub: { en: "cyano", ko: "사이아노" } };
  // 알킬: 탄소만, 단일결합, 나무 모양
  const carbons = collect(m, s, r);
  if (!carbons) return null;
  const size = carbons.length;
  const degIn = (i: number) => nbrs(m, i).filter(({ j }) => j !== r).length;
  if (carbons.every((i) => degIn(i) <= 2)) {
    // 곧은 사슬이면 s가 끝이어야 한다 (degIn(s) ≤ 1)
    if (degIn(s) <= 1 && size < ALK_EN.length) return { sub: { en: ALK_EN[size] as string, ko: ALK_KO[size] as string } };
  }
  if (size === 3 && degIn(s) === 2) return { sub: { en: "propan-2-yl", ko: "프로판-2-일", paren: true } };
  if (size === 4 && degIn(s) === 3) return { sub: { en: "tert-butyl", ko: "tert-뷰틸" } };
  return null;
}

/** s에서 시작해 from 쪽을 빼고 닿는 탄소들 (단일결합 탄소만이 아니면 null) */
function collect(m: EMol, s: number, from: number): number[] | null {
  const seen = new Set([s]);
  const stack = [s];
  while (stack.length) {
    const c = stack.pop() as number;
    for (const { j, o } of nbrs(m, c)) {
      if (j === from || seen.has(j)) continue;
      if (el(m, j) !== "C" || o !== 1 || chg(m, j) !== 0) return null;
      seen.add(j);
      stack.push(j);
    }
  }
  return [...seen];
}

/** 알콕시의 사슬 길이 (O에서 곧은 탄소 사슬) */
function chainLen(m: EMol, o: number, others: Array<{ j: number; o: number }>): number | null {
  const start = others[0]?.j;
  if (start === undefined || el(m, start) !== "C") return null;
  const cs = collect(m, start, o);
  if (!cs) return null;
  if (cs.some((i) => nbrs(m, i).filter(({ j }) => j !== o).length > 2)) return null;
  if (nbrs(m, start).filter(({ j }) => j !== o).length > 1) return null;
  return cs.length;
}

/** 앞에서부터 처음 다른 자리에서 더 작은 쪽 */
function lower(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number);
  return 0;
}
const alphaKey = (s: Sub) => s.en.replace(/^(tert-)/, "");

export function nameRing(m: EMol): RingName | null {
  const ring = findRing(m);
  if (!ring) return null;
  const n = ring.length;
  const inRing = new Set(ring);
  // 고리 결합 차수
  const ringOrder = (a: number, b: number) => nbrs(m, a).find(({ j }) => j === b)?.o ?? 0;
  const dbl = ring.map((a, k) => ringOrder(a, ring[(k + 1) % n] as number) === 2);
  const nDbl = dbl.filter(Boolean).length;
  const benzene = n === 6 && nDbl === 3 && dbl.every((d, k) => d !== dbl[(k + 1) % n]);
  if (!benzene && nDbl > 1) return null;
  if (ring.some((a, k) => ringOrder(a, ring[(k + 1) % n] as number) === 3)) return null;

  // 곁가지 읽기
  const branches: Array<{ at: number; principal?: Principal; sub?: Sub }> = [];
  for (let k = 0; k < n; k++) {
    for (const { j, o } of nbrs(m, ring[k] as number)) {
      if (inRing.has(j)) continue;
      const b = readBranch(m, ring[k] as number, j, o);
      if (!b) return null;
      if (benzene && b.principal === "ketone") return null;
      branches.push({ at: k, ...b });
    }
  }
  // 주 작용기: 가장 높은 순위
  const best = RANK.find((p) => branches.some((b) => b.principal === p));
  const principal = best ? branches.filter((b) => b.principal === best) : [];
  const prefixes = branches.filter((b) => b.principal !== best || !best).map((b) => ({ at: b.at, sub: b.sub as Sub }));
  if (prefixes.some((p) => !p.sub)) return null;
  // 벤젠 관용명은 주 작용기가 하나일 때만 (둘이면 벤젠-1,2-다이올 등 — 여기서는 다루지 않는다)
  if (best && principal.length > 1 && benzene) return null;

  // 모든 번호 매기기 (시작 원자 × 방향) 중 규칙대로 가장 좋은 것
  let bestNum: { pos: number[]; pl: number[]; dl: number[]; sl: number[]; first: number } | null = null;
  for (let s0 = 0; s0 < n; s0++) {
    for (const dir of [1, -1]) {
      const pos = new Array<number>(n).fill(0);
      for (let t = 0; t < n; t++) pos[(s0 + dir * t + n * 2) % n] = t + 1;
      const pl = principal.map((b) => pos[b.at] as number).sort((a, b) => a - b);
      // 알켄: 이중결합 k–k+1의 번호는 작은 쪽, 두 원자 번호가 이어져야 한다
      let dl: number[] = [];
      if (!benzene && nDbl === 1) {
        const k = dbl.indexOf(true);
        const a = pos[k] as number;
        const b = pos[(k + 1) % n] as number;
        if (Math.abs(a - b) !== 1) continue;
        dl = [Math.min(a, b)];
      }
      const sl = prefixes.map((p) => pos[p.at] as number).sort((a, b) => a - b);
      const alpha = [...prefixes].sort((a, b) => alphaKey(a.sub).localeCompare(alphaKey(b.sub)) || (pos[a.at] as number) - (pos[b.at] as number));
      const first = alpha.length ? (pos[(alpha[0] as { at: number }).at] as number) : 0;
      const cand = { pos, pl, dl, sl, first };
      if (!bestNum) {
        bestNum = cand;
        continue;
      }
      const c = lower(pl, bestNum.pl) || lower(dl, bestNum.dl) || lower(sl, bestNum.sl) || first - bestNum.first;
      if (c < 0) bestNum = cand;
    }
  }
  if (!bestNum) return null;
  const pos = bestNum.pos;

  // 접두사: 이름별로 묶어서 알파벳 순
  const groups = new Map<string, { sub: Sub; locs: number[] }>();
  for (const p of prefixes) {
    const g = groups.get(p.sub.en) ?? { sub: p.sub, locs: [] };
    g.locs.push(pos[p.at] as number);
    groups.set(p.sub.en, g);
  }
  const sorted = [...groups.values()].sort((a, b) => alphaKey(a.sub).localeCompare(alphaKey(b.sub)));
  const totalSubs = prefixes.length + principal.length;
  // 번호를 빼도 되는 경우: 치환기 하나뿐이고 주 작용기가 없거나, 주 작용기 하나뿐 (사이클로헥산올, 클로로벤젠)
  const showLoc = totalSubs > 1 || (nDbl === 1 && !benzene && totalSubs > 0);
  const pre = sorted.map((g) => {
    const locs = g.locs.sort((a, b) => a - b).join(",");
    const k = g.locs.length;
    const en = (MULT_EN[k] ?? "") + (g.sub.paren ? `(${g.sub.en})` : g.sub.en);
    const ko = (MULT_KO[k] ?? "") + (g.sub.paren ? `(${g.sub.ko})` : g.sub.ko);
    return showLoc ? { en: `${locs}-${en}`, ko: `${locs}-${ko}` } : { en, ko };
  });
  const join = (parts: string[]) => parts.join("-");
  const preEn = pre.length ? join(pre.map((p) => p.en)) : "";
  const preKo = pre.length ? join(pre.map((p) => p.ko)) : "";
  // 고리 이중결합에 알킬 접두사가 바로 붙을 때 이름 사이 "-" 없이 (methylcyclohexane)
  const glue = (a: string, b: string) => (a ? a + b : b);

  const pLocs = principal.map((b) => pos[b.at] as number).sort((a, b) => a - b);
  const pLoc = pLocs.join(",");
  const mult = MULT_EN[principal.length] ?? "";
  const multKo = MULT_KO[principal.length] ?? "";

  if (benzene) {
    const RET: Record<Principal, [string, string]> = {
      acid: ["benzoic acid", "벤조산"],
      nitrile: ["benzonitrile", "벤조나이트릴"],
      aldehyde: ["benzaldehyde", "벤즈알데하이드"],
      ketone: ["", ""],
      ol: ["phenol", "페놀"],
      amine: ["aniline", "아닐린"],
    };
    const [pe, pk] = best ? RET[best] : ["benzene", "벤젠"];
    return { en: glue(preEn, pe), ko: glue(preKo, pk) };
  }

  // 사이클로알케인 / 알켄 모체
  const stem = CYC_EN[n] as string;
  const ene = nDbl === 1;
  const eneLoc = ene && (totalSubs > 0) ? `-${bestNum.dl[0]}-` : "";
  // 영어: cyclohexane · cyclohex-1-ene · cyclohex-2-en-1-ol · cyclohexan-1-ol
  const SUF: Record<Principal, { en: string; ko: string; carbon: boolean }> = {
    acid: { en: "carboxylic acid", ko: "카복실산", carbon: true },
    nitrile: { en: "carbonitrile", ko: "카보나이트릴", carbon: true },
    aldehyde: { en: "carbaldehyde", ko: "카브알데하이드", carbon: true },
    ketone: { en: "one", ko: "온", carbon: false },
    ol: { en: "ol", ko: "올", carbon: false },
    amine: { en: "amine", ko: "아민", carbon: false },
  };
  if (!best) {
    const en = ene ? `${stem}${eneLoc || ""}ene` : `${stem}ane`;
    const ko = ene ? (eneLoc ? `${CYC_KO_EN[n]}${eneLoc}엔` : (CYC_KO_ENE[n] as string)) : (CYC_KO_ANE[n] as string);
    return { en: glue(preEn, en.replace("--", "-")), ko: glue(preKo, ko) };
  }
  const suf = SUF[best];
  const locPart = showLoc || principal.length > 1 ? `-${pLoc}-` : "";
  // 모체 끝: 탄소 접미사(카복실산 등) 앞은 'e'를 남기고, 모음 접미사 앞은 뺀다
  const vowel = /^[aeiou]/.test(mult + suf.en);
  let en: string;
  let ko: string;
  if (ene) {
    const base = `${stem}${eneLoc || "-1-"}en`;
    en = `${base}${locPart || ""}${mult}${suf.en}`;
    ko = `${CYC_KO_EN[n]}${eneLoc || "-1-"}엔${locPart || ""}${multKo}${suf.ko}`;
    if (!locPart) {
      en = `${base}e${mult}${suf.en}`.replace(/ee/, "e");
    }
  } else {
    const base = suf.carbon || !vowel ? `${stem}ane` : `${stem}an`;
    en = `${base}${locPart}${mult}${suf.en}`;
    ko = suf.carbon ? `${CYC_KO_ANE[n]}${locPart}${multKo}${suf.ko}` : `${CYC_KO_AN[n]}${locPart}${multKo}${suf.ko}`;
  }
  // 카복실산은 띄어 쓰지 않는다 (사이클로헥세인카복실산)
  return { en: glue(preEn, en.replace(/--/g, "-").replace(/-$/, "")), ko: glue(preKo, ko.replace(/--/g, "-").replace(/-$/, "")) };
}

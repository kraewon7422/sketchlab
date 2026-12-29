/**
 * 3D 세포 모형 — 동물 세포 · 식물 세포 · 세균. 소기관마다 삼각형 그물(위치·법선·색)을 만든다 (WebGL에 그대로 올린다).
 * 모양과 비율은 교과서 그림 수준으로 줄였다 (실제 크기는 sizeOf 참고):
 *   동물 세포 지름 10–30 μm, 핵 ≈ 6 μm, 미토콘드리아 0.5–1 × 1–3 μm, 리보솜 ≈ 25 nm(80S, 세균 70S ≈ 20 nm),
 *   식물 세포 10–100 μm (중앙 액포가 부피의 30–80 %), 엽록체 ≈ 5 μm (틸라코이드가 쌓인 그라나), 세균(대장균) ≈ 1 × 2 μm.
 * 출처: Alberts, Molecular Biology of the Cell 6판 1·12·14장; Campbell Biology 12판 6장; Milo & Phillips, Cell Biology by the Numbers (2015).
 */

export type CellKind = "animal" | "plant" | "bacterium";

export interface Organelle {
  id: string;
  ko: string;
  en: string;
  /** 한 줄 역할 */
  roleKo: string;
  roleEn: string;
  /** 대표 색 (알약 점·고른 표시) */
  color: string;
  /** 반투명 껍질 (세포막·세포벽·액포 막) — 마지막에 그리고, 두드리면 안쪽 것을 먼저 고른다 */
  shell?: number;
}

export const ORGANELLES: Record<string, Organelle> = {
  membrane: { id: "membrane", ko: "세포막", en: "Cell membrane", roleKo: "인지질 이중층 — 물질 출입을 골라서 조절한다", roleEn: "Phospholipid bilayer — controls what goes in and out", color: "#E6B85C", shell: 0.22 },
  wall: { id: "wall", ko: "세포벽", en: "Cell wall", roleKo: "셀룰로스(식물)·펩티도글리칸(세균) 벽 — 모양을 지키고 터지지 않게 한다", roleEn: "Cellulose (plants) or peptidoglycan (bacteria) — keeps the shape and stops bursting", color: "#8DB35E", shell: 0.32 },
  capsule: { id: "capsule", ko: "협막", en: "Capsule", roleKo: "끈적한 다당류 층 — 마르지 않게, 면역 세포를 피하게", roleEn: "Sticky polysaccharide layer — prevents drying and helps evade immune cells", color: "#C9D6E8", shell: 0.14 },
  nucleus: { id: "nucleus", ko: "핵", en: "Nucleus", roleKo: "DNA(염색질)를 담고 유전자 발현을 조절한다 — 핵막에 핵공", roleEn: "Holds DNA (chromatin) and controls gene expression — nuclear pores in the envelope", color: "#6E78C8" },
  nucleolus: { id: "nucleolus", ko: "인", en: "Nucleolus", roleKo: "리보솜 RNA를 만들고 리보솜 소단위를 조립한다", roleEn: "Makes ribosomal RNA and assembles ribosome subunits", color: "#3F3F8F" },
  roughER: { id: "roughER", ko: "거친면 소포체", en: "Rough ER", roleKo: "리보솜이 붙어 분비·막 단백질을 만들고 접는다", roleEn: "Ribosome-studded — makes and folds secreted and membrane proteins", color: "#5FA8D3" },
  smoothER: { id: "smoothER", ko: "매끈면 소포체", en: "Smooth ER", roleKo: "지질 합성, 해독, Ca²⁺ 저장", roleEn: "Lipid synthesis, detoxification, Ca²⁺ storage", color: "#7FC6C0" },
  golgi: { id: "golgi", ko: "골지체", en: "Golgi apparatus", roleKo: "단백질을 고치고 포장해 소포로 보낸다", roleEn: "Modifies, sorts and packages proteins into vesicles", color: "#E39B3F" },
  mito: { id: "mito", ko: "미토콘드리아", en: "Mitochondria", roleKo: "세포 호흡으로 ATP를 만든다 — 안쪽 막이 접힌 크리스타", roleEn: "Makes ATP by cellular respiration — folded inner membrane (cristae)", color: "#D9583B" },
  chloro: { id: "chloro", ko: "엽록체", en: "Chloroplasts", roleKo: "광합성 — 그라나(틸라코이드)에서 빛 에너지를 잡는다", roleEn: "Photosynthesis — grana (thylakoid stacks) capture light energy", color: "#3E9A45" },
  vacuole: { id: "vacuole", ko: "액포", en: "Central vacuole", roleKo: "물·이온·색소를 저장하고 팽압으로 세포를 버틴다", roleEn: "Stores water, ions and pigments; turgor pressure keeps the cell firm", color: "#8EC5E8", shell: 0.3 },
  lyso: { id: "lyso", ko: "리소좀", en: "Lysosomes", roleKo: "가수 분해 효소로 낡은 소기관·먹은 물질을 분해한다", roleEn: "Digest worn-out parts and engulfed material with hydrolytic enzymes", color: "#9A5BC8" },
  centro: { id: "centro", ko: "중심체", en: "Centrosome", roleKo: "중심립 한 쌍 — 미세소관을 만들고 세포 분열 때 방추사를 만든다", roleEn: "A pair of centrioles — organises microtubules and the spindle in division", color: "#4F5D75" },
  cyto: { id: "cyto", ko: "세포 골격", en: "Cytoskeleton", roleKo: "미세소관 길 — 모양을 잡고 소포·소기관을 나른다", roleEn: "Microtubule tracks — give shape and carry vesicles and organelles", color: "#B8C0CC" },
  ribo: { id: "ribo", ko: "리보솜", en: "Ribosomes", roleKo: "mRNA를 읽어 단백질을 만든다 (막 없음)", roleEn: "Read mRNA to build proteins (no membrane)", color: "#2E3A59" },
  nucleoid: { id: "nucleoid", ko: "핵양체", en: "Nucleoid", roleKo: "핵막 없이 뭉친 원형 염색체 DNA", roleEn: "The circular chromosome, bundled with no nuclear membrane", color: "#5C6BC0" },
  plasmid: { id: "plasmid", ko: "플라스미드", en: "Plasmids", roleKo: "작은 고리 DNA — 항생제 내성 유전자 등을 옮긴다", roleEn: "Small DNA rings — can carry antibiotic-resistance genes", color: "#E05A8A" },
  flagellum: { id: "flagellum", ko: "편모", en: "Flagellum", roleKo: "모터처럼 돌아 헤엄친다", roleEn: "Spins like a propeller to swim", color: "#7A6A55" },
  pili: { id: "pili", ko: "선모", en: "Pili", roleKo: "표면에 달라붙고 DNA를 주고받는다(접합)", roleEn: "Stick to surfaces and pass DNA to other bacteria (conjugation)", color: "#A89A86" },
};

export const CELL_PARTS: Record<CellKind, string[]> = {
  animal: ["membrane", "nucleus", "nucleolus", "roughER", "smoothER", "golgi", "mito", "lyso", "centro", "cyto", "ribo"],
  plant: ["wall", "membrane", "vacuole", "nucleus", "nucleolus", "chloro", "mito", "roughER", "smoothER", "golgi", "ribo"],
  bacterium: ["capsule", "wall", "membrane", "nucleoid", "plasmid", "ribo", "flagellum", "pili"],
};

/** 보통 크기 (지름, μm) */
export const sizeOf: Record<CellKind, string> = { animal: "10–30 μm", plant: "10–100 μm", bacterium: "1–2 μm" };

export interface Mesh {
  pos: Float32Array;
  nrm: Float32Array;
  col: Float32Array;
  idx: Uint32Array;
}

type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
function hex(c: string): V3 {
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** 씨앗 있는 난수 */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Builder {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  /** 매개변수 곡면 (u, v ∈ [0,1]) — 법선은 ∂u × ∂v (차분) */
  surface(f: (u: number, v: number) => V3, nu: number, nv: number, color: V3): void {
    const base = this.pos.length / 3;
    const e = 1e-4;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const p = f(u, v);
        const du = sub(f(Math.min(1, u + e), v), f(Math.max(0, u - e), v));
        let dv = sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e)));
        // 극점(dv가 0)에서는 이웃 행으로
        if (Math.hypot(...dv) < 1e-9) dv = sub(f(u, Math.min(1, v + 0.02)), f(u, Math.max(0, v - 0.02)));
        let n = cross(du, dv);
        if (Math.hypot(...n) < 1e-12) n = sub(p, f(0.5, 0.5));
        n = norm(n);
        this.pos.push(...p);
        this.nrm.push(...n);
        this.col.push(...color);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        this.idx.push(a, b, d, a, d, c);
      }
  }
  /** 타원체 (회전 R: 열벡터 세 개) */
  ellipsoid(c: V3, r: V3, color: V3, R?: [V3, V3, V3], seg = 18, bump?: (th: number, ph: number) => number): void {
    this.surface(
      (u, v) => {
        const ph = u * Math.PI * 2;
        const th = v * Math.PI;
        const k = bump ? bump(th, ph) : 1;
        const l: V3 = [r[0] * Math.sin(th) * Math.cos(ph) * k, r[1] * Math.sin(th) * Math.sin(ph) * k, r[2] * Math.cos(th) * k];
        return add(c, R ? add(add(mul(R[0], l[0]), mul(R[1], l[1])), mul(R[2], l[2])) : l);
      },
      seg * 2,
      seg,
      color,
    );
  }
  /** 둥근 상자 (초타원체, 지수 e) */
  superEllipsoid(c: V3, r: V3, e: number, color: V3, seg = 28): void {
    const sp = (w: number, m: number) => Math.sign(w) * Math.abs(w) ** m;
    const m = 2 / e;
    this.surface(
      (u, v) => {
        const ph = u * Math.PI * 2 - Math.PI;
        const th = v * Math.PI - Math.PI / 2;
        return [c[0] + r[0] * sp(Math.cos(th), m) * sp(Math.cos(ph), m), c[1] + r[1] * sp(Math.cos(th), m) * sp(Math.sin(ph), m), c[2] + r[2] * sp(Math.sin(th), m)];
      },
      seg * 2,
      seg,
      color,
    );
  }
  /** 캡슐 (p0 → p1, 반지름 r) */
  capsule(p0: V3, p1: V3, r: number, color: V3, seg = 14): void {
    const axis = sub(p1, p0);
    const L = Math.hypot(...axis);
    const w = norm(axis);
    const tmp: V3 = Math.abs(w[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const a = norm(cross(w, tmp));
    const b = cross(w, a);
    const cap = r * Math.PI * 0.5;
    const total = L + 2 * cap;
    this.surface(
      (u, v) => {
        const ph = u * Math.PI * 2;
        const s = v * total;
        let along: number;
        let rad: number;
        if (s < cap) {
          const t = s / r - Math.PI / 2; // −π/2..0
          along = r * Math.sin(t);
          rad = r * Math.cos(t);
        } else if (s > cap + L) {
          const t = (s - cap - L) / r; // 0..π/2
          along = L + r * Math.sin(t);
          rad = r * Math.cos(t);
        } else {
          along = s - cap;
          rad = r;
        }
        return add(add(p0, mul(w, along)), add(mul(a, rad * Math.cos(ph)), mul(b, rad * Math.sin(ph))));
      },
      seg,
      seg + 6,
      color,
    );
  }
  /** 굽은 관 (점 목록을 따라, 반지름 r) — 평행 이동 틀 */
  tube(pts: V3[], r: number | ((s: number) => number), color: V3, sides = 7): void {
    const n = pts.length;
    if (n < 2) return;
    const T = pts.map((_p, i) => norm(sub(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!)));
    const t0 = T[0]!;
    let N: V3 = norm(cross(t0, Math.abs(t0[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const Ns: V3[] = [N];
    for (let i = 1; i < n; i++) {
      const t = T[i]!;
      N = norm(sub(N, mul(t, dot(N, t))));
      Ns.push(N);
    }
    this.surface(
      (u, v) => {
        const i = Math.min(n - 1, Math.round(v * (n - 1)));
        const t = T[i]!;
        const nn = Ns[i]!;
        const bb = cross(t, nn);
        const ph = u * Math.PI * 2;
        const rr = typeof r === "number" ? r : r(i / (n - 1));
        return add(pts[i]!, add(mul(nn, rr * Math.cos(ph)), mul(bb, rr * Math.sin(ph))));
      },
      sides,
      n - 1,
      color,
    );
  }
  /** 원기둥 (닫힌 뚜껑 포함 — 납작하면 원반) */
  cylinder(c: V3, w: V3, r: number, h: number, color: V3, sides = 12): void {
    const p0 = sub(c, mul(norm(w), h / 2));
    const p1 = add(c, mul(norm(w), h / 2));
    const ww = norm(w);
    const a = norm(cross(ww, Math.abs(ww[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const b = cross(ww, a);
    this.surface(
      (u, v) => {
        const ph = u * Math.PI * 2;
        // v: 0..0.2 아래 뚜껑, 0.2..0.8 옆, 0.8..1 위 뚜껑
        let rad = r;
        let at = p0;
        if (v < 0.2) rad = (r * v) / 0.2;
        else if (v > 0.8) {
          rad = (r * (1 - v)) / 0.2;
          at = p1;
        } else at = add(p0, mul(sub(p1, p0), (v - 0.2) / 0.6));
        return add(at, add(mul(a, rad * Math.cos(ph)), mul(b, rad * Math.sin(ph))));
      },
      sides,
      5,
      color,
    );
  }
  torus(c: V3, w: V3, R: number, r: number, color: V3): void {
    const ww = norm(w);
    const a = norm(cross(ww, Math.abs(ww[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const b = cross(ww, a);
    this.surface(
      (u, v) => {
        const p = u * Math.PI * 2;
        const q = v * Math.PI * 2;
        const ring = add(mul(a, Math.cos(p)), mul(b, Math.sin(p)));
        return add(c, add(mul(ring, R + r * Math.cos(q)), mul(ww, r * Math.sin(q))));
      },
      24,
      8,
      color,
    );
  }
  done(): Mesh {
    return { pos: Float32Array.from(this.pos), nrm: Float32Array.from(this.nrm), col: Float32Array.from(this.col), idx: Uint32Array.from(this.idx) };
  }
}

const randDir = (r: () => number): V3 => {
  const z = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(1 - z * z);
  return [s * Math.cos(a), s * Math.sin(a), z];
};
const frame = (w: V3): [V3, V3, V3] => {
  const ww = norm(w);
  const a = norm(cross(ww, Math.abs(ww[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return [a, cross(ww, a), ww];
};

interface Blob {
  c: V3;
  r: number;
}

/** 세포 안 빈자리 찾기 — inside(p)가 참이고 blobs와 안 겹치는 곳 */
function place(r: () => number, inside: (p: V3) => boolean, blobs: Blob[], rad: number, box: V3, tries = 400): V3 | null {
  for (let k = 0; k < tries; k++) {
    const p: V3 = [(r() * 2 - 1) * box[0], (r() * 2 - 1) * box[1], (r() * 2 - 1) * box[2]];
    if (!inside(p)) continue;
    if (blobs.some((b) => Math.hypot(...sub(p, b.c)) < b.r + rad)) continue;
    return p;
  }
  return null;
}

/** 세포 하나의 소기관별 그물 */
export function buildCell(kind: CellKind): Record<string, Mesh> {
  const r = rng(kind === "animal" ? 7 : kind === "plant" ? 11 : 13);
  const out: Record<string, Builder> = {};
  const B = (id: string) => (out[id] ??= new Builder());
  const C = (id: string, t = 0): V3 => {
    const c = hex(ORGANELLES[id]!.color);
    return t >= 0 ? (c.map((x) => x + (1 - x) * t) as V3) : (c.map((x) => x * (1 + t)) as V3);
  };
  const blobs: Blob[] = [];

  if (kind === "bacterium") {
    const L = 0.85;
    const R0 = 0.42;
    const p0: V3 = [-L, 0, 0];
    const p1: V3 = [L, 0, 0];
    B("capsule").capsule([-L - 0.04, 0, 0], [L + 0.04, 0, 0], R0 + 0.1, C("capsule"), 28);
    B("wall").capsule(p0, p1, R0, C("wall"), 28);
    B("membrane").capsule(p0, p1, R0 - 0.035, C("membrane"), 28);
    const inside = (p: V3) => {
      const x = Math.max(-L, Math.min(L, p[0]));
      return Math.hypot(p[0] - x, p[1], p[2]) < R0 - 0.07;
    };
    // 핵양체 — 가운데에서 뭉친 긴 DNA
    const pts: V3[] = [];
    let p: V3 = [0, 0, 0];
    let d: V3 = [1, 0, 0];
    for (let i = 0; i < 520; i++) {
      d = norm(add(mul(d, 0.85), mul(randDir(r), 0.5)));
      let q = add(p, mul(d, 0.035));
      // 가운데 타원 안에 머물게
      const k = (q[0] / 0.5) ** 2 + (q[1] / 0.22) ** 2 + (q[2] / 0.22) ** 2;
      if (k > 1) {
        d = norm(sub([0, 0, 0], q));
        q = add(p, mul(d, 0.035));
      }
      p = q;
      pts.push(p);
    }
    B("nucleoid").tube(pts, 0.011, C("nucleoid"), 5);
    blobs.push({ c: [0, 0, 0], r: 0.3 });
    for (let i = 0; i < 3; i++) {
      const c = place(r, inside, blobs, 0.08, [L + 0.3, R0, R0]);
      if (!c) continue;
      B("plasmid").torus(c, randDir(r), 0.055, 0.011, C("plasmid"));
      blobs.push({ c, r: 0.07 });
    }
    for (let i = 0; i < 260; i++) {
      const c = place(r, inside, blobs, 0.012, [L + 0.4, R0, R0], 60);
      if (c) B("ribo").ellipsoid(c, [0.017, 0.017, 0.017], C("ribo", r() * 0.25), undefined, 4);
    }
    // 편모 — 한쪽 끝에서 나선으로
    const fl: V3[] = [];
    for (let i = 0; i <= 160; i++) {
      const s = i / 160;
      const x = L + R0 + s * 1.5;
      const amp = 0.13 * Math.min(1, s * 5);
      fl.push([x, amp * Math.cos(s * Math.PI * 2 * 4.2), amp * Math.sin(s * Math.PI * 2 * 4.2)]);
    }
    B("flagellum").tube(fl, 0.016, C("flagellum"), 6);
    B("flagellum").cylinder([L + R0 - 0.01, 0, 0], [1, 0, 0], 0.045, 0.06, C("flagellum", -0.2));
    // 선모
    for (let i = 0; i < 26; i++) {
      const x = (r() * 2 - 1) * L;
      const a = r() * Math.PI * 2;
      const base: V3 = [x, R0 * Math.cos(a), R0 * Math.sin(a)];
      const dir: V3 = [(r() - 0.5) * 0.4, Math.cos(a), Math.sin(a)];
      const len = 0.16 + r() * 0.14;
      B("pili").tube([base, add(base, mul(norm(dir), len * 0.5)), add(base, mul(norm(dir), len))], 0.0055, C("pili"), 4);
    }
  } else {
    const plant = kind === "plant";
    const cellR: V3 = plant ? [1.3, 0.92, 0.82] : [1.05, 0.88, 0.95];
    if (plant) {
      B("wall").superEllipsoid([0, 0, 0], cellR, 5, C("wall"));
      B("membrane").superEllipsoid([0, 0, 0], mul(cellR, 0.955) as V3, 5, C("membrane"));
    } else {
      B("membrane").ellipsoid([0, 0, 0], cellR, C("membrane"), undefined, 32, (th, ph) => 1 + 0.035 * Math.sin(3 * th) * Math.cos(2 * ph) + 0.02 * Math.sin(5 * ph + th));
    }
    // 식물 세포벽은 초타원체 |x/a|⁵ + |y/b|⁵ + |z/c|⁵ = 1 (둥근 상자)
    const inner = (p: V3, k = 0.88) => (plant ? (Math.abs(p[0] / cellR[0]) ** 5 + Math.abs(p[1] / cellR[1]) ** 5 + Math.abs(p[2] / cellR[2]) ** 5) ** 0.2 < k : (p[0] / cellR[0]) ** 2 + (p[1] / cellR[1]) ** 2 + (p[2] / cellR[2]) ** 2 < k * k);
    // 핵
    const nc: V3 = plant ? [-0.72, 0.22, -0.34] : [-0.12, 0.06, 0];
    const nr = plant ? 0.24 : 0.34;
    B("nucleus").ellipsoid(nc, [nr, nr * 0.95, nr * 0.97], C("nucleus"), undefined, 26);
    // 핵공 (핵막의 작은 구멍 — 어두운 점)
    for (let i = 0; i < 46; i++) {
      const d = randDir(r);
      B("nucleus").ellipsoid(add(nc, mul(d, nr * 0.985)), [0.012, 0.012, 0.012], C("nucleus", -0.45), undefined, 4);
    }
    B("nucleolus").ellipsoid(add(nc, [0.05 * nr, 0.1 * nr, 0.15 * nr]), [nr * 0.34, nr * 0.32, nr * 0.33], C("nucleolus"), undefined, 14);
    blobs.push({ c: nc, r: nr + (plant ? 0.1 : 0.2) });
    if (plant) {
      const vc: V3 = [0.18, -0.04, 0];
      B("vacuole").superEllipsoid(vc, [0.82, 0.58, 0.52], 3, C("vacuole"), 22);
      blobs.push({ c: vc, r: 0.0 });
    }
    const inVac = (p: V3) => plant && ((p[0] - 0.18) / 0.88) ** 2 + ((p[1] + 0.04) / 0.64) ** 2 + (p[2] / 0.58) ** 2 < 1;
    const free = (p: V3) => inner(p) && !inVac(p);
    // 거친면 소포체 — 핵을 감싸는 겹겹의 주름진 막 + 리보솜
    const erSide: V3 = plant ? [0.6, -0.4, -0.3] : [0.5, -0.55, 0.2];
    const erLayers = plant ? 3 : 4;
    for (let k = 0; k < erLayers; k++) {
      const rad = nr + 0.07 + k * 0.055;
      const fr = frame(erSide);
      const sheet = (off: number) => (u: number, v: number): V3 => {
        const th = 0.35 + u * (plant ? 0.75 : 1.05);
        const ph = -1.0 + v * (plant ? 1.6 : 2.2);
        const wob = 1 + 0.06 * Math.sin(ph * 5 + k) * Math.sin(th * 4);
        const l: V3 = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
        return add(nc, mul(add(add(mul(fr[0], l[0]), mul(fr[1], l[1])), mul(fr[2], l[2])), rad * wob + off));
      };
      B("roughER").surface(sheet(0.009), 24, 22, C("roughER"));
      B("roughER").surface(sheet(-0.009), 24, 22, C("roughER", -0.15));
      for (let q = 0; q < (plant ? 30 : 45); q++) {
        const p = sheet(0.02)(r(), r());
        if (inner(p)) B("roughER").ellipsoid(p, [0.011, 0.011, 0.011], C("ribo"), undefined, 4);
      }
    }
    // 매끈면 소포체 — 관 그물
    const sc: V3 = add(nc, mul(norm(erSide), nr + 0.34));
    for (let k = 0; k < (plant ? 6 : 10); k++) {
      const pts: V3[] = [];
      let p: V3 = add(sc, mul(randDir(r), 0.1));
      let d = randDir(r);
      for (let i = 0; i < 26; i++) {
        d = norm(add(mul(d, 0.8), mul(randDir(r), 0.45)));
        const q = add(p, mul(d, 0.028));
        if (!free(q)) d = norm(sub(sc, p));
        p = add(p, mul(d, 0.028));
        pts.push(p);
      }
      B("smoothER").tube(pts, 0.017, C("smoothER"), 6);
    }
    blobs.push({ c: sc, r: 0.16 });
    // 골지체 — 휘어진 납작 주머니 5장 + 소포
    const gc: V3 = plant ? [-0.35, -0.55, 0.3] : [0.48, 0.34, 0.08];
    const gw = norm(plant ? [0.3, 1, 0.2] : [0.6, 0.7, 0.2]);
    const gf = frame(gw);
    const sizes = [1, 0.95, 0.86, 0.76, 0.64];
    sizes.forEach((s, k) => {
      const off = (k - 2) * 0.042;
      const a = 0.2 * s * (plant ? 0.8 : 1);
      B("golgi").surface(
        (u, v) => {
          const ph = u * Math.PI * 2;
          const th = v * Math.PI;
          const x = a * Math.sin(th) * Math.cos(ph);
          const y = a * 0.62 * Math.sin(th) * Math.sin(ph);
          const z = 0.014 * Math.cos(th) + off - 1.6 * (x * x + y * y);
          return add(gc, add(add(mul(gf[0], x), mul(gf[1], y)), mul(gf[2], z)));
        },
        26,
        8,
        C("golgi", k % 2 ? 0.12 : 0),
      );
    });
    for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI * 2;
      const p = add(gc, add(add(mul(gf[0], Math.cos(a) * 0.26), mul(gf[1], Math.sin(a) * 0.17)), mul(gf[2], (r() - 0.5) * 0.15 - 0.05)));
      B("golgi").ellipsoid(p, [0.026, 0.026, 0.026], C("golgi", 0.2), undefined, 6);
    }
    blobs.push({ c: gc, r: 0.27 });
    // 미토콘드리아 — 캡슐 + 안쪽 크리스타(잘라 보면 보인다)
    const nm = plant ? 6 : 9;
    for (let i = 0; i < nm; i++) {
      const c = place(r, (p) => free(p) && inner(p, 0.8), blobs, 0.17, cellR);
      if (!c) continue;
      const w = randDir(r);
      const len = 0.1 + r() * 0.06;
      const rad = 0.06;
      B("mito").capsule(sub(c, mul(w, len)), add(c, mul(w, len)), rad, C("mito"), 14);
      const f = frame(w);
      for (let q = -2; q <= 2; q++) {
        const pc = add(c, mul(w, (q * len) / 2.6));
        B("mito").ellipsoid(pc, [rad * 0.82, rad * 0.82, 0.008], C("mito", -0.3), f, 8);
      }
      blobs.push({ c, r: len + rad });
    }
    if (plant) {
      // 엽록체 — 가장자리 세포질에 납작한 타원체, 안에 그라나 (틸라코이드 원반 더미)
      for (let i = 0; i < 11; i++) {
        const c = place(r, (p) => free(p) && inner(p, 0.8) && !inner(p, 0.6), blobs, 0.17, cellR);
        if (!c) continue;
        const f = frame(randDir(r));
        B("chloro").ellipsoid(c, [0.17, 0.1, 0.075], C("chloro", 0.15), f, 14);
        for (let g = 0; g < 4; g++) {
          const gp = add(c, add(mul(f[0], (g - 1.5) * 0.07), mul(f[1], (g % 2 ? 0.025 : -0.02))));
          for (let s = 0; s < 4; s++) B("chloro").cylinder(add(gp, mul(f[2], (s - 1.5) * 0.013)), f[2], 0.028, 0.009, C("chloro", -0.35), 10);
        }
        blobs.push({ c, r: 0.18 });
      }
    } else {
      // 리소좀
      for (let i = 0; i < 6; i++) {
        const c = place(r, (p) => free(p) && inner(p, 0.85), blobs, 0.06, cellR);
        if (!c) continue;
        B("lyso").ellipsoid(c, [0.05, 0.05, 0.05], C("lyso"), undefined, 10);
        blobs.push({ c, r: 0.06 });
      }
      // 중심체 — 서로 수직인 중심립 둘 (미세소관 세 쌍둥이 9개)
      const cc: V3 = [0.12, -0.42, -0.28];
      for (const w of [
        [0, 0, 1],
        [1, 0, 0],
      ] as V3[]) {
        const f = frame(w);
        const shift = mul(f[0], w[2] ? 0 : 0.07);
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2;
          const pc = add(add(cc, shift), add(mul(f[0], 0.032 * Math.cos(a)), mul(f[1], 0.032 * Math.sin(a))));
          B("centro").cylinder(pc, f[2], 0.0075, 0.12, C("centro"), 6);
        }
      }
      blobs.push({ c: cc, r: 0.12 });
      // 세포 골격 — 중심체에서 뻗는 미세소관
      for (let i = 0; i < 30; i++) {
        const d = randDir(r);
        const pts: V3[] = [];
        let p = cc;
        let dd = d;
        for (let s = 0; s < 40; s++) {
          dd = norm(add(mul(dd, 0.92), mul(randDir(r), 0.12)));
          const q = add(p, mul(dd, 0.03));
          if (!inner(q, 0.95)) break;
          p = q;
          pts.push(p);
        }
        if (pts.length > 3) B("cyto").tube([cc, ...pts], 0.0045, C("cyto"), 4);
      }
    }
    // 자유 리보솜
    for (let i = 0; i < (plant ? 160 : 240); i++) {
      const c = place(r, free, blobs, 0.012, cellR, 40);
      if (c) B("ribo").ellipsoid(c, [0.014, 0.014, 0.014], C("ribo", r() * 0.3), undefined, 4);
    }
  }
  const res: Record<string, Mesh> = {};
  for (const [k, b] of Object.entries(out)) {
    // 세균은 편모까지 한가운데 오게 왼쪽으로 옮긴다
    if (kind === "bacterium") for (let i = 0; i < b.pos.length; i += 3) b.pos[i]! -= 0.62;
    res[k] = b.done();
  }
  return res;
}

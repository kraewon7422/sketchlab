import { expand, fcc, type Site, type Structure, type V3 } from "./lattice";

/**
 * 결정 구조 자료 — 격자 상수(Å)와 분수 좌표는 실험값.
 * 출처는 구조마다 주석으로 (대부분 R. W. G. Wyckoff, "Crystal Structures" 2판, 1963 과
 * Materials Project / ICSD 항목의 실험 격자 상수). 반지름은 Shannon(1976) 이온 반지름·금속 반지름.
 */

const cubic = (a: number) => ({ a, b: a, c: a, alpha: 90, beta: 90, gamma: 90 });
const hex = (a: number, c: number) => ({ a, b: a, c, alpha: 90, beta: 90, gamma: 120 });
const tetra = (a: number, c: number) => ({ a, b: a, c, alpha: 90, beta: 90, gamma: 90 });

// ─────────────────────────────────────────── 기본 결정

/** 암염 NaCl, Fm3̄m, a = 5.6402 Å (Wyckoff 1963; mp-22862). Na–Cl = a/2 = 2.82 Å */
export const NACL: Structure = {
  cell: cubic(5.6402),
  sites: [...fcc("Na", [0, 0, 0]), ...fcc("Cl", [0.5, 0, 0])],
  bonds: [["Na", "Cl", 3.0]],
  radius: { Na: 1.02, Cl: 1.81 },
  poly: [["Cl", "Na", 3.0]],
};

/** 염화 세슘 CsCl, Pm3̄m, a = 4.123 Å (Wyckoff 1963). Cs–Cl = a√3/2 = 3.57 Å, 배위수 8 */
export const CSCL: Structure = {
  cell: cubic(4.123),
  sites: [
    { el: "Cs", f: [0, 0, 0] },
    { el: "Cl", f: [0.5, 0.5, 0.5] },
  ],
  bonds: [["Cs", "Cl", 3.7]],
  radius: { Cs: 1.74, Cl: 1.81 },
  poly: [["Cl", "Cs", 3.7]],
};

/** 다이아몬드 C, Fd3̄m, a = 3.5668 Å (Wyckoff 1963). C–C = a√3/4 = 1.545 Å */
export const DIAMOND: Structure = {
  cell: cubic(3.5668),
  sites: [...fcc("C", [0, 0, 0]), ...fcc("C", [0.25, 0.25, 0.25])],
  bonds: [["C", "C", 1.7]],
  radius: { C: 0.77 },
};

/** 규소 Si, 다이아몬드 구조, a = 5.4310 Å (NIST SRM 640). Si–Si = 2.352 Å */
export const SILICON: Structure = {
  cell: cubic(5.431),
  sites: [...fcc("Si", [0, 0, 0]), ...fcc("Si", [0.25, 0.25, 0.25])],
  bonds: [["Si", "Si", 2.5]],
  radius: { Si: 1.17 },
};

/** 구리 Cu, 면심 입방(fcc), a = 3.6149 Å (Wyckoff 1963). Cu–Cu = a/√2 = 2.556 Å, 배위수 12 */
export const COPPER: Structure = {
  cell: cubic(3.6149),
  sites: fcc("Cu", [0, 0, 0]),
  bonds: [],
  radius: { Cu: 1.28 },
};

/** α-철 Fe, 체심 입방(bcc), a = 2.8665 Å (Wyckoff 1963). Fe–Fe = a√3/2 = 2.482 Å, 배위수 8 */
export const IRON: Structure = {
  cell: cubic(2.8665),
  sites: [
    { el: "Fe", f: [0, 0, 0] },
    { el: "Fe", f: [0.5, 0.5, 0.5] },
  ],
  bonds: [],
  radius: { Fe: 1.24 },
};

/** 마그네슘 Mg, 육방 조밀(hcp) P6₃/mmc, a = 3.2094, c = 5.2105 Å (Wyckoff 1963). c/a = 1.624 */
export const MAGNESIUM: Structure = {
  cell: hex(3.2094, 5.2105),
  sites: [
    { el: "Mg", f: [1 / 3, 2 / 3, 0.25] },
    { el: "Mg", f: [2 / 3, 1 / 3, 0.75] },
  ],
  bonds: [],
  radius: { Mg: 1.6 },
};

/** 섬아연석 ZnS (zinc blende), F4̄3m, a = 5.4093 Å (Wyckoff 1963). Zn–S = 2.342 Å */
export const ZNS: Structure = {
  cell: cubic(5.4093),
  sites: [...fcc("Zn", [0, 0, 0]), ...fcc("S", [0.25, 0.25, 0.25])],
  bonds: [["Zn", "S", 2.5]],
  radius: { Zn: 0.6, S: 1.84 },
  poly: [["S", "Zn", 2.5]],
};

/** 형석 CaF₂, Fm3̄m, a = 5.4626 Å (Wyckoff 1963). Ca–F = a√3/4 = 2.365 Å (Ca 8배위, F 4배위) */
export const CAF2: Structure = {
  cell: cubic(5.4626),
  sites: [...fcc("Ca", [0, 0, 0]), ...fcc("F", [0.25, 0.25, 0.25]), ...fcc("F", [0.75, 0.75, 0.75])],
  bonds: [["Ca", "F", 2.5]],
  radius: { Ca: 1.12, F: 1.31 },
  poly: [["F", "Ca", 2.5]],
};

/** 흑연 C, P6₃/mmc, a = 2.464, c = 6.711 Å (Trucano & Chen, Nature 258, 136 (1975)). C–C 1.42 Å, 층간 3.35 Å */
export const GRAPHITE: Structure = {
  cell: hex(2.464, 6.711),
  sites: [
    { el: "C", f: [0, 0, 0.25] },
    { el: "C", f: [0, 0, 0.75] },
    { el: "C", f: [1 / 3, 2 / 3, 0.25] },
    { el: "C", f: [2 / 3, 1 / 3, 0.75] },
  ],
  bonds: [["C", "C", 1.6]],
  radius: { C: 0.77 },
};

/** 그래핀 — 흑연 한 층 (a = 2.46 Å) */
export const GRAPHENE: Structure = {
  cell: hex(2.464, 6.711),
  sites: [
    { el: "C", f: [0, 0, 0] },
    { el: "C", f: [1 / 3, 2 / 3, 0] },
  ],
  bonds: [["C", "C", 1.6]],
  radius: { C: 0.77 },
  sheet: true,
};

// ─────────────────────────────────────────── 금속 화합물 · 산화물

/** 산화 마그네슘 MgO (암염형), a = 4.2112 Å (Wyckoff 1963). Mg–O = 2.106 Å */
export const MGO: Structure = {
  cell: cubic(4.2112),
  sites: [...fcc("Mg", [0, 0, 0]), ...fcc("O", [0.5, 0.5, 0.5])],
  bonds: [["Mg", "O", 2.3]],
  radius: { Mg: 0.72, O: 1.4 },
  poly: [["O", "Mg", 2.3]],
};

/**
 * 루틸 TiO₂, P4₂/mnm, a = 4.5937, c = 2.9587 Å, u = 0.30478
 * (Burdett et al., J. Am. Chem. Soc. 109, 3639 (1987)). Ti–O 1.95 Å ×4, 1.98 Å ×2 (팔면체)
 */
const U_RUTILE = 0.30478;
export const RUTILE: Structure = {
  cell: tetra(4.5937, 2.9587),
  sites: [
    { el: "Ti", f: [0, 0, 0] },
    { el: "Ti", f: [0.5, 0.5, 0.5] },
    { el: "O", f: [U_RUTILE, U_RUTILE, 0] },
    { el: "O", f: [1 - U_RUTILE, 1 - U_RUTILE, 0] },
    { el: "O", f: [0.5 + U_RUTILE, 0.5 - U_RUTILE, 0.5] },
    { el: "O", f: [0.5 - U_RUTILE, 0.5 + U_RUTILE, 0.5] },
  ],
  bonds: [["Ti", "O", 2.1]],
  radius: { Ti: 0.605, O: 1.4 },
  poly: [["Ti", "O", 2.1]],
  complete: ["Ti"],
};

/**
 * 페로브스카이트 CaTiO₃ — 이상화한 입방 구조 (Pm3̄m). 실제 CaTiO₃는 팔면체가 기울어진 사방정계(Pbnm)라
 * 유사 입방 격자 상수 a ≈ 3.82 Å을 썼다 (Sasaki et al., Acta Cryst. C43, 1668 (1987)의 세포를 입방으로 환산).
 */
export const PEROVSKITE: Structure = {
  cell: cubic(3.82),
  sites: [
    { el: "Ca", f: [0, 0, 0] },
    { el: "Ti", f: [0.5, 0.5, 0.5] },
    { el: "O", f: [0.5, 0.5, 0] },
    { el: "O", f: [0.5, 0, 0.5] },
    { el: "O", f: [0, 0.5, 0.5] },
  ],
  bonds: [["Ti", "O", 2.0]],
  radius: { Ca: 1.34, Ti: 0.605, O: 1.4 },
  poly: [["Ti", "O", 2.0]],
};

// ─────────────────────────────────────────── 압전체

/**
 * 티탄산 바륨 BaTiO₃ — 상온 정방정(P4mm), a = 3.992, c = 4.036 Å (c/a = 1.011; Kwei et al., J. Phys. Chem. 97, 2368 (1993)).
 * Ba를 원점에 두고 Ti는 +c, O는 −c 쪽으로 조금 밀려 있다 (Δz ≈ +0.015, −0.024, −0.015 — Shirane et al., Phys. Rev. 105, 856 (1957)의 근삿값).
 * 그래서 Ti–O가 1.85 / 2.00(×4) / 2.18 Å로 갈라지고, 양·음 전하 중심이 어긋나 자발 분극 Ps ≈ 26 μC/cm²가 생긴다.
 */
export const BATIO3: Structure = {
  cell: tetra(3.992, 4.036),
  sites: [
    { el: "Ba", f: [0, 0, 0] },
    { el: "Ti", f: [0.5, 0.5, 0.5], dz: 0.015 },
    { el: "O", f: [0.5, 0.5, 0], dz: -0.024 },
    { el: "O", f: [0.5, 0, 0.5], dz: -0.015 },
    { el: "O", f: [0, 0.5, 0.5], dz: -0.015 },
  ],
  bonds: [["Ti", "O", 2.3]],
  radius: { Ba: 1.61, Ti: 0.605, O: 1.4 },
  poly: [["Ti", "O", 2.3]],
};

/**
 * PZT Pb(Zr₀.₅₂Ti₀.₄₈)O₃ — 상경계(MPB) 바로 옆 정방정 P4mm, a ≈ 4.04, c ≈ 4.14 Å
 * (Noheda et al., Phys. Rev. B 61, 8687 (2000)). B 자리는 Zr 52 % / Ti 48 %가 무작위로 섞여 있어 반반 색으로 그렸다.
 * 변위(B +0.015c, O −0.045c)는 PbTiO₃보다 작게 잡은 근삿값.
 */
export const PZT: Structure = {
  cell: tetra(4.04, 4.14),
  sites: [
    { el: "Pb", f: [0, 0, 0] },
    { el: "Zr", alt: "Ti", occ: 0.52, f: [0.5, 0.5, 0.5], dz: 0.015 },
    { el: "O", f: [0.5, 0.5, 0], dz: -0.045 },
    { el: "O", f: [0.5, 0, 0.5], dz: -0.045 },
    { el: "O", f: [0, 0.5, 0.5], dz: -0.045 },
  ],
  bonds: [["Zr", "O", 2.4]],
  radius: { Pb: 1.49, Zr: 0.72, Ti: 0.605, O: 1.4 },
  poly: [["Zr", "O", 2.4]],
};

/**
 * α-석영 SiO₂, P3₂21 (왼손 나선), a = 4.9134, c = 5.4052 Å
 * Si (0.4697, 0, 0), O (0.4135, 0.2669, 0.1191) — Levien, Prewitt & Weidner, Am. Mineral. 65, 920 (1980).
 * Si–O 1.605 / 1.613 Å, SiO₄ 사면체가 c축을 따라 나선으로 이어진다 (그래서 거울상 결정이 있다).
 */
const Q_OPS: Array<(p: V3) => V3> = [
  ([x, y, z]) => [x, y, z],
  ([x, y, z]) => [-y, x - y, z + 2 / 3],
  ([x, y, z]) => [-x + y, -x, z + 1 / 3],
  ([x, y, z]) => [x - y, -y, -z],
  ([x, y, z]) => [-x, -x + y, -z + 1 / 3],
  ([x, y, z]) => [y, x, -z + 2 / 3],
];
export const QUARTZ: Structure = {
  cell: hex(4.9134, 5.4052),
  sites: [...expand("Si", [0.4697, 0, 0], Q_OPS), ...expand("O", [0.4135, 0.2669, 0.1191], Q_OPS)],
  bonds: [["Si", "O", 1.8]],
  radius: { Si: 0.26, O: 1.35 },
  poly: [["Si", "O", 1.8]],
  complete: ["Si"],
};

/** 우르차이트(P6₃mc) 만들기 — A (1/3,2/3,0), (2/3,1/3,1/2); B는 c축으로 u만큼 위 */
function wurtzite(A: string, B: string, u: number): Site[] {
  return [
    { el: A, f: [1 / 3, 2 / 3, 0] },
    { el: A, f: [2 / 3, 1 / 3, 0.5] },
    { el: B, f: [1 / 3, 2 / 3, u] },
    { el: B, f: [2 / 3, 1 / 3, 0.5 + u] },
  ];
}

/** 산화 아연 ZnO (우르차이트), a = 3.2498, c = 5.2066 Å, u = 0.3819 (Kisi & Elcombe, Acta Cryst. C45, 1867 (1989)). Zn–O ≈ 1.97–1.99 Å */
export const ZNO: Structure = {
  cell: hex(3.2498, 5.2066),
  sites: wurtzite("Zn", "O", 0.3819),
  bonds: [["Zn", "O", 2.1]],
  radius: { Zn: 0.6, O: 1.38 },
  poly: [["Zn", "O", 2.1]],
  complete: ["Zn"],
};

/** 질화 알루미늄 AlN (우르차이트), a = 3.1114, c = 4.9792 Å, u = 0.3821 (Schulz & Thiemann, Solid State Commun. 23, 815 (1977)). Al–N ≈ 1.89 Å */
export const ALN: Structure = {
  cell: hex(3.1114, 4.9792),
  sites: wurtzite("Al", "N", 0.3821),
  bonds: [["Al", "N", 2.0]],
  radius: { Al: 0.39, N: 1.46 },
  poly: [["Al", "N", 2.0]],
  complete: ["Al"],
};

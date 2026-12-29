import type { PolymerId } from "./chains";
import * as X from "./crystals";
import type { Structure } from "./lattice";

/**
 * 재료·결정 목록 — 이름·화학식·2D/3D·짧은 설명·쓰임·핵심 성질·출처.
 * 3D가 필요한 것(입체 결정·골격·사슬)과 2D로 충분한 것(타일링·층·반복 단위)을 나눠 둔다.
 */

export type Cat = "crystal" | "compound" | "piezo" | "frame" | "polymer" | "quasi";

export const CATS: Array<{ id: Cat; ko: string; en: string }> = [
  { id: "crystal", ko: "결정 구조", en: "Crystals" },
  { id: "compound", ko: "금속 화합물", en: "Metal compounds" },
  { id: "piezo", ko: "압전체", en: "Piezoelectrics" },
  { id: "frame", ko: "MOF · COF", en: "MOF · COF" },
  { id: "polymer", ko: "고분자", en: "Polymers" },
  { id: "quasi", ko: "준결정", en: "Quasicrystals" },
];

export type View =
  | { t: "crystal"; st: Structure }
  | { t: "frame"; f: "mof5" | "zif8" | "mackay" }
  | { t: "cof"; k: "cof1" | "cof5" }
  | { t: "polymer"; id: PolymerId }
  | { t: "penrose" };

/** 압전 자료 — d (pC/N = pm/V), 영률 Y (GPa, 그림 변형용 근삿값), 항전기장 Ec·최대 전기장 (kV/mm), 자발 분극 Ps (μC/cm²) */
export interface Piezo {
  /** 누르는 축: 0 = a (석영 d₁₁), 2 = c (d₃₃) */
  axis: 0 | 2;
  d: number;
  dName: string;
  Y: number;
  Emax: number;
  /** 강유전체면 Ec (이보다 센 반대 전기장에서 분극이 뒤집힌다) */
  Ec?: number;
  Ps?: number;
  src: string;
}

export interface Fact {
  ko: string;
  en: string;
  v: string;
  vEn?: string;
}

export interface Entry {
  id: string;
  cats: Cat[];
  ko: string;
  en: string;
  /** 화학식 (유니코드 아래첨자) */
  formula: string;
  dim: "3D" | "2D" | "2D · 3D";
  view: View;
  /** 모식도 (원자 자리는 근사) */
  schematic?: boolean;
  desc: { ko: string; en: string };
  facts: Fact[];
  piezo?: Piezo;
  src: string;
}

/** 이름(한·영) + 값 (값에 한국어가 있으면 영어 값도) */
const f = (ko: string, en: string, v: string, vEn?: string): Fact => ({ ko, en, v, ...(vEn ? { vEn } : {}) });

export const ENTRIES: Entry[] = [
  // ── 결정 구조
  {
    id: "nacl", cats: ["crystal"], ko: "염화 나트륨 (암염)", en: "Sodium chloride (rock salt)", formula: "NaCl", dim: "3D", view: { t: "crystal", st: X.NACL },
    desc: { ko: "Na⁺와 Cl⁻가 번갈아 놓인 두 면심 입방 격자. 이온마다 반대 이온 6개가 팔면체로 둘러싼다.", en: "Two interpenetrating fcc lattices of Na⁺ and Cl⁻; each ion sits in an octahedron of 6 counter-ions." },
    facts: [f("공간군", "Space group", "Fm3̄m"), f("격자 상수", "Lattice constant", "a = 5.640 Å"), f("배위수", "Coordination", "6 : 6"), f("쓰임", "Uses", "소금·X선 분광 결정", "Table salt, X-ray analyser crystals")],
    src: "Wyckoff, Crystal Structures (1963); Materials Project mp-22862",
  },
  {
    id: "cscl", cats: ["crystal"], ko: "염화 세슘", en: "Caesium chloride", formula: "CsCl", dim: "3D", view: { t: "crystal", st: X.CSCL },
    desc: { ko: "정육면체 꼭짓점에 Cl⁻, 가운데에 Cs⁺ (단순 입방 둘이 겹침 — 체심 입방이 아니다). 큰 양이온이라 배위수 8.", en: "Cl⁻ at the cube corners, Cs⁺ at the centre (two interpenetrating simple cubic lattices, not bcc). The large cation takes 8 neighbours." },
    facts: [f("공간군", "Space group", "Pm3̄m"), f("격자 상수", "Lattice constant", "a = 4.123 Å"), f("배위수", "Coordination", "8 : 8"), f("반지름비", "Radius ratio", "r₊/r₋ = 0.96 > 0.732")],
    src: "Wyckoff (1963)",
  },
  {
    id: "diamond", cats: ["crystal"], ko: "다이아몬드", en: "Diamond", formula: "C", dim: "3D", view: { t: "crystal", st: X.DIAMOND },
    desc: { ko: "sp³ 탄소가 정사면체로 4개씩 결합한 3차원 그물. 가장 단단하고 열전도도가 가장 높은 물질 중 하나.", en: "A 3D network of sp³ carbons, each bonded to four in a tetrahedron. Hardest natural material, record thermal conductivity." },
    facts: [f("공간군", "Space group", "Fd3̄m"), f("격자 상수", "Lattice constant", "a = 3.567 Å"), f("C–C", "C–C", "1.545 Å, 109.5°"), f("쓰임", "Uses", "절삭 공구·방열판", "Cutting tools, heat spreaders")],
    src: "Wyckoff (1963)",
  },
  {
    id: "graphite", cats: ["crystal"], ko: "흑연", en: "Graphite", formula: "C", dim: "3D", view: { t: "crystal", st: X.GRAPHITE },
    desc: { ko: "sp² 탄소 벌집 층이 ABAB로 쌓였다. 층 안은 공유 결합, 층 사이(3.35 Å)는 약한 반데르발스 힘이라 잘 미끄러진다.", en: "Honeycomb sp² layers stacked ABAB. Covalent within a layer, weak van der Waals between layers (3.35 Å), so they slide." },
    facts: [f("공간군", "Space group", "P6₃/mmc"), f("격자 상수", "Lattice constants", "a = 2.464, c = 6.711 Å"), f("C–C", "C–C", "1.42 Å"), f("쓰임", "Uses", "연필심·리튬 이온 전지 음극", "Pencils, Li-ion anodes")],
    src: "Trucano & Chen, Nature 258, 136 (1975)",
  },
  {
    id: "graphene", cats: ["crystal"], ko: "그래핀", en: "Graphene", formula: "C", dim: "2D", view: { t: "crystal", st: X.GRAPHENE },
    desc: { ko: "흑연에서 한 층만 떼어 낸 원자 한 겹 두께의 2차원 결정. 전자가 질량 없는 입자처럼 움직인다 (2010 노벨 물리학상).", en: "A single atomic layer peeled from graphite. Electrons behave like massless particles (Nobel Prize in Physics 2010)." },
    facts: [f("격자", "Lattice", "벌집, a = 2.46 Å", "Honeycomb, a = 2.46 Å"), f("C–C", "C–C", "1.42 Å, 120°"), f("성질", "Property", "인장 강도 ≈ 130 GPa", "Tensile strength ≈ 130 GPa")],
    src: "Novoselov et al., Science 306, 666 (2004); Lee et al., Science 321, 385 (2008)",
  },
  {
    id: "si", cats: ["crystal"], ko: "규소", en: "Silicon", formula: "Si", dim: "3D", view: { t: "crystal", st: X.SILICON },
    desc: { ko: "다이아몬드와 같은 구조. 띠틈 1.12 eV의 반도체로, 거의 모든 칩과 태양 전지의 바탕.", en: "Same structure as diamond. A 1.12 eV band-gap semiconductor — the base of almost every chip and solar cell." },
    facts: [f("공간군", "Space group", "Fd3̄m"), f("격자 상수", "Lattice constant", "a = 5.431 Å"), f("Si–Si", "Si–Si", "2.352 Å"), f("띠틈", "Band gap", "1.12 eV (300 K)")],
    src: "NIST SRM 640; Sze, Physics of Semiconductor Devices",
  },
  {
    id: "cu", cats: ["crystal"], ko: "구리 (면심 입방)", en: "Copper (fcc)", formula: "Cu", dim: "3D", view: { t: "crystal", st: X.COPPER },
    desc: { ko: "가장 조밀한 쌓기 중 하나(ABCABC). 원자 하나에 이웃 12개, 공간 채움률 74 %. 미끄럼면이 많아 잘 늘어난다.", en: "Cubic close packing (ABCABC): 12 neighbours, 74 % packing. Many slip planes make it ductile." },
    facts: [f("공간군", "Space group", "Fm3̄m"), f("격자 상수", "Lattice constant", "a = 3.615 Å"), f("배위수", "Coordination", "12"), f("채움률", "Packing", "74 %")],
    src: "Wyckoff (1963)",
  },
  {
    id: "fe", cats: ["crystal"], ko: "철 (체심 입방)", en: "Iron (bcc)", formula: "α-Fe", dim: "3D", view: { t: "crystal", st: X.IRON },
    desc: { ko: "상온의 α-철. 꼭짓점 8개와 몸 가운데 1개. 912 °C 위에서는 면심 입방(γ-철)으로 바뀐다 — 강철 열처리의 바탕.", en: "Room-temperature α-iron: 8 corners plus body centre. Above 912 °C it turns fcc (γ-iron) — the basis of steel heat treatment." },
    facts: [f("공간군", "Space group", "Im3̄m"), f("격자 상수", "Lattice constant", "a = 2.866 Å"), f("배위수", "Coordination", "8"), f("채움률", "Packing", "68 %")],
    src: "Wyckoff (1963)",
  },
  {
    id: "mg", cats: ["crystal"], ko: "마그네슘 (육방 조밀)", en: "Magnesium (hcp)", formula: "Mg", dim: "3D", view: { t: "crystal", st: X.MAGNESIUM },
    desc: { ko: "ABAB로 쌓은 육방 조밀 쌓기. 이웃 12개, 채움률 74 % (면심 입방과 같다). c/a = 1.624 ≈ 이상값 1.633.", en: "Hexagonal close packing (ABAB): 12 neighbours, 74 % — same as fcc. c/a = 1.624, close to the ideal 1.633." },
    facts: [f("공간군", "Space group", "P6₃/mmc"), f("격자 상수", "Lattice constants", "a = 3.209, c = 5.211 Å"), f("배위수", "Coordination", "12"), f("쓰임", "Uses", "가벼운 합금", "Light alloys")],
    src: "Wyckoff (1963)",
  },
  {
    id: "zns", cats: ["crystal", "compound"], ko: "섬아연석", en: "Zinc blende", formula: "ZnS", dim: "3D", view: { t: "crystal", st: X.ZNS },
    desc: { ko: "면심 입방 S²⁻의 사면체 구멍 절반에 Zn²⁺. 다이아몬드 구조에서 원자를 두 종류로 번갈아 바꾼 꼴 — GaAs도 같은 구조.", en: "Zn²⁺ fills half the tetrahedral holes of fcc S²⁻ — diamond with two alternating atoms. GaAs shares it." },
    facts: [f("공간군", "Space group", "F4̄3m"), f("격자 상수", "Lattice constant", "a = 5.409 Å"), f("배위수", "Coordination", "4 : 4"), f("쓰임", "Uses", "형광체·LED (GaAs·GaP)", "Phosphors, LEDs (GaAs, GaP)")],
    src: "Wyckoff (1963)",
  },
  {
    id: "caf2", cats: ["crystal", "compound"], ko: "형석", en: "Fluorite", formula: "CaF₂", dim: "3D", view: { t: "crystal", st: X.CAF2 },
    desc: { ko: "면심 입방 Ca²⁺의 사면체 구멍 8개를 F⁻가 모두 채운다. Ca는 F 8개, F는 Ca 4개에 둘러싸인다.", en: "F⁻ fills all 8 tetrahedral holes of fcc Ca²⁺. Ca has 8 F neighbours, F has 4 Ca." },
    facts: [f("공간군", "Space group", "Fm3̄m"), f("격자 상수", "Lattice constant", "a = 5.463 Å"), f("배위수", "Coordination", "8 : 4"), f("쓰임", "Uses", "자외선 렌즈", "UV optics")],
    src: "Wyckoff (1963)",
  },
  // ── 금속 화합물
  {
    id: "mgo", cats: ["compound"], ko: "산화 마그네슘", en: "Magnesium oxide", formula: "MgO", dim: "3D", view: { t: "crystal", st: X.MGO },
    desc: { ko: "NaCl과 같은 암염형 구조지만 전하가 ±2라 격자 에너지가 훨씬 크다 (녹는점 2852 °C).", en: "Rock-salt structure like NaCl, but ±2 charges give a far larger lattice energy (melting point 2852 °C)." },
    facts: [f("격자 상수", "Lattice constant", "a = 4.211 Å"), f("Mg–O", "Mg–O", "2.106 Å"), f("격자 에너지", "Lattice energy", "≈ 3800 kJ/mol (NaCl은 787)", "≈ 3800 kJ/mol (NaCl: 787)"), f("쓰임", "Uses", "내화물", "Refractories")],
    src: "Wyckoff (1963); CRC Handbook",
  },
  {
    id: "rutile", cats: ["compound"], ko: "이산화 타이타늄 (루틸)", en: "Titanium dioxide (rutile)", formula: "TiO₂", dim: "3D", view: { t: "crystal", st: X.RUTILE },
    desc: { ko: "TiO₆ 팔면체가 c축을 따라 모서리를 나누며 사슬을 만든다. Ti 6배위, O 3배위. 굴절률이 커서 흰 안료로 쓴다.", en: "TiO₆ octahedra share edges in chains along c. Ti is 6-, O 3-coordinate. Its high refractive index makes the whitest pigment." },
    facts: [f("공간군", "Space group", "P4₂/mnm"), f("격자 상수", "Lattice constants", "a = 4.594, c = 2.959 Å"), f("배위수", "Coordination", "6 : 3"), f("굴절률", "Refractive index", "n ≈ 2.6–2.9")],
    src: "Burdett et al., J. Am. Chem. Soc. 109, 3639 (1987)",
  },
  {
    id: "perovskite", cats: ["compound"], ko: "페로브스카이트", en: "Perovskite", formula: "CaTiO₃", dim: "3D", view: { t: "crystal", st: X.PEROVSKITE },
    desc: { ko: "ABO₃: 큰 A 양이온이 꼭짓점, 작은 B가 몸 가운데, O가 면 가운데 → BO₆ 팔면체가 꼭짓점을 나누는 3차원 그물. 이상화한 입방 모형.", en: "ABO₃: large A at the corners, small B at the body centre, O at the face centres — corner-sharing BO₆ octahedra. Idealised cubic model." },
    facts: [f("이상 구조", "Ideal", "Pm3̄m, a ≈ 3.82 Å (유사 입방)", "Pm3̄m, a ≈ 3.82 Å (pseudo-cubic)"), f("실제", "Real CaTiO₃", "사방정 Pbnm (팔면체 기울어짐)", "Orthorhombic Pbnm (tilted octahedra)"), f("관용 인자", "Tolerance factor", "t = (r_A + r_O)/√2(r_B + r_O)"), f("쓰임", "Uses", "태양 전지·초전도체의 뼈대", "Framework of solar cells, superconductors")],
    src: "Sasaki et al., Acta Cryst. C43, 1668 (1987)",
  },
  // ── 압전체
  {
    id: "quartz", cats: ["piezo", "compound"], ko: "α-석영", en: "α-Quartz", formula: "SiO₂", dim: "3D", view: { t: "crystal", st: X.QUARTZ },
    desc: { ko: "SiO₄ 사면체가 꼭짓점 O를 나누며 c축을 따라 나선을 만든다 (오른손·왼손 결정). 대칭 중심이 없어 누르면 전하가 생긴다.", en: "SiO₄ tetrahedra share corners in helices along c (left- and right-handed crystals). No inversion centre, so squeezing makes charge." },
    facts: [f("공간군", "Space group", "P3₂21"), f("격자 상수", "Lattice constants", "a = 4.913, c = 5.405 Å"), f("Si–O", "Si–O", "1.605 / 1.613 Å"), f("쓰임", "Uses", "시계·통신 수정 진동자 (32 768 Hz)", "Clock and radio crystal oscillators (32 768 Hz)")],
    piezo: { axis: 0, d: 2.31, dName: "d₁₁", Y: 78, Emax: 2, src: "Bechmann, Phys. Rev. 110, 1060 (1958)" },
    src: "Levien, Prewitt & Weidner, Am. Mineral. 65, 920 (1980)",
  },
  {
    id: "batio3", cats: ["piezo"], ko: "티탄산 바륨", en: "Barium titanate", formula: "BaTiO₃", dim: "3D", view: { t: "crystal", st: X.BATIO3 },
    desc: { ko: "상온에서 정방정 페로브스카이트. Ti⁴⁺가 산소 팔면체 가운데서 c축으로 조금(≈ 0.1 Å) 비켜 있어 자발 분극이 생긴다 — 강유전체.", en: "Tetragonal perovskite at room temperature. Ti⁴⁺ sits ~0.1 Å off the octahedron centre along c, giving spontaneous polarization — a ferroelectric." },
    facts: [f("공간군", "Space group", "P4mm (상온)", "P4mm (room temp.)"), f("격자 상수", "Lattice constants", "a = 3.992, c = 4.036 Å"), f("퀴리 온도", "Curie temperature", "≈ 120 °C"), f("쓰임", "Uses", "적층 세라믹 축전기 (MLCC)", "Multilayer ceramic capacitors (MLCC)")],
    piezo: { axis: 2, d: 190, dName: "d₃₃", Y: 105, Emax: 1, Ec: 0.2, Ps: 26, src: "Jaffe, Cook & Jaffe, Piezoelectric Ceramics (1971); Merz, Phys. Rev. 91, 513 (1953)" },
    src: "Kwei et al., J. Phys. Chem. 97, 2368 (1993); Shirane et al., Phys. Rev. 105, 856 (1957)",
  },
  {
    id: "pzt", cats: ["piezo"], ko: "PZT (지르콘 티탄산 납)", en: "PZT (lead zirconate titanate)", formula: "Pb(Zr,Ti)O₃", dim: "3D", view: { t: "crystal", st: X.PZT },
    desc: { ko: "B 자리에 Zr과 Ti가 섞인 페로브스카이트. Zr ≈ 52 % 상경계(MPB)에서 분극 방향이 쉽게 바뀌어 압전 계수가 가장 크다. 반반 색 원자 = Zr/Ti 섞인 자리.", en: "A perovskite with Zr and Ti mixed on the B site. At the morphotropic boundary (Zr ≈ 52 %) polarization rotates easily, maximising the response. Half-coloured atoms = mixed Zr/Ti site." },
    facts: [f("조성", "Composition", "Pb(Zr₀.₅₂Ti₀.₄₈)O₃"), f("격자 상수", "Lattice constants", "a ≈ 4.04, c ≈ 4.14 Å"), f("d₃₃", "d₃₃", "≈ 300–600 pC/N (PZT-5A 374, 5H 593)", "≈ 300–600 pC/N (PZT-5A 374, 5H 593)"), f("쓰임", "Uses", "초음파 탐촉자·연료 분사기·스피커", "Ultrasound probes, fuel injectors, buzzers")],
    piezo: { axis: 2, d: 400, dName: "d₃₃", Y: 53, Emax: 3, Ec: 1, Ps: 40, src: "Jaffe, Cook & Jaffe (1971); Morgan/APC PZT-5A·5H datasheets" },
    src: "Noheda et al., Phys. Rev. B 61, 8687 (2000)",
  },
  {
    id: "zno", cats: ["piezo", "compound"], ko: "산화 아연 (우르차이트)", en: "Zinc oxide (wurtzite)", formula: "ZnO", dim: "3D", view: { t: "crystal", st: X.ZNO },
    desc: { ko: "ZnO₄ 사면체가 모두 c축 한쪽을 향하는 육방 구조 → 극성 결정. 뒤집을 수는 없어 강유전체는 아니다. 나노선 발전기로 유명.", en: "Hexagonal, with every ZnO₄ tetrahedron pointing the same way along c — a polar crystal, though not switchable. Famous for nanowire generators." },
    facts: [f("공간군", "Space group", "P6₃mc"), f("격자 상수", "Lattice constants", "a = 3.250, c = 5.207 Å, u = 0.382"), f("Zn–O", "Zn–O", "1.97–1.99 Å"), f("띠틈", "Band gap", "3.37 eV")],
    piezo: { axis: 2, d: 12.4, dName: "d₃₃", Y: 144, Emax: 10, src: "Kobiakov, Solid State Commun. 35, 305 (1980)" },
    src: "Kisi & Elcombe, Acta Cryst. C45, 1867 (1989); Wang & Song, Science 312, 242 (2006)",
  },
  {
    id: "aln", cats: ["piezo", "compound"], ko: "질화 알루미늄", en: "Aluminium nitride", formula: "AlN", dim: "3D", view: { t: "crystal", st: X.ALN },
    desc: { ko: "우르차이트 구조. 압전 계수는 작지만 단단하고 반도체 공정에 잘 맞아 휴대폰의 BAW 필터에 쓴다.", en: "Wurtzite. A small coefficient, but hard and CMOS-compatible — used in phone BAW RF filters." },
    facts: [f("공간군", "Space group", "P6₃mc"), f("격자 상수", "Lattice constants", "a = 3.111, c = 4.979 Å"), f("Al–N", "Al–N", "≈ 1.89 Å"), f("쓰임", "Uses", "RF 필터·MEMS 마이크", "RF filters, MEMS microphones")],
    piezo: { axis: 2, d: 5.5, dName: "d₃₃", Y: 345, Emax: 10, src: "Tsubouchi & Mikoshiba, IEEE Trans. Sonics Ultrason. 32, 634 (1985)" },
    src: "Schulz & Thiemann, Solid State Commun. 23, 815 (1977)",
  },
  {
    id: "pvdf", cats: ["piezo", "polymer"], ko: "PVDF (폴리플루오린화 비닐리덴)", en: "PVDF (polyvinylidene fluoride)", formula: "(C₂H₂F₂)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "pvdf" },
    desc: { ko: "β상은 사슬이 전부 트랜스로 펴져 C–F 쌍극자가 한쪽을 향한다 → 강유전성 고분자. α상(TGTG̅)은 쌍극자가 상쇄된다. 늘이고 전기장으로 정렬(폴링)해 만든다. d₃₃가 음수.", en: "In the β phase the chain is all-trans and every C–F dipole points the same way — a ferroelectric polymer. In α (TGTG̅) they cancel. Made by stretching and poling. d₃₃ is negative." },
    facts: [f("반복 단위", "Repeat unit", "–CH₂–CF₂–"), f("β상", "β phase", "전부 트랜스, Cm2m", "All-trans, Cm2m"), f("d₃₃", "d₃₃", "≈ −20 ~ −33 pC/N"), f("쓰임", "Uses", "유연 센서·수중 청음기·심박 패치", "Flexible sensors, hydrophones, heartbeat patches")],
    piezo: { axis: 2, d: -30, dName: "d₃₃", Y: 2.5, Emax: 100, Ec: 50, Ps: 7, src: "Kawai, Jpn. J. Appl. Phys. 8, 975 (1969); Katsouras et al., Nat. Mater. 15, 78 (2016)" },
    src: "Lovinger, Science 220, 1115 (1983)",
  },
  // ── MOF · COF
  {
    id: "mof5", cats: ["frame"], ko: "MOF-5", en: "MOF-5", formula: "Zn₄O(BDC)₃", dim: "3D", view: { t: "frame", f: "mof5" }, schematic: true,
    desc: { ko: "Zn₄O 덩이(사면체 Zn 4개 + 가운데 O)를 테레프탈산 링커가 정육면체 모서리로 잇는다. 1 g의 내부 표면적이 축구장 절반쯤.", en: "Zn₄O clusters (four tetrahedral Zn around a central O) joined by terephthalate linkers along cube edges. One gram has roughly half a football pitch of internal surface." },
    facts: [f("위상", "Topology", "pcu (단순 입방)", "pcu (primitive cubic)"), f("격자 상수", "Lattice constant", "a = 25.83 Å (덩이 간격 12.9 Å)", "a = 25.83 Å (cluster spacing 12.9 Å)"), f("기공", "Pore", "≈ 12–15 Å", "≈ 12–15 Å"), f("표면적", "Surface area", "≈ 3800 m²/g (BET)")],
    src: "Li, Eddaoudi, O'Keeffe & Yaghi, Nature 402, 276 (1999); Kaye et al., JACS 129, 14176 (2007)",
  },
  {
    id: "zif8", cats: ["frame"], ko: "ZIF-8", en: "ZIF-8", formula: "Zn(mIm)₂", dim: "3D", view: { t: "frame", f: "zif8" }, schematic: true,
    desc: { ko: "Zn²⁺(사면체)를 2-메틸이미다졸레이트가 145°로 이어 제올라이트의 소달라이트 케이지를 만든다. 그림은 케이지 하나 (H 생략).", en: "Tetrahedral Zn²⁺ bridged by 2-methylimidazolate at ~145°, copying the zeolite sodalite cage. One cage shown (H omitted)." },
    facts: [f("위상", "Topology", "sod (소달라이트)", "sod (sodalite)"), f("공간군", "Space group", "I4̄3m, a = 16.99 Å"), f("케이지 · 창", "Cage · window", "11.6 Å · 3.4 Å"), f("쓰임", "Uses", "기체 분리막·촉매", "Gas-separation membranes, catalysis")],
    src: "Park et al., PNAS 103, 10186 (2006)",
  },
  {
    id: "cof1", cats: ["frame", "polymer"], ko: "COF-1", en: "COF-1", formula: "(C₃H₂BO)₆", dim: "2D · 3D", view: { t: "cof", k: "cof1" }, schematic: true,
    desc: { ko: "벤젠-1,4-다이보론산 세 개가 물을 빼며 보록신(B₃O₃) 고리를 만든다 → 벌집 모양 2차원 고분자 층. 층은 엇갈려(AB) 쌓인다.", en: "Three benzene-1,4-diboronic acids condense into a boroxine (B₃O₃) ring, giving honeycomb 2D polymer sheets stacked staggered (AB)." },
    facts: [f("연결", "Linkage", "보록신 B₃O₃", "Boroxine B₃O₃"), f("격자 상수", "Lattice constant", "a = 15.42 Å"), f("층간", "Interlayer", "3.33 Å (엇갈림)", "3.33 Å (staggered)"), f("기공", "Pore", "≈ 7 Å")],
    src: "Côté et al., Science 310, 1166 (2005)",
  },
  {
    id: "cof5", cats: ["frame", "polymer"], ko: "COF-5", en: "COF-5", formula: "C₉H₄BO₂", dim: "2D · 3D", view: { t: "cof", k: "cof5" }, schematic: true,
    desc: { ko: "HHTP(트라이페닐렌)와 BDBA가 보론산 에스터(C₂O₂B) 고리로 이어진 벌집 층. 층이 겹쳐(AA) 쌓여 27 Å 통로가 뚫린다.", en: "HHTP (triphenylene) and BDBA joined by boronate-ester (C₂O₂B) rings into honeycomb sheets, eclipsed (AA) to leave 27 Å channels." },
    facts: [f("연결", "Linkage", "보론산 에스터 C₂O₂B", "Boronate ester C₂O₂B"), f("격자 상수", "Lattice constant", "a = 29.7 Å"), f("층간", "Interlayer", "3.46 Å (겹침)", "3.46 Å (eclipsed)"), f("표면적", "Surface area", "1590 m²/g")],
    src: "Côté et al., Science 310, 1166 (2005)",
  },
  // ── 고분자
  {
    id: "pe", cats: ["polymer"], ko: "폴리에틸렌", en: "Polyethylene", formula: "(C₂H₄)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "pe" },
    desc: { ko: "에틸렌의 첨가 중합. 결정 부분에서 사슬은 평면 지그재그(전부 트랜스)로 펴져 2.54 Å마다 반복된다.", en: "Addition polymer of ethylene. In crystallites the chain is a planar zig-zag (all-trans), repeating every 2.54 Å." },
    facts: [f("중합", "Polymerisation", "첨가", "Addition"), f("사슬 반복", "Chain repeat", "2.54 Å"), f("쓰임", "Uses", "비닐봉지·병 (HDPE·LDPE)", "Bags, bottles (HDPE, LDPE)")],
    src: "Bunn, Trans. Faraday Soc. 35, 482 (1939)",
  },
  {
    id: "pvc", cats: ["polymer"], ko: "폴리염화 비닐 (PVC)", en: "Polyvinyl chloride (PVC)", formula: "(C₂H₃Cl)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "pvc" },
    desc: { ko: "염화 비닐의 첨가 중합. 탄소 하나 걸러 Cl이 붙는다. 그림은 Cl이 번갈아 반대쪽인 신디오택틱 모식도 (실제 PVC는 대부분 무질서).", en: "Addition polymer of vinyl chloride; Cl on every other carbon. Drawn syndiotactic (alternating sides); commercial PVC is mostly irregular." },
    facts: [f("중합", "Polymerisation", "첨가", "Addition"), f("쓰임", "Uses", "수도관·전선 피복", "Pipes, cable insulation")],
    src: "Natta & Corradini, J. Polym. Sci. 20, 251 (1956)",
  },
  {
    id: "ptfe", cats: ["polymer"], ko: "테플론 (PTFE)", en: "Teflon (PTFE)", formula: "(C₂F₄)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "ptfe" },
    desc: { ko: "F 원자가 H보다 커서 지그재그로 펴지지 못하고 살짝 꼬인다 → 13개 CF₂가 6바퀴 도는 나선. 겉이 F로 덮여 아무것도 잘 달라붙지 않는다.", en: "F is bigger than H, so the zig-zag twists into a helix — 13 CF₂ units per 6 turns. Wrapped in fluorine, almost nothing sticks to it." },
    facts: [f("나선", "Helix", "13₆ (19 °C 아래)", "13₆ (below 19 °C)"), f("비틀림각", "Torsion", "≈ 163.5°"), f("쓰임", "Uses", "프라이팬 코팅·고어텍스", "Non-stick pans, Gore-Tex")],
    src: "Bunn & Howells, Nature 174, 549 (1954); Clark, Polymer 40, 4329 (1999)",
  },
  {
    id: "nylon66", cats: ["polymer"], ko: "나일론-6,6", en: "Nylon-6,6", formula: "(C₁₂H₂₂N₂O₂)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "nylon66" },
    desc: { ko: "헥사메틸렌다이아민 + 아디프산의 축합 중합 (물이 빠진다). 아마이드 결합 –CO–NH–의 수소 결합이 사슬을 묶어 질기다.", en: "Condensation of hexamethylenediamine and adipic acid (losing water). Hydrogen bonds between –CO–NH– amides tie chains together." },
    facts: [f("중합", "Polymerisation", "축합", "Condensation"), f("결합", "Linkage", "아마이드 –CO–NH–", "Amide –CO–NH–"), f("쓰임", "Uses", "스타킹·밧줄·기어", "Stockings, ropes, gears")],
    src: "Bunn & Garner, Proc. R. Soc. A 189, 39 (1947)",
  },
  {
    id: "pet", cats: ["polymer"], ko: "PET (폴리에틸렌 테레프탈레이트)", en: "PET (polyethylene terephthalate)", formula: "(C₁₀H₈O₄)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "pet" },
    desc: { ko: "테레프탈산 + 에틸렌글라이콜의 축합 중합. 주사슬의 벤젠 고리가 단단함을, 에스터 결합이 가공성을 준다.", en: "Condensation of terephthalic acid and ethylene glycol. Backbone benzene rings add stiffness; ester links keep it processable." },
    facts: [f("중합", "Polymerisation", "축합", "Condensation"), f("결합", "Linkage", "에스터 –CO–O–", "Ester –CO–O–"), f("쓰임", "Uses", "페트병·폴리에스터 섬유", "Bottles, polyester fibre")],
    src: "Daubeny, Bunn & Brown, Proc. R. Soc. A 226, 531 (1954)",
  },
  {
    id: "ps", cats: ["polymer"], ko: "폴리스타이렌", en: "Polystyrene", formula: "(C₈H₈)ₙ", dim: "2D · 3D", view: { t: "polymer", id: "ps" },
    desc: { ko: "스타이렌의 첨가 중합. 페닐기가 무작위로 양쪽에 붙어(어택틱) 결정을 못 만들고 투명한 유리 상태가 된다.", en: "Addition polymer of styrene. Phenyl groups on random sides (atactic) prevent crystallisation, so it is a clear glass." },
    facts: [f("중합", "Polymerisation", "첨가", "Addition"), f("입체 규칙성", "Tacticity", "어택틱", "Atactic"), f("쓰임", "Uses", "스티로폼·일회용 컵", "Foam packaging, disposable cups")],
    src: "Natta, J. Polym. Sci. 16, 143 (1955)",
  },
  // ── 준결정
  {
    id: "penrose", cats: ["quasi"], ko: "펜로즈 타일링", en: "Penrose tiling", formula: "P3", dim: "2D", view: { t: "penrose" },
    desc: { ko: "굵은·얇은 마름모 두 개로 평면을 채우지만 결코 반복되지 않는다. 5회 대칭과 황금비가 숨어 있고, 회절 무늬는 날카로운 점의 10회 대칭.", en: "Two rhombs tile the plane but never repeat. Five-fold symmetry and the golden ratio are built in; its diffraction shows sharp 10-fold spots." },
    facts: [f("타일", "Tiles", "72°/108° · 36°/144° 마름모", "72°/108° and 36°/144° rhombs"), f("개수비", "Count ratio", "굵은 : 얇은 → φ = 1.618…", "Thick : thin → φ = 1.618…"), f("발견", "Discovery", "Shechtman, Al–Mn 합금 (1984)", "Shechtman, Al–Mn alloy (1984)"), f("노벨상", "Nobel", "2011 화학상", "Chemistry 2011")],
    src: "Penrose (1974); Shechtman et al., PRL 53, 1951 (1984)",
  },
  {
    id: "icosa", cats: ["quasi"], ko: "정이십면체 준결정 클러스터", en: "Icosahedral quasicrystal cluster", formula: "Al–Mn", dim: "3D", view: { t: "frame", f: "mackay" }, schematic: true,
    desc: { ko: "3차원 준결정의 벽돌: 정이십면체 껍질을 겹겹이 두른 매케이 클러스터. 결정은 가질 수 없는 5회 대칭 축이 있다 (5회 축 단추).", en: "The building block of 3D quasicrystals: a Mackay cluster of nested icosahedral shells, with the five-fold axes no crystal may have (try the 5-fold button)." },
    facts: [f("껍질", "Shells", "Al 12 · Mn 12 · Al 30 (54원자)", "Al 12 · Mn 12 · Al 30 (54 atoms)"), f("대칭", "Symmetry", "m3̄5̄ (정이십면체)", "m3̄5̄ (icosahedral)"), f("천연", "Natural", "아이코사헤드라이트 Al₆₃Cu₂₄Fe₁₃ (2009)", "Icosahedrite Al₆₃Cu₂₄Fe₁₃ (2009)")],
    src: "Elser & Henley, PRL 55, 2883 (1985); Bindi et al., Science 324, 1306 (2009)",
  },
];

export const byId = (id: string): Entry => ENTRIES.find((e) => e.id === id) ?? ENTRIES[0]!;

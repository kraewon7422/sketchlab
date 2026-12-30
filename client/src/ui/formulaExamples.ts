/** ƒ 수식·그래프 시트의 예시 단추 — 분야 탭 → 작은 묶음 → 단추 */
import { tr } from "../i18n";

export type Example = [label: string, input: string];

/** 예시 하나: [이름, 입력] (두 언어 이름이 같을 때) · [한국어 이름, English label, 입력] */
type RawExample = readonly [label: string, input: string] | readonly [ko: string, en: string, input: string];

export type FieldKey = "graph" | "algebra" | "geometry" | "physics" | "chem" | "astro" | "bio" | "computer" | "proofs";

interface RawGroup {
  field: FieldKey;
  title: readonly [ko: string, en: string];
  examples: RawExample[];
  solids?: true;
  chem?: true;
}

/** 분야 탭 (시트 맨 위 한 줄) */
const RAW_FIELDS: Array<{ key: FieldKey; ko: string; en: string }> = [
  { key: "graph", ko: "함수·그래프", en: "Graphs" },
  { key: "algebra", ko: "대수·확률", en: "Algebra" },
  { key: "geometry", ko: "기하·공간", en: "Geometry" },
  { key: "physics", ko: "물리", en: "Physics" },
  { key: "chem", ko: "화학", en: "Chemistry" },
  { key: "astro", ko: "천문·지구", en: "Astronomy & Earth" },
  { key: "bio", ko: "생명과학", en: "Life science" },
  { key: "computer", ko: "컴퓨터", en: "Computing" },
  { key: "proofs", ko: "수학 정리", en: "Theorems" },
];

/**
 * 예시 단추 — 분야마다 작은 묶음 몇 개.
 * 같은 예시는 한 곳에만 (formulaExamples.test.ts가 지킨다).
 * 입력(마지막 칸)은 파서가 읽는 글자라 번역하지 않는다 — 이름만 두 언어.
 */
const RAW: RawGroup[] = [
  // ── 함수·그래프
  {
    field: "graph",
    title: ["그래프", "Graphs"],
    examples: [
      ["포물선", "Parabola", "y=x^2-3"],
      ["y=1/x (유리함수)", "y=1/x (rational)", "y=\\frac{1}{x}"],
      ["지수", "Exponential", "y=2^x"],
      ["로그", "Logarithm", "y=\\log_2 x"],
      ["원", "Circle", "x^2+y^2=4"],
      ["극좌표", "Polar", "r=1+\\cos\\theta"],
      ["계수 슬라이더", "Coefficient sliders", "y=a\\sin(bx)"],
      ["정적분", "Definite integral", "\\int_0^2 x^2\\,dx"],
      ["부등식 영역", "Inequality region", "1<x+y<3"],
      ["원 안쪽", "Inside a circle", "x^2+y^2\\le 4"],
      ["가우스 기호 [x]", "Floor [x]", "y=[x]"],
      ["소수 부분 x−[x]", "Fractional part x−[x]", "y=x-[x]"],
      ["투퍼 공식", "Tupper's formula", "투퍼 공식"],
    ],
  },
  {
    field: "graph",
    title: ["삼각함수·역삼각·쌍곡선", "Trig, inverse trig & hyperbolic"],
    examples: [
      ["sin", "y=\\sin x"],
      ["cos", "y=\\cos x"],
      ["tan", "y=\\tan x"],
      ["csc", "y=\\csc x"],
      ["sec", "y=\\sec x"],
      ["cot", "y=\\cot x"],
      ["arcsin", "y=\\arcsin x"],
      ["arccos", "y=\\arccos x"],
      ["arctan", "y=\\arctan x"],
      ["sinh", "y=\\sinh x"],
      ["cosh", "y=\\cosh x"],
      ["tanh", "y=\\tanh x"],
    ],
  },
  {
    field: "graph",
    title: ["특수 함수·급수", "Special functions & series"],
    examples: [
      ["감마 함수", "Gamma function", "y=gamma(x)"],
      ["리만 제타", "Riemann zeta", "y=zeta(x)"],
      ["제타 임계선 영점", "Zeta zeros on the critical line", "리만 제타 임계선"],
      ["푸리에 급수", "Fourier series", "푸리에 급수"],
      ["테일러 급수", "Taylor series", "테일러 sin"],
      ["계단 함수", "Step function", "y=step(x)"],
    ],
  },

  // ── 대수·확률
  {
    field: "algebra",
    title: ["방정식·행렬", "Equations & matrices"],
    examples: [
      ["연립방정식", "System of equations", "2x+3y=7, x-y=1"],
      ["3원 연립", "Three unknowns", "x+y+z=6, 2x-y+z=3, x+2y-z=2"],
      ["행렬", "Matrix", "[[2,1],[1,3]]"],
      ["역행렬", "Inverse matrix", "inv [[2,1],[1,3]]"],
      ["행렬식 (넓이·부피)", "Determinant (area & volume)", "행렬식"],
    ],
  },
  {
    field: "algebra",
    title: ["수식", "Formulas"],
    examples: [
      ["시그마", "Sigma (sum)", "\\sum_{k=1}^{n} k=\\frac{n(n+1)}{2}"],
      ["극한", "Limit", "\\lim_{x\\to 0}\\frac{\\sin x}{x}=1"],
      ["근의 공식", "Quadratic formula", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}"],
      ["오일러 공식", "Euler's formula", "오일러 공식"],
    ],
  },
  {
    field: "algebra",
    title: ["확률·통계", "Probability & statistics"],
    examples: [
      ["정규분포 확률", "Normal probability", "N(170,6^2), P(164<X<182)"],
      ["표준정규분포", "Standard normal", "P(-1<Z<1)"],
      ["이항분포", "Binomial", "B(10,0.3), P(X\\le 3)"],
      ["포아송분포", "Poisson", "Po(3), P(X=2)"],
      ["균등분포", "Uniform", "U(0,2)"],
    ],
  },
  {
    field: "algebra",
    title: ["집합 (벤 다이어그램)", "Sets (Venn diagrams)"],
    examples: [
      ["세 집합 직접 칠하기", "Shade three sets yourself", "벤 3"],
      ["교집합", "Intersection", "A\\cap B"],
      ["차집합", "Difference", "A-B"],
      ["여집합", "Complement", "벤 (A\\cup B)^c"],
      ["세 집합", "Three sets", "(A\\cup B)\\cap C"],
    ],
  },

  // ── 기하·공간
  {
    field: "geometry",
    title: ["평면 도형", "Plane geometry"],
    examples: [["피타고라스 (유클리드 증명)", "Pythagoras (Euclid's proof)", "피타고라스 유클리드 증명"]],
  },
  { field: "geometry", title: ["공간좌표·입체도형", "3D coordinates & solids"], examples: [["공간좌표", "Point in space", "A(2,3,4)"]], solids: true },
  {
    field: "geometry",
    title: ["공간 곡면·벡터", "Surfaces & vectors"],
    examples: [
      ["포물면", "Paraboloid", "z=x^2+y^2"],
      ["안장면", "Saddle", "z=x^2-y^2"],
      ["물결 곡면", "Wave surface", "z=\\sin x\\cos y"],
      ["구", "Sphere", "(x-1)^2+y^2+z^2=4"],
      ["구와 평면", "Sphere & plane", "x^2+y^2+z^2=9, z=1"],
      ["원기둥", "Cylinder", "공간 x^2+y^2=4"],
      ["평면", "Plane", "x+2y+z=4"],
      ["평행육면체", "Parallelepiped", "평행육면체 (2,0,0),(1,2,0),(0,1,2)"],
    ],
  },
  {
    field: "geometry",
    title: ["위상수학·프랙탈", "Topology & fractals"],
    examples: [
      ["도넛 ↔ 컵", "Donut ↔ mug", "도넛 컵"],
      ["구멍 2개 도넛", "Two-hole donut", "종수 2"],
      ["뫼비우스 띠", "Möbius strip", "뫼비우스 띠"],
      ["클라인 병", "Klein bottle", "클라인 병"],
      ["세잎 매듭", "Trefoil knot", "세잎 매듭"],
      ["만델브로 집합", "Mandelbrot set", "만델브로 집합"],
      ["코흐 눈송이", "Koch snowflake", "코흐 눈송이"],
      ["시에르핀스키", "Sierpiński triangle", "시에르핀스키 삼각형"],
      ["황금 나선", "Golden spiral", "황금 나선"],
    ],
  },
  {
    field: "geometry",
    title: ["4차원 도형", "4D shapes"],
    examples: [
      ["테서랙트", "Tesseract", "테서랙트"],
      ["16포체", "16-cell", "16포체"],
      ["24포체", "24-cell", "24포체"],
      ["600포체", "600-cell", "600포체"],
      ["초구", "Glome", "초구"],
      ["쌍원기둥", "Duocylinder", "쌍원기둥"],
      ["구기둥", "Spherinder", "구기둥"],
      ["큐빈더", "Cubinder", "큐빈더"],
      ["타이거", "Tiger", "타이거"],
      ["사원수 줄리아", "Quaternion Julia", "줄리아 집합"],
      ["줄리아 z³+c", "Julia z³+c", "줄리아 z3"],
      ["폴드박스", "Foldbox", "폴드박스"],
    ],
  },

  // ── 물리
  {
    field: "physics",
    title: ["물리 샌드박스", "Physics sandbox"],
    examples: [
      ["역학", "Mechanics", "물리 샌드박스"],
      ["유체", "Fluids", "유체"],
      ["열역학", "Thermodynamics", "열역학"],
      ["전자기", "Electromagnetism", "전자기"],
      ["광학", "Optics", "광학"],
      ["파동", "Waves", "파동"],
      ["양자", "Quantum", "양자"],
      ["고체 물리", "Solid state", "고체 물리"],
    ],
  },
  {
    field: "physics",
    title: ["원자핵", "Nuclear"],
    examples: [
      ["핵분열", "Nuclear fission", "핵분열"],
      ["핵융합", "Nuclear fusion", "핵융합"],
      ["pp 연쇄 (태양)", "pp chain (Sun)", "양성자-양성자 연쇄"],
      ["핵전지", "Nuclear battery", "핵전지"],
      ["태양 전지", "Solar cell", "태양 전지"],
    ],
  },
  {
    field: "physics",
    title: ["혼돈·파동·원자", "Chaos, waves & atoms"],
    examples: [
      ["로렌츠 끌개", "Lorenz attractor", "로렌츠 끌개"],
      ["로지스틱 사상", "Logistic map", "로지스틱 사상"],
      ["전자기파", "Electromagnetic wave", "전자기파"],
      ["원자 오비탈", "Atomic orbitals", "원자 오비탈"],
    ],
  },
  {
    field: "physics",
    title: ["전기 회로", "Electric circuits"],
    examples: [
      ["직렬 회로", "Series circuit", "직렬 회로"],
      ["병렬 회로", "Parallel circuit", "병렬 회로"],
      ["RC 회로", "RC circuit", "RC 회로"],
      ["교류 회로", "AC circuit", "교류 회로"],
      ["가변저항 회로", "Variable resistor", "가변저항 회로"],
    ],
  },

  // ── 화학
  { field: "chem", title: ["화학 구조식", "Chemical structures"], examples: [], chem: true },
  {
    field: "chem",
    title: ["유기 화합물 이름 (IUPAC)", "Organic names (IUPAC)"],
    examples: [
      ["이름 퍼즐", "Naming puzzle", "이름 퍼즐"],
      ["이름 퍼즐 (중급)", "Naming puzzle (intermediate)", "이름 퍼즐 중급"],
      ["3-methylbutan-1-ol", "3-methylbutan-1-ol"],
      ["4-에틸-2-메틸헥세인", "4-ethyl-2-methylhexane", "4-에틸-2-메틸헥세인"],
      ["but-3-en-2-ol", "but-3-en-2-ol"],
      ["펜테인-2,4-다이온", "pentane-2,4-dione", "펜테인-2,4-다이온"],
      ["2-methylpropanoic acid", "2-methylpropanoic acid"],
      ["buta-1,3-diene", "buta-1,3-diene"],
    ],
  },
  {
    field: "chem",
    title: ["재료·결정", "Materials & crystals"],
    examples: [
      ["NaCl", "NaCl"],
      ["다이아몬드", "Diamond", "다이아몬드"],
      ["흑연·그래핀", "Graphite · graphene", "흑연"],
      ["fcc·bcc·hcp", "fcc · bcc · hcp", "면심 입방"],
      ["페로브스카이트", "Perovskite", "페로브스카이트"],
      ["석영", "Quartz", "석영"],
      ["PZT", "PZT"],
      ["BaTiO₃", "BaTiO3"],
      ["PVDF", "PVDF"],
      ["MOF-5", "MOF-5"],
      ["ZIF-8", "ZIF-8"],
      ["COF-5", "COF-5"],
      ["고분자", "Polymers", "폴리에틸렌"],
      ["펜로즈 타일링", "Penrose tiling", "펜로즈 타일링"],
      ["정이십면체 준결정", "Icosahedral quasicrystal", "정이십면체 준결정"],
    ],
  },

  // ── 천문·지구 (천문학 상자 · 3D 지구 상자)
  {
    field: "astro",
    title: ["천체", "Sun, Moon and planets"],
    examples: [
      ["태양", "The Sun", "태양"],
      ["지구 (우주에서)", "Earth from space", "행성 지구"],
      ["달의 위상", "Moon phases", "달"],
      ["화성", "Mars", "화성"],
      ["목성", "Jupiter", "목성"],
      ["토성", "Saturn", "토성"],
      ["태양계·케플러 법칙", "Solar System · Kepler's laws", "태양계"],
    ],
  },
  {
    field: "astro",
    title: ["별·성단·성운", "Stars, clusters, nebulae"],
    examples: [
      ["별의 색과 크기", "Star colour and size", "별"],
      ["HR도", "HR diagram", "HR도"],
      ["프록시마 센타우리", "Proxima Centauri", "프록시마 센타우리"],
      ["산개 성단 (플레이아데스)", "Open cluster (Pleiades)", "플레이아데스"],
      ["구상 성단 (M13)", "Globular cluster (M13)", "구상 성단"],
      ["오리온 성운", "Orion Nebula", "오리온 성운"],
      ["고리 성운", "Ring Nebula", "고리 성운"],
      ["초신성", "Supernova", "초신성"],
      ["게 성운", "Crab Nebula", "게 성운"],
      ["은하", "Galaxies", "은하"],
    ],
  },
  {
    field: "astro",
    title: ["지구 과학", "Earth science"],
    examples: [
      ["3D 지구", "3D Earth", "3D 지구"],
      ["대기 대순환", "Global winds", "대기 대순환"],
      ["표층 해류", "Ocean currents", "해류"],
      ["심층 순환", "Deep ocean circulation", "심층 순환"],
      ["엘니뇨·라니냐", "El Niño · La Niña", "엘니뇨"],
      ["계절과 공전", "Seasons and the orbit", "계절"],
      ["온실 효과", "Greenhouse effect", "온실 효과"],
      ["조석", "Tides", "조석"],
    ],
  },

  // ── 컴퓨터
  {
    field: "computer",
    title: ["계산 이론", "Theory of computation"],
    examples: [
      ["튜링 기계", "Turing machine", "튜링 기계"],
      ["바쁜 비버", "Busy Beaver", "바쁜 비버"],
      ["라이프 게임", "Game of Life", "라이프 게임"],
    ],
  },
  {
    field: "computer",
    title: ["논리 회로", "Logic gates"],
    examples: [
      ["AND", "AND"],
      ["OR", "OR"],
      ["NOT", "NOT"],
      ["NAND", "NAND"],
      ["NOR", "NOR"],
      ["XOR", "XOR"],
      ["반가산기", "Half adder", "반가산기"],
      ["전가산기", "Full adder", "전가산기"],
      ["SR 래치", "SR latch", "SR 래치"],
      ["D 플립플롭", "D flip-flop", "D 플립플롭"],
    ],
  },
  {
    field: "computer",
    title: ["인공지능", "AI"],
    examples: [
      ["신경망", "Neural network", "신경망 3-4-4-2"],
      ["큰 신경망", "Large neural network", "신경망 10-16-16-3"],
      ["역전파", "Backpropagation", "역전파"],
      ["경사하강법", "Gradient descent", "경사하강법"],
      ["텐서 2×3×4", "Tensor 2×3×4", "텐서 2x3x4"],
      ["값 있는 텐서", "Tensor with values", "[[[1,2],[3,4]],[[5,6],[7,8]]]"],
      ["시그모이드", "Sigmoid", "y=sigmoid(x)"],
      ["ReLU", "y=relu(x)"],
      ["Leaky ReLU", "y=leakyrelu(x)"],
      ["softplus", "y=softplus(x)"],
      ["GELU", "y=gelu(x)"],
    ],
  },

  // ── 새 증명 (최근 증명·해결된 문제)
  {
    field: "proofs",
    title: ["최근 증명 (2023–2026)", "Recently proved (2023–2026)"],
    examples: [
      ["리만 가설 (2026, Claude)", "Riemann hypothesis (2026, Claude)", "리만 가설"],
      ["카케야 추측 4차원 (2026)", "Kakeya conjecture, 4D (2026)", "카케야 4차원"],
      ["카케야 추측 3차원 (2025)", "Kakeya conjecture, 3D (2025)", "카케야"],
      ["소파 옮기기 문제 (2024)", "Moving sofa problem (2024)", "소파 문제"],
      ["BB(5) (2024)", "BB(5) (2024)", "bb5"],
      ["아인슈타인 타일 (2023)", "Einstein tile (2023)", "아인슈타인 타일"],
    ],
  },
  {
    field: "proofs",
    title: ["고전 정리", "Classic theorems"],
    examples: [
      ["중심극한정리", "Central limit theorem", "중심극한정리"],
      ["뷔퐁의 바늘 (π)", "Buffon's needle (π)", "뷔퐁의 바늘"],
      ["바젤 문제 π²/6", "Basel problem π²/6", "바젤 문제"],
      ["대수학의 기본 정리", "Fundamental theorem of algebra", "대수학의 기본 정리"],
      ["나폴레옹 정리", "Napoleon's theorem", "나폴레옹 정리"],
      ["픽의 정리", "Pick's theorem", "픽의 정리"],
    ],
  },

  // ── 생명과학 (세포 · 분자·유전 · 유전학·진화 · 사람 몸 — 대사·생태·인공 생명은 따로)
  {
    field: "bio",
    title: ["세포", "Cells"],
    examples: [
      ["3D 동물 세포", "3D animal cell", "동물 세포"],
      ["3D 식물 세포", "3D plant cell", "식물 세포"],
      ["세균", "Bacterium", "세균"],
    ],
  },
  {
    field: "bio",
    title: ["분자·유전", "Molecular genetics"],
    examples: [
      ["DNA 이중 나선", "DNA double helix", "DNA 이중 나선"],
      ["DNA 복제", "DNA replication", "DNA 복제"],
      ["전사", "Transcription", "전사"],
      ["번역", "Translation", "번역"],
      ["코돈 번역기", "Codon translator", "코돈 번역기"],
      ["PCR", "PCR", "PCR"],
      ["전기 영동·DNA 지문", "Gel electrophoresis", "전기 영동"],
    ],
  },
  {
    field: "bio",
    title: ["단백질 구조", "Protein structure"],
    examples: [
      ["3D 단백질 구조", "3D protein structures", "3D 단백질 구조"],
      ["AlphaFold 구조 예측", "AlphaFold structure prediction", "AlphaFold 구조 예측"],
    ],
  },
  {
    field: "bio",
    title: ["유전학·진화", "Genetics & evolution"],
    examples: [
      ["멘델 교배기", "Mendel's crosses", "멘델 교배기"],
      ["하디–바인베르크·부동", "Hardy–Weinberg & drift", "하디-바인베르크"],
      ["자연 선택: 회색가지나방", "Natural selection: peppered moth", "자연 선택: 회색가지나방"],
      ["계통수", "Phylogenetic tree", "계통수"],
      ["진화하는 생물", "Evolving creatures", "진화하는 생물"],
    ],
  },
  {
    field: "bio",
    title: ["사람 몸", "Human body"],
    examples: [
      ["활동 전위", "Action potential", "활동 전위"],
      ["도약 전도", "Saltatory conduction", "도약 전도"],
      ["시냅스", "Synapse", "시냅스"],
      ["심장 박동 주기", "Cardiac cycle", "심장 박동 주기"],
      ["산소 해리 곡선", "Oxygen dissociation curve", "산소 해리 곡선"],
      ["혈당 조절", "Blood glucose control", "혈당 조절"],
      ["면역 반응과 백신", "Immune response & vaccines", "면역 반응과 백신"],
      ["감염병 확산 (SIR)", "Epidemic spread (SIR)", "감염병 확산 (SIR)"],
    ],
  },
  {
    field: "bio",
    title: ["대사", "Metabolism"],
    examples: [
      ["광합성", "Photosynthesis", "광합성"],
      ["세포 호흡", "Cellular respiration", "세포 호흡"],
      ["ATP 합성효소", "ATP synthase", "ATP 합성효소"],
      ["효소 반응 속도", "Enzyme kinetics", "효소 반응 속도"],
    ],
  },
  {
    field: "bio",
    title: ["생태", "Ecology"],
    examples: [
      ["포식자–피식자", "Predator–prey", "포식자–피식자"],
      ["개체군 성장 J·S", "Population growth (J & S)", "개체군 성장 J·S"],
      ["먹이 그물·에너지 피라미드", "Food web & energy pyramid", "먹이 그물과 에너지 피라미드"],
      ["탄소 순환", "Carbon cycle", "탄소 순환"],
      ["질소 순환", "Nitrogen cycle", "질소 순환"],
      ["생태계 천이", "Ecological succession", "생태계 천이"],
    ],
  },
  {
    field: "bio",
    title: ["미생물·인공 생명", "Microbes & artificial life"],
    examples: [
      ["바이러스 3D", "Viruses in 3D", "바이러스 3D"],
      ["세균 배양과 항생제", "Bacteria & antibiotic discs", "세균 배양과 항생제"],
      ["레니아 인공 생명", "Lenia artificial life", "레니아 인공 생명"],
      ["점균류 길 찾기", "Slime mould maze", "점균류 길 찾기"],
      ["튜링 패턴", "Turing patterns", "튜링 패턴"],
    ],
  },
];

export interface ExampleGroup {
  readonly field: FieldKey;
  /** 지금 언어의 묶음 이름 */
  readonly title: string;
  /** [지금 언어의 이름, 입력] */
  readonly examples: Example[];
  readonly solids?: true;
  readonly chem?: true;
}

const pick = (e: RawExample): Example => (e.length === 3 ? [tr(e[0], e[1]), e[2]] : [e[0], e[1]]);

/** 이름은 읽을 때마다 지금 언어로 (모듈을 읽을 때 한 번만 정해지지 않게) */
export const GROUPS: ExampleGroup[] = RAW.map((g) => ({
  field: g.field,
  get title() {
    return tr(g.title[0], g.title[1]);
  },
  get examples() {
    return g.examples.map(pick);
  },
  ...(g.solids ? { solids: true as const } : {}),
  ...(g.chem ? { chem: true as const } : {}),
}));

export const FIELDS: ReadonlyArray<{ readonly key: FieldKey; readonly label: string }> = RAW_FIELDS.map((f) => ({
  key: f.key,
  get label() {
    return tr(f.ko, f.en);
  },
}));

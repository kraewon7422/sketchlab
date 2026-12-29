/** ƒ 수식·그래프 시트의 예시 단추 */
import { tr } from "../i18n";

export type Example = [label: string, input: string];

/** 예시 하나: [이름, 입력] (두 언어 이름이 같을 때) · [한국어 이름, English label, 입력] */
type RawExample = readonly [label: string, input: string] | readonly [ko: string, en: string, input: string];

interface RawGroup {
  title: readonly [ko: string, en: string];
  examples: RawExample[];
  solids?: true;
  chem?: true;
  open?: true;
}

/**
 * 예시 단추 — 분류별로 접었다 펴기 (처음엔 그래프·방정식만 펼쳐 둔다).
 * 차례: 학교 수학(그래프 → 삼각함수 → 방정식 → 수식 → 확률 → 집합 → 공간) → 컴퓨터·인공지능 → 위상·프랙탈 → 과학·혼돈 → 화학.
 * 같은 예시는 한 묶음에만 (formulaGroups.test.ts가 지킨다).
 * 입력(마지막 칸)은 파서가 읽는 글자라 번역하지 않는다 — 이름만 두 언어.
 */
const RAW: RawGroup[] = [
  {
    title: ["그래프", "Graphs"],
    open: true,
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
      ["피타고라스 (유클리드 증명)", "Pythagoras (Euclid's proof)", "피타고라스 유클리드 증명"],
      ["가우스 기호 [x]", "Floor [x]", "y=[x]"],
      ["소수 부분 x−[x]", "Fractional part x−[x]", "y=x-[x]"],
      ["투퍼 공식", "Tupper's formula", "투퍼 공식"],
    ],
  },
  {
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
    title: ["방정식·행렬", "Equations & matrices"],
    open: true,
    examples: [
      ["연립방정식", "System of equations", "2x+3y=7, x-y=1"],
      ["3원 연립", "Three unknowns", "x+y+z=6, 2x-y+z=3, x+2y-z=2"],
      ["행렬", "Matrix", "[[2,1],[1,3]]"],
      ["역행렬", "Inverse matrix", "inv [[2,1],[1,3]]"],
      ["행렬식 (넓이·부피)", "Determinant (area & volume)", "행렬식"],
    ],
  },
  {
    title: ["수식", "Formulas"],
    examples: [
      ["시그마", "Sigma (sum)", "\\sum_{k=1}^{n} k=\\frac{n(n+1)}{2}"],
      ["극한", "Limit", "\\lim_{x\\to 0}\\frac{\\sin x}{x}=1"],
      ["근의 공식", "Quadratic formula", "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}"],
    ],
  },
  {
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
    title: ["집합 (벤 다이어그램)", "Sets (Venn diagrams)"],
    examples: [
      ["세 집합 직접 칠하기", "Shade three sets yourself", "벤 3"],
      ["교집합", "Intersection", "A\\cap B"],
      ["차집합", "Difference", "A-B"],
      ["여집합", "Complement", "벤 (A\\cup B)^c"],
      ["세 집합", "Three sets", "(A\\cup B)\\cap C"],
    ],
  },
  { title: ["공간좌표·입체도형", "3D coordinates & solids"], examples: [["공간좌표", "Point in space", "A(2,3,4)"]], solids: true },
  {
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
    title: ["컴퓨터·해석 함수", "Computing & special functions"],
    examples: [
      ["시그모이드", "Sigmoid", "y=sigmoid(x)"],
      ["ReLU", "y=relu(x)"],
      ["Leaky ReLU", "y=leakyrelu(x)"],
      ["softplus", "y=softplus(x)"],
      ["GELU", "y=gelu(x)"],
      ["계단 함수", "Step function", "y=step(x)"],
      ["감마 함수", "Gamma function", "y=gamma(x)"],
      ["리만 제타", "Riemann zeta", "y=zeta(x)"],
      ["제타 임계선 영점", "Zeta zeros on the critical line", "리만 제타 임계선"],
      ["푸리에 급수", "Fourier series", "푸리에 급수"],
      ["테일러 급수", "Taylor series", "테일러 sin"],
    ],
  },
  {
    title: ["인공지능·텐서", "AI & tensors"],
    examples: [
      ["경사하강법", "Gradient descent", "경사하강법"],
      ["신경망", "Neural network", "신경망 3-4-4-2"],
      ["큰 신경망", "Large neural network", "신경망 10-16-16-3"],
      ["역전파 (신경망 학습)", "Backpropagation (training)", "역전파"],
      ["텐서 2×3×4", "Tensor 2×3×4", "텐서 2x3x4"],
      ["값 있는 텐서", "Tensor with values", "[[[1,2],[3,4]],[[5,6],[7,8]]]"],
    ],
  },
  {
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
    title: ["과학·혼돈", "Science & chaos"],
    examples: [
      ["오일러 공식", "Euler's formula", "오일러 공식"],
      ["로렌츠 끌개 (나비 효과)", "Lorenz attractor (butterfly effect)", "로렌츠 끌개"],
      ["로지스틱 사상 (혼돈)", "Logistic map (chaos)", "로지스틱 사상"],
      ["라이프 게임", "Game of Life", "라이프 게임"],
      ["원자 오비탈 s·p·d·f", "Atomic orbitals s·p·d·f", "원자 오비탈"],
      ["전자기파 진행", "Electromagnetic wave", "전자기파"],
    ],
  },
  {
    title: ["물리 샌드박스", "Physics sandbox"],
    examples: [
      ["역학 (공·깃털·상자, 되감기)", "Mechanics (ball, feather, box, rewind)", "물리 샌드박스"],
      ["유체 (물·연기, 나비에–스토크스)", "Fluids (water & smoke, Navier–Stokes)", "유체"],
      ["열역학 (카르노·스털링 열기관)", "Thermodynamics (Carnot & Stirling engines)", "열역학"],
      ["전자기 (전기장·자기장)", "Electromagnetism (E & B fields)", "전자기"],
      ["광학 (프리즘·렌즈)", "Optics (prisms & lenses)", "광학"],
      ["양자 (광전 효과·이중 슬릿·터널링)", "Quantum (photoelectric, double slit, tunneling)", "양자"],
      ["고체 물리 (결정·띠 구조)", "Solid-state (crystals & band structure)", "고체 물리"],
    ],
  },
  {
    title: ["4차원 도형", "4D shapes"],
    examples: [
      ["테서랙트", "Tesseract", "테서랙트"],
      ["600포체", "600-cell", "600포체"],
      ["사원수 줄리아 집합", "Quaternion Julia set", "줄리아 집합"],
    ],
  },
  {
    title: ["컴퓨터 과학", "Computer science"],
    examples: [
      ["튜링 기계", "Turing machine", "튜링 기계"],
      ["바쁜 비버 BB(5)", "Busy Beaver BB(5)", "바쁜 비버"],
      ["라이프 게임 (칸 늘리기)", "Game of Life (resizable grid)", "game of life"],
    ],
  },
  {
    title: ["새로 증명된 정리", "Newly proved theorems"],
    examples: [
      ["카케야 추측 (3차원, 2025)", "Kakeya conjecture (3D, 2025)", "카케야"],
      ["소파 옮기기 문제 (2024)", "Moving sofa problem (2024)", "소파 문제"],
      ["아인슈타인 타일 (2023)", "Einstein tile (2023)", "아인슈타인 타일"],
      ["리만 가설 (아직 미해결)", "Riemann hypothesis (still open)", "리만 가설"],
    ],
  },
  {
    title: ["전기 회로·논리 회로", "Circuits & logic gates"],
    examples: [
      ["직렬 회로", "Series circuit", "직렬 회로"],
      ["병렬 회로 (전구)", "Parallel circuit (bulbs)", "병렬 회로"],
      ["RC 회로 (축전기 충전)", "RC circuit (charging a capacitor)", "RC 회로"],
      ["교류 회로", "AC circuit", "교류 회로"],
      ["가변저항 회로", "Variable resistor circuit", "가변저항 회로"],
      ["AND 게이트", "AND gate", "AND"],
      ["OR 게이트", "OR gate", "OR"],
      ["NOT 게이트", "NOT gate", "NOT"],
      ["NAND 게이트", "NAND gate", "NAND"],
      ["NOR 게이트", "NOR gate", "NOR"],
      ["XOR 게이트", "XOR gate", "XOR"],
      ["반가산기", "Half adder", "반가산기"],
      ["전가산기", "Full adder", "전가산기"],
      ["기억 소자 (SR 래치)", "Memory cell (SR latch)", "SR 래치"],
      ["D 플립플롭", "D flip-flop", "D 플립플롭"],
    ],
  },
  {
    title: ["유기 화합물 이름 (IUPAC)", "Organic compound names (IUPAC)"],
    examples: [
      ["이름 퍼즐 (오늘의 문제)", "Naming puzzle (daily)", "이름 퍼즐"],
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
    title: ["재료·결정", "Materials & crystals"],
    examples: [
      ["NaCl 결정 (단위 세포·밀러 면)", "NaCl crystal (unit cell, Miller planes)", "NaCl"],
      ["다이아몬드 구조", "Diamond structure", "다이아몬드"],
      ["흑연 · 그래핀", "Graphite · graphene", "흑연"],
      ["fcc · bcc · hcp", "fcc · bcc · hcp", "면심 입방"],
      ["페로브스카이트 CaTiO₃", "Perovskite CaTiO₃", "페로브스카이트"],
      ["석영 (압전, 나선 사면체)", "Quartz (piezoelectric, helical tetrahedra)", "석영"],
      ["PZT (압전 세라믹)", "PZT (piezo ceramic)", "PZT"],
      ["BaTiO₃ (강유전체)", "BaTiO₃ (ferroelectric)", "BaTiO3"],
      ["PVDF (압전 고분자 α·β)", "PVDF (piezo polymer α, β)", "PVDF"],
      ["MOF-5", "MOF-5"],
      ["ZIF-8", "ZIF-8"],
      ["COF-5 (2D 층)", "COF-5 (2D sheets)", "COF-5"],
      ["고분자 (PE·PTFE·나일론·PET)", "Polymers (PE, PTFE, nylon, PET)", "폴리에틸렌"],
      ["펜로즈 타일링 (준결정)", "Penrose tiling (quasicrystal)", "펜로즈 타일링"],
      ["정이십면체 준결정", "Icosahedral quasicrystal", "정이십면체 준결정"],
    ],
  },
  { title: ["화학 구조식", "Chemical structures"], examples: [], chem: true },
];

export interface ExampleGroup {
  /** 지금 언어의 묶음 이름 */
  readonly title: string;
  /** [지금 언어의 이름, 입력] */
  readonly examples: Example[];
  readonly solids?: true;
  readonly chem?: true;
  readonly open?: true;
}

const pick = (e: RawExample): Example => (e.length === 3 ? [tr(e[0], e[1]), e[2]] : [e[0], e[1]]);

/** 이름은 읽을 때마다 지금 언어로 (모듈을 읽을 때 한 번만 정해지지 않게) */
export const GROUPS: ExampleGroup[] = RAW.map((g) => ({
  get title() {
    return tr(g.title[0], g.title[1]);
  },
  get examples() {
    return g.examples.map(pick);
  },
  ...(g.solids ? { solids: true as const } : {}),
  ...(g.chem ? { chem: true as const } : {}),
  ...(g.open ? { open: true as const } : {}),
}));

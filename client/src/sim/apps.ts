import { B2_SUBJECTS } from "./bio/b2";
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
  { app: "physics", preset: "fluid/3d", ko: "물리 샌드박스 · 3D 유체", en: "Physics sandbox · 3D fluid", w: 760, h: 600, alias: /^(3\s*d\s*(유체|물)(\s*시뮬레이션)?|(유체|물)\s*3\s*d|3\s*d\s*(fluids?|water)(\s*simulation)?)$/i },
  { app: "physics", preset: "fluid", ko: "물리 샌드박스 · 유체", en: "Physics sandbox · Fluids", w: 760, h: 600, alias: /^(유체(역학)?(\s*샌드박스)?|물\s*시뮬레이션|fluids?(\s*dynamics)?|navier[-\s]*stokes|나비에[-\s]*스토크스)$/i },
  { app: "physics", preset: "thermo", ko: "물리 샌드박스 · 열역학", en: "Physics sandbox · Thermodynamics", w: 760, h: 600, alias: /^(열역학|열기관|카르노(\s*기관)?|스털링(\s*기관)?|thermodynamics|heat\s*engines?|carnot(\s*engine)?|stirling(\s*engine)?)$/i },
  { app: "physics", preset: "em/d3", ko: "물리 샌드박스 · 3D 전자기", en: "Physics sandbox · 3D electromagnetism", w: 760, h: 600, alias: /^(3\s*d\s*전자기(학)?|전자기(학)?\s*3\s*d|3\s*d\s*(electromagnetism|em))$/i },
  { app: "physics", preset: "em", ko: "물리 샌드박스 · 전자기", en: "Physics sandbox · Electromagnetism", w: 760, h: 600, alias: /^(전자기(학)?|전기장|자기장|electromagnetism|electric\s*field|magnetic\s*field)$/i },
  { app: "physics", preset: "optics", ko: "물리 샌드박스 · 광학", en: "Physics sandbox · Optics", w: 760, h: 600, alias: /^(광학|프리즘|렌즈|optics|prism|lens)$/i },
  { app: "physics", preset: "waves", ko: "물리 샌드박스 · 파동", en: "Physics sandbox · Waves", w: 760, h: 600, alias: /^(파동(\s*샌드박스)?|물결\s*통|물결파|파동\s*간섭|waves?|ripple\s*tank|wave\s*interference)$/i },
  { app: "physics", preset: "waves/string", ko: "물리 샌드박스 · 정상파", en: "Physics sandbox · Standing waves", w: 760, h: 600, alias: /^(정상파|standing\s*waves?)$/i },
  { app: "physics", preset: "waves/doppler", ko: "물리 샌드박스 · 도플러 효과", en: "Physics sandbox · Doppler effect", w: 760, h: 600, alias: /^(도플러(\s*효과)?|doppler(\s*effect)?)$/i },
  { app: "physics", preset: "quantum", ko: "물리 샌드박스 · 양자", en: "Physics sandbox · Quantum", w: 760, h: 600, alias: /^(양자(역학)?|광전\s*효과|quantum(\s*mechanics)?|photoelectric(\s*effect)?)$/i },
  { app: "physics", preset: "quantum/slit", ko: "물리 샌드박스 · 이중 슬릿", en: "Physics sandbox · Double slit", w: 760, h: 600, alias: /^(이중\s*슬릿|double\s*slit)$/i },
  { app: "physics", preset: "quantum/diff", ko: "물리 샌드박스 · 전자 회절", en: "Physics sandbox · Electron diffraction", w: 760, h: 600, alias: /^(전자\s*회절|electron\s*diffraction)$/i },
  { app: "physics", preset: "quantum/compton", ko: "물리 샌드박스 · 콤프턴 산란", en: "Physics sandbox · Compton scattering", w: 760, h: 600, alias: /^(콤프턴(\s*(효과|산란))?|compton(\s*(effect|scattering))?)$/i },
  { app: "physics", preset: "quantum/tunnel", ko: "물리 샌드박스 · 슈뢰딩거 방정식", en: "Physics sandbox · Schrödinger equation", w: 760, h: 600, alias: /^(양자\s*터널링|터널링|슈뢰딩거(\s*방정식)?|tunn?ell?ing|quantum\s*tunn?ell?ing|schr(ö|o|oe)dinger(\s*equation)?)$/i },
  { app: "physics", preset: "quantum/tunnel:box", ko: "물리 샌드박스 · 상자 속 입자", en: "Physics sandbox · Particle in a box", w: 760, h: 600, alias: /^(상자\s*속\s*입자|particle\s*in\s*a\s*box)$/i },
  { app: "physics", preset: "quantum/tunnel:sho", ko: "물리 샌드박스 · 양자 조화 진동자", en: "Physics sandbox · Quantum harmonic oscillator", w: 760, h: 600, alias: /^((양자\s*)?조화\s*진동자|quantum\s*harmonic\s*oscillator)$/i },
  { app: "physics", preset: "quantum/hyd", ko: "물리 샌드박스 · 수소 원자", en: "Physics sandbox · Hydrogen atom", w: 760, h: 600, alias: /^(수소\s*원자|수소\s*오비탈|hydrogen(\s*(atom|orbitals?))?)$/i },
  { app: "physics", preset: "solid", ko: "물리 샌드박스 · 고체", en: "Physics sandbox · Solid state", w: 760, h: 600, alias: /^(고체(\s*물리(학)?)?|띠\s*구조|에너지\s*띠|solid[-\s]*state(\s*physics)?|band\s*structure|phonons?)$/i },
  { app: "physics", preset: "solid/solar", ko: "물리 샌드박스 · 태양 전지", en: "Physics sandbox · Solar cell", w: 760, h: 600, alias: /^(태양\s*전지|태양광(\s*발전)?|솔라\s*셀|solar\s*cells?|photovoltaics?|pv\s*cells?)$/i },
  { app: "physics", preset: "nuclear", ko: "물리 샌드박스 · 원자핵", en: "Physics sandbox · Nuclear", w: 760, h: 600, alias: /^(핵\s*[·.,]?\s*천체|핵\s*물리(학)?|원자핵|핵\s*반응|nuclear(\s*(&|and)?\s*astro(physics)?)?|nuclear\s*(physics|reactions?))$/i },
  { app: "physics", preset: "nuclear/fission", ko: "물리 샌드박스 · 핵분열", en: "Physics sandbox · Nuclear fission", w: 760, h: 600, alias: /^(핵\s*분열|연쇄\s*반응|원자로|(nuclear\s*)?fission|chain\s*reaction|nuclear\s*reactor)$/i },
  { app: "physics", preset: "nuclear/fusion", ko: "물리 샌드박스 · 핵융합", en: "Physics sandbox · Nuclear fusion", w: 760, h: 600, alias: /^(핵\s*융합|(nuclear\s*)?fusion|d\s*[-–]\s*t\s*(fusion|reaction)?)$/i },
  { app: "physics", preset: "nuclear/fusion:pp", ko: "물리 샌드박스 · 양성자–양성자 연쇄", en: "Physics sandbox · Proton–proton chain", w: 760, h: 600, alias: /^(양성자\s*[-–]?\s*양성자\s*연쇄(\s*반응)?|pp\s*연쇄|태양의\s*핵융합|(proton\s*[-–]?\s*proton|pp)\s*chain)$/i },
  { app: "physics", preset: "nuclear/fusion:lawson", ko: "물리 샌드박스 · 로슨 조건", en: "Physics sandbox · Lawson criterion", w: 760, h: 600, alias: /^(로슨(\s*조건)?|lawson(\s*criterion)?|triple\s*product)$/i },
  { app: "physics", preset: "nuclear/battery", ko: "물리 샌드박스 · 핵전지", en: "Physics sandbox · Nuclear battery", w: 760, h: 600, alias: /^(핵\s*전지|원자력\s*전지|방사성\s*동위원소\s*(열전\s*)?(발전기|전지)|베타\s*볼타(\s*전지)?|rtg|radioisotope\s*thermoelectric\s*generators?|betavoltaics?(\s*cells?)?|nuclear\s*batter(y|ies)|atomic\s*batter(y|ies))$/i },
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
  { app: "hyper4d", preset: "foldbox", ko: "4차원 도형 · 폴드박스 (만델박스)", en: "4D shape · Foldbox (Mandelbox)", w: 520, h: 600, alias: /^(폴드\s*박스|만델\s*박스|foldbox|mandelbox)$/i },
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
  // ── 새 증명 (최근에 증명된 정리 — 리만 가설은 2026 Claude 증명 발표, 검토 중)
  { app: "theorem", preset: "kakeya", ko: "카케야 추측 (3차원, 2025 증명)", en: "Kakeya conjecture (3D, proved 2025)", w: 560, h: 560, alias: /^(카케야(\s*추측)?|kakeya(\s*conjecture)?)$/i },
  { app: "theorem", preset: "kakeya4", ko: "카케야 추측 · 4차원 (2026)", en: "Kakeya conjecture · 4D (2026)", w: 560, h: 600, alias: /^(카케야(\s*추측)?\s*4\s*차원|4\s*차원\s*카케야(\s*추측)?|kakeya(\s*conjecture)?\s*(in\s*)?4\s*-?\s*d|4\s*-?\s*d\s*kakeya(\s*conjecture)?)$/i },
  { app: "theorem", preset: "sofa", ko: "소파 옮기기 문제 (2024 해결)", en: "Moving sofa problem (solved 2024)", w: 560, h: 520, alias: /^((움직이는\s*)?소파(\s*(옮기기\s*)?문제)?|moving\s*sofa(\s*problem)?)$/i },
  { app: "theorem", preset: "hat", ko: "아인슈타인 타일 · 모자 (2023)", en: "Einstein tile · the hat (2023)", w: 560, h: 520, alias: /^(아인슈타인\s*타일|모자\s*타일|비주기\s*타일|einstein\s*tile|hat\s*tile|aperiodic\s*monotile)$/i },
  { app: "theorem", preset: "riemann", ko: "리만 가설 · 2026 증명 발표 (Claude)", en: "Riemann hypothesis · proof announced 2026 (Claude)", w: 560, h: 560, alias: /^(리만\s*가설|riemann\s*hypothesis)$/i },
  // 고전 정리 — 상자 하나에 정리 하나
  { app: "theorem", preset: "clt", ko: "중심극한정리", en: "Central limit theorem", w: 560, h: 520, alias: /^(중심\s*극한\s*정리|central\s*limit(\s*theorem)?|clt)$/i },
  { app: "theorem", preset: "buffon", ko: "뷔퐁의 바늘", en: "Buffon's needle", w: 560, h: 520, alias: /^((뷔퐁|뷰퐁|버폰)(의)?\s*바늘(\s*문제)?|buffon'?s?\s*needle)$/i },
  { app: "theorem", preset: "basel", ko: "바젤 문제 · Σ1/n² = π²/6", en: "Basel problem · Σ1/n² = π²/6", w: 560, h: 480, alias: /^(바젤\s*문제|basel(\s*problem)?)$/i },
  { app: "theorem", preset: "fta", ko: "대수학의 기본 정리", en: "Fundamental theorem of algebra", w: 560, h: 480, alias: /^(대수학의\s*기본\s*정리|fundamental\s*theorem\s*of\s*algebra)$/i },
  { app: "theorem", preset: "napoleon", ko: "나폴레옹 정리", en: "Napoleon's theorem", w: 560, h: 560, alias: /^(나폴레옹(의)?\s*정리|napoleon'?s?\s*theorem)$/i },
  { app: "theorem", preset: "pick", ko: "픽의 정리", en: "Pick's theorem", w: 560, h: 480, alias: /^(픽(의)?\s*정리|pick'?s?\s*theorem)$/i },
  // ── 재료·결정 (결정 구조·압전체·MOF/COF·고분자·준결정 — 한 상자 안에서 위쪽 분류로 갈아탄다)
  { app: "material", preset: "nacl", ko: "재료·결정 · 염화 나트륨 결정", en: "Materials · NaCl crystal", w: 600, h: 820, alias: /^(재료(\s*·?\s*결정)?|결정\s*구조|단위\s*세포|materials?|crystal\s*structures?|unit\s*cell|nacl(\s*(결정|crystal))?|암염|소금\s*결정|rock\s*salt)$/i },
  { app: "material", preset: "cscl", ko: "재료·결정 · 염화 세슘", en: "Materials · CsCl", w: 600, h: 820, alias: /^(cscl(\s*(결정|crystal))?|염화\s*세슘(\s*결정)?|caesium\s*chloride|cesium\s*chloride)$/i },
  { app: "material", preset: "diamond", ko: "재료·결정 · 다이아몬드", en: "Materials · Diamond", w: 600, h: 820, alias: /^(다이아몬드(\s*(구조|결정))?|diamond(\s*(structure|crystal))?)$/i },
  { app: "material", preset: "graphite", ko: "재료·결정 · 흑연", en: "Materials · Graphite", w: 600, h: 820, alias: /^(흑연|graphite)$/i },
  { app: "material", preset: "graphene", ko: "재료·결정 · 그래핀", en: "Materials · Graphene", w: 600, h: 820, alias: /^(그래핀|graphene)$/i },
  { app: "material", preset: "si", ko: "재료·결정 · 규소 결정", en: "Materials · Silicon crystal", w: 600, h: 820, alias: /^(규소(\s*결정)?|실리콘(\s*결정)?|silicon(\s*crystal)?)$/i },
  { app: "material", preset: "cu", ko: "재료·결정 · 면심 입방 (구리)", en: "Materials · fcc (copper)", w: 600, h: 820, alias: /^(면심\s*입방(\s*격자)?|fcc(\s*lattice)?|구리\s*결정|copper\s*crystal)$/i },
  { app: "material", preset: "fe", ko: "재료·결정 · 체심 입방 (철)", en: "Materials · bcc (iron)", w: 600, h: 820, alias: /^(체심\s*입방(\s*격자)?|bcc(\s*lattice)?|철\s*결정|iron\s*crystal)$/i },
  { app: "material", preset: "mg", ko: "재료·결정 · 육방 조밀 (마그네슘)", en: "Materials · hcp (magnesium)", w: 600, h: 820, alias: /^(육방\s*조밀(\s*(쌓기|격자))?|hcp(\s*lattice)?|마그네슘\s*결정)$/i },
  { app: "material", preset: "zns", ko: "재료·결정 · 섬아연석 ZnS", en: "Materials · Zinc blende ZnS", w: 600, h: 820, alias: /^(섬아연석|zns|zinc\s*blende|sphalerite)$/i },
  { app: "material", preset: "caf2", ko: "재료·결정 · 형석 CaF₂", en: "Materials · Fluorite CaF₂", w: 600, h: 820, alias: /^(형석|caf2|caf₂|fluorite)$/i },
  { app: "material", preset: "mgo", ko: "재료·결정 · 산화 마그네슘", en: "Materials · MgO", w: 600, h: 820, alias: /^(mgo|산화\s*마그네슘(\s*결정)?|magnesia)$/i },
  { app: "material", preset: "rutile", ko: "재료·결정 · 루틸 TiO₂", en: "Materials · Rutile TiO₂", w: 600, h: 820, alias: /^(루틸|rutile|tio2|tio₂|이산화\s*타이타늄)$/i },
  { app: "material", preset: "perovskite", ko: "재료·결정 · 페로브스카이트", en: "Materials · Perovskite", w: 600, h: 820, alias: /^(페로브스카이트|perovskite|catio3|catio₃)$/i },
  { app: "material", preset: "quartz", ko: "재료·결정 · 석영 (압전)", en: "Materials · Quartz (piezo)", w: 600, h: 900, alias: /^(α?-?석영|quartz|α-?quartz|sio2\s*결정|sio₂\s*결정)$/i },
  { app: "material", preset: "batio3", ko: "재료·결정 · 티탄산 바륨 (압전·강유전)", en: "Materials · BaTiO₃ (piezo, ferroelectric)", w: 600, h: 900, alias: /^(batio3|batio₃|티탄산\s*바륨|barium\s*titanate)$/i },
  { app: "material", preset: "pzt", ko: "재료·결정 · PZT 압전 세라믹", en: "Materials · PZT piezoceramic", w: 600, h: 900, alias: /^(pzt|지르콘\s*티탄산\s*납|lead\s*zirconate\s*titanate|압전(\s*(소자|세라믹|체))?|piezo(electric)?s?)$/i },
  { app: "material", preset: "zno", ko: "재료·결정 · 산화 아연 (우르차이트)", en: "Materials · ZnO (wurtzite)", w: 600, h: 900, alias: /^(zno|산화\s*아연|zinc\s*oxide|우르차이트|wurtzite)$/i },
  { app: "material", preset: "aln", ko: "재료·결정 · 질화 알루미늄", en: "Materials · AlN", w: 600, h: 900, alias: /^(aln|질화\s*알루미늄|aluminium\s*nitride|aluminum\s*nitride)$/i },
  { app: "material", preset: "pvdf", ko: "재료·결정 · PVDF (압전 고분자)", en: "Materials · PVDF (piezo polymer)", w: 600, h: 900, alias: /^(pvdf|폴리플루오린화\s*비닐리덴|polyvinylidene\s*fluoride)$/i },
  { app: "material", preset: "mof5", ko: "재료·결정 · MOF-5", en: "Materials · MOF-5", w: 600, h: 820, alias: /^(mof-?5|mof|금속\s*유기\s*골격체|metal[-\s]*organic\s*frameworks?|irmof-?1)$/i },
  { app: "material", preset: "zif8", ko: "재료·결정 · ZIF-8", en: "Materials · ZIF-8", w: 600, h: 820, alias: /^(zif-?8|zif)$/i },
  { app: "material", preset: "cof1", ko: "재료·결정 · COF-1", en: "Materials · COF-1", w: 600, h: 820, alias: /^(cof-?1|cof|공유\s*유기\s*골격체|covalent\s*organic\s*frameworks?)$/i },
  { app: "material", preset: "cof5", ko: "재료·결정 · COF-5", en: "Materials · COF-5", w: 600, h: 820, alias: /^(cof-?5)$/i },
  { app: "material", preset: "pe", ko: "재료·결정 · 폴리에틸렌", en: "Materials · Polyethylene", w: 600, h: 820, alias: /^(폴리에틸렌|polyethylene|pe|hdpe|ldpe|고분자|polymers?)$/i },
  { app: "material", preset: "pvc", ko: "재료·결정 · PVC", en: "Materials · PVC", w: 600, h: 820, alias: /^(pvc|폴리염화\s*비닐|polyvinyl\s*chloride)$/i },
  { app: "material", preset: "ptfe", ko: "재료·결정 · 테플론 (PTFE)", en: "Materials · Teflon (PTFE)", w: 600, h: 820, alias: /^(ptfe|테플론|teflon|polytetrafluoroethylene|폴리테트라플루오로에틸렌)$/i },
  { app: "material", preset: "nylon66", ko: "재료·결정 · 나일론-6,6", en: "Materials · Nylon-6,6", w: 600, h: 820, alias: /^(나일론(-?6,?6)?|nylon(-?6,?6)?)$/i },
  { app: "material", preset: "pet", ko: "재료·결정 · PET", en: "Materials · PET", w: 600, h: 820, alias: /^(pet|폴리에틸렌\s*테레프탈레이트|polyethylene\s*terephthalate|페트)$/i },
  { app: "material", preset: "ps", ko: "재료·결정 · 폴리스타이렌", en: "Materials · Polystyrene", w: 600, h: 820, alias: /^(폴리스타이렌|폴리스티렌|polystyrene|ps)$/i },
  { app: "material", preset: "penrose", ko: "재료·결정 · 펜로즈 타일링 (준결정)", en: "Materials · Penrose tiling (quasicrystal)", w: 600, h: 820, alias: /^(펜로즈(\s*타일(링)?)?|penrose(\s*tiling)?|준결정|quasi-?crystals?|셰흐트만|shechtman)$/i },
  { app: "material", preset: "icosa", ko: "재료·결정 · 정이십면체 준결정 클러스터", en: "Materials · Icosahedral quasicrystal cluster", w: 600, h: 820, alias: /^((정이십면체|icosahedral)\s*(준결정|quasicrystal|클러스터|cluster)|매케이\s*클러스터|mackay\s*cluster)$/i },
  // ── 천문학 (상자 하나에 천체 하나 — 성단·성운은 안에서 종류를 바꾸면 이름도 따라간다)
  { app: "astro", preset: "sun", ko: "천문학 · 태양", en: "Astronomy · The Sun", w: 600, h: 700, alias: /^(태양|해|(the\s*)?sun|태양\s*표면|흑점|sunspots?|홍염|prominences?|코로나|corona|쌀알\s*무늬|granulation)$/i },
  { app: "astro", preset: "earth", ko: "천문학 · 행성 지구", en: "Astronomy · Planet Earth", w: 600, h: 700, alias: /^(행성\s*지구|우주에서\s*본\s*지구|planet\s*earth|earth\s*from\s*space|blue\s*marble)$/i },
  { app: "astro", preset: "moon", ko: "천문학 · 달과 위상", en: "Astronomy · The Moon and its phases", w: 600, h: 700, alias: /^(달|(the\s*)?moon|달의\s*위상|위상\s*변화|(moon|lunar)\s*phases?|초승달|보름달|상현달|하현달|그믐달|월령)$/i },
  { app: "astro", preset: "mars", ko: "천문학 · 화성", en: "Astronomy · Mars", w: 600, h: 700, alias: /^(화성|mars|올림푸스\s*산|olympus\s*mons|포보스|데이모스|phobos|deimos)$/i },
  { app: "astro", preset: "jupiter", ko: "천문학 · 목성", en: "Astronomy · Jupiter", w: 600, h: 700, alias: /^(목성|jupiter|대적점|great\s*red\s*spot)$/i },
  { app: "astro", preset: "saturn", ko: "천문학 · 토성", en: "Astronomy · Saturn", w: 600, h: 700, alias: /^(토성|saturn|토성\s*고리|saturn'?s\s*rings)$/i },
  { app: "astro", preset: "solar", ko: "천문학 · 태양계와 케플러 법칙", en: "Astronomy · Solar System and Kepler's laws", w: 640, h: 760, alias: /^(천문학?|astronomy|태양계|solar\s*system|행성들?|planets|케플러(의)?(\s*법칙)?|kepler'?s?\s*laws?|행성\s*궤도|planetary\s*orbits?|핼리\s*혜성|halley'?s?\s*comet)$/i },
  { app: "astro", preset: "star", ko: "천문학 · 별의 색과 크기", en: "Astronomy · Star colour and size", w: 600, h: 860, alias: /^(별|항성|stars?|분광형|spectral\s*(types?|class(es)?)|흑체\s*복사|black\s*body(\s*radiation)?|blackbody(\s*radiation)?|별의\s*색)$/i },
  { app: "astro", preset: "hr", ko: "천문학 · HR도", en: "Astronomy · HR diagram", w: 600, h: 860, alias: /^(hr\s*도|h\s*-?\s*r\s*(도|diagram)|헤르츠스프룽[-\s]*러셀(\s*도)?|hertzsprung[-\s]*russell(\s*diagram)?|주계열(성)?|main\s*sequence)$/i },
  { app: "astro", preset: "proxima", ko: "천문학 · 프록시마 센타우리", en: "Astronomy · Proxima Centauri", w: 600, h: 760, alias: /^(프록시마(\s*센타우리)?(\s*b)?|proxima(\s*centauri)?(\s*b)?|알파\s*센타우리|alpha\s*centauri|가까운\s*별들?|nearest\s*stars?)$/i },
  { app: "astro", preset: "pleiades", ko: "천문학 · 산개 성단 (플레이아데스)", en: "Astronomy · Open cluster (Pleiades)", w: 600, h: 860, alias: /^(성단|산개\s*성단|플레이아데스(\s*성단)?|좀생이별|pleiades|m\s*45|open\s*clusters?|star\s*clusters?)$/i },
  { app: "astro", preset: "globular", ko: "천문학 · 구상 성단 (M13)", en: "Astronomy · Globular cluster (M13)", w: 600, h: 860, alias: /^(구상\s*성단|globular\s*clusters?|헤라클레스\s*(구상\s*)?성단|hercules\s*cluster)$/i },
  { app: "astro", preset: "orion", ko: "천문학 · 오리온 성운", en: "Astronomy · Orion Nebula", w: 600, h: 720, alias: /^(성운|nebulae?|nebulas|오리온\s*(대\s*)?성운|orion\s*nebula|m\s*42|발광\s*성운|emission\s*nebulae?)$/i },
  { app: "astro", preset: "ring", ko: "천문학 · 고리 성운 (행성상 성운)", en: "Astronomy · Ring Nebula (planetary nebula)", w: 600, h: 720, alias: /^(행성상\s*성운|고리\s*성운|planetary\s*nebulae?|ring\s*nebula|m\s*57)$/i },
  { app: "astro", preset: "supernova", ko: "천문학 · 초신성", en: "Astronomy · Supernova", w: 600, h: 640, alias: /^(초신성(\s*폭발)?|찬드라세카르(\s*(한계|질량))?|supernovae?|supernova\s*explosion|chandrasekhar(\s*(limit|mass))?)$/i },
  { app: "astro", preset: "crab", ko: "천문학 · 게 성운 (초신성 잔해)", en: "Astronomy · Crab Nebula (supernova remnant)", w: 600, h: 720, alias: /^(게\s*성운|초신성\s*잔해|crab\s*nebula|supernova\s*remnants?)$/i },
  { app: "astro", preset: "galaxy", ko: "천문학 · 은하", en: "Astronomy · Galaxies", w: 600, h: 760, alias: /^(은하|우리\s*은하|은하수|galaxy|galaxies|(the\s*)?milky\s*way|나선\s*은하|spiral\s*galaxy|타원\s*은하|elliptical\s*galaxy|허블\s*분류|은하\s*분류|hubble\s*(classification|sequence|tuning\s*fork))$/i },
  // ── 3D 지구 (지구과학 — 대기·해양 순환, 엘니뇨, 계절, 기후, 조석을 한 지구본에 겹쳐 본다)
  { app: "earth", preset: "earth", ko: "3D 지구", en: "3D Earth", w: 760, h: 900, alias: /^(3\s*d\s*지구(본)?|지구(본)?|지구\s*모형|지구\s*과학|(3\s*d\s*)?earth|globe|earth\s*science)$/i },
  { app: "earth", preset: "atm", ko: "3D 지구 · 대기 대순환", en: "3D Earth · Global winds", w: 760, h: 1080, alias: /^(대기\s*(대)?순환|대기\s*대\s*순환|3\s*세포(\s*모형)?|해들리\s*(순환|세포)|무역풍|편서풍|극동풍|전향력|코리올리(\s*(효과|힘))?|(global\s*)?(atmospheric\s*)?circulation|global\s*winds|hadley\s*cells?|trade\s*winds|westerlies|coriolis(\s*(effect|force))?)$/i },
  { app: "earth", preset: "ocean", ko: "3D 지구 · 표층 해류", en: "3D Earth · Ocean currents", w: 760, h: 900, alias: /^(해류|표층\s*해류|해양\s*순환|난류와\s*한류|ocean\s*currents?|surface\s*currents?|ocean\s*circulation|gyres?|쿠로시오(\s*해류)?|kuroshio|멕시코\s*만류|gulf\s*stream|조경\s*수역)$/i },
  { app: "earth", preset: "thermohaline", ko: "3D 지구 · 심층 순환", en: "3D Earth · Deep ocean circulation", w: 760, h: 900, alias: /^(심층\s*순환|열염\s*순환|해양\s*컨베이어(\s*벨트)?|thermohaline(\s*circulation)?|(global\s*)?ocean\s*conveyor(\s*belt)?|deep\s*ocean\s*circulation)$/i },
  { app: "earth", preset: "enso", ko: "3D 지구 · 엘니뇨와 라니냐", en: "3D Earth · El Niño and La Niña", w: 760, h: 1120, alias: /^(엘\s*니뇨(\s*(와|·|,)?\s*라\s*니냐)?|라\s*니냐|엔소|el\s*ni(ñ|n)o(\s*(and|&|\/)\s*la\s*ni(ñ|n)a)?|la\s*ni(ñ|n)a|enso|워커\s*순환|walker\s*circulation)$/i },
  { app: "earth", preset: "seasons", ko: "3D 지구 · 계절과 공전", en: "3D Earth · Seasons and the orbit", w: 760, h: 900, alias: /^(계절(의\s*변화)?|계절\s*변화|(지구\s*)?공전(\s*궤도)?|자전축(\s*기울기)?|seasons?|earth'?s?\s*orbit|axial\s*tilt|밀란코비치(\s*주기)?|milankovitch(\s*cycles?)?|남중\s*고도|낮의?\s*길이|solar\s*altitude|day\s*length)$/i },
  { app: "earth", preset: "climate", ko: "3D 지구 · 기후와 온실 효과", en: "3D Earth · Climate and the greenhouse effect", w: 760, h: 900, alias: /^(기후(\s*변화)?|온실\s*효과|복사\s*평형|알베도|지구\s*온난화|greenhouse(\s*effect)?|climate(\s*change)?|global\s*warming|albedo|energy\s*balance|radiative\s*equilibrium)$/i },
  { app: "earth", preset: "tides", ko: "3D 지구 · 달과 조석", en: "3D Earth · The Moon and tides", w: 760, h: 900, alias: /^(조석|밀물(과|\s*·?\s*)?\s*썰물|조수|사리|조금|기조력|tides?|tidal\s*(forces?|bulges?)|spring\s*tides?|neap\s*tides?)$/i },
  // ── 생명과학 (상자 하나 = 주제 하나 · 복제/전사/번역과 동물/식물/세균 세포는 안의 알약으로 갈아탄다)
  { app: "bio", preset: "dna", ko: "DNA 이중 나선", en: "DNA double helix", w: 600, h: 520, alias: /^(dna(\s*(이중\s*)?나선)?|이중\s*나선|디엔에이|double\s*helix|dna\s*double\s*helix|염기\s*쌍|base\s*pairs?)$/i },
  { app: "bio", preset: "replication", ko: "DNA 복제", en: "DNA replication", w: 640, h: 560, alias: /^((dna\s*)?복제|복제\s*분기점|오카자키(\s*절편)?|(dna\s*)?replication|replication\s*fork|okazaki(\s*fragments?)?)$/i },
  { app: "bio", preset: "transcription", ko: "전사 (DNA → mRNA)", en: "Transcription (DNA → mRNA)", w: 640, h: 560, alias: /^(전사|transcription|rna\s*중합\s*효소|rna\s*polymerase)$/i },
  { app: "bio", preset: "translation", ko: "번역 (mRNA → 단백질)", en: "Translation (mRNA → protein)", w: 640, h: 560, alias: /^(번역|리보솜|단백질\s*합성|translation|ribosomes?|protein\s*synthesis|central\s*dogma|중심\s*원리|복제\s*·?\s*전사\s*·?\s*번역)$/i },
  { app: "bio", preset: "codon", ko: "코돈 번역기 · 돌연변이", en: "Codon translator · mutations", w: 600, h: 900, alias: /^(코돈(\s*(표|번역기?|바퀴))?|유전\s*암호|돌연변이|틀\s*이동|codons?(\s*(table|translator|wheel))?|genetic\s*code|mutations?|frameshift)$/i },
  { app: "bio", preset: "pcr", ko: "PCR (중합 효소 연쇄 반응)", en: "PCR (polymerase chain reaction)", w: 600, h: 640, alias: /^(pcr|중합\s*효소\s*연쇄\s*반응|polymerase\s*chain\s*reaction)$/i },
  { app: "bio", preset: "gel", ko: "전기 영동 · DNA 지문", en: "Gel electrophoresis · DNA fingerprinting", w: 600, h: 640, alias: /^((겔\s*)?전기\s*영동|dna\s*지문|유전자\s*감식|친자\s*확인|범인\s*찾기|(gel\s*)?electrophoresis|dna\s*fingerprint(ing)?|paternity(\s*test)?)$/i },
  { app: "bio", preset: "mendel", ko: "멘델 교배기", en: "Mendel's crosses", w: 600, h: 820, alias: /^(멘델(의)?(\s*(교배기?|유전\s*법칙|법칙))?|퍼넷\s*사각형|교배|유전\s*법칙|반성\s*유전|불완전\s*우성|abo\s*혈액형|mendel(ian)?(\s*(genetics|crosses?|inheritance))?|punnett\s*square|sex[-\s]*linked(\s*inheritance)?|incomplete\s*dominance)$/i },
  { app: "bio", preset: "hw", ko: "하디–바인베르크 · 유전적 부동", en: "Hardy–Weinberg & genetic drift", w: 600, h: 700, alias: /^(하디[-–\s]*바인베르크(\s*(법칙|평형))?|유전적\s*부동|유전자\s*부동|병목\s*효과|창시자\s*효과|집단\s*유전학?|hardy[-–\s]*weinberg(\s*(equilibrium|principle))?|genetic\s*drift|bottleneck\s*effect|founder\s*effect|population\s*genetics)$/i },
  { app: "bio", preset: "animalcell", ko: "3D 세포 · 동물 세포", en: "3D cell · Animal cell", w: 600, h: 700, alias: /^((3d\s*)?세포(\s*구조)?|동물\s*세포|소기관|세포\s*소기관|(3d\s*)?cell(\s*structure)?|animal\s*cell|organelles?)$/i },
  { app: "bio", preset: "plantcell", ko: "3D 세포 · 식물 세포", en: "3D cell · Plant cell", w: 600, h: 700, alias: /^(식물\s*세포|plant\s*cell)$/i },
  { app: "bio", preset: "bacterium", ko: "3D 세포 · 세균", en: "3D cell · Bacterium", w: 600, h: 700, alias: /^(세균(\s*세포)?|박테리아|원핵\s*세포|bacteri(um|a|al\s*cell)|prokaryotic\s*cell|prokaryote)$/i },
  { app: "bio", preset: "ap", ko: "활동 전위 (호지킨–헉슬리)", en: "Action potential (Hodgkin–Huxley)", w: 600, h: 720, alias: /^(활동\s*전위|막\s*전위|호지킨[-–\s]*헉슬리|뉴런|신경\s*세포|action\s*potential|hodgkin[-–\s]*huxley|neurons?|nerve\s*impulse)$/i },
  { app: "bio", preset: "myelin", ko: "도약 전도 · 말이집", en: "Saltatory conduction · myelin", w: 600, h: 420, alias: /^(도약\s*전도|말이집|수초|랑비에\s*결절|흥분\s*전도|saltatory\s*conduction|myelin(ated\s*axon)?|nodes?\s*of\s*ranvier|nerve\s*conduction)$/i },
  { app: "bio", preset: "synapse", ko: "시냅스", en: "Synapse", w: 600, h: 700, alias: /^(시냅스|흥분\s*전달|신경\s*전달\s*물질|synapses?|synaptic\s*transmission|neurotransmitters?)$/i },
  // ── 생명과학 B2 (대사 · 사람 몸 · 생태 · 진화 · 인공 생명) — 목록은 bio/b2/index.ts. 별칭은 글 전체가 맞을 때만
  ...B2_SUBJECTS.map((b): SimPreset => ({ app: "bio", preset: b.key, ko: b.ko, en: b.en, w: 640, h: 720, alias: wholeAlias(b) })),
];

/**
 * B2 별칭은 글 속 어디든 맞는 줄기(예: "vaccin", "점균")로 적혀 있다. 그대로 쓰면 수식·다른 그림 이름을 가로채므로
 * "앞뒤로 글자 몇 개까지만 붙은 짧은 말"로 좁힌다 — = ^ \\ 같은 수식 글자가 들어가면 맞지 않는다.
 * 로지스틱(사상)·logistic (map)은 분기 도표 그림(math/figures.ts)이 먼저 쓰던 말이라 비켜 준다.
 */
function wholeAlias(b: { ko: string; en: string; alias: RegExp }): RegExp {
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const word = String.raw`[\p{L}\p{N}\s·'’\-–]`;
  return new RegExp(String.raw`^(?!(?:로지스틱|logistic)(?:\s*(?:사상|맵|map))?$)(?:${word}{0,8}?(?:${b.alias.source})${word}{0,16}|${esc(b.ko)}|${esc(b.en)})$`, "iu");
}

export function parseSim(input: string): SimPreset | null {
  const t = input.trim();
  if (!t) return null;
  return SIM_PRESETS.find((p) => p.alias.test(t)) ?? null;
}

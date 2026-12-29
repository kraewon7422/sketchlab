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
  { app: "physics", preset: "nuclear", ko: "물리 샌드박스 · 핵·천체", en: "Physics sandbox · Nuclear & astro", w: 760, h: 600, alias: /^(핵\s*[·.,]?\s*천체|핵\s*물리(학)?|원자핵|nuclear(\s*(&|and)?\s*astro(physics)?)?|nuclear\s*physics)$/i },
  { app: "physics", preset: "nuclear/fission", ko: "물리 샌드박스 · 핵분열", en: "Physics sandbox · Nuclear fission", w: 760, h: 600, alias: /^(핵\s*분열|연쇄\s*반응|원자로|(nuclear\s*)?fission|chain\s*reaction|nuclear\s*reactor)$/i },
  { app: "physics", preset: "nuclear/fusion", ko: "물리 샌드박스 · 핵융합", en: "Physics sandbox · Nuclear fusion", w: 760, h: 600, alias: /^(핵\s*융합|(nuclear\s*)?fusion|d\s*[-–]\s*t\s*(fusion|reaction)?)$/i },
  { app: "physics", preset: "nuclear/fusion:pp", ko: "물리 샌드박스 · 양성자–양성자 연쇄", en: "Physics sandbox · Proton–proton chain", w: 760, h: 600, alias: /^(양성자\s*[-–]?\s*양성자\s*연쇄(\s*반응)?|pp\s*연쇄|태양의\s*핵융합|(proton\s*[-–]?\s*proton|pp)\s*chain)$/i },
  { app: "physics", preset: "nuclear/fusion:lawson", ko: "물리 샌드박스 · 로슨 조건", en: "Physics sandbox · Lawson criterion", w: 760, h: 600, alias: /^(로슨(\s*조건)?|lawson(\s*criterion)?|triple\s*product)$/i },
  { app: "physics", preset: "nuclear/battery", ko: "물리 샌드박스 · 핵전지", en: "Physics sandbox · Nuclear battery", w: 760, h: 600, alias: /^(핵\s*전지|원자력\s*전지|방사성\s*동위원소\s*(열전\s*)?(발전기|전지)|베타\s*볼타(\s*전지)?|rtg|radioisotope\s*thermoelectric\s*generators?|betavoltaics?(\s*cells?)?|nuclear\s*batter(y|ies)|atomic\s*batter(y|ies))$/i },
  { app: "physics", preset: "nuclear/supernova", ko: "물리 샌드박스 · 초신성", en: "Physics sandbox · Supernova", w: 760, h: 600, alias: /^(초신성(\s*폭발)?|찬드라세카르(\s*(한계|질량))?|supernovae?|supernova\s*explosion|chandrasekhar(\s*(limit|mass))?)$/i },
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
];

export function parseSim(input: string): SimPreset | null {
  const t = input.trim();
  if (!t) return null;
  return SIM_PRESETS.find((p) => p.alias.test(t)) ?? null;
}

import katex from "katex";
import { ChevronDown } from "lucide-react";
import { useMemo, useState, type ReactElement } from "react";
import { tr } from "../i18n";
import { theme } from "../render/theme";

/**
 * ƒ 입력의 "작성법" — 접었다 펴는 LaTeX(KaTeX) 쓰는 법.
 * 줄을 톡 치면 그 예시가 입력창에 들어간다 (바로 추가하지 않고 고쳐 쓸 수 있게).
 * 모든 예시는 guide.test.ts가 실제로 그려지는지 확인한다.
 */

export interface GuideRow {
  /** 무엇 */
  what: string;
  /** 입력창에 칠 것 (없으면 설명만 — 코드 셀·검산처럼 ƒ 입력이 아닌 것) */
  code?: string;
  /** 보충 설명 (평문으로 쳐도 되는 것 등) */
  tip?: string;
  /** 식이 아닌 것 — KaTeX로 그리지 않고 글자 그대로 */
  plain?: boolean;
}

/** [한국어, English] */
type L = readonly [ko: string, en: string];

interface RawRow {
  what: L;
  code?: string;
  tip?: L;
  plain?: true;
}

/** 두 언어 데이터 → 읽을 때마다 지금 언어로 바뀌는 줄 (모듈을 읽을 때 한 번만 정해지지 않게) */
function live(groups: Array<{ title: L; rows: RawRow[] }>): Array<{ title: string; rows: GuideRow[] }> {
  return groups.map((g) => ({
    get title() {
      return tr(g.title[0], g.title[1]);
    },
    rows: g.rows.map((r) => {
      const row: GuideRow = {
        get what() {
          return tr(r.what[0], r.what[1]);
        },
      };
      if (r.code) row.code = r.code;
      const tip = r.tip;
      if (tip) Object.defineProperty(row, "tip", { get: () => tr(tip[0], tip[1]), enumerable: true });
      if (r.plain) row.plain = true;
      return row;
    }),
  }));
}

export const GUIDE: Array<{ title: string; rows: GuideRow[] }> = live([
  {
    title: ["그래프 — y= 로 시작하거나 x만 있는 식", "Graphs — start with y= or use only x"],
    rows: [
      { what: ["거듭제곱", "Powers"], code: "y=x^2-3", tip: ["두 글자 이상은 중괄호: x^{10}", "Use braces for 2+ characters: x^{10}"] },
      { what: ["분수", "Fractions"], code: "y=\\frac{1}{x-1}", tip: ["1/(x-1) 로 쳐도 돼요", "Typing 1/(x-1) works too"] },
      { what: ["루트", "Roots"], code: "y=\\sqrt{x}", tip: ["sqrt(x) · 세제곱근 \\sqrt[3]{x}", "sqrt(x) · cube root \\sqrt[3]{x}"] },
      { what: ["삼각함수", "Trig"], code: "y=2\\sin(3x)", tip: ["sin(x), cos, tan · π는 pi", "sin(x), cos, tan · type π as pi"] },
      { what: ["로그", "Logs"], code: "y=\\log_2 x", tip: ["자연로그 \\ln x", "natural log \\ln x"] },
      { what: ["지수", "Exponentials"], code: "y=e^{-x}" },
      { what: ["절댓값", "Absolute value"], code: "y=|x-1|" },
      { what: ["계수 슬라이더", "Sliders"], code: "y=ax^2+b", tip: ["한 글자 계수(a, b, k…)는 슬라이더가 생겨요", "Single-letter coefficients (a, b, k…) get sliders"] },
      { what: ["원·곡선", "Circles & curves"], code: "x^2+y^2=4", tip: ["x와 y가 둘 다 있는 식", "Any equation with both x and y"] },
      { what: ["극좌표", "Polar"], code: "r=2\\cos(3\\theta)", tip: ["θ는 \\theta", "type θ as \\theta"] },
      { what: ["정적분 (넓이)", "Definite integral (area)"], code: "\\int_0^2 x^2\\,dx" },
    ],
  },
  {
    title: ["방정식·행렬", "Equations & matrices"],
    rows: [
      { what: ["연립방정식", "Systems"], code: "2x+3y=7, x-y=1", tip: ["식을 쉼표로 나눠요 · 3원도 돼요", "Separate equations with commas · 3 unknowns work too"] },
      { what: ["행렬", "Matrix"], code: "[[1,2],[3,4]]", tip: ["행마다 [ ] · 행렬식·계수가 같이 나와요", "One [ ] per row · Also shows the determinant and rank"] },
      { what: ["역행렬", "Inverse"], code: "inv [[2,1],[1,3]]", tip: ["det · rref · rank · T 도 돼요", "det · rref · rank · T work too"] },
      { what: ["행렬의 곱", "Matrix product"], code: "[[1,2],[3,4]]*[[0,1],[1,0]]" },
    ],
  },
  {
    title: ["공간좌표", "3D coordinates"],
    rows: [
      { what: ["점 찍기", "Points"], code: "A(2,3,4), B(-1,2,0)", tip: ["이름(좌표)을 쉼표로", "Name(coordinates), separated by commas"] },
      { what: ["곡면", "Surfaces"], code: "z=x^2-y^2", tip: ["z = (x, y의 식) · 드래그해서 돌려 봐요", "z = (expression in x and y) · Drag to rotate"] },
      { what: ["구", "Sphere"], code: "(x-1)^2+y^2+z^2=4", tip: ["중심·반지름을 식에서 읽어요 · 펼친 식도 돼요", "Center and radius come from the equation · Expanded form works too"] },
      { what: ["평면", "Plane"], code: "x+2y+z=4", tip: ["쉼표로 구와 함께: x^2+y^2+z^2=9, z=1", "Add a sphere after a comma: x^2+y^2+z^2=9, z=1"] },
      { what: ["원기둥", "Cylinder"], code: "공간 x^2+y^2=4", tip: ["z가 없는 식은 앞에 '공간'을 붙여요", "For equations without z, put '3d' in front"] },
      { what: ["평행육면체", "Parallelepiped"], code: "평행육면체 (2,0,0),(1,2,0),(0,1,2)", tip: ["세 벡터 a, b, c · 부피 |a·(b×c)|가 같이 나와요", "Three vectors a, b, c · Also shows the volume |a·(b×c)|"] },
    ],
  },
  {
    title: ["텐서·위상·신경망", "Tensors, topology & neural nets"],
    rows: [
      { what: ["3D 텐서", "3D tensor"], code: "텐서 2x3x4", tip: ["값을 넣으려면 3겹 괄호 [[[1,2],[3,4]],[[5,6],[7,8]]]", "For values, use triple brackets [[[1,2],[3,4]],[[5,6],[7,8]]]"] },
      { what: ["도넛 ↔ 컵", "Donut ↔ mug"], code: "도넛 컵", tip: ["구멍이 하나인 모양은 위상수학에서 같아요 · 재생 단추", "Shapes with one hole are the same in topology · Press play"] },
      { what: ["신경망", "Neural net"], code: "신경망 3-4-4-2", tip: ["층마다 뉴런 수를 - 로 이어요 (층 2~8개, 층마다 16개까지)", "Neurons per layer, joined with - (2–8 layers, up to 16 per layer)"] },
    ],
  },
  {
    title: ["부등식·확률·집합", "Inequalities, probability & sets"],
    rows: [
      { what: ["부등식 영역", "Inequality region"], code: "y>x^2", tip: ["< 는 점선, ≤ 는 실선 경계 · 1<x+y<3 처럼 이어 써도 돼요", "< gives a dashed boundary, ≤ a solid one · Chains like 1<x+y<3 work too"] },
      { what: ["정규분포", "Normal"], code: "N(170,6^2), P(164<X<182)", tip: ["N(평균, 표준편차^2) · 뒤에 P(…)를 쓰면 그 확률을 칠해요", "N(mean, SD^2) · Add P(…) to shade that probability"] },
      { what: ["이항분포", "Binomial"], code: "B(10,0.3), P(X\\le 3)", tip: ["B(시행 횟수, 확률) · Po(λ) 포아송, U(a,b) 균등", "B(trials, probability) · Po(λ) Poisson, U(a,b) uniform"] },
      { what: ["벤 다이어그램", "Venn diagram"], code: "(A\\cup B)\\cap C", tip: ["\\cap ∩ · \\cup ∪ · A-B · A^c 여집합", "\\cap ∩ · \\cup ∪ · A-B · A^c complement"] },
      { what: ["투퍼 공식", "Tupper's formula"], code: "투퍼 공식", tip: ["그래프가 식 자기 모양이 되는 공식 · k=… 로 다른 그림", "A formula whose graph draws itself · Use k=… for other pictures"] },
    ],
  },
  {
    title: ["식만 쓰기 (그래프 없이)", "Formulas only (no graph)"],
    rows: [
      { what: ["합 (시그마)", "Sum (sigma)"], code: "\\sum_{k=1}^{n} k=\\frac{n(n+1)}{2}" },
      { what: ["극한", "Limit"], code: "\\lim_{x\\to 0}\\frac{\\sin x}{x}=1" },
      { what: ["근의 공식", "Quadratic formula"], code: "x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}" },
      { what: ["부등식", "Inequality"], code: "a^2+b^2\\ge 2ab" },
      { what: ["곱·나누기", "Multiply & divide"], code: "3\\times 4\\div 2=6" },
      { what: ["벡터·선분", "Vectors & segments"], code: "\\vec{a}\\cdot\\vec{b}=|\\vec{a}||\\vec{b}|\\cos\\theta" },
      { what: ["그리스 문자", "Greek letters"], code: "\\alpha+\\beta=\\pi" },
    ],
  },
]);

/** 식이 아닌 특별한 것 — 무엇을 치고, 그다음 어떻게 만지는지 */
export const SPECIAL_GUIDE: Array<{ title: string; rows: GuideRow[] }> = live([
  {
    title: ["직접 만져 보는 그림", "Interactive figures"],
    rows: [
      { plain: true, what: ["3D 텐서", "3D tensor"], code: "텐서 2x3x4", tip: ["칸을 톡 → 값 쓰기 · 겹·행·열 −/+로 크기 바꾸기 · 겹·행·열 단추로 단면 · 드래그로 돌리기", "Tap a cell to type a value · Layer/row/column −/+ to resize · Layer/row/column buttons for slices · Drag to rotate"] },
      { plain: true, what: ["도넛 ↔ 컵", "Donut ↔ mug"], code: "도넛 컵", tip: ["재생 단추나 슬라이더로 변형 · 드래그로 돌리기", "Morph it with play or the slider · Drag to rotate"] },
      { plain: true, what: ["구멍 수 (종수)", "Holes (genus)"], code: "종수 2", tip: ["구멍 −/+ (0 = 구, 1 = 도넛 … 4)", "Holes −/+ (0 = sphere, 1 = donut … 4)"] },
      { plain: true, what: ["신경망", "Neural net"], code: "신경망 3-4-2", tip: ["층마다 뉴런 −/+ · 은닉층 더하기·빼기 · 뉴런을 톡 하면 그 연결만", "Neurons −/+ per layer · Add or remove hidden layers · Tap a neuron to show only its connections"] },
      { plain: true, what: ["벤 직접 칠하기", "Shade a Venn"], code: "벤 3", tip: ["영역을 톡 → 칠하기·지우기, 아래 식은 저절로 · 집합 2개 ↔ 3개", "Tap a region to shade or clear it; the expression below updates itself · 2 ↔ 3 sets"] },
      { plain: true, what: ["확률 막대 고르기", "Pick bars"], code: "B(10,0.3)", tip: ["막대를 톡톡 → 고른 막대의 확률 합 · 정규분포는 축 위 동그라미를 끌어 구간", "Tap bars to add up their probabilities · For a normal curve, drag the dots on the axis to set the interval"] },
      { plain: true, what: ["3D 손잡이", "3D handles"], code: "평행육면체 (2,0,0),(1,2,0),(0,1,2)", tip: ["파란 동그라미(벡터 끝·점·구의 중심과 반지름·평면)를 끌어 옮기기 · 빈 곳을 끌면 돌리기", "Drag the blue dots (vector tips, points, sphere center and radius, planes) to move them · Drag empty space to rotate"] },
      { plain: true, what: ["그래프 따라가기", "Trace a graph"], code: "y=x^2", tip: ["곡선을 누른 채 끌면 그 점의 좌표", "Press and drag along a curve to read its coordinates"] },
    ],
  },
  {
    title: ["이름으로 부르는 함수·곡선·그림", "Functions, curves & figures by name"],
    rows: [
      { plain: true, what: ["컴퓨터 함수", "ML functions"], code: "y=relu(x)", tip: ["sigmoid · relu · leakyrelu · tanh · softplus · gelu · swish · step · sign", "sigmoid · relu · leakyrelu · tanh · softplus · gelu · swish · step · sign"] },
      { plain: true, what: ["해석 함수", "Special functions"], code: "y=zeta(x)", tip: ["zeta(리만 제타) · gamma(감마) · erf(오차함수)", "zeta (Riemann zeta) · gamma · erf (error function)"] },
      { plain: true, what: ["유명한 곡선", "Famous curves"], code: "푸리에 급수", tip: ["리만 제타 임계선 · 테일러 sin — 항의 수 N은 슬라이더", "Also fourier series · zeta critical · taylor sin — slide to change the number of terms N"] },
      { plain: true, what: ["프랙탈", "Fractals"], code: "만델브로 집합", tip: ["톡 하면 확대 · [톡 = 줄리아 c]로 바꾸면 끌어서 줄리아 집합 · 코흐·시에르핀스키(혼돈 게임)·황금 나선은 단계 −/+ 와 수치", "Tap to zoom · Switch tapping to pick Julia c, then drag for Julia sets · Koch, Sierpiński (chaos game) and the golden spiral have step −/+ and numbers"] },
      { plain: true, what: ["위상수학 모양", "Topology shapes"], code: "뫼비우스 띠", tip: ["드래그로 돌리기 · 반 꼬임 수 −/+ (홀수면 면 하나) · 세잎 매듭은 p·q로 토러스 매듭 · 클라인 병", "Drag to rotate · Half-twists −/+ (odd = one side) · Trefoil knot: p and q make torus knots · Klein bottle"] },
      { plain: true, what: ["로렌츠 끌개", "Lorenz attractor"], code: "로렌츠 끌개", tip: ["σ·ρ·β 슬라이더 — ρ < 1 원점, ρ < 24.74 고정점, 그 위는 혼돈 · [나비 효과] 두 길 · [그려지는 모습]", "σ, ρ, β sliders — ρ < 1 origin, ρ < 24.74 fixed points, chaos above · [Butterfly effect] two paths · [Watch it draw]"] },
      { plain: true, what: ["로지스틱 사상", "Logistic map"], code: "로지스틱 사상", tip: ["옆으로 끌면 r 구간 확대 · 톡/슬라이더로 r → 주기·랴푸노프 지수 λ·xₙ 그래프", "Drag sideways to zoom into an r range · Tap or slide to pick r → period, Lyapunov exponent λ, xₙ plot"] },
      { plain: true, what: ["오일러 공식", "Euler's formula"], code: "오일러 공식", tip: ["점을 끌거나 θ 슬라이더 (θ = 180°에서 e^(iπ) + 1 = 0)", "Drag the point or use the θ slider (at θ = 180°, e^(iπ) + 1 = 0)"] },
      { plain: true, what: ["설명 접기", "Hide captions"], tip: ["그림 이름을 톡 하면 밑 설명이 접히고 펴진다 (다시 톡)", "Tap a figure's name to collapse or expand the caption below it"] },
      { plain: true, what: ["라이프 게임", "Game of Life"], code: "라이프 게임", tip: ["칸 톡 · 재생/멈춤 · 속도 · 한 세대 · 무작위 · 글라이더 총", "Tap cells · Play/pause · Speed · Step one generation · Random · Glider gun"] },
    ],
  },
  {
    title: ["ƒ 입력이 아닌 것", "Beyond the ƒ input"],
    rows: [
      { plain: true, what: ["코드 셀", "Code cells"], tip: ["ƒ의 '코드' 탭 → Python·JavaScript 셀 · Shift+Enter로 실행 · print·table·plot · 셀끼리 변수 공유", "ƒ → Code tab → Python or JavaScript cells · Shift+Enter to run · print, table, plot · Cells share variables"] },
      { plain: true, what: ["검산", "Check work"], tip: ["올가미로 풀이를 골라 [검산] → 줄마다 ✓·✗ (손글씨는 AI 설정이 있을 때)", "Lasso your solution and tap [Check] → ✓ or ✗ on each line (handwriting needs AI set up)"] },
      { plain: true, what: ["비슷한 문제", "Similar problems"], tip: ["문제를 골라 [비슷한 문제] (AI 설정) · 답은 테이프 아래, 앱이 답을 확인", "Select a problem and tap [Similar problems] (needs AI) · Answers hide under tape, and the app checks yours"] },
      { plain: true, what: ["노트에서 찾기", "Search notes"], tip: ["노트 이름 옆 🔍 · 적분·행렬 같은 말도 찾고, AI로 말로 물어보기", "🔍 next to the note name · Finds words like integral or matrix, or ask the AI in your own words"] },
    ],
  },
]);

/** 자주 쓰는 기호 — 표로만 보여 준다 */
export const SYMBOLS: string[] = ["\\le", "\\ge", "\\ne", "\\pm", "\\times", "\\div", "\\cdot", "\\infty", "\\theta", "\\pi", "\\angle", "\\triangle", "\\overline{AB}", "\\to"];

const render = (latex: string) => katex.renderToString(latex, { throwOnError: false, displayMode: false });

export function LatexGuide({ onPick }: { onPick: (code: string) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  const html = useMemo(() => (open ? GUIDE.map((g) => g.rows.map((r) => (r.code && !r.plain ? render(r.code) : ""))) : []), [open]);
  const symbols = useMemo(() => (open ? SYMBOLS.map(render) : []), [open]);

  return (
    <div style={{ marginTop: theme.space[3], border: `1px solid ${theme.color.sub}`, borderRadius: theme.radius.s }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          width: "100%",
          minHeight: 40,
          display: "flex",
          alignItems: "center",
          gap: theme.space[2],
          padding: `0 ${theme.space[3]}px`,
          border: "none",
          background: "transparent",
          color: theme.color.ink,
          fontSize: 14,
          fontWeight: 600,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span style={{ flex: 1 }}>{tr("작성법 — 식 쓰기 (KaTeX) · 특별한 것 쓰는 법", "How to write — formulas (KaTeX) & special inputs")}</span>
        <ChevronDown size={18} strokeWidth={1.6} style={{ transform: open ? "rotate(180deg)" : undefined, transition: `transform ${theme.motion.fast}ms` }} />
      </button>
      {open && (
        <div style={{ padding: `0 ${theme.space[3]}px ${theme.space[3]}px`, fontSize: 13 }}>
          <p style={{ margin: `0 0 ${theme.space[2]}px`, color: theme.color.asymptote }}>
            {tr("명령은 \\ 로 시작하고, 묶을 것은 { } 로 감싸요. 줄을 톡 치면 입력창에 들어가요.", "Commands start with \\ and groups go in { }. Tap a row to put it in the input box.")}
          </p>
          {GUIDE.map((g, gi) => (
            <Group key={g.title} title={g.title} rows={g.rows} html={html[gi] ?? []} onPick={onPick} />
          ))}
          <div style={{ marginTop: theme.space[3], fontWeight: 600 }}>{tr("자주 쓰는 기호", "Common symbols")}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(118px, 1fr))", gap: 4, marginTop: theme.space[1] }}>
            {SYMBOLS.map((code, i) => (
              <span key={code} style={{ display: "flex", justifyContent: "space-between", gap: 6, padding: "2px 6px", background: theme.color.selection, borderRadius: 4 }}>
                <code style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: 12 }}>{code}</code>
                <span dangerouslySetInnerHTML={{ __html: symbols[i] ?? "" }} />
              </span>
            ))}
          </div>
          <div style={{ marginTop: theme.space[4], paddingTop: theme.space[2], borderTop: `1px solid ${theme.color.sub}`, fontWeight: 700 }}>{tr("특별한 것 쓰는 법 (식이 아닌 그림·기능)", "Special inputs (figures and tools, not formulas)")}</div>
          {SPECIAL_GUIDE.map((g) => (
            <Group key={g.title} title={g.title} rows={g.rows} html={[]} onPick={onPick} />
          ))}
        </div>
      )}
    </div>
  );
}

/** 작성법 한 묶음 — 줄을 톡 치면 입력창에 (칠 것이 없는 줄은 설명만) */
function Group({ title, rows, html, onPick }: { title: string; rows: GuideRow[]; html: string[]; onPick: (code: string) => void }) {
  return (
    <div style={{ marginTop: theme.space[3] }}>
      <div style={{ fontWeight: 600, marginBottom: theme.space[1] }}>{title}</div>
      {rows.map((r, ri) => {
        const inner = (
          <>
            <span style={{ color: theme.color.asymptote, overflowWrap: "anywhere" }}>{r.what}</span>
            <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
              {r.code && <code style={{ fontFamily: "ui-monospace, Menlo, Consolas, monospace", fontSize: 12.5, overflowWrap: "anywhere" }}>{r.code}</code>}
              {html[ri] && <span style={{ overflowX: "auto", overflowY: "hidden", padding: "3px 0" }} dangerouslySetInnerHTML={{ __html: html[ri] }} />}
              {r.tip && <span style={{ fontSize: 11.5, color: theme.color.asymptote, overflowWrap: "anywhere" }}>{r.tip}</span>}
            </span>
          </>
        );
        const style = {
          width: "100%",
          display: "grid",
          gridTemplateColumns: tr("88px 1fr", "104px 1fr"),
          alignItems: "center",
          gap: theme.space[2],
          padding: `${theme.space[1]}px 0`,
          border: "none",
          borderTop: ri === 0 ? "none" : `1px solid ${theme.color.selection}`,
          background: "transparent",
          color: theme.color.ink,
          textAlign: "left",
          wordBreak: "keep-all",
        } as const;
        const code = r.code;
        return code ? (
          <button key={r.what} type="button" onClick={() => onPick(code)} style={{ ...style, cursor: "pointer" }}>
            {inner}
          </button>
        ) : (
          <div key={r.what} style={style}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

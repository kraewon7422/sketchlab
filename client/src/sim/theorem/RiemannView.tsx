import { useEffect, useMemo, useState, type ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import { Slider } from "../../render/figureKit";
import { Note } from "../notes";
import { MONO, ORANGE, Pills, Readout, SliderBox, Tex } from "./kit";
import type { RiemannState, ViewProps } from "./state";
import { criticalZeros, hardyZ, Li, primePi, zeta } from "./zeta";

/**
 * 리만 가설 — 2026.11.20 Levent Alpöge(Anthropic)가 공개 전 Claude 모델로 만든 증명을 Lean 코드로 발표.
 *   다음 날 Lean FRO와 Mathlib Initiative가 코드가 컴파일되고 표준 리만 가설을 진술함을 확인 (사람의 수학 검토는 진행 중).
 * 그림은 진술을 세 가지로 본다:
 *   임계선 위 Z(t) 그래프와 영점 · ζ(s)의 색 지도(정의역 색칠) · 소수 개수 π(x)와 Li(x)
 * 수치 확인: Platt & Trudgian, "The Riemann hypothesis is true up to 3·10¹²" (Bull. LMS 2021).
 * 리만 가설이면 |π(x) − Li(x)| < √x·ln x / (8π) (x ≥ 2657, Schoenfeld 1976).
 */

function hsl(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** ζ 색 지도: 가로 σ ∈ [−1, 2], 세로 t ∈ [0, T] (위가 T) — 임계선 σ = ½ 이 세로줄 */
function useDomainImage(w: number, h: number, T: number, on: boolean): string | null {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    const paint = (k: number) => {
      const IW = Math.max(16, Math.round(w * k));
      const IH = Math.max(16, Math.round(h * k));
      const c = document.createElement("canvas");
      c.width = IW;
      c.height = IH;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const img = ctx.createImageData(IW, IH);
      for (let j = 0; j < IH; j++) {
        const t = (1 - (j + 0.5) / IH) * T;
        for (let i = 0; i < IW; i++) {
          const sigma = -1 + ((i + 0.5) / IW) * 3;
          const z = zeta([sigma, t]);
          const mag = Math.hypot(z[0], z[1]);
          const arg = Math.atan2(z[1], z[0]);
          const hue = ((arg / (2 * Math.PI)) % 1 + 1) % 1;
          const lg = Math.log2(Math.max(mag, 1e-12));
          const band = lg - Math.floor(lg); // 크기 등고선
          const l = Number.isFinite(mag) ? 0.5 + 0.3 * band : 1; // 밝은 파스텔 — 종이 같은 흰 바탕과 어울리게
          const [r, g, b] = hsl(hue, 0.5, Math.max(0.2, Math.min(0.92, l)));
          const p = (j * IW + i) * 4;
          img.data[p] = r;
          img.data[p + 1] = g;
          img.data[p + 2] = b;
          img.data[p + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (alive) setHref(c.toDataURL("image/png"));
    };
    paint(0.3);
    const timer = setTimeout(() => paint(1), 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [w, h, T, on]);
  return href;
}

export function RiemannView({ W, interactive, st, set, tabs }: ViewProps<RiemannState>): ReactElement {
  const view = st.view === "line" ? "plane" : st.view;
  const T = Math.max(20, Math.min(100, st.T));
  const zeros = useMemo(() => criticalZeros(T), [T]);
  const H = Math.round(Math.min(W * 0.55, 340));
  const pad = { l: 40, r: 12, t: 14, b: 26 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  // ── 임계선 그래프
  const Zs = useMemo(() => {
    if (view !== "zt") return [];
    const n = 700;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * T;
      return { t, z: hardyZ(t) };
    });
  }, [T, view]);
  const zmax = Math.max(2, ...Zs.map((p) => Math.abs(p.z)));
  const ZX = (t: number) => pad.l + (t / T) * pw;
  const ZY = (z: number) => pad.t + ph / 2 - (z / zmax) * (ph / 2);

  // ── 색 지도
  const colorT = Math.min(T, 60);
  const img = useDomainImage(pw, ph, colorT, view === "color");

  // ── 소수
  const X = 10 ** Math.max(2, Math.min(5, st.logX));
  const pi = useMemo(() => primePi(100000), []);
  const primesPlot = useMemo(() => {
    if (view !== "primes") return null;
    const n = 400;
    const xs = Array.from({ length: n + 1 }, (_, i) => 2 + (i / n) * (X - 2));
    const piPts = xs.map((x) => pi[Math.floor(x)] ?? 0);
    const liPts = xs.map((x) => Li(x));
    const xl = xs.map((x) => x / Math.log(x));
    const band = xs.map((x) => (Math.sqrt(x) * Math.log(x)) / (8 * Math.PI));
    const ymax = Math.max(...liPts, ...piPts) * 1.05;
    return { xs, piPts, liPts, xl, band, ymax };
  }, [X, view, pi]);

  const tickT = T <= 30 ? 5 : T <= 60 ? 10 : 20;

  return (
    <div>
      {view === "plane" && (() => {
        // 복소평면: 가로 Re s, 세로 Im s — 자명하지 않은 영점이 모두 세로 점선 Re s = ½ 위에 쌓인다
        const PH = Math.round(Math.min(W * 0.95, 460));
        const q = { l: 14, r: 14, t: 12, b: 24 };
        const qw = W - q.l - q.r;
        const qh = PH - q.t - q.b;
        const s0 = -4.5;
        const s1 = 2.5;
        const PX = (sg: number) => q.l + ((sg - s0) / (s1 - s0)) * qw;
        const PY = (t: number) => q.t + qh / 2 - (t / T) * (qh / 2);
        // 이름표는 겹치지 않을 때만 (화면에서 앞 이름표와 13px 이상 떨어질 때)
        const labelled = new Set<number>();
        let lastY = Infinity;
        zeros.forEach((z, k) => {
          const y = PY(z);
          if (lastY - y >= 13 && y > q.t + 6) {
            labelled.add(k);
            lastY = y;
          }
        });
        return (
          <svg width={W} height={PH} role="img" aria-label={tr("복소평면 위 ζ의 영점", "Zeros of ζ in the complex plane")} style={{ display: "block" }}>
            <rect x={PX(0)} y={q.t} width={PX(1) - PX(0)} height={qh} fill="rgba(37,99,235,0.07)" />
            <line x1={q.l} x2={W - q.r} y1={PY(0)} y2={PY(0)} stroke={theme.color.sub} />
            <line x1={PX(0)} x2={PX(0)} y1={q.t} y2={q.t + qh} stroke={theme.color.sub} />
            <line x1={PX(1)} x2={PX(1)} y1={q.t} y2={q.t + qh} stroke="#D5DAE1" />
            <line x1={PX(0.5)} x2={PX(0.5)} y1={q.t} y2={q.t + qh} stroke={theme.color.accent} strokeWidth={1.3} strokeDasharray="5 4" />
            {[-4, -2].map((sg) => (
              <circle key={sg} cx={PX(sg)} cy={PY(0)} r={3.6} fill="#fff" stroke={theme.color.asymptote} strokeWidth={1.4} />
            ))}
            <path d={`M${PX(1) - 4},${PY(0) - 4}l8,8m0,-8l-8,8`} stroke={theme.color.ink} strokeWidth={1.4} />
            {zeros.flatMap((z, k) => [
              <circle key={`p${k}`} cx={PX(0.5)} cy={PY(z)} r={3.4} fill={ORANGE} stroke="#fff" strokeWidth={1} />,
              <circle key={`n${k}`} cx={PX(0.5)} cy={PY(-z)} r={3.4} fill={ORANGE} stroke="#fff" strokeWidth={1} />,
            ])}
            {zeros.map((z, k) =>
              labelled.has(k) ? (
                <text key={`l${k}`} x={PX(0.5) + 8} y={PY(z) + 3.5} fontSize={10} fill={ORANGE} fontFamily={MONO}>
                  {`½ + ${z.toFixed(2)}i`}
                </text>
              ) : null,
            )}
            {[-4, -2, 0, 1].map((sg) => (
              <text key={sg} x={PX(sg)} y={PY(0) + 15} fontSize={10.5} textAnchor="middle" fill={theme.color.asymptote} fontFamily={MONO}>
                {String(sg).replace("-", "−")}
              </text>
            ))}
            <text x={PX(0.5)} y={PH - 6} fontSize={11} textAnchor="middle" fill={theme.color.accent} fontFamily={MONO}>
              Re s = ½
            </text>
            <text x={W - q.r} y={PY(0) - 6} fontSize={11} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
              Re s
            </text>
            <text x={PX(0) - 5} y={q.t + 10} fontSize={11} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
              Im s
            </text>
            <text x={PX(0) - 5} y={q.t + 24} fontSize={10} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
              {`+${T}`}
            </text>
            <text x={PX(0) - 5} y={q.t + qh - 4} fontSize={10} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
              {`−${T}`}
            </text>
            <text x={PX(-3)} y={PY(0) - 8} fontSize={10} textAnchor="middle" fill={theme.color.asymptote}>
              {tr("자명한 영점", "trivial zeros")}
            </text>
          </svg>
        );
      })()}

      {view === "zt" && (
        <svg width={W} height={H} role="img" aria-label={tr("임계선 위의 Z(t)", "Z(t) on the critical line")} style={{ display: "block" }}>
          <line x1={pad.l} x2={W - pad.r} y1={ZY(0)} y2={ZY(0)} stroke={theme.color.sub} />
          {Array.from({ length: Math.floor(T / tickT) + 1 }, (_, k) => k * tickT).map((t) => (
            <g key={t}>
              <line x1={ZX(t)} x2={ZX(t)} y1={pad.t} y2={H - pad.b} stroke="#F0F2F5" />
              <text x={ZX(t)} y={H - 8} fontSize={11} textAnchor="middle" fill={theme.color.asymptote} fontFamily={MONO}>
                {t}
              </text>
            </g>
          ))}
          <path d={Zs.map((p, i) => `${i ? "L" : "M"}${ZX(p.t).toFixed(1)},${ZY(p.z).toFixed(1)}`).join("")} fill="none" stroke={theme.color.accent} strokeWidth={1.6} />
          {zeros.map((z, k) => (
            <g key={k}>
              <circle cx={ZX(z)} cy={ZY(0)} r={4} fill={ORANGE} stroke="#fff" strokeWidth={1.2} />
              {k < 6 && T <= 60 && W >= 480 && (
                <text x={ZX(z)} y={ZY(0) + (k % 2 ? 16 : -9)} fontSize={10.5} textAnchor="middle" fill={ORANGE} fontFamily={MONO}>
                  {z.toFixed(2)}
                </text>
              )}
            </g>
          ))}
          <text x={pad.l - 6} y={pad.t + 10} fontSize={11} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
            Z
          </text>
          <text x={W - pad.r} y={ZY(0) - 5} fontSize={11} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
            t
          </text>
        </svg>
      )}

      {view === "color" && (
        <svg width={W} height={H} role="img" aria-label={tr("ζ(s)의 색 지도", "Domain colouring of ζ(s)")} style={{ display: "block" }}>
          {img && <image href={img} x={pad.l} y={pad.t} width={pw} height={ph} preserveAspectRatio="none" style={{ imageRendering: "auto" }} />}
          {/* 임계띠 0 < σ < 1 (실선), 임계선 σ = 1/2 (점선) — 세로줄 */}
          {[0, 1].map((sg) => (
            <line key={sg} x1={pad.l + ((sg + 1) / 3) * pw} x2={pad.l + ((sg + 1) / 3) * pw} y1={pad.t} y2={pad.t + ph} stroke="#fff" strokeOpacity={0.75} strokeWidth={1} />
          ))}
          <line x1={pad.l + (1.5 / 3) * pw} x2={pad.l + (1.5 / 3) * pw} y1={pad.t} y2={pad.t + ph} stroke="#fff" strokeWidth={1.6} strokeDasharray="6 4" />
          {zeros
            .filter((z) => z <= colorT)
            .map((z, k) => (
              <circle key={k} cx={pad.l + (1.5 / 3) * pw} cy={pad.t + (1 - z / colorT) * ph} r={4.5} fill="none" stroke="#fff" strokeWidth={1.8} />
            ))}
          {[-1, 0, 0.5, 1, 2].map((sg) => (
            <text key={sg} x={pad.l + ((sg + 1) / 3) * pw} y={H - 8} fontSize={10.5} textAnchor="middle" fill={theme.color.ink} fontFamily={MONO}>
              {sg === 0.5 ? "½" : String(sg).replace("-", "−")}
            </text>
          ))}
          {Array.from({ length: Math.floor(colorT / 10) + 1 }, (_, k) => k * 10).map((t) => (
            <text key={t} x={pad.l - 6} y={pad.t + (1 - t / colorT) * ph + 4} fontSize={10.5} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
              {t}
            </text>
          ))}
        </svg>
      )}

      {view === "primes" && primesPlot && (
        <svg width={W} height={H} role="img" aria-label={tr("π(x)와 Li(x)", "π(x) and Li(x)")} style={{ display: "block" }}>
          {(() => {
            const { xs, piPts, liPts, xl, band, ymax } = primesPlot;
            const PX = (x: number) => pad.l + ((x - 2) / (X - 2)) * pw;
            const PY = (y: number) => pad.t + ph - (y / ymax) * ph;
            const line = (ys: number[]) => xs.map((x, i) => `${i ? "L" : "M"}${PX(x).toFixed(1)},${PY(ys[i]!).toFixed(1)}`).join("");
            const step = xs.map((x, i) => `${i ? "H" + PX(x).toFixed(1) + "V" : "M" + PX(x).toFixed(1) + ","}${PY(piPts[i]!).toFixed(1)}`).join("");
            const bandPath =
              xs.map((x, i) => `${i ? "L" : "M"}${PX(x).toFixed(1)},${PY(liPts[i]! + band[i]!).toFixed(1)}`).join("") +
              xs
                .map((x, i) => ({ x, i }))
                .reverse()
                .map(({ x, i }) => `L${PX(x).toFixed(1)},${PY(Math.max(0, liPts[i]! - band[i]!)).toFixed(1)}`)
                .join("") +
              "Z";
            return (
              <>
                <path d={bandPath} fill="rgba(37,99,235,0.08)" />
                <path d={line(xl)} fill="none" stroke={theme.color.asymptote} strokeWidth={1.2} strokeDasharray="5 3" />
                <path d={line(liPts)} fill="none" stroke={theme.color.accent} strokeWidth={1.6} />
                <path d={step} fill="none" stroke={ORANGE} strokeWidth={1.6} />
                <text x={pad.l + 8} y={pad.t + 14} fontSize={12} fill={ORANGE} fontFamily={MONO}>
                  π(x)
                </text>
                <text x={pad.l + 8} y={pad.t + 30} fontSize={12} fill={theme.color.accent} fontFamily={MONO}>
                  Li(x)
                </text>
                <text x={pad.l + 8} y={pad.t + 46} fontSize={12} fill={theme.color.asymptote} fontFamily={MONO}>
                  x / ln x
                </text>
                <text x={W - pad.r} y={H - 8} fontSize={11} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
                  {`x ≤ ${Math.round(X).toLocaleString("en-US")}`}
                </text>
              </>
            );
          })()}
        </svg>
      )}

      {tabs}
      <Readout>
        <span style={{ fontWeight: 600, display: "inline-block" }}>{tr("2026 증명 발표 (Claude)", "Proof announced 2026 (Claude)")}</span>{" "}
        <span style={{ color: theme.color.asymptote, display: "inline-block" }}>{tr("· Lean 형식 검증 통과 · 수학자 검토 중", "· Lean-verified · peer review ongoing")}</span>
      </Readout>
      {(view === "zt" || view === "plane") && (
        <Readout>
          {tr("영점 ", "Zeros ")}
          <span style={{ fontFamily: MONO, color: ORANGE }}>{zeros.length}</span>
          {` · 0 < t ≤ ${T}`}
        </Readout>
      )}
      <Pills
        value={view}
        label={tr("보기", "View")}
        options={[
          { v: "plane", label: tr("영점 지도", "Zeros") },
          { v: "zt", label: tr("Z(t) 그래프", "Z(t) graph") },
          { v: "color", label: tr("ζ 색 지도", "ζ colour map") },
          { v: "primes", label: tr("소수 세기", "Primes") },
        ]}
        onChange={(v) => set({ view: v }, true, tr("리만 보기", "Riemann view"))}
      />
      <SliderBox interactive={interactive} width={W}>
        {view !== "primes" ? (
          <Slider label="T" name={tr("t 범위", "t range")} value={T} min={20} max={100} step={1} show={`${T}`} onSlide={(v, done) => set({ T: v }, done, tr("t 범위", "t range"))} />
        ) : (
          <Slider label="x" name={tr("x 범위 (10의 거듭제곱)", "x range (power of 10)")} value={st.logX} min={2} max={5} step={0.05} show={`10^${st.logX.toFixed(1)}`} onSlide={(v, done) => set({ logX: v }, done, tr("x 범위", "x range"))} />
        )}
      </SliderBox>

      <Note>
        <Tex tex={"\\zeta(\\rho)=0,\\ 0<\\operatorname{Re}\\rho<1 \\;\\Rightarrow\\; \\operatorname{Re}\\rho=\\tfrac12"} />
        <br />
        {tr(
          "2026.11.20 Levent Alpöge(Anthropic)가 Claude로 만든 증명을 Lean 코드로 발표. 다음 날 Lean FRO·Mathlib이 진술과 컴파일을 확인.",
          "On 20 Nov 2026 Levent Alpöge (Anthropic) released a Claude-made proof as Lean code; the next day Lean FRO and Mathlib confirmed it compiles and states RH.",
        )}
      </Note>
      {view === "plane" && <Note>{tr("주황 점 = 자명하지 않은 영점 ζ(½ + it) = 0. 모두 점선 Re s = ½ 위, 위아래 대칭. 속 빈 점 = 자명한 영점 −2, −4, …, × = 극 s = 1.", "Orange dots = non-trivial zeros ζ(½ + it) = 0, all on the dashed line Re s = ½, mirrored above and below. Hollow dots = trivial zeros −2, −4, …; × = pole at s = 1.")}</Note>}
      {view === "zt" && <Note>{tr("Z(t)가 0을 지나는 곳(주황) = 임계선 Re s = ½ 위의 영점.", "Where Z(t) crosses 0 (orange) = a zero on the critical line Re s = ½.")}</Note>}
      {view === "color" && <Note>{tr("가로 σ, 세로 t. 색 = ζ의 방향, 줄무늬 = 크기. 모든 색이 모이는 점이 영점 — 모두 세로 점선 σ = ½ 위에 있다.", "σ across, t up. Colour = direction of ζ, stripes = size. Zeros are where all colours meet — all on the dashed vertical line σ = ½.")}</Note>}
      {view === "primes" && (
        <Note>
          {tr("리만 가설 ⇔ π(x)와 Li(x)의 차이가 √x·ln x 정도 (파란 띠, Schoenfeld 1976).", "RH ⇔ π(x) differs from Li(x) by about √x·ln x (blue band, Schoenfeld 1976).")}
          <div style={{ fontFamily: MONO, fontSize: 12, marginTop: 4, display: "grid", gridTemplateColumns: "repeat(4, auto)", gap: "2px 14px", justifyContent: "center", color: theme.color.ink }}>
            <span style={{ color: theme.color.asymptote }}>x</span>
            <span style={{ color: ORANGE }}>π(x)</span>
            <span style={{ color: theme.color.accent }}>Li(x)</span>
            <span style={{ color: theme.color.asymptote }}>x/ln x</span>
            {[100, 1000, 10000, 100000].map((x) => (
              <span key={x} style={{ display: "contents" }}>
                <span>{x.toLocaleString("en-US")}</span>
                <span>{pi[x]}</span>
                <span>{Li(x).toFixed(1)}</span>
                <span>{(x / Math.log(x)).toFixed(1)}</span>
              </span>
            ))}
          </div>
        </Note>
      )}
    </div>
  );
}

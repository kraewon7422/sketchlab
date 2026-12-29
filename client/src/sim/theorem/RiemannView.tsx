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

/** ζ 색 지도: 가로 t ∈ [0, T], 세로 σ ∈ [−1, 2] (위가 2) */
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
        const sigma = 2 - ((j + 0.5) / IH) * 3;
        for (let i = 0; i < IW; i++) {
          const t = ((i + 0.5) / IW) * T;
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
  const T = Math.max(20, Math.min(100, st.T));
  const zeros = useMemo(() => criticalZeros(T), [T]);
  const H = Math.round(Math.min(W * 0.55, 340));
  const pad = { l: 40, r: 12, t: 14, b: 26 };
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;

  // ── 임계선 그래프
  const Zs = useMemo(() => {
    if (st.view !== "line") return [];
    const n = 700;
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = (i / n) * T;
      return { t, z: hardyZ(t) };
    });
  }, [T, st.view]);
  const zmax = Math.max(2, ...Zs.map((p) => Math.abs(p.z)));
  const ZX = (t: number) => pad.l + (t / T) * pw;
  const ZY = (z: number) => pad.t + ph / 2 - (z / zmax) * (ph / 2);

  // ── 색 지도
  const colorT = Math.min(T, 60);
  const img = useDomainImage(pw, ph, colorT, st.view === "color");

  // ── 소수
  const X = 10 ** Math.max(2, Math.min(5, st.logX));
  const pi = useMemo(() => primePi(100000), []);
  const primesPlot = useMemo(() => {
    if (st.view !== "primes") return null;
    const n = 400;
    const xs = Array.from({ length: n + 1 }, (_, i) => 2 + (i / n) * (X - 2));
    const piPts = xs.map((x) => pi[Math.floor(x)] ?? 0);
    const liPts = xs.map((x) => Li(x));
    const xl = xs.map((x) => x / Math.log(x));
    const band = xs.map((x) => (Math.sqrt(x) * Math.log(x)) / (8 * Math.PI));
    const ymax = Math.max(...liPts, ...piPts) * 1.05;
    return { xs, piPts, liPts, xl, band, ymax };
  }, [X, st.view, pi]);

  const tickT = T <= 30 ? 5 : T <= 60 ? 10 : 20;

  return (
    <div>
      {st.view === "line" && (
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

      {st.view === "color" && (
        <svg width={W} height={H} role="img" aria-label={tr("ζ(s)의 색 지도", "Domain colouring of ζ(s)")} style={{ display: "block" }}>
          {img && <image href={img} x={pad.l} y={pad.t} width={pw} height={ph} preserveAspectRatio="none" style={{ imageRendering: "auto" }} />}
          {/* 임계띠 0 < σ < 1, 임계선 σ = 1/2 */}
          {[0, 1].map((s) => (
            <line key={s} x1={pad.l} x2={pad.l + pw} y1={pad.t + ((2 - s) / 3) * ph} y2={pad.t + ((2 - s) / 3) * ph} stroke="#fff" strokeOpacity={0.75} strokeWidth={1} />
          ))}
          <line x1={pad.l} x2={pad.l + pw} y1={pad.t + (1.5 / 3) * ph} y2={pad.t + (1.5 / 3) * ph} stroke="#fff" strokeWidth={1.6} strokeDasharray="6 4" />
          {zeros
            .filter((z) => z <= colorT)
            .map((z, k) => (
              <circle key={k} cx={pad.l + (z / colorT) * pw} cy={pad.t + (1.5 / 3) * ph} r={4.5} fill="none" stroke="#fff" strokeWidth={1.8} />
            ))}
          {[2, 1, 0.5, 0, -1].map((s) => (
            <text key={s} x={pad.l - 6} y={pad.t + ((2 - s) / 3) * ph + 4} fontSize={10.5} textAnchor="end" fill={theme.color.ink} fontFamily={MONO}>
              {s === 0.5 ? "½" : String(s).replace("-", "−")}
            </text>
          ))}
          <text x={pad.l - 6} y={H - 8} fontSize={10.5} textAnchor="end" fill={theme.color.asymptote} fontFamily={MONO}>
            {"σ ↕ t ↔"}
          </text>
          {Array.from({ length: Math.floor(colorT / 10) + 1 }, (_, k) => k * 10).map((t) => (
            <text key={t} x={pad.l + (t / colorT) * pw} y={H - 8} fontSize={10.5} textAnchor="middle" fill={theme.color.asymptote} fontFamily={MONO}>
              {t}
            </text>
          ))}
        </svg>
      )}

      {st.view === "primes" && primesPlot && (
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
      {st.view === "line" && (
        <Readout>
          {tr("영점 ", "Zeros ")}
          <span style={{ fontFamily: MONO, color: ORANGE }}>{zeros.length}</span>
          {` · 0 < t ≤ ${T}`}
        </Readout>
      )}
      <Pills
        value={st.view}
        label={tr("보기", "View")}
        options={[
          { v: "line", label: tr("임계선 영점", "Zeros") },
          { v: "color", label: tr("ζ 색 지도", "ζ colour map") },
          { v: "primes", label: tr("소수 세기", "Primes") },
        ]}
        onChange={(v) => set({ view: v }, true, tr("리만 보기", "Riemann view"))}
      />
      <SliderBox interactive={interactive} width={W}>
        {st.view !== "primes" ? (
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
      {st.view === "line" && <Note>{tr("Z(t)가 0을 지나는 곳(주황) = 임계선 Re s = ½ 위의 영점.", "Where Z(t) crosses 0 (orange) = a zero on the critical line Re s = ½.")}</Note>}
      {st.view === "color" && <Note>{tr("색 = ζ의 방향, 줄무늬 = 크기. 모든 색이 모이는 점이 영점 — 모두 점선 σ = ½ 위에 있다.", "Colour = direction of ζ, stripes = size. Zeros are where all colours meet — all on the dashed line σ = ½.")}</Note>}
      {st.view === "primes" && (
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

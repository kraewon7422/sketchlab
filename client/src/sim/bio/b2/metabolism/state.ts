import type { Inhib } from "./enzyme";
import type { Ferment, Shuttle } from "./respiration";

/** 대사 주제들의 저장 상태 (JSON) — 보기 파일과 떨어뜨려 목록(index.ts)이 보기를 끌어오지 않게 한다 */

export interface EnzymeState {
  plot: "mm" | "lb" | "tp";
  Vmax: number;
  Km: number;
  inh: Inhib;
  I: number;
  S: number;
  enz: "pepsin" | "amylase" | "trypsin";
  T: number;
  pH: number;
}

export const ENZYME_DEFAULTS: EnzymeState = { plot: "mm", Vmax: 100, Km: 2, inh: "none", I: 2, S: 4, enz: "amylase", T: 37, pH: 7 };

export interface PhotoState {
  view: "light" | "calvin" | "rate";
  I: number;
  C: number;
  T: number;
  x: "I" | "C" | "T";
  play: boolean;
}

export const PHOTO_DEFAULTS: PhotoState = { view: "light", I: 800, C: 400, T: 25, x: "I", play: true };

export interface RespState {
  o2: boolean;
  shuttle: Shuttle;
  ferment: Ferment;
  u: number;
  play: boolean;
}

export const RESP_DEFAULTS: RespState = { o2: true, shuttle: "malate", ferment: "lactate", u: 4, play: false };

export interface AtpState {
  pmf: number;
  c: 8 | 10;
  play: boolean;
}

export const ATP_DEFAULTS: AtpState = { pmf: 0.6, c: 8, play: true };

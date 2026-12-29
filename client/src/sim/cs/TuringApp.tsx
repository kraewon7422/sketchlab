import type { ReactElement } from "react";
import { tr } from "../../i18n";
import { theme } from "../../render/theme";
import type { SimAppProps } from "../types";

/** 자리 표시 — 곧 채운다 */
export default function App({ width, data }: SimAppProps): ReactElement {
  return <div style={{ width, padding: 16, color: theme.color.asymptote, fontSize: 13 }}>{tr("준비 중", "Coming soon")} · {data.preset}</div>;
}

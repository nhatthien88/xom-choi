import type { TyPhuView } from "../../../server/games/typhu.ts";
import type { GameProps } from "../common.tsx";
import "./typhu.css";

export function TyPhuIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function TyPhu(_: GameProps<TyPhuView>) {
  return <div className="typhu">Cờ tỷ phú</div>;
}

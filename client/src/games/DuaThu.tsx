import type { DuaThuView } from "../../../server/games/duathu.ts";
import type { GameProps } from "../common.tsx";
import "./duathu.css";

export function DuaThuIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function DuaThu(_: GameProps<DuaThuView>) {
  return <div className="duathu">Đua thú</div>;
}

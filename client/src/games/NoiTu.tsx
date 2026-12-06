import type { NoiTuView } from "../../../server/games/noitu.ts";
import type { GameProps } from "../common.tsx";
import "./noitu.css";

export function NoiTuIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function NoiTu(_: GameProps<NoiTuView>) {
  return <div className="noitu">Nối từ</div>;
}

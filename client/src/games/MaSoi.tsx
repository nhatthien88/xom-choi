import type { MaSoiView } from "../../../server/games/masoi.ts";
import type { GameProps } from "../common.tsx";
import "./masoi.css";

export function MaSoiIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function MaSoi(_: GameProps<MaSoiView>) {
  return <div className="masoi">Ma sói</div>;
}

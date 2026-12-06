import type { VeChungView } from "../../../server/games/vechung.ts";
import type { GameProps } from "../common.tsx";
import "./vechung.css";

export function VeChungIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function VeChung(_: GameProps<VeChungView>) {
  return <div className="vechung">Vẽ chung</div>;
}

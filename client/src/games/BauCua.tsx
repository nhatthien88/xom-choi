import type { BauCuaView } from "../../../server/games/baucua.ts";
import type { GameProps } from "../common.tsx";
import "./baucua.css";

export function BauCuaIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function BauCua(_: GameProps<BauCuaView>) {
  return <div className="baucua">Bầu cua</div>;
}

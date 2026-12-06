import type { NuoiThuView } from "../../../server/games/nuoithu.ts";
import type { GameProps } from "../common.tsx";
import "./nuoithu.css";

export function NuoiThuIcon() {
  return <circle cx="16" cy="16" r="10" />;
}

export function NuoiThu(_: GameProps<NuoiThuView>) {
  return <div className="nuoithu">Nuôi thú chung</div>;
}

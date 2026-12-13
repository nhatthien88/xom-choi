import { useEffect, useState } from "react";
import type { GameId, PlayerInfo, Ranked, RoomInfo } from "../../shared/protocol.ts";
import { TyPhuIcon } from "./games/TyPhu.tsx";
import { MaSoiIcon } from "./games/MaSoi.tsx";
import { BauCuaIcon } from "./games/BauCua.tsx";
import { NoiTuIcon } from "./games/NoiTu.tsx";
import { VeChungIcon } from "./games/VeChung.tsx";
import { NuoiThuIcon } from "./games/NuoiThu.tsx";
import { DuaThuIcon } from "./games/DuaThu.tsx";
import { PhaoIcon } from "./games/Phao.tsx";
import { BomIcon } from "./games/Bom.tsx";
import { BongIcon } from "./games/Bong.tsx";
import { SanSapIcon } from "./games/SanSap.tsx";
import { GianDiepIcon } from "./games/GianDiep.tsx";
import { XiDachIcon } from "./games/XiDach.tsx";
import { VodaiIcon } from "./games/Vodai.tsx";
import { net, useNet } from "./net.ts";

export const COLORS = ["#ff5a4e", "#2f80ed", "#f5a623", "#17a673", "#9b51e0", "#e84393", "#00a8b5", "#8d6e63"];

export interface GameProps<V> {
  view: V;
  room: RoomInfo;
  me: string;
}

export function nameOf(room: RoomInfo, id: string): string {
  return room.players.find((p) => p.id === id)?.name ?? "Người chơi";
}

export function useSecondsLeft(): number {
  const { deadline } = useNet();
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(h);
  }, []);
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

export function TurnBar({ room, me, turn, color, children }: { room: RoomInfo; me: string; turn: string; color?: string; children?: React.ReactNode }) {
  const secs = useSecondsLeft();
  const mine = turn === me;
  return (
    <div className={`turnbar ${mine ? "mine" : ""}`}>
      <span className="dot" style={{ background: color ?? "var(--ink)" }} />
      <strong>{mine ? "Tới lượt bạn" : `Lượt của ${nameOf(room, turn)}`}</strong>
      {children}
      <span className={`secs ${secs <= 5 ? "low" : ""}`}>{secs}s</span>
    </div>
  );
}

/** `names` covers players the room does not list, such as computer players. */
export function Result({ result, room, me, names }: { result: Ranked[]; room: RoomInfo; me: string; names?: Record<string, string> }) {
  const isHost = room.host === me;
  return (
    <div className="result">
      <h2>Kết quả</h2>
      <ol>
        {result.map((r, i) => (
          <li key={r.id} className={r.id === me ? "me" : ""}>
            <span className="place">{i + 1}</span>
            <span className="who">{names?.[r.id] ?? nameOf(room, r.id)}</span>
            {r.note && <span className="note">{r.note}</span>}
            <span className="pts">+{r.points}</span>
          </li>
        ))}
      </ol>
      {isHost ? (
        <div className="row">
          <button className="btn primary" onClick={() => net.send({ t: "start" })}>Chơi ván nữa</button>
          <button className="btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
        </div>
      ) : (
        <p className="muted">Chờ chủ phòng mở ván mới.</p>
      )}
    </div>
  );
}

export function Avatar({ p, color }: { p: PlayerInfo | { name: string }; color: string }) {
  return (
    <span className="avatar" style={{ background: color }}>
      {[...p.name][0]?.toUpperCase()}
    </span>
  );
}

export function GameIcon({ id }: { id: GameId }) {
  return (
    <div className="icon">
      <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        {id === "draw" && <path d="M5 27l3-9L21 5l6 6-13 13-9 3zM18 8l6 6" />}
        {id === "tienlen" && (
          <>
            <rect x="5" y="8" width="14" height="19" rx="3" transform="rotate(-12 12 17)" />
            <rect x="13" y="6" width="14" height="19" rx="3" transform="rotate(10 20 15)" fill="#fff" />
          </>
        )}
        {id === "cangua" && (
          <>
            <rect x="5" y="5" width="22" height="22" rx="6" />
            <circle cx="11.5" cy="11.5" r="1.4" fill="currentColor" />
            <circle cx="16" cy="16" r="1.4" fill="currentColor" />
            <circle cx="20.5" cy="20.5" r="1.4" fill="currentColor" />
          </>
        )}
        {id === "gianhdat" && <path d="M16 4l10.4 6v12L16 28 5.6 22V10z" />}
        {id === "typhu" && <TyPhuIcon />}
        {id === "masoi" && <MaSoiIcon />}
        {id === "baucua" && <BauCuaIcon />}
        {id === "noitu" && <NoiTuIcon />}
        {id === "vechung" && <VeChungIcon />}
        {id === "nuoithu" && <NuoiThuIcon />}
        {id === "duathu" && <DuaThuIcon />}
        {id === "phao" && <PhaoIcon />}
        {id === "bom" && <BomIcon />}
        {id === "bong" && <BongIcon />}
        {id === "sansap" && <SanSapIcon />}
        {id === "gian" && <GianDiepIcon />}
        {id === "xidach" && <XiDachIcon />}
        {id === "vodai" && <VodaiIcon />}
      </svg>
    </div>
  );
}

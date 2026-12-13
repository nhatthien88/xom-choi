import { useEffect, useRef, useState } from "react";
import { GAMES, type GameId, type PublicRoom, ROOM_CODE_LEN, VISIBLE_GAMES } from "../../shared/protocol.ts";
import { GameIcon } from "./common.tsx";
import { net } from "./net.ts";

type Group = "Bài" | "Bàn cờ" | "Hành động" | "Chữ & vẽ" | "Tiệc";
const GROUPS: Group[] = ["Bài", "Bàn cờ", "Hành động", "Chữ & vẽ", "Tiệc"];
const GAME_GROUPS: Partial<Record<GameId, Group[]>> = {
  tienlen: ["Bài"],
  baucua: ["Bài", "Tiệc"],
  cangua: ["Bàn cờ"],
  typhu: ["Bàn cờ"],
  gianhdat: ["Bàn cờ"],
  phao: ["Hành động"],
  bom: ["Hành động", "Tiệc"],
  bong: ["Hành động"],
  sansap: ["Hành động", "Tiệc"],
  duathu: ["Hành động", "Tiệc"],
  draw: ["Chữ & vẽ", "Tiệc"],
  noitu: ["Chữ & vẽ"],
  vechung: ["Chữ & vẽ"],
  masoi: ["Tiệc"],
  nuoithu: ["Tiệc"],
  gian: ["Tiệc"],
  xidach: ["Bài", "Tiệc"],
  vodai: ["Hành động"],
};
const TINT: Partial<Record<GameId, string>> = {
  draw: "#ffd6e8", tienlen: "#d6f5ef", cangua: "#ffe9a8", typhu: "#e0f2d0", masoi: "#d9d2ff", baucua: "#ffd9c2",
  noitu: "#cfe4ff", phao: "#ffd6cc", bom: "#ffd8a8", bong: "#c3fae8", sansap: "#d0ebff",
  gian: "#e3dcff", xidach: "#c8f0d8", vodai: "#ffd8b0",
};
const POLL_MS = 5000;

const gameName = (id: GameId) => GAMES.find((g) => g.id === id)?.name ?? id;

function usePublicRooms(): PublicRoom[] {
  const [rooms, setRooms] = useState<PublicRoom[]>([]);
  useEffect(() => {
    let busy = false;
    let alive = true;
    const load = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const r = await fetch("/api/rooms", { cache: "no-store" });
        const list = r.ok ? await r.json() : null;
        if (alive && Array.isArray(list)) setRooms(list);
      } catch {
        // Offline for a moment: keep the last list.
      } finally {
        busy = false;
      }
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return rooms;
}

export function Home({ busy }: { busy: boolean }) {
  const [name, setName] = useState(net.savedName());
  const [code, setCode] = useState(net.urlRoom().code);
  const [group, setGroup] = useState<Group | null>(null);
  const [needName, setNeedName] = useState(false);
  const nameBox = useRef<HTMLInputElement>(null);
  const invited = !!net.urlRoom().code;
  const ok = name.trim().length > 0;
  const rooms = usePublicRooms();
  /** Joining from the lists needs a name first; point at the box instead of failing. */
  const go = (code: string | null, quick?: GameId) => {
    if (busy) return;
    if (!ok) {
      setNeedName(true);
      nameBox.current?.focus();
      nameBox.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    net.enter(name.trim(), code, quick);
  };
  const groups = GROUPS.filter((g) => VISIBLE_GAMES.some((x) => GAME_GROUPS[x.id]?.includes(g)));
  const shown = VISIBLE_GAMES.filter((g) => !group || GAME_GROUPS[g.id]?.includes(group));
  const waitingFor = (id: GameId) => rooms.filter((r) => r.game === id).reduce((n, r) => n + r.n, 0);
  return (
    <main className="home">
      <header className="hero">
        <div className="logo">Xóm<span>Chơi</span></div>
        <h1>Rủ cả hội vào chơi</h1>
        <p>Tạo phòng, gửi mã cho bạn bè, vừa chơi vừa chat. Không cần tài khoản.</p>
      </header>

      <section className="card enter">
        <label>
          Tên của bạn
          <input
            ref={nameBox}
            className={needName && !ok ? "need" : ""}
            value={name}
            maxLength={16}
            placeholder="Ví dụ: Tí"
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>
        {needName && !ok && <p className="muted">Nhập tên trước rồi vào phòng nhé.</p>}
        {invited ? (
          <button className="btn primary big" disabled={!ok || busy} onClick={() => net.enter(name.trim(), code)}>
            Vào phòng {code}
          </button>
        ) : (
          <>
            <button className="btn primary big" disabled={!ok || busy} onClick={() => net.enter(name.trim(), null)}>
              Tạo phòng mới
            </button>
            <div className="or">hoặc vào phòng của bạn bè</div>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (ok && code.length === ROOM_CODE_LEN) net.enter(name.trim(), code);
              }}
            >
              <input className="code" value={code} maxLength={ROOM_CODE_LEN} placeholder="MÃ PHÒNG" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
              <button className="btn" disabled={!ok || code.length !== ROOM_CODE_LEN || busy}>Vào</button>
            </form>
          </>
        )}
      </section>

      <section className="open-rooms">
        <h2>
          Phòng đang chờ người <span className="live" aria-hidden="true" />
        </h2>
        {rooms.length ? (
          <ul>
            {rooms.map((r) => (
              <li key={r.code} className={`card g-${r.game}`}>
                <GameIcon id={r.game} />
                <div className="info">
                  <b>{gameName(r.game)}</b>
                  <span className="muted">Chủ phòng: {r.host}</span>
                </div>
                <span className="seats" title="Số người / tối đa">
                  {r.n}/{r.max}
                </span>
                <button className="btn primary small" disabled={busy} onClick={() => go(r.code)}>Vào</button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted empty">Chưa có phòng công khai nào. Bấm “Chơi nhanh” ở một trò bên dưới để mở phòng cho mọi người cùng vào.</p>
        )}
      </section>

      <section className="catalog">
        <div className="filters" role="tablist" aria-label="Lọc trò chơi">
          <button role="tab" aria-selected={!group} className={!group ? "on" : ""} onClick={() => setGroup(null)}>Tất cả</button>
          {groups.map((g) => (
            <button key={g} role="tab" aria-selected={group === g} className={group === g ? "on" : ""} onClick={() => setGroup(g)}>
              {g}
            </button>
          ))}
        </div>
        <div className="games">
          {shown.map((g) => {
            const waiting = waitingFor(g.id);
            return (
              <article key={g.id} className={`card game gcard g-${g.id}`}>
                <div className="art" style={{ background: TINT[g.id] ?? "#fff0b8" }}>
                  <GameArt id={g.id} />
                </div>
                <div className="body">
                  <h3>{g.name}</h3>
                  <div className="meta">
                    <span className="count">{g.minHumans ?? g.min}–{g.max} người{g.minHumans != null && g.minHumans < g.min ? " (có máy)" : ""}</span>
                    {waiting > 0 && <span className="waiting">{waiting} người đang chờ</span>}
                  </div>
                  <p>{g.desc}</p>
                  <button className="btn quick" disabled={busy} onClick={() => go(null, g.id)}>Chơi nhanh</button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

const S = { stroke: "#1f1a2e", strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** Small hand-drawn scene for a game card; games without one show their icon. */
function GameArt({ id }: { id: GameId }) {
  const scene = SCENES[id];
  if (!scene) return <GameIcon id={id} />;
  return (
    <svg viewBox="0 0 160 90" aria-hidden="true">
      {scene}
    </svg>
  );
}

const SCENES: Partial<Record<GameId, React.ReactNode>> = {
  draw: (
    <g {...S}>
      <rect x="30" y="14" width="80" height="62" rx="6" fill="#fff" />
      <path d="M44 58c8-22 16-22 22-6s14 10 20-10 12-8 14 0" fill="none" stroke="#ff5a4e" />
      <path d="M104 70l6-18 28-28 10 10-28 28z" fill="#ffc93c" />
      <path d="M132 30l10 10" />
    </g>
  ),
  tienlen: (
    <g {...S}>
      <g transform="rotate(-18 80 80)"><rect x="56" y="18" width="40" height="56" rx="6" fill="#fff" /><text x="62" y="38" fontSize="16" fontWeight="800" fill="#1f1a2e" stroke="none">3♠</text></g>
      <g><rect x="60" y="14" width="40" height="56" rx="6" fill="#fff" /><text x="66" y="34" fontSize="16" fontWeight="800" fill="#e02d2d" stroke="none">2♥</text></g>
      <g transform="rotate(18 80 80)"><rect x="64" y="18" width="40" height="56" rx="6" fill="#fff" /><text x="70" y="38" fontSize="16" fontWeight="800" fill="#e02d2d" stroke="none">A♦</text></g>
    </g>
  ),
  cangua: (
    <g {...S}>
      <path d="M62 10h36v26h26v36H98v14H62V72H36V36h26z" fill="#fff" />
      <circle cx="50" cy="54" r="7" fill="#ff5a4e" />
      <circle cx="80" cy="24" r="7" fill="#2f80ed" />
      <circle cx="110" cy="54" r="7" fill="#17a673" />
      <circle cx="80" cy="78" r="6" fill="#ffc93c" />
      <rect x="120" y="10" width="26" height="26" rx="6" fill="#fff" transform="rotate(12 133 23)" />
      <circle cx="128" cy="19" r="2" fill="#1f1a2e" stroke="none" />
      <circle cx="134" cy="25" r="2" fill="#1f1a2e" stroke="none" />
    </g>
  ),
  typhu: (
    <g {...S}>
      <path d="M40 74V44l24-18 24 18v30z" fill="#ff5a4e" />
      <rect x="56" y="56" width="14" height="18" fill="#fff" />
      <path d="M92 74V50l16-12 16 12v24z" fill="#2f80ed" />
      <ellipse cx="128" cy="26" rx="12" ry="5" fill="#ffc93c" />
      <ellipse cx="128" cy="20" rx="12" ry="5" fill="#ffc93c" />
      <path d="M24 76h116" />
    </g>
  ),
  masoi: (
    <g {...S}>
      <circle cx="118" cy="26" r="14" fill="#fff6c8" />
      <path d="M40 80V46l8-20 10 14h16l10-14 8 20v34" fill="#6d6680" />
      <circle cx="58" cy="54" r="3" fill="#ffc93c" stroke="none" />
      <circle cx="74" cy="54" r="3" fill="#ffc93c" stroke="none" />
      <path d="M62 64l4 4 4-4" fill="none" />
      <path d="M20 22l2 4 4 1-4 2-2 4-2-4-4-2 4-1z" fill="#fff" strokeWidth="2" />
    </g>
  ),
  baucua: (
    <g {...S}>
      <rect x="26" y="30" width="32" height="32" rx="7" fill="#fff" transform="rotate(-10 42 46)" />
      <rect x="64" y="22" width="32" height="32" rx="7" fill="#fff" />
      <rect x="102" y="32" width="32" height="32" rx="7" fill="#fff" transform="rotate(12 118 48)" />
      <circle cx="42" cy="46" r="8" fill="#17a673" />
      <path d="M72 40c4-8 12-8 16 0-4 6-12 6-16 0z" fill="#ff5a4e" />
      <path d="M110 50c4-6 10-6 14 0l-7 6z" fill="#2f80ed" />
      <ellipse cx="80" cy="78" rx="44" ry="5" fill="#1f1a2e22" stroke="none" />
    </g>
  ),
  noitu: (
    <g {...S}>
      <path d="M18 20h56a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6H38l-10 8v-8H18a6 6 0 0 1-6-6V26a6 6 0 0 1 6-6z" fill="#fff" />
      <path d="M86 38h56a6 6 0 0 1 6 6v20a6 6 0 0 1-6 6h-10v8l-10-8H86a6 6 0 0 1-6-6V44a6 6 0 0 1 6-6z" fill="#ffc93c" />
      <path d="M26 36h36M94 54h40" strokeWidth="4" />
    </g>
  ),
  phao: (
    <g {...S}>
      <path d="M0 90V70c20-10 40-6 60 4s46 6 70-8 30-4 30-4v28z" fill="#9bd27b" />
      <path d="M34 62l20-14 6 8-20 14z" fill="#6d6680" />
      <circle cx="40" cy="68" r="8" fill="#1f1a2e" />
      <path d="M62 46c18-30 54-36 74-10" fill="none" strokeDasharray="4 7" />
      <circle cx="136" cy="38" r="5" fill="#ff5a4e" />
    </g>
  ),
  bom: (
    <g {...S}>
      <circle cx="74" cy="54" r="24" fill="#1f1a2e" />
      <path d="M88 34c8-12 18-14 26-8" fill="none" />
      <path d="M116 16l3 8 8 2-8 3-3 8-3-8-8-3 8-2z" fill="#ffc93c" strokeWidth="2" />
      <circle cx="66" cy="46" r="5" fill="#fff" stroke="none" opacity=".5" />
    </g>
  ),
  bong: (
    <g {...S}>
      <rect x="12" y="12" width="136" height="66" rx="6" fill="#4fc77d" />
      <path d="M80 12v66" stroke="#fff" />
      <circle cx="80" cy="45" r="14" fill="none" stroke="#fff" />
      <rect x="12" y="30" width="14" height="30" fill="none" stroke="#fff" />
      <rect x="134" y="30" width="14" height="30" fill="none" stroke="#fff" />
      <circle cx="104" cy="52" r="8" fill="#fff" />
    </g>
  ),
  sansap: (
    <g {...S}>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 20})`} opacity={1 - i * 0.2}>
          {[0, 1, 2, 3].map((j) => (
            <path key={j} d={`M${38 + j * 22 + (i % 2) * 11} 18l11 -6 11 6v10l-11 6-11-6z`} fill={i === 0 && j === 2 ? "#fff" : ["#7a5cff", "#17b6a7", "#ffc93c"][i]} />
          ))}
        </g>
      ))}
    </g>
  ),
  gian: (
    <g {...S}>
      <path d="M50 40c0-18 60-18 60 0z" fill="#3b3355" />
      <rect x="36" y="38" width="88" height="8" rx="4" fill="#3b3355" />
      <path d="M56 50c0 18 48 18 48 0z" fill="#ffd9b8" />
      <rect x="58" y="50" width="18" height="9" rx="4" fill="#1f1a2e" />
      <rect x="84" y="50" width="18" height="9" rx="4" fill="#1f1a2e" />
      <path d="M76 54h8" />
      <path d="M118 66l14-14m-4 18a10 10 0 1 1 0.1 0" fill="#fff" />
    </g>
  ),
  xidach: (
    <g {...S}>
      <rect x="44" y="18" width="38" height="54" rx="5" fill="#fff" transform="rotate(-12 63 45)" />
      <rect x="78" y="18" width="38" height="54" rx="5" fill="#fff" transform="rotate(10 97 45)" />
      <text x="56" y="44" fontSize="18" fontWeight="800" fill="#1f1a2e" stroke="none" transform="rotate(-12 63 45)">A</text>
      <path d="M97 36l7 8-7 8-7-8z" fill="#ff5a4e" transform="rotate(10 97 45)" />
      <circle cx="132" cy="70" r="9" fill="#ffc93c" />
      <circle cx="28" cy="70" r="9" fill="#17b6a7" />
    </g>
  ),
  vodai: (
    <g {...S}>
      <rect x="10" y="70" width="140" height="8" fill="#8a5a3c" />
      <path d="M48 70l6-20 8 20M54 50v-18l-14 8M54 34l14-6" fill="none" />
      <circle cx="54" cy="24" r="6" fill="#1f1a2e" />
      <path d="M112 70l-4-20-8 20M108 50v-18l16 4M108 34l-10 8" fill="none" />
      <circle cx="108" cy="24" r="6" fill="#1f1a2e" />
      <path d="M68 28l30 8" stroke="#ff5a4e" />
      <path d="M82 20l4 8 8-2-6 6 4 8-8-5-6 5 2-8-7-4 8-1z" fill="#ffc93c" />
    </g>
  ),
};

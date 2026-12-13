import { useEffect, useRef, useState } from "react";
import { GAMES, type GameId, ROOM_CODE_LEN, type RoomInfo, VISIBLE_GAMES } from "../../shared/protocol.ts";
import { Avatar, COLORS, GameIcon, type GameProps } from "./common.tsx";
import { CaNgua } from "./games/CaNgua.tsx";
import { Draw } from "./games/Draw.tsx";
import { GianhDat } from "./games/GianhDat.tsx";
import { TienLen } from "./games/TienLen.tsx";
import { TyPhu } from "./games/TyPhu.tsx";
import { MaSoi } from "./games/MaSoi.tsx";
import { BauCua } from "./games/BauCua.tsx";
import { NoiTu } from "./games/NoiTu.tsx";
import { VeChung } from "./games/VeChung.tsx";
import { NuoiThu } from "./games/NuoiThu.tsx";
import { DuaThu } from "./games/DuaThu.tsx";
import { Phao } from "./games/Phao.tsx";
import { Bom } from "./games/Bom.tsx";
import { Bong } from "./games/Bong.tsx";
import { SanSap } from "./games/SanSap.tsx";
import { net, useNet } from "./net.ts";
import { cancelSfx, sfx, sound, useSound } from "./sound.ts";

const BOARDS: Record<GameId, React.ComponentType<GameProps<any>>> = { draw: Draw, tienlen: TienLen, cangua: CaNgua, gianhdat: GianhDat, typhu: TyPhu, masoi: MaSoi, baucua: BauCua, noitu: NoiTu, vechung: VeChung, nuoithu: NuoiThu, duathu: DuaThu, phao: Phao, bom: Bom, bong: Bong, sansap: SanSap };

export function App() {
  const s = useNet();
  useEffect(() => {
    const { code, rejoin } = net.urlRoom();
    if (rejoin && net.savedName()) net.enter(net.savedName(), code);
  }, []);
  return (
    <>
      {s.room ? <RoomScreen /> : <Home busy={s.status !== "idle"} />}
      {s.error && <div className="toast" role="alert">{s.error}</div>}
    </>
  );
}

function Home({ busy }: { busy: boolean }) {
  const [name, setName] = useState(net.savedName());
  const [code, setCode] = useState(net.urlRoom().code);
  const invited = !!net.urlRoom().code;
  const ok = name.trim().length > 0;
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
          <input value={name} maxLength={16} placeholder="Ví dụ: Tí" onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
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

      <section className="games">
        {VISIBLE_GAMES.map((g) => (
          <article key={g.id} className={`card game g-${g.id}`}>
            <GameIcon id={g.id} />
            <h3>{g.name}</h3>
            <span className="count">{g.min}–{g.max} người</span>
            <p>{g.desc}</p>
          </article>
        ))}
      </section>
    </main>
  );
}

const LANDSCAPE_GAMES = new Set<GameId>(["phao", "bom", "bong", "sansap"]);

function isCompactViewport() {
  return window.innerHeight <= 500 || !!window.matchMedia?.("(pointer: coarse)").matches;
}

function RoomScreen() {
  const s = useNet();
  const room = s.room!;
  const me = room.you;
  const Board = s.game && s.view ? BOARDS[s.game] : null;
  const [copied, setCopied] = useState(false);
  useRoomSounds();
  // Trò chơi màn ngang trên điện thoại: chat mặc định thu gọn, người chơi tự mở thì giữ mở.
  const landscape = !!s.game && LANDSCAPE_GAMES.has(s.game);
  const chatToggled = useRef(false);
  const [chatOpen, setChatOpen] = useState(() => (landscape && isCompactViewport() ? false : localStorage.getItem("xc-chat") !== "0"));
  useEffect(() => {
    if (!landscape) {
      chatToggled.current = false;
      setChatOpen(localStorage.getItem("xc-chat") !== "0");
      return;
    }
    const collapse = () => {
      if (!chatToggled.current && isCompactViewport()) setChatOpen(false);
    };
    collapse();
    window.addEventListener("resize", collapse);
    return () => window.removeEventListener("resize", collapse);
  }, [landscape]);
  const toggleChat = () => {
    if (landscape && isCompactViewport()) chatToggled.current = true;
    else localStorage.setItem("xc-chat", chatOpen ? "0" : "1");
    setChatOpen(!chatOpen);
  };
  const copy = async () => {
    if (navigator.clipboard) await navigator.clipboard.writeText(location.href);
    else {
      // No Clipboard API on plain http (playing over the local network).
      const t = document.createElement("textarea");
      t.value = location.href;
      document.body.append(t);
      t.select();
      const ok = document.execCommand("copy");
      t.remove();
      if (!ok) return window.prompt("Copy link mời:", location.href);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="room">
      <header className="top">
        <div className="logo small">Xóm<span>Chơi</span></div>
        <button className="codechip" onClick={copy} title="Copy link mời">
          {room.locked && (
            <svg className="lock" viewBox="0 0 24 24" width="14" height="14" aria-label="Đã khóa">
              <path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z" fill="currentColor" />
            </svg>
          )}
          Phòng <b>{room.code}</b> <em>{copied ? "Đã copy link" : "Copy link mời"}</em>
        </button>
        {room.host === me && (
          <button className="btn small ghost" onClick={() => net.send({ t: "lock", on: !room.locked })} title={room.locked ? "Cho người mới vào lại" : "Không nhận người mới"}>
            {room.locked ? "Mở khóa" : "Khóa phòng"}
          </button>
        )}
        {room.host === me && room.playing && (
          <button className="btn small" onClick={() => confirm("Dừng ván đang chơi?") && net.send({ t: "end" })}>Dừng ván</button>
        )}
        <SoundButton />
        <button className="btn small ghost" onClick={() => net.leave()}>Rời phòng</button>
      </header>
      {s.status !== "open" && <div className="banner">Mất kết nối, đang nối lại…</div>}
      <div className={chatOpen ? "layout" : "layout chat-min"}>
        <main className="stage">
          {Board ? <Board view={s.view} room={room} me={me} /> : <LobbyPanel room={room} />}
          {Board && !room.seats.includes(me) && <p className="muted center">Bạn đang xem. Ván sau bạn sẽ được chơi.</p>}
        </main>
        <aside className="side">
          <Players room={room} />
          <Chat open={chatOpen} onToggle={toggleChat} />
        </aside>
      </div>
    </div>
  );
}

/** Âm chung cho mọi trò: đếm ngược bắt đầu ván, thắng/thua, tin nhắn mới khi tab không focus. */
function useRoomSounds() {
  const { view, game, chat, room } = useNet();
  const phase: string | undefined = view?.phase;
  const counting = phase === "count";
  useEffect(() => {
    if (!counting) return;
    const left = typeof view?.left === "number" && view.left > 0 ? view.left : (view?.snap?.c ?? 3000);
    const end = Date.now() + left;
    let shown = -1;
    const beat = () => {
      const secs = Math.ceil((end - Date.now()) / 1000);
      if (secs > 0 && secs !== shown) {
        shown = secs;
        sfx("count");
      }
    };
    beat();
    const h = setInterval(beat, 100);
    return () => clearInterval(h);
  }, [counting]);
  const prevPhase = useRef(phase);
  useEffect(() => {
    if (prevPhase.current === "count" && phase && phase !== "count" && phase !== "over" && game !== "bong") sfx("go");
    prevPhase.current = phase;
  }, [phase]);

  const result: { id: string; points: number }[] | undefined = view?.result;
  const hasResult = !!result?.length;
  useEffect(() => {
    if (!hasResult || !room || !result) return;
    const mine = result.find((r) => r.id === room.you);
    if (!mine) return;
    const best = Math.max(...result.map((r) => r.points));
    sfx(mine.points >= best ? "win" : "lose");
  }, [hasResult]);

  // Tin mới từ gói "chat" được nối vào cuối mảng cũ (tin cuối trước đó vẫn là cùng object);
  // gói "history" (lúc vào phòng / nối lại) thay cả mảng nên không kêu.
  const last = chat.at(-1);
  const prevLast = useRef(last);
  useEffect(() => {
    const appended = !!prevLast.current && chat.at(-2) === prevLast.current;
    prevLast.current = last;
    if (appended && last && last.kind === "user" && last.from !== room?.you && !document.hasFocus()) sfx("chat");
  }, [last]);

  useEffect(() => () => cancelSfx(), []);
}

function SoundButton() {
  const { on, vol } = useSound();
  return (
    <span className="soundctl">
      <button className="btn small ghost" onClick={sound.toggle} aria-pressed={on} title={on ? "Tắt âm thanh" : "Bật âm thanh"} aria-label={on ? "Tắt âm thanh" : "Bật âm thanh"}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
          {on ? <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
        </svg>
      </button>
      {on && <input type="range" min={0} max={1} step={0.1} value={vol} aria-label="Âm lượng" onChange={(e) => sound.setVolume(Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur()} />}
    </span>
  );
}

function LobbyPanel({ room }: { room: RoomInfo }) {
  const isHost = room.host === room.you;
  const info = GAMES.find((g) => g.id === room.game)!;
  const n = room.players.filter((p) => p.online).length;
  const min = info.minHumans ?? info.min;
  const fits = n >= min && n <= info.max;
  return (
    <div className="lobby">
      <h2>{isHost ? "Chọn trò chơi" : "Chủ phòng đang chọn trò"}</h2>
      <div className="picker">
        {VISIBLE_GAMES.map((g) => (
          <button key={g.id} className={`card game g-${g.id} ${g.id === room.game ? "on" : ""}`} disabled={!isHost} onClick={() => net.send({ t: "pick", game: g.id })}>
            <GameIcon id={g.id} />
            <h3>{g.name}</h3>
            <span className="count">{g.min}–{g.max} người</span>
            <p>{g.desc}</p>
          </button>
        ))}
      </div>
      <div className="startrow">
        {isHost ? (
          <button className="btn primary big" disabled={!fits} onClick={() => net.send({ t: "start" })}>
            Bắt đầu {info.name}
          </button>
        ) : (
          <p className="muted">Chờ chủ phòng bắt đầu {info.name}.</p>
        )}
        {!fits && <p className="muted">{n < min ? `Cần ít nhất ${min} người. Gửi mã ${room.code} cho bạn bè nhé.` : `Trò này chỉ chơi tối đa ${info.max} người.`}</p>}
      </div>
    </div>
  );
}

function Players({ room }: { room: RoomInfo }) {
  return (
    <ul className="players">
      {room.players.map((p, i) => (
        <li key={p.id} className={p.online ? "" : "off"}>
          <Avatar p={p} color={COLORS[i % COLORS.length]} />
          <span className="name">
            {p.name}
            {p.id === room.you && <i> (bạn)</i>}
          </span>
          {p.id === room.host && <span className="tag">Chủ phòng</span>}
          {!p.online && <span className="tag gray">Vắng</span>}
          <span className="score">{p.score}</span>
          {room.you === room.host && p.id !== room.you && !(room.playing && room.seats.includes(p.id)) && (
            <button
              className="kick"
              title={`Mời ${p.name} ra khỏi phòng`}
              aria-label={`Mời ${p.name} ra khỏi phòng`}
              onClick={() => confirm(`Mời ${p.name} ra khỏi phòng? Người này sẽ không vào lại được.`) && net.send({ t: "kick", id: p.id })}
            >
              ✕
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Chat({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { chat, room } = useNet();
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const last = chat.at(-1);
  const [seen, setSeen] = useState(last?.id ?? 0);
  useEffect(() => {
    if (open) setSeen(last?.id ?? 0);
  }, [open, last?.id]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [chat, open]);
  const unread = chat.filter((m) => m.kind === "user" && m.id > seen).length;
  return (
    <section className="chat">
      {open ? (
        <button className="chat-toggle" onClick={onToggle} aria-expanded>
          <b>Chat</b>
          <span className="chev">Thu gọn ▾</span>
        </button>
      ) : (
        <button className="chat-toggle fab" onClick={onToggle} aria-expanded={false} aria-label="Mở chat">
          <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4.5 3.5V17H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="currentColor" />
          </svg>
          {unread > 0 && <span className="unread">{unread > 99 ? "99+" : unread}</span>}
        </button>
      )}
      <div className="msgs" ref={box}>
        {chat.map((m) =>
          m.kind === "user" ? (
            <p key={m.id} className={m.from === room?.you ? "mine" : ""}>
              <b>{m.name}</b> {m.text}
            </p>
          ) : (
            <p key={m.id} className={m.kind}>{m.text}</p>
          ),
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          net.send({ t: "chat", text });
          setText("");
        }}
      >
        <input value={text} maxLength={200} placeholder="Nhắn gì đó…" onChange={(e) => setText(e.target.value)} />
        <button className="btn primary">Gửi</button>
      </form>
    </section>
  );
}

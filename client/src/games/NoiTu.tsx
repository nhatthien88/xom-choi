import { useEffect, useRef, useState } from "react";
import type { NoiTuView } from "../../../server/games/noitu.ts";
import { COLORS, type GameProps, nameOf, Result, TurnBar, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import "./noitu.css";

export function NoiTuIcon() {
  return (
    <>
      <rect x="3" y="7" width="17" height="10" rx="5" />
      <rect x="12" y="15" width="17" height="10" rx="5" />
    </>
  );
}

function Heart({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`noitu-heart ${on ? "on" : ""}`} aria-hidden="true">
      <path d="M8 13.6 2.6 8.3a3.2 3.2 0 0 1 4.5-4.5l.9.9.9-.9a3.2 3.2 0 0 1 4.5 4.5z" />
    </svg>
  );
}

function Entry({ need }: { need: string }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), [need]);
  return (
    <form
      className="noitu-entry"
      onSubmit={(e) => {
        e.preventDefault();
        const parts = text.trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return;
        // The first syllable is already given: one typed syllable is the second one.
        net.send({ t: "chat", text: parts.length === 1 ? `${need} ${parts[0]}` : parts.join(" ") });
        setText("");
      }}
    >
      <span className="noitu-prefix">{need}</span>
      <input ref={input} value={text} maxLength={30} placeholder="tiếng tiếp theo…" aria-label={`Từ bắt đầu bằng ${need}`} autoComplete="off" autoCapitalize="off" onChange={(e) => setText(e.target.value)} />
      <button className="btn primary">Nối</button>
    </form>
  );
}

export function NoiTu({ view, room, me }: GameProps<NoiTuView>) {
  const secs = useSecondsLeft();
  const over = !!view.result;
  const myTurn = view.turn === me && !over;
  const color = (id: string) => COLORS[view.order.indexOf(id) % COLORS.length];
  const [first] = view.word.split(" ");
  const given = view.chain.at(-1)?.by ?? null;
  return (
    <div className="noitu">
      {!over && <TurnBar room={room} me={me} turn={view.turn} color={color(view.turn)} />}

      {view.result ? (
        <div className="noitu-over">
          <Result result={view.result} room={room} me={me} />
        </div>
      ) : (
        <div className="noitu-board">
          <span className="noitu-from">{given ? `${nameOf(room, given)} nối` : "Từ mở đầu"}</span>
          <div className="noitu-word">
            <span>{first}</span>
            <b>{view.need}</b>
          </div>
          <div className={`noitu-time ${secs <= 5 ? "low" : ""}`} role="timer" aria-label={`Còn ${secs} giây`}>
            <i key={`${view.turn} ${view.word}`} style={{ transform: `scaleX(${Math.min(1, (secs * 1000) / view.total)})` }} />
          </div>
          {myTurn ? (
            <Entry need={view.need} />
          ) : (
            <p className="muted center">
              {nameOf(room, view.turn)} đang tìm từ bắt đầu bằng <b className="noitu-need">{view.need}</b>
            </p>
          )}
          <p className="noitu-rule muted center">
            {view.safeLeft > 0 ? <>Còn <b>{view.safeLeft}</b> từ nữa mới được dùng từ cụt</> : <>Đã được dùng từ cụt để hạ người kế tiếp</>}
          </p>
          {view.miss && <p className="noitu-miss" role="status">{view.miss.why}</p>}
          {!view.miss && view.lost && (
            <p className="noitu-lost">
              {nameOf(room, view.lost.id)}{" "}
              {view.lost.dead ? <>bị hạ bằng từ cụt <b>{view.lost.dead}</b></> : <>hết giờ{view.lost.hint ? <>, có thể nối <b>{view.lost.hint}</b></> : null}</>}. Từ mới!
            </p>
          )}
        </div>
      )}

      <ol className="noitu-chain" aria-label="Các từ vừa nối">
        {view.chain.map((c, i) => (
          <li key={`${c.word}-${i}`} style={{ borderColor: c.by ? color(c.by) : undefined }} className={c.by ? "" : "given"} title={c.by ? nameOf(room, c.by) : "Từ mở đầu"}>
            {c.word}
          </li>
        ))}
      </ol>

      <ul className="noitu-players">
        {view.order.map((id) => (
          <li key={id} className={`${view.lives[id] === 0 ? "out" : ""} ${view.turn === id && !over ? "turn" : ""}`}>
            <i className="noitu-dot" style={{ background: color(id) }} />
            <span className="noitu-name">{nameOf(room, id)}</span>
            <span className="noitu-lives" aria-label={view.lives[id] ? `Còn ${view.lives[id]} mạng` : "Đã bị loại"}>
              {[...Array(view.maxLives)].map((_, k) => (
                <Heart key={k} on={k < view.lives[id]} />
              ))}
            </span>
            <b>{view.linked[id]} từ</b>
          </li>
        ))}
      </ul>

      <p className="muted center">
        Gõ từ ghép hai tiếng vào ô trên hoặc khung chat. Tiếng đầu phải là tiếng cuối của từ trước, có đủ dấu, không dùng lại từ cũ. Hết giờ mất một mạng, hết mạng thì bị loại. Từ cụt (không còn từ nào nối tiếp được) hạ ngay người kế tiếp, nhưng chỉ được dùng sau 3 vòng nối đầu tiên.
      </p>
    </div>
  );
}

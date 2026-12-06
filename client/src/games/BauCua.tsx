import { useState } from "react";
import type { BauCuaView } from "../../../server/games/baucua.ts";
import { COLORS, type GameProps, nameOf, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import "./baucua.css";

const NAMES = ["Bầu", "Cua", "Tôm", "Cá", "Gà", "Nai"];
// The mat as it is traditionally laid out.
const MAT = [5, 0, 4, 3, 1, 2];
const CHIPS = [5, 10, 20, 50];

export function BauCuaIcon() {
  return (
    <>
      <path d="M16 8c-2.8 0-4.3 1.8-4.3 3.8 0 1.5.8 2.5 1.3 3.5C9.6 16.6 7 19 7 21.8 7 25.7 11 28 16 28s9-2.3 9-6.2c0-2.8-2.6-5.2-6-6.5.5-1 1.3-2 1.3-3.5C20.3 9.8 18.8 8 16 8z" />
      <path d="M16 8c0-2 .6-3.3 2.5-4.5" />
    </>
  );
}

function Face({ f }: { f: number }) {
  return (
    <svg viewBox="0 0 64 64" className="baucua-face" aria-hidden="true">
      {f === 0 && (
        <>
          <path d="M32 15c-6 0-9 4-9 9 0 3 1.5 5.5 3 7.500C19 34 14 40 14 47c0 8 8 13 18 13s18-5 18-13c0-7-5-13-12-15.5 1.5-2 3-4.5 3-7.5 0-5-3-9-9-9z" fill="#7cc84a" />
          <path d="M32 15c0-4 1-7 5-9" fill="none" />
          <path d="M37 8c4-3 9-2 11 1-3 3-8 3-11-1z" fill="#17a673" />
          <path d="M22 46c0 4 3 7 7 8" fill="none" stroke="#fff" opacity=".7" />
        </>
      )}
      {f === 1 && (
        <>
          {[0, 1].map((side) => (
            <g key={side} transform={side ? "translate(64 0) scale(-1 1)" : undefined}>
              <path d="M17 41l-9 2M18 46l-8 6M22 50l-5 8M18 34c-4-2-6-5-7-9" fill="none" />
              <path d="M11 26a7 7 0 1 1 6.5-9.500L11 19l5.5 4A7 7 0 0 1 11 26z" fill="#ff5a4e" />
              <path d="M26 29l-1.5-7" fill="none" />
              <circle cx="24.5" cy="20.5" r="2.6" fill="#1f1a2e" />
            </g>
          ))}
          <ellipse cx="32" cy="40" rx="16" ry="11.5" fill="#ff5a4e" />
          <path d="M27 44c3 2 7 2 10 0" fill="none" />
        </>
      )}
      {f === 2 && (
        <>
          <path d="M44 18c5-3 9-8 10-14M45 20c6 0 11-3 15-8" fill="none" />
          <path d="M47 22C38 13 22 15 16 27c-5 10 0 23 12 26 6 1.5 11 0 14-4-7 1-13-2-14-9-1-6 3-11 9-11 3 0 5 1 7 2z" fill="#ff9a3c" />
          <path d="M42 49l10 1-4 8-5-3z" fill="#ff5a4e" />
          <path d="M32 18c-2 4-2 8 0 12M22 22c0 5 2 9 6 11M16 33c3 2 7 3 11 2M18 44c3-1 6-3 8-5" fill="none" />
          <circle cx="40.5" cy="22" r="2.4" fill="#1f1a2e" />
          <path d="M36 34l-3 5M40 35l-1 6" fill="none" />
        </>
      )}
      {f === 3 && (
        <>
          <path d="M28 21c2-6 8-9 14-8-1 4-2 7-4 9z" fill="#2f80ed" />
          <path d="M6 33c6-10 15-14 25-13 7 1 12 5 15 10 3-4 7-7 12-8-2 6-2 16 0 22-5-1-9-4-12-8-3 5-8 9-15 10-10 1-19-3-25-13z" fill="#5aa9ff" />
          <path d="M25 24c3 6 3 12 0 18M34 30c2 2 2 5 0 7M40 31c1 1.5 1 3.5 0 5" fill="none" />
          <circle cx="16" cy="30.5" r="2.6" fill="#1f1a2e" />
        </>
      )}
      {f === 4 && (
        <>
          <path d="M31 51v8m-4 0h8M41 50v9m-4 0h8" fill="none" />
          <path d="M21 27c-3 7-2 17 6 22 9 5 20 1 24-8 2-5 2-10 0-16 4-2 7-6 7-12-8 0-14 5-17 11-3 3-7 4-11 4-3 0-6 0-9-1z" fill="#ffc93c" />
          <path d="M31 37c4 6 11 6 15 1" fill="none" />
          <path d="M15 14c-1-4 2-6 4-4 1-4 6-4 7 0 3-2 6 1 4 5z" fill="#ff5a4e" />
          <circle cx="22" cy="21" r="8.5" fill="#ffc93c" />
          <path d="M14 19l-8 3 8 3z" fill="#ff9a3c" />
          <path d="M15 27c-2 3-1 7 2 7s4-3 2-6z" fill="#ff5a4e" />
          <circle cx="20.5" cy="19.5" r="2" fill="#1f1a2e" />
        </>
      )}
      {f === 5 && (
        <>
          {[0, 1].map((side) => (
            <g key={side} transform={side ? "translate(64 0) scale(-1 1)" : undefined}>
              <path d="M26 23c-1-6-5-10-11-11M19 14c0-4-1-7-4-10M23 17c1-4 0-8-2-11" fill="none" />
              <path d="M23 29c-5-4-11-3-14 0 3 5 9 6 14 4z" fill="#c98a4b" />
            </g>
          ))}
          <path d="M20 33c0-8 5-13 12-13s12 5 12 13c0 10-4 25-12 25S20 43 20 33z" fill="#c98a4b" />
          <path d="M26 48c0-4 3-6 6-6s6 2 6 6c0 5-2 10-6 10s-6-5-6-10z" fill="#ffe2bd" />
          <ellipse cx="32" cy="48" rx="3.6" ry="2.6" fill="#1f1a2e" />
          <circle cx="26" cy="34" r="2.3" fill="#1f1a2e" />
          <circle cx="38" cy="34" r="2.3" fill="#1f1a2e" />
        </>
      )}
    </svg>
  );
}

const PHASE: Record<BauCuaView["phase"], string> = {
  bet: "Mời đặt cược",
  shake: "Đang lắc…",
  show: "Mở bát",
  over: "Hết ván",
};

export function BauCua({ view, room, me }: GameProps<BauCuaView>) {
  const secs = useSecondsLeft();
  const [chip, setChip] = useState(10);
  const seated = view.order.includes(me);
  const mine = view.bets[me] ?? [];
  const open = view.phase === "show" || view.phase === "over";
  // Once the bowl is open the stakes are already settled into xu.
  const free = seated ? view.xu[me] - (open ? 0 : mine.reduce((s, b) => s + b, 0)) : 0;
  const locked = view.done.includes(me);
  const canBet = seated && view.phase === "bet" && !locked;
  const dice = open && view.dice ? view.dice : null;
  const myDelta = seated && open ? view.delta?.[me] : undefined;

  return (
    <div className="baucua">
      <div className={`turnbar ${canBet ? "mine" : ""}`}>
        <strong>Vòng {view.round}/{view.rounds}</strong>
        <span className="muted">{PHASE[view.phase]}</span>
        {view.phase !== "over" && <span className={`secs ${view.phase === "bet" && secs <= 5 ? "low" : ""}`}>{secs}s</span>}
      </div>

      <div className="scoreline">
        {view.order.map((id, i) => {
          const d = open ? view.delta?.[id] : undefined;
          return (
            <span key={id} className={view.phase === "bet" && view.done.includes(id) ? "ok" : ""}>
              <i className="dot" style={{ background: COLORS[i] }} /> {nameOf(room, id)} <b>{view.xu[id]}</b>
              {d ? <em className={`baucua-delta ${d > 0 ? "up" : "down"}`}>{d > 0 ? `+${d}` : d}</em> : null}
            </span>
          );
        })}
      </div>

      <div className="boardwrap">
        <div className="baucua-table">
          <div className={`baucua-bowl is-${view.phase}`} key={`${view.round}-${open}`}>
            <div className="baucua-plate">
              {(dice ?? [-1, -1, -1]).map((f, i) => (
                <span key={i} className="baucua-die" style={{ animationDelay: `${0.25 + i * 0.12}s` }}>
                  {f >= 0 && <Face f={f} />}
                </span>
              ))}
            </div>
            {view.phase !== "over" && <div className="baucua-lid"><i /></div>}
            <p className="baucua-said">
              {dice
                ? myDelta === undefined || myDelta === 0
                  ? dice.map((f) => NAMES[f]).join(" · ")
                  : myDelta > 0
                    ? `Bạn thắng ${myDelta} xu`
                    : `Bạn mất ${-myDelta} xu`
                : view.phase === "shake"
                  ? "Lắc lắc lắc…"
                  : "Chọn con vật để đặt xu"}
            </p>
          </div>

          <div className="baucua-mat">
            {MAT.map((f) => {
              const hits = dice ? dice.filter((d) => d === f).length : 0;
              const others = view.order.map((id, i) => ({ id, i, n: view.bets[id]?.[f] ?? 0 })).filter((b) => b.n > 0 && b.id !== me);
              return (
                <button
                  key={f}
                  className={`baucua-cell f${f} ${mine[f] ? "mine" : ""} ${dice ? (hits ? "win" : "lose") : ""}`}
                  disabled={!canBet || free <= 0}
                  onClick={() => net.act({ k: "bet", f, n: Math.min(chip, free) })}
                >
                  <Face f={f} />
                  <span className="baucua-name">{NAMES[f]}</span>
                  {mine[f] > 0 && <b className="baucua-mine">{mine[f]}</b>}
                  {hits > 0 && <b className="baucua-hits">x{hits}</b>}
                  <span className="baucua-others">
                    {others.map((b) => (
                      <i key={b.id} style={{ background: COLORS[b.i] }} title={nameOf(room, b.id)}>{b.n}</i>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>

      {seated && !view.result && (
        <div className={`baucua-controls ${canBet ? "live" : ""}`}>
          <span className="baucua-wallet">Còn <b>{free}</b> xu</span>
          <div className="baucua-chips">
            {CHIPS.map((c) => (
              <button key={c} className={`baucua-chip ${chip === c ? "on" : ""}`} disabled={!canBet} onClick={() => setChip(c)}>{c}</button>
            ))}
          </div>
          <button className="btn small" disabled={!canBet || mine.every((b) => !b)} onClick={() => net.act({ k: "clear" })}>Xóa cược</button>
          <button className="btn small primary" disabled={!canBet} onClick={() => net.act({ k: "done" })}>{locked ? "Đã chốt" : "Chốt cược"}</button>
        </div>
      )}
      <p className="muted center">Chọn mức xu rồi bấm vào con vật để đặt. Ra bao nhiêu mặt trúng thì ăn bấy nhiêu lần tiền cược, không ra thì mất. Sau {view.rounds} vòng, ai nhiều xu nhất thì thắng.</p>
    </div>
  );
}

import { useLayoutEffect, useRef, useState } from "react";
import type { HandKind, XiDachSeat, XiDachView } from "../../../server/games/xidach.ts";
import { COLORS, type GameProps, nameOf, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import "./xidach.css";

const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUITS = ["♠", "♣", "♦", "♥"];
const CHIPS = [10, 50, 100, 200];
const KIND: Record<HandKind, string> = { xiban: "Xì bàn", xidach: "Xì dách", ngulinh: "Ngũ linh", normal: "", non: "Non", quac: "Quắc" };
const PHASE: Record<XiDachView["phase"], string> = { bet: "Đặt cược", play: "Rút bài", dealer: "Nhà cái rút & lật", show: "Lật bài", over: "Hết ván" };

export function XiDachIcon() {
  return (
    <>
      <rect x="4" y="7" width="14" height="19" rx="3" transform="rotate(-10 11 16)" fill="#fff" />
      <rect x="14" y="6" width="14" height="19" rx="3" transform="rotate(8 21 15)" fill="#fff" />
      <path d="M19.5 19l1.5-6 1.5 6M20 17h2" />
    </>
  );
}

function Card({ c, anim, delay, big }: { c: number | null; anim: "deal" | "flip" | ""; delay: number; big?: boolean }) {
  const style = { animationDelay: `${delay}s` };
  if (c === null) return <span className={`xd-card back ${anim} ${big ? "big" : ""}`} style={style} />;
  const suit = c & 3;
  return (
    <span className={`xd-card ${suit >= 2 ? "red" : ""} ${anim} ${big ? "big" : ""}`} style={style} aria-label={`${RANKS[c >> 2]} ${SUITS[suit]}`}>
      <span className="corner">
        {RANKS[c >> 2]}
        <i>{SUITS[suit]}</i>
      </span>
      <span className="suit">{SUITS[suit]}</span>
    </span>
  );
}

type Anim = { anim: "deal" | "flip" | ""; delay: number };

/** Remembers each card slot so only new cards deal in and face-down ones that turn up flip; the choice sticks across re-renders. */
function useCardAnims(view: XiDachView) {
  const seen = useRef<{ round: number; slots: Map<string, Anim & { face: boolean }> }>({ round: -1, slots: new Map() });
  const slots = new Map(seen.current.round === view.round ? seen.current.slots : []);
  const n = view.order.length;
  const dealerAt = view.order.indexOf(view.dealer);
  for (const s of view.seats) {
    const pos = (view.order.indexOf(s.id) - dealerAt - 1 + n) % n;
    s.cards.forEach((c, k) => {
      const key = `${s.id}-${k}`;
      const was = slots.get(key);
      const face = c !== null;
      if (!was) slots.set(key, { face, anim: "deal", delay: k < 2 ? (k * n + pos) * 0.12 : 0 });
      else if (!was.face && face) slots.set(key, { face, anim: "flip", delay: 0 });
    });
  }
  useLayoutEffect(() => {
    seen.current = { round: view.round, slots };
  });
  return slots as Map<string, Anim>;
}

function Hand({ seat, anims, big }: { seat: XiDachSeat; anims: Map<string, Anim>; big?: boolean }) {
  return (
    <div className={`xd-hand ${big ? "big" : ""}`}>
      {seat.cards.map((c, k) => {
        const a = anims.get(`${seat.id}-${k}`) ?? { anim: "", delay: 0 };
        return <Card key={`${k}-${c === null ? "b" : "f"}`} c={c} anim={a.anim} delay={a.delay} big={big} />;
      })}
    </div>
  );
}

function Badge({ seat }: { seat: XiDachSeat }) {
  if (seat.kind === undefined) return null;
  const label = KIND[seat.kind];
  return <b className={`xd-badge k-${seat.kind}`}>{label ? `${label}${seat.kind === "quac" || seat.kind === "non" ? ` ${seat.points}` : ""}` : `${seat.points} điểm`}</b>;
}

function Delta({ d }: { d?: number }) {
  if (d === undefined) return null;
  return <em className={`xd-delta ${d > 0 ? "up" : d < 0 ? "down" : ""}`}>{d > 0 ? `+${d}` : d < 0 ? d : "Hòa"}</em>;
}

export function XiDach({ view, room, me }: GameProps<XiDachView>) {
  const secs = useSecondsLeft();
  const [chip, setChip] = useState(50);
  const anims = useCardAnims(view);
  const seatOf = (id: string) => view.seats.find((s) => s.id === id)!;
  const mySeat = view.seats.find((s) => s.id === me);
  const amDealer = view.dealer === me;
  const myTurn = view.turn === me && (view.phase === "play" || view.phase === "dealer");
  const canBet = !!mySeat && !amDealer && view.phase === "bet" && !mySeat.ready;
  const myPts = mySeat?.points ?? 0;
  const myCards = mySeat?.cards.length ?? 0;
  const canStand = myCards >= 5 || myPts >= 16;
  const dealerSeat = seatOf(view.dealer);
  const others = view.order.filter((id) => id !== view.dealer);
  const color = (id: string) => COLORS[view.order.indexOf(id) % COLORS.length];
  const open = view.phase === "show" || view.phase === "over";

  const status = (s: XiDachSeat) => {
    if (s.delta !== undefined) return <Delta d={s.delta} />;
    if (view.phase === "bet") return <small>{s.ready ? "Đã chốt" : "Đang cược…"}</small>;
    if (view.turn === s.id) return <small className="xd-thinking">Đang rút…</small>;
    if (s.stood) return <small>Đã dằn</small>;
    return <small>&nbsp;</small>;
  };

  return (
    <div className="xidach">
      <div className={`turnbar ${myTurn || canBet ? "mine" : ""}`}>
        <strong>Ván {view.round}/{view.rounds}</strong>
        <span className="muted">{PHASE[view.phase]}{view.turn && !open ? ` · ${view.turn === me ? "lượt bạn" : nameOf(room, view.turn)}` : ""}</span>
        {view.phase !== "over" && <span className={`secs ${secs <= 5 && (myTurn || canBet) ? "low" : ""}`}>{secs}s</span>}
      </div>

      <div className="boardwrap">
        <div className="xd-table">
          <div className={`xd-seat dealer ${view.turn === view.dealer && !open ? "turn" : ""}`}>
            <div className="xd-who">
              <span className="xd-crown">CÁI</span>
              <b style={{ color: color(view.dealer) }}>{view.dealer === me ? "Bạn" : nameOf(room, view.dealer)}</b>
              <span className="xd-chips">{view.chips[view.dealer]}</span>
            </div>
            <Hand seat={dealerSeat} anims={anims} big={amDealer} />
            <div className="xd-status">
              <Badge seat={dealerSeat} />
              {open && <Delta d={dealerSeat.delta} />}
            </div>
          </div>

          <div className="xd-seats">
            {others.map((id) => {
              const s = seatOf(id);
              const mine = id === me;
              return (
                <div key={id} className={`xd-seat ${mine ? "me" : ""} ${view.turn === id && !open ? "turn" : ""} ${s.done ? "done" : ""}`}>
                  <div className="xd-who">
                    <b style={{ color: color(id) }}>{mine ? "Bạn" : nameOf(room, id)}</b>
                    <span className="xd-chips">{view.chips[id]}</span>
                  </div>
                  <Hand seat={s} anims={anims} big={mine} />
                  <div className="xd-status">
                    {s.bet > 0 && <span className="xd-bet">{s.bet}</span>}
                    <Badge seat={s} />
                    {status(s)}
                  </div>
                  {amDealer && view.phase === "dealer" && !s.done && (
                    <button className="btn small xd-flip-btn" disabled={!canStand} onClick={() => net.act({ k: "reveal", id })}>Lật</button>
                  )}
                </div>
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

      {mySeat && !view.result && (
        <div className={`xd-controls ${myTurn || canBet ? "live" : ""}`}>
          {view.phase === "bet" && !amDealer && (
            <>
              <span className="xd-wallet">Cược <b>{mySeat.bet}</b> / {view.chips[me]}</span>
              <div className="xd-chiprow">
                {CHIPS.map((c) => (
                  <button key={c} className={`xd-chip c${c} ${chip === c ? "on" : ""}`} disabled={!canBet || mySeat.bet + c > view.chips[me]} onClick={() => { setChip(c); net.act({ k: "bet", n: c }); }}>{c}</button>
                ))}
              </div>
              <button className="btn small" disabled={!canBet || !mySeat.bet} onClick={() => net.act({ k: "clear" })}>Xóa</button>
              <button className="btn small primary" disabled={!canBet || mySeat.bet < 10} onClick={() => net.act({ k: "ready" })}>{mySeat.ready ? "Đã chốt" : "Chốt cược"}</button>
            </>
          )}
          {view.phase === "bet" && amDealer && <span className="muted">Bạn làm cái ván này, chờ mọi người đặt cược.</span>}
          {(view.phase === "play" || view.phase === "dealer") && (
            <>
              <span className="xd-wallet">{mySeat.kind && KIND[mySeat.kind] ? KIND[mySeat.kind] : `${myPts} điểm`} · {myCards} lá</span>
              <button className="btn small" disabled={!myTurn || myCards >= 5 || myPts > 21} onClick={() => net.act({ k: "hit" })}>Rút</button>
              {amDealer ? (
                <button className="btn small primary" disabled={!myTurn || view.phase !== "dealer" || !canStand} onClick={() => net.act({ k: "reveal", all: true })}>Lật hết</button>
              ) : (
                <button className="btn small primary" disabled={!myTurn || !canStand} onClick={() => net.act({ k: "stand" })}>Dằn</button>
              )}
              {myTurn && !canStand && <span className="muted">Dưới 16 là non, phải rút.</span>}
            </>
          )}
          {open && <span className="muted">{mySeat.delta ? (mySeat.delta > 0 ? `Bạn thắng ${mySeat.delta} chip` : `Bạn mất ${-mySeat.delta} chip`) : "Hòa vốn ván này"}</span>}
        </div>
      )}
      <p className="muted center">Mỗi người 2 lá, rút tối đa 5. Dưới 16 là non, quá 21 là quắc. A tính 1/10/11 (2 lá), 1/10 (3 lá), 1 (4–5 lá). Xì bàn, xì dách thắng chắc (lật khi cái lật); xì bàn, xì dách, ngũ linh ăn/đền gấp đôi. Cái đủ 16 điểm thì lật từng người hoặc lật hết.</p>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import type { TienLenView } from "../../../shared/protocol.ts";
import { COLORS, type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";
import { sfx } from "../sound.ts";

const RANKS = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const SUITS = ["♠", "♣", "♦", "♥"];

function Card({ c, on, onClick, small }: { c: number; on?: boolean; onClick?: () => void; small?: boolean }) {
  const suit = c & 3;
  return (
    <button className={`pcard ${suit >= 2 ? "red" : ""} ${on ? "on" : ""} ${small ? "small" : ""}`} onClick={onClick} disabled={!onClick} aria-label={`${RANKS[c >> 2]} ${SUITS[suit]}`}>
      <span className="corner">
        {RANKS[c >> 2]}
        <i>{SUITS[suit]}</i>
      </span>
      <span className="suit">{SUITS[suit]}</span>
    </button>
  );
}

export function TienLen({ view, room, me }: GameProps<TienLenView>) {
  const [sel, setSel] = useState<number[]>([]);
  const myTurn = view.turn === me && !view.result;
  useEffect(() => setSel((s) => s.filter((c) => view.hand.includes(c))), [view.hand]);
  const pileKey = view.pile?.cards.join();
  const seen = useRef({ pileKey, passed: view.passed.length });
  useEffect(() => {
    if (pileKey !== seen.current.pileKey && pileKey) sfx("card");
    seen.current.pileKey = pileKey;
  }, [pileKey]);
  useEffect(() => {
    if (view.passed.length > seen.current.passed) sfx("skip");
    seen.current.passed = view.passed.length;
  }, [view.passed.length]);
  const toggle = (c: number) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]));
  const others = view.order.filter((id) => id !== me);

  return (
    <div className="tienlen">
      {!view.result && <TurnBar room={room} me={me} turn={view.turn} color={COLORS[view.order.indexOf(view.turn)]} />}
      <div className="opps">
        {others.map((id) => {
          const place = view.finished.indexOf(id);
          return (
            <div key={id} className={`opp ${view.turn === id && !view.result ? "turn" : ""}`}>
              <b style={{ color: COLORS[view.order.indexOf(id)] }}>{nameOf(room, id)}</b>
              <span className="back">{view.counts[id]}</span>
              <small>{place >= 0 ? `Về thứ ${place + 1}` : view.passed.includes(id) ? "Bỏ lượt" : "\u00a0"}</small>
            </div>
          );
        })}
      </div>

      <div className="pile">
        {view.result ? (
          <Result result={view.result} room={room} me={me} />
        ) : view.pile ? (
          <>
            <div className="cards">{view.pile.cards.map((c) => <Card key={c} c={c} />)}</div>
            <small>{view.pile.by === me ? "Bạn đánh" : `${nameOf(room, view.pile.by)} đánh`}</small>
          </>
        ) : (
          <small>{!myTurn ? "Vòng mới" : view.mustInclude !== null ? "Bạn đi trước, bộ đánh ra phải có lá nhỏ nhất." : "Bạn cầm cái, đánh gì cũng được."}</small>
        )}
      </div>

      {view.order.includes(me) && !view.result && (
        <>
          <div className="hand">
            {view.hand.map((c) => <Card key={c} c={c} on={sel.includes(c)} onClick={() => toggle(c)} />)}
            {view.hand.length === 0 && <p className="muted">Bạn đã hết bài (về thứ {view.finished.indexOf(me) + 1}).</p>}
          </div>
          <div className="row center">
            <button className="btn primary" disabled={!myTurn || sel.length === 0} onClick={() => net.act({ k: "play", cards: sel })}>Đánh</button>
            <button className="btn" disabled={!myTurn || !view.pile} onClick={() => net.act({ k: "pass" })}>Bỏ lượt</button>
            {view.passed.includes(me) && <span className="muted">Bạn đã bỏ lượt vòng này.</span>}
          </div>
        </>
      )}
    </div>
  );
}

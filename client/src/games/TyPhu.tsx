import { useEffect, useState } from "react";
import {
  BOARD, buildCost, GO_CASH, JAIL_FINE, landRent, LEVEL_NAMES, MAX_LEVEL, type Square, stationRent,
} from "../../../server/games/typhu-board.ts";
import type { TyPhuView } from "../../../server/games/typhu.ts";
import { COLORS, type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";
import "./typhu.css";

const C = 100;
const SIDE = 8;
const GROUPS = ["#a9744f", "#7fc8f8", "#f48fb1", "#ff9f43", "#ef5350", "#ffd54f", "#4caf7d", "#4a6cf7"];
const CORNER_AT: [number, number][] = [[-26, -24], [0, -24], [26, -24], [-26, 2], [0, 2], [26, 2]];
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

const money = (v: number) => `${v}tr`;

/** Top-left corner of a square: start at the bottom right, then clockwise. */
function cell(i: number): [number, number] {
  const m = SIDE - 1;
  if (i < m) return [(m - i) * C, m * C];
  if (i < 2 * m) return [0, (2 * m - i) * C];
  if (i < 3 * m) return [(i - 2 * m) * C, 0];
  return [m * C, (i - 3 * m) * C];
}

/** Where the k-th of `count` tokens on a square goes: along its inner edge, so names stay readable. */
function tokenAt(sq: number, k: number, count: number): [number, number] {
  const [x, y] = cell(sq);
  const m = SIDE - 1;
  if (sq % m === 0) return [x + 50 + CORNER_AT[k % 6][0], y + 50 + CORNER_AT[k % 6][1]];
  const along = 50 + (k - (count - 1) / 2) * Math.min(26, 76 / Math.max(1, count - 1));
  const side = Math.floor(sq / m);
  if (side === 0) return [x + along, y - 7];
  if (side === 1) return [x + C + 7, y + along];
  if (side === 2) return [x + along, y + C + 7];
  return [x - 7, y + along];
}

/** A name on at most two lines. */
function lines(name: string): string[] {
  const w = name.split(" ");
  if (w.length < 2 || name.length <= 7) return [name];
  const cut = w.length === 2 ? 1 : Math.ceil(w.length / 2);
  return [w.slice(0, cut).join(" "), w.slice(cut).join(" ")];
}

export function TyPhuIcon() {
  return (
    <>
      <path d="M3 15l10-9 10 9M6 13v13h14V13" />
      <circle cx="23.5" cy="22" r="5.5" fill="#fff" />
    </>
  );
}

function Glyph({ s }: { s: Square }) {
  switch (s.kind) {
    case "go":
      return <path d="M-22 0h40M4 -15l16 15-16 15" />;
    case "jail":
    case "gojail":
      return (
        <>
          <rect x="-20" y="-18" width="40" height="36" rx="5" />
          <path d="M-8 -18v36M4 -18v36M16 -18v36" transform="translate(-4 0)" />
        </>
      );
    case "rest":
      return <path d="M-16 -10h26v14a10 10 0 0 1-10 10h-6a10 10 0 0 1-10-10zM10 -6h6a5 5 0 0 1 0 12h-6M-18 20h32" />;
    case "station":
      return (
        <>
          <rect x="-14" y="-16" width="28" height="26" rx="6" />
          <path d="M-14 -3h28M-10 18l4-8M10 18l-4-8" />
        </>
      );
    case "card":
      return s.deck === "cohoi" ? (
        <path d="M-9 -9a9 9 0 1 1 13 8c-3 2-4 3-4 7M0 15v1" />
      ) : (
        <path d="M0 -17l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z" />
      );
    default:
      return null;
  }
}

function Die({ v, roll }: { v: number; roll: number }) {
  return (
    <svg key={roll} viewBox="0 0 60 60" className="typhu-die">
      <rect x="2" y="2" width="56" height="56" rx="12" />
      {PIPS[v].map(([r, c], i) => <circle key={i} cx={15 + c * 15} cy={15 + r * 15} r="5.5" />)}
    </svg>
  );
}

function wholeGroup(view: TyPhuView, sq: number): boolean {
  const s = BOARD[sq];
  const o = view.owner[sq];
  return s.kind === "land" && o >= 0 && BOARD.every((x, k) => x.kind !== "land" || x.group !== s.group || view.owner[k] === o);
}

function rentNow(view: TyPhuView, sq: number): number {
  const s = BOARD[sq];
  const o = view.owner[sq];
  if (s.kind === "land") return landRent(s.price, view.level[sq], wholeGroup(view, sq));
  if (s.kind === "station") return stationRent(Math.max(1, view.owner.filter((x, k) => x === o && BOARD[k].kind === "station").length));
  return 0;
}

function Deed({ view, room, sq, onClose }: { view: TyPhuView; room: GameProps<TyPhuView>["room"]; sq: number; onClose: () => void }) {
  const s = BOARD[sq];
  const o = view.owner[sq];
  return (
    <div className="typhu-deed" onClick={onClose}>
      <h3 style={s.kind === "land" ? { background: GROUPS[s.group] } : undefined}>{s.name}</h3>
      {s.kind === "land" && (
        <>
          <p>Giá mua <b>{money(s.price)}</b>, mỗi lần xây <b>{money(buildCost(s.price))}</b></p>
          <table>
            <tbody>
              {LEVEL_NAMES.map((n, l) => (
                <tr key={l} className={o >= 0 && view.level[sq] === l ? "on" : ""}>
                  <td>Thuê khi {n}</td>
                  <td>{money(landRent(s.price, l, wholeGroup(view, sq)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">Có đủ hai ô cùng màu thì tiền thuê gấp đôi.</p>
        </>
      )}
      {s.kind === "station" && (
        <>
          <p>Giá mua <b>{money(s.price)}</b></p>
          <p>Tiền thuê theo số ga của chủ: {[1, 2, 3, 4].map((k) => money(stationRent(k))).join(" / ")}</p>
        </>
      )}
      {s.kind === "go" && <p>Mỗi lần đi qua nhận {money(GO_CASH)}.</p>}
      {s.kind === "jail" && <p>Đi ngang qua thì chỉ là thăm tù. Người bị giam phải đổ được đôi, nộp {money(JAIL_FINE)} hoặc dùng thẻ bảo lãnh.</p>}
      {s.kind === "gojail" && <p>Dừng ở đây là vào tù ngay, không qua Xuất phát.</p>}
      {s.kind === "rest" && <p>Ngồi uống nước, không mất gì.</p>}
      {s.kind === "card" && <p>Rút một thẻ {s.name} và làm theo.</p>}
      {(s.kind === "land" || s.kind === "station") && (
        <p>
          {o < 0 ? "Chưa có chủ." : <>Chủ: <b style={{ color: COLORS[o] }}>{nameOf(room, view.order[o])}</b>, đang thu <b>{money(rentNow(view, sq))}</b></>}
        </p>
      )}
      <span className="muted">Chạm để đóng</span>
    </div>
  );
}

export function TyPhu({ view, room, me }: GameProps<TyPhuView>) {
  const [open, setOpen] = useState<number | null>(null);
  const seat = view.order.indexOf(view.turn);
  const cur = view.players[seat];
  const myTurn = view.turn === me && !view.result;
  // Whatever deed is open gives way when the player has something to decide.
  useEffect(() => {
    if (myTurn) setOpen(null);
  }, [myTurn, view.phase, view.dice?.n]);
  const offerSq = view.offer ? BOARD[view.offer.sq] : null;
  const what =
    view.phase === "buy" ? `đang cân nhắc mua ${offerSq?.name}`
    : view.phase === "build" ? `đang cân nhắc xây ở ${offerSq?.name}`
    : cur.jail ? "đang ở trong tù"
    : "đổ xúc xắc";
  const before = view.players.map((p, i) => view.players.slice(0, i).filter((q) => !q.out && q.pos === p.pos).length);
  const together = view.players.map((p) => view.players.filter((q) => !q.out && q.pos === p.pos).length);
  const shownCard = view.card;
  const log = [...view.log].reverse().filter((l) => !shownCard || !l.text.endsWith(shownCard.text));

  return (
    <div className="typhu">
      {!view.result && (
        <TurnBar room={room} me={me} turn={view.turn} color={COLORS[seat]}>
          <span className="muted typhu-what">{what}</span>
        </TurnBar>
      )}
      <div className="boardwrap typhu-wrap">
        <svg viewBox={`0 0 ${SIDE * C} ${SIDE * C}`} className="typhu-board">
          <rect width={SIDE * C} height={SIDE * C} rx="16" className="typhu-bg" />
          {BOARD.map((s, i) => {
            const [x, y] = cell(i);
            const o = view.owner[i];
            const name = lines(s.name);
            const buyable = s.kind === "land" || s.kind === "station";
            return (
              <g key={i} transform={`translate(${x} ${y})`} className={`typhu-cell ${view.offer?.sq === i ? "ask" : ""}`} onClick={() => setOpen(i)}>
                <rect x="1.5" y="1.5" width={C - 3} height={C - 3} rx="9" className="typhu-sq" />
                {o >= 0 && <rect x="1.5" y="1.5" width={C - 3} height={C - 3} rx="9" fill={COLORS[o]} opacity=".22" />}
                {s.kind === "land" && <path d={`M1.5 24V10.5a9 9 0 0 1 9-9h${C - 21}a9 9 0 0 1 9 9V24z`} fill={GROUPS[s.group]} className="typhu-strip" />}
                {s.kind === "land" && view.level[i] === MAX_LEVEL && <rect x="32" y="5" width="36" height="15" rx="4" className="typhu-hotel" />}
                {s.kind === "land" && view.level[i] < MAX_LEVEL && [...Array(view.level[i])].map((_, k) => (
                  <rect key={k} x={50 - view.level[i] * 10 + k * 20 + 2} y="5" width="16" height="15" rx="4" className="typhu-house" />
                ))}
                {!buyable || s.kind === "station" ? (
                  <g transform={`translate(50 ${s.kind === "station" ? 21 : 34}) scale(${s.kind === "station" ? 0.6 : 0.9})`} className="typhu-glyph"><Glyph s={s} /></g>
                ) : null}
                {name.map((t, k) => (
                  <text key={k} x="50" y={(s.kind === "land" ? (name.length === 1 ? 54 : 45) : s.kind === "station" ? 52 : name.length === 1 ? 78 : 70) + k * 17} className="typhu-name">{t}</text>
                ))}
                {buyable && (o >= 0 ? (
                  <>
                    <path d={`M1.5 78h${C - 3}v11.5a9 9 0 0 1-9 9h-${C - 21}a9 9 0 0 1-9-9z`} fill={COLORS[o]} className="typhu-strip" />
                    <text x="50" y="93.5" className="typhu-rent">{rentNow(view, i)}</text>
                  </>
                ) : (
                  <text x="50" y="92" className="typhu-price">{s.price}</text>
                ))}
              </g>
            );
          })}
          {view.players.map((p, i) => {
            if (p.out) return null;
            const [x, y] = tokenAt(p.pos, before[i], together[i]);
            return (
              <g key={p.id} className={`typhu-token ${i === seat && !view.result ? "turn" : ""}`} style={{ transform: `translate(${x}px, ${y}px)` }}>
                <circle r="13" fill={COLORS[i]} />
                <text y="5.5">{[...nameOf(room, p.id)][0]?.toUpperCase()}</text>
              </g>
            );
          })}
        </svg>

        <div className="typhu-mid">
          {open !== null ? (
            <Deed view={view} room={room} sq={open} onClose={() => setOpen(null)} />
          ) : (
            <>
              <span className="pill">Vòng {view.round}/{view.rounds}</span>
              {view.dice ? (
                <div className="typhu-dice">
                  <Die v={view.dice.a} roll={view.dice.n} />
                  <Die v={view.dice.b} roll={view.dice.n} />
                  <span className="muted">{view.dice.by === me ? "Bạn" : nameOf(room, view.dice.by)} đổ {view.dice.a + view.dice.b}{view.dice.a === view.dice.b ? ", đôi!" : ""}</span>
                </div>
              ) : (
                <h3 className="typhu-title">Cờ tỷ phú</h3>
              )}
              {view.card && (
                <div className={`typhu-card ${view.card.deck}`} key={view.dice?.n}>
                  <b>{view.card.deck === "cohoi" ? "Cơ hội" : "Khí vận"}</b>
                  <span>{view.card.text}</span>
                </div>
              )}
              <ul className="typhu-log">
                {log.map((l) => <li key={l.n}>{l.text}</li>)}
              </ul>
            </>
          )}
          {myTurn && (
            <div className="typhu-acts">
              {view.phase === "roll" && !cur.jail && <button className="btn primary" onClick={() => net.act({ k: "roll" })}>Đổ xúc xắc</button>}
              {view.phase === "roll" && cur.jail > 0 && (
                <>
                  <button className="btn primary small" onClick={() => net.act({ k: "roll" })}>Đổ tìm đôi ({cur.jail}/3)</button>
                  <button className="btn small" disabled={cur.cash < JAIL_FINE} onClick={() => net.act({ k: "pay" })}>Nộp {money(JAIL_FINE)}</button>
                  {cur.pass > 0 && <button className="btn small" onClick={() => net.act({ k: "pass" })}>Dùng thẻ bảo lãnh</button>}
                </>
              )}
              {view.phase !== "roll" && view.offer && (
                <>
                  <button className="btn primary small" onClick={() => net.act({ k: "yes" })}>
                    {view.phase === "buy" ? `Mua ${offerSq!.name}` : `Xây lên ${LEVEL_NAMES[view.level[view.offer.sq] + 1]}`} ({money(view.offer.cost)})
                  </button>
                  <button className="btn small" onClick={() => net.act({ k: "no" })}>Bỏ qua</button>
                </>
              )}
            </div>
          )}
        </div>

        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>

      <div className="typhu-players">
        {view.players.map((p, i) => (
          <div key={p.id} className={`typhu-player ${p.id === view.turn && !view.result ? "turn" : ""} ${p.out ? "out" : ""}`}>
            <i className="typhu-dot" style={{ background: COLORS[i] }} />
            <span className="typhu-pname">{p.id === me ? "Bạn" : nameOf(room, p.id)}</span>
            <b>{p.out ? "Phá sản" : money(p.cash)}</b>
            {!p.out && <small>Tài sản {money(p.worth)}</small>}
            {p.jail > 0 && <em>Tù</em>}
            {p.pass > 0 && <em className="pass">Thẻ bảo lãnh{p.pass > 1 ? ` x${p.pass}` : ""}</em>}
          </div>
        ))}
      </div>
      <p className="muted center">
        Dừng ở ô chưa có chủ thì được mua, dừng ở đất của mình thì được xây thêm, dừng ở đất người khác thì trả tiền thuê. Thiếu tiền thì nhà đất bị bán nửa giá, vẫn thiếu là phá sản. Hết {view.rounds} vòng, ai nhiều tài sản nhất thì thắng. Chạm vào một ô để xem giá.
      </p>
    </div>
  );
}

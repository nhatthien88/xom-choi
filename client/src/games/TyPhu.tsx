import { useEffect, useRef, useState } from "react";
import {
  BOARD, buildCost, GO_CASH, JAIL, JAIL_FINE, landRent, LEVEL_NAMES, MAX_LEVEL, SIZE, type Square, stationRent,
} from "../../../server/games/typhu-board.ts";
import type { TyPhuPlayer, TyPhuView } from "../../../server/games/typhu.ts";
import { COLORS, type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";
import "./typhu.css";

type Room = GameProps<TyPhuView>["room"];

const C = 100;
const SIDE = 8;
const M = SIDE - 1;
const GROUPS = ["#a9744f", "#7fc8f8", "#f48fb1", "#ff9f43", "#ef5350", "#ffd54f", "#4caf7d", "#4a6cf7"];
const STATION = "#3a3350";
/** Feet of pawns on a corner square, as offsets from its top-left. */
const CORNER_AT: [number, number][] = [[24, 44], [50, 44], [76, 44], [24, 84], [50, 84], [76, 84]];
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

const money = (v: number) => `${v}tr`;
const signed = (v: number) => `${v > 0 ? "+" : "−"}${money(Math.abs(v))}`;
const initial = (room: Room, id: string) => [...nameOf(room, id)][0]?.toUpperCase() ?? "?";
const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Top-left corner of a square: start at the bottom right, then clockwise. */
function cell(i: number): [number, number] {
  if (i < M) return [(M - i) * C, M * C];
  if (i < 2 * M) return [0, (2 * M - i) * C];
  if (i < 3 * M) return [(i - 2 * M) * C, 0];
  return [M * C, (i - 3 * M) * C];
}

/** The k-th of `count` spots spread around `mid`, at most `gap` apart and within `room`. */
function fan(k: number, count: number, mid: number, room: number, gap: number): number {
  const step = count < 2 ? 0 : Math.min(gap, room / (count - 1));
  return mid + (k - (count - 1) / 2) * step;
}

/** Feet of the k-th of `count` pawns sharing a spot. On a side square they stand on its inner edge. */
function tokenAt(sq: number, k: number, count: number, jailed: boolean): [number, number] {
  const [x, y] = cell(sq);
  if (sq === JAIL) return jailed ? [x + fan(k, count, 66, 40, 20), y + 60] : [x + fan(k, count, 58, 68, 24), y + 97];
  if (sq % M === 0) return [x + CORNER_AT[k % 6][0], y + CORNER_AT[k % 6][1]];
  const along = fan(k, count, 50, 76, 26);
  const side = Math.floor(sq / M);
  if (side === 0) return [x + along, y + 8];
  if (side === 1) return [x + C + 7, y + along + 15];
  if (side === 2) return [x + along, y + C + 30];
  return [x - 7, y + along + 15];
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

/** A pawn with its feet at the origin, about 34 tall. */
function Pawn({ color, letter }: { color: string; letter?: string }) {
  return (
    <g className="typhu-pawn">
      <ellipse className="typhu-pshadow" cx="2" cy="0" rx="14" ry="4.5" />
      <path d="M-12 -4h24v2.5a12 4 0 0 1-24 0z" fill={color} />
      <ellipse cy="-4" rx="12" ry="4" fill={color} />
      <path d="M-7.5 -5c2-4 2.5-8 2.5-12h10c0 4 .5 8 2.5 12z" fill={color} />
      <ellipse cy="-17" rx="7.5" ry="2.6" fill={color} />
      <circle cy="-25.5" r="8.5" fill={color} />
      <ellipse className="typhu-pshine" cx="-3" cy="-29" rx="3.2" ry="2" />
      {letter && <text y="-21.8">{letter}</text>}
    </g>
  );
}

function House({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="typhu-house">
      <path d="M0 9L10 0l10 9v13H0z" />
      <rect x="7.5" y="13" width="5" height="9" className="typhu-door" />
    </g>
  );
}

function Hotel({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} className="typhu-hotel">
      <path d="M0 5h34v18H0z" />
      <path d="M3 5l3-5h22l3 5" className="typhu-roof" />
      {[4, 11, 23, 30].map((wx) => <rect key={wx} x={wx - 1.5} y="9" width="4" height="4" className="typhu-win" />)}
      <rect x="14" y="12" width="6" height="11" className="typhu-door" />
    </g>
  );
}

function Buildings({ level }: { level: number }) {
  if (level === MAX_LEVEL) return <Hotel x={33} y={3} />;
  if (level === 2) return <><House x={27} y={4} /><House x={53} y={4} /></>;
  if (level === 1) return <House x={40} y={4} />;
  return null;
}

function Train() {
  return (
    <g className="typhu-train">
      <rect x="-15" y="-17" width="30" height="28" rx="8" />
      <rect x="-10" y="-12" width="20" height="9" rx="2.5" className="typhu-glass" />
      <circle cx="-7" cy="4" r="2.6" className="typhu-lamp" />
      <circle cx="7" cy="4" r="2.6" className="typhu-lamp" />
      <path d="M-10 18l4-7M10 18l-4-7M-14 18h28" className="typhu-rail" />
    </g>
  );
}

/** Everything drawn on a square but the land strip and price. */
function Art({ s }: { s: Square }) {
  switch (s.kind) {
    case "go":
      return (
        <g className="typhu-go">
          <rect x="1.5" y="1.5" width="97" height="97" rx="9" className="typhu-corner" />
          <text x="50" y="27" className="typhu-name">Xuất phát</text>
          <path d="M80 54H34M48 39L31 54l17 15" className="typhu-arrow" />
          <rect x="22" y="76" width="56" height="18" rx="9" className="typhu-chip" />
          <text x="50" y="90" className="typhu-chiptext">+{money(GO_CASH)}</text>
        </g>
      );
    case "jail":
      return (
        <g className="typhu-jail">
          <rect x="1.5" y="1.5" width="97" height="97" rx="9" className="typhu-corner" />
          <rect x="34" y="4" width="62" height="62" rx="6" className="typhu-cellbox" />
          <text x="65" y="63" className="typhu-celltext">ĐANG Ở TÙ</text>
          <text transform="translate(16 50) rotate(-90)" className="typhu-visit">THĂM TÙ</text>
        </g>
      );
    case "rest":
      return (
        <g className="typhu-rest">
          <rect x="1.5" y="1.5" width="97" height="97" rx="9" className="typhu-corner" />
          <path d="M40 10c-4 5 4 8 0 14M52 10c-4 5 4 8 0 14" className="typhu-steam" />
          <path d="M30 30h34v14a14 14 0 0 1-14 14h-6a14 14 0 0 1-14-14z" className="typhu-cup" />
          <path d="M64 35h4a6 6 0 0 1 0 12h-5" className="typhu-handle" />
          <path d="M24 64h46" className="typhu-saucer" />
          <text x="50" y="88" className="typhu-name">Quán nước</text>
        </g>
      );
    case "gojail":
      return (
        <g className="typhu-gojail">
          <rect x="1.5" y="1.5" width="97" height="97" rx="9" className="typhu-corner" />
          <path d="M50 8l20 7v15c0 13-9 21-20 25-11-4-20-12-20-25V15z" className="typhu-badge" />
          <path d="M50 20l3.5 7 7.5 1-5.5 5 1.5 7.5-7-4-7 4 1.5-7.5-5.5-5 7.5-1z" className="typhu-star" />
          <text x="50" y="84" className="typhu-name danger">Vào tù</text>
        </g>
      );
    case "station":
      return <g transform="translate(50 26) scale(.72)"><Train /></g>;
    case "card":
      return s.deck === "cohoi" ? (
        <g transform="translate(50 32) rotate(-8)" className="typhu-cohoi">
          <rect x="-15" y="-20" width="30" height="40" rx="5" />
          <text y="11">?</text>
        </g>
      ) : (
        <g transform="translate(50 32)" className="typhu-khivan">
          <path d="M-18 -4h36v20h-36z" />
          <path d="M-18 -4c0-10 6-15 18-15s18 5 18 15z" />
          <rect x="-4" y="-7" width="8" height="10" rx="2" className="typhu-lock" />
        </g>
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

const HEADS: Record<Square["kind"], string> = {
  land: "", station: STATION, go: "#17a673", jail: "#6d6680", rest: "#ff9f43", gojail: "#ff5a4e", card: "#7a5cff",
};

function Deed({ view, room, sq, onClose }: { view: TyPhuView; room: Room; sq: number; onClose: () => void }) {
  const s = BOARD[sq];
  const o = view.owner[sq];
  const mono = wholeGroup(view, sq);
  const head = s.kind === "land" ? GROUPS[s.group] : s.kind === "card" && s.deck === "cohoi" ? "#ff9f43" : HEADS[s.kind];
  const stations = view.owner.filter((x, k) => o >= 0 && x === o && BOARD[k].kind === "station").length;
  return (
    <div className="typhu-deedwrap" onClick={onClose}>
      <div className={`typhu-deed ${s.kind}`}>
        <header style={{ background: head }}>
          <small>{s.kind === "land" ? "Giấy chứng nhận quyền sử dụng đất" : s.kind === "station" ? "Nhà ga" : "Ô đặc biệt"}</small>
          <h3>{s.name}</h3>
        </header>
        {mono && <span className="typhu-mono">Độc quyền x2</span>}
        {s.kind === "land" && (
          <table>
            <tbody>
              {LEVEL_NAMES.map((n, l) => (
                <tr key={l} className={o >= 0 && view.level[sq] === l ? "on" : ""}>
                  <td>
                    <svg viewBox={l === MAX_LEVEL ? "-1 -1 36 26" : "-1 -1 48 25"} className="typhu-lvl">
                      {l === MAX_LEVEL ? <Hotel x={0} y={0} /> : [...Array(l)].map((_, k) => <House key={k} x={k * 25} y={1} />)}
                    </svg>
                    Thuê khi {n}
                  </td>
                  <td>{money(landRent(s.price, l, mono))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {s.kind === "station" && (
          <table>
            <tbody>
              {[1, 2, 3, 4].map((k) => (
                <tr key={k} className={stations === k ? "on" : ""}>
                  <td>Chủ có {k} ga</td>
                  <td>{money(stationRent(k))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(s.kind === "land" || s.kind === "station") && (
          <div className="typhu-deedfoot">
            <span>Giá mua <b>{money(s.price)}</b></span>
            {s.kind === "land" && <span>Mỗi lần xây <b>{money(buildCost(s.price))}</b></span>}
          </div>
        )}
        {s.kind === "land" && !mono && <p className="muted">Có đủ các ô cùng màu thì tiền thuê gấp đôi.</p>}
        {s.kind === "land" && <p className="muted">Người khác dừng ở đây được mua lại với giá gấp rưỡi, trừ khi đã có khách sạn.</p>}
        {s.kind === "go" && <p>Mỗi lần đi qua nhận {money(GO_CASH)}.</p>}
        {s.kind === "jail" && <p>Đi ngang qua thì chỉ là thăm tù. Người bị giam phải đổ được 6, nộp {money(JAIL_FINE)} hoặc dùng thẻ bảo lãnh.</p>}
        {s.kind === "gojail" && <p>Dừng ở đây là vào tù ngay, không qua Xuất phát.</p>}
        {s.kind === "rest" && <p>Ngồi uống nước, không mất gì.</p>}
        {s.kind === "card" && <p>Rút một thẻ {s.name} và làm theo.</p>}
        {(s.kind === "land" || s.kind === "station") && (
          <p className="typhu-deedowner">
            {o < 0 ? "Chưa có chủ." : <>Chủ: <b style={{ color: COLORS[o] }}>{nameOf(room, view.order[o])}</b>, đang thu <b>{money(rentNow(view, sq))}</b></>}
          </p>
        )}
        <span className="muted typhu-close">Chạm để đóng</span>
      </div>
    </div>
  );
}

function DrawnCard({ card }: { card: NonNullable<TyPhuView["card"]> }) {
  return (
    <div className={`typhu-card ${card.deck}`}>
      <svg viewBox="-20 -20 40 40" className="typhu-cardicon">
        {card.deck === "cohoi" ? <text y="13">?</text> : <path d="M0 -15l4.5 9.5 10.5 1.5-7.5 7 2 10.5L0 8.5l-9.5 5 2-10.5-7.5-7 10.5-1.5z" />}
      </svg>
      <div>
        <b>{card.deck === "cohoi" ? "Cơ hội" : "Khí vận"}</b>
        <span>{card.text}</span>
      </div>
    </div>
  );
}

type Leg = { to: number; back: boolean };

/**
 * Where each pawn is drawn: it walks to the server's square one step at a time, round the edge of the board.
 * Purely visual, the server's turn and clock never wait for it.
 */
function useWalk(view: TyPhuView): { shown: number[]; stepMs: number } {
  const target = view.players.map((p) => p.pos);
  const [shown, setShown] = useState(target);
  const [stepMs, setStepMs] = useState(150);
  const shownRef = useRef(target);
  const legs = useRef<Leg[][]>(target.map(() => []));
  const prev = useRef({ pos: target, jail: view.players.map((p) => p.jail), roll: view.dice?.n ?? 0 });
  const roll = view.dice?.n ?? 0;
  const key = `${target.join()}|${view.players.map((p) => p.jail).join()}|${roll}`;

  useEffect(() => {
    const p0 = prev.current;
    prev.current = { pos: target, jail: view.players.map((p) => p.jail), roll };
    if (!view.dice || reduceMotion() || shownRef.current.length !== target.length || p0.pos.length !== target.length) {
      legs.current = target.map(() => []);
      shownRef.current = target;
      setShown(target);
      return;
    }
    const dice = view.dice;
    view.players.forEach((p, i) => {
      if (p.pos === p0.pos[i]) return;
      const route: Leg[] = [];
      const jailed = p.jail > 0 && p0.jail[i] === 0;
      if (dice.by === p.id && roll !== p0.roll) {
        const sq = (p0.pos[i] + dice.v) % SIZE;
        if (!jailed || BOARD[sq].kind === "gojail" || BOARD[sq].kind === "card") route.push({ to: sq, back: false });
      }
      const from = route.at(-1)?.to ?? shownRef.current[i];
      if (from !== p.pos) route.push({ to: p.pos, back: jailed || (from - p.pos + SIZE) % SIZE <= 3 });
      legs.current[i] = route;
    });
    const dist = (s: number, q: Leg[]) =>
      q.reduce((acc, l) => ({ at: l.to, n: acc.n + (l.back ? acc.at - l.to + SIZE : l.to - acc.at + SIZE) % SIZE }), { at: s, n: 0 }).n;
    const steps = Math.max(0, ...legs.current.map((q, i) => dist(shownRef.current[i], q)));
    if (!steps) return;
    const ms = Math.round(Math.max(80, Math.min(170, 1700 / steps)));
    setStepMs(ms);
    const h = setInterval(() => {
      let moved = false;
      const next = shownRef.current.map((s, i) => {
        const q = legs.current[i];
        while (q.length && q[0].to === s) q.shift();
        if (!q.length) return s;
        moved = true;
        return q[0].back ? (s - 1 + SIZE) % SIZE : (s + 1) % SIZE;
      });
      if (!moved) return clearInterval(h);
      shownRef.current = next;
      setShown(next);
    }, ms);
    return () => clearInterval(h);
  }, [key]);

  return { shown: shown.length === target.length ? shown : target, stepMs };
}

/** The latest change of each player's cash, to float a +/− label for it. */
function useCashChanges(players: TyPhuPlayer[]): ({ k: number; v: number } | null)[] {
  const prev = useRef<number[] | null>(null);
  const seq = useRef(0);
  const [changes, setChanges] = useState<({ k: number; v: number } | null)[]>([]);
  const key = players.map((p) => p.cash).join();
  useEffect(() => {
    const cash = players.map((p) => p.cash);
    const old = prev.current;
    prev.current = cash;
    if (!old || old.length !== cash.length) return;
    const d = cash.map((c, i) => c - old[i]);
    if (d.every((x) => !x)) return;
    const k = ++seq.current;
    setChanges((was) => cash.map((_, i) => (d[i] ? { k, v: d[i] } : was[i] ?? null)));
  }, [key]);
  return changes;
}

function Holdings({ view, seat }: { view: TyPhuView; seat: number }) {
  const mine = view.owner.flatMap((o, sq) => (o === seat ? [sq] : []));
  if (!mine.length) return <small className="typhu-none">Chưa có đất</small>;
  const lands = mine.filter((sq) => BOARD[sq].kind === "land");
  const houses = lands.reduce((n, sq) => n + (view.level[sq] < MAX_LEVEL ? view.level[sq] : 0), 0);
  const hotels = lands.filter((sq) => view.level[sq] === MAX_LEVEL).length;
  const stations = mine.length - lands.length;
  const parts = [lands.length && `${lands.length} đất`, stations && `${stations} ga`, houses && `${houses} nhà`, hotels && `${hotels} KS`].filter(Boolean);
  return (
    <>
      <span className="typhu-deeds">
        {mine.map((sq) => {
          const s = BOARD[sq];
          return (
            <i
              key={sq}
              title={s.name}
              className={wholeGroup(view, sq) ? "mono" : ""}
              style={{ background: s.kind === "land" ? GROUPS[s.group] : STATION }}
            >
              {s.kind === "land" && view.level[sq] > 0 ? (view.level[sq] === MAX_LEVEL ? "K" : view.level[sq]) : ""}
            </i>
          );
        })}
      </span>
      <small>{parts.join(" · ")}</small>
    </>
  );
}

export function TyPhu({ view, room, me }: GameProps<TyPhuView>) {
  const [open, setOpen] = useState<number | null>(null);
  const seat = view.order.indexOf(view.turn);
  const cur = view.players[seat];
  const myTurn = view.turn === me && !view.result;
  const { shown, stepMs } = useWalk(view);
  const changes = useCashChanges(view.players);
  // Whatever deed is open gives way when the player has something to decide.
  useEffect(() => {
    if (myTurn) setOpen(null);
  }, [myTurn, view.phase, view.dice?.n]);
  const offerSq = view.offer ? BOARD[view.offer.sq] : null;
  const what =
    view.phase === "buy" ? `đang cân nhắc mua ${offerSq?.name}`
    : view.phase === "build" ? `đang cân nhắc xây ở ${offerSq?.name}`
    : view.phase === "buyback" ? `đang cân nhắc mua lại ${offerSq?.name}`
    : cur.jail ? "đang ở trong tù"
    : "đổ xúc xắc";
  const walking = view.players.some((p, i) => !p.out && shown[i] !== p.pos);
  const spot = (i: number) => `${shown[i]}${shown[i] === JAIL && view.players[i].jail && shown[i] === view.players[i].pos ? "j" : ""}`;
  const before = view.players.map((p, i) => view.players.slice(0, i).filter((q, k) => !q.out && spot(k) === spot(i)).length);
  const together = view.players.map((p, i) => view.players.filter((q, k) => !q.out && spot(k) === spot(i)).length);
  const roller = view.dice ? view.players.find((p) => p.id === view.dice!.by) : undefined;
  const landed = roller && !roller.out && !walking ? roller.pos : -1;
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
          <text x="400" y="430" className="typhu-watermark">CỜ TỶ PHÚ</text>
          {BOARD.map((s, i) => {
            const [x, y] = cell(i);
            const o = view.owner[i];
            const name = lines(s.name);
            const buyable = s.kind === "land" || s.kind === "station";
            const mono = wholeGroup(view, i);
            const hl = view.offer?.sq === i ? "ask" : landed === i ? "landed" : "";
            return (
              <g key={i} transform={`translate(${x} ${y})`} className={`typhu-cell ${mono ? "mono" : ""}`} onClick={() => setOpen(i)}>
                <rect x="1.5" y="1.5" width={C - 3} height={C - 3} rx="9" className="typhu-sq" />
                {o >= 0 && <rect x="1.5" y="1.5" width={C - 3} height={C - 3} rx="9" fill={COLORS[o]} opacity=".2" />}
                {s.kind === "land" && <path d={`M1.5 28V10.5a9 9 0 0 1 9-9h${C - 21}a9 9 0 0 1 9 9V28z`} fill={GROUPS[s.group]} className="typhu-strip" />}
                {s.kind === "land" && <Buildings level={view.level[i]} />}
                {mono && (
                  <g transform="translate(86 15)" className="typhu-x2">
                    <circle r="10.5" />
                    <text y="4">x2</text>
                  </g>
                )}
                <Art s={s} />
                {(buyable || s.kind === "card") && name.map((t, k) => (
                  <text
                    key={k}
                    x="50"
                    y={(s.kind === "land" ? (name.length === 1 ? 58 : 50) : s.kind === "station" ? (name.length === 1 ? 60 : 56) : 76) + k * 17}
                    className="typhu-name"
                  >
                    {t}
                  </text>
                ))}
                {buyable && (o >= 0 ? (
                  <>
                    <path d={`M1.5 78h${C - 3}v11.5a9 9 0 0 1-9 9h-${C - 21}a9 9 0 0 1-9-9z`} fill={COLORS[o]} className="typhu-strip" />
                    <text x="50" y="93.5" className="typhu-rent">{rentNow(view, i)}</text>
                  </>
                ) : (
                  <text x="50" y="92" className="typhu-price">{s.price}</text>
                ))}
                {hl && <rect x="5" y="5" width={C - 10} height={C - 10} rx="7" className={`typhu-hl ${hl}`} />}
              </g>
            );
          })}
          {view.players.map((p, i) => {
            if (p.out) return null;
            const jailed = spot(i).endsWith("j");
            const [x, y] = tokenAt(shown[i], before[i], together[i], jailed);
            const change = changes[i];
            return (
              <g
                key={p.id}
                className={`typhu-token ${i === seat && !view.result ? "turn" : ""}`}
                style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: `${stepMs}ms` }}
              >
                {i === seat && !view.result && <ellipse rx="16" ry="6" className="typhu-ring" />}
                <g transform="scale(1.15)"><Pawn color={COLORS[i]} letter={initial(room, p.id)} /></g>
                {change && <text key={change.k} y="-46" className={`typhu-float ${change.v > 0 ? "up" : "down"}`}>{signed(change.v)}</text>}
              </g>
            );
          })}
          {/* Bars in front of whoever is locked up. */}
          <g transform={`translate(${cell(JAIL).join(" ")})`} className="typhu-bars">
            <rect x="34" y="4" width="62" height="62" rx="6" />
            {[45, 55, 65, 75, 85].map((bx) => <path key={bx} d={`M${bx} 6v44`} />)}
          </g>
        </svg>

        <div className="typhu-mid">
          <div className="typhu-head">
            <span className="pill">Vòng {view.round}/{view.rounds}</span>
            {view.dice ? (
              <div className="typhu-dice">
                <Die v={view.dice.v} roll={view.dice.n} />
                <span className="muted">
                  {view.dice.by === me ? "Bạn" : nameOf(room, view.dice.by)} đổ <b>{view.dice.v}</b>
                </span>
              </div>
            ) : (
              <h3 className="typhu-title">Cờ tỷ phú</h3>
            )}
          </div>
          {shownCard && <DrawnCard key={view.dice?.n} card={shownCard} />}
          <ul className="typhu-log">
            {log.map((l) => <li key={l.n}>{l.text}</li>)}
          </ul>
          {myTurn && (
            <div className="typhu-acts">
              {view.phase === "roll" && !cur.jail && <button className="btn primary" onClick={() => net.act({ k: "roll" })}>Đổ xúc xắc</button>}
              {view.phase === "roll" && cur.jail > 0 && (
                <>
                  <button className="btn primary small" onClick={() => net.act({ k: "roll" })}>Đổ tìm 6 ({cur.jail}/3)</button>
                  <button className="btn small" disabled={cur.cash < JAIL_FINE} onClick={() => net.act({ k: "pay" })}>Nộp {money(JAIL_FINE)}</button>
                  {cur.pass > 0 && <button className="btn small" onClick={() => net.act({ k: "pass" })}>Dùng thẻ bảo lãnh</button>}
                </>
              )}
              {view.phase !== "roll" && view.offer && (
                <>
                  <button className="btn primary small" onClick={() => net.act({ k: "yes" })}>
                    {view.phase === "buy" ? `Mua ${offerSq!.name}` : view.phase === "buyback" ? `Mua lại ${offerSq!.name}` : `Xây lên ${LEVEL_NAMES[view.level[view.offer.sq] + 1]}`} ({money(view.offer.cost)})
                  </button>
                  <button className="btn small" onClick={() => net.act({ k: "no" })}>Bỏ qua</button>
                </>
              )}
            </div>
          )}
        </div>

        {open !== null && !view.result && <Deed view={view} room={room} sq={open} onClose={() => setOpen(null)} />}

        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>

      <ul className="typhu-log typhu-logbelow">
        {log.map((l) => <li key={l.n}>{l.text}</li>)}
      </ul>

      <div className="typhu-players">
        {view.players.map((p, i) => {
          const change = changes[i];
          return (
            <div key={p.id} className={`typhu-player ${p.id === view.turn && !view.result ? "turn" : ""} ${p.out ? "out" : ""}`}>
              <svg viewBox="-16 -36 32 42" className="typhu-ppawn"><Pawn color={COLORS[i]} /></svg>
              <span className="typhu-pname">{p.id === me ? "Bạn" : nameOf(room, p.id)}</span>
              <b className="typhu-cash">
                {p.out ? "Phá sản" : money(p.cash)}
                {change && <span key={change.k} className={`typhu-delta ${change.v > 0 ? "up" : "down"}`}>{signed(change.v)}</span>}
              </b>
              {!p.out && <small>Tài sản {money(p.worth)}</small>}
              {p.jail > 0 && <em>Tù</em>}
              {p.pass > 0 && <em className="pass">Thẻ bảo lãnh{p.pass > 1 ? ` x${p.pass}` : ""}</em>}
              {!p.out && <div className="typhu-holdings"><Holdings view={view} seat={i} /></div>}
            </div>
          );
        })}
      </div>
      <p className="muted center">
        Mỗi lượt đổ một xúc xắc. Dừng ở ô chưa có chủ thì được mua, dừng ở đất của mình thì được xây thêm, dừng ở đất người khác thì trả tiền thuê, rồi được mua lại ô đó với giá gấp rưỡi giá đất và nhà (trừ ô có khách sạn và nhà ga). Thiếu tiền thì nhà đất bị bán nửa giá, vẫn thiếu là phá sản. Ở tù thì đổ được 6, nộp phạt hoặc dùng thẻ bảo lãnh để ra, quá ba lượt thì tự nộp phạt mà ra. Hết {view.rounds} vòng, ai nhiều tài sản nhất thì thắng. Chạm vào một ô để xem giá.
      </p>
    </div>
  );
}

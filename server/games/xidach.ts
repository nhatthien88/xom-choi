import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";

// A card is 0..51: rank = card >> 2 (0 is "A", 9 is "10", 12 is "K"), suit = card & 3 (♠ ♣ ♦ ♥).
export const START_CHIPS = 1000;
/** Handed to a player who starts a round with nothing left. */
export const AID_CHIPS = 200;
export const MIN_BET = 10;
export const MAX_CARDS = 5;
/** Below this a hand is "non" and may not stand. */
export const STAND_AT = 16;
export const BET_MS = 20_000;
export const PLAY_MS = 25_000;
export const DEALER_MS = 40_000;
export const SHOW_MS = 7_000;
/** Each player deals this many rounds. */
export const DEALS_EACH = 2;

export type HandKind = "xiban" | "xidach" | "ngulinh" | "normal" | "non" | "quac";

export const rankOf = (c: number) => c >> 2;

/**
 * Best total of a hand, Vietnamese style: with 2 cards an ace counts 1, 10 or 11; with 3 cards 1 or 10; with 4 or 5 only 1.
 * Picks the highest total that does not go over 21, or the lowest when every choice does.
 */
export function points(cards: number[]): number {
  const n = cards.length;
  let base = 0;
  let aces = 0;
  for (const c of cards) {
    const r = rankOf(c);
    if (r === 0) aces++;
    else base += Math.min(r + 1, 10);
  }
  const opts = n <= 2 ? [1, 10, 11] : n === 3 ? [1, 10] : [1];
  let totals = [base];
  for (let i = 0; i < aces; i++) totals = totals.flatMap((t) => opts.map((o) => t + o));
  const ok = totals.filter((t) => t <= 21);
  return ok.length ? Math.max(...ok) : Math.min(...totals);
}

export function kind(cards: number[]): HandKind {
  if (cards.length === 2) {
    const [a, b] = cards.map(rankOf);
    if (a === 0 && b === 0) return "xiban";
    if ((a === 0 && b >= 9) || (b === 0 && a >= 9)) return "xidach";
  }
  const p = points(cards);
  if (p > 21) return "quac";
  if (cards.length >= MAX_CARDS) return "ngulinh";
  return p < STAND_AT ? "non" : "normal";
}

const STRENGTH: Record<HandKind, number> = { xiban: 5, xidach: 4, ngulinh: 3, normal: 2, non: 1, quac: 0 };
/** Special hands win (or lose) double. */
export const multiplier = (k: HandKind) => (k === "xiban" || k === "xidach" || k === "ngulinh" ? 2 : 1);

/** 1 if the player's hand beats the dealer's, -1 if it loses, 0 for a draw. */
export function compare(player: number[], dealer: number[]): number {
  const pk = kind(player);
  const dk = kind(dealer);
  if (pk === "quac") return dk === "quac" ? 0 : -1;
  if (dk === "quac") return 1;
  // "Non" is only ever shown when a timer forced it; it loses to anything that stood.
  if (STRENGTH[pk] !== STRENGTH[dk]) return STRENGTH[pk] > STRENGTH[dk] ? 1 : -1;
  const pp = points(player);
  const dp = points(dealer);
  if (pp === dp) return 0;
  // Between two "ngũ linh" the smaller total wins.
  if (pk === "ngulinh") return pp < dp ? 1 : -1;
  return pp > dp ? 1 : -1;
}

/** Chips the player wins (positive) or loses (negative) against the dealer for a stake. */
export function settle(player: number[], dealer: number[], bet: number): number {
  const c = compare(player, dealer);
  if (c === 0) return 0;
  return c * bet * multiplier(c > 0 ? kind(player) : kind(dealer));
}

export interface XiDachSeat {
  id: string;
  /** null for a card lying face down. */
  cards: (number | null)[];
  bet: number;
  /** Bet locked during the betting phase. */
  ready: boolean;
  stood: boolean;
  /** Flipped and paid out. */
  done: boolean;
  /** Known once the cards are open. */
  kind?: HandKind;
  points?: number;
  delta?: number;
}

export interface XiDachView {
  order: string[];
  round: number;
  rounds: number;
  phase: "bet" | "play" | "dealer" | "show" | "over";
  dealer: string;
  /** Whose move it is during "play" and "dealer". */
  turn: string | null;
  chips: Record<string, number>;
  seats: XiDachSeat[];
  left: number;
  total: number;
  result?: Ranked[];
}

const KIND_NAME: Record<HandKind, string> = { xiban: "xì bàn", xidach: "xì dách", ngulinh: "ngũ linh", normal: "", non: "non", quac: "quắc" };

interface Hand {
  cards: number[];
  bet: number;
  ready: boolean;
  stood: boolean;
  done: boolean;
  /** Xì bàn or xì dách at the deal: the result is fixed against the dealer's first two cards, paid when the dealer flips. */
  early: boolean;
  delta: number;
}

export const createXiDach: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const name = (i: number) => seats[i].name;
  const chips: Record<string, number> = Object.fromEntries(order.map((id) => [id, START_CHIPS]));
  const rounds = n * DEALS_EACH;
  let round = 0;
  let dealer = 0;
  let phase: XiDachView["phase"] = "bet";
  let turn = -1;
  let hands: Hand[] = [];
  let deck: number[] = [];
  let dealerTwo: number[] = [];
  let total = 0;
  let result: Ranked[] | undefined;
  const clock = new Countdown();

  const after = (ms: number, fn: () => void) => {
    total = ms;
    clock.set(ms, () => {
      fn();
      host.update();
    });
  };
  const players = () => order.map((_, i) => i).filter((i) => i !== dealer);
  const draw = () => deck.pop()!;

  function startRound() {
    round++;
    dealer = (round - 1) % n;
    phase = "bet";
    turn = -1;
    deck = shuffle([...Array(52).keys()], host.rng);
    for (const id of order) {
      if (chips[id] >= MIN_BET) continue;
      chips[id] = Math.max(chips[id], AID_CHIPS);
      host.say(`${name(order.indexOf(id))} hết chip, được cả xóm góp cho ${AID_CHIPS}.`);
    }
    hands = order.map(() => ({ cards: [], bet: 0, ready: false, stood: false, done: false, early: false, delta: 0 }));
    hands[dealer].ready = true;
    host.say(`Ván ${round}: ${name(dealer)} làm cái.`);
    armBet();
  }

  const betWaiting = () => players().some((i) => host.online(order[i]) && !hands[i].ready);
  const armBet = () => after(betWaiting() ? BET_MS : AWAY_MS, deal);

  /** Nobody loses more than they hold: a doubled loss is capped at the loser's chips. */
  function pay(i: number, owed: number) {
    const delta = owed < 0 ? Math.max(owed, -chips[order[i]]) : Math.min(owed, Math.max(chips[order[dealer]], 0));
    hands[i].done = true;
    hands[i].delta = delta;
    hands[dealer].delta -= delta;
    chips[order[i]] += delta;
    chips[order[dealer]] -= delta;
  }

  const owedBy = (i: number) => settle(hands[i].cards, hands[i].early ? dealerTwo : hands[dealer].cards, hands[i].bet);

  /** Collect from the losers first so the dealer can cover as much of the winnings as possible. */
  function settleAll(list: number[]) {
    const owed = list.map((i) => ({ i, d: owedBy(i) }));
    for (const { i, d } of owed.sort((a, b) => a.d - b.d)) pay(i, d);
  }

  function deal() {
    for (const i of players()) if (hands[i].bet < MIN_BET) hands[i].bet = MIN_BET;
    for (let k = 0; k < 2; k++) for (let j = 0; j < n; j++) hands[(dealer + 1 + j) % n].cards.push(draw());
    dealerTwo = [...hands[dealer].cards];
    const dk = kind(dealerTwo);
    if (dk === "xiban" || dk === "xidach") {
      // The dealer's special hand ends the round at once.
      settleAll(players());
      host.say(`${name(dealer)} có ${KIND_NAME[dk]}, nhà cái ăn ngay!`, "good");
      return show();
    }
    for (const i of players()) {
      const k = kind(hands[i].cards);
      if (k !== "xiban" && k !== "xidach") continue;
      hands[i].early = true;
      hands[i].stood = true;
      host.say(`${name(i)} có ${KIND_NAME[k]}, thắng chắc!`, "good");
    }
    phase = "play";
    turn = dealer;
    nextTurn();
  }

  function nextTurn() {
    for (let j = (turn - dealer + n) % n + 1; j < n; j++) {
      const i = (dealer + j) % n;
      if (hands[i].done || hands[i].stood) continue;
      turn = i;
      return after(host.online(order[i]) ? PLAY_MS : AWAY_MS, () => autoPlay(i));
    }
    startDealer();
  }

  function startDealer() {
    if (players().every((i) => hands[i].done || hands[i].early)) return revealAll();
    phase = "dealer";
    turn = dealer;
    after(host.online(order[dealer]) ? DEALER_MS : AWAY_MS, () => autoPlay(dealer));
  }

  /** Time ran out: draw up to the minimum, then stand (or for the dealer, flip everyone). */
  function autoPlay(i: number) {
    const h = hands[i];
    while (h.cards.length < MAX_CARDS && points(h.cards) < STAND_AT) h.cards.push(draw());
    if (i === dealer) return revealAll();
    h.stood = true;
    nextTurn();
  }

  const canStand = (cards: number[]) => cards.length >= MAX_CARDS || points(cards) >= STAND_AT;

  function hit(i: number) {
    const h = hands[i];
    if (h.cards.length >= MAX_CARDS) throw new Error("Đã đủ 5 lá, không rút thêm được.");
    if (points(h.cards) > 21) throw new Error("Bạn đã quắc rồi.");
    h.cards.push(draw());
    // A full hand or a bust ends the player's turn; a bust stays face down until the dealer flips it.
    if (h.cards.length < MAX_CARDS && points(h.cards) <= 21) return;
    if (i === dealer) return revealAll();
    h.stood = true;
    nextTurn();
  }

  /** Shown at the deal because of their xì bàn or xì dách, so flipping them does not count as a dealer flip. */
  const isEarly = (i: number) => hands[i].early;

  function stand(i: number) {
    if (!canStand(hands[i].cards)) throw new Error(`Dưới ${STAND_AT} điểm là non, chưa được dằn.`);
    hands[i].stood = true;
    nextTurn();
  }

  function reveal(i: number) {
    if (!canStand(hands[dealer].cards)) throw new Error(`Nhà cái dưới ${STAND_AT} điểm, phải rút thêm mới được lật.`);
    if (i === dealer || !hands[i] || hands[i].done) return;
    pay(i, owedBy(i));
    const d = hands[i].delta;
    host.say(`${name(dealer)} lật bài ${name(i)}: ${d > 0 ? `${name(i)} thắng ${d}` : d < 0 ? `nhà cái ăn ${-d}` : "hòa"}.`);
    if (players().every((p) => hands[p].done)) show();
  }

  function revealAll() {
    settleAll(players().filter((i) => !hands[i].done));
    show();
  }

  function show() {
    phase = "show";
    turn = -1;
    after(SHOW_MS, () => (round >= rounds ? finish() : startRound()));
  }

  function finish() {
    phase = "over";
    const by = [...order].sort((a, b) => chips[b] - chips[a]);
    result = by.map((id) => ({ id, points: by.filter((o) => chips[o] < chips[id]).length, note: `${chips[id]} chip` }));
    clock.clear();
    const top = by.filter((id) => chips[id] === chips[by[0]]).map((id) => name(order.indexOf(id)));
    host.say(top.length > 1 ? `${top.join(", ")} hòa nhau ở vị trí dẫn đầu!` : `${top[0]} thắng ván này!`, "good");
    host.finish(result, { quiet: true });
  }

  startRound();

  return {
    view(pid): XiDachView {
      const open = phase === "show" || phase === "over";
      const dealerShown = open || players().some((i) => hands[i]?.done && !isEarly(i));
      return {
        order,
        round,
        rounds,
        phase,
        dealer: order[dealer],
        turn: turn >= 0 ? order[turn] : null,
        chips,
        seats: hands.map((h, i) => {
          const visible = order[i] === pid || open || h.done || h.early || (i === dealer && dealerShown);
          const s: XiDachSeat = { id: order[i], cards: visible ? [...h.cards] : h.cards.map(() => null), bet: h.bet, ready: h.ready, stood: h.stood, done: h.done };
          if (visible && h.cards.length) {
            s.kind = kind(h.cards);
            s.points = points(h.cards);
          }
          if (open || h.done) s.delta = h.delta;
          return s;
        }),
        left: clock.left(),
        total,
        result,
      };
    },
    act(pid, a) {
      const i = order.indexOf(pid);
      if (result || i < 0 || typeof a?.k !== "string") return;
      const h = hands[i];
      if (a.k === "bet" || a.k === "clear" || a.k === "ready") {
        if (phase !== "bet") throw new Error("Đã hết giờ đặt cược.");
        if (i === dealer) throw new Error("Nhà cái không đặt cược.");
        if (h.ready) throw new Error("Bạn đã chốt cược rồi.");
        if (a.k === "bet") {
          if (!Number.isInteger(a.n) || a.n <= 0) return;
          if (h.bet + a.n > chips[pid]) throw new Error("Bạn không đủ chip.");
          h.bet += a.n;
        } else if (a.k === "clear") h.bet = 0;
        else {
          if (h.bet < MIN_BET) throw new Error(`Cược tối thiểu ${MIN_BET} chip.`);
          h.ready = true;
          if (!betWaiting()) deal();
        }
      } else if (a.k === "hit" || a.k === "stand") {
        if ((phase !== "play" && phase !== "dealer") || i !== turn) throw new Error("Chưa tới lượt bạn.");
        if (a.k === "hit") hit(i);
        else if (i === dealer) {
          if (!canStand(h.cards)) throw new Error(`Nhà cái dưới ${STAND_AT} điểm, phải rút thêm mới được lật.`);
          revealAll();
        } else stand(i);
      } else if (a.k === "reveal") {
        if (phase !== "dealer" || i !== dealer) throw new Error("Chỉ nhà cái mới được lật bài.");
        if (a.all) {
          if (!canStand(h.cards)) throw new Error(`Nhà cái dưới ${STAND_AT} điểm, phải rút thêm mới được lật.`);
          revealAll();
        } else if (typeof a.id === "string") reveal(order.indexOf(a.id));
        else return;
      } else return;
      host.update();
    },
    presence() {
      if (phase === "bet" && !betWaiting() && clock.left() > AWAY_MS) {
        after(AWAY_MS, deal);
        host.update();
      } else if ((phase === "play" || phase === "dealer") && turn >= 0 && !host.online(order[turn]) && clock.left() > AWAY_MS) {
        const who = turn;
        after(AWAY_MS, () => autoPlay(who));
        host.update();
      }
    },
    dispose: () => clock.clear(),
  };
};

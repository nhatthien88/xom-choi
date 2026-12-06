import type { TienLenView } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, rankPoints, shuffle, TURN_MS } from "./types.ts";

// A card is 0..51: rank = card >> 2 (0 is "3", 12 is "2"), suit = card & 3 (♠ ♣ ♦ ♥).
// A higher number is a stronger card.
export const rank = (c: number) => c >> 2;
const TWO = 12;

export type ComboType = "single" | "pair" | "triple" | "four" | "straight" | "pairs";
export interface Combo {
  type: ComboType;
  len: number;
  top: number;
}

export function classify(cards: number[]): Combo | null {
  const c = [...cards].sort((a, b) => a - b);
  const n = c.length;
  if (n === 0 || new Set(c).size !== n) return null;
  const top = c[n - 1];
  const same = c.every((x) => rank(x) === rank(c[0]));
  if (same) {
    const type = (["single", "pair", "triple", "four"] as const)[n - 1];
    return type ? { type, len: n, top } : null;
  }
  if (rank(top) === TWO) return null;
  if (n >= 3 && c.every((x, i) => i === 0 || rank(x) === rank(c[i - 1]) + 1)) return { type: "straight", len: n, top };
  if (n >= 6 && n % 2 === 0) {
    for (let i = 0; i < n; i += 2) {
      if (rank(c[i]) !== rank(c[i + 1])) return null;
      if (i > 0 && rank(c[i]) !== rank(c[i - 2]) + 1) return null;
    }
    return { type: "pairs", len: n, top };
  }
  return null;
}

/** Can `a` be played on top of `b`? */
export function beats(a: Combo, b: Combo): boolean {
  if (a.type === b.type && a.len === b.len) return a.top > b.top;
  const bigPairs = a.type === "pairs" && a.len >= 8;
  const twos = rank(b.top) === TWO;
  if (b.type === "single" && twos) return a.type === "pairs" || a.type === "four";
  if (b.type === "pair" && twos) return a.type === "four" || bigPairs;
  if (b.type === "pairs" && b.len === 6) return a.type === "four" || bigPairs;
  if (b.type === "four") return bigPairs;
  return false;
}

export const createTienLen: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const deck = shuffle([...Array(52).keys()], host.rng);
  const hands: number[][] = order.map((_, i) => deck.slice(i * 13, i * 13 + 13).sort((a, b) => a - b));
  const lowest = Math.min(...hands.flat());
  let mustInclude: number | null = lowest;
  let turn = hands.findIndex((h) => h.includes(lowest));
  let pile: { by: number; cards: number[]; combo: Combo } | null = null;
  const passed = new Set<number>();
  const finished: number[] = [];
  let over = false;
  let result: ReturnType<typeof rankPoints> | undefined;
  const clock = new Countdown();

  const arm = () => {
    if (over) return clock.clear();
    const who = turn;
    clock.set(host.online(order[who]) ? TURN_MS : AWAY_MS, () => {
      if (pile) pass(who);
      else play(who, [mustInclude ?? hands[who][0]]);
      host.update();
    });
  };

  const advance = () => {
    const by = pile!.by;
    for (let k = 1; k <= n; k++) {
      const i = (turn + k) % n;
      if (finished.includes(i)) continue;
      if (i === by) return lead(i);
      if (!passed.has(i)) return void (turn = i);
    }
    for (let k = 1; k <= n; k++) {
      const i = (by + k) % n;
      if (!finished.includes(i)) return lead(i);
    }
  };

  const lead = (i: number) => {
    turn = i;
    pile = null;
    passed.clear();
  };

  function play(i: number, cards: number[]) {
    const hand = hands[i];
    if (!cards.every((c) => hand.includes(c))) throw new Error("Bạn không có lá bài đó.");
    const combo = classify(cards);
    if (!combo) throw new Error("Bộ bài không hợp lệ.");
    if (mustInclude !== null && !cards.includes(mustInclude)) throw new Error("Lượt đầu phải đánh lá nhỏ nhất.");
    if (pile && !beats(combo, pile.combo)) throw new Error("Bài này không chặn được.");
    hands[i] = hand.filter((c) => !cards.includes(c));
    mustInclude = null;
    pile = { by: i, cards: [...cards].sort((a, b) => a - b), combo };
    if (hands[i].length === 0) {
      finished.push(i);
      host.say(`${seats[i].name} hết bài, về thứ ${finished.length}.`, "good");
      if (finished.length >= n - 1) {
        const last = order.findIndex((_, k) => !finished.includes(k));
        finished.push(last);
        over = true;
        result = rankPoints(finished.map((k) => order[k]));
        clock.clear();
        host.finish(result);
        return;
      }
    }
    advance();
    arm();
  }

  function pass(i: number) {
    if (!pile) throw new Error("Bạn đang cầm cái, phải đánh.");
    passed.add(i);
    advance();
    arm();
  }

  arm();

  return {
    view(pid): TienLenView {
      const me = order.indexOf(pid);
      return {
        order,
        hand: me >= 0 ? hands[me] : [],
        counts: Object.fromEntries(order.map((id, i) => [id, hands[i].length])),
        turn: order[turn],
        pile: pile && { by: order[pile.by], cards: pile.cards },
        passed: [...passed].map((i) => order[i]),
        finished: finished.map((i) => order[i]),
        mustInclude: me === turn ? mustInclude : null,
        left: clock.left(),
        result,
      };
    },
    act(pid, a) {
      const i = order.indexOf(pid);
      if (over || i < 0) return;
      if (i !== turn) throw new Error("Chưa tới lượt bạn.");
      if (a?.k === "pass") pass(i);
      else if (a?.k === "play" && Array.isArray(a.cards) && a.cards.every((c: unknown) => Number.isInteger(c))) play(i, a.cards);
      else return;
      host.update();
    },
    presence() {
      if (!over && !host.online(order[turn]) && clock.left() > AWAY_MS) arm();
    },
    dispose: () => clock.clear(),
  };
};

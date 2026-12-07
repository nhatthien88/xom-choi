import type { Ranked } from "../../shared/protocol.ts";
import {
  BOARD, buildCost, buybackCost, CARDS, type Deck, GO_CASH, JAIL, JAIL_FINE, landRent, LEVEL_NAMES, MAX_LEVEL, ROUNDS, SIZE, START_CASH, stationRent,
} from "./typhu-board.ts";
import { AWAY_MS, Countdown, type Factory, rankPoints, shuffle, TURN_MS } from "./types.ts";

export interface TyPhuPlayer {
  id: string;
  cash: number;
  pos: number;
  /** 0 when free, otherwise which try at rolling a 6 this is (1..3). */
  jail: number;
  /** Get-out-of-jail cards held. */
  pass: number;
  /** Bankrupt. */
  out: boolean;
  /** Cash plus what was paid for land and buildings. */
  worth: number;
}

/** What one player sees of a running Cờ tỷ phú game. Nothing is hidden but the card decks. */
export interface TyPhuView {
  order: string[];
  players: TyPhuPlayer[];
  /** Per square: index into `order` of the owner, or -1. */
  owner: number[];
  /** Per square: building level 0..3. */
  level: number[];
  turn: string;
  phase: "roll" | "buy" | "build" | "buyback";
  /** The square and price the player in turn is deciding on. */
  offer: { sq: number; cost: number } | null;
  round: number;
  rounds: number;
  /** The latest roll of the single die: value 1..6 and a counter that tells rolls apart. */
  dice: { by: string; v: number; n: number } | null;
  /** Card drawn on the latest roll. */
  card: { by: string; deck: Deck; text: string } | null;
  /** Latest events, oldest first. */
  log: { n: number; text: string }[];
  left: number;
  result?: Ranked[];
}

const money = (v: number) => `${v}tr`;

export const createTyPhu: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const rounds = ROUNDS[n] ?? 14;
  const ps = seats.map((s) => ({ id: s.id, name: s.name, cash: START_CASH, pos: 0, jail: 0, pass: 0, out: false }));
  const owner = BOARD.map(() => -1);
  const level = BOARD.map(() => 0);
  const decks: Record<Deck, number[]> = { cohoi: [], khivan: [] };
  const outOrder: number[] = [];
  let turn = 0;
  let round = 1;
  let phase: TyPhuView["phase"] = "roll";
  let offer: TyPhuView["offer"] = null;
  let dice: TyPhuView["dice"] = null;
  let card: TyPhuView["card"] = null;
  let log: TyPhuView["log"] = [];
  let seq = 0;
  let rolls = 0;
  let result: Ranked[] | undefined;
  const clock = new Countdown();

  const note = (text: string) => {
    log.push({ n: ++seq, text });
    if (log.length > 8) log = log.slice(-8);
  };
  const alive = () => ps.filter((p) => !p.out).length;
  const owned = (i: number) => owner.flatMap((o, sq) => (o === i ? [sq] : []));
  const priceOf = (sq: number) => (BOARD[sq] as { price: number }).price;
  const worth = (i: number) => ps[i].cash + owned(i).reduce((s, sq) => s + priceOf(sq) + level[sq] * buildCost(priceOf(sq)), 0);

  function rentOf(sq: number): number {
    const s = BOARD[sq];
    const o = owner[sq];
    if (s.kind === "station") return stationRent(owned(o).filter((k) => BOARD[k].kind === "station").length);
    if (s.kind !== "land") return 0;
    const whole = BOARD.every((x, k) => x.kind !== "land" || x.group !== s.group || owner[k] === o);
    return landRent(s.price, level[sq], whole);
  }

  /** Sell buildings, then land, cheapest first and at half price, until `need` is in cash. */
  function liquidate(i: number, need: number) {
    const p = ps[i];
    const sold: string[] = [];
    while (p.cash < need) {
      const mine = owned(i).sort((a, b) => priceOf(a) - priceOf(b));
      const built = mine.find((sq) => level[sq] > 0);
      if (built !== undefined) {
        level[built]--;
        p.cash += buildCost(priceOf(built)) / 2;
        sold.push(`nhà ở ${BOARD[built].name}`);
      } else if (mine.length) {
        owner[mine[0]] = -1;
        p.cash += priceOf(mine[0]) / 2;
        sold.push(BOARD[mine[0]].name);
      } else break;
    }
    if (sold.length) note(`${p.name} phải bán ${[...new Set(sold)].join(", ")} để trả nợ.`);
  }

  /** Take money from a player, for the bank or for `to`. Whoever cannot pay goes bankrupt. */
  function pay(i: number, amount: number, to: number | null) {
    const p = ps[i];
    if (p.out) return;
    if (p.cash < amount) liquidate(i, amount);
    const paid = Math.min(p.cash, amount);
    p.cash -= paid;
    if (to !== null) ps[to].cash += paid;
    if (paid < amount) {
      p.out = true;
      p.jail = 0;
      outOrder.push(i);
      note(`${p.name} phá sản!`);
      host.say(`${p.name} đã phá sản và bị loại.`);
    }
  }

  function toJail(i: number) {
    ps[i].pos = JAIL;
    ps[i].jail = 1;
    note(`${ps[i].name} vào tù.`);
  }

  function forward(i: number, steps: number) {
    const p = ps[i];
    if (p.pos + steps >= SIZE) {
      p.cash += GO_CASH;
      note(`${p.name} qua Xuất phát, nhận ${money(GO_CASH)}.`);
    }
    p.pos = (p.pos + steps) % SIZE;
  }

  function draw(i: number, deck: Deck): boolean {
    const p = ps[i];
    if (decks[deck].length === 0) decks[deck] = shuffle([...CARDS[deck].keys()], host.rng);
    const c = CARDS[deck][decks[deck].pop()!];
    card = { by: p.id, deck, text: c.text };
    note(`${p.name} rút thẻ ${BOARD[p.pos].name}: ${c.text}`);
    const fx = c.fx;
    switch (fx.k) {
      case "cash":
        if (fx.v >= 0) p.cash += fx.v;
        else pay(i, -fx.v, null);
        return false;
      case "each":
        ps.forEach((q, k) => {
          if (k === i || q.out) return;
          if (fx.v >= 0) pay(k, fx.v, i);
          else pay(i, -fx.v, k);
        });
        return false;
      case "repair": {
        const levels = owned(i).reduce((s, sq) => s + level[sq], 0);
        if (levels) pay(i, levels * fx.v, null);
        return false;
      }
      case "pass":
        p.pass++;
        return false;
      case "jail":
        toJail(i);
        return false;
      case "back":
        p.pos = (p.pos - fx.v + SIZE) % SIZE;
        return land(i);
      case "goto":
        forward(i, (fx.sq - p.pos + SIZE) % SIZE);
        return land(i);
      case "station": {
        let steps = 1;
        while (BOARD[(p.pos + steps) % SIZE].kind !== "station") steps++;
        forward(i, steps);
        return land(i);
      }
    }
  }

  /** Apply the square the player stands on. True when the player now has a choice to make. */
  function land(i: number): boolean {
    const p = ps[i];
    const sq = p.pos;
    const s = BOARD[sq];
    if (s.kind === "gojail") toJail(i);
    else if (s.kind === "card") return draw(i, s.deck);
    else if (s.kind === "land" || s.kind === "station") {
      const o = owner[sq];
      if (o < 0) {
        if (p.cash < s.price) note(`${p.name} tới ${s.name} nhưng không đủ tiền mua.`);
        else return ask("buy", sq, s.price);
      } else if (o === i) {
        if (s.kind === "land" && level[sq] < MAX_LEVEL && p.cash >= buildCost(s.price)) return ask("build", sq, buildCost(s.price));
      } else {
        const rent = rentOf(sq);
        note(`${p.name} tới ${s.name}, trả ${ps[o].name} ${money(rent)} tiền thuê.`);
        pay(i, rent, o);
        // Hotels and stations are safe; any other land can be bought off its owner, who has no say.
        const cost = buybackCost(s.price, level[sq]);
        if (!p.out && s.kind === "land" && level[sq] < MAX_LEVEL && p.cash >= cost) return ask("buyback", sq, cost);
      }
    }
    return false;
  }

  function ask(what: "buy" | "build" | "buyback", sq: number, cost: number): true {
    phase = what;
    offer = { sq, cost };
    arm();
    return true;
  }

  function finish() {
    const by = ps.map((_, i) => i).filter((i) => !ps[i].out).sort((a, b) => worth(b) - worth(a));
    const all = [...by, ...[...outOrder].reverse()];
    const notes = Object.fromEntries(all.map((i) => [order[i], ps[i].out ? "phá sản" : money(worth(i))]));
    result = rankPoints(all.map((i) => order[i]), notes);
    offer = null;
    clock.clear();
    host.finish(result);
  }

  /** The player in turn is done with this roll. */
  function settle() {
    offer = null;
    phase = "roll";
    if (alive() <= 1) return finish();
    do {
      if (++turn === n) {
        turn = 0;
        round++;
      }
    } while (ps[turn].out);
    if (round > rounds) {
      round = rounds;
      note("Hết số vòng chơi.");
      return finish();
    }
    arm();
  }

  function roll(i: number) {
    const p = ps[i];
    const v = 1 + Math.floor(host.rng() * 6);
    dice = { by: p.id, v, n: ++rolls };
    card = null;
    if (p.jail) {
      if (v === 6) {
        p.jail = 0;
        note(`${p.name} đổ được 6 và ra tù.`);
      } else if (p.jail >= 3) {
        note(`${p.name} hết ba lần đổ, nộp ${money(JAIL_FINE)} để ra tù.`);
        pay(i, JAIL_FINE, null);
        if (p.out) return settle();
        p.jail = 0;
      } else {
        p.jail++;
        note(`${p.name} không đổ được 6, ở lại trong tù.`);
        return settle();
      }
    }
    forward(i, v);
    if (!land(i)) settle();
  }

  function leaveJail(i: number, withCard: boolean) {
    const p = ps[i];
    if (!p.jail) return;
    if (withCard) {
      if (!p.pass) throw new Error("Bạn không có thẻ bảo lãnh.");
      p.pass--;
      note(`${p.name} dùng thẻ bảo lãnh để ra tù.`);
    } else {
      if (p.cash < JAIL_FINE) throw new Error("Bạn không đủ tiền nộp phạt.");
      p.cash -= JAIL_FINE;
      note(`${p.name} nộp ${money(JAIL_FINE)} để ra tù.`);
    }
    p.jail = 0;
  }

  function decide(i: number, yes: boolean) {
    const p = ps[i];
    const { sq, cost } = offer!;
    if (yes) {
      if (p.cash < cost) throw new Error("Bạn không đủ tiền.");
      p.cash -= cost;
      if (phase === "buy") {
        owner[sq] = i;
        note(`${p.name} mua ${BOARD[sq].name} giá ${money(cost)}.`);
      } else if (phase === "buyback") {
        const from = owner[sq];
        ps[from].cash += cost;
        owner[sq] = i;
        note(`${p.name} mua lại ${BOARD[sq].name} của ${ps[from].name} giá ${money(cost)}.`);
      } else {
        level[sq]++;
        note(`${p.name} xây ${BOARD[sq].name} lên ${LEVEL_NAMES[level[sq]]}.`);
      }
    }
    settle();
  }

  function arm() {
    if (result) return clock.clear();
    const who = turn;
    clock.set(host.online(order[who]) ? TURN_MS : AWAY_MS, () => {
      if (phase === "roll") roll(who);
      else decide(who, false);
      host.update();
    });
  }

  arm();

  return {
    view(): TyPhuView {
      return {
        order,
        players: ps.map((p, i) => ({ id: p.id, cash: p.cash, pos: p.pos, jail: p.jail, pass: p.pass, out: p.out, worth: worth(i) })),
        owner,
        level,
        turn: order[turn],
        phase,
        offer,
        round,
        rounds,
        dice,
        card,
        log,
        left: clock.left(),
        result,
      };
    },
    act(pid, a) {
      const i = order.indexOf(pid);
      if (result || i < 0) return;
      if (i !== turn) throw new Error("Chưa tới lượt bạn.");
      if (phase === "roll") {
        if (a?.k === "roll") roll(i);
        else if (a?.k === "pay" || a?.k === "pass") leaveJail(i, a.k === "pass");
        else return;
      } else if (a?.k === "yes" || a?.k === "no") decide(i, a.k === "yes");
      else return;
      host.update();
    },
    presence() {
      if (!result && !host.online(order[turn]) && clock.left() > AWAY_MS) arm();
    },
    dispose: () => clock.clear(),
  };
};

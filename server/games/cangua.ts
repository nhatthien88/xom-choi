import type { CaNguaMove, CaNguaTarget, CaNguaView } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, rankPoints, TURN_MS } from "./types.ts";

// A horse's position counts steps from its own start: -1 in the stable,
// 0..50 on the shared ring, 51..55 in its home lane, 56 home.
export const RING = 52;
export const HOME = 56;
const SEATING: Record<number, number[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export const ringCell = (color: number, pos: number) => (color * 13 + pos) % RING;

export function legalMoves(horses: number[][], colors: number[], me: number, die: number): number[] {
  const mine = horses[me];
  return mine.flatMap((p, h) => {
    if (p === HOME) return [];
    const to = p < 0 ? (die === 1 || die === 6 ? 0 : -1) : p + die;
    if (to < 0 || to > HOME) return [];
    if (to !== HOME && mine.includes(to)) return [];
    return [h];
  });
}

export function legalTargets(horses: number[][], colors: number[], me: number, die: number): Record<number, CaNguaTarget> {
  const out: Record<number, CaNguaTarget> = {};
  for (const h of legalMoves(horses, colors, me, die)) {
    const p = horses[me][h];
    const to = p < 0 ? 0 : p + die;
    let kick = false;
    if (to <= 50) {
      const cell = ringCell(colors[me], to);
      kick = horses.some(
        (hs, i) => i !== me && hs.some((q) => q >= 0 && q <= 50 && ringCell(colors[i], q) === cell),
      );
    }
    out[h] = kick ? { to, kick: true } : { to };
  }
  return out;
}

/** Move the horse and send home any enemy horse it lands on. Returns the seats that were kicked. */
export function moveHorse(horses: number[][], colors: number[], me: number, h: number, die: number): number[] {
  const p = horses[me][h];
  const to = p < 0 ? 0 : p + die;
  horses[me][h] = to;
  const kicked: number[] = [];
  if (to <= 50) {
    const cell = ringCell(colors[me], to);
    horses.forEach((hs, i) => {
      if (i === me) return;
      hs.forEach((q, k) => {
        if (q >= 0 && q <= 50 && ringCell(colors[i], q) === cell) {
          hs[k] = -1;
          kicked.push(i);
        }
      });
    });
  }
  return kicked;
}

export const createCaNgua: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const colors = SEATING[n];
  const horses = order.map(() => [-1, -1, -1, -1]);
  let turn = 0;
  let phase: "roll" | "move" = "roll";
  let die: number | null = null;
  let legal: number[] = [];
  let targets: Record<number, CaNguaTarget> = {};
  let lastRoll: CaNguaView["lastRoll"] = null;
  let lastMove: CaNguaMove | null = null;
  let rolls = 0;
  let moves = 0;
  let result: ReturnType<typeof rankPoints> | undefined;
  const clock = new Countdown();

  const arm = () => {
    if (result) return clock.clear();
    const who = turn;
    clock.set(host.online(order[who]) ? TURN_MS : AWAY_MS, () => {
      if (phase === "roll") roll(who);
      else move(who, legal[Math.floor(host.rng() * legal.length)]);
      host.update();
    });
  };

  const next = (again: boolean) => {
    if (!again) turn = (turn + 1) % n;
    phase = "roll";
    die = null;
    legal = [];
    targets = {};
    arm();
  };

  function roll(i: number) {
    const d = 1 + Math.floor(host.rng() * 6);
    lastRoll = { by: order[i], die: d, n: ++rolls };
    legal = legalMoves(horses, colors, i, d);
    if (legal.length === 0) return next(d === 6);
    targets = legalTargets(horses, colors, i, d);
    die = d;
    phase = "move";
    arm();
  }

  function move(i: number, h: number) {
    if (!legal.includes(h)) throw new Error("Con ngựa này không đi được.");
    const d = die!;
    const from = horses[i][h];
    const to = from < 0 ? 0 : from + d;
    const kicked: { seat: number; h: number }[] = [];
    if (to <= 50) {
      const cell = ringCell(colors[i], to);
      horses.forEach((hs, seat) => {
        if (seat === i) return;
        hs.forEach((q, k) => {
          if (q >= 0 && q <= 50 && ringCell(colors[seat], q) === cell) kicked.push({ seat, h: k });
        });
      });
    }
    for (const k of new Set(moveHorse(horses, colors, i, h, d))) host.say(`${seats[i].name} đá ngựa của ${seats[k].name} về chuồng!`);
    const won = horses[i].every((p) => p === HOME);
    lastMove = { n: ++moves, seat: i, h, from, to, kicked, extraTurn: d === 6 && !won };
    if (won) {
      const progress = (k: number) => horses[k].reduce((s, p) => s + p + 1, 0);
      const by = order.map((_, k) => k).sort((a, b) => progress(b) - progress(a));
      result = rankPoints(by.map((k) => order[k]));
      clock.clear();
      host.say(`${seats[i].name} đã đưa cả bốn ngựa về đích!`, "good");
      host.finish(result);
      return;
    }
    next(d === 6);
  }

  arm();

  return {
    view(): CaNguaView {
      return { order, colors, horses, turn: order[turn], phase, die, lastRoll, legal, targets, lastMove, left: clock.left(), result };
    },
    act(pid, a) {
      const i = order.indexOf(pid);
      if (result || i < 0) return;
      if (i !== turn) throw new Error("Chưa tới lượt bạn.");
      if (a?.k === "roll" && phase === "roll") roll(i);
      else if (a?.k === "move" && phase === "move") move(i, a.h);
      else return;
      host.update();
    },
    presence() {
      if (!result && !host.online(order[turn]) && clock.left() > AWAY_MS) arm();
    },
    dispose: () => clock.clear(),
  };
};

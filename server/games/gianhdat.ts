import type { GianhDatView } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, rankPoints, shuffle, TURN_MS } from "./types.ts";

const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const EMPTY = -1;
const ROCK = -2;
const key = (q: number, r: number) => `${q},${r}`;

export type Board = Map<string, number>;

export function makeBoard(radius: number): Board {
  const b: Board = new Map();
  for (let q = -radius; q <= radius; q++)
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) b.set(key(q, r), EMPTY);
  return b;
}

/**
 * Put `who` on an empty cell. Each enemy cell next to it that now touches at
 * least two of `who`'s cells, and more of them than cells of its own colour,
 * changes sides.
 */
export function place(b: Board, q: number, r: number, who: number): [number, number][] {
  b.set(key(q, r), who);
  const flips: [number, number][] = [];
  for (const [dq, dr] of DIRS) {
    const [nq, nr] = [q + dq, r + dr];
    const owner = b.get(key(nq, nr));
    if (owner === undefined || owner < 0 || owner === who) continue;
    let mine = 0;
    let theirs = 0;
    for (const [eq, er] of DIRS) {
      const o = b.get(key(nq + eq, nr + er));
      if (o === who) mine++;
      else if (o === owner) theirs++;
    }
    if (mine >= 2 && mine > theirs) flips.push([nq, nr]);
  }
  for (const [fq, fr] of flips) b.set(key(fq, fr), who);
  return flips;
}

export const createGianhDat: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const radius = n <= 3 ? 4 : 5;
  const board = makeBoard(radius);
  const keys = shuffle([...board.keys()], host.rng);
  for (const k of keys.slice(0, n <= 3 ? 5 : 7)) board.set(k, ROCK);
  let turn = 0;
  let last: [number, number] | null = null;
  let flipped: [number, number][] = [];
  let result: ReturnType<typeof rankPoints> | undefined;
  const clock = new Countdown();

  const empties = () => [...board].filter(([, o]) => o === EMPTY).map(([k]) => k.split(",").map(Number) as [number, number]);
  const counts = () => order.map((_, i) => [...board.values()].filter((o) => o === i).length);

  const arm = () => {
    if (result) return clock.clear();
    const who = turn;
    clock.set(host.online(order[who]) ? TURN_MS : AWAY_MS, () => {
      const e = empties();
      const [q, r] = e[Math.floor(host.rng() * e.length)];
      move(who, q, r);
      host.update();
    });
  };

  function move(i: number, q: number, r: number) {
    if (board.get(key(q, r)) !== EMPTY) throw new Error("Ô này không đặt được.");
    flipped = place(board, q, r, i);
    last = [q, r];
    if (empties().length === 0) {
      const c = counts();
      const by = order.map((_, k) => k).sort((a, b) => c[b] - c[a]);
      result = rankPoints(by.map((k) => order[k]), Object.fromEntries(order.map((id, k) => [id, `${c[k]} ô`])));
      clock.clear();
      host.finish(result);
      return;
    }
    turn = (turn + 1) % n;
    arm();
  }

  arm();

  return {
    view(): GianhDatView {
      return {
        order,
        radius,
        cells: [...board].map(([k, o]) => [...k.split(",").map(Number), o] as [number, number, number]),
        turn: order[turn],
        last,
        flipped,
        counts: counts(),
        left: clock.left(),
        result,
      };
    },
    act(pid, a) {
      const i = order.indexOf(pid);
      if (result || i < 0) return;
      if (i !== turn) throw new Error("Chưa tới lượt bạn.");
      if (a?.k !== "place" || !Number.isInteger(a.q) || !Number.isInteger(a.r)) return;
      move(i, a.q, a.r);
      host.update();
    },
    presence() {
      if (!result && !host.online(order[turn]) && clock.left() > AWAY_MS) arm();
    },
    dispose: () => clock.clear(),
  };
};

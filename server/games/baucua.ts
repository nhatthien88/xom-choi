import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory } from "./types.ts";

export const FACES = ["Bầu", "Cua", "Tôm", "Cá", "Gà", "Nai"];
export const ROUNDS = 8;
export const START_XU = 100;
/** Handed to a player who starts a round with nothing left. */
export const AID_XU = 10;
export const BET_MS = 20_000;
export const SHAKE_MS = 2_000;
export const SHOW_MS = 6_000;

/** What one player sees of a running Bầu cua game. Bets lie open on the mat, so everyone sees the same. */
export interface BauCuaView {
  order: string[];
  round: number;
  rounds: number;
  phase: "bet" | "shake" | "show" | "over";
  xu: Record<string, number>;
  /** Per player, the stake on each face (index into FACES). */
  bets: Record<string, number[]>;
  /** Players who locked their bets this round. */
  done: string[];
  /** The three faces rolled this round, known from "show" on. */
  dice: number[] | null;
  /** What each player won or lost on this roll. */
  delta: Record<string, number> | null;
  left: number;
  total: number;
  result?: Ranked[];
}

/** Net win of one player's stakes: a face that shows k times pays k times the stake, a face that does not show loses it. */
export function payout(bets: number[], dice: number[]): number {
  let net = 0;
  bets.forEach((stake, face) => {
    const k = dice.filter((d) => d === face).length;
    net += k ? stake * k : -stake;
  });
  return net;
}

export const createBauCua: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const name = (id: string) => seats.find((s) => s.id === id)!.name;
  const xu: Record<string, number> = Object.fromEntries(order.map((id) => [id, START_XU]));
  let bets: Record<string, number[]> = {};
  let done = new Set<string>();
  let round = 0;
  let phase: BauCuaView["phase"] = "bet";
  let dice: number[] | null = null;
  let delta: Record<string, number> | null = null;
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
  /** Someone present is still deciding. */
  const waiting = () => order.some((id) => host.online(id) && !done.has(id));

  function startRound() {
    round++;
    phase = "bet";
    bets = Object.fromEntries(order.map((id) => [id, [0, 0, 0, 0, 0, 0]]));
    done = new Set();
    dice = null;
    delta = null;
    for (const id of order) {
      if (xu[id] > 0) continue;
      xu[id] = AID_XU;
      host.say(`${name(id)} hết xu, được cả xóm góp cho ${AID_XU} xu.`);
    }
    after(waiting() ? BET_MS : AWAY_MS, shake);
  }

  function shake() {
    phase = "shake";
    after(SHAKE_MS, show);
  }

  function show() {
    const rolled = [0, 1, 2].map(() => Math.floor(host.rng() * 6));
    dice = rolled;
    delta = Object.fromEntries(order.map((id) => [id, payout(bets[id], rolled)]));
    for (const id of order) xu[id] += delta[id];
    phase = "show";
    host.say(`Vòng ${round}: ${rolled.map((f) => FACES[f]).join(", ")}.`);
    after(SHOW_MS, () => (round >= ROUNDS ? finish() : startRound()));
  }

  function finish() {
    phase = "over";
    const by = [...order].sort((a, b) => xu[b] - xu[a]);
    // Equal coins share a rank: a point for every player with fewer coins.
    result = by.map((id) => ({ id, points: by.filter((o) => xu[o] < xu[id]).length, note: `${xu[id]} xu` }));
    clock.clear();
    const top = by.filter((id) => xu[id] === xu[by[0]]).map(name);
    host.say(top.length > 1 ? `${top.join(", ")} hòa nhau ở vị trí dẫn đầu!` : `${top[0]} thắng ván này!`, "good");
    host.finish(result, { quiet: true });
  }

  startRound();

  return {
    view(): BauCuaView {
      return { order, round, rounds: ROUNDS, phase, xu, bets, done: [...done], dice, delta, left: clock.left(), total, result };
    },
    act(pid, a) {
      if (result || !order.includes(pid)) return;
      if (a?.k !== "bet" && a?.k !== "clear" && a?.k !== "done") return;
      if (phase !== "bet") throw new Error("Đã hết giờ đặt cược.");
      if (done.has(pid)) throw new Error("Bạn đã chốt cược rồi.");
      const mine = bets[pid];
      if (a.k === "bet") {
        if (!Number.isInteger(a.f) || a.f < 0 || a.f > 5 || !Number.isInteger(a.n) || a.n <= 0) return;
        if (mine.reduce((s, b) => s + b, 0) + a.n > xu[pid]) throw new Error("Bạn không đủ xu.");
        mine[a.f] += a.n;
      } else if (a.k === "clear") {
        mine.fill(0);
      } else {
        done.add(pid);
        if (!waiting()) shake();
      }
      host.update();
    },
    presence() {
      if (phase === "bet" && !waiting() && clock.left() > AWAY_MS) {
        after(AWAY_MS, shake);
        host.update();
      }
    },
    dispose: () => clock.clear(),
  };
};

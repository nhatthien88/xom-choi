import type { Ranked } from "../../shared/protocol.ts";
import { PLACES } from "./gian-places.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";

export const MINUTES = [5, 6, 7, 8] as const;
export const ACCUSE_MS = 30_000;
export const FINAL_MS = 45_000;
export const SETUP_MS = 120_000;
/** Spies win: +2 each, +4 for the spy who names the place. Players win: +1 each, +2 for whoever called the vote that caught the spy. */
export const POINTS = { spy: 2, spyGuess: 4, town: 1, accuser: 2 } as const;

export interface Ask {
  from: string;
  to: string;
}

export type GianEnd =
  | { k: "caught"; by: string | null; who: string }
  | { k: "wrong"; by: string | null; who: string }
  | { k: "guess"; spy: string; place: number; right: boolean }
  | { k: "time" };

/** What one player sees of a running Gián điệp round. */
export interface GianView {
  phase: "setup" | "play" | "accuse" | "final" | "over";
  order: string[];
  /** Host settings. */
  minutes: number;
  spies: number;
  /** Every place name, for everyone to look at and for spies to guess from. */
  places: string[];
  /** Only for players who are not spies (and everyone once the round is over). */
  place?: number;
  /** This player's own card: a role at the place, or `spy`. Undefined for watchers. */
  me?: { spy: true } | { spy: false; role: string };
  /** Who is asking whom right now; `to` is null while the asker is choosing. */
  ask: { from: string; to: string | null };
  asks: Ask[];
  /** Players who already used their one accusation this round. */
  accused: string[];
  /** Accusation vote in progress. */
  vote?: { by: string; who: string; yes: string[]; no: string[] };
  /** Final vote once time runs out: voter to suspect. */
  final?: Record<string, string>;
  /** Discussion time left while a vote pauses the clock. */
  paused?: number;
  left: number;
  end?: GianEnd;
  /** Only once the round is over. */
  spyIds?: string[];
  roles?: Record<string, string>;
  winner?: "spy" | "town";
  result?: Ranked[];
}

export function spyCount(n: number, want: number): number {
  return n >= 7 && want >= 2 ? 2 : 1;
}

/** An accusation passes with more than half of everyone but the suspect voting yes. */
export function passes(yes: number, voters: number): boolean {
  return yes * 2 > voters;
}

export const createGian: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const name = (id: string) => seats.find((s) => s.id === id)?.name ?? "Người chơi";
  const clock = new Countdown();
  let phase: GianView["phase"] = "setup";
  let minutes = 6;
  let wantSpies = 1;
  let place = 0;
  const spies = new Set<string>();
  const roles = new Map<string, string>();
  let ask: { from: string; to: string | null } = { from: order[0], to: null };
  const asks: Ask[] = [];
  const accused = new Set<string>();
  let vote: { by: string; who: string; yes: Set<string>; no: Set<string> } | undefined;
  let final: Record<string, string> = {};
  let paused = 0;
  let end: GianEnd | undefined;
  let winner: "spy" | "town" | undefined;
  let result: Ranked[] | undefined;

  const pick = <T,>(a: T[]) => a[Math.floor(host.rng() * a.length)];
  const isHost = (id: string) => (host.isHost ? host.isHost(id) : id === order[0]);

  function begin() {
    place = Math.floor(host.rng() * PLACES.length);
    const n = spyCount(order.length, wantSpies);
    const shuffled = shuffle([...order], host.rng);
    for (const id of shuffled.slice(0, n)) spies.add(id);
    const deck = shuffle([...PLACES[place].roles], host.rng);
    let i = 0;
    for (const id of order) if (!spies.has(id)) roles.set(id, deck[i++ % deck.length]);
    ask = { from: pick(order), to: null };
    phase = "play";
    host.say(`Ván mới bắt đầu: ${n} gián điệp, ${minutes} phút thảo luận. ${name(ask.from)} hỏi trước.`);
    clock.set(minutes * 60_000, onTime);
  }

  const onTime = () => {
    if (phase === "setup") begin();
    else if (phase === "play") startFinal();
    else if (phase === "accuse") endAccuse();
    else if (phase === "final") endFinal();
    host.update();
  };

  function startFinal() {
    phase = "final";
    final = {};
    host.say("Hết giờ thảo luận! Mỗi người chọn một người mình nghi là gián điệp.");
    clock.set(FINAL_MS, onTime);
    hurry();
  }

  function endFinal() {
    const tally = new Map<string, number>();
    for (const v of Object.values(final)) tally.set(v, (tally.get(v) ?? 0) + 1);
    const top = Math.max(0, ...tally.values());
    const leaders = [...tally].filter(([, c]) => c === top).map(([id]) => id);
    if (leaders.length === 1 && passes(top, order.length)) reveal(null, leaders[0]);
    else {
      host.say("Cả phòng không thống nhất được ai là gián điệp.");
      finish("spy", { k: "time" });
    }
  }

  function startAccuse(by: string, who: string) {
    accused.add(by);
    paused = clock.left();
    vote = { by, who, yes: new Set([by]), no: new Set() };
    phase = "accuse";
    host.say(`${name(by)} tố cáo ${name(who)} là gián điệp! Mọi người bỏ phiếu đồng ý hay không.`);
    clock.set(ACCUSE_MS, onTime);
    hurry();
  }

  function endAccuse() {
    const v = vote!;
    vote = undefined;
    if (passes(v.yes.size, order.length - 1)) return reveal(v.by, v.who);
    host.say(`Không đủ phiếu, ${name(v.who)} thoát nghi ngờ. Tiếp tục thảo luận.`);
    phase = "play";
    clock.set(Math.max(paused, 5_000), onTime);
    paused = 0;
  }

  function reveal(by: string | null, who: string) {
    if (spies.has(who)) {
      host.say(`Lật bài: ${name(who)} đúng là gián điệp! Địa điểm là ${PLACES[place].name}.`, "good");
      finish("town", { k: "caught", by, who });
    } else {
      host.say(`Lật bài: ${name(who)} không phải gián điệp. Gián điệp là ${[...spies].map(name).join(", ")}.`, "good");
      finish("spy", { k: "wrong", by, who });
    }
  }

  function finish(w: "spy" | "town", e: GianEnd) {
    winner = w;
    end = e;
    phase = "over";
    vote = undefined;
    clock.clear();
    const pts = (id: string) => {
      if (spies.has(id)) return w === "spy" ? (e.k === "guess" && e.spy === id ? POINTS.spyGuess : POINTS.spy) : 0;
      if (w !== "town") return 0;
      return e.k === "caught" && e.by === id ? POINTS.accuser : POINTS.town;
    };
    result = [...order]
      .sort((a, b) => pts(b) - pts(a))
      .map((id) => ({ id, points: pts(id), note: spies.has(id) ? "Gián điệp" : roles.get(id) }));
    if (w === "spy" && e.k !== "wrong") host.say(`Phe gián điệp thắng! Địa điểm là ${PLACES[place].name}.`, "good");
    else if (w === "town") host.say("Phe dân thường thắng!", "good");
    else host.say("Phe gián điệp thắng!", "good");
    host.finish(result, { quiet: true });
  }

  /** Voters still to vote who are online. */
  function waiting(): string[] {
    if (phase === "accuse" && vote) return order.filter((id) => id !== vote!.who && !vote!.yes.has(id) && !vote!.no.has(id));
    if (phase === "final") return order.filter((id) => final[id] === undefined);
    return [];
  }

  function hurry() {
    if (phase !== "accuse" && phase !== "final") return;
    const need = waiting();
    if (phase === "accuse" && vote) {
      // Settle as soon as the outcome is fixed.
      const voters = order.length - 1;
      if (passes(vote.yes.size, voters) || !passes(vote.yes.size + need.length, voters)) return endAccuse();
    }
    if (need.length === 0) return phase === "accuse" ? endAccuse() : endFinal();
    if (!need.some((id) => host.online(id)) && clock.left() > AWAY_MS) clock.set(AWAY_MS, onTime);
  }

  clock.set(SETUP_MS, onTime);

  return {
    view(pid): GianView {
      const seated = order.includes(pid);
      const over = phase === "over";
      const spy = spies.has(pid);
      const knowsPlace = over || (seated && phase !== "setup" && !spy);
      return {
        phase,
        order,
        minutes,
        spies: spyCount(order.length, wantSpies),
        places: PLACES.map((p) => p.name),
        place: knowsPlace ? place : undefined,
        me: seated && phase !== "setup" ? (spy ? { spy: true } : { spy: false, role: roles.get(pid)! }) : undefined,
        ask,
        asks: asks.slice(-12),
        accused: [...accused],
        vote: vote && { by: vote.by, who: vote.who, yes: [...vote.yes], no: [...vote.no] },
        final: phase === "final" ? final : undefined,
        paused: phase === "accuse" ? paused : undefined,
        left: clock.left(),
        end,
        spyIds: over ? [...spies] : undefined,
        roles: over ? Object.fromEntries(roles) : undefined,
        winner,
        result,
      };
    },
    act(pid, a) {
      if (!a || typeof a !== "object" || typeof a.k !== "string") throw new Error("Hành động không hợp lệ.");
      if (!order.includes(pid)) throw new Error("Bạn đang xem, ván sau mới chơi được.");
      if (phase === "over") return;
      switch (a.k) {
        case "set": {
          if (phase !== "setup") throw new Error("Ván đã bắt đầu.");
          if (!isHost(pid)) throw new Error("Chỉ chủ phòng mới chỉnh được.");
          if (a.minutes !== undefined) {
            if (!MINUTES.includes(a.minutes)) throw new Error("Thời gian không hợp lệ.");
            minutes = a.minutes;
          }
          if (a.spies !== undefined) {
            if (a.spies !== 1 && a.spies !== 2) throw new Error("Số gián điệp không hợp lệ.");
            if (a.spies === 2 && order.length < 7) throw new Error("Cần từ 7 người mới chơi 2 gián điệp.");
            wantSpies = a.spies;
          }
          break;
        }
        case "begin": {
          if (phase !== "setup") throw new Error("Ván đã bắt đầu.");
          if (!isHost(pid)) throw new Error("Chỉ chủ phòng mới bắt đầu được.");
          begin();
          break;
        }
        case "ask": {
          if (phase !== "play") throw new Error("Bây giờ chưa hỏi được.");
          const turn = ask.to ?? ask.from;
          // Whoever holds the turn has left: anyone may pick up the questioning.
          if (pid !== turn && host.online(turn)) throw new Error("Chưa tới lượt bạn hỏi.");
          if (!order.includes(a.id) || a.id === pid) throw new Error("Không hỏi người này được.");
          if (pid === turn && ask.to && a.id === ask.from && order.length > 2) throw new Error("Không được hỏi ngược lại người vừa hỏi bạn.");
          ask = { from: pid, to: a.id };
          asks.push({ from: pid, to: a.id });
          if (asks.length > 50) asks.shift();
          break;
        }
        case "accuse": {
          if (phase !== "play") throw new Error("Bây giờ chưa tố cáo được.");
          if (accused.has(pid)) throw new Error("Mỗi ván bạn chỉ được tố cáo một lần.");
          if (!order.includes(a.id) || a.id === pid) throw new Error("Không tố cáo người này được.");
          startAccuse(pid, a.id);
          break;
        }
        case "vote": {
          if (phase === "accuse" && vote) {
            if (pid === vote.who) throw new Error("Bạn đang bị tố cáo nên không bỏ phiếu.");
            if (typeof a.yes !== "boolean") throw new Error("Phiếu không hợp lệ.");
            if (pid === vote.by) return;
            vote.yes.delete(pid);
            vote.no.delete(pid);
            (a.yes ? vote.yes : vote.no).add(pid);
            hurry();
          } else if (phase === "final") {
            if (!order.includes(a.id) || a.id === pid) throw new Error("Không chọn người này được.");
            final[pid] = a.id;
            hurry();
          } else throw new Error("Không có cuộc bỏ phiếu nào.");
          break;
        }
        case "guess": {
          if (phase === "setup") throw new Error("Ván chưa bắt đầu.");
          if (!spies.has(pid)) throw new Error("Chỉ gián điệp mới đoán địa điểm.");
          if (!Number.isInteger(a.place) || a.place < 0 || a.place >= PLACES.length) throw new Error("Địa điểm không hợp lệ.");
          const right = a.place === place;
          host.say(`${name(pid)} lộ diện là gián điệp và đoán địa điểm là ${PLACES[a.place].name}… ${right ? "ĐÚNG!" : "SAI!"}`, "good");
          finish(right ? "spy" : "town", { k: "guess", spy: pid, place: a.place, right });
          break;
        }
        default:
          throw new Error("Hành động không hợp lệ.");
      }
      host.update();
    },
    chat(pid) {
      if (phase !== "setup" && phase !== "over" && !order.includes(pid)) throw new Error("Ván đang chạy, khán giả chỉ được xem.");
      return "pass";
    },
    presence() {
      const before = phase;
      hurry();
      if (phase !== before) host.update();
    },
    dispose: () => clock.clear(),
  };
};

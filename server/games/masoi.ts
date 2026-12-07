import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";

export type Role = "wolf" | "seer" | "guard" | "villager";
export type Team = "wolf" | "village";

export const ROLE_NAME: Record<Role, string> = { wolf: "Sói", seer: "Tiên tri", guard: "Bảo vệ", villager: "Dân làng" };

export type LogEntry =
  | { k: "night"; day: number; dead: string | null }
  /** `votes` maps each voter to the player they chose, or "" for hanging nobody. */
  | { k: "vote"; day: number; dead: string | null; votes: Record<string, string> };

/** What one player sees of a running Ma sói game. */
export interface MaSoiView {
  phase: "night" | "day" | "vote" | "over";
  day: number;
  order: string[];
  alive: string[];
  /** How many of each role were dealt. */
  deal: Record<Role, number>;
  /** Only the roles this player may know: their own, fellow wolves, the dead, and everyone once the game is over. */
  roles: Record<string, Role>;
  /** This player's night choice, when they have one to make. */
  night?: {
    targets: string[];
    pick: string | null;
    /** For wolves: what each wolf has chosen so far. */
    pack?: Record<string, string | null>;
  };
  /** For the seer: everyone checked so far. */
  checks?: { id: string; wolf: boolean }[];
  /** For the guard: who was protected last night and so can't be chosen again. */
  lastGuard?: string | null;
  /** Day: who has asked to vote now. */
  ready: string[];
  /** Vote: voter to chosen player, or "" for hanging nobody. */
  votes: Record<string, string>;
  log: LogEntry[];
  left: number;
  winner?: Team;
  result?: Ranked[];
}

export const NIGHT_MS = 30_000;
export const NIGHT_MIN_MS = 6_000;
export const DAY_MS = 120_000;
export const VOTE_MS = 30_000;
const WIN_POINTS = 2;

export function rolesFor(n: number): Role[] {
  const wolves = n >= 7 ? 2 : 1;
  return [...Array<Role>(wolves).fill("wolf"), "seer", "guard", ...Array<Role>(Math.max(0, n - wolves - 2)).fill("villager")];
}

/** The village wins when no wolf is left; the wolves win once they are at least half of the living. */
export function winnerOf(alive: Role[]): Team | null {
  const wolves = alive.filter((r) => r === "wolf").length;
  if (wolves === 0) return "village";
  return wolves * 2 >= alive.length ? "wolf" : null;
}

/** Everyone with the most votes. */
export function leaders(votes: string[]): string[] {
  const n = new Map<string, number>();
  for (const v of votes) n.set(v, (n.get(v) ?? 0) + 1);
  const top = Math.max(0, ...n.values());
  return [...n].filter(([, c]) => c === top).map(([id]) => id);
}

/** The player to hang: the single one with the most votes, unless "nobody" ("") got as many. */
export function hanged(votes: string[]): string | null {
  const top = leaders(votes);
  return top.length === 1 && top[0] !== "" ? top[0] : null;
}

export const createMaSoi: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const name = (id: string) => seats.find((s) => s.id === id)!.name;
  const dealt = shuffle(rolesFor(order.length), host.rng);
  const role = new Map(order.map((id, i) => [id, dealt[i]]));
  const deal = { wolf: 0, seer: 0, guard: 0, villager: 0 } satisfies Record<Role, number>;
  for (const r of dealt) deal[r]++;
  const alive = new Set(order);
  const clock = new Countdown();
  const log: LogEntry[] = [];
  const checks: { id: string; wolf: boolean }[] = [];
  let phase: MaSoiView["phase"] = "night";
  let day = 0;
  let started = 0;
  let picks: Record<string, string> = {};
  let lastGuard: string | null = null;
  let ready = new Set<string>();
  let votes: Record<string, string> = {};
  let winner: Team | undefined;
  let result: Ranked[] | undefined;

  const living = () => order.filter((id) => alive.has(id));
  const pick = <T,>(a: T[]) => a[Math.floor(host.rng() * a.length)];

  function targets(id: string): string[] {
    if (phase !== "night" || !alive.has(id)) return [];
    switch (role.get(id)) {
      case "wolf":
        return living().filter((x) => role.get(x) !== "wolf");
      case "seer":
        return living().filter((x) => x !== id && !checks.some((c) => c.id === x));
      case "guard":
        return living().filter((x) => x !== lastGuard);
      default:
        return [];
    }
  }

  /** Living players the current phase is still waiting for. */
  function waiting(): string[] {
    if (phase === "night") return living().filter((id) => !picks[id] && targets(id).length > 0);
    if (phase === "day") return living().filter((id) => !ready.has(id));
    if (phase === "vote") return living().filter((id) => votes[id] === undefined);
    return [];
  }

  const onTime = () => {
    advance();
    host.update();
  };

  /** Move on early once nobody who is online still has something to do. */
  function hurry() {
    if (phase === "over") return;
    const need = waiting();
    if (need.some((id) => host.online(id))) return;
    let wait = need.length ? AWAY_MS : 0;
    // A night never ends at once, and waits the same whether or not someone away still has to choose,
    // so its length says little about which roles are still alive.
    if (phase === "night") wait = Math.max(AWAY_MS, NIGHT_MIN_MS - (Date.now() - started));
    if (wait === 0) advance();
    else if (clock.left() > wait) clock.set(wait, onTime);
  }

  function advance() {
    if (phase === "night") endNight();
    else if (phase === "day") startVote();
    else if (phase === "vote") endVote();
  }

  function startNight() {
    phase = "night";
    day++;
    picks = {};
    started = Date.now();
    host.say(`Đêm ${day} buông xuống. Cả làng đi ngủ.`);
    clock.set(NIGHT_MS, onTime);
    hurry();
  }

  function check(id: string) {
    checks.push({ id, wolf: role.get(id) === "wolf" });
  }

  function endNight() {
    // The server plays for anyone who did not choose in time.
    for (const id of waiting()) {
      picks[id] = pick(targets(id));
      if (role.get(id) === "seer") check(picks[id]);
    }
    const by = (r: Role) => living().filter((id) => role.get(id) === r);
    const bites = by("wolf").map((id) => picks[id]).filter(Boolean);
    const victim = bites.length ? pick(leaders(bites)) : null;
    const guard = by("guard")[0];
    lastGuard = guard ? (picks[guard] ?? null) : null;
    const dead = victim && victim !== lastGuard ? victim : null;
    if (dead) alive.delete(dead);
    log.push({ k: "night", day, dead });
    host.say(dead ? `Trời sáng. Đêm qua ${name(dead)} bị sói cắn. ${name(dead)} là ${ROLE_NAME[role.get(dead)!]}.` : "Trời sáng. Đêm qua không ai chết.");
    if (over()) return;
    phase = "day";
    ready = new Set();
    host.say("Cả làng tranh luận trong khung chat rồi bỏ phiếu.");
    clock.set(DAY_MS, onTime);
    hurry();
  }

  function startVote() {
    phase = "vote";
    votes = {};
    host.say("Hết giờ tranh luận. Mời cả làng bỏ phiếu.");
    clock.set(VOTE_MS, onTime);
    hurry();
  }

  function endVote() {
    const dead = hanged(Object.values(votes));
    if (dead) alive.delete(dead);
    log.push({ k: "vote", day, dead, votes });
    host.say(dead ? `Cả làng treo cổ ${name(dead)}. ${name(dead)} là ${ROLE_NAME[role.get(dead)!]}.` : "Cả làng không treo cổ ai.");
    if (!over()) startNight();
  }

  function over(): boolean {
    const w = winnerOf(living().map((id) => role.get(id)!));
    if (!w) return false;
    winner = w;
    phase = "over";
    clock.clear();
    const won = (id: string) => (role.get(id) === "wolf") === (w === "wolf");
    const rank = (id: string) => (won(id) ? 0 : 2) + (alive.has(id) ? 0 : 1);
    result = [...order]
      .sort((a, b) => rank(a) - rank(b))
      .map((id) => ({ id, points: won(id) ? WIN_POINTS : 0, note: ROLE_NAME[role.get(id)!] }));
    host.say(w === "wolf" ? "Phe Sói thắng! Sói đã áp đảo dân làng." : "Phe Dân làng thắng! Không còn con sói nào.", "good");
    host.finish(result, { quiet: true });
    return true;
  }

  startNight();

  return {
    view(pid): MaSoiView {
      const mine = role.get(pid);
      const knows = (id: string) => phase === "over" || !alive.has(id) || id === pid || (mine === "wolf" && role.get(id) === "wolf");
      const t = targets(pid);
      const pack = mine === "wolf" ? Object.fromEntries(living().filter((id) => role.get(id) === "wolf").map((id) => [id, picks[id] ?? null])) : undefined;
      return {
        phase,
        day,
        order,
        alive: living(),
        deal,
        roles: Object.fromEntries(order.filter(knows).map((id) => [id, role.get(id)!])),
        night: phase === "night" && alive.has(pid) && (t.length || picks[pid]) ? { targets: t, pick: picks[pid] ?? null, pack } : undefined,
        checks: mine === "seer" ? checks : undefined,
        lastGuard: mine === "guard" ? lastGuard : undefined,
        ready: phase === "day" ? [...ready] : [],
        votes: phase === "vote" ? votes : {},
        log,
        left: clock.left(),
        winner,
        result,
      };
    },
    act(pid, a) {
      if (phase === "over" || !role.has(pid)) return;
      if (!alive.has(pid)) throw new Error("Bạn đã bị loại, chỉ còn được xem.");
      if (a?.k === "pick" && phase === "night") {
        const mine = role.get(pid)!;
        if (mine === "villager") return;
        if (mine === "seer" && picks[pid]) throw new Error("Đêm nay bạn đã soi rồi.");
        if (!targets(pid).includes(a.id)) throw new Error("Không chọn được người này.");
        picks[pid] = a.id;
        if (mine === "seer") check(a.id);
      } else if (a?.k === "ready" && phase === "day") {
        ready.add(pid);
      } else if (a?.k === "vote" && phase === "vote") {
        if (a.id !== "" && (!alive.has(a.id) || a.id === pid)) throw new Error("Không bỏ phiếu cho người này được.");
        votes[pid] = a.id;
      } else return;
      const before = phase;
      const end = clock.left();
      hurry();
      // A choice in the night goes only to whoever made it (and the pack), so nobody can count them.
      if (before === "night" && phase === "night" && host.updateFor) {
        // Once every choice is in, everyone who chooses learns the night got shorter.
        const shorter = clock.left() < end - 100;
        host.updateFor(
          shorter
            ? living().filter((id) => role.get(id) !== "villager")
            : role.get(pid) === "wolf"
              ? living().filter((id) => role.get(id) === "wolf")
              : [pid],
        );
      } else host.update();
    },
    chat(pid) {
      if (!role.has(pid)) throw new Error("Ván đang chạy, khán giả chỉ được xem.");
      if (!alive.has(pid)) throw new Error("Bạn đã bị loại nên không được nói cho tới hết ván.");
      if (phase === "night") throw new Error("Đêm rồi, cả làng đang ngủ. Trời sáng mới được nói.");
      return "pass";
    },
    presence() {
      const before = phase;
      const end = clock.left();
      hurry();
      if (phase !== before) host.update();
      else if (phase === "night" && clock.left() < end - 100) host.updateFor?.(living().filter((id) => role.get(id) !== "villager"));
    },
    dispose: () => clock.clear(),
  };
};

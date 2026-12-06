import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";

export const SPECIES = ["meo", "tho", "khunglong"] as const;
export type Species = (typeof SPECIES)[number];
export const SPECIES_NAME: Record<Species, string> = { meo: "mèo", tho: "thỏ", khunglong: "khủng long" };
export const DEFAULT_NAME: Record<Species, string> = { meo: "Miu", tho: "Bông", khunglong: "Bí Ngô" };

export const ACTIONS = ["feed", "bath", "play", "sleep", "pet"] as const;
export type Action = (typeof ACTIONS)[number];
export const FOODS = ["ca", "carot", "banh"] as const;
export type Food = (typeof FOODS)[number];
export const FOOD_NAME: Record<Food, string> = { ca: "cá", carot: "cà rốt", banh: "bánh ngọt" };
export const STATS = ["no", "sach", "vui", "khoe"] as const;
export type Stat = (typeof STATS)[number];
export type Stats = Record<Stat, number>;
export interface Pick {
  a: Action;
  food?: Food;
}
export type EventId = "mua" | "om" | "nang" | "sinhnhat";
export type Tag = "hieube" | "chiaviec" | "langphi";
export type EndingId = "hanhphuc" | "ngoan" | "mummim" | "canthuong" | "hangxom";

export const DAYS = 6;
export const SLOTS = 3;
export const EGG_MS = 15_000;
export const HATCH_MS = 5_000;
export const CHOOSE_MS = 15_000;
export const PLAY_BASE_MS = 3_800;
export const PLAY_STEP_MS = 1_600;
export const GROW_MS = 5_000;
export const MINI_DAYS = [2, 4, 6];
export const CATCH_MS = 20_000;
export const MEMORY_MS = 40_000;
export const MEMORY_TURN_MS = 6_000;
export const MEMORY_PEEK_MS = 900;
export const MINI_END_MS = 4_500;
export const TICK_MS = 100;
export const FALL_MS = 2_200;
/** Fraction of the field a bowl crosses in a second. */
export const BOWL_SPEED = 1.2;
export const BOWL_REACH = 0.12;
export const MINI_VUI = 25;
export const PAIRS = 6;
export const NAME_MAX = 12;

export const START: Stats = { no: 55, sach: 55, vui: 55, khoe: 55 };
const DECAY: Stats = { no: 14, sach: 11, vui: 13, khoe: 12 };
const NIGHT_REST = 10;
/** Below this the pet needs the matching care; at FULL_AT more of it is too much. */
export const NEED_BELOW = 65;
export const FULL_AT = 90;
const GAIN = { feed: 26, bath: 30, play: 28, sleep: 30 };
const STAT_OF = { feed: "no", bath: "sach", play: "vui", sleep: "khoe" } as const;
const TOO_MUCH: Record<keyof typeof GAIN, { stat: Stat; n: number; note: string }> = {
  feed: { stat: "khoe", n: -10, note: "Bé no quá nên đau bụng." },
  bath: { stat: "vui", n: -10, note: "Tắm nhiều quá, bé dỗi." },
  play: { stat: "khoe", n: -10, note: "Chơi quá sức, bé mệt lả." },
  sleep: { stat: "vui", n: -8, note: "Bị ru hoài, bé tỉnh như sáo." },
};
const EVENT_CHANCE = 0.25;
const BIRTHDAY = { day: 4, slot: 0 };
export const EVENT_TEXT: Record<EventId, string> = {
  mua: "Trời mưa, bé chạy ra sân lấm lem bùn đất.",
  om: "Bé bị ốm rồi, cần được ngủ một giấc.",
  nang: "Nắng đẹp quá, bé muốn ra chơi.",
  sinhnhat: "Hôm nay là sinh nhật bé! Bé thèm bánh ngọt.",
};
export const GROW_CARE = [55, 150];

export const ENDINGS: Record<EndingId, { title: string; text: string; points: number }> = {
  hanhphuc: { title: "Bé hạnh phúc nhất xóm", text: "Được chăm khéo và thương hết mực, bé lớn lên rạng rỡ.", points: 5 },
  ngoan: { title: "Bé ngoan khỏe mạnh", text: "Bé lớn lên khỏe khoắn, ngoan ngoãn và rất quấn người.", points: 4 },
  mummim: { title: "Bé hơi mũm mĩm", text: "Được cho ăn hơi nhiều, bé tròn xoe như cục bông.", points: 3 },
  canthuong: { title: "Bé cần được thương thêm", text: "Bé vẫn ổn, nhưng mong được chăm nhiều hơn chút nữa.", points: 2 },
  hangxom: { title: "Bé dỗi sang chơi nhà hàng xóm", text: "Bé giận rồi, ôm gối sang nhà hàng xóm chơi mấy hôm.", points: 1 },
};

export interface Reveal {
  picks: Record<string, Pick>;
  before: Stats;
  /** Actions acted out, in order. */
  shown: Action[];
  /** How long each of them plays. */
  stepMs: number;
  tags: Tag[];
  notes: string[];
  bond: number;
}

export interface CatchView {
  kind: "catch";
  /** Milliseconds since the mini game began. */
  now: number;
  dur: number;
  fall: number;
  speed: number;
  reach: number;
  /** Only what has started falling. `by` is who caught it, null when it hit the floor. */
  items: { id: number; x: number; t: number; bad: boolean; by?: string | null }[];
  bowls: Record<string, { x: number; to: number }>;
  score: number;
  goal: number;
  gain: number;
}

export interface MemoryView {
  kind: "memory";
  /** Face of each card, null while it lies face down. */
  cards: (number | null)[];
  matched: (string | null)[];
  open: number[];
  turn: string;
  pairs: number;
  goal: number;
  gain: number;
}

/** What one player sees of a running Nuôi thú chung game. */
export interface NuoiThuView {
  order: string[];
  phase: "egg" | "hatch" | "choose" | "play" | "mini" | "miniend" | "grow" | "over";
  votes: Record<string, number>;
  species: Species | null;
  name: string;
  canRename: boolean;
  day: number;
  days: number;
  slot: number;
  stage: number;
  stats: Stats;
  needs: Action[];
  want: Pick | null;
  event: EventId | null;
  /** Players who have locked a choice this turn. */
  picked: string[];
  mine: Pick | null;
  reveal: Reveal | null;
  mini: CatchView | MemoryView | null;
  /** Care gathered so far, as a share of what the next stage takes. */
  growth: number;
  bond: number;
  bondMax: number;
  /** Day on which each stage began. */
  photos: number[];
  ending: { id: EndingId; title: string; text: string; points: number; avg: number; bondPct: number; hieube: number; chiaviec: number } | null;
  left: number;
  total: number;
  result: Ranked[] | null;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const avg = (s: Stats) => (s.no + s.sach + s.vui + s.khoe) / 4;

export function needsOf(s: Stats, want: Pick | null, event: EventId | null = null): Action[] {
  // A sick pet cannot play, however bored it is.
  return (["feed", "bath", "play", "sleep"] as const).filter((a) => !(a === "play" && event === "om") && (want?.a === a || s[STAT_OF[a]] < NEED_BELOW));
}

/** What the pet asks for: what the event calls for, otherwise mostly its lowest stat. */
export function pickWant(s: Stats, event: EventId | null, rng: () => number): Pick {
  if (event === "om") return { a: "sleep" };
  if (event === "mua") return { a: "bath" };
  if (event === "nang") return { a: "play" };
  if (event === "sinhnhat") return { a: "feed", food: "banh" };
  const byNeed = (["feed", "bath", "play", "sleep"] as const).map((a) => a).sort((a, b) => s[STAT_OF[a]] - s[STAT_OF[b]]);
  const a = byNeed[rng() < 0.75 ? 0 : 1];
  return a === "feed" ? { a, food: FOODS[Math.floor(rng() * FOODS.length) % FOODS.length] } : { a };
}

/** One turn of care: every choice is opened at once and applied to the stats. */
export function resolve(before: Stats, want: Pick, event: EventId | null, picks: Pick[]) {
  const s = { ...before };
  const add = (k: Stat, n: number) => void (s[k] = clamp(s[k] + n));
  const tags = new Set<Tag>();
  const notes: string[] = [];
  let useful = 0;
  let wantMet = false;
  let overfed = false;
  const tooMuch = (a: keyof typeof GAIN) => {
    const p = TOO_MUCH[a];
    add(p.stat, p.n);
    notes.push(p.note);
    tags.add("langphi");
    if (a === "feed") overfed = true;
  };

  for (const a of ["feed", "bath", "play", "sleep"] as const) {
    const group = picks.filter((p) => p.a === a);
    if (!group.length) continue;
    const stat = STAT_OF[a];
    const wanted = want.a === a;
    const exact = !wanted ? 0 : a === "feed" ? group.filter((p) => p.food === want.food).length : group.length;
    if (a === "play" && event === "om") {
      add("khoe", -6);
      notes.push("Bé đang ốm, không chơi nổi.");
      tags.add("langphi");
      continue;
    }
    if (!wanted && before[stat] >= FULL_AT) {
      tooMuch(a);
      continue;
    }
    let gain = GAIN[a];
    if (a === "sleep" && event === "om") gain += 12;
    if (a === "play" && event === "nang") gain += 10;
    if (a === "play") {
      add("khoe", -5);
      add("sach", -5);
    }
    if (exact >= 2 && exact === group.length) {
      add(stat, gain * 1.5);
      add("vui", 10);
      tags.add("hieube");
      wantMet = true;
      useful++;
      continue;
    }
    add(stat, gain);
    if (exact >= 1) {
      wantMet = true;
      add("vui", 6);
      if (a === "feed") add("no", 8);
    }
    if (group.length >= 2) tooMuch(a);
    else if (wanted || before[stat] < NEED_BELOW) useful++;
  }

  const pets = picks.filter((p) => p.a === "pet").length;
  if (pets) {
    add("vui", 5 * pets);
    for (const k of ["no", "sach", "khoe"] as const) add(k, pets);
  }
  if (useful >= 2) {
    tags.add("chiaviec");
    for (const k of STATS) add(k, 4);
  }
  if (tags.has("hieube")) notes.unshift("Hiểu bé! Cả nhà cùng chiều đúng ý bé.");
  if (tags.has("chiaviec")) notes.unshift("Chia việc khéo! Mỗi người lo một việc bé cần.");
  if (!notes.length) notes.push(wantMet ? "Bé được chiều đúng ý." : pets === picks.length ? "Bé được vuốt ve, lim dim thích thú." : "Bé được chăm, nhưng chưa đúng thứ bé muốn.");

  let bond = tags.has("hieube") || tags.has("chiaviec") ? 2 : wantMet ? 1 : 0;
  if (tags.has("langphi")) bond = Math.max(0, bond - 1);
  const shown = ACTIONS.filter((a) => picks.some((p) => p.a === a));
  return { after: s, tags: [...tags], notes, bond, overfed, wantMet, shown };
}

export function endingOf(avgAll: number, bondPct: number, overfed: number): EndingId {
  const score = 0.75 * avgAll + 0.25 * bondPct;
  if (overfed >= 4 && score >= 45) return "mummim";
  if (score >= 80) return "hanhphuc";
  if (score >= 66) return "ngoan";
  if (score >= 45) return "canthuong";
  return "hangxom";
}

export function cleanPetName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = raw.normalize("NFC").replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim();
  return [...s].slice(0, NAME_MAX).join("").trim();
}

function validPick(a: any): Pick | null {
  if (!ACTIONS.includes(a?.a)) return null;
  if (a.a !== "feed") return { a: a.a };
  return FOODS.includes(a.food) ? { a: "feed", food: a.food } : null;
}

export const createNuoiThu: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const scale = 1 + 0.4 * (order.length - 2);
  const clock = new Countdown();
  const aux = new Countdown();
  let ticker: ReturnType<typeof setInterval> | null = null;

  let phase: NuoiThuView["phase"] = "egg";
  let total = 0;
  const votes: Record<string, number> = {};
  let species: Species | null = null;
  let name = "";
  let named = false;
  const renames: Record<string, number> = {};
  let day = 1;
  let slot = 0;
  let stage = 0;
  let stats: Stats = { ...START };
  let want: Pick | null = null;
  let event: EventId | null = null;
  let picks: Record<string, Pick> = {};
  let reveal: Reveal | null = null;
  let care = 0;
  let bond = 0;
  let turns = 0;
  let avgSum = 0;
  let overfed = 0;
  const tagCount: Record<Tag, number> = { hieube: 0, chiaviec: 0, langphi: 0 };
  const photos = [1];
  let ending: NuoiThuView["ending"] = null;
  let result: Ranked[] | null = null;

  // Mini games
  let miniStart = 0;
  let miniGain = 0;
  let items: { id: number; x: number; t: number; bad: boolean; by?: string | null }[] = [];
  let bowls: Record<string, { x: number; to: number }> = {};
  let dirty = false;
  let memory: { faces: number[]; matched: (string | null)[]; open: number[]; turn: number; busy: boolean } | null = null;
  let catching = false;
  const msgs: Record<string, number[]> = {};

  const after = (ms: number, fn: () => void) => {
    total = ms;
    clock.set(ms, () => {
      fn();
      host.update();
    });
  };
  const present = () => order.filter((id) => host.online(id));

  // ---- Egg ----
  function hatch() {
    const count = [0, 1, 2].map((i) => order.filter((id) => votes[id] === i).length);
    const best = Math.max(...count);
    const tied = [0, 1, 2].filter((i) => count[i] === best);
    species = SPECIES[tied[Math.floor(host.rng() * tied.length) % tied.length]];
    if (!named) name = DEFAULT_NAME[species];
    phase = "hatch";
    host.say(`Trứng nở ra một bé ${SPECIES_NAME[species]} con!`, "good");
    after(HATCH_MS, startTurn);
  }

  // ---- A turn of care ----
  function startTurn() {
    phase = "choose";
    picks = {};
    reveal = null;
    event = null;
    const first = day === 1 && slot === 0;
    if (!first) {
      // A night's sleep rests the pet instead of tiring it.
      for (const k of STATS) stats[k] = clamp(k === "khoe" && slot === 0 ? stats[k] + NIGHT_REST : stats[k] - DECAY[k] * scale);
      if (day === BIRTHDAY.day && slot === BIRTHDAY.slot) event = "sinhnhat";
      else if (host.rng() < EVENT_CHANCE) event = (["mua", "om", "nang"] as const)[Math.floor(host.rng() * 3) % 3];
    }
    if (event === "mua") stats.sach = clamp(stats.sach - 15);
    if (event === "om") stats.khoe = clamp(stats.khoe - 15);
    if (event === "sinhnhat") stats.vui = clamp(stats.vui + 10);
    if (event) host.say(EVENT_TEXT[event]);
    want = pickWant(stats, event, host.rng);
    after(present().length ? CHOOSE_MS : AWAY_MS, play);
  }

  function play() {
    // Whoever is away or did not decide gives the pet a gentle stroke.
    for (const id of order) picks[id] ??= { a: "pet" };
    const before = { ...stats };
    const out = resolve(before, want!, event, order.map((id) => picks[id]));
    stats = out.after;
    bond += out.bond;
    turns++;
    avgSum += avg(stats);
    care += avg(stats) / 10 + out.bond * 2;
    if (out.overfed) overfed++;
    for (const t of out.tags) tagCount[t]++;
    reveal = { picks, before, shown: out.shown, stepMs: PLAY_STEP_MS, tags: out.tags, notes: out.notes, bond: out.bond };
    phase = "play";
    after(PLAY_BASE_MS + PLAY_STEP_MS * out.shown.length, afterPlay);
  }

  function afterPlay() {
    if (slot === 1 && MINI_DAYS.includes(day)) return startMini();
    if (slot < SLOTS - 1) {
      slot++;
      return startTurn();
    }
    if (stage < 2 && care >= GROW_CARE[stage]) {
      stage++;
      photos.push(day);
      phase = "grow";
      host.say(`${name} lớn thêm rồi!`, "good");
      return after(GROW_MS, nextDay);
    }
    nextDay();
  }

  function nextDay() {
    if (day >= DAYS) return finish();
    day++;
    slot = 0;
    startTurn();
  }

  // ---- Mini games ----
  function startMini() {
    phase = "mini";
    miniStart = Date.now();
    miniGain = 0;
    const n = MINI_DAYS.indexOf(day);
    const idle = present().length === 0;
    if (n % 2 === 0) {
      catching = true;
      memory = null;
      items = [];
      for (let t = 600, id = 0; t <= CATCH_MS - FALL_MS - 300; t += 480, id++) {
        items.push({ id, x: 0.08 + host.rng() * 0.84, t, bad: id > 0 && host.rng() < 1 / 6 });
      }
      bowls = Object.fromEntries(order.map((id, i) => [id, { x: (i + 1) / (order.length + 1), to: (i + 1) / (order.length + 1) }]));
      let seen = 0;
      ticker = setInterval(() => {
        const now = Date.now() - miniStart;
        const step = (BOWL_SPEED * TICK_MS) / 1000;
        for (const b of Object.values(bowls)) {
          if (b.x !== b.to) dirty = true;
          b.x += Math.max(-step, Math.min(step, b.to - b.x));
        }
        for (const it of items) {
          if (it.by !== undefined || it.t + FALL_MS > now) continue;
          const near = order.map((id) => ({ id, d: Math.abs(bowls[id].x - it.x) })).sort((a, b) => a.d - b.d)[0];
          it.by = near.d <= BOWL_REACH ? near.id : null;
          dirty = true;
        }
        const started = items.filter((it) => it.t <= now).length;
        if (started !== seen) dirty = true;
        seen = started;
        if (dirty) host.update();
        dirty = false;
      }, TICK_MS);
      after(idle ? AWAY_MS : CATCH_MS, endMini);
    } else {
      catching = false;
      const faces = shuffle([...Array(PAIRS * 2).keys()].map((i) => i % PAIRS), host.rng);
      memory = { faces, matched: faces.map(() => null), open: [], turn: (n + order.length - 1) % order.length, busy: false };
      after(idle ? AWAY_MS : MEMORY_MS, endMini);
      nextTurn();
    }
  }

  const catchScore = () => Math.max(0, items.filter((it) => it.by && !it.bad).length - items.filter((it) => it.by && it.bad).length);
  const catchGoal = () => items.filter((it) => !it.bad).length;
  const pairsFound = () => (memory ? memory.matched.filter(Boolean).length / 2 : 0);

  function nextTurn() {
    const m = memory!;
    m.open = [];
    m.busy = false;
    for (let i = 1; i <= order.length; i++) {
      const at = (m.turn + i) % order.length;
      if (host.online(order[at]) || i === order.length) {
        m.turn = at;
        break;
      }
    }
    aux.set(MEMORY_TURN_MS, () => {
      nextTurn();
      host.update();
    });
  }

  function flip(pid: string, i: unknown) {
    const m = memory;
    if (phase !== "mini" || !m) return;
    if (order[m.turn] !== pid) throw new Error("Chưa tới lượt bạn lật thẻ.");
    if (m.busy || !Number.isInteger(i) || (i as number) < 0 || (i as number) >= m.faces.length) return;
    const at = i as number;
    if (m.matched[at] || m.open.includes(at)) return;
    m.open.push(at);
    if (m.open.length === 2) {
      const [a, b] = m.open;
      if (m.faces[a] === m.faces[b]) {
        m.matched[a] = m.matched[b] = pid;
        m.open = [];
        if (pairsFound() === PAIRS) {
          endMini();
          return host.update();
        }
        aux.set(MEMORY_TURN_MS, () => {
          nextTurn();
          host.update();
        });
      } else {
        m.busy = true;
        aux.set(MEMORY_PEEK_MS, () => {
          nextTurn();
          host.update();
        });
      }
    }
    host.update();
  }

  function endMini() {
    if (ticker) clearInterval(ticker);
    ticker = null;
    aux.clear();
    if (memory) memory.open = [];
    const share = catching ? catchScore() / Math.max(1, catchGoal()) : pairsFound() / PAIRS;
    miniGain = Math.round(MINI_VUI * share);
    stats.vui = clamp(stats.vui + miniGain);
    phase = "miniend";
    after(MINI_END_MS, () => {
      slot++;
      startTurn();
    });
  }

  function finish() {
    phase = "over";
    clock.clear();
    const avgAll = avgSum / Math.max(1, turns);
    const bondPct = (100 * bond) / (2 * Math.max(1, turns));
    const id = endingOf(avgAll, bondPct, overfed);
    ending = { id, ...ENDINGS[id], avg: Math.round(avgAll), bondPct: Math.round(bondPct), hieube: tagCount.hieube, chiaviec: tagCount.chiaviec };
    result = order.map((pid) => ({ id: pid, points: ending!.points, note: ending!.title }));
    host.say(`${name}: ${ending.title}. Cả nhà cùng được +${ending.points} điểm.`, "good");
    host.finish(result, { quiet: true });
  }

  /** At most 40 messages a second from one player. */
  function flooding(pid: string) {
    const now = Date.now();
    const q = (msgs[pid] = (msgs[pid] ?? []).filter((t) => now - t < 1000));
    if (q.length >= 40) return true;
    q.push(now);
    return false;
  }

  after(EGG_MS, hatch);

  return {
    view(pid): NuoiThuView {
      let mini: NuoiThuView["mini"] = null;
      if (phase === "mini" || phase === "miniend") {
        if (catching) {
          const now = Math.min(Date.now() - miniStart, CATCH_MS);
          mini = { kind: "catch", now, dur: CATCH_MS, fall: FALL_MS, speed: BOWL_SPEED, reach: BOWL_REACH, items: items.filter((it) => it.t <= now), bowls, score: catchScore(), goal: catchGoal(), gain: miniGain };
        } else if (memory) {
          const m = memory;
          mini = { kind: "memory", cards: m.faces.map((f, i) => (m.matched[i] || m.open.includes(i) ? f : null)), matched: [...m.matched], open: [...m.open], turn: order[m.turn], pairs: pairsFound(), goal: PAIRS, gain: miniGain };
        }
      }
      const from = stage ? GROW_CARE[stage - 1] : 0;
      return {
        order,
        phase,
        votes,
        species,
        name,
        canRename: !result && day === 1 && order.includes(pid) && (host.isHost?.(pid) ?? true),
        day,
        days: DAYS,
        slot,
        stage,
        stats,
        needs: needsOf(stats, phase === "choose" ? want : null, phase === "choose" ? event : null),
        want: phase === "choose" || phase === "play" ? want : null,
        event,
        picked: Object.keys(picks),
        mine: phase === "choose" ? (picks[pid] ?? null) : null,
        reveal: phase === "play" ? reveal : null,
        mini,
        growth: stage >= 2 ? 1 : Math.max(0, Math.min(1, (care - from) / (GROW_CARE[stage] - from))),
        bond,
        bondMax: 2 * DAYS * SLOTS,
        photos,
        ending,
        left: clock.left(),
        total,
        result,
      };
    },
    act(pid, a) {
      if (result || !order.includes(pid) || typeof a?.k !== "string" || flooding(pid)) return;
      if (a.k === "name") {
        if (host.isHost && !host.isHost(pid)) throw new Error("Chỉ chủ phòng mới đặt tên cho bé.");
        if (day !== 1) throw new Error("Bé đã quen tên rồi, không đổi được nữa.");
        const clean = cleanPetName(a.name);
        if (!clean) return;
        if ((renames[pid] = (renames[pid] ?? 0) + 1) > 6) throw new Error("Bạn đổi tên bé nhiều quá rồi.");
        name = clean;
        named = true;
        return host.update();
      }
      if (a.k === "egg") {
        if (phase !== "egg" || !Number.isInteger(a.i) || a.i < 0 || a.i > 2) return;
        votes[pid] = a.i;
        if (present().every((id) => votes[id] !== undefined)) hatch();
        return host.update();
      }
      if (a.k === "pick") {
        if (phase !== "choose") throw new Error("Chưa tới lúc chọn việc.");
        if (picks[pid]) throw new Error("Bạn đã chốt việc cho buổi này rồi.");
        const p = validPick(a);
        if (!p) return;
        picks[pid] = p;
        if (present().every((id) => picks[id])) play();
        return host.update();
      }
      if (a.k === "bowl") {
        if (phase !== "mini" || !catching || typeof a.x !== "number" || !(a.x >= 0 && a.x <= 1)) return;
        bowls[pid].to = a.x;
        return;
      }
      if (a.k === "flip") return flip(pid, a.i);
    },
    presence() {
      const none = present().length === 0;
      if (phase === "egg" && present().every((id) => votes[id] !== undefined)) {
        if (none) {
          if (clock.left() > AWAY_MS) after(AWAY_MS, hatch);
        } else hatch();
        host.update();
      } else if (phase === "choose" && present().every((id) => picks[id])) {
        if (none) {
          if (clock.left() > AWAY_MS) after(AWAY_MS, play);
        } else play();
        host.update();
      } else if (phase === "mini" && memory && !memory.busy && !host.online(order[memory.turn]) && !none) {
        nextTurn();
        host.update();
      }
    },
    dispose() {
      clock.clear();
      aux.clear();
      if (ticker) clearInterval(ticker);
    },
  };
};

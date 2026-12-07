import type { Ranked } from "../../shared/protocol.ts";
import { NOITU_WORDS } from "./noitu-words.ts";
import { AWAY_MS, Countdown, type Factory } from "./types.ts";

export const NOITU_TURN_MS = 20_000;
/** Dead-end words only knock someone once every player has had this many turns to link. */
export const NOITU_SAFE_ROUNDS = 3;
const CHAIN_SHOWN = 8;
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;

/** One syllable without its tone mark, then the mark: "hoà" and "hòa" give the same key. */
function sylKey(s: string): string {
  const d = s.normalize("NFD");
  return d.replace(TONES, "").normalize("NFC") + (d.match(TONES)?.[0] ?? "");
}

/** The syllables of what a player typed, as comparison keys. */
export function syllables(text: string): string[] {
  return text.normalize("NFC").toLowerCase().trim().split(/\s+/).filter(Boolean).map(sylKey);
}

/** key "a b" -> the dictionary spelling. */
const DICT = new Map<string, string>();
/** first syllable key -> word keys starting with it. */
const BY_FIRST = new Map<string, string[]>();
for (const w of NOITU_WORDS.split("\n")) {
  if (!w) continue;
  const [a, b] = syllables(w);
  const k = `${a} ${b}`;
  if (DICT.has(k)) continue;
  DICT.set(k, w);
  BY_FIRST.set(a, [...(BY_FIRST.get(a) ?? []), k]);
}
const lastOf = (k: string) => k.slice(k.indexOf(" ") + 1);
const follows = (k: string) => (BY_FIRST.get(lastOf(k)) ?? []).filter((x) => x !== k);

/** Words that can always be answered: at least two words of this same set follow each of them. */
const OPEN = new Set(DICT.keys());
for (let changed = true; changed; ) {
  changed = false;
  for (const k of OPEN) {
    if (follows(k).filter((x) => OPEN.has(x)).length < 2) {
      OPEN.delete(k);
      changed = true;
    }
  }
}
const STARTS = [...OPEN].filter((k) => follows(k).filter((x) => OPEN.has(x)).length >= 8);

export const isWord = (text: string) => DICT.has(syllables(text).join(" "));

const isDead = (word: string, used: ReadonlySet<string>) => {
  const k = syllables(word).join(" ");
  return !follows(k).some((x) => x !== k && !used.has(x));
};

/** Unused words that may be played after `word` (dictionary spelling), safest answers first. */
export function answers(word: string, used: ReadonlySet<string> = new Set()): string[] {
  const k = syllables(word).join(" ");
  const free = follows(k).filter((x) => !used.has(x));
  const rest = free.filter((x) => !OPEN.has(x));
  const dead = (x: string) => !follows(x).some((y) => !used.has(y));
  return [...free.filter((x) => OPEN.has(x)), ...rest.filter((x) => !dead(x)), ...rest.filter(dead)].map((x) => DICT.get(x)!);
}

export type Verdict = { ok: true; key: string; word: string; dead: boolean } | { ok: false; why: string };

/**
 * Judge `text` as the word after `prev`. `used` holds the keys already played.
 * With `safe`, a dead-end word is refused while some other word still continues `prev`.
 */
export function judge(text: string, prev: string, used: ReadonlySet<string>, safe = false): Verdict {
  const s = syllables(text);
  const need = prev.split(" ")[1];
  if (s.length !== 2) return { ok: false, why: "Hãy gõ một từ gồm đúng hai tiếng." };
  if (s[0] !== sylKey(need)) return { ok: false, why: `Từ phải bắt đầu bằng tiếng "${need}".` };
  const key = s.join(" ");
  const word = DICT.get(key);
  if (!word) return { ok: false, why: `"${text.trim().toLowerCase()}" không có trong từ điển.` };
  if (used.has(key)) return { ok: false, why: `"${word}" đã được dùng rồi.` };
  // A word nothing can follow knocks the next player.
  const dead = !follows(key).some((x) => !used.has(x));
  if (dead && safe && answers(prev, used).some((w) => w !== word && !isDead(w, used))) {
    return { ok: false, why: `Chưa được dùng từ cụt "${word}": hãy chọn từ khác.` };
  }
  return { ok: true, key, word, dead };
}

/** What one player sees of a running Nối từ game. Nothing is hidden: every player gets the same view. */
export interface NoiTuView {
  order: string[];
  lives: Record<string, number>;
  maxLives: number;
  /** Players knocked out, first out first. */
  out: string[];
  turn: string;
  /** The word to continue, and the syllable the next word must start with. */
  word: string;
  need: string;
  /** Latest words, oldest first; `by` is null for a word the server gave. */
  chain: { by: string | null; word: string }[];
  /** Words each player has linked. */
  linked: Record<string, number>;
  /** Words still to link before a dead-end word may knock someone; 0 once it may. */
  safeLeft: number;
  /** The latest refused try of the player whose turn it is. */
  miss: { text: string; why: string } | null;
  /** The latest player who lost a life: out of time (`hint` is a word that would have worked) or knocked by the dead-end word `dead`. */
  lost: { id: string; hint: string | null; dead?: string } | null;
  left: number;
  total: number;
  result?: Ranked[];
}

export const createNoiTu: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const name = (id: string) => seats.find((s) => s.id === id)!.name;
  const maxLives = order.length <= 3 ? 3 : 2;
  const lives: Record<string, number> = Object.fromEntries(order.map((id) => [id, maxLives]));
  const linked: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  const out: string[] = [];
  const used = new Set<string>();
  const chain: NoiTuView["chain"] = [];
  let turn = Math.floor(host.rng() * order.length);
  let word = "";
  let miss: NoiTuView["miss"] = null;
  let lost: NoiTuView["lost"] = null;
  let total = NOITU_TURN_MS;
  let result: Ranked[] | undefined;
  const clock = new Countdown();
  const safeWords = NOITU_SAFE_ROUNDS * order.length;
  const safeLeft = () => Math.max(0, safeWords - Object.values(linked).reduce((a, b) => a + b, 0));

  function give() {
    const free = STARTS.filter((k) => !used.has(k));
    const k = free[Math.floor(host.rng() * free.length)] ?? STARTS[0];
    used.add(k);
    word = DICT.get(k)!;
    chain.push({ by: null, word });
  }

  function pass() {
    do turn = (turn + 1) % order.length;
    while (lives[order[turn]] === 0);
    miss = null;
    arm();
  }

  function arm() {
    if (result) return clock.clear();
    const who = order[turn];
    total = host.online(who) ? NOITU_TURN_MS : AWAY_MS;
    clock.set(total, () => {
      timeout(who);
      host.update();
    });
  }

  function timeout(who: string) {
    const hint = answers(word, used)[0] ?? null;
    lose(who, "hết giờ", { id: who, hint });
  }

  function lose(who: string, why: string, how: NonNullable<NoiTuView["lost"]>) {
    lives[who]--;
    lost = how;
    const hint = how.hint;
    const tail = hint ? ` Có thể nối "${hint}".` : "";
    if (lives[who] > 0) host.say(`${name(who)} ${why}, còn ${lives[who]} mạng.${tail}`);
    else {
      out.push(who);
      host.say(`${name(who)} ${why} và bị loại.${tail}`);
    }
    const alive = order.filter((id) => lives[id] > 0);
    if (alive.length <= 1) {
      const ranking = [...alive, ...[...out].reverse()];
      result = ranking.map((id, i) => ({ id, points: ranking.length - 1 - i, note: `${linked[id]} từ` }));
      clock.clear();
      host.finish(result);
      return;
    }
    give();
    pass();
  }

  give();
  arm();

  return {
    view(): NoiTuView {
      return {
        order,
        lives,
        maxLives,
        out,
        turn: order[turn],
        word,
        need: word.split(" ")[1],
        chain: chain.slice(-CHAIN_SHOWN),
        linked,
        safeLeft: safeLeft(),
        miss,
        lost,
        left: clock.left(),
        total,
        result,
      };
    },
    act() {},
    chat(pid, text) {
      if (!result && !(lives[pid] > 0) && syllables(text).length === 2) throw new Error("Bạn đang xem nên không được gợi ý từ khi ván chưa xong.");
      if (result || pid !== order[turn]) return "pass";
      // Anything else than two syllables is ordinary talk.
      if (syllables(text).length !== 2) return "pass";
      const safe = safeLeft() > 0;
      const v = judge(text, word, used, safe);
      if (!v.ok) {
        miss = { text, why: v.why };
        host.update();
        return "pass";
      }
      used.add(v.key);
      word = v.word;
      chain.push({ by: pid, word });
      if (chain.length > CHAIN_SHOWN) chain.shift();
      linked[pid]++;
      lost = null;
      pass();
      if (v.dead && safe) {
        // Only dead ends were left: nobody is knocked, the next player gets a fresh word.
        host.say(`"${v.word}" là từ cụt nhưng chưa tới lúc hạ người, đổi từ mới cho ${name(order[turn])}.`);
        give();
      } else if (v.dead) {
        host.say(`${name(pid)} ra từ cụt "${v.word}": không còn từ nào nối tiếp được.`, "good");
        lose(order[turn], "bị hạ bằng từ cụt", { id: order[turn], hint: null, dead: v.word });
      }
      host.update();
      return "pass";
    },
    presence() {
      if (!result && !host.online(order[turn]) && clock.left() > AWAY_MS) arm();
    },
    dispose: () => clock.clear(),
  };
};

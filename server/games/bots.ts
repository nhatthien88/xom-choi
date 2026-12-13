/** Computer players that fill empty seats inside a game. The room never sees them. */

export type BotLevel = "easy" | "normal" | "hard";
export const BOT_LEVELS: BotLevel[] = ["easy", "normal", "hard"];
export const BOT_LABEL: Record<BotLevel, string> = { easy: "dễ", normal: "thường", hard: "khó" };

export interface BotSeat {
  id: string;
  name: string;
  level: BotLevel;
}

export const BOT_PREFIX = "bot:";
export const isBotId = (id: string) => id.startsWith(BOT_PREFIX);
export const isBotLevel = (x: unknown): x is BotLevel => BOT_LEVELS.includes(x as BotLevel);

/** "Máy (khó)", then "Máy (khó) 2" when that name is taken. */
export function botName(level: BotLevel, taken: string[]): string {
  const base = `Máy (${BOT_LABEL[level]})`;
  const used = new Set(taken.map((n) => n.toLocaleLowerCase("vi")));
  if (!used.has(base.toLocaleLowerCase("vi"))) return base;
  for (let i = 2; ; i++) {
    const n = `${base} ${i}`;
    if (!used.has(n.toLocaleLowerCase("vi"))) return n;
  }
}

/** Makes ids that cannot clash with room player ids (those are plain hex). */
export class BotIds {
  private seq = 0;
  next() {
    return `${BOT_PREFIX}${++this.seq}`;
  }
}

/** How long a bot "thinks" before acting. */
export const BOT_THINK_MIN_MS = 1000;
export const BOT_THINK_MAX_MS = 2000;
export const botThinkMs = (rng: () => number) => BOT_THINK_MIN_MS + Math.floor(rng() * (BOT_THINK_MAX_MS - BOT_THINK_MIN_MS));

/** Keeps bots across rounds: limits them so humans + bots fit in `max` seats. */
export function keepBots(bots: BotSeat[] | undefined, humans: number, max: number): BotSeat[] {
  return (bots ?? []).filter((b) => isBotId(b.id) && isBotLevel(b.level)).slice(0, Math.max(0, max - humans));
}

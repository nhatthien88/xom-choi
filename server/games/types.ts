import type { Ranked } from "../../shared/protocol.ts";
import type { BotSeat } from "./bots.ts";

export interface Seat {
  id: string;
  name: string;
}

/** What the room gives a running game. */
export interface Host {
  /** Send every player their current view. */
  update(): void;
  /** Send only these players their current view, so the others cannot tell anything happened. */
  updateFor?(ids: string[]): void;
  emit(e: unknown, target?: { only?: string; except?: string }): void;
  say(text: string, kind?: "sys" | "good"): void;
  online(id: string): boolean;
  /** Whether this player runs the room right now. */
  isHost?(id: string): boolean;
  /** Game over: the room adds these points to the scoreboard and names the first as winner unless `quiet`. */
  finish(result: Ranked[], opts?: { quiet?: boolean }): void;
  rng(): number;
}

export interface Game {
  view(pid: string): unknown;
  /** Throws an Error with a message for the player when the action is not allowed. */
  act(pid: string, a: any): void;
  /** Return "block" to keep a chat message from being shown. */
  chat?(pid: string, text: string): "pass" | "block";
  /** A player came back or dropped. */
  presence?(): void;
  /** Host stopped the game early: finish with the current result if the game keeps one. */
  stop?(): void;
  dispose(): void;
  /** Computer players to bring into the next round of the same game. */
  bots?(): BotSeat[];
}

/** `bots` are the computer players the previous round of this game had. */
export type Factory = (seats: Seat[], host: Host, bots?: BotSeat[]) => Game;

export const TURN_MS = 30_000;
export const AWAY_MS = 3_000;

/** One running countdown; `left()` is what views show. */
export class Countdown {
  private h: ReturnType<typeof setTimeout> | null = null;
  private end = 0;
  set(ms: number, fn: () => void) {
    this.clear();
    this.end = Date.now() + ms;
    this.h = setTimeout(() => {
      this.h = null;
      fn();
    }, ms);
  }
  clear() {
    if (this.h) clearTimeout(this.h);
    this.h = null;
    this.end = 0;
  }
  left() {
    return this.h ? Math.max(0, this.end - Date.now()) : 0;
  }
}

export function shuffle<T>(a: T[], rng: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Turn a best-first list into points: last place 0, each place above +1. */
export function rankPoints(ids: string[], notes?: Record<string, string>): Ranked[] {
  return ids.map((id, i) => ({ id, points: ids.length - 1 - i, note: notes?.[id] }));
}

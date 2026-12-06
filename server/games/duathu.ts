import { type Factory, rankPoints } from "./types.ts";

/** What one player sees of a running Đua thú game. */
export interface DuaThuView {
  result: { id: string; points: number; note?: string }[] | null;
}

// Placeholder: ends at once.
export const createDuaThu: Factory = (seats, host) => {
  setTimeout(() => host.finish(rankPoints(seats.map((s) => s.id))), 0);
  return { view: () => ({ result: null }), act() {}, dispose() {} };
};

import { type Factory, rankPoints } from "./types.ts";

/** What one player sees of a running Ma sói game. */
export interface MaSoiView {
  result: { id: string; points: number; note?: string }[] | null;
}

// Placeholder: ends at once.
export const createMaSoi: Factory = (seats, host) => {
  setTimeout(() => host.finish(rankPoints(seats.map((s) => s.id))), 0);
  return { view: () => ({ result: null }), act() {}, dispose() {} };
};

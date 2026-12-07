import { describe, expect, it } from "vitest";
import { HOME, legalMoves, legalTargets, moveHorse, ringCell } from "../server/games/cangua.ts";
import { mask, normalize, sameWord } from "../server/games/draw.ts";
import { makeBoard, place } from "../server/games/gianhdat.ts";
import { WORDS } from "../server/games/words.ts";

describe("cá ngựa", () => {
  const colors = [0, 2];
  it("leaves the stable only on 1 or 6", () => {
    const h = [[-1, -1, -1, -1], [-1, -1, -1, -1]];
    expect(legalMoves(h, colors, 0, 3)).toEqual([]);
    expect(legalMoves(h, colors, 0, 6)).toEqual([0, 1, 2, 3]);
    expect(legalMoves(h, colors, 0, 1)).toEqual([0, 1, 2, 3]);
  });
  it("cannot land on its own horse and needs the exact roll to get home", () => {
    const h = [[0, 3, 54, HOME], [-1, -1, -1, -1]];
    expect(legalMoves(h, colors, 0, 3)).toEqual([1]);
    expect(legalMoves(h, colors, 0, 2)).toEqual([0, 1, 2]);
    expect(legalMoves(h, colors, 0, 6)).toEqual([0, 1]);
  });
  it("kicks an enemy on the same ring cell, not one in a home lane", () => {
    // Seat 1 has colour 2: its position 0 is ring cell 26, which is seat 0's position 26.
    expect(ringCell(2, 0)).toBe(ringCell(0, 26));
    const h = [[23, -1, -1, -1], [0, 53, -1, -1]];
    expect(moveHorse(h, colors, 0, 0, 3)).toEqual([1]);
    expect(h).toEqual([[26, -1, -1, -1], [-1, 53, -1, -1]]);
  });
  it("computes destination targets and kick flags on the server", () => {
    const h = [[-1, 23, 54, HOME], [0, 53, -1, -1]];
    expect(legalTargets(h, colors, 0, 3)).toEqual({ 1: { to: 26, kick: true } });
    expect(legalTargets(h, colors, 0, 1)).toEqual({ 0: { to: 0 }, 1: { to: 24 }, 2: { to: 55 } });
    expect(legalTargets(h, colors, 0, 2)).toEqual({ 1: { to: 25 }, 2: { to: HOME } });
  });
});

describe("giành đất", () => {
  it("has 61 cells at radius 4", () => expect(makeBoard(4).size).toBe(61));
  it("flips a lone neighbour once two cells touch it", () => {
    const b = makeBoard(4);
    place(b, 0, 0, 1);
    expect(place(b, 1, 0, 0)).toEqual([]);
    expect(place(b, 0, 1, 0)).toEqual([[0, 0]]);
    expect(b.get("0,0")).toBe(0);
  });
  it("keeps a neighbour that has as much support as attackers", () => {
    const b = makeBoard(4);
    place(b, 0, 0, 1);
    place(b, -1, 0, 1);
    place(b, 0, -1, 1);
    place(b, 1, 0, 0);
    expect(place(b, 0, 1, 0)).toEqual([]);
    expect(place(b, -1, 1, 0)).toEqual([[0, 0]]);
  });
});

describe("vẽ đoán", () => {
  it("accepts a guess with or without tone marks", () => {
    expect(sameWord("  Con  MÈO ", "con mèo")).toBe(true);
    expect(sameWord("con meo", "con mèo")).toBe(true);
    expect(sameWord("duong", "đường")).toBe(true);
    expect(sameWord("con chó", "con mèo")).toBe(false);
  });
  it("masks letters but keeps spaces", () => {
    expect(mask("con mèo", new Set([4]))).toBe("___ m__");
  });
  it("has no duplicate words, even without tone marks", () => {
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(new Set(WORDS.map((w) => normalize(w, true))).size).toBe(WORDS.length);
    expect(WORDS.length).toBeGreaterThanOrEqual(380);
  });
});

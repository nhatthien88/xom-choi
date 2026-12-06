import { describe, expect, it } from "vitest";
import { beats, classify } from "../server/games/tienlen.ts";

// "3s" = 3 of spades. Suits: s < c < d < h.
const R = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const card = (s: string) => R.indexOf(s.slice(0, -1)) * 4 + "scdh".indexOf(s.slice(-1));
const combo = (s: string) => classify(s.split(" ").map(card));

describe("classify", () => {
  it("names each kind of combination", () => {
    expect(combo("3s")?.type).toBe("single");
    expect(combo("3s 3h")?.type).toBe("pair");
    expect(combo("9s 9c 9h")?.type).toBe("triple");
    expect(combo("9s 9c 9d 9h")?.type).toBe("four");
    expect(combo("3s 4h 5c")?.type).toBe("straight");
    expect(combo("Qs Kh Ac")?.type).toBe("straight");
    expect(combo("3s 3h 4c 4d 5s 5h")?.type).toBe("pairs");
  });
  it("rejects what is not a combination", () => {
    expect(combo("3s 4h")).toBeNull();
    expect(combo("Ks Ah 2c")).toBeNull();
    expect(combo("3s 3h 4c 4d")).toBeNull();
    expect(combo("3s 3h 5c 5d 6s 6h")).toBeNull();
    expect(combo("3s 3s")).toBeNull();
    expect(combo("As Ah 2c 2d 3s 3h")).toBeNull();
  });
});

describe("beats", () => {
  const b = (a: string, on: string) => beats(combo(a)!, combo(on)!);
  it("compares the top card of the same kind", () => {
    expect(b("3h", "3s")).toBe(true);
    expect(b("3s", "3h")).toBe(false);
    expect(b("2s", "Ah")).toBe(true);
    expect(b("4s 4c", "3d 3h")).toBe(true);
    expect(b("4s 5s 6h", "4c 5c 6d")).toBe(true);
    expect(b("4s 5s 6s 7s", "3c 4c 5d")).toBe(false);
    expect(b("5s 5c", "4h")).toBe(false);
  });
  it("lets the special sets cut twos", () => {
    expect(b("3s 3h 4c 4d 5s 5h", "2h")).toBe(true);
    expect(b("3s 3h 4c 4d 5s 5h", "2s 2h")).toBe(false);
    expect(b("9s 9c 9d 9h", "2h")).toBe(true);
    expect(b("9s 9c 9d 9h", "2s 2h")).toBe(true);
    expect(b("9s 9c 9d 9h", "3s 3h 4c 4d 5s 5h")).toBe(true);
    expect(b("3s 3h 4c 4d 5s 5h 6s 6h", "9s 9c 9d 9h")).toBe(true);
    expect(b("9s 9c 9d 9h", "Ah")).toBe(false);
    expect(b("9s 9c 9d 9h", "2s 2c 2h")).toBe(false);
  });
});

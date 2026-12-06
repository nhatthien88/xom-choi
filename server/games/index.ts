import type { GameId } from "../../shared/protocol.ts";
import { createCaNgua } from "./cangua.ts";
import { createDraw } from "./draw.ts";
import { createGianhDat } from "./gianhdat.ts";
import { createTienLen } from "./tienlen.ts";
import type { Factory } from "./types.ts";

export const FACTORIES: Record<GameId, Factory> = {
  draw: createDraw,
  tienlen: createTienLen,
  cangua: createCaNgua,
  gianhdat: createGianhDat,
};

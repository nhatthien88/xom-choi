import type { GameId } from "../../shared/protocol.ts";
import { createCaNgua } from "./cangua.ts";
import { createDraw } from "./draw.ts";
import { createGianhDat } from "./gianhdat.ts";
import { createTienLen } from "./tienlen.ts";
import { createTyPhu } from "./typhu.ts";
import { createMaSoi } from "./masoi.ts";
import { createBauCua } from "./baucua.ts";
import { createNoiTu } from "./noitu.ts";
import { createVeChung } from "./vechung.ts";
import { createNuoiThu } from "./nuoithu.ts";
import { createDuaThu } from "./duathu.ts";
import { createPhao } from "./phao.ts";
import { createBom } from "./bom.ts";
import { createBong } from "./bong.ts";
import { createSanSap } from "./sansap.ts";
import { createGian } from "./gian.ts";
import { createXiDach } from "./xidach.ts";
import { createVodai } from "./vodai.ts";
import type { Factory } from "./types.ts";

export const FACTORIES: Record<GameId, Factory> = {
  draw: createDraw,
  tienlen: createTienLen,
  cangua: createCaNgua,
  gianhdat: createGianhDat,
  typhu: createTyPhu,
  masoi: createMaSoi,
  baucua: createBauCua,
  noitu: createNoiTu,
  vechung: createVeChung,
  nuoithu: createNuoiThu,
  duathu: createDuaThu,
  phao: createPhao,
  bom: createBom,
  bong: createBong,
  sansap: createSanSap,
  gian: createGian,
  xidach: createXiDach,
  vodai: createVodai,
};

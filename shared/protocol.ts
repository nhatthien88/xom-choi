export type GameId = "draw" | "tienlen" | "cangua" | "gianhdat";

export interface GameInfo {
  id: GameId;
  name: string;
  min: number;
  max: number;
  desc: string;
}

export const GAMES: GameInfo[] = [
  { id: "draw", name: "Vẽ đoán", min: 2, max: 8, desc: "Một người vẽ, cả phòng đoán từ qua khung chat. Đoán càng nhanh càng nhiều điểm." },
  { id: "tienlen", name: "Tiến lên", min: 2, max: 4, desc: "Tiến lên miền Nam. Ai hết bài trước thì về nhất." },
  { id: "cangua", name: "Cá ngựa", min: 2, max: 4, desc: "Đổ xúc xắc, đưa cả bốn con ngựa về chuồng. Đá ngựa đối thủ về lại vạch xuất phát." },
  { id: "gianhdat", name: "Giành đất", min: 2, max: 6, desc: "Mỗi lượt đặt một ô. Ô đối thủ bị bạn vây sẽ đổi sang màu bạn. Hết bàn, ai nhiều đất nhất thì thắng." },
];

export const MAX_ROOM = 8;

export interface PlayerInfo {
  id: string;
  name: string;
  online: boolean;
  score: number;
}

export interface RoomInfo {
  code: string;
  you: string;
  host: string;
  players: PlayerInfo[];
  game: GameId;
  playing: boolean;
  /** Players seated in the running game; others watch. */
  seats: string[];
}

export interface ChatMsg {
  id: number;
  from?: string;
  name?: string;
  text: string;
  kind: "user" | "sys" | "good";
}

export type C2S =
  | { t: "create"; name: string; token: string }
  | { t: "join"; name: string; token: string; code: string }
  | { t: "chat"; text: string }
  | { t: "pick"; game: GameId }
  | { t: "start" }
  | { t: "end" }
  | { t: "leave" }
  | { t: "act"; a: any };

export type S2C =
  | { t: "room"; room: RoomInfo }
  | { t: "state"; game: GameId; view: any }
  | { t: "chat"; msg: ChatMsg }
  | { t: "history"; msgs: ChatMsg[] }
  | { t: "ev"; e: any }
  | { t: "left" }
  | { t: "err"; msg: string };

export interface Ranked {
  id: string;
  points: number;
  note?: string;
}

// ---- Views (what one player is allowed to see) ----

export interface Seg {
  s: number;
  c: string;
  w: number;
  p: number[];
}

export interface DrawView {
  phase: "choose" | "draw" | "reveal" | "over";
  drawer: string;
  turn: number;
  turns: number;
  choices?: string[];
  word?: string;
  hint: string;
  guessed: string[];
  scores: Record<string, number>;
  left: number;
  total: number;
  result?: Ranked[];
}

export interface TienLenView {
  order: string[];
  hand: number[];
  counts: Record<string, number>;
  turn: string;
  pile: { by: string; cards: number[] } | null;
  passed: string[];
  finished: string[];
  mustInclude: number | null;
  left: number;
  result?: Ranked[];
}

export interface CaNguaView {
  order: string[];
  colors: number[];
  horses: number[][];
  turn: string;
  phase: "roll" | "move";
  die: number | null;
  lastRoll: { by: string; die: number; n: number } | null;
  legal: number[];
  left: number;
  result?: Ranked[];
}

export interface GianhDatView {
  order: string[];
  radius: number;
  /** [q, r, owner] with owner -1 empty, -2 rock, otherwise index into order. */
  cells: [number, number, number][];
  turn: string;
  last: [number, number] | null;
  flipped: [number, number][];
  counts: number[];
  left: number;
  result?: Ranked[];
}

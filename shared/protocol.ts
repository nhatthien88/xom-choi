export type GameId = "draw" | "tienlen" | "cangua" | "gianhdat" | "typhu" | "masoi" | "baucua" | "noitu" | "vechung" | "nuoithu" | "duathu" | "phao" | "bom" | "bong" | "sansap" | "gian" | "xidach" | "vodai";

export interface GameInfo {
  id: GameId;
  name: string;
  min: number;
  max: number;
  /** Fewer real people may start when the game can fill seats with computer players. */
  minHumans?: number;
  desc: string;
  /** Kept in the code but not offered to players. */
  hidden?: boolean;
}

export const GAMES: GameInfo[] = [
  { id: "draw", name: "Vẽ đoán", min: 2, max: 8, desc: "Một người vẽ, cả phòng đoán từ qua khung chat. Đoán càng nhanh càng nhiều điểm." },
  { id: "tienlen", name: "Tiến lên", min: 2, max: 4, desc: "Tiến lên miền Nam. Ai hết bài trước thì về nhất." },
  { id: "cangua", name: "Cá ngựa", min: 2, max: 4, desc: "Đổ xúc xắc, đưa cả bốn con ngựa về chuồng. Đá ngựa đối thủ về lại vạch xuất phát." },
  { id: "gianhdat", name: "Giành đất", min: 2, max: 6, desc: "Mỗi lượt đặt một ô. Ô đối thủ bị bạn vây sẽ đổi sang màu bạn. Hết bàn, ai nhiều đất nhất thì thắng.", hidden: true },
  { id: "typhu", name: "Cờ tỷ phú", min: 2, max: 6, desc: "Đổ xúc xắc đi quanh bàn, mua đất, xây nhà, thu tiền thuê và mua lại đất của người khác. Ai phá sản thì bị loại." },
  { id: "masoi", name: "Ma sói", min: 5, max: 8, desc: "Ban đêm sói chọn người để cắn, ban ngày cả làng tranh luận và bỏ phiếu treo cổ kẻ tình nghi." },
  { id: "baucua", name: "Bầu cua", min: 2, max: 8, desc: "Đặt cược vào bầu, cua, tôm, cá, gà, nai rồi lắc ba xúc xắc. Trúng mặt nào ăn mặt đó." },
  { id: "noitu", name: "Nối từ", min: 2, max: 8, desc: "Nối từ ghép tiếng Việt: tiếng đầu của bạn phải là tiếng cuối của người trước. Hết giờ thì mất mạng, sau 3 vòng đầu, ra từ cụt thì hạ được người kế tiếp." },
  { id: "vechung", name: "Vẽ chung", min: 2, max: 4, desc: "Mỗi người vẽ một phần của cùng một bức tranh mà không thấy phần của người kia. Hết giờ ghép lại xem ra con gì.", hidden: true },
  { id: "nuoithu", name: "Nuôi thú chung", min: 2, max: 4, desc: "Cả phòng cùng chăm một bé thú: cho ăn, tắm, chơi cùng. Chăm khéo thì bé lớn nhanh, đây là trò hợp tác.", hidden: true },
  { id: "duathu", name: "Đua thú", min: 2, max: 8, desc: "Mỗi người một bé thú, bấm đúng nhịp để chạy thật nhanh về đích.", hidden: true },
  { id: "phao", name: "Bắn pháo", min: 2, max: 4, minHumans: 1, desc: "Canh góc, canh gió, giữ lực để bắn pháo phá địa hình và hạ đối thủ. Chơi đơn hoặc đôi 2v2 với 6 nhân vật, thiếu người thì thêm máy." },
  { id: "bom", name: "Chuyền bom", min: 2, max: 5, desc: "Cầm bom thì chạy đuổi chạm người khác để chuyền đi. Ngòi hết thì nổ, càng về cuối bom càng nhanh nổ. Ai sống sót cuối cùng thì thắng." },
  { id: "bong", name: "Bóng đá mini", min: 2, max: 6, desc: "Bóng đá thời gian thực 1v1, 2v2, 3v3: chạy, dắt bóng, giữ nút để sút mạnh. Hết giờ hòa thì đá bàn thắng vàng." },
  { id: "sansap", name: "Sàn sập", min: 2, max: 8, desc: "4–5 tầng sàn lục giác, chạm chân vào ô nào ô đó sáng trắng rồi sập. Nhảy lò cò để tiết kiệm sàn, rơi khỏi tầng cuối là thua. Ai trụ lại cuối cùng thì thắng vòng." },
  { id: "gian", name: "Gián điệp", min: 3, max: 8, desc: "Ai cũng biết mình đang ở đâu, trừ gián điệp. Hỏi qua hỏi lại để lật mặt kẻ giả danh, còn gián điệp thì nghe ngóng để đoán ra địa điểm." },
  { id: "xidach", name: "Xì dách", min: 2, max: 6, desc: "Xì dách kiểu Việt: cái xoay vòng, rút tới 5 lá, dưới 16 là non, quá 21 là quắc. Xì bàn, xì dách thắng ngay, ngũ linh ăn gấp đôi. Cược chip ảo, ai nhiều chip nhất thì thắng." },
  { id: "vodai", name: "Võ đài", min: 2, max: 8, desc: "Đối kháng 1v1 nhìn ngang: 4 võ sĩ bóng đen, đỡ đòn, phản đòn, combo, kỹ năng và tuyệt chiêu. Phòng đông thì người thắng ở lại, người khác xếp hàng thách đấu. Chơi bằng bàn phím trên máy tính." },
];

export const VISIBLE_GAMES = GAMES.filter((g) => !g.hidden);

export const ROOM_CODE_LEN = 6;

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
  /** Newcomers are turned away; people already in the room can still come back. */
  locked: boolean;
  /** Listed on the home page while it waits for players. */
  public: boolean;
}

/** What the home page may know about a public room that waits for players. */
export interface PublicRoom {
  code: string;
  game: GameId;
  host: string;
  n: number;
  max: number;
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
  /** Join a public room waiting for this game, or open one. */
  | { t: "quick"; name: string; token: string; game: GameId }
  | { t: "chat"; text: string }
  | { t: "pick"; game: GameId }
  | { t: "start" }
  | { t: "end" }
  | { t: "leave" }
  | { t: "lock"; on: boolean }
  | { t: "public"; on: boolean }
  | { t: "kick"; id: string }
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

export interface CaNguaTarget {
  to: number;
  kick?: boolean;
}

export interface CaNguaMove {
  n: number;
  seat: number;
  h: number;
  from: number;
  to: number;
  kicked: { seat: number; h: number }[];
  extraTurn: boolean;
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
  targets?: Record<number, CaNguaTarget>;
  lastMove?: CaNguaMove | null;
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

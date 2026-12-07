// Board and cards of Cờ tỷ phú. Pure data: the client imports it too.

export type Square =
  | { kind: "go" | "jail" | "rest" | "gojail"; name: string }
  | { kind: "land"; name: string; group: number; price: number }
  | { kind: "station"; name: string; price: number }
  | { kind: "card"; name: string; deck: Deck };

export type Deck = "cohoi" | "khivan";

const land = (name: string, group: number, price: number): Square => ({ kind: "land", name, group, price });
const station = (name: string): Square => ({ kind: "station", name, price: 200 });
const card = (deck: Deck): Square => ({ kind: "card", name: deck === "cohoi" ? "Cơ hội" : "Khí vận", deck });

export const BOARD: Square[] = [
  { kind: "go", name: "Xuất phát" },
  land("Cà Mau", 0, 60), land("Hà Giang", 0, 80), card("cohoi"), land("Buôn Ma Thuột", 1, 100), station("Ga Lào Cai"), land("Cần Thơ", 1, 120),
  { kind: "jail", name: "Thăm tù" },
  land("Vũng Tàu", 2, 140), land("Quy Nhơn", 2, 160), card("khivan"), land("Đà Lạt", 3, 180), station("Ga Vinh"), land("Nha Trang", 3, 200),
  { kind: "rest", name: "Quán nước" },
  land("Hội An", 4, 220), land("Huế", 4, 240), card("cohoi"), land("Hạ Long", 5, 260), station("Ga Tuy Hòa"), land("Hải Phòng", 5, 280),
  { kind: "gojail", name: "Vào tù" },
  land("Phú Quốc", 6, 300), card("khivan"), land("Đà Nẵng", 6, 320), station("Ga Biên Hòa"), land("Hà Nội", 7, 360), land("Sài Gòn", 7, 400),
];

export const SIZE = BOARD.length;
export const JAIL = 7;
export const START_CASH = 1000;
/** One die walks 3.5 squares a turn, half of what two dice did, so the salary is doubled to keep income per turn the same. */
export const GO_CASH = 400;
export const JAIL_FINE = 50;
/** Highest building level: two houses, then a hotel. */
export const MAX_LEVEL = 3;
export const LEVEL_NAMES = ["đất trống", "1 nhà", "2 nhà", "khách sạn"];
/** Rounds played before the richest player wins, by number of players. */
export const ROUNDS: Record<number, number> = { 2: 30, 3: 24, 4: 20, 5: 16, 6: 14 };

const RENT_RATE = [0.3, 1, 2, 3.5];
const round10 = (x: number) => Math.round(x / 10) * 10;

export const buildCost = (price: number) => price / 2;
/** What it takes to buy a rival's land off them: half again what they paid for land and houses. */
export const buybackCost = (price: number, level: number) => round10((price + level * buildCost(price)) * 1.5);

/** Rent of a land at a building level; owning the whole colour group doubles it. */
export function landRent(price: number, level: number, wholeGroup: boolean): number {
  return round10(price * RENT_RATE[level]) * (wholeGroup ? 2 : 1);
}

export function stationRent(owned: number): number {
  return 50 * 2 ** (owned - 1);
}

export type Effect =
  | { k: "cash"; v: number }
  /** Positive: every other player pays you. Negative: you pay every other player. */
  | { k: "each"; v: number }
  | { k: "goto"; sq: number }
  | { k: "back"; v: number }
  | { k: "station" }
  | { k: "jail" }
  | { k: "pass" }
  /** Pay this much for every building level you own. */
  | { k: "repair"; v: number };

export interface Card {
  text: string;
  fx: Effect;
}

const at = (name: string) => BOARD.findIndex((s) => s.name === name);

export const CARDS: Record<Deck, Card[]> = {
  cohoi: [
    { text: "Trúng vé số kiến thiết. Nhận 150tr.", fx: { k: "cash", v: 150 } },
    { text: "Bán được mẻ cà phê giá cao. Nhận 100tr.", fx: { k: "cash", v: 100 } },
    { text: "Vượt đèn đỏ bị thổi phạt. Nộp 50tr.", fx: { k: "cash", v: -50 } },
    { text: "Xe hỏng giữa đường. Trả 80tr tiền sửa.", fx: { k: "cash", v: -80 } },
    { text: "Về thẳng ô Xuất phát và nhận lương.", fx: { k: "goto", sq: 0 } },
    { text: "Đi du lịch Hạ Long. Qua Xuất phát thì nhận lương.", fx: { k: "goto", sq: at("Hạ Long") } },
    { text: "Kịp chuyến tàu đêm: tới nhà ga gần nhất phía trước.", fx: { k: "station" } },
    { text: "Đi lạc đường. Lùi 3 ô.", fx: { k: "back", v: 3 } },
    { text: "Bị tạm giữ để điều tra. Vào tù ngay.", fx: { k: "jail" } },
    { text: "Thẻ bảo lãnh: giữ lại, dùng để ra tù không mất tiền.", fx: { k: "pass" } },
    { text: "Sinh nhật bạn! Mỗi người chơi mừng bạn 30tr.", fx: { k: "each", v: 30 } },
    { text: "Bão về, phải sửa nhà. Trả 40tr cho mỗi cấp nhà bạn có.", fx: { k: "repair", v: 40 } },
  ],
  khivan: [
    { text: "Nhận lì xì Tết 100tr.", fx: { k: "cash", v: 100 } },
    { text: "Được mùa lúa. Nhận 120tr.", fx: { k: "cash", v: 120 } },
    { text: "Thắng giải hội làng. Nhận 80tr.", fx: { k: "cash", v: 80 } },
    { text: "Được hoàn thuế 50tr.", fx: { k: "cash", v: 50 } },
    { text: "Đóng học phí cho con. Trả 100tr.", fx: { k: "cash", v: -100 } },
    { text: "Đóng viện phí. Trả 60tr.", fx: { k: "cash", v: -60 } },
    { text: "Khao cả xóm trà sữa. Trả mỗi người chơi 20tr.", fx: { k: "each", v: -20 } },
    { text: "Cả xóm góp tiền mừng tân gia. Mỗi người chơi đưa bạn 25tr.", fx: { k: "each", v: 25 } },
    { text: "Vào Sài Gòn lập nghiệp. Qua Xuất phát thì nhận lương.", fx: { k: "goto", sq: at("Sài Gòn") } },
    { text: "Về quê ăn Tết: về ô Xuất phát và nhận lương.", fx: { k: "goto", sq: 0 } },
    { text: "Gây rối trật tự. Vào tù ngay.", fx: { k: "jail" } },
    { text: "Thẻ bảo lãnh: giữ lại, dùng để ra tù không mất tiền.", fx: { k: "pass" } },
  ],
};

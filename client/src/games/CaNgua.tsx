import type { CaNguaView } from "../../../shared/protocol.ts";
import { type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";

const HUES = ["#ff5a4e", "#2f80ed", "#f5a623", "#17a673"];
const C = 40;

// The shared ring as [row, col] on a 15x15 grid, starting at colour 0's start cell.
const RING: [number, number][] = [];
{
  const run = (r: number, c: number, dr: number, dc: number, n: number) => {
    for (let i = 0; i < n; i++) RING.push([r + dr * i, c + dc * i]);
  };
  run(6, 1, 0, 1, 5); run(5, 6, -1, 0, 6); run(0, 7, 0, 1, 2);
  run(1, 8, 1, 0, 5); run(6, 9, 0, 1, 6); run(7, 14, 1, 0, 2);
  run(8, 13, 0, -1, 5); run(9, 8, 1, 0, 6); run(14, 7, 0, -1, 2);
  run(13, 6, -1, 0, 5); run(8, 5, 0, -1, 6); run(7, 0, -1, 0, 2);
}
// Home lanes, outermost cell first, then the cell in the middle where a horse is home.
const LANE: [number, number][][] = [
  [1, 2, 3, 4, 5, 6].map((c) => [7, c]),
  [1, 2, 3, 4, 5, 6].map((r) => [r, 7]),
  [13, 12, 11, 10, 9, 8].map((c) => [7, c]),
  [13, 12, 11, 10, 9, 8].map((r) => [r, 7]),
];
const STABLE: [number, number][] = [[0, 0], [0, 9], [9, 9], [9, 0]];
const SLOT: [number, number][] = [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]];
const NUDGE: [number, number][] = [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]];

function spot(color: number, pos: number, h: number): [number, number] {
  if (pos < 0) return [STABLE[color][0] + SLOT[h][0], STABLE[color][1] + SLOT[h][1]];
  if (pos <= 50) return RING[(color * 13 + pos) % 52];
  const [r, c] = LANE[color][pos - 51];
  return pos === 56 ? [r + NUDGE[h][1], c + NUDGE[h][0]] : [r, c];
}

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

function Die({ n, roll }: { n: number; roll: number }) {
  return (
    <svg key={roll} viewBox="0 0 60 60" className="die">
      <rect x="2" y="2" width="56" height="56" rx="12" />
      {PIPS[n].map(([r, c], i) => <circle key={i} cx={15 + c * 15} cy={15 + r * 15} r="5.5" />)}
    </svg>
  );
}

export function CaNgua({ view, room, me }: GameProps<CaNguaView>) {
  const seat = view.order.indexOf(view.turn);
  const myTurn = view.turn === me && !view.result;
  return (
    <div className="cangua">
      {!view.result && (
        <TurnBar room={room} me={me} turn={view.turn} color={HUES[view.colors[seat]]}>
          <span className="muted">{view.phase === "roll" ? "đổ xúc xắc" : "chọn ngựa để đi"}</span>
        </TurnBar>
      )}
      <div className="boardwrap">
        <svg viewBox={`0 0 ${15 * C} ${15 * C}`} className="ludo">
          <rect width={15 * C} height={15 * C} rx="18" className="bg" />
          {STABLE.map(([r, c], color) => {
            const i = view.colors.indexOf(color);
            return (
              <g key={color} opacity={i < 0 ? 0.25 : 1}>
                <rect x={c * C + 6} y={r * C + 6} width={6 * C - 12} height={6 * C - 12} rx="22" fill={HUES[color]} />
                <rect x={c * C + 34} y={r * C + 34} width={6 * C - 68} height={6 * C - 68} rx="14" fill="#fffaf0" />
                {i >= 0 && (
                  <text x={(c + 3) * C} y={r * C + 25} className="owner">{nameOf(room, view.order[i])}</text>
                )}
              </g>
            );
          })}
          {RING.map(([r, c], i) => (
            <rect key={i} x={c * C + 2} y={r * C + 2} width={C - 4} height={C - 4} rx="8" className="cell" style={i % 13 === 0 ? { fill: HUES[i / 13], opacity: 0.55 } : undefined} />
          ))}
          {LANE.map((cells, color) =>
            cells.map(([r, c], i) => (
              <rect key={`${color}-${i}`} x={c * C + 2} y={r * C + 2} width={C - 4} height={C - 4} rx="8" fill={HUES[color]} opacity={i === 5 ? 0.9 : 0.45} />
            )),
          )}
          <rect x={7 * C + 4} y={7 * C + 4} width={C - 8} height={C - 8} rx="8" fill="#fffaf0" />
          {view.horses.flatMap((hs, i) =>
            hs.map((pos, h) => {
              const [r, c] = spot(view.colors[i], pos, h);
              const can = myTurn && view.phase === "move" && view.order[i] === me && view.legal.includes(h);
              return (
                <g
                  key={`${i}-${h}`}
                  className={`horse ${can ? "can" : ""}`}
                  style={{ transform: `translate(${(c + 0.5) * C}px, ${(r + 0.5) * C}px)` }}
                  onClick={can ? () => net.act({ k: "move", h }) : undefined}
                >
                  <circle r={pos === 56 ? 9 : 15} fill={HUES[view.colors[i]]} />
                  {pos !== 56 && <text y="5">{h + 1}</text>}
                </g>
              );
            }),
          )}
        </svg>
        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>
      {!view.result && (
        <div className="row center dierow">
          {view.lastRoll && (
            <>
              <Die n={view.lastRoll.die} roll={view.lastRoll.n} />
              <span className="muted">{view.lastRoll.by === me ? "Bạn" : nameOf(room, view.lastRoll.by)} đổ được {view.lastRoll.die}</span>
            </>
          )}
          {myTurn && view.phase === "roll" && <button className="btn primary big" onClick={() => net.act({ k: "roll" })}>Đổ xúc xắc</button>}
          {myTurn && view.phase === "move" && <span>Chọn con ngựa đang nhấp nháy.</span>}
        </div>
      )}
      <p className="muted center">Đổ được 1 hoặc 6 mới ra quân. Đổ được 6 thì được đổ thêm lượt. Đi trúng ô có ngựa đối thủ là đá nó về chuồng.</p>
    </div>
  );
}

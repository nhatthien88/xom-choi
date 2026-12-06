import type { GianhDatView } from "../../../shared/protocol.ts";
import { COLORS, type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";

const S = 30;
const hexPoints = [...Array(6)].map((_, i) => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return `${(S * 0.94 * Math.cos(a)).toFixed(2)},${(S * 0.94 * Math.sin(a)).toFixed(2)}`;
}).join(" ");

export function GianhDat({ view, room, me }: GameProps<GianhDatView>) {
  const myTurn = view.turn === me && !view.result;
  const span = S * Math.sqrt(3) * (view.radius + 0.6);
  const tall = S * 1.5 * view.radius + S * 1.1;
  const flipped = new Set(view.flipped.map(([q, r]) => `${q},${r}`));
  return (
    <div className="gianhdat">
      {!view.result && <TurnBar room={room} me={me} turn={view.turn} color={COLORS[view.order.indexOf(view.turn)]} />}
      <div className="scoreline">
        {view.order.map((id, i) => (
          <span key={id} style={{ borderColor: COLORS[i] }} className={view.turn === id && !view.result ? "ok" : ""}>
            <i className="dot" style={{ background: COLORS[i] }} /> {nameOf(room, id)} <b>{view.counts[i]}</b>
          </span>
        ))}
      </div>
      <div className="boardwrap">
        <svg viewBox={`${-span} ${-tall} ${span * 2} ${tall * 2}`} className="hexboard">
          {view.cells.map(([q, r, o]) => {
            const x = S * Math.sqrt(3) * (q + r / 2);
            const y = S * 1.5 * r;
            const k = `${q},${r}`;
            const can = myTurn && o === -1;
            const isLast = view.last?.[0] === q && view.last?.[1] === r;
            return (
              <g key={k} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
                <polygon
                  points={hexPoints}
                  className={`hex ${o === -2 ? "rock" : o === -1 ? "empty" : "own"} ${can ? "can" : ""} ${flipped.has(k) ? "flip" : ""}`}
                  style={o >= 0 ? { fill: COLORS[o] } : undefined}
                  onClick={can ? () => net.act({ k: "place", q, r }) : undefined}
                />
                {isLast && <circle r={5} className="lastdot" />}
              </g>
            );
          })}
        </svg>
        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>
      <p className="muted center">Đặt một ô trống. Ô đối thủ nằm cạnh ô vừa đặt sẽ đổi sang màu bạn khi có ít nhất 2 ô của bạn kề nó và nhiều hơn số ô cùng màu kề nó.</p>
    </div>
  );
}

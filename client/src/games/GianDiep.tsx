import { useEffect, useState } from "react";
import type { GianEnd, GianView } from "../../../server/games/gian.ts";
import { Avatar, COLORS, type GameProps, nameOf, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import "./gian.css";

const HAT = "M4 15h24M8 15l2-8c.4-1.4 1.8-2 3-1.5l3 1 3-1c1.2-.5 2.6.1 3 1.5l2 8M9 21a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0M16 21a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0";

export function GianDiepIcon() {
  return <path d={HAT} />;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function GianDiep({ view, room, me }: GameProps<GianView>) {
  const secs = useSecondsLeft();
  const [hidden, setHidden] = useState(false);
  const [mode, setMode] = useState<"ask" | "accuse">("ask");
  const [guessing, setGuessing] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [showPlaces, setShowPlaces] = useState(false);
  const seated = view.order.includes(me);
  const isHost = room.host === me;
  const over = view.phase === "over";
  const who = (id: string) => (id === me ? "Bạn" : nameOf(room, id));
  const colorOf = (id: string) => COLORS[Math.max(0, room.players.findIndex((p) => p.id === id)) % COLORS.length];
  const spy = view.me?.spy === true;
  const closeGuess = () => (setGuessing(false), setPending(null));
  useEffect(() => {
    if (over) closeGuess();
  }, [over]);

  if (view.phase === "setup") {
    const n = view.order.length;
    return (
      <div className="gian">
        <div className="gian-bar">
          <svg className="gian-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><GianDiepIcon /></svg>
          <div className="gian-bar-text"><strong>Gián điệp</strong><span>{isHost ? "Chọn luật cho ván này" : "Chủ phòng đang chọn luật"}</span></div>
          <span className="secs">{clock(secs)}</span>
        </div>
        <div className="gian-card gian-setup">
          <h3>Thời gian thảo luận</h3>
          <div className="gian-seg">
            {[5, 6, 7, 8].map((m) => (
              <button key={m} className={`btn ${view.minutes === m ? "on" : ""}`} disabled={!isHost} onClick={() => net.act({ k: "set", minutes: m })}>{m} phút</button>
            ))}
          </div>
          <h3>Số gián điệp</h3>
          <div className="gian-seg">
            {[1, 2].map((k) => (
              <button key={k} className={`btn ${view.spies === k ? "on" : ""}`} disabled={!isHost || (k === 2 && n < 7)} onClick={() => net.act({ k: "set", spies: k })}>{k} gián điệp</button>
            ))}
          </div>
          {n < 7 && <p className="muted">Từ 7 người trở lên mới chọn được 2 gián điệp.</p>}
          <ul className="gian-rules">
            <li>Mỗi người nhận một thẻ: địa điểm và vai của mình. Gián điệp không biết địa điểm.</li>
            <li>Lần lượt hỏi nhau trong khung chat, trả lời sao cho người cùng phe hiểu mà gián điệp không đoán ra.</li>
            <li>Bất kỳ lúc nào cũng có thể tố cáo một người. Quá nửa đồng ý thì lật bài.</li>
            <li>Gián điệp có thể đoán địa điểm bất kỳ lúc nào: đúng thì thắng ngay, sai thì thua.</li>
          </ul>
          {isHost ? (
            <button className="btn primary big" onClick={() => net.act({ k: "begin" })}>Chia thẻ</button>
          ) : (
            <p className="muted center">Chờ chủ phòng chia thẻ…</p>
          )}
        </div>
      </div>
    );
  }

  const turn = view.ask.to ?? view.ask.from;
  const turnAway = !room.players.find((p) => p.id === turn)?.online;
  const myTurn = view.phase === "play" && seated && (turn === me || turnAway);
  const canAccuse = view.phase === "play" && seated && !view.accused.includes(me);
  const accusing = mode === "accuse" && canAccuse;
  const vote = view.vote;
  const myFinal = view.final?.[me];

  let targets: string[] = [];
  let send = (_id: string) => {};
  if (view.phase === "final" && seated) {
    targets = view.order.filter((id) => id !== me);
    send = (id) => net.act({ k: "vote", id });
  } else if (accusing) {
    targets = view.order.filter((id) => id !== me);
    send = (id) => {
      net.act({ k: "accuse", id });
      setMode("ask");
    };
  } else if (myTurn) {
    targets = view.order.filter((id) => id !== me && !(turn === me && view.ask.to && id === view.ask.from && view.order.length > 2));
    send = (id) => net.act({ k: "ask", id });
  }

  const title = over ? (view.winner === "spy" ? "Gián điệp thắng!" : "Dân thường thắng!") : view.phase === "accuse" ? "Tố cáo!" : view.phase === "final" ? "Bỏ phiếu cuối" : "Thảo luận";
  const sub = over
    ? endText(view.end, who, view.places)
    : view.phase === "accuse" && vote
      ? `${who(vote.by)} tố cáo ${who(vote.who)}`
      : view.phase === "final"
        ? `${Object.keys(view.final ?? {}).length}/${view.order.length} người đã chọn`
        : `${view.spies} gián điệp đang ẩn mình`;

  return (
    <div className="gian">
      <div className={`gian-bar gian-bar-${view.phase}`}>
        <svg className="gian-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><GianDiepIcon /></svg>
        <div className="gian-bar-text"><strong>{title}</strong><span>{sub}</span></div>
        {!over && <span className={`secs ${secs <= 10 ? "low" : ""}`}>{view.phase === "play" ? clock(secs) : `${secs}s`}</span>}
      </div>

      {view.me && (
        <div className={`gian-card gian-me ${hidden ? "gian-me-hidden" : spy ? "gian-me-spy" : ""}`} onClick={() => setHidden(!hidden)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setHidden(!hidden))} tabIndex={0} role="button" aria-label={hidden ? "Hiện thẻ" : "Che thẻ"}>
          {hidden ? (
            <strong>Thẻ của bạn đang úp — chạm để xem</strong>
          ) : spy ? (
            <>
              <small>Thẻ của bạn</small>
              <strong>Bạn là GIÁN ĐIỆP</strong>
              <span>Không ai cho bạn biết địa điểm. Nghe ngóng, trả lời khéo và đoán ra nơi này.</span>
            </>
          ) : (
            <>
              <small>Địa điểm</small>
              <strong>{view.place !== undefined ? view.places[view.place] : "?"}</strong>
              <span>Vai của bạn: <b>{view.me.spy ? "" : view.me.role}</b></span>
            </>
          )}
          <em className="gian-flip">{hidden ? "Hiện" : "Úp thẻ"}</em>
        </div>
      )}
      {!seated && !over && <p className="muted center">Bạn đang xem. Khán giả không được biết địa điểm.</p>}

      {!over && view.phase !== "accuse" && (
        <div className={`gian-ask ${myTurn && !accusing ? "gian-ask-me" : ""}`} role="status">
          {view.ask.to ? (
            <>
              <Avatar p={{ name: nameOf(room, view.ask.from) }} color={colorOf(view.ask.from)} />
              <b>{who(view.ask.from)}</b> <span className="gian-arrow">hỏi →</span>
              <Avatar p={{ name: nameOf(room, view.ask.to) }} color={colorOf(view.ask.to)} />
              <b>{who(view.ask.to)}</b>
            </>
          ) : (
            <>
              <Avatar p={{ name: nameOf(room, view.ask.from) }} color={colorOf(view.ask.from)} />
              <b>{who(view.ask.from)}</b> <span>đang chọn người để hỏi</span>
            </>
          )}
        </div>
      )}

      {vote && view.phase === "accuse" && (
        <div className="gian-card gian-vote">
          <p>
            <b>{who(vote.by)}</b> cho rằng <b>{who(vote.who)}</b> là gián điệp. Cần quá nửa ({Math.floor((view.order.length - 1) / 2) + 1}/{view.order.length - 1}) đồng ý để lật bài.
          </p>
          <div className="gian-tally">
            <span className="yes">Đồng ý {vote.yes.length}</span>
            <span className="no">Không {vote.no.length}</span>
          </div>
          {seated && me !== vote.who && me !== vote.by ? (
            <div className="row center">
              <button className={`btn ${vote.yes.includes(me) ? "on" : ""}`} onClick={() => net.act({ k: "vote", yes: true })}>Đồng ý lật bài</button>
              <button className={`btn ${vote.no.includes(me) ? "on" : ""}`} onClick={() => net.act({ k: "vote", yes: false })}>Không</button>
            </div>
          ) : (
            <p className="muted center">{me === vote.who ? "Bạn đang bị tố cáo! Hãy thanh minh trong khung chat." : me === vote.by ? "Bạn đã đồng ý. Chờ mọi người bỏ phiếu." : "Bạn đang xem."}</p>
          )}
          <p className="muted center">Đồng hồ thảo luận tạm dừng ở {clock(Math.ceil((view.paused ?? 0) / 1000))}.</p>
        </div>
      )}

      {!over && seated && (
        <p className={`gian-prompt ${targets.length ? "gian-prompt-act" : ""}`}>
          {view.phase === "final"
            ? myFinal ? `Bạn nghi ${who(myFinal)}. Có thể đổi cho tới khi đủ phiếu.` : "Chạm vào người bạn nghi là gián điệp."
            : accusing ? "Chạm vào người bạn muốn tố cáo." : myTurn ? turn !== me ? `${who(turn)} đang vắng, bạn hỏi thay: chạm vào một người.` : "Tới lượt bạn hỏi: chạm vào một người rồi hỏi trong khung chat." : view.ask.to === me ? "Bạn đang được hỏi, trả lời trong khung chat." : view.phase === "play" ? "Nghe kỹ câu hỏi và câu trả lời trong chat." : ""}
        </p>
      )}

      <div className="gian-grid">
        {view.order.map((id) => {
          const can = targets.includes(id);
          const picks = view.final ? Object.keys(view.final).filter((v) => view.final![v] === id) : [];
          const isSpy = view.spyIds?.includes(id);
          return (
            <button key={id} className={`gian-player ${can ? "gian-can" : ""} ${accusing && can ? "gian-can-accuse" : ""} ${myFinal === id ? "gian-chosen" : ""} ${isSpy ? "gian-spy" : ""} ${turn === id && view.phase === "play" ? "gian-turn" : ""}`} disabled={!can} onClick={() => send(id)}>
              <Avatar p={{ name: nameOf(room, id) }} color={colorOf(id)} />
              <span className="gian-name">{nameOf(room, id)}{id === me && <i> (bạn)</i>}</span>
              <span className="gian-tags">
                {view.ask.from === id && view.ask.to && !over && <span className="gian-tag">Đang hỏi</span>}
                {view.ask.to === id && !over && <span className="gian-tag gian-tag-ans">Đang trả lời</span>}
                {view.accused.includes(id) && !over && <span className="gian-tag gian-tag-muted">Đã tố cáo</span>}
                {vote?.who === id && <span className="gian-tag gian-tag-spy">Bị tố cáo</span>}
                {over && (isSpy ? <span className="gian-tag gian-tag-spy">Gián điệp</span> : <span className="gian-tag gian-tag-ans">{view.roles?.[id]}</span>)}
                {picks.length > 0 && <span className="gian-tag gian-tag-spy">{picks.length} phiếu</span>}
              </span>
            </button>
          );
        })}
      </div>

      {!over && seated && (view.phase === "play" || spy) && (
        <div className="gian-actions">
          {view.phase === "play" && (
            <button className={`btn ${accusing ? "on" : ""}`} disabled={!canAccuse} onClick={() => setMode(accusing ? "ask" : "accuse")}>
              {!canAccuse ? "Đã dùng lượt tố cáo" : accusing ? "Hủy tố cáo" : "Tố cáo"}
            </button>
          )}
          {spy && <button className="btn primary" onClick={() => setGuessing(true)}>Đoán địa điểm</button>}
        </div>
      )}

      {over && (
        <div className="gian-card gian-over">
          <p>Địa điểm: <b>{view.place !== undefined ? view.places[view.place] : "?"}</b></p>
          <ol className="gian-result">
            {view.result?.map((r) => (
              <li key={r.id} className={r.id === me ? "me" : ""}><span>{nameOf(room, r.id)}</span><small>{r.note}</small><b>+{r.points}</b></li>
            ))}
          </ol>
          {isHost ? (
            <div className="row center">
              <button className="btn primary" onClick={() => net.send({ t: "start" })}>Ván tiếp theo</button>
              <button className="btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
            </div>
          ) : (
            <p className="muted center">Chờ chủ phòng mở ván tiếp theo. Điểm được cộng dồn qua các ván.</p>
          )}
        </div>
      )}

      <button className="gian-places-toggle" onClick={() => setShowPlaces(!showPlaces)} aria-expanded={showPlaces}>
        {showPlaces ? "Ẩn" : "Xem"} danh sách {view.places.length} địa điểm
      </button>
      {showPlaces && (
        <ul className="gian-places">
          {view.places.map((p, i) => <li key={p} className={view.place === i && !spy ? "on" : ""}>{p}</li>)}
        </ul>
      )}

      {view.spies === 2 && <p className="muted center">Có 2 gián điệp, họ không biết nhau. Lật trúng 1 gián điệp hoặc 1 gián điệp đoán sai là cả phe gián điệp thua.</p>}
      <p className="muted center">Gián điệp thắng: +2 (đoán đúng địa điểm: +4). Dân thường thắng: +1, người tố cáo đúng +2.</p>

      {guessing && spy && !over && (
        <div className="gian-sheet" onClick={closeGuess}>
          <div className="gian-sheet-body" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Đoán địa điểm">
            <div className="gian-sheet-head">
              <strong>Đoán địa điểm</strong>
              <button className="btn small ghost" onClick={closeGuess}>Đóng</button>
            </div>
            <p className="muted">Chỉ được đoán một lần: đúng thì thắng ngay, sai thì thua.</p>
            {pending !== null && (
              <div className="gian-confirm">
                <button className="btn primary" onClick={() => (net.act({ k: "guess", place: pending }), closeGuess())}>Chắc chắn đoán {view.places[pending]}</button>
                <button className="btn ghost" onClick={() => setPending(null)}>Thôi</button>
              </div>
            )}
            <ul className="gian-places gian-places-pick">
              {view.places.map((p, i) => (
                <li key={p} className={pending === i ? "on" : ""}>
                  <button onClick={() => setPending(i)}>{p}</button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function endText(e: GianEnd | undefined, who: (id: string) => string, places: string[]): string {
  if (!e) return "";
  if (e.k === "caught") return `${who(e.who)} bị lật mặt là gián điệp.`;
  if (e.k === "wrong") return `Cả phòng lật nhầm ${who(e.who)}.`;
  if (e.k === "guess") return `${who(e.spy)} đoán "${places[e.place]}": ${e.right ? "đúng!" : "sai!"}`;
  return "Hết giờ mà không bắt được gián điệp.";
}

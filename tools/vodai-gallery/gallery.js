(async () => {
  // Art nằm trong client/public/vodai; mở trang qua server tĩnh chạy ở gốc repo (vd. `npx serve .`).
  const BASE = "../../client/public/vodai/";
  const M = await (await fetch(BASE + "manifest.json")).json();
  const imgs = {};
  const load = (src) => imgs[src] || (imgs[src] = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = BASE + src; }));
  const $ = (id) => document.getElementById(id);
  const opt = { bones: false, anim: true, flip: false };
  for (const k of Object.keys(opt)) $(k).onchange = (e) => { opt[k] = e.target.checked; };
  opt.anim = $("anim").checked;

  const chars = Object.entries(M.characters);
  const loaded = {};
  for (const [id, ch] of chars) {
    loaded[id] = {};
    for (const p of Object.values(ch.parts)) loaded[id][p.id] = await load(p.file);
  }

  function pose(ch, t) {
    const base = ch.poses.guard, b = Math.sin(t * 2.4);
    if (!opt.anim) return base;
    return { ...base, root: [base.root[0], base.root[1] + b * 2.5], torso: base.torso + b * 1.5, head: base.head - b, upperArmL: base.upperArmL + b * 2, upperArmR: base.upperArmR + b * 2, tails: (base.tails || 0) + Math.sin(t * 5) * 8, cape: (base.cape || 0) + Math.sin(t * 3) * 3, scarf: (base.scarf || 0) + Math.sin(t * 5) * 7, sash: (base.sash || 0) + Math.sin(t * 4) * 4 };
  }

  // Draws a character with feet at (x, y). Returns nothing.
  function drawChar(ctx, id, x, y, scale, flip, t) {
    const ch = M.characters[id], P = ch.parts, ps = pose(ch, t), mats = {};
    const mat = (pid) => {
      if (mats[pid]) return mats[pid];
      const p = P[pid];
      const m = p.parent ? DOMMatrix.fromMatrix(mat(p.parent)) : new DOMMatrix().translate(x, y).scale(flip ? -scale : scale, scale).translate(ps.root[0], ps.root[1]);
      m.translateSelf(p.attach[0], p.attach[1]).rotateSelf(ps[pid] || 0);
      return (mats[pid] = m);
    };
    for (const pid of ch.drawOrder) {
      const p = P[pid];
      ctx.setTransform(mat(pid));
      ctx.drawImage(loaded[id][pid], -p.pivot[0], -p.pivot[1]);
    }
    if (opt.bones) {
      for (const pid of ch.drawOrder) {
        const p = P[pid];
        ctx.setTransform(mat(pid));
        ctx.strokeStyle = "rgba(0,255,140,.9)"; ctx.lineWidth = 1.5;
        ctx.strokeRect(-p.pivot[0], -p.pivot[1], p.size[0], p.size[1]);
        if (p.length) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, p.length); ctx.stroke(); }
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const charCanvases = chars.map(([id, ch]) => {
    const card = document.createElement("div"); card.className = "card";
    const c = document.createElement("canvas"); c.width = 440; c.height = 380;
    card.append(c);
    card.insertAdjacentHTML("beforeend", `<b style="color:${ch.color}">${ch.name}</b><small>${id} · ${Object.keys(ch.parts).length} bộ phận · <a href="${BASE + ch.preview}" style="color:#8790a6">guard.svg</a></small>`);
    $("chars").append(card);
    return [id, c];
  });

  for (const [id, ch] of chars) {
    const card = document.createElement("div"); card.className = "card parts"; card.style.maxWidth = "560px";
    card.innerHTML = `<b style="color:${ch.color}">${ch.name}</b><br>` + [...new Set(Object.values(ch.parts).map((p) => p.file))].map((f) => `<img src="${BASE + f}" title="${f}">`).join("");
    $("parts").append(card);
  }

  for (const [, ch] of chars) $("portraits").insertAdjacentHTML("beforeend", `<div class="card"><img src="${BASE + ch.portrait}" width="200" height="267"><small>${ch.name}</small></div>`);

  const stageCanvases = [];
  for (const [sid, st] of Object.entries(M.stages)) {
    const layers = await Promise.all(st.layers.map((l) => load(l.file)));
    const card = document.createElement("div"); card.className = "card stage";
    const c = document.createElement("canvas"); c.width = st.size[0]; c.height = st.size[1];
    card.append(c); card.insertAdjacentHTML("beforeend", `<small>${st.name} (${sid})</small>`);
    $("stages").append(card);
    stageCanvases.push({ c, st, layers, pair: [chars[stageCanvases.length % 4][0], chars[(stageCanvases.length + 1) % 4][0]] });
  }

  const fxFiles = [...M.fx.hitspark.frames, M.fx.block.file, ...M.fx.dust.frames, M.fx.ko.file, ...chars.flatMap(([, ch]) => [ch.fx.slash, ch.fx.wave])];
  for (const f of fxFiles) $("fx").insertAdjacentHTML("beforeend", `<div class="card"><img src="${BASE + f}"><small>${f.replace("fx/", "")}</small></div>`);

  function frame(ms) {
    const t = ms / 1000;
    for (const [id, c] of charCanvases) {
      const ctx = c.getContext("2d"); ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = "rgba(0,0,0,.4)"; ctx.beginPath(); ctx.ellipse(opt.flip ? 270 : 170, 350, 80, 8, 0, 0, 7); ctx.fill();
      drawChar(ctx, id, opt.flip ? 270 : 170, 350, 1, opt.flip, t);
    }
    for (const { c, st, layers, pair } of stageCanvases) {
      const ctx = c.getContext("2d"), cam = Math.sin(t * 0.3) * 40;
      const W = c.width, H = c.height, pad = 0.03;
      ctx.clearRect(0, 0, W, H);
      st.layers.forEach((l, i) => {
        if (l.front) return;
        if (l.parallax === 1) ctx.drawImage(layers[i], 0, 0);
        else ctx.drawImage(layers[i], cam * (1 - l.parallax) - W * pad, -H * pad, W * (1 + 2 * pad), H * (1 + 2 * pad));
      });
      drawChar(ctx, pair[0], 560, st.groundY, 1.1, false, t);
      drawChar(ctx, pair[1], 1040, st.groundY, 1.1, true, t + 1);
      st.layers.forEach((l, i) => { if (l.front) ctx.drawImage(layers[i], -cam * (l.parallax - 1), 0); });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

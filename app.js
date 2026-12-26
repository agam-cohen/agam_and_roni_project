/* Flight Delay Explorer — D3 v7. Data: pre-aggregated, additive counts (see prep/build_tables.py). */
{
const $ = s => document.querySelector(s);
const fmt = d3.format(",");
const f1 = d3.format(".1f");
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DOW = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const DOWL = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const FB = ["First flight on time (<15 min)","First flight 15–59 min late","First flight 1–3 h late","First flight 3 h+ late"];
const PB = ["On time (<15)","15–29 min","30–59 min","60–119 min","120+ min"];
const BB = ["<30","30–44","45–59","60–89","90–119","120+"];
const PIN = d3.schemeDark2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let M, T = {};
const SCALE = +(new URLSearchParams(location.search).get("scale") || 1) === 10 ? 10 : 1;
const DEF = {tab:"airlines", car:null, org:-1, mon:[1,2,3,4,5,6,7,8,9,10,11,12], dow:[1,2,3,4,5,6,7], pin:[],
  up:"better", pscale:"indep", order:["a15","a60","cx","mean","snow","pass","vol"], sort:"a15",
  br:null, lineBy:"carrier", facet:"none", yv:"pct", vals:"abs", pin2:[],
  rows:"dow", meas:"d15", hscale:"fit", cal:"cx", day:null};
let S = structuredClone(DEF);

/* ---------- state <-> URL ---------- */
function toHash(){
  const o = {}; for (const k in S) if (JSON.stringify(S[k]) !== JSON.stringify(DEF[k])) o[k] = S[k];
  const h = Object.keys(o).length ? "#" + encodeURIComponent(JSON.stringify(o)) : "";
  try { history.replaceState(null, "", location.pathname + location.search + h); } catch(e) {}
}
function fromHash(){
  try { const h = decodeURIComponent(location.hash.slice(1)); if (h.startsWith("{")) { const o = JSON.parse(h); for (const k in o) if (k in DEF) S[k] = o[k]; } } catch(e) {}
}

/* ---------- data ---------- */
async function loadBin(name, man, onBytes){
  const r = await fetch(`data/${name}.bin`);
  const reader = r.body.getReader(); const parts = []; let got = 0;
  for(;;){ const {done, value} = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length); }
  const blob = new Blob(parts), head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const buf = head[0] === 0x1f && head[1] === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : await blob.arrayBuffer();
  const t = {rows: man.rows};
  const C = {uint8:Uint8Array, uint16:Uint16Array, int32:Int32Array};
  for (const c of man.cols) t[c.c] = new C[c.t](buf, c.o, c.n);
  return t;
}
async function load(){
  M = await (await fetch("data/meta.json")).json();
  let got = 0; const tot = 5.2e6;
  const on = b => { got += b; $("#prog").textContent = Math.min(100, Math.round(got / tot * 100)) + "%"; };
  const names = ["cube","legs","prop","daily"];
  const res = await Promise.all(names.map(n => loadBin(n, M.tables[n], on)));
  names.forEach((n,i) => T[n] = res[i]);
  if (SCALE > 1) for (const n of names) { const t = T[n];
    for (const k in t) if (k !== "rows") { const a = t[k], b = new a.constructor(a.length * SCALE); for (let r = 0; r < SCALE; r++) b.set(a, r * a.length); t[k] = b; }
    t.rows *= SCALE; }
  M.rowsInMemory = d3.sum(names, n => T[n].rows);
  T.geo = await (await fetch("data/states-albers-10m.json")).json();
  M.nc = M.carriers.length; M.no = M.origins.length;
}

/* ---------- filters ---------- */
function masks(){
  const cm = new Uint8Array(32), mm = new Uint8Array(13), dm = new Uint8Array(8);
  (S.car ?? d3.range(M.nc)).forEach(i => cm[i] = 1);
  S.mon.forEach(m => mm[m] = 1); S.dow.forEach(d => dm[d] = 1);
  return {cm, mm, dm, org: S.org};
}
function filterText(){
  const a = [];
  const cars = S.car ?? d3.range(M.nc);
  a.push(cars.length === M.nc ? "all airlines" : cars.length <= 3 ? cars.map(i => M.names[i]).join(", ") : cars.length + " airlines");
  a.push(S.org < 0 ? "all airports" : "from " + M.origins[S.org]);
  a.push(S.mon.length === 12 ? "Jan–Dec" : S.mon.map(m => MON[m-1]).join(" "));
  a.push(S.dow.length === 7 ? "all days" : S.dow.map(d => DOW[d-1]).join(" "));
  return a.join(" · ");
}

/* ---------- tooltip ---------- */
const tip = $("#tip");
function showTip(ev, html){ tip.innerHTML = html; tip.style.display = "block";
  const w = tip.offsetWidth, h = tip.offsetHeight; let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + w > innerWidth - 8) x = ev.clientX - w - 14; if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
  tip.style.left = x + "px"; tip.style.top = y + "px"; }
const hideTip = () => tip.style.display = "none";

/* ---------- filter bar and per-chart tools ---------- */
function chip(label, on, fn, title){ const b = document.createElement("button"); b.className = "chip"; b.textContent = label;
  b.setAttribute("aria-pressed", on); if (title) b.title = title; b.onclick = fn; return b; }
function seg(label, opts, cur){
  return `<span class="fl">${label}</span><span class="seg">${opts.map(([v,t]) => `<button data-v="${v}" aria-pressed="${v===cur}">${t}</button>`).join("")}</span>`;
}
function bindSeg(root, key){ root.querySelectorAll(`[data-key=${key}] button`).forEach(b => b.onclick = () => { S[key] = b.dataset.v; render(); }); }
const sel = (id, label, opts, cur) => `<span class="fl">${label}</span><select id="${id}">${opts.map(([v,t]) => `<option value="${v}" ${cur===v?"selected":""}>${t}</option>`).join("")}</select>`;
function drawFilters(){
  const cc = $("#carChips"); cc.innerHTML = "";
  const cars = new Set(S.car ?? d3.range(M.nc));
  d3.range(M.nc).sort((a,b) => d3.ascending(M.names[a], M.names[b])).forEach(i => cc.append(chip(M.names[i], cars.has(i), () => {
    const s = new Set(S.car ?? d3.range(M.nc)); s.has(i) ? s.delete(i) : s.add(i); if (!s.size) return;
    S.car = s.size === M.nc ? null : [...s].sort((a,b)=>a-b); render(); $("#carDD").open = true; }, M.carriers[i])));
  $("#carSum").textContent = (cars.size === M.nc ? "All 15 airlines" : cars.size <= 2 ? [...cars].map(i => M.names[i]).join(", ") : cars.size + " airlines") + " ▾";
  const og = $("#org");
  og.innerHTML = `<option value="-1">All airports</option>` + M.origins.slice(0,40).map((o,i) => [o,i]).sort().map(([o,i]) => `<option value="${i}">${o}</option>`).join("") + `<option value="40">Other airports (outside the top 40)</option>`;
  og.value = S.org; og.onchange = () => { S.org = +og.value; render(); };
  const mc = $("#monChips"); mc.innerHTML = "";
  MON.forEach((m,i) => mc.append(chip(m, S.mon.includes(i+1), () => toggle("mon", i+1))));
  const dc = $("#dowChips"); dc.innerHTML = "";
  DOW.forEach((d,i) => dc.append(chip(d, S.dow.includes(i+1), () => toggle("dow", i+1))));
}
function tools(id, html){ const t = document.createElement("div"); t.className = "tools"; t.innerHTML = html;
  const c = $(`#${id}-c`); c.parentNode.insertBefore(t, c); return t; }
function toggle(k, v){ const s = new Set(S[k]); s.has(v) ? s.delete(v) : s.add(v); if (!s.size) return; S[k] = [...s].sort((a,b)=>a-b); render(); }
function pinChips(el, arr, name, key){
  if (!arr.length) { el.innerHTML = `<span class="mini">Click a line or a name to highlight it (up to 8).</span>`; return; }
  el.innerHTML = ""; arr.forEach((i,j) => { const b = chip("✕ " + name(i), true, () => { S[key] = S[key].filter(x => x !== i); render(); });
    b.style.borderColor = PIN[j % 8]; b.style.color = PIN[j % 8]; b.style.background = "transparent"; el.append(b); });
}
function togglePin(key, i){ const a = S[key]; S[key] = a.includes(i) ? a.filter(x => x !== i) : [...a, i].slice(-8); render(); }

/* ---------- shared chart helpers ---------- */
function card(id, title){ return `<section class="card" id="${id}"><h2>${title}</h2><div class="meta" id="${id}-meta"></div><div id="${id}-c"></div><div class="legend" id="${id}-lg"></div><div class="how" id="${id}-how"></div><div class="foot" id="${id}-ft"></div></section>`; }
function gradLegend(el, interp, domain, title, fmtv){
  const id = "g" + Math.random().toString(36).slice(2,8), w = 220;
  const stops = d3.range(0, 1.0001, .1).map(t => `<stop offset="${t*100}%" stop-color="${interp(t)}"/>`).join("");
  const tk = d3.scaleLinear().domain(domain).range([0, w]).ticks(5);
  const x = d3.scaleLinear().domain(domain).range([0, w]);
  el.insertAdjacentHTML("beforeend", `<span>${title}</span><svg width="${w+20}" height="28" style="overflow:visible"><defs><linearGradient id="${id}">${stops}</linearGradient></defs>
    <rect x="0" y="2" width="${w}" height="10" rx="2" fill="url(#${id})"/>${tk.map(t => `<line x1="${x(t)}" x2="${x(t)}" y1="12" y2="15" stroke="currentColor" opacity=".4"/><text x="${x(t)}" y="26" text-anchor="middle" style="font-size:10.5px;fill:var(--muted)">${fmtv(t)}</text>`).join("")}</svg>`);
}
const lum = c => { const r = d3.rgb(c); return (0.299*r.r + 0.587*r.g + 0.114*r.b) / 255; };
const txtOn = c => lum(c) < .55 ? "#fff" : "#1d2127";
const W = el => el.clientWidth || 800;

/* =====================================================================
   TAB 1 · Airline reliability: parallel coordinates + heat table
   ===================================================================== */
const DIMS = {
  a15:{label:"Arrived 15+ min late", unit:"%", pct:true, good:"low"},
  a60:{label:"Arrived 60+ min late", unit:"%", pct:true, good:"low"},
  cx:{label:"Cancelled", unit:"%", pct:true, good:"low"},
  mean:{label:"Mean arrival delay", unit:"min", pct:false, good:"low"},
  snow:{label:"Left late after a late incoming plane", unit:"%", pct:true, good:"low"},
  pass:{label:"Share of incoming delay passed on", unit:"%", pct:true, good:"low"},
  vol:{label:"Flights (volume)", unit:"", pct:false, good:null}};
function airlineStats(){
  const {mm, dm, org} = masks(), c = T.cube, p = T.prop, A = d3.range(M.nc).map(() => ({f:0,cx:0,an:0,a15:0,a60:0,as:0,pn:0,pd:0,pi:0,pc:0}));
  for (let i = 0; i < c.rows; i++) { if (!mm[c.month[i]] || !dm[c.dow[i]] || (org >= 0 && c.oi[i] !== org)) continue;
    const a = A[c.ci[i]]; a.f += c.f[i]; a.cx += c.cx[i]; a.an += c.an[i]; a.a15 += c.a15[i]; a.a60 += c.a60[i]; a.as += c.asum[i]; }
  for (let i = 0; i < p.rows; i++) { if (p.pb[i] === 0 || !mm[p.month[i]] || !dm[p.dow[i]] || (org >= 0 && p.oi[i] !== org)) continue;
    const a = A[p.ci[i]]; a.pn += p.n[i]; a.pd += p.d15[i]; a.pi += p.ins[i]; a.pc += p.car[i]; }
  const cars = S.car ?? d3.range(M.nc);
  return cars.map(i => { const a = A[i]; return {i, name:M.names[i], n:a.f, an:a.an, pn:a.pn,
    a15: a.an ? a.a15/a.an*100 : NaN, a60: a.an ? a.a60/a.an*100 : NaN, cx: a.f ? a.cx/a.f*100 : NaN,
    mean: a.an ? a.as/a.an : NaN, snow: a.pn ? a.pd/a.pn*100 : NaN, pass: a.pi ? a.pc/a.pi*100 : NaN, vol: a.f}; })
    .filter(d => d.n >= 200);
}
let hoverCar = null;
function drawAirlines(){
  const main = $("#main");
  main.innerHTML = card("pc", "Which airline is really reliable? Every airline's profile across six reliability measures") + card("ht", "The same airlines as exact values, ranked");
  const t1 = tools("pc", `<span class="tg" data-key="up">${seg("Axis direction", [["better","Up = better"],["raw","Up = higher value"]], S.up)}</span>
    <span class="tg" data-key="pscale">${seg("Axis scales", [["indep","Own range"],["shared","Shared 0–100 %"]], S.pscale)}</span>
    <span class="tg"><span class="fl">Highlighted</span><span class="chips" id="pinChips"></span></span>`);
  bindSeg(t1,"up"); bindSeg(t1,"pscale"); pinChips(t1.querySelector("#pinChips"), S.pin, i => M.names[i], "pin");
  const data = airlineStats(), tot = d3.sum(data, d => d.n);
  $("#pc-meta").textContent = `${data.length} airlines · ${fmt(tot)} scheduled flights · ${filterText()}`;
  const el = $("#pc-c"), w = Math.max(640, W(el)), h = 430, mt = 58, mb = 26, ml = 62, mr = 120;
  const keys = S.order.filter(k => DIMS[k]);
  const x = d3.scalePoint().domain(keys).range([ml, w - mr]);
  const y = {};
  for (const k of keys) { const D = DIMS[k];
    let dom = (S.pscale === "shared" && D.pct) ? [0, 100] : d3.extent(data, d => d[k]);
    if (!(S.pscale === "shared" && D.pct)) { const pad = (dom[1] - dom[0]) * .06 || 1; dom = [Math.max(D.pct || k === "vol" ? 0 : -Infinity, dom[0] - pad), dom[1] + pad]; }
    const flip = S.up === "better" && D.good === "low";
    y[k] = d3.scaleLinear().domain(dom).range(flip ? [mt, h - mb] : [h - mb, mt]); if (!(S.pscale==="shared"&&D.pct)) y[k].nice(); }
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h).attr("role","img").attr("aria-label","Parallel coordinates of airline reliability");
  const pinCol = i => { const j = S.pin.indexOf(i); return j < 0 ? null : PIN[j % 8]; };
  const br = S.br || {}; const active = d => keys.every(k => { const b = br[k]; if (!b) return true; return d[k] >= Math.min(b[0], b[1]) && d[k] <= Math.max(b[0], b[1]); });
  const line = d => d3.line()(keys.map(k => [x(k), y[k](d[k])]));
  const anyBrush = keys.some(k => br[k]);
  const gL = svg.append("g").attr("fill","none");
  const order = [...data].sort((a,b) => (pinCol(a.i)?1:0) - (pinCol(b.i)?1:0));
  const paths = gL.selectAll("path").data(order).join("path").attr("d", line).attr("data-car", d => M.names[d.i])
    .attr("stroke", d => pinCol(d.i) || (anyBrush && active(d) ? "var(--acc)" : "var(--ctx)"))
    .attr("stroke-width", d => pinCol(d.i) ? 3 : 1.6).attr("opacity", d => pinCol(d.i) || (!anyBrush || active(d)) ? 1 : .22)
    .style("cursor","pointer")
    .on("mousemove", (ev,d) => { hl(d.i); showTip(ev, carTip(d)); }).on("mouseleave", () => { hl(null); hideTip(); })
    .on("click", (ev,d) => togglePin("pin", d.i));
  // invisible wide hit lines
  // axes
  const ax = svg.selectAll("g.axis").data(keys).join("g").attr("class","axis ax").attr("transform", k => `translate(${x(k)},0)`);
  ax.each(function(k){ const D = DIMS[k], g = d3.select(this);
    g.call(d3.axisLeft(y[k]).ticks(6).tickFormat(v => k === "vol" ? d3.format("~s")(v) : D.unit === "%" ? v + "%" : v));
    g.select(".domain").attr("stroke","var(--muted)").attr("opacity",.6);
    const t = g.append("g").attr("class","ttl").style("cursor","grab");
    const words = D.label.split(" "), lines = []; let cur = "";
    for (const wd of words) { if ((cur + " " + wd).trim().length > 16) { lines.push(cur.trim()); cur = wd; } else cur += " " + wd; } lines.push(cur.trim());
    lines.slice(-3).forEach((ln, j, arr) => t.append("text").attr("y", mt - 26 - (arr.length - 1 - j) * 12).attr("text-anchor","middle").style("font-size","11.5px").style("font-weight",600).style("fill","var(--ink)").text(ln));
    t.append("text").attr("y", mt - 12).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--acc)")
      .text(D.good ? (S.up === "better" ? "↑ better" : "↑ higher") : "context");
    const bz = d3.brushY().extent([[-12, mt], [12, h - mb]]).on("end", ev => { if (!ev.sourceEvent) return; const nb = {...(S.br || {})};
      if (ev.selection) nb[k] = ev.selection.map(p => +y[k].invert(p).toFixed(2)); else delete nb[k]; S.br = Object.keys(nb).length ? nb : null; render(); });
    const bg = g.append("g").attr("class","brush").call(bz); if (br[k]) bg.call(bz.move, br[k].map(v => y[k](v)).sort((a, b) => a - b));
    bg.selectAll(".selection").attr("fill","var(--acc)").attr("fill-opacity",.15).attr("stroke","var(--acc)");
  });
  // drag to reorder
  ax.select(".ttl").call(d3.drag().on("drag", function(ev,k){ d3.select(this.parentNode).attr("transform", `translate(${ev.x},0)`); this.__x = ev.x; })
    .on("end", function(ev,k){ if (this.__x == null) return; const pos = keys.map(kk => [kk, kk === k ? this.__x : x(kk)]).sort((a,b) => a[1]-b[1]).map(a => a[0]);
      S.order = pos.concat(S.order.filter(kk => !pos.includes(kk))); render(); }));
  // right-hand labels with declutter
  const last = keys[keys.length - 1];
  const lab = data.map(d => ({d, y: y[last](d[last])})).sort((a,b) => a.y - b.y);
  for (let i = 1; i < lab.length; i++) lab[i].y = Math.max(lab[i].y, lab[i-1].y + 12.5);
  const over = lab.length ? lab[lab.length-1].y - (h - 4) : 0; if (over > 0) lab.forEach(l => l.y -= over);
  svg.append("g").selectAll("text").data(lab).join("text").attr("x", x(last) + 16).attr("y", l => l.y + 4)
    .style("font-size","11.5px").style("cursor","pointer").style("font-weight", l => pinCol(l.d.i) ? 700 : 400)
    .style("fill", l => pinCol(l.d.i) || "var(--muted)").text(l => l.d.name)
    .on("click", (ev,l) => togglePin("pin", l.d.i)).on("mousemove", (ev,l) => { hl(l.d.i); showTip(ev, carTip(l.d)); }).on("mouseleave", () => { hl(null); hideTip(); });
  svg.append("g").selectAll("line").data(lab).join("line").attr("x1", x(last)+2).attr("x2", x(last)+13)
    .attr("y1", l => y[last](l.d[last])).attr("y2", l => l.y).attr("stroke","var(--line)");
  function hl(i){ hoverCar = i; paths.attr("stroke-width", d => d.i === i ? 3.5 : pinCol(d.i) ? 3 : 1.6).attr("stroke", d => d.i === i ? (pinCol(d.i) || "var(--ink)") : pinCol(d.i) || (anyBrush && active(d) ? "var(--acc)" : "var(--ctx)"));
    d3.selectAll("#ht tr").classed("hl", function(){ return +this.dataset.i === i; }); }
  const nAct = data.filter(active).length;
  $("#pc-lg").innerHTML = `<span><span class="sw" style="background:var(--ctx)"></span>airline</span>` + (anyBrush ? `<span><span class="sw" style="background:var(--acc)"></span>inside every brush (${nAct})</span> <button class="linkbtn" id="clrBr">clear brushes</button>` : "") +
    S.pin.map((i,j) => `<span><span class="sw" style="background:${PIN[j%8]};height:4px"></span>${esc(M.names[i])}</span>`).join("");
  if (anyBrush) $("#clrBr").onclick = () => { S.br = null; render(); };
  $("#pc-how").innerHTML = `<b>How to read:</b> one line per airline; each vertical axis is one measure. With "Up = better", the top of every axis is the reliable end, so a line that stays high is reliable on every measure and a line that drops is weak on that measure. Crossing lines mean two airlines swap rank between measures. <b>Interact:</b> hover a line for its values, click it to highlight (it stays highlighted in view 2), brush an axis to keep only airlines in a range, drag a title to reorder.`;
  $("#pc-ft").textContent = `Late = arrival delay ≥ 15 min (BTS standard) over operated flights with a known arrival time. Cancelled = share of scheduled flights. "Left late after a late incoming plane" = share of departures ≥ 15 min late when the same aircraft's previous flight landed ≥ 15 min late (same-aircraft connections). "Share of incoming delay passed on" = delay minutes carried into the next departure ÷ incoming late minutes. Airlines with < 200 flights in the selection are hidden.`;
  drawHeatTable(data);
}
function carTip(d){ return `<b>${esc(d.name)}</b><br>` + S.order.map(k => `${DIMS[k].label}: <b>${k === "vol" ? fmt(d[k]) : f1(d[k]) + (DIMS[k].unit === "%" ? "%" : " " + DIMS[k].unit)}</b>`).join("<br>") + `<br><span style="color:var(--muted)">n = ${fmt(d.n)} flights · ${fmt(d.pn)} late-incoming connections</span>`; }
function drawHeatTable(data){
  const keys = S.order.filter(k => DIMS[k]);
  const sk = S.sort, D = DIMS[sk];
  const rows = [...data].sort((a,b) => D.good === "low" ? a[sk] - b[sk] : b[sk] - a[sk]);
  const col = {}; for (const k of keys) { const ext = d3.extent(data, d => d[k]);
    col[k] = k === "vol" ? d3.scaleSequential(d3.interpolateGreys).domain([ext[0], ext[1] * 2.2]) : d3.scaleSequential(d3.interpolateOrRd).domain([ext[0] - (ext[1]-ext[0])*.15, ext[1]]); }
  const pinCol = i => { const j = S.pin.indexOf(i); return j < 0 ? null : PIN[j % 8]; };
  $("#ht-meta").textContent = `Sorted by ${D.label.toLowerCase()} (${D.good === "low" ? "best first" : "largest first"}) · click a column title to sort · ${filterText()}`;
  $("#ht-c").innerHTML = `<div class="scroll"><table class="ht"><thead><tr><th style="text-align:start">#  Airline</th>${keys.map(k => `<th data-k="${k}" class="${k===sk?"sorted":""}">${DIMS[k].label}${DIMS[k].unit ? " (" + DIMS[k].unit + ")" : ""}${k===sk?" ▾":""}</th>`).join("")}</tr></thead><tbody>
    ${rows.map((d,r) => `<tr data-i="${d.i}"><td class="nm">${r+1}. ${pinCol(d.i) ? `<span class="dot" style="background:${pinCol(d.i)}"></span>` : ""}${esc(d.name)}</td>${keys.map(k => { const c = col[k](d[k]); return `<td style="background:${c};color:${txtOn(c)}">${k==="vol" ? d3.format(".3~s")(d[k]) : f1(d[k])}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  $("#ht-c").querySelectorAll("th[data-k]").forEach(th => th.onclick = () => { S.sort = th.dataset.k; render(); });
  $("#ht-c").querySelectorAll("tr[data-i]").forEach(tr => { tr.onclick = () => togglePin("pin", +tr.dataset.i);
    tr.onmouseenter = () => d3.selectAll("#pc-c path").filter(d => d && d.i === +tr.dataset.i).attr("stroke-width", 3.5).attr("stroke", d => pinCol(d.i) || "var(--ink)").raise();
    tr.onmouseleave = () => render(); });
  $("#ht-lg").innerHTML = ""; gradLegend($("#ht-lg"), d3.interpolateOrRd, [0,1], "Within each column:", t => t === 0 ? "better" : t === 1 ? "worse" : "");
  $("#ht-how").innerHTML = `<b>How to read:</b> each column is coloured on its own scale (ColorBrewer OrRd), darker = less reliable among the airlines shown; flights are grey because more volume is neither good nor bad. The rank number follows the sorted column.`;
  $("#ht-ft").textContent = `Same numbers and filters as the parallel coordinates above. Values are rates over the whole selection, not averages of daily rates.`;
}

/* =====================================================================
   TAB 2 · Snowball: multi-dimensional spaghetti + two 0–100 heatmaps
   ===================================================================== */
const SEASON = m => [0,0,0,1,1,1,2,2,2,3,3,3,0][m] ;
const SEAS = ["Winter (Dec–Feb)","Spring (Mar–May)","Summer (Jun–Aug)","Fall (Sep–Nov)"];
function groupName(by, g){ return by === "carrier" ? M.names[g] : by === "origin" ? (g === 40 ? "Other airports" : M.origins[g]) : by === "month" ? MON[g-1] : by === "dow" ? DOWL[g-1] : FB[g]; }
function snowData(){
  const {cm, mm, dm, org} = masks(), L = T.legs;
  const keyOf = {carrier:i => L.ci[i], origin:i => L.oi[i], month:i => L.month[i], dow:i => L.dow[i], fb:i => L.fb[i]}[S.lineBy];
  const fac = S.facet === "fb" ? i => L.fb[i] : S.facet === "season" ? i => SEASON[L.month[i]] : () => 0;
  const G = new Map(), O = new Map();
  for (let i = 0; i < L.rows; i++) { if (!cm[L.ci[i]] || !mm[L.month[i]] || !dm[L.dow[i]] || (org >= 0 && L.oi[i] !== org)) continue;
    const f = fac(i), g = keyOf(i), l = L.L[i];
    const kk = f * 1000 + g; let a = G.get(kk); if (!a) G.set(kk, a = {f, g, n:new Float64Array(9), d:new Float64Array(9), s:new Float64Array(9)});
    a.n[l] += L.n[i]; a.d[l] += L.d15[i]; a.s[l] += L.dsum[i];
    let o = O.get(f); if (!o) O.set(f, o = {f, g:-1, n:new Float64Array(9), d:new Float64Array(9), s:new Float64Array(9)});
    o.n[l] += L.n[i]; o.d[l] += L.d15[i]; o.s[l] += L.dsum[i]; }
  return {G:[...G.values()], O};
}
function drawSnowball(){
  const main = $("#main");
  main.innerHTML = card("sp", "Does a late plane make the rest of its day late? Delay by the aircraft's n-th flight of the day") +
    `<div class="row2">${card("pa", "Next departure left 15+ min late")}${card("pb", "Share of the incoming delay passed on")}</div>`;
  const t2 = tools("sp", `<span class="tg">${sel("lineBy","One line per",[["carrier","Airline"],["origin","Origin airport of the flight"],["month","Month"],["dow","Day of the week"],["fb","How late the plane's first flight was"]],S.lineBy)}</span>
    <span class="tg">${sel("facet","Small multiples by",[["none","None"],["fb","How late the first flight was"],["season","Season"]].filter(o => o[0] !== S.lineBy),S.facet)}</span>
    <span class="tg" data-key="yv">${seg("Y axis", [["pct","% left 15+ min late"],["mean","Mean delay (min)"]], S.yv)}</span>
    <span class="tg" data-key="vals">${seg("Values", [["abs","Absolute"],["chg","Change vs 1st flight"]], S.vals)}</span>
    <span class="tg"><span class="fl">Highlighted</span><span class="chips" id="pinChips"></span></span><span class="mini" id="valsNote"></span>`);
  t2.querySelector("#lineBy").onchange = e => { S.lineBy = e.target.value; S.pin2 = []; if (S.facet === S.lineBy) S.facet = "none"; render(); };
  t2.querySelector("#facet").onchange = e => { S.facet = e.target.value; render(); };
  bindSeg(t2,"yv"); bindSeg(t2,"vals");
  if (S.lineBy === "carrier") pinChips(t2.querySelector("#pinChips"), S.pin, i => M.names[i], "pin");
  else pinChips(t2.querySelector("#pinChips"), S.pin2, i => groupName(S.lineBy, i), "pin2");
  const {G, O} = snowData();
  const fbMode = S.lineBy === "fb" || S.facet === "fb";
  const chgOK = !fbMode;
  const vals = chgOK ? S.vals : "abs";
  $("#valsNote").textContent = chgOK ? "" : "Change vs 1st flight is off: when grouping by the first flight, the 1st flight itself defines the group.";
  const x0 = fbMode ? 2 : 1;
  const val = (a, l) => { if (!a.n[l]) return NaN; const v = S.yv === "pct" ? a.d[l]/a.n[l]*100 : a.s[l]/a.n[l];
    if (vals === "chg") { const b = S.yv === "pct" ? a.d[1]/a.n[1]*100 : a.s[1]/a.n[1]; return v - b; } return v; };
  const facets = S.facet === "none" ? [0] : S.facet === "fb" ? [0,1,2,3] : [0,1,2,3];
  const fname = f => S.facet === "fb" ? FB[f] : S.facet === "season" ? SEAS[f] : "";
  const totN = d3.sum([...O.values()], o => d3.sum(o.n));
  $("#sp-meta").textContent = `Y: ${S.yv === "pct" ? (vals==="chg" ? "change in % of departures 15+ min late (pp)" : "% of departures 15+ min late") : (vals==="chg" ? "change in mean departure delay (min)" : "mean departure delay (min)")} · ${fmt(totN)} operated departures linked to their aircraft's day · ${G.length} lines · ${filterText()}`;
  const el = $("#sp-c"), wAll = Math.max(600, W(el)), cols = facets.length === 1 ? 1 : (wAll > 1000 ? 4 : 2);
  const pw = (wAll - (cols - 1) * 14) / cols, ph = facets.length === 1 ? 420 : 280, mt = 26, mb = 34, ml = 46, mr = facets.length === 1 ? 150 : 86;
  const allv = []; for (const a of G) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) allv.push(val(a,l));
  for (const o of O.values()) for (let l = x0; l <= 8; l++) allv.push(val(o,l));
  let ext = d3.extent(allv.filter(isFinite)); if (vals === "abs" && S.yv === "pct") ext = [0, Math.min(100, ext[1] * 1.05)]; if (vals === "abs" && S.yv === "mean") ext[0] = Math.min(0, ext[0]);
  const xs = d3.scaleLinear().domain([x0, 8]).range([ml, pw - mr]);
  const ys = d3.scaleLinear().domain(ext).nice().range([ph - mb, mt]);
  const pins = S.lineBy === "carrier" ? S.pin : S.pin2, pinKey = S.lineBy === "carrier" ? "pin" : "pin2";
  const pinCol = g => { const j = pins.indexOf(g); return j < 0 ? null : PIN[j % 8]; };
  const unit = S.yv === "pct" ? (vals === "chg" ? " pp" : "%") : " min";
  const wrap = d3.select(el).append("div").style("display","grid").style("grid-template-columns", `repeat(${cols}, minmax(0,1fr))`).style("gap","14px");
  const ln = a => d3.line().defined(d => isFinite(d[1])).x(d => xs(d[0])).y(d => ys(d[1]))(d3.range(x0, 9).map(l => [l, a.n[l] >= 30 ? val(a,l) : NaN]));
  for (const f of facets) {
    const svg = wrap.append("svg").attr("width", pw).attr("height", ph).attr("role","img").attr("aria-label","Spaghetti chart of delay by flight of the day");
    if (fname(f)) svg.append("text").attr("x", ml).attr("y", 14).style("font-size","12.5px").style("font-weight",600).text(fname(f));
    svg.append("g").attr("class","grid").attr("transform",`translate(${ml},0)`).call(d3.axisLeft(ys).ticks(6).tickSize(-(pw - ml - mr)).tickFormat("")).select(".domain").remove();
    svg.append("g").attr("class","ax").attr("transform",`translate(0,${ph-mb})`).call(d3.axisBottom(xs).ticks(8 - x0).tickFormat(v => v === 8 ? "8th+" : d3.format("d")(v) + ({1:"st",2:"nd",3:"rd"}[v] || "th")));
    svg.append("g").attr("class","ax").attr("transform",`translate(${ml},0)`).call(d3.axisLeft(ys).ticks(6).tickFormat(v => v + (S.yv==="pct" ? (vals==="chg"?"":"%") : "")));
    svg.append("text").attr("x", (ml + pw - mr) / 2).attr("y", ph - 4).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Aircraft's flight of the day");
    if (false) svg.append("text").attr("x", 4).attr("y", mt - 12).style("font-size","11.5px").style("fill","var(--muted)").text(S.yv === "pct" ? (vals==="chg" ? "Change in % left 15+ min late (pp)" : "% of departures 15+ min late") : (vals==="chg" ? "Change in mean departure delay (min)" : "Mean departure delay (min)"));
    if (vals === "chg") svg.append("line").attr("x1", ml).attr("x2", pw - mr).attr("y1", ys(0)).attr("y2", ys(0)).attr("stroke","var(--muted)").attr("stroke-dasharray","2 3");
    const A = G.filter(a => a.f === f).sort((a,b) => (pinCol(a.g)?1:0) - (pinCol(b.g)?1:0));
    const g = svg.append("g").attr("fill","none");
    const paths = g.selectAll("path").data(A).join("path").attr("d", ln).attr("data-g", a => groupName(S.lineBy, a.g)).attr("data-f", f).attr("stroke", a => pinCol(a.g) || "var(--ctx)")
      .attr("stroke-width", a => pinCol(a.g) ? 2.8 : 1.3).attr("opacity", a => pinCol(a.g) ? 1 : .75);
    const o = O.get(f);
    if (o) g.append("path").attr("d", ln(o)).attr("stroke","var(--ink)").attr("stroke-width",2.2).attr("stroke-dasharray","6 4");
    // points for pinned + small-n hollow
    const pts = []; for (const a of A) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) pts.push({a, l, v:val(a,l), n:a.n[l]});
    svg.append("g").selectAll("circle").data(pts.filter(p => pinCol(p.a.g) || p.n < 300)).join("circle")
      .attr("cx", p => xs(p.l)).attr("cy", p => ys(p.v)).attr("r", p => pinCol(p.a.g) ? 3.6 : 2.4)
      .attr("fill", p => p.n < 300 ? "var(--card)" : pinCol(p.a.g)).attr("stroke", p => pinCol(p.a.g) || "var(--ctx)").attr("stroke-width",1.3);
    // labels at the right end (single panel) or for pinned only
    const lastV = a => { for (let l = 8; l >= x0; l--) if (a.n[l] >= 300) return [l, val(a,l)]; return null; };
    let lab = A.map(a => ({a, e:lastV(a)})).filter(d => d.e);
    if (facets.length > 1) lab = lab.filter(d => pinCol(d.a.g));
    else { const srt = [...lab].sort((p,q) => p.e[1] - q.e[1]); const keep = new Set([srt[0], srt[srt.length-1], ...lab.filter(d => pinCol(d.a.g))]); if (lab.length <= 16) lab.forEach(d => keep.add(d)); lab = lab.filter(d => keep.has(d)); }
    const L2 = lab.map(d => ({...d, y: ys(d.e[1])})).sort((p,q) => p.y - q.y);
    if (o) { const oe = lastV(o); if (oe) L2.push({a:o, e:oe, y:ys(oe[1]), all:true}); L2.sort((p,q) => p.y - q.y); }
    for (let i = 1; i < L2.length; i++) L2[i].y = Math.max(L2[i].y, L2[i-1].y + 12);
    svg.append("g").selectAll("line").data(L2).join("line").attr("x1", d => xs(d.e[0]) + 2).attr("x2", xs(8) + 8).attr("y1", d => ys(d.e[1])).attr("y2", d => d.y).attr("stroke","var(--line)");
    svg.append("g").selectAll("text").data(L2).join("text").attr("x", xs(8) + 10).attr("y", d => d.y + 4).style("font-size","11px")
      .style("font-weight", d => d.all || pinCol(d.a.g) ? 700 : 400).style("fill", d => d.all ? "var(--ink)" : pinCol(d.a.g) || "var(--muted)")
      .text(d => d.all ? "All selected" : groupName(S.lineBy, d.a.g));
    // hover via nearest point
    const hp = []; for (const a of A) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) hp.push([xs(l), ys(val(a,l)), a, l]);
    const del = d3.Delaunay.from(hp, p => p[0], p => p[1]);
    svg.append("rect").attr("x", ml).attr("y", mt).attr("width", pw - ml - mr + 20).attr("height", ph - mt - mb).attr("fill","transparent").style("cursor","pointer")
      .on("mousemove", ev => { const [mx, my] = d3.pointer(ev); const k = del.find(mx, my); if (k < 0) return; const [, , a, l] = hp[k];
        paths.attr("stroke", b => b === a ? (pinCol(b.g) || "var(--acc)") : pinCol(b.g) || "var(--ctx)").attr("stroke-width", b => b === a ? 3.2 : pinCol(b.g) ? 2.8 : 1.3).filter(b => b === a).raise();
        const rowsT = d3.range(x0, 9).filter(q => a.n[q] >= 30).map(q => `${q === 8 ? "8th+" : q + "."}: <b>${f1(val(a,q))}${unit}</b> <span style="color:var(--muted)">n=${fmt(a.n[q])}</span>`).join("<br>");
        showTip(ev, `<b>${esc(groupName(S.lineBy, a.g))}</b>${fname(f) ? "<br><span style='color:var(--muted)'>" + esc(fname(f)) + "</span>" : ""}<br>${rowsT}<br><span style="color:var(--muted)">click to highlight</span>`); })
      .on("mouseleave", () => { hideTip(); paths.attr("stroke", b => pinCol(b.g) || "var(--ctx)").attr("stroke-width", b => pinCol(b.g) ? 2.8 : 1.3); })
      .on("click", ev => { const [mx, my] = d3.pointer(ev); const k = del.find(mx, my); if (k >= 0) togglePin(pinKey, hp[k][2].g); });
  }
  $("#sp-lg").innerHTML = `<span><span class="sw" style="background:var(--ctx)"></span>one ${esc({carrier:"airline",origin:"airport",month:"month",dow:"weekday",fb:"first-flight group"}[S.lineBy])}</span><span><span class="sw" style="background:var(--ink);height:2px;background:repeating-linear-gradient(90deg,var(--ink) 0 6px,transparent 6px 10px)"></span>all selected flights</span><span><svg width="12" height="12"><circle cx="6" cy="6" r="3.5" fill="var(--card)" stroke="var(--ctx)" stroke-width="1.4"/></svg> fewer than 300 departures (less certain)</span>` +
    pins.map((g,j) => `<span><span class="sw" style="background:${PIN[j%8]};height:4px"></span>${esc(groupName(S.lineBy, g))}</span>`).join("");
  $("#sp-how").innerHTML = `<b>How to read:</b> the x-axis counts an aircraft's departures on one day (1st, 2nd, …). A line that rises means delays build up as the same plane keeps flying. Each grey line is one ${S.lineBy === "fb" ? "first-flight group" : "group"}; the dashed line is all selected flights. <b>Interact:</b> pick what one line stands for and split into small multiples with the controls above the chart; hover to see a line's values and n; click to highlight it. "Change vs 1st flight" lines every group up at zero so you compare how much each one grows, not where it starts.`;
  $("#sp-ft").textContent = `Population: operated departures whose aircraft (tail number) and day could be linked; n-th flight = order by scheduled departure. Points with fewer than 30 departures are not drawn. Late = departure delay ≥ 15 min.`;
  drawProp();
}
function drawProp(){
  const {cm, mm, dm, org} = masks(), P = T.prop;
  const n = d3.range(30).map(() => 0), d = n.slice(), ins = n.slice(), car = n.slice();
  for (let i = 0; i < P.rows; i++) { if (!cm[P.ci[i]] || !mm[P.month[i]] || !dm[P.dow[i]] || (org >= 0 && P.oi[i] !== org)) continue;
    const k = P.pb[i] * 6 + P.bb[i]; n[k] += P.n[i]; d[k] += P.d15[i]; ins[k] += P.ins[i]; car[k] += P.car[i]; }
  const tot = d3.sum(n), late = d3.sum(n.slice(6));
  const meta = `${fmt(tot)} same-aircraft connections (${fmt(late)} after a late landing) · ${filterText()}`;
  const mk = (id, valf, interp, title, rowsFrom) => {
    $(`#${id}-meta`).textContent = meta;
    const el = $(`#${id}-c`), w = Math.max(320, W(el)), ml = 92, mt = 8, mb = 40, cw = (w - ml - 6) / 6, ch = 38, h = mt + ch * 5 + mb;
    const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
    const sc = d3.scaleSequential(interp).domain([0, 100]);
    for (let r = 0; r < 5; r++) { svg.append("text").attr("x", ml - 8).attr("y", mt + r*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11.5px").text(PB[r]);
      for (let c = 0; c < 6; c++) { const k = r*6 + c, v = r < rowsFrom ? NaN : valf(k);
        const g = svg.append("g").attr("transform", `translate(${ml + c*cw},${mt + r*ch})`).attr("data-cell", k);
        const fill = isFinite(v) && n[k] >= 50 ? sc(v) : "var(--soft)";
        g.append("rect").attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3).attr("fill", fill);
        g.append("text").attr("x", (cw-2)/2).attr("y", ch/2 + 3).attr("text-anchor","middle").style("font-size","12px").style("font-weight",600)
          .style("fill", isFinite(v) && n[k] >= 50 ? txtOn(sc(v)) : "var(--muted)").text(r < rowsFrom ? "–" : n[k] < 50 ? "few" : Math.round(v) + "%");
        g.on("mousemove", ev => { d3.selectAll(`[data-cell="${k}"] rect`).attr("stroke","var(--ink)").attr("stroke-width",2);
            showTip(ev, `<b>Incoming plane landed ${PB[r]} late · ground time ${BB[c]} min</b><br>Next departure 15+ min late: <b>${n[k] ? f1(d[k]/n[k]*100) : "–"}%</b><br>${r ? `Incoming delay passed on: <b>${ins[k] ? f1(car[k]/ins[k]*100) : "–"}%</b><br>` : ""}<span style="color:var(--muted)">n = ${fmt(n[k])} connections</span>`); })
          .on("mouseleave", () => { d3.selectAll(`[data-cell="${k}"] rect`).attr("stroke", null); hideTip(); }); } }
    BB.forEach((b,c) => svg.append("text").attr("x", ml + c*cw + cw/2).attr("y", mt + 5*ch + 14).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text(b));
    svg.append("text").attr("x", ml + 3*cw).attr("y", h - 6).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Scheduled ground time before the next departure (min)");
    const lg = $(`#${id}-lg`); lg.innerHTML = ""; gradLegend(lg, interp, [0,100], title, t => t + "%");
  };
  mk("pa", k => n[k] ? d[k]/n[k]*100 : NaN, d3.interpolateOrRd, "% of next departures 15+ min late", 0);
  mk("pb", k => ins[k] ? Math.min(100, car[k]/ins[k]*100) : NaN, d3.interpolatePuBu, "% of incoming delay minutes passed on", 1);
  $("#pa-how").innerHTML = `<b>How to read:</b> rows = how late the plane landed from its previous flight, columns = how much ground time the schedule left. Both maps run on a fixed 0–100 % scale so a dark cell is high in absolute terms, not just relative to its neighbours.`;
  $("#pb-how").innerHTML = `<b>How to read:</b> of every minute the plane landed late, the share that was still there at the next departure. 100 % = the whole delay rolled on; 0 % = the ground time absorbed it. Hover a cell to see the same cell in both maps.`;
  $("#pa-ft").textContent = $("#pb-ft").textContent = `Connections = consecutive flights of the same tail number on the same day, previous destination = next origin, positive ground time. Cells with fewer than 50 connections show "few".`;
}

/* =====================================================================
   TAB 3 · When and where: hour heatmap + airport map + calendar
   ===================================================================== */
const MEAS = [{k:"d15", label:"% of departures 15+ min late", num:"d15", den:"dn"}, {k:"a60", label:"% of arrivals 60+ min late", num:"a60", den:"an"}, {k:"cx", label:"% of flights cancelled", num:"cx", den:"f"}];
function drawWhen(){
  const main = $("#main");
  main.innerHTML = card("hm", "When is the risk highest? Departure hour against " + {dow:"day of the week", month:"month", carrier:"airline", origin:"origin airport"}[S.rows]) +
    card("mp", "Where is the risk highest? The 40 busiest origin airports") + card("cl", "Which days were unusual? 2024 calendar");
  const t3 = tools("hm", `<span class="tg">${sel("rows","Rows",[["dow","Day of the week"],["month","Month"],["carrier","Airline"],["origin","Origin airport"]],S.rows)}</span>
    <span class="tg">${sel("meas","Measure (heatmap and map)",MEAS.map(m => [m.k, m.label]),S.meas)}</span>
    <span class="tg" data-key="hscale">${seg("Colour scale", [["fit","Fit to data"],["fixed","Fixed 0–100 %"]], S.hscale)}</span>`);
  t3.querySelector("#rows").onchange = e => { S.rows = e.target.value; render(); };
  t3.querySelector("#meas").onchange = e => { S.meas = e.target.value; render(); };
  bindSeg(t3,"hscale");
  const t4 = tools("cl", `<span class="tg" data-key="cal">${seg("Calendar shows", [["cx","% cancelled"],["d15","% left 15+ min late"]], S.cal)}</span><span class="mini">Colour scale follows the heatmap setting above.</span>`);
  bindSeg(t4,"cal");
  const ms = MEAS.find(m => m.k === S.meas), {cm, mm, dm, org} = masks(), C = T.cube;
  const rkey = {dow:i => C.dow[i], month:i => C.month[i], carrier:i => C.ci[i], origin:i => C.oi[i]}[S.rows];
  const NR = 64, num = new Float64Array(NR * 24), den = new Float64Array(NR * 24), on = new Float64Array(41), od = new Float64Array(41), of = new Float64Array(41);
  for (let i = 0; i < C.rows; i++) { if (!cm[C.ci[i]] || !mm[C.month[i]] || !dm[C.dow[i]]) continue;
    const nv = C[ms.num][i], dv = C[ms.den][i];
    on[C.oi[i]] += nv; od[C.oi[i]] += dv; of[C.oi[i]] += C.f[i];
    if (org >= 0 && C.oi[i] !== org) continue; const k = rkey(i) * 24 + C.dep_hour[i]; num[k] += nv; den[k] += dv; }
  let rows = S.rows === "dow" ? [1,2,3,4,5,6,7] : S.rows === "month" ? d3.range(1,13) : S.rows === "carrier" ? (S.car ?? d3.range(M.nc)) : d3.range(40);
  const rowTot = r => { let a = 0, b = 0; for (let hh = 0; hh < 24; hh++) { a += num[r*24+hh]; b += den[r*24+hh]; } return [a, b]; };
  rows = rows.filter(r => rowTot(r)[1] > 0);
  if (S.rows === "carrier" || S.rows === "origin") rows.sort((a,b) => { const p = rowTot(a), q = rowTot(b); return p[0]/p[1] - q[0]/q[1]; });
  const rname = r => S.rows === "dow" ? DOW[r-1] : S.rows === "month" ? MON[r-1] : S.rows === "carrier" ? M.names[r] : M.origins[r];
  const MINN = 100, vals = []; for (const r of rows) for (let hh = 0; hh < 24; hh++) if (den[r*24+hh] >= MINN) vals.push(num[r*24+hh] / den[r*24+hh] * 100);
  for (let o = 0; o < 40; o++) if (od[o] >= MINN) vals.push(on[o] / od[o] * 100);
  const dom = S.hscale === "fixed" ? [0, 100] : [0, Math.max(1, d3.quantile(vals.sort(d3.ascending), .99) || 1)];
  const sc = d3.scaleSequential(d3.interpolateOrRd).domain(dom);
  const totD = d3.sum(rows, r => rowTot(r)[1]);
  $("#hm-meta").textContent = `${fmt(totD)} ${ms.den === "f" ? "scheduled flights" : ms.den === "dn" ? "departures" : "arrivals"} · ${ms.label} · ${filterText()}`;
  const el = $("#hm-c"), w = Math.max(640, W(el)), ml = 78, mr = 70, mt = 46, cw = (w - ml - mr) / 24, ch = Math.max(16, Math.min(30, 420 / rows.length)), h = mt + rows.length * ch + 30;
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
  // top marginal: column totals
  const colT = d3.range(24).map(hh => { let a = 0, b = 0; for (const r of rows) { a += num[r*24+hh]; b += den[r*24+hh]; } return b >= MINN ? a/b*100 : NaN; });
  const mx = d3.max(colT) || 1, yb = d3.scaleLinear().domain([0, mx]).range([0, 30]);
  colT.forEach((v,hh) => { if (!isFinite(v)) return; svg.append("rect").attr("x", ml + hh*cw + 1).attr("y", mt - 6 - yb(v)).attr("width", cw - 2).attr("height", yb(v)).attr("fill", sc(v)).attr("stroke","var(--muted)").attr("stroke-width",.3)
    .on("mousemove", ev => showTip(ev, `<b>${hh}:00–${hh}:59, all rows</b><br>${ms.label}: <b>${f1(v)}%</b>`)).on("mouseleave", hideTip); });
  svg.append("text").attr("x", ml - 6).attr("y", mt - 12).attr("text-anchor","end").style("font-size","10.5px").style("fill","var(--muted)").text("all rows");
  rows.forEach((r, ri) => {
    svg.append("text").attr("x", ml - 6).attr("y", mt + ri*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11.5px").text(rname(r));
    for (let hh = 0; hh < 24; hh++) { const k = r*24 + hh, v = den[k] >= MINN ? num[k]/den[k]*100 : NaN;
      svg.append("rect").attr("data-hm", `${rname(r)}-${hh}`).attr("x", ml + hh*cw).attr("y", mt + ri*ch).attr("width", cw - 1.5).attr("height", ch - 1.5).attr("rx", 2)
        .attr("fill", isFinite(v) ? sc(v) : "var(--soft)")
        .on("mousemove", ev => showTip(ev, `<b>${esc(rname(r))}, ${hh}:00–${hh}:59</b><br>${ms.label}: <b>${isFinite(v) ? f1(v) + "%" : "too few flights"}</b><br><span style="color:var(--muted)">n = ${fmt(den[k])}</span>`)).on("mouseleave", hideTip); }
    const [a, b] = rowTot(r), v = a/b*100;
    svg.append("rect").attr("x", w - mr + 6).attr("y", mt + ri*ch + ch*.3).attr("width", Math.max(1, Math.min(1, v / dom[1]) * 22)).attr("height", ch*.4).attr("fill", sc(Math.min(v, dom[1])));
    svg.append("text").attr("x", w - 4).attr("y", mt + ri*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11px").style("font-variant-numeric","tabular-nums").style("paint-order","stroke").style("stroke","var(--card)").style("stroke-width",3).text(f1(v) + "%");
  });
  d3.range(0, 24, 2).forEach(hh => svg.append("text").attr("x", ml + hh*cw + cw/2).attr("y", mt + rows.length*ch + 14).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--muted)").text(hh));
  svg.append("text").attr("x", ml + 12*cw).attr("y", h - 2).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Scheduled departure hour (local time)");
  const lg = $("#hm-lg"); lg.innerHTML = ""; gradLegend(lg, d3.interpolateOrRd, dom, ms.label + ":", t => d3.format(dom[1] < 5 ? ".1f" : ".0f")(t) + "%");
  lg.insertAdjacentHTML("beforeend", `<span><span class="sw" style="background:var(--soft);height:10px;width:14px"></span>fewer than 100 flights</span>`);
  $("#hm-how").innerHTML = `<b>How to read:</b> each cell is one row × one departure hour; darker = higher share. The bar strip on top is the hour across all rows, the column on the right is the row across all hours. ${S.hscale === "fixed" ? "The fixed 0–100 % scale shows how high the risk is in absolute terms; switch to “Fit to data” to separate small differences." : "“Fit to data” stretches the colours over the observed range; read the legend before comparing with other views."}`;
  $("#hm-ft").textContent = `Hour = scheduled departure hour at the origin airport. Rates are computed from summed counts for the current filters.${S.rows === "carrier" || S.rows === "origin" ? " Rows sorted from lowest to highest overall rate." : ""}`;
  drawMap(ms, on, od, of, sc, dom);
  drawCal();
}
function drawMap(ms, on, od, of, sc, dom){
  $("#mp-meta").textContent = `${ms.label} · circle area = scheduled flights · ${filterText().replace(/ · (all airports|from \w+)/, "")}`;
  const el = $("#mp-c"), w = Math.min(900, Math.max(320, W(el))), h = w * 0.62;
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
  const proj = d3.geoAlbersUsa().scale(1300).translate([487.5, 305]);
  const k = w / 975, g = svg.append("g").attr("transform", `scale(${k})`);
  g.append("path").attr("d", d3.geoPath()(topojson.feature(T.geo, T.geo.objects.states))).attr("fill","var(--soft)").attr("stroke","var(--card)").attr("stroke-width",1.2);
  const r = d3.scaleSqrt().domain([0, d3.max(of.slice(0,40))]).range([0, 34]);
  const pts = d3.range(40).map(i => ({i, c:M.coords[M.origins[i]], v: od[i] >= 30 ? on[i]/od[i]*100 : NaN, f: of[i]})).filter(p => p.f > 0).filter(p => p.c && proj([p.c[1], p.c[0]]))
    .map(p => ({...p, xy: proj([p.c[1], p.c[0]])})).sort((a,b) => b.f - a.f);
  g.selectAll("circle").data(pts).join("circle").attr("data-ap", p => M.origins[p.i]).attr("cx", p => p.xy[0]).attr("cy", p => p.xy[1]).attr("r", p => r(p.f))
    .attr("fill", p => isFinite(p.v) ? sc(p.v) : "var(--soft)").attr("fill-opacity", .92)
    .attr("stroke", p => p.i === S.org ? "var(--ink)" : "var(--card)").attr("stroke-width", p => p.i === S.org ? 3.5 : 1).style("cursor","pointer")
    .on("mousemove", (ev,p) => showTip(ev, `<b>${M.origins[p.i]}</b><br>${ms.label}: <b>${isFinite(p.v) ? f1(p.v) + "%" : "–"}</b><br><span style="color:var(--muted)">${fmt(p.f)} scheduled flights · click to ${p.i === S.org ? "clear the" : "set as"} airport filter</span>`))
    .on("mouseleave", hideTip).on("click", (ev,p) => { S.org = S.org === p.i ? -1 : p.i; hideTip(); render(); });
  // labels: largest airports + selected, avoid overlap
  const placed = [];
  for (const p of pts) { const lx = p.xy[0], ly = p.xy[1] - r(p.f) - 4/k; if (p.i !== S.org && (p.f < d3.quantile(pts.map(q=>q.f).sort(d3.ascending), .5))) continue;
    if (placed.some(q => Math.abs(q[0]-lx) < 36/k && Math.abs(q[1]-ly) < 15/k)) continue; placed.push([lx, ly]);
    g.append("text").attr("x", lx).attr("y", ly).attr("text-anchor","middle").style("font-size", (12/k) + "px").style("font-weight", p.i === S.org ? 700 : 500).style("pointer-events","none")
      .style("paint-order","stroke").style("stroke","var(--card)").style("stroke-width",3/k).text(M.origins[p.i]); }
  const lg = $("#mp-lg"); lg.innerHTML = ""; gradLegend(lg, d3.interpolateOrRd, dom, "Colour:", t => d3.format(dom[1] < 5 ? ".1f" : ".0f")(t) + "%");
  { const mxf = d3.max(pts, p => p.f) || 1, sz = [mxf/10, mxf/3, mxf].map(v => +d3.format(".1r")(v)); let cx = 0; const cs = sz.map(v => { const rr = Math.max(1.5, r(v)*k); cx += rr + 6; const c = `<circle cx="${cx}" cy="${40 - rr}" r="${rr}" fill="none" stroke="var(--muted)"/><text x="${cx}" y="${40 - 2*rr - 3}" text-anchor="middle" style="font-size:10px;fill:var(--muted)">${d3.format("~s")(v)}</text>`; cx += rr; return c; }).join("");
    lg.insertAdjacentHTML("beforeend", `<span>Size = scheduled flights: <svg width="${cx + 8}" height="42" style="vertical-align:middle;overflow:visible">${cs}</svg></span>`); }
  $("#mp-how").innerHTML = `<b>How to read:</b> a large dark circle is a busy airport where many flights are late; colour uses the same scale as the heatmap. The map ignores the airport filter so you can always compare airports. <b>Click</b> an airport to filter every view to it.`;
  $("#mp-ft").textContent = `Origin airport of the flight. Hawaii (HNL) is placed in the inset by the Albers USA projection.`;
}
function drawCal(){
  const {cm, mm, dm, org} = masks(), D = T.daily, f = new Float64Array(367), cx = f.slice(), dn = f.slice(), d15 = f.slice();
  for (let i = 0; i < D.rows; i++) { if (!cm[D.ci[i]] || (org >= 0 && D.oi[i] !== org)) continue; const k = D.doy[i]; f[k] += D.f[i]; cx[k] += D.cx[i]; dn[k] += D.dn[i]; d15[k] += D.d15[i]; }
  const isC = S.cal === "cx", label = isC ? "% of flights cancelled" : "% of departures 15+ min late";
  const days = d3.timeDays(new Date(2024,0,1), new Date(2025,0,1)).map((dt, j) => { const k = j + 1, dw = (dt.getDay() + 6) % 7 + 1;
    const inF = mm[dt.getMonth()+1] && dm[dw]; const nn = isC ? f[k] : dn[k]; return {dt, k, dw, inF, v: inF && nn >= 5 ? (isC ? cx[k]/f[k]*100 : d15[k]/dn[k]*100) : NaN, n: nn}; });
  const vmax = d3.max(days, d => d.v) || 1;
  const dom = S.hscale === "fixed" ? [0, 100] : [0, vmax];
  const sc = d3.scaleSequential(isC ? d3.interpolateReds : d3.interpolateOrRd).domain(dom);
  const top = [...days].filter(d => isFinite(d.v)).sort((a,b) => b.v - a.v).slice(0, 3);
  $("#cl-meta").textContent = `${label} per day · ${filterText().replace(/ · (Jan–Dec|[A-Z][a-z]{2}( [A-Z][a-z]{2})*)( · .*)?$/, (m) => m)} · highest: ${top.map(d => d3.timeFormat("%-d %b")(d.dt) + " " + f1(d.v) + "%").join(", ")}`;
  const el = $("#cl-c"), w = Math.max(320, W(el)), ml = 28, cs = Math.max(4, Math.floor((w - ml - 4) / 53)), h = cs * 7 + 34;
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
  const wk = dt => d3.timeMonday.count(d3.timeYear(dt), dt);
  svg.selectAll("rect").data(days).join("rect").attr("data-doy", d => d.k).attr("x", d => ml + wk(d.dt) * cs).attr("y", d => 16 + (d.dw - 1) * cs).attr("width", cs - 1).attr("height", cs - 1).attr("rx", 1.5)
    .attr("fill", d => d.inF ? (isFinite(d.v) ? sc(d.v) : "var(--soft)") : "transparent").attr("stroke", d => d.inF ? (S.day === d.k ? "var(--ink)" : null) : "var(--line)").attr("stroke-width", d => S.day === d.k ? 2 : .6)
    .style("cursor","pointer").on("mousemove", (ev,d) => showTip(ev, `<b>${d3.timeFormat("%a %-d %b %Y")(d.dt)}</b><br>${label}: <b>${isFinite(d.v) ? f1(d.v) + "%" : d.inF ? "–" : "outside the month/day filter"}</b><br><span style="color:var(--muted)">n = ${fmt(d.n)} · click for airlines</span>`))
    .on("mouseleave", hideTip).on("click", (ev,d) => { S.day = S.day === d.k ? null : d.k; hideTip(); render(); });
  MON.forEach((m,i) => svg.append("text").attr("x", ml + wk(new Date(2024,i,1)) * cs).attr("y", 11).style("font-size","10.5px").style("fill","var(--muted)").text(m));
  ["Mon","","Wed","","Fri","","Sun"].forEach((d,i) => d && svg.append("text").attr("x", ml - 4).attr("y", 16 + i*cs + cs*.75).attr("text-anchor","end").style("font-size","9.5px").style("fill","var(--muted)").text(d));
  const lg = $("#cl-lg"); lg.innerHTML = ""; gradLegend(lg, isC ? d3.interpolateReds : d3.interpolateOrRd, dom, "", t => d3.format(dom[1] < 5 ? ".1f" : ".0f")(t) + "%");
  // day drill-down
  let drill = "";
  if (S.day) { const per = d3.range(M.nc).map(() => [0,0,0,0]);
    for (let i = 0; i < D.rows; i++) { if (D.doy[i] !== S.day || !cm[D.ci[i]] || (org >= 0 && D.oi[i] !== org)) continue; const p = per[D.ci[i]]; p[0] += D.f[i]; p[1] += D.cx[i]; p[2] += D.dn[i]; p[3] += D.d15[i]; }
    const list = per.map((p,i) => ({i, n: isC ? p[0] : p[2], v: isC ? (p[0] ? p[1]/p[0]*100 : NaN) : (p[2] ? p[3]/p[2]*100 : NaN)})).filter(d => d.n >= 20).sort((a,b) => b.v - a.v);
    const dt = new Date(2024, 0, S.day);
    drill = `<div class="grp" style="margin-top:12px">${d3.timeFormat("%A %-d %B %Y")(dt)}: ${label} by airline <button class="linkbtn" id="dayX">close</button></div><div class="daybars">${list.map(d => `<span>${esc(M.names[d.i])}</span><div><div class="b" style="width:${Math.max(.5, d.v)}%;background:${sc(Math.max(d.v, dom[1]*.25))}"></div></div><span class="v">${f1(d.v)}%</span>`).join("")}</div><div class="mini">${list.length ? "Bar length is on a 0–100 % scale. Airlines with at least 20 flights that day." : "No airline had 20 or more flights that day in this selection."}</div>`; }
  $("#cl-how").innerHTML = `<b>How to read:</b> one square per day, weeks run left to right, Monday at the top. Isolated dark squares are disruption days; a dark vertical band is a bad week. <b>Click</b> a day to compare the airlines on that day.` + drill;
  if (S.day) $("#dayX").onclick = () => { S.day = null; render(); };
  $("#cl-ft").textContent = `Filters for airline and airport apply; days outside the month or weekday filter are left empty; days with fewer than 5 flights in the selection are grey. Colour scale follows the “Colour scale” setting.`;
}

/* ---------- render ---------- */
function render(){
  hideTip(); drawFilters();
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
  const t0 = performance.now();
  if (S.tab === "airlines") drawAirlines(); else if (S.tab === "snowball") drawSnowball(); else drawWhen();
  const ms = Math.round(performance.now() - t0);
  $("#perf").textContent = `${fmt(M.rowsInMemory)} aggregate rows in memory · this view computed and drawn in ${ms} ms`;
  if (SCALE > 1) $("#x10").style.display = "block";
  $("#nSel").textContent = filterText();
  toHash();
}
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); });
$("#reset").onclick = () => { S = structuredClone(DEF); render(); };
$("#copy").onclick = async () => { try { await navigator.clipboard.writeText(location.href); $("#copy").textContent = "Copied"; } catch(e) { $("#copy").textContent = "Copy the address bar"; } setTimeout(() => $("#copy").textContent = "Copy link", 1600); };
$("#carAll").onclick = () => { S.car = null; render(); $("#carDD").open = true; };
document.addEventListener("click", e => { const d = $("#carDD"); if (d.open && !d.contains(e.target)) d.open = false; });
$("#monAll").onclick = () => { S.mon = d3.range(1,13); render(); }; $("#monSum").onclick = () => { S.mon = [6,7,8]; render(); }; $("#monWin").onclick = () => { S.mon = [1,2,12]; render(); };
$("#dowAll").onclick = () => { S.dow = d3.range(1,8); render(); };
let rT, lastW = 0; const ro = new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (Math.abs(w - lastW) < 8) return; lastW = w; clearTimeout(rT); rT = setTimeout(() => M && T.cube && render(), 150); });
fromHash();
load().then(() => { ro.observe($("#main")); render(); window.__ready = true; }).catch(e => { $("#loading").textContent = "Could not load the data: " + e.message; });
window.__S = () => S; window.__set = o => { S = Object.assign(structuredClone(DEF), o); render(); };
}

/* Flight Delay Explorer — D3 v7.
   Data: pre-aggregated, additive counts per day of 2024 (see pipeline/build_tables.py).
   Every table is sorted by day, so a date window is one contiguous slice of rows. */
{
const $ = s => document.querySelector(s);
const fmt = d3.format(",");
const f1 = d3.format(".1f");
const f0 = d3.format(".0f");
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const DOW = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const DOWL = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const FB = ["First flight on time (<15 min)","First flight 15–59 min late","First flight 1–3 h late","First flight 3 h+ late"];
const PB = ["On time (<15)","15–29 min","30–59 min","60–119 min","120+ min"];
const BB = ["<30","30–44","45–59","60–89","90–119","120+"];
const PIN = d3.schemeDark2;
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---------- calendar helpers (2024 is the reference year; 1 Jan 2024 was a Monday) ---------- */
const Y0 = new Date(2024, 0, 1), NDAYS = 366;
const dateOf = k => new Date(2024, 0, k);
const doyOf = dt => d3.timeDay.count(Y0, dt) + 1;
const iso = k => d3.timeFormat("%Y-%m-%d")(dateOf(k));
const parseIso = s => { const d = d3.timeParse("%Y-%m-%d")(s); return d && d.getFullYear() === 2024 ? doyOf(d) : null; };
const dshort = k => d3.timeFormat("%a %-d %b")(dateOf(k));
const dnum = k => d3.timeFormat("%-d %b")(dateOf(k));
const MONTH_OF = new Uint8Array(NDAYS + 2), DOW_OF = new Uint8Array(NDAYS + 2);
for (let k = 1; k <= NDAYS; k++) { const d = dateOf(k); MONTH_OF[k] = d.getMonth() + 1; DOW_OF[k] = (d.getDay() + 6) % 7 + 1; }
const clampDay = k => Math.max(1, Math.min(NDAYS, k));

/* ---------- grades: named levels instead of a continuous scale ---------- */
const OR4 = ["#fef0d9","#fdcc8a","#fc8d59","#d7301f"], PU4 = ["#f1eef6","#bdc9e1","#74a9cf","#0570b0"];
const GR = {
  late:  {t:[10,20,30], pal:OR4, lab:["Almost never late","Sometimes late","Often late","Very often late"], hint:["fewer than 1 in 10","1 in 10 to 1 in 5","1 in 5 to 1 in 3","1 in 3 or more"]},
  late60:{t:[3,6,10],   pal:OR4, lab:["Rarely 1 h+ late","Sometimes 1 h+ late","Often 1 h+ late","Very often 1 h+ late"], hint:["under 3%","3–6%","6–10%","10% or more"]},
  cx:    {t:[1,2,4],    pal:OR4, lab:["Almost never cancelled","Sometimes cancelled","Often cancelled","Very often cancelled"], hint:["under 1%","1–2%","2–4%","4% or more"]},
  mean:  {t:[5,10,15],  pal:OR4, lab:["Almost no delay","Small delays","Noticeable delays","Long delays"], hint:["under 5 min","5–10 min","10–15 min","15 min or more"]},
  spread:{t:[25,50,75], pal:OR4, lab:["Usually recovers","Sometimes passes it on","Often passes it on","Almost always passes it on"], hint:["under 25%","25–50%","50–75%","75% or more"]},
  carry: {t:[25,50,75], pal:PU4, lab:["Little delay carried on","Some delay carried on","Most delay carried on","Almost all delay carried on"], hint:["under 25%","25–50%","50–75%","75% or more"]},
  overall:{t:[.75,1.5,2.25], pal:OR4, lab:["Very reliable","Reliable","Unreliable","Very unreliable"], hint:["","","",""]}
};
const gIdx = (g, v) => !isFinite(v) ? -1 : v < GR[g].t[0] ? 0 : v < GR[g].t[1] ? 1 : v < GR[g].t[2] ? 2 : 3;
const gCol = (g, v) => { const i = gIdx(g, v); return i < 0 ? "var(--soft)" : GR[g].pal[i]; };
const gLab = (g, v) => { const i = gIdx(g, v); return i < 0 ? "too few flights" : GR[g].lab[i]; };
const lum = c => { const r = d3.rgb(c); return (0.299*r.r + 0.587*r.g + 0.114*r.b) / 255; };
const txtOn = c => c.startsWith("var") ? "var(--muted)" : lum(c) < .55 ? "#fff" : "#1d2127";
const badge = (g, v) => `<span class="gb" style="background:${gCol(g,v)};color:${txtOn(gCol(g,v))}">${esc(gLab(g,v))}</span>`;
function gradeLegend(el, g, title, opts = {}){
  const G = GR[g];
  el.insertAdjacentHTML("beforeend", `<div class="glg">${title ? `<span class="glg-t">${title}</span>` : ""}${G.lab.map((l,i) => `<span class="gp"><i style="background:${G.pal[i]}"></i><b>${l}</b>${G.hint[i] ? `<small>${G.hint[i]}</small>` : ""}</span>`).join("")}${opts.few !== false ? `<span class="gp few"><i></i><b>Not enough flights</b>${opts.fewText ? `<small>${opts.fewText}</small>` : ""}</span>` : ""}</div>`);
}

let M, T = {};
const SCALE = +(new URLSearchParams(location.search).get("scale") || 1) === 10 ? 10 : 1;
const DEF = {tab:"airlines", car:null, org:-1, d0:1, d1:NDAYS, flex:0, steps:1, pin:[],
  order:["a15","a60","cx","mean","snow","pass"], sort:"score", br:null,
  lineBy:"carrier", facet:"none", vals:"abs", pin2:[],
  rows:"dow", meas:"d15", cal:"d15", day:null,
  ta:0, tb:5, out:233, ret:259, tflex:3};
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
const NAMES = ["day","hour","legs","prop"];
async function loadBin(name, man, onBytes){
  const r = await fetch(`data/${name}.bin`);
  const reader = r.body.getReader(); const parts = [];
  for(;;){ const {done, value} = await reader.read(); if (done) break; parts.push(value); onBytes(value.length); }
  const blob = new Blob(parts), head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const buf = head[0] === 0x1f && head[1] === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : await blob.arrayBuffer();
  const t = {rows: man.rows, start: man.start};
  const C = {uint8:Uint8Array, uint16:Uint16Array, int32:Int32Array};
  for (const c of man.cols) t[c.c] = new C[c.t](buf, c.o, c.n);
  return t;
}
async function load(){
  M = await (await fetch("data/meta.json")).json();
  let got = 0; const tot = 8.0e6;
  const on = b => { got += b; $("#prog").textContent = Math.min(100, Math.round(got / tot * 100)) + "%"; };
  const res = await Promise.all(NAMES.map(n => loadBin(n, M.tables[n], on)));
  NAMES.forEach((n,i) => T[n] = res[i]);
  if (SCALE > 1) for (const n of NAMES) { const t = T[n];   // each row repeated SCALE times in place: the day order is kept
    for (const k in t) if (k !== "rows" && k !== "start") { const a = t[k], b = new a.constructor(a.length * SCALE);
      for (let i = 0; i < a.length; i++) { const v = a[i], o = i * SCALE; for (let r = 0; r < SCALE; r++) b[o + r] = v; } t[k] = b; }
    t.rows *= SCALE; }
  M.rowsInMemory = d3.sum(NAMES, n => T[n].rows);
  T.geo = await (await fetch("data/states-albers-10m.json")).json();
  M.nc = M.carriers.length; M.no = M.origins.length;
}
/* rows of table t for days a..b (inclusive) */
const span = (t, a, b) => [t.start[a - 1] * SCALE, (b >= NDAYS ? t.rows / SCALE : t.start[b]) * SCALE];

/* ---------- filters ---------- */
const win = () => [clampDay(Math.min(S.d0, S.d1) - S.flex), clampDay(Math.max(S.d0, S.d1) + S.flex)];
function carMask(){ const cm = new Uint8Array(32); (S.car ?? d3.range(M.nc)).forEach(i => cm[i] = 1); return cm; }
function winText(){ const [a, b] = win(); return a === 1 && b === NDAYS ? "whole year" : `${dnum(a)} – ${dnum(b)} (${b - a + 1} days)`; }
function filterText(){
  const a = [];
  const cars = S.car ?? d3.range(M.nc);
  a.push(cars.length === M.nc ? "all airlines" : cars.length <= 3 ? cars.map(i => M.names[i]).join(", ") : cars.length + " airlines");
  a.push(S.org < 0 ? "all airports" : "from " + M.origins[S.org]);
  a.push(winText());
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
  return `${label ? `<span class="fl">${label}</span>` : ""}<span class="seg">${opts.map(([v,t]) => `<button data-v="${v}" aria-pressed="${String(v)===String(cur)}">${t}</button>`).join("")}</span>`;
}
function bindSeg(root, key, num){ root.querySelectorAll(`[data-key=${key}] button`).forEach(b => b.onclick = () => { S[key] = num ? +b.dataset.v : b.dataset.v; render(); }); }
const sel = (id, label, opts, cur) => `${label ? `<span class="fl">${label}</span>` : ""}<select id="${id}">${opts.map(([v,t]) => `<option value="${v}" ${String(cur)===String(v)?"selected":""}>${t}</option>`).join("")}</select>`;
const airportOpts = () => M.origins.slice(0,40).map((o,i) => [o,i]).sort().map(([o,i]) => [i, `${o} · ${M.city[o] || ""}`]);
const PRESETS = [["Whole year",1,NDAYS],["January",1,31],["Spring break (9–24 Mar)",69,84],["Summer holidays (15 Jun – 31 Aug)",167,244],["Thanksgiving week (23 Nov – 1 Dec)",328,336],["Christmas (18–31 Dec)",353,366]];
function drawFilters(){
  const cc = $("#carChips"); cc.innerHTML = "";
  const cars = new Set(S.car ?? d3.range(M.nc));
  d3.range(M.nc).sort((a,b) => d3.ascending(M.names[a], M.names[b])).forEach(i => cc.append(chip(M.names[i], cars.has(i), () => {
    const s = new Set(S.car ?? d3.range(M.nc)); s.has(i) ? s.delete(i) : s.add(i); if (!s.size) return;
    S.car = s.size === M.nc ? null : [...s].sort((a,b)=>a-b); render(); $("#carDD").open = true; }, M.carriers[i])));
  $("#carSum").textContent = (cars.size === M.nc ? "All 15 airlines" : cars.size <= 2 ? [...cars].map(i => M.names[i]).join(", ") : cars.size + " airlines") + " ▾";
  const og = $("#org");
  og.innerHTML = `<option value="-1">All airports</option>` + airportOpts().map(([i,t]) => `<option value="${i}">${t}</option>`).join("") + `<option value="40">Other airports (outside the top 40)</option>`;
  og.value = S.org; og.onchange = () => { S.org = +og.value; render(); };
  $("#d0").value = iso(Math.min(S.d0, S.d1)); $("#d1").value = iso(Math.max(S.d0, S.d1));
  $("#flexSeg").innerHTML = seg("", [[0,"Exact"],[1,"± 1 day"],[3,"± 3 days"],[7,"± 1 week"]], S.flex);
  $("#flexSeg").querySelectorAll("button").forEach(b => b.onclick = () => { S.flex = +b.dataset.v; render(); });
  const pr = $("#preset"); pr.innerHTML = `<option value="">Quick picks…</option>` + PRESETS.map((p,i) => `<option value="${i}">${p[0]}</option>`).join("");
  pr.onchange = () => { const p = PRESETS[+pr.value]; if (p) { S.d0 = p[1]; S.d1 = p[2]; S.flex = 0; S.day = null; render(); } };
  $("#winTxt").innerHTML = `<b>Window:</b> ${winText()}`;
  $("#steps").style.display = S.steps ? "" : "none"; $("#stepsBtn").style.display = S.steps ? "none" : "";
}
function tools(id, html){ const t = document.createElement("div"); t.className = "tools"; t.innerHTML = html;
  const c = $(`#${id}-c`); c.parentNode.insertBefore(t, c); return t; }
function pinChips(el, arr, name, key){
  if (!arr.length) { el.innerHTML = `<span class="mini">Click a line or a name to highlight it (up to 8).</span>`; return; }
  el.innerHTML = ""; arr.forEach((i,j) => { const b = chip("✕ " + name(i), true, () => { S[key] = S[key].filter(x => x !== i); render(); });
    b.style.borderColor = PIN[j % 8]; b.style.color = PIN[j % 8]; b.style.background = "transparent"; el.append(b); });
}
function togglePin(key, i){ const a = S[key]; S[key] = a.includes(i) ? a.filter(x => x !== i) : [...a, i].slice(-8); render(); }

/* ---------- shared chart helpers ---------- */
function card(id, title, steps){ return `<section class="card" id="${id}"><h2>${title}</h2><div class="meta" id="${id}-meta"></div>${steps ? `<ol class="look">${steps.map(s => `<li>${s}</li>`).join("")}</ol>` : ""}<div id="${id}-c"></div><div class="legend" id="${id}-lg"></div><div class="how" id="${id}-how"></div><div class="foot" id="${id}-ft"></div></section>`; }
function answer(title, items){ return `<section class="answer"><div class="ans-h"><span class="ans-i" aria-hidden="true">✓</span>${title}</div><ul>${items.filter(Boolean).map(s => `<li>${s}</li>`).join("")}</ul><div class="mini">Computed from the data for your current window and filters. The charts below show why.</div></section>`; }
const W = el => el.clientWidth || 800;

/* =====================================================================
   TAB 1 · Airline reliability: parallel coordinates with grade bands + report card
   ===================================================================== */
const DIMS = {
  a15:{label:"Arrived 15+ min late", unit:"%", g:"late"},
  a60:{label:"Arrived 60+ min late", unit:"%", g:"late60"},
  cx:{label:"Cancelled", unit:"%", g:"cx"},
  mean:{label:"Mean arrival delay", unit:"min", g:"mean"},
  snow:{label:"Left late after a late incoming plane", unit:"%", g:"spread"},
  pass:{label:"Share of incoming delay passed on", unit:"%", g:"carry"}};
const SHORT = {a15:"punctuality", a60:"long delays", cx:"cancellations", mean:"mean delay", snow:"stopping a delay from spreading", pass:"absorbing incoming delay"};
function airlineStats(){
  const [a0, a1] = win(), org = S.org, c = T.day, p = T.prop, A = d3.range(M.nc).map(() => ({f:0,cx:0,an:0,a15:0,a60:0,as:0,pn:0,pd:0,pi:0,pc:0}));
  let [lo, hi] = span(c, a0, a1);
  for (let i = lo; i < hi; i++) { if (org >= 0 && c.oi[i] !== org) continue;
    const a = A[c.ci[i]]; a.f += c.f[i]; a.cx += c.cx[i]; a.an += c.an[i]; a.a15 += c.a15[i]; a.a60 += c.a60[i]; a.as += c.asum[i]; }
  [lo, hi] = span(p, a0, a1);
  for (let i = lo; i < hi; i++) { if (p.pb[i] === 0 || (org >= 0 && p.oi[i] !== org)) continue;
    const a = A[p.ci[i]]; a.pn += p.n[i]; a.pd += p.d15[i]; a.pi += p.ins[i]; a.pc += p.car[i]; }
  const cars = S.car ?? d3.range(M.nc);
  const out = cars.map(i => { const a = A[i]; return {i, name:M.names[i], n:a.f, an:a.an, pn:a.pn,
    a15: a.an ? a.a15/a.an*100 : NaN, a60: a.an ? a.a60/a.an*100 : NaN, cx: a.f ? a.cx/a.f*100 : NaN,
    mean: a.an ? a.as/a.an : NaN, snow: a.pn >= 30 ? a.pd/a.pn*100 : NaN, pass: a.pi && a.pn >= 30 ? a.pc/a.pi*100 : NaN}; })
    .filter(d => d.n >= 200);
  const keys = Object.keys(DIMS);
  for (const k of keys) { const r = [...out].filter(d => isFinite(d[k])).sort((a,b) => a[k] - b[k]); r.forEach((d,j) => d["rk_" + k] = j + 1); }
  for (const d of out) { const gs = keys.map(k => gIdx(DIMS[k].g, d[k])).filter(v => v >= 0); d.score = gs.length ? d3.mean(gs) : NaN;
    d.rankMean = d3.mean(keys.filter(k => d["rk_" + k]).map(k => d["rk_" + k])); }
  return out;
}
let hoverCar = null;
function airlineAnswer(data){
  if (!data.length) return answer("Answer for your selection", ["Too few flights in this selection. Widen the dates or add airlines."]);
  const by = (k) => [...data].filter(d => isFinite(d[k])).sort((a,b) => a[k] - b[k]);
  const best = [...data].sort((a,b) => a.score - b.score || a.rankMean - b.rankMean);
  const b0 = best[0], n = data.length;
  const w = data.map(d => { const ks = Object.keys(DIMS).filter(k => d["rk_" + k]); const hiK = ks.reduce((p,k) => d["rk_"+k] > d["rk_"+p] ? k : p, ks[0]), loK = ks.reduce((p,k) => d["rk_"+k] < d["rk_"+p] ? k : p, ks[0]);
    return {d, hiK, loK, gap: d["rk_"+hiK] - d["rk_"+loK]}; }).sort((a,b) => b.gap - a.gap)[0];
  const p = by("a15")[0], c = by("cx")[0], s = by("snow")[0];
  return answer("Answer for your selection: which airline is really reliable?", [
    `<b>Most reliable overall: ${esc(b0.name)}</b> ${badge("overall", b0.score)}, then ${best.slice(1,3).map(d => esc(d.name)).join(" and ")} (best average grade over the six measures).`,
    p && c && s ? `Fewest late arrivals: <b>${esc(p.name)}</b> (${f1(p.a15)}%). Fewest cancellations: <b>${esc(c.name)}</b> (${f1(c.cx)}%). Best at stopping a delay from spreading: <b>${esc(s.name)}</b> (${f0(s.snow)}% late after a late incoming plane).` : "",
    w && w.gap >= Math.max(5, n / 2) ? `<b>One average hides a lot:</b> ${esc(w.d.name)} is #${w.d["rk_"+w.loK]} of ${n} on ${SHORT[w.loK]} but #${w.d["rk_"+w.hiK]} on ${SHORT[w.hiK]}.` : ""]);
}
function drawAirlines(){
  const main = $("#main");
  const data = airlineStats(), tot = d3.sum(data, d => d.n);
  main.innerHTML = airlineAnswer(data) +
    card("pc", "Every airline's profile across six reliability measures", ["Lines that stay in the pale top band are reliable on every measure.", "Look for lines that cross: those airlines swap rank between two measures.", "Click an airline to follow it (it stays highlighted in question 2); brush an axis to keep only a range."]) +
    card("ht", "Report card: the same airlines as grades and exact values", ["The first column sums up the six grades.", "Click a column title to rank the airlines by that measure."]);
  const t1 = tools("pc", `<span class="tg"><span class="fl">Highlighted</span><span class="chips" id="pinChips"></span></span>`);
  pinChips(t1.querySelector("#pinChips"), S.pin, i => M.names[i], "pin");
  $("#pc-meta").textContent = `${data.length} airlines · ${fmt(tot)} scheduled flights · ${filterText()}`;
  const el = $("#pc-c"), w = Math.max(640, W(el)), h = 440, mt = 58, mb = 26, ml = 70, mr = 120;
  const keys = S.order.filter(k => DIMS[k]);
  const x = d3.scalePoint().domain(keys).range([ml, w - mr]);
  const y = {};
  for (const k of keys) { const D = DIMS[k], G = GR[D.g];
    const ext = d3.extent(data, d => d[k]); const lo = Math.min(ext[0] ?? 0, 0), hi = Math.max(ext[1] ?? 1, G.t[2] * 1.15);
    y[k] = d3.scaleLinear().domain([lo, hi]).range([mt, h - mb]).nice(); }   // up = better: low values at the top
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h).attr("role","img").attr("aria-label","Parallel coordinates of airline reliability");
  // grade bands behind every axis
  for (const k of keys) { const G = GR[DIMS[k].g], dom = y[k].domain(), cuts = [dom[0], ...G.t, dom[1]];
    for (let j = 0; j < 4; j++) { const y0 = y[k](Math.max(dom[0], cuts[j])), y1 = y[k](Math.min(dom[1], cuts[j+1])); if (y1 <= y0) continue;
      svg.append("rect").attr("x", x(k) - 9).attr("width", 18).attr("y", y0).attr("height", y1 - y0).attr("fill", G.pal[j]).attr("rx", 2).attr("opacity", .9)
        .on("mousemove", ev => showTip(ev, `<b>${esc(DIMS[k].label)}</b><br>${badge(DIMS[k].g, (cuts[j] + Math.min(cuts[j+1], 1e9)) / 2 || cuts[j])} ${G.hint[j]}`)).on("mouseleave", hideTip); } }
  const pinCol = i => { const j = S.pin.indexOf(i); return j < 0 ? null : PIN[j % 8]; };
  const br = S.br || {}; const active = d => keys.every(k => { const b = br[k]; if (!b) return true; return d[k] >= Math.min(b[0], b[1]) && d[k] <= Math.max(b[0], b[1]); });
  const line = d => d3.line().defined(p => isFinite(p[1]))(keys.map(k => [x(k), y[k](d[k])]));
  const anyBrush = keys.some(k => br[k]);
  const gL = svg.append("g").attr("fill","none");
  const order = [...data].sort((a,b) => (pinCol(a.i)?1:0) - (pinCol(b.i)?1:0));
  const paths = gL.selectAll("path").data(order).join("path").attr("d", line).attr("data-car", d => M.names[d.i])
    .attr("stroke", d => pinCol(d.i) || (anyBrush && active(d) ? "var(--ink)" : "var(--ctx)"))
    .attr("stroke-width", d => pinCol(d.i) ? 3.2 : 1.6).attr("opacity", d => pinCol(d.i) || (!anyBrush || active(d)) ? 1 : .22)
    .style("cursor","pointer")
    .on("mousemove", (ev,d) => { hl(d.i); showTip(ev, carTip(d)); }).on("mouseleave", () => { hl(null); hideTip(); })
    .on("click", (ev,d) => togglePin("pin", d.i));
  const ax = svg.selectAll("g.axis").data(keys).join("g").attr("class","axis ax").attr("transform", k => `translate(${x(k) - 9},0)`);
  ax.each(function(k){ const D = DIMS[k], g = d3.select(this);
    g.call(d3.axisLeft(y[k]).ticks(5).tickFormat(v => D.unit === "%" ? v + "%" : v + " min"));
    g.select(".domain").attr("stroke","var(--muted)").attr("opacity",.5);
    const t = g.append("g").attr("class","ttl").attr("transform","translate(9,0)").style("cursor","grab");
    const words = D.label.split(" "), lines = []; let cur = "";
    for (const wd of words) { if ((cur + " " + wd).trim().length > 16) { lines.push(cur.trim()); cur = wd; } else cur += " " + wd; } lines.push(cur.trim());
    lines.slice(-3).forEach((ln, j, arr) => t.append("text").attr("y", mt - 26 - (arr.length - 1 - j) * 12).attr("text-anchor","middle").style("font-size","11.5px").style("font-weight",600).style("fill","var(--ink)").text(ln));
    t.append("text").attr("y", mt - 12).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--acc)").text("↑ better");
    const bz = d3.brushY().extent([[0, mt], [18, h - mb]]).on("end", ev => { if (!ev.sourceEvent) return; const nb = {...(S.br || {})};
      if (ev.selection) nb[k] = ev.selection.map(p => +y[k].invert(p).toFixed(2)); else delete nb[k]; S.br = Object.keys(nb).length ? nb : null; render(); });
    const bg = g.append("g").attr("class","brush").call(bz); if (br[k]) bg.call(bz.move, br[k].map(v => y[k](v)).sort((a, b) => a - b));
    bg.selectAll(".selection").attr("fill","var(--ink)").attr("fill-opacity",.12).attr("stroke","var(--ink)");
  });
  ax.select(".ttl").call(d3.drag().on("drag", function(ev,k){ d3.select(this.parentNode).attr("transform", `translate(${ev.x - 9},0)`); this.__x = ev.x; })
    .on("end", function(ev,k){ if (this.__x == null) return; const pos = keys.map(kk => [kk, kk === k ? this.__x : x(kk)]).sort((a,b) => a[1]-b[1]).map(a => a[0]);
      S.order = pos.concat(S.order.filter(kk => !pos.includes(kk))); render(); }));
  const last = keys[keys.length - 1];
  const lab = data.filter(d => isFinite(d[last])).map(d => ({d, y: y[last](d[last])})).sort((a,b) => a.y - b.y);
  for (let i = 1; i < lab.length; i++) lab[i].y = Math.max(lab[i].y, lab[i-1].y + 12.5);
  const over = lab.length ? lab[lab.length-1].y - (h - 4) : 0; if (over > 0) lab.forEach(l => l.y -= over);
  svg.append("g").selectAll("text").data(lab).join("text").attr("data-lab", l => l.d.name).attr("x", x(last) + 18).attr("y", l => l.y + 4)
    .style("font-size","11.5px").style("cursor","pointer").style("font-weight", l => pinCol(l.d.i) ? 700 : 400)
    .style("fill", l => pinCol(l.d.i) || "var(--muted)").text(l => l.d.name)
    .on("click", (ev,l) => togglePin("pin", l.d.i)).on("mousemove", (ev,l) => { hl(l.d.i); showTip(ev, carTip(l.d)); }).on("mouseleave", () => { hl(null); hideTip(); });
  svg.append("g").selectAll("line").data(lab).join("line").attr("x1", x(last)+10).attr("x2", x(last)+15)
    .attr("y1", l => y[last](l.d[last])).attr("y2", l => l.y).attr("stroke","var(--line)");
  function hl(i){ hoverCar = i; paths.attr("stroke-width", d => d.i === i ? 3.6 : pinCol(d.i) ? 3.2 : 1.6).attr("stroke", d => d.i === i ? (pinCol(d.i) || "var(--ink)") : pinCol(d.i) || (anyBrush && active(d) ? "var(--ink)" : "var(--ctx)"));
    d3.selectAll("#ht tr").classed("hl", function(){ return +this.dataset.i === i; }); }
  const nAct = data.filter(active).length;
  const lg = $("#pc-lg");
  lg.innerHTML = `<div class="glg"><span class="glg-t">Bands on each axis</span><span class="gp"><i style="background:${OR4[0]}"></i><b>Best grade</b><small>e.g. almost never late</small></span><span class="gp"><i style="background:${OR4[1]}"></i><b>2nd</b></span><span class="gp"><i style="background:${OR4[2]}"></i><b>3rd</b></span><span class="gp"><i style="background:${OR4[3]}"></i><b>Worst grade</b><small>e.g. very often late</small></span><span class="gp"><i style="background:${PU4[2]}"></i><b>Delay carried on</b><small>same 4 steps, blue</small></span></div>` +
    `<div class="glg">${anyBrush ? `<span class="gp"><i style="background:var(--ink);height:4px"></i><b>inside every brush (${nAct})</b></span> <button class="linkbtn" id="clrBr">clear brushes</button>` : ""}${S.pin.map((i,j) => `<span class="gp"><i style="background:${PIN[j%8]};height:4px"></i><b>${esc(M.names[i])}</b></span>`).join("")}</div>`;
  if (anyBrush) $("#clrBr").onclick = () => { S.br = null; render(); };
  $("#pc-how").innerHTML = `<b>How to read:</b> one line per airline; each axis is one measure, with the good end at the top. The coloured band behind an axis shows the grade of that value (hover a band for its name and range). <b>Interact:</b> hover a line for its values, click to highlight, brush an axis, drag an axis title to reorder.`;
  $("#pc-ft").textContent = `Late = arrival delay ≥ 15 min (BTS standard) over operated flights with a known arrival time. Cancelled = share of scheduled flights. "Left late after a late incoming plane" = share of departures ≥ 15 min late when the same aircraft's previous flight landed ≥ 15 min late. "Share of incoming delay passed on" = delay minutes carried into the next departure ÷ incoming late minutes. Airlines with < 200 flights in the selection are hidden.`;
  drawHeatTable(data);
}
function carTip(d){ return `<b>${esc(d.name)}</b> ${badge("overall", d.score)}<br>` + Object.keys(DIMS).map(k => `${DIMS[k].label}: <b>${isFinite(d[k]) ? f1(d[k]) + (DIMS[k].unit === "%" ? "%" : " min") : "–"}</b> · ${esc(gLab(DIMS[k].g, d[k]))}`).join("<br>") + `<br><span style="color:var(--muted)">n = ${fmt(d.n)} flights · ${fmt(d.pn)} late-incoming connections</span>`; }
function drawHeatTable(data){
  const keys = S.order.filter(k => DIMS[k]);
  const sk = S.sort;
  const rows = [...data].sort((a,b) => sk === "score" ? (a.score - b.score || a.rankMean - b.rankMean) : (a[sk] - b[sk]));
  const pinCol = i => { const j = S.pin.indexOf(i); return j < 0 ? null : PIN[j % 8]; };
  $("#ht-meta").textContent = `Ranked by ${sk === "score" ? "overall grade" : DIMS[sk].label.toLowerCase()} (best first) · ${filterText()}`;
  $("#ht-c").innerHTML = `<div class="scroll"><table class="ht"><thead><tr><th style="text-align:start">#  Airline</th><th data-k="score" class="${sk==="score"?"sorted":""}">Overall${sk==="score"?" ▾":""}</th>${keys.map(k => `<th data-k="${k}" class="${k===sk?"sorted":""}">${DIMS[k].label}${k===sk?" ▾":""}</th>`).join("")}</tr></thead><tbody>
    ${rows.map((d,r) => `<tr data-i="${d.i}"><td class="nm">${r+1}. ${pinCol(d.i) ? `<span class="dot" style="background:${pinCol(d.i)}"></span>` : ""}${esc(d.name)}</td><td>${badge("overall", d.score)}</td>${keys.map(k => { const c = gCol(DIMS[k].g, d[k]); return `<td style="background:${c};color:${txtOn(c)}" title="${esc(gLab(DIMS[k].g, d[k]))}">${isFinite(d[k]) ? f1(d[k]) + (DIMS[k].unit === "%" ? "%" : "") : "–"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  $("#ht-c").querySelectorAll("th[data-k]").forEach(th => th.onclick = () => { S.sort = th.dataset.k; render(); });
  $("#ht-c").querySelectorAll("tr[data-i]").forEach(tr => { tr.onclick = () => togglePin("pin", +tr.dataset.i);
    tr.onmouseenter = () => d3.selectAll("#pc-c path").filter(d => d && d.i === +tr.dataset.i).attr("stroke-width", 3.6).attr("stroke", d => pinCol(d.i) || "var(--ink)").raise();
    tr.onmouseleave = () => d3.selectAll("#pc-c path").filter(d => d && d.i === +tr.dataset.i).attr("stroke-width", d => pinCol(d.i) ? 3.2 : 1.6).attr("stroke", d => pinCol(d.i) || "var(--ctx)"); });
  const lg = $("#ht-lg"); lg.innerHTML = "";
  gradeLegend(lg, "late", "Arrivals 15+ min late", {few:false}); gradeLegend(lg, "spread", "After a late incoming plane", {few:false});
  lg.insertAdjacentHTML("beforeend", `<div class="glg"><span class="glg-t">Overall</span>${GR.overall.lab.map((l,i) => `<span class="gp"><i style="background:${OR4[i]}"></i><b>${l}</b></span>`).join("")}<small class="mini">average of the six grades · hover a cell for its grade name</small></div>`);
  $("#ht-how").innerHTML = `<b>How to read:</b> every cell is coloured by its grade (same four steps in every column, pale = good, dark red = bad); the number is the exact value. Cancellations, 1 h+ delays and mean delay use their own limits, shown when you hover a band in the chart above.`;
  $("#ht-ft").textContent = `Same numbers and filters as the chart above. Values are rates over the whole selection, not averages of daily rates.`;
}

/* =====================================================================
   TAB 2 · Snowball: multi-dimensional spaghetti + two graded heatmaps
   ===================================================================== */
const SEASON = m => [0,0,0,1,1,1,2,2,2,3,3,3,0][m];
const SEAS = ["Winter (Dec–Feb)","Spring (Mar–May)","Summer (Jun–Aug)","Fall (Sep–Nov)"];
function groupName(by, g){ return by === "carrier" ? M.names[g] : by === "origin" ? (g === 40 ? "Other airports" : M.origins[g]) : by === "month" ? MON[g-1] : by === "dow" ? DOWL[g-1] : FB[g]; }
function snowData(){
  const cm = carMask(), org = S.org, L = T.legs, [a0, a1] = win(), [lo, hi] = span(L, a0, a1);
  const keyOf = {carrier:i => L.ci[i], origin:i => L.oi[i], month:i => MONTH_OF[L.doy[i]], dow:i => DOW_OF[L.doy[i]], fb:i => L.fb[i]}[S.lineBy];
  const fac = S.facet === "fb" ? i => L.fb[i] : S.facet === "season" ? i => SEASON[MONTH_OF[L.doy[i]]] : () => 0;
  const G = new Map(), O = new Map(), ALL = {n:new Float64Array(9), d:new Float64Array(9)};
  for (let i = lo; i < hi; i++) { if (!cm[L.ci[i]] || (org >= 0 && L.oi[i] !== org)) continue;
    const f = fac(i), g = keyOf(i), l = L.L[i];
    const kk = f * 1000 + g; let a = G.get(kk); if (!a) G.set(kk, a = {f, g, n:new Float64Array(9), d:new Float64Array(9)});
    a.n[l] += L.n[i]; a.d[l] += L.d15[i];
    let o = O.get(f); if (!o) O.set(f, o = {f, g:-1, n:new Float64Array(9), d:new Float64Array(9)});
    o.n[l] += L.n[i]; o.d[l] += L.d15[i];
    if (L.fb[i] !== 4) { ALL.n[l] += L.n[i]; ALL.d[l] += L.d15[i]; } }
  return {G:[...G.values()], O, ALL};
}
function propData(){
  const cm = carMask(), org = S.org, P = T.prop, [a0, a1] = win(), [lo, hi] = span(P, a0, a1);
  const n = new Float64Array(30), d = n.slice(), ins = n.slice(), car = n.slice();
  for (let i = lo; i < hi; i++) { if (!cm[P.ci[i]] || (org >= 0 && P.oi[i] !== org)) continue;
    const k = P.pb[i] * 6 + P.bb[i]; n[k] += P.n[i]; d[k] += P.d15[i]; ins[k] += P.ins[i]; car[k] += P.car[i]; }
  return {n, d, ins, car};
}
function snowAnswer(sd, pd){
  const A = sd.ALL, pc = l => A.n[l] >= 100 ? A.d[l] / A.n[l] * 100 : NaN;
  let lastL = 7; while (lastL > 2 && !(A.n[lastL] >= 100)) lastL--;
  const s = d3.range(30), sum = (arr, ks) => d3.sum(ks, k => arr[k]);
  const lateK = s.filter(k => k >= 6), okK = s.filter(k => k < 6);
  const pl = sum(pd.n, lateK) ? sum(pd.d, lateK) / sum(pd.n, lateK) * 100 : NaN, po = sum(pd.n, okK) ? sum(pd.d, okK) / sum(pd.n, okK) * 100 : NaN;
  const c1 = 6, c4 = 10;   // 15–29 min late landing with <30 or 90–119 min ground time
  const g1 = pd.n[c1] >= 50 ? pd.d[c1] / pd.n[c1] * 100 : NaN, g4 = pd.n[c4] >= 50 ? pd.d[c4] / pd.n[c4] * 100 : NaN;
  let grow = "";
  if (S.lineBy !== "fb" && S.facet === "none") {
    const rows = sd.G.filter(a => a.n[1] >= 300 && a.n[5] >= 300).map(a => ({a, g: a.d[5]/a.n[5]*100 - a.d[1]/a.n[1]*100})).sort((p,q) => q.g - p.g);
    if (rows.length >= 2) { const nm = {carrier:"airline",origin:"airport",month:"month",dow:"weekday"}[S.lineBy];
      grow = `Builds up the most by the 5th flight: <b>${esc(groupName(S.lineBy, rows[0].a.g))}</b> (+${f0(rows[0].g)} points); the least: <b>${esc(groupName(S.lineBy, rows[rows.length-1].a.g))}</b> (${rows[rows.length-1].g >= 0 ? "+" : ""}${f0(rows[rows.length-1].g)}), comparing every ${nm}.`; } }
  return answer("Answer for your selection: does one late flight spoil the day?", [
    isFinite(pc(1)) && isFinite(pc(lastL)) ? `<b>Yes, delays build up:</b> ${f1(pc(1))}% of an aircraft's 1st flights of the day leave 15+ min late ${badge("late", pc(1))}, but ${f1(pc(lastL))}% of its ${lastL}th flights ${badge("late", pc(lastL))}.` : "",
    isFinite(pl) ? `After a <b>late incoming plane</b>, ${f0(pl)}% of next departures leave late ${badge("spread", pl)}, compared with ${f0(po)}% after an on-time landing.` : "",
    isFinite(g1) && isFinite(g4) ? `<b>Ground time is the brake:</b> after a landing 15–29 min late, ${f0(g1)}% leave late with under 30 min on the ground, but only ${f0(g4)}% with 90–119 min.` : "",
    grow]);
}
function drawSnowball(){
  const main = $("#main");
  const sd = snowData(), pd = propData();
  main.innerHTML = snowAnswer(sd, pd) + card("sp", "Delay by the aircraft's n-th flight of the day", ["Follow the dashed line (all flights): it climbs through the grade bands as the same plane keeps flying.", "Choose what one line stands for and compare the slopes.", "Split into small multiples by how late the first flight was: the story changes after a bad start."]) +
    `<div class="row2">${card("pa", "Next departure left 15+ min late", ["Read across a row: more ground time, paler cells."])}${card("pb", "Share of the incoming delay passed on", ["Hover a cell to see the same cell in both maps."])}</div>`;
  const t2 = tools("sp", `<span class="tg">${sel("lineBy","One line per",[["carrier","Airline"],["origin","Origin airport of the flight"],["month","Month"],["dow","Day of the week"],["fb","How late the plane's first flight was"]],S.lineBy)}</span>
    <span class="tg">${sel("facet","Small multiples by",[["none","None"],["fb","How late the first flight was"],["season","Season"]].filter(o => o[0] !== S.lineBy),S.facet)}</span>
    <span class="tg" data-key="vals">${seg("Values", [["abs","% late"],["chg","Change vs 1st flight"]], S.vals)}</span>
    <span class="tg"><span class="fl">Highlighted</span><span class="chips" id="pinChips"></span></span><span class="mini" id="valsNote"></span>`);
  t2.querySelector("#lineBy").onchange = e => { S.lineBy = e.target.value; S.pin2 = []; if (S.facet === S.lineBy) S.facet = "none"; render(); };
  t2.querySelector("#facet").onchange = e => { S.facet = e.target.value; render(); };
  bindSeg(t2,"vals");
  if (S.lineBy === "carrier") pinChips(t2.querySelector("#pinChips"), S.pin, i => M.names[i], "pin");
  else pinChips(t2.querySelector("#pinChips"), S.pin2, i => groupName(S.lineBy, i), "pin2");
  const {G, O} = sd;
  const fbMode = S.lineBy === "fb" || S.facet === "fb";
  const vals = fbMode ? "abs" : S.vals;
  $("#valsNote").textContent = fbMode && S.vals === "chg" ? "Change vs 1st flight is off: when grouping by the first flight, the 1st flight itself defines the group." : "";
  const x0 = fbMode ? 2 : 1;
  const val = (a, l) => { if (!a.n[l]) return NaN; const v = a.d[l]/a.n[l]*100; return vals === "chg" ? v - a.d[1]/a.n[1]*100 : v; };
  const facets = S.facet === "none" ? [0] : [0,1,2,3];
  const fname = f => S.facet === "fb" ? FB[f] : S.facet === "season" ? SEAS[f] : "";
  const totN = d3.sum([...O.values()], o => d3.sum(o.n));
  $("#sp-meta").textContent = `Y: ${vals==="chg" ? "change in % of departures 15+ min late (points)" : "% of departures 15+ min late"} · ${fmt(totN)} operated departures linked to their aircraft's day · ${G.length} lines · ${filterText()}`;
  const el = $("#sp-c"), wAll = Math.max(600, W(el)), cols = facets.length === 1 ? 1 : (wAll > 1000 ? 4 : 2);
  const pw = (wAll - (cols - 1) * 14) / cols, ph = facets.length === 1 ? 420 : 290, mt = 26, mb = 34, ml = 46, mr = facets.length === 1 ? 160 : 86;
  const allv = []; for (const a of G) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) allv.push(val(a,l));
  for (const o of O.values()) for (let l = x0; l <= 8; l++) allv.push(val(o,l));
  let ext = d3.extent(allv.filter(isFinite)); if (!ext[0] && ext[0] !== 0) ext = [0, 40];
  if (vals === "abs") ext = [0, Math.min(100, Math.max(35, ext[1] * 1.05))];
  const xs = d3.scaleLinear().domain([x0, 8]).range([ml, pw - mr]);
  const ys = d3.scaleLinear().domain(ext).nice().range([ph - mb, mt]);
  const pins = S.lineBy === "carrier" ? S.pin : S.pin2, pinKey = S.lineBy === "carrier" ? "pin" : "pin2";
  const pinCol = g => { const j = pins.indexOf(g); return j < 0 ? null : PIN[j % 8]; };
  const unit = vals === "chg" ? " pts" : "%";
  const wrap = d3.select(el).append("div").style("display","grid").style("grid-template-columns", `repeat(${cols}, minmax(0,1fr))`).style("gap","14px");
  const ln = a => d3.line().defined(d => isFinite(d[1])).x(d => xs(d[0])).y(d => ys(d[1]))(d3.range(x0, 9).map(l => [l, a.n[l] >= 30 ? val(a,l) : NaN]));
  for (const f of facets) {
    const svg = wrap.append("svg").attr("width", pw).attr("height", ph).attr("role","img").attr("aria-label","Spaghetti chart of delay by flight of the day");
    if (vals === "abs") { const G4 = GR.late, cuts = [0, ...G4.t, ys.domain()[1]];   // grade bands instead of a plain scale
      for (let j = 0; j < 4; j++) { const yA = ys(Math.min(cuts[j+1], ys.domain()[1])), yB = ys(cuts[j]);
        svg.append("rect").attr("x", ml).attr("width", pw - ml - mr).attr("y", yA).attr("height", Math.max(0, yB - yA)).attr("fill", G4.pal[j]).attr("opacity", .32);
        if (facets.length === 1) svg.append("text").attr("x", pw - mr + 4).attr("y", yA + 12).style("font-size","10px").style("fill","var(--muted)").style("font-style","italic").text(j === 3 ? G4.lab[j] : ""); } }
    if (fname(f)) svg.append("text").attr("x", ml).attr("y", 14).style("font-size","12.5px").style("font-weight",600).text(fname(f));
    svg.append("g").attr("class","ax").attr("transform",`translate(0,${ph-mb})`).call(d3.axisBottom(xs).ticks(8 - x0).tickFormat(v => v === 8 ? "8th+" : d3.format("d")(v) + ({1:"st",2:"nd",3:"rd"}[v] || "th")));
    svg.append("g").attr("class","ax").attr("transform",`translate(${ml},0)`).call(d3.axisLeft(ys).ticks(6).tickFormat(v => v + (vals==="chg"?"":"%")));
    svg.append("text").attr("x", (ml + pw - mr) / 2).attr("y", ph - 4).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Aircraft's flight of the day");
    if (vals === "chg") svg.append("line").attr("x1", ml).attr("x2", pw - mr).attr("y1", ys(0)).attr("y2", ys(0)).attr("stroke","var(--muted)").attr("stroke-dasharray","2 3");
    const A = G.filter(a => a.f === f).sort((a,b) => (pinCol(a.g)?1:0) - (pinCol(b.g)?1:0));
    const g = svg.append("g").attr("fill","none");
    const paths = g.selectAll("path").data(A).join("path").attr("d", ln).attr("data-g", a => groupName(S.lineBy, a.g)).attr("data-f", f).attr("stroke", a => pinCol(a.g) || "var(--ctx2)")
      .attr("stroke-width", a => pinCol(a.g) ? 2.8 : 1.3).attr("opacity", a => pinCol(a.g) ? 1 : .8);
    const o = O.get(f);
    if (o) g.append("path").attr("d", ln(o)).attr("stroke","var(--ink)").attr("stroke-width",2.4).attr("stroke-dasharray","6 4");
    const pts = []; for (const a of A) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) pts.push({a, l, v:val(a,l), n:a.n[l]});
    svg.append("g").selectAll("circle").data(pts.filter(p => pinCol(p.a.g) || p.n < 300)).join("circle")
      .attr("cx", p => xs(p.l)).attr("cy", p => ys(p.v)).attr("r", p => pinCol(p.a.g) ? 3.6 : 2.4)
      .attr("fill", p => p.n < 300 ? "var(--card)" : pinCol(p.a.g)).attr("stroke", p => pinCol(p.a.g) || "var(--ctx2)").attr("stroke-width",1.3);
    const lastV = a => { for (let l = 8; l >= x0; l--) if (a.n[l] >= 300) return [l, val(a,l)]; return null; };
    let lab = A.map(a => ({a, e:lastV(a)})).filter(d => d.e);
    if (facets.length > 1) lab = lab.filter(d => pinCol(d.a.g));
    else { const srt = [...lab].sort((p,q) => p.e[1] - q.e[1]); const keep = new Set([srt[0], srt[srt.length-1], ...lab.filter(d => pinCol(d.a.g))]); if (lab.length <= 16) lab.forEach(d => keep.add(d)); lab = lab.filter(d => keep.has(d)); }
    const L2 = lab.map(d => ({...d, y: ys(d.e[1])})).sort((p,q) => p.y - q.y);
    if (o) { const oe = lastV(o); if (oe) L2.push({a:o, e:oe, y:ys(oe[1]), all:true}); L2.sort((p,q) => p.y - q.y); }
    for (let i = 1; i < L2.length; i++) L2[i].y = Math.max(L2[i].y, L2[i-1].y + 12);
    svg.append("g").selectAll("line").data(L2).join("line").attr("x1", d => xs(d.e[0]) + 2).attr("x2", xs(8) + 8).attr("y1", d => ys(d.e[1])).attr("y2", d => d.y).attr("stroke","var(--line)");
    svg.append("g").selectAll("text").data(L2).join("text").attr("data-lab", d => d.all ? "All selected" : groupName(S.lineBy, d.a.g)).attr("x", xs(8) + 10).attr("y", d => d.y + 4).style("font-size","11px")
      .style("font-weight", d => d.all || pinCol(d.a.g) ? 700 : 400).style("fill", d => d.all ? "var(--ink)" : pinCol(d.a.g) || "var(--muted)")
      .text(d => d.all ? "All selected" : groupName(S.lineBy, d.a.g));
    const hp = []; for (const a of A) for (let l = x0; l <= 8; l++) if (a.n[l] >= 30) hp.push([xs(l), ys(val(a,l)), a, l]);
    if (!hp.length) continue;
    const del = d3.Delaunay.from(hp, p => p[0], p => p[1]);
    svg.append("rect").attr("x", ml).attr("y", mt).attr("width", pw - ml - mr + 20).attr("height", ph - mt - mb).attr("fill","transparent").style("cursor","pointer")
      .on("mousemove", ev => { const [mx, my] = d3.pointer(ev); const k = del.find(mx, my); if (k < 0) return; const [, , a] = hp[k];
        paths.attr("stroke", b => b === a ? (pinCol(b.g) || "var(--ink)") : pinCol(b.g) || "var(--ctx2)").attr("stroke-width", b => b === a ? 3.2 : pinCol(b.g) ? 2.8 : 1.3).filter(b => b === a).raise();
        const rowsT = d3.range(x0, 9).filter(q => a.n[q] >= 30).map(q => `${q === 8 ? "8th+" : q + "."}: <b>${f1(val(a,q))}${unit}</b>${vals === "abs" ? " · " + esc(gLab("late", val(a,q))) : ""} <span style="color:var(--muted)">n=${fmt(a.n[q])}</span>`).join("<br>");
        showTip(ev, `<b>${esc(groupName(S.lineBy, a.g))}</b>${fname(f) ? "<br><span style='color:var(--muted)'>" + esc(fname(f)) + "</span>" : ""}<br>${rowsT}<br><span style="color:var(--muted)">click to highlight</span>`); })
      .on("mouseleave", () => { hideTip(); paths.attr("stroke", b => pinCol(b.g) || "var(--ctx2)").attr("stroke-width", b => pinCol(b.g) ? 2.8 : 1.3); })
      .on("click", ev => { const [mx, my] = d3.pointer(ev); const k = del.find(mx, my); if (k >= 0) togglePin(pinKey, hp[k][2].g); });
  }
  const lg = $("#sp-lg"); lg.innerHTML = "";
  if (vals === "abs") gradeLegend(lg, "late", "Background bands", {few:false});
  lg.insertAdjacentHTML("beforeend", `<div class="glg"><span class="gp"><i style="background:var(--ctx2);height:3px"></i><b>one ${esc({carrier:"airline",origin:"airport",month:"month",dow:"weekday",fb:"first-flight group"}[S.lineBy])}</b></span><span class="gp"><i style="height:3px;background:repeating-linear-gradient(90deg,var(--ink) 0 6px,transparent 6px 10px)"></i><b>all selected flights</b></span><span class="gp"><svg width="12" height="12"><circle cx="6" cy="6" r="3.5" fill="var(--card)" stroke="var(--ctx2)" stroke-width="1.4"/></svg><b>fewer than 300 departures</b><small>less certain</small></span>` +
    pins.map((g,j) => `<span class="gp"><i style="background:${PIN[j%8]};height:4px"></i><b>${esc(groupName(S.lineBy, g))}</b></span>`).join("") + `</div>`);
  $("#sp-how").innerHTML = `<b>How to read:</b> the x-axis counts an aircraft's departures on one day (1st, 2nd, …). A line that climbs into the darker bands means delays build up as the same plane keeps flying. <b>Interact:</b> hover to see a line's values, grades and n; click to highlight. "Change vs 1st flight" starts every line at zero, so you compare how much each grows.`;
  $("#sp-ft").textContent = `Population: operated departures whose aircraft (tail number) and day could be linked; n-th flight = order by scheduled departure. Points with fewer than 30 departures are not drawn. Late = departure delay ≥ 15 min.`;
  drawProp(pd);
}
function drawProp(pd){
  const {n, d, ins, car} = pd;
  const tot = d3.sum(n), late = d3.sum(n.slice(6));
  const meta = `${fmt(tot)} same-aircraft connections (${fmt(late)} after a late landing) · ${filterText()}`;
  const mk = (id, valf, g, title, rowsFrom) => {
    $(`#${id}-meta`).textContent = meta;
    const el = $(`#${id}-c`), w = Math.max(320, W(el)), ml = 92, mt = 8, mb = 40, cw = (w - ml - 6) / 6, ch = 40, h = mt + ch * 5 + mb;
    const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
    for (let r = 0; r < 5; r++) { svg.append("text").attr("x", ml - 8).attr("y", mt + r*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11.5px").text(PB[r]);
      for (let c = 0; c < 6; c++) { const k = r*6 + c, v = r < rowsFrom || n[k] < 50 ? NaN : valf(k);
        const gg = svg.append("g").attr("transform", `translate(${ml + c*cw},${mt + r*ch})`).attr("data-cell", k);
        const fill = r < rowsFrom ? "transparent" : gCol(g, v);
        gg.append("rect").attr("width", cw - 3).attr("height", ch - 3).attr("rx", 5).attr("fill", fill).attr("stroke", r < rowsFrom ? "var(--line)" : null);
        gg.append("text").attr("x", (cw-3)/2).attr("y", ch/2 + 3).attr("text-anchor","middle").style("font-size","12px").style("font-weight",600)
          .style("fill", txtOn(fill === "transparent" ? "var(--x)" : fill)).text(r < rowsFrom ? "–" : isFinite(v) ? Math.round(v) + "%" : "few");
        gg.on("mousemove", ev => { d3.selectAll(`[data-cell="${k}"] rect`).attr("stroke","var(--ink)").attr("stroke-width",2);
            showTip(ev, `<b>Incoming plane landed ${PB[r]} late · ground time ${BB[c]} min</b><br>Next departure 15+ min late: <b>${n[k] ? f1(d[k]/n[k]*100) : "–"}%</b> · ${esc(gLab("spread", n[k] >= 50 ? d[k]/n[k]*100 : NaN))}<br>${r ? `Incoming delay passed on: <b>${ins[k] ? f1(car[k]/ins[k]*100) : "–"}%</b> · ${esc(gLab("carry", n[k] >= 50 && ins[k] ? car[k]/ins[k]*100 : NaN))}<br>` : ""}<span style="color:var(--muted)">n = ${fmt(n[k])} connections</span>`); })
          .on("mouseleave", () => { d3.selectAll(`[data-cell="${k}"] rect`).attr("stroke", null); hideTip(); }); } }
    BB.forEach((b,c) => svg.append("text").attr("x", ml + c*cw + cw/2).attr("y", mt + 5*ch + 14).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text(b));
    svg.append("text").attr("x", ml + 3*cw).attr("y", h - 6).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Scheduled ground time before the next departure (min)");
    const lg = $(`#${id}-lg`); lg.innerHTML = ""; gradeLegend(lg, g, title, {fewText:"under 50 connections"});
  };
  mk("pa", k => d[k]/n[k]*100, "spread", "Next departure", 0);
  mk("pb", k => ins[k] ? Math.min(100, car[k]/ins[k]*100) : NaN, "carry", "Incoming delay", 1);
  $("#pa-how").innerHTML = `<b>How to read:</b> rows = how late the plane landed from its previous flight, columns = how much ground time the schedule left. The four steps are fixed (0–25–50–75–100 %), so a dark cell is high in absolute terms.`;
  $("#pb-how").innerHTML = `<b>How to read:</b> of every minute the plane landed late, the share still there at the next departure. "Almost all carried on" = the delay rolled on; "little" = the ground time absorbed it.`;
  $("#pa-ft").textContent = $("#pb-ft").textContent = `Connections = consecutive flights of the same tail number on the same day, previous destination = next origin, positive ground time.`;
}

/* =====================================================================
   TAB 3 · When and where: hour heatmap + airport map + calendar
   ===================================================================== */
const MEAS = [{k:"d15", label:"% of departures 15+ min late", num:"d15", den:"dn", g:"late"}, {k:"cx", label:"% of flights cancelled", num:"cx", den:"f", g:"cx"}];
const MINN = 100;
function whenData(){
  const ms = MEAS.find(m => m.k === S.meas), cm = carMask(), org = S.org, C = T.hour, [a0, a1] = win(), [lo, hi] = span(C, a0, a1);
  const rkey = {dow:i => DOW_OF[C.doy[i]], month:i => MONTH_OF[C.doy[i]], carrier:i => C.ci[i], origin:i => C.oi[i]}[S.rows];
  const num = new Float64Array(64 * 24), den = num.slice(), hN = new Float64Array(24), hD = hN.slice(), wN = new Float64Array(8), wD = wN.slice();
  const NUM = C[ms.num], DEN = C[ms.den];
  for (let i = lo; i < hi; i++) { if (!cm[C.ci[i]] || (org >= 0 && C.oi[i] !== org)) continue;
    const nv = NUM[i], dv = DEN[i], hh = C.dep_hour[i], k = rkey(i) * 24 + hh; num[k] += nv; den[k] += dv; hN[hh] += nv; hD[hh] += dv; const dw = DOW_OF[C.doy[i]]; wN[dw] += nv; wD[dw] += dv; }
  // airports and days from the day table
  const D = T.day, on = new Float64Array(41), od = on.slice(), of = on.slice(); let [l2, h2] = span(D, a0, a1);
  for (let i = l2; i < h2; i++) { if (!cm[D.ci[i]]) continue; const o = D.oi[i]; on[o] += D[ms.num][i]; od[o] += D[ms.den][i]; of[o] += D.f[i]; }
  return {ms, num, den, hN, hD, wN, wD, on, od, of};
}
function dayData(){   // whole year, for the calendar
  const cm = carMask(), org = S.org, D = T.day, f = new Float64Array(NDAYS + 2), cx = f.slice(), dn = f.slice(), d15 = f.slice();
  for (let i = 0; i < D.rows; i++) { if (!cm[D.ci[i]] || (org >= 0 && D.oi[i] !== org)) continue; const k = D.doy[i]; f[k] += D.f[i]; cx[k] += D.cx[i]; dn[k] += D.dn[i]; d15[k] += D.d15[i]; }
  return {f, cx, dn, d15};
}
function whenAnswer(w, dd){
  const {ms, hN, hD, wN, wD, on, od} = w, g = ms.g;
  const hrs = d3.range(24).filter(h => hD[h] >= MINN).map(h => ({h, v: hN[h]/hD[h]*100}));
  const bh = d3.least(hrs, d => d.v), wh = d3.greatest(hrs, d => d.v);
  const wk = d3.range(1,8).filter(d => wD[d] >= MINN).map(d => ({d, v: wN[d]/wD[d]*100}));
  const bw = d3.least(wk, d => d.v), ww = d3.greatest(wk, d => d.v);
  const ap = d3.range(40).filter(o => od[o] >= 500).map(o => ({o, v: on[o]/od[o]*100}));
  const ba = d3.least(ap, d => d.v), wa = d3.greatest(ap, d => d.v);
  const [a0, a1] = win(), isC = S.cal === "cx", gc = isC ? "cx" : "late";
  const days = d3.range(a0, a1 + 1).map(k => ({k, v: isC ? (dd.f[k] >= 20 ? dd.cx[k]/dd.f[k]*100 : NaN) : (dd.dn[k] >= 20 ? dd.d15[k]/dd.dn[k]*100 : NaN)})).filter(d => isFinite(d.v));
  const wd = d3.greatest(days, d => d.v), bd = d3.least(days, d => d.v);
  const hr = h => `${String(h).padStart(2,"0")}:00`;
  return answer(`Answer for your selection: when and where is the risk lowest? <span class="mini">(${esc(ms.label)})</span>`, [
    bh && wh ? `<b>${bh.h < 10 ? "Fly early" : "Best hour"}:</b> the safest departure hour is ${hr(bh.h)} (${f1(bh.v)}%) ${badge(g, bh.v)}; the riskiest is ${hr(wh.h)} (${f1(wh.v)}%) ${badge(g, wh.v)}.` : "",
    bw && ww && wk.length >= 3 ? `The weekday matters less than the hour: best <b>${DOWL[bw.d-1]}</b> (${f1(bw.v)}%), worst <b>${DOWL[ww.d-1]}</b> (${f1(ww.v)}%).` : "",
    ba && wa ? `Among the 40 busiest airports: best <b>${M.origins[ba.o]}</b> (${esc(M.city[M.origins[ba.o]])}, ${f1(ba.v)}%), worst <b>${M.origins[wa.o]}</b> (${esc(M.city[M.origins[wa.o]])}, ${f1(wa.v)}%).` : "",
    wd && days.length > 1 ? `Worst day in your window (${isC ? "cancellations" : "late departures"}): <b>${dshort(wd.k)}</b> (${f1(wd.v)}%) ${badge(gc, wd.v)}; best: ${dshort(bd.k)} (${f1(bd.v)}%).` : ""]);
}
function drawWhen(){
  const main = $("#main");
  const w = whenData(), dd = dayData(), ms = w.ms;
  main.innerHTML = whenAnswer(w, dd) + card("hm", "When? Departure hour against " + {dow:"day of the week", month:"month", carrier:"airline", origin:"origin airport"}[S.rows], ["Read left to right: cells turn from pale to red as the day goes on.", "Switch the rows to airline or airport to find who has the steepest evening rise."]) +
    card("mp", "Where? The 40 busiest origin airports", ["Big dark circles are busy airports with many late departures.", "Click an airport to filter every view to it."]) +
    card("cl", "Which days? 2024 calendar", ["Your date window is outlined; dark squares are bad days.", "Click a day to compare the airlines on that day."]);
  const t3 = tools("hm", `<span class="tg">${sel("rows","Rows",[["dow","Day of the week"],["month","Month"],["carrier","Airline"],["origin","Origin airport"]],S.rows)}</span>
    <span class="tg" data-key="meas">${seg("Measure", MEAS.map(m => [m.k, m.k === "d15" ? "Late departures" : "Cancellations"]), S.meas)}</span>`);
  t3.querySelector("#rows").onchange = e => { S.rows = e.target.value; render(); };
  bindSeg(t3,"meas");
  const t4 = tools("cl", `<span class="tg" data-key="cal">${seg("Calendar shows", [["d15","Late departures"],["cx","Cancellations"]], S.cal)}</span>`);
  bindSeg(t4,"cal");
  const {num, den} = w, g = ms.g;
  let rows = S.rows === "dow" ? [1,2,3,4,5,6,7] : S.rows === "month" ? d3.range(1,13) : S.rows === "carrier" ? (S.car ?? d3.range(M.nc)) : d3.range(40);
  const rowTot = r => { let a = 0, b = 0; for (let hh = 0; hh < 24; hh++) { a += num[r*24+hh]; b += den[r*24+hh]; } return [a, b]; };
  rows = rows.filter(r => rowTot(r)[1] > 0);
  if (S.rows === "carrier" || S.rows === "origin") rows.sort((a,b) => { const p = rowTot(a), q = rowTot(b); return p[0]/p[1] - q[0]/q[1]; });
  const rname = r => S.rows === "dow" ? DOW[r-1] : S.rows === "month" ? MON[r-1] : S.rows === "carrier" ? M.names[r] : M.origins[r];
  const totD = d3.sum(rows, r => rowTot(r)[1]);
  $("#hm-meta").textContent = `${fmt(totD)} ${ms.den === "f" ? "scheduled flights" : "departures"} · ${ms.label} · ${filterText()}`;
  const el = $("#hm-c"), wd = Math.max(640, W(el)), ml = 78, mr = 70, mt = 46, cw = (wd - ml - mr) / 24, ch = Math.max(16, Math.min(30, 420 / Math.max(1, rows.length))), h = mt + rows.length * ch + 30;
  const svg = d3.select(el).append("svg").attr("width", wd).attr("height", h);
  const colT = d3.range(24).map(hh => { let a = 0, b = 0; for (const r of rows) { a += num[r*24+hh]; b += den[r*24+hh]; } return b >= MINN ? a/b*100 : NaN; });
  const mx = d3.max(colT) || 1, yb = d3.scaleLinear().domain([0, mx]).range([0, 30]);
  colT.forEach((v,hh) => { if (!isFinite(v)) return; svg.append("rect").attr("x", ml + hh*cw + 1).attr("y", mt - 6 - yb(v)).attr("width", cw - 2).attr("height", yb(v)).attr("rx", 2).attr("fill", gCol(g, v)).attr("stroke","var(--muted)").attr("stroke-width",.3)
    .on("mousemove", ev => showTip(ev, `<b>${hh}:00–${hh}:59, all rows</b><br>${ms.label}: <b>${f1(v)}%</b> · ${esc(gLab(g, v))}`)).on("mouseleave", hideTip); });
  svg.append("text").attr("x", ml - 6).attr("y", mt - 12).attr("text-anchor","end").style("font-size","10.5px").style("fill","var(--muted)").text("all rows");
  rows.forEach((r, ri) => {
    svg.append("text").attr("x", ml - 6).attr("y", mt + ri*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11.5px").text(rname(r));
    for (let hh = 0; hh < 24; hh++) { const k = r*24 + hh, v = den[k] >= MINN ? num[k]/den[k]*100 : NaN;
      svg.append("rect").attr("data-hm", `${rname(r)}-${hh}`).attr("x", ml + hh*cw).attr("y", mt + ri*ch).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3)
        .attr("fill", gCol(g, v))
        .on("mousemove", ev => showTip(ev, `<b>${esc(rname(r))}, ${hh}:00–${hh}:59</b><br>${ms.label}: <b>${isFinite(v) ? f1(v) + "%" : "too few flights"}</b>${isFinite(v) ? " · " + esc(gLab(g, v)) : ""}<br><span style="color:var(--muted)">n = ${fmt(den[k])}</span>`)).on("mouseleave", hideTip); }
    const [a, b] = rowTot(r), v = a/b*100;
    svg.append("rect").attr("x", wd - mr + 6).attr("y", mt + ri*ch + 2).attr("width", 14).attr("height", ch - 6).attr("rx", 3).attr("fill", gCol(g, v));
    svg.append("text").attr("x", wd - 4).attr("y", mt + ri*ch + ch/2 + 4).attr("text-anchor","end").style("font-size","11px").style("font-variant-numeric","tabular-nums").text(f1(v) + "%");
  });
  d3.range(0, 24, 2).forEach(hh => svg.append("text").attr("x", ml + hh*cw + cw/2).attr("y", mt + rows.length*ch + 14).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--muted)").text(hh));
  svg.append("text").attr("x", ml + 12*cw).attr("y", h - 2).attr("text-anchor","middle").style("font-size","11.5px").style("fill","var(--muted)").text("Scheduled departure hour (local time)");
  const lg = $("#hm-lg"); lg.innerHTML = ""; gradeLegend(lg, g, "", {fewText:"under 100 flights"});
  $("#hm-how").innerHTML = `<b>How to read:</b> each cell is one row × one departure hour, coloured by its grade. The bars on top are each hour across all rows; the column on the right is each row across all hours.`;
  $("#hm-ft").textContent = `Hour = scheduled departure hour at the origin airport. Rates are computed from summed counts for the current filters.${S.rows === "carrier" || S.rows === "origin" ? " Rows sorted from lowest to highest overall rate." : ""}`;
  drawMap(w);
  drawCal(dd);
}
function drawMap(w){
  const {ms, on, od, of} = w, g = ms.g;
  $("#mp-meta").textContent = `${ms.label} · circle area = scheduled flights · ${filterText().replace(/ · (all airports|from \w+)/, "")}`;
  const el = $("#mp-c"), wd = Math.min(900, Math.max(320, W(el))), h = wd * 0.62;
  const svg = d3.select(el).append("svg").attr("width", wd).attr("height", h);
  const proj = d3.geoAlbersUsa().scale(1300).translate([487.5, 305]);
  const k = wd / 975, gg = svg.append("g").attr("transform", `scale(${k})`);
  gg.append("path").attr("d", d3.geoPath()(topojson.feature(T.geo, T.geo.objects.states))).attr("fill","var(--soft)").attr("stroke","var(--card)").attr("stroke-width",1.2);
  const r = d3.scaleSqrt().domain([0, d3.max(of.slice(0,40)) || 1]).range([0, 34]);
  const pts = d3.range(40).map(i => ({i, c:M.coords[M.origins[i]], v: od[i] >= 30 ? on[i]/od[i]*100 : NaN, f: of[i]})).filter(p => p.f > 0).filter(p => p.c && proj([p.c[1], p.c[0]]))
    .map(p => ({...p, xy: proj([p.c[1], p.c[0]])})).sort((a,b) => b.f - a.f);
  gg.selectAll("circle").data(pts).join("circle").attr("data-ap", p => M.origins[p.i]).attr("cx", p => p.xy[0]).attr("cy", p => p.xy[1]).attr("r", p => r(p.f))
    .attr("fill", p => gCol(g, p.v)).attr("fill-opacity", .95)
    .attr("stroke", p => p.i === S.org ? "var(--ink)" : "#8a8f96").attr("stroke-width", p => p.i === S.org ? 3.5 : .8).style("cursor","pointer")
    .on("mousemove", (ev,p) => showTip(ev, `<b>${M.origins[p.i]} · ${esc(M.city[M.origins[p.i]] || "")}</b><br>${ms.label}: <b>${isFinite(p.v) ? f1(p.v) + "%" : "–"}</b> · ${esc(gLab(g, p.v))}<br><span style="color:var(--muted)">${fmt(p.f)} scheduled flights · click to ${p.i === S.org ? "clear the" : "set as"} airport filter</span>`))
    .on("mouseleave", hideTip).on("click", (ev,p) => { S.org = S.org === p.i ? -1 : p.i; hideTip(); render(); });
  const placed = [], med = d3.quantile(pts.map(q=>q.f).sort(d3.ascending), .5);
  for (const p of pts) { const lx = p.xy[0], ly = p.xy[1] - r(p.f) - 4/k; if (p.i !== S.org && p.f < med) continue;
    if (placed.some(q => Math.abs(q[0]-lx) < 36/k && Math.abs(q[1]-ly) < 15/k)) continue; placed.push([lx, ly]);
    gg.append("text").attr("x", lx).attr("y", ly).attr("text-anchor","middle").style("font-size", (12/k) + "px").style("font-weight", p.i === S.org ? 700 : 500).style("pointer-events","none")
      .style("paint-order","stroke").style("stroke","var(--card)").style("stroke-width",3/k).text(M.origins[p.i]); }
  const lg = $("#mp-lg"); lg.innerHTML = ""; gradeLegend(lg, g, "Colour", {fewText:"under 30 flights"});
  { const mxf = d3.max(pts, p => p.f) || 1, sz = [mxf/10, mxf/3, mxf].map(v => +d3.format(".1r")(v)); let cx = 0; const cs = sz.map(v => { const rr = Math.max(1.5, r(v)*k); cx += rr + 6; const c = `<circle cx="${cx}" cy="${40 - rr}" r="${rr}" fill="none" stroke="var(--muted)"/><text x="${cx}" y="${40 - 2*rr - 3}" text-anchor="middle" style="font-size:10px;fill:var(--muted)">${d3.format("~s")(v)}</text>`; cx += rr; return c; }).join("");
    lg.insertAdjacentHTML("beforeend", `<div class="glg"><span class="glg-t">Size</span><span class="gp"><svg width="${cx + 8}" height="42" style="vertical-align:middle;overflow:visible">${cs}</svg><b>scheduled flights</b></span></div>`); }
  $("#mp-how").innerHTML = `<b>How to read:</b> colour = grade of the airport, size = how busy it is. The map ignores the airport filter so you can always compare airports.`;
  $("#mp-ft").textContent = `Origin airport of the flight. Hawaii (HNL) is placed in the inset by the Albers USA projection.`;
}
function drawCal(dd){
  const cm = carMask(), org = S.org, D = T.day, {f, cx, dn, d15} = dd;
  const isC = S.cal === "cx", label = isC ? "% of flights cancelled" : "% of departures 15+ min late", g = isC ? "cx" : "late";
  const [a0, a1] = win();
  const days = d3.range(1, NDAYS + 1).map(k => { const nn = isC ? f[k] : dn[k]; return {k, dt: dateOf(k), dw: DOW_OF[k], inW: k >= a0 && k <= a1, v: nn >= 5 ? (isC ? cx[k]/f[k]*100 : d15[k]/dn[k]*100) : NaN, n: nn}; });
  const inw = days.filter(d => d.inW && isFinite(d.v)), top = [...inw].sort((a,b) => b.v - a.v).slice(0, 3);
  $("#cl-meta").textContent = `${label} per day · window ${winText()} · worst days in the window: ${top.map(d => dnum(d.k) + " " + f1(d.v) + "%").join(", ")}`;
  const el = $("#cl-c"), w = Math.max(320, W(el)), ml = 28, cs = Math.max(4, Math.floor((w - ml - 4) / 53)), h = cs * 7 + 34;
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
  const wk = dt => d3.timeMonday.count(d3.timeYear(dt), dt);
  svg.selectAll("rect.d").data(days).join("rect").attr("class","d").attr("data-doy", d => d.k).attr("x", d => ml + wk(d.dt) * cs).attr("y", d => 16 + (d.dw - 1) * cs).attr("width", cs - 1.5).attr("height", cs - 1.5).attr("rx", 2)
    .attr("fill", d => gCol(g, d.v)).attr("opacity", d => d.inW ? 1 : .35).attr("stroke", d => S.day === d.k ? "var(--ink)" : null).attr("stroke-width", 2)
    .style("cursor","pointer").on("mousemove", (ev,d) => showTip(ev, `<b>${d3.timeFormat("%a %-d %b %Y")(d.dt)}</b><br>${label}: <b>${isFinite(d.v) ? f1(d.v) + "%" : "–"}</b> · ${esc(gLab(g, d.v))}<br><span style="color:var(--muted)">n = ${fmt(d.n)} · click for airlines</span>`))
    .on("mouseleave", hideTip).on("click", (ev,d) => { S.day = S.day === d.k ? null : d.k; hideTip(); render(); });
  if (!(a0 === 1 && a1 === NDAYS)) {   // outline the window
    const xs = d3.range(a0, a1 + 1).map(k => [ml + wk(dateOf(k)) * cs, 16 + (DOW_OF[k] - 1) * cs]);
    svg.append("g").selectAll("rect").data(xs).join("rect").attr("x", p => p[0] - 1).attr("y", p => p[1] - 1).attr("width", cs + .5).attr("height", cs + .5).attr("fill","none").attr("stroke","var(--ink)").attr("stroke-width",.8).attr("opacity",.5).style("pointer-events","none"); }
  MON.forEach((m,i) => svg.append("text").attr("x", ml + wk(new Date(2024,i,1)) * cs).attr("y", 11).style("font-size","10.5px").style("fill","var(--muted)").text(m));
  ["Mon","","Wed","","Fri","","Sun"].forEach((d,i) => d && svg.append("text").attr("x", ml - 4).attr("y", 16 + i*cs + cs*.75).attr("text-anchor","end").style("font-size","9.5px").style("fill","var(--muted)").text(d));
  const lg = $("#cl-lg"); lg.innerHTML = ""; gradeLegend(lg, g, "", {fewText:"under 5 flights"});
  let drill = "";
  if (S.day) { const per = d3.range(M.nc).map(() => [0,0,0,0]); const [lo, hi] = span(D, S.day, S.day);
    for (let i = lo; i < hi; i++) { if (!cm[D.ci[i]] || (org >= 0 && D.oi[i] !== org)) continue; const p = per[D.ci[i]]; p[0] += D.f[i]; p[1] += D.cx[i]; p[2] += D.dn[i]; p[3] += D.d15[i]; }
    const list = per.map((p,i) => ({i, n: isC ? p[0] : p[2], v: isC ? (p[0] ? p[1]/p[0]*100 : NaN) : (p[2] ? p[3]/p[2]*100 : NaN)})).filter(d => d.n >= 20).sort((a,b) => b.v - a.v);
    drill = `<div class="grp" style="margin-top:12px">${d3.timeFormat("%A %-d %B %Y")(dateOf(S.day))}: ${label} by airline <button class="linkbtn" id="dayUse">use this day as my window</button> <button class="linkbtn" id="dayX">close</button></div><div class="daybars">${list.map(d => `<span>${esc(M.names[d.i])}</span><div><div class="b" style="width:${Math.max(.5, d.v)}%;background:${gCol(g, d.v)};border:1px solid #c9c4bb"></div></div><span class="v">${f1(d.v)}%</span>`).join("")}</div><div class="mini">${list.length ? "Bar length is on a 0–100 % scale, colour is the grade. Airlines with at least 20 flights that day." : "No airline had 20 or more flights that day in this selection."}</div>`; }
  $("#cl-how").innerHTML = `<b>How to read:</b> one square per day, weeks run left to right, Monday at the top. Isolated dark squares are disruption days; a dark vertical band is a bad week.` + drill;
  if (S.day) { $("#dayX").onclick = () => { S.day = null; render(); }; $("#dayUse").onclick = () => { S.d0 = S.d1 = S.day; S.flex = 0; render(); }; }
  $("#cl-ft").textContent = `Airline and airport filters apply; the date window is outlined and the rest of the year is faded.`;
}

/* =====================================================================
   TAB 4 · Plan a round trip: busy hours and late departures around the outbound and return dates
   ===================================================================== */
const TH0 = 5, TH1 = 23, TMIN = 15;   // hours shown; a cell needs 15 departures for a grade
/* Recommendations rank slots by a cautious estimate: the upper end of an 80% Wilson interval of the late share,
   so an hour with 16 flights and 0 late does not beat an hour with 80 flights and 2 late. */
const wilsonHi = (k, n, z = 1.2816) => { if (!n) return 1; const p = k / n, z2 = z * z; return (p + z2/(2*n) + z * Math.sqrt(p*(1-p)/n + z2/(4*n*n))) / (1 + z2/n); };
function tripGrid(ap, center){
  const cm = carMask(), C = T.hour, a0 = clampDay(center - S.tflex), a1 = clampDay(center + S.tflex), [lo, hi] = span(C, a0, a1);
  const nd = a1 - a0 + 1, f = new Float64Array(nd * 24), dn = f.slice(), d15 = f.slice(), cx = f.slice();
  for (let i = lo; i < hi; i++) { if (C.oi[i] !== ap || !cm[C.ci[i]]) continue; const k = (C.doy[i] - a0) * 24 + C.dep_hour[i]; f[k] += C.f[i]; dn[k] += C.dn[i]; d15[k] += C.d15[i]; cx[k] += C.cx[i]; }
  const cells = [];
  for (let j = 0; j < nd; j++) for (let hh = 0; hh < 24; hh++) { const k = j*24 + hh; cells.push({doy: a0 + j, hh, f: f[k], dn: dn[k], v: dn[k] >= TMIN ? d15[k]/dn[k]*100 : NaN, hi: wilsonHi(d15[k], dn[k]), cx: f[k] ? cx[k]/f[k]*100 : NaN}); }
  const dayS = d3.range(nd).map(j => { let F = 0, N = 0, L = 0, X = 0; for (let hh = 0; hh < 24; hh++) { const k = j*24+hh; F += f[k]; N += dn[k]; L += d15[k]; X += cx[k]; } return {doy: a0 + j, f: F, v: N >= 30 ? L/N*100 : NaN, cx: F ? X/F*100 : NaN}; });
  return {a0, a1, cells, dayS};
}
function bestSlots(grid, n = 3){ return grid.cells.filter(c => isFinite(c.v) && c.hh >= TH0 && c.hh <= TH1).sort((a,b) => a.hi - b.hi || a.f - b.f).slice(0, n); }
function monthCal(el, ap, center, onPick){
  const cm = carMask(), D = T.day, d0 = clampDay(center - S.tflex), d1 = clampDay(center + S.tflex);
  const mA = MONTH_OF[d0], mB = MONTH_OF[d1], months = d3.range(mA, mB + 1);
  const first = doyOf(new Date(2024, mA - 1, 1)), last = mB === 12 ? NDAYS : doyOf(new Date(2024, mB, 1)) - 1;
  const f = {}, dn = {}, d15 = {}; const [lo, hi] = span(D, first, last);
  for (let i = lo; i < hi; i++) { if (D.oi[i] !== ap || !cm[D.ci[i]]) continue; const k = D.doy[i]; f[k] = (f[k]||0) + D.f[i]; dn[k] = (dn[k]||0) + D.dn[i]; d15[k] = (d15[k]||0) + D.d15[i]; }
  const mxF = d3.max(Object.values(f)) || 1;
  el.innerHTML = months.map(m => { const fd = doyOf(new Date(2024, m - 1, 1)), nd = new Date(2024, m, 0).getDate(), pad = DOW_OF[fd] - 1;
    return `<div class="mcal"><div class="mcal-h">${MON[m-1]} 2024</div><div class="mcal-g">${DOW.map(d => `<span class="mcal-w">${d[0]}</span>`).join("")}${"<span></span>".repeat(pad)}${d3.range(nd).map(j => { const k = fd + j, v = dn[k] >= 30 ? d15[k]/dn[k]*100 : NaN, c = gCol("late", v), inW = k >= d0 && k <= d1;
      return `<button class="mcal-d${inW ? " in" : ""}${k === center ? " sel" : ""}" data-k="${k}" style="background:${c};color:${txtOn(c)}" title="${dshort(k)} · ${isFinite(v) ? f1(v) + "% late · " + gLab("late", v) : "too few flights"} · ${fmt(f[k]||0)} flights"><b>${j+1}</b><i style="width:${Math.round((f[k]||0)/mxF*100)}%"></i></button>`; }).join("")}</div></div>`; }).join("");
  el.querySelectorAll(".mcal-d").forEach(b => b.onclick = () => onPick(+b.dataset.k));
}
function drawTripGrid(id, ap, center, grid){
  const el = $(`#${id}-grid`), w = Math.max(420, W(el)), days = d3.range(grid.a0, grid.a1 + 1), hrs = d3.range(TH0, TH1 + 1);
  const ml = 92, mr = 112, mt = 44, ch = 26, cw = (w - ml - mr) / hrs.length, h = mt + days.length * ch + 30;
  const svg = d3.select(el).append("svg").attr("width", w).attr("height", h);
  const mxF = d3.max(grid.cells.filter(c => c.hh >= TH0), c => c.f) || 1;
  const best = new Set(bestSlots(grid).map(c => c.doy * 24 + c.hh));
  // load strip on top: departures per hour over the window
  const load = hrs.map(hh => d3.sum(grid.cells.filter(c => c.hh === hh), c => c.f) / days.length), mxL = d3.max(load) || 1;
  hrs.forEach((hh, j) => { const v = load[j], bh = v / mxL * 26; svg.append("rect").attr("x", ml + j*cw + 2).attr("y", mt - 6 - bh).attr("width", cw - 4).attr("height", bh).attr("rx", 2).attr("fill", "var(--ctx)")
    .on("mousemove", ev => showTip(ev, `<b>${hh}:00–${hh}:59</b><br>${f0(v)} scheduled departures per day on average (load)`)).on("mouseleave", hideTip); });
  svg.append("text").attr("x", ml - 6).attr("y", mt - 12).attr("text-anchor","end").style("font-size","10.5px").style("fill","var(--muted)").text("load");
  days.forEach((k, ri) => {
    const y = mt + ri * ch, isC = k === center;
    svg.append("text").attr("x", ml - 8).attr("y", y + ch/2 + 4).attr("text-anchor","end").style("font-size","11.5px").style("font-weight", isC ? 700 : 400).text((isC ? "▸ " : "") + dshort(k));
    if (isC) svg.append("rect").attr("x", 2).attr("y", y).attr("width", w - 4).attr("height", ch - 1).attr("rx", 5).attr("fill","none").attr("stroke","var(--acc)").attr("stroke-width",1.6);
    hrs.forEach((hh, j) => { const c = grid.cells[(k - grid.a0) * 24 + hh], x = ml + j*cw, fill = gCol("late", c.v);
      const gg = svg.append("g").attr("transform", `translate(${x},${y})`).attr("data-slot", `${k}-${hh}`).style("cursor","default");
      gg.append("rect").attr("x", 1).attr("y", 2).attr("width", cw - 2).attr("height", ch - 5).attr("rx", 3).attr("fill", fill);
      if (c.f) gg.append("rect").attr("x", 3).attr("y", ch - 7).attr("width", Math.max(1, (cw - 6) * c.f / mxF)).attr("height", 2.5).attr("fill", "var(--ink)").attr("opacity", .55);
      if (best.has(k * 24 + hh)) gg.append("text").attr("x", cw/2).attr("y", ch/2 + 3).attr("text-anchor","middle").style("font-size","12px").style("fill", txtOn(fill)).text("★");
      gg.on("mousemove", ev => showTip(ev, `<b>${dshort(k)}, ${hh}:00–${hh}:59 from ${M.origins[ap]}</b><br>${isFinite(c.v) ? `Departures 15+ min late: <b>${f1(c.v)}%</b> · ${esc(gLab("late", c.v))}` : "Too few departures for a grade"}<br>Load: <b>${fmt(c.f)}</b> scheduled departures${c.f ? ` · ${f1(c.cx)}% cancelled` : ""}${best.has(k*24+hh) ? "<br>★ one of the 3 best hours in this window (ranked so that hours with few flights count less)" : ""}`)).on("mouseleave", hideTip); });
    const ds = grid.dayS[ri], dc = gCol("late", ds.v);
    svg.append("rect").attr("x", w - mr + 8).attr("y", y + 3).attr("width", mr - 12).attr("height", ch - 6).attr("rx", 10).attr("fill", dc);
    svg.append("text").attr("x", w - mr/2 + 2).attr("y", y + ch/2 + 4).attr("text-anchor","middle").style("font-size","10.5px").style("fill", txtOn(dc)).text(isFinite(ds.v) ? `${f0(ds.v)}% · ${fmt(ds.f)} fl.` : "few flights");
  });
  hrs.forEach((hh, j) => { if (hh % 2 === 0) svg.append("text").attr("x", ml + j*cw + cw/2).attr("y", mt + days.length*ch + 14).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--muted)").text(hh + ":00"); });
  svg.append("text").attr("x", w - mr/2 + 2).attr("y", mt - 8).attr("text-anchor","middle").style("font-size","10.5px").style("fill","var(--muted)").text("whole day");
}
function tripDays(ap, center){   // whole-day grades for the comparison: your date, day before, day after, a week later
  const cm = carMask(), D = T.day, a0 = clampDay(center - 7), a1 = clampDay(center + 7), [lo, hi] = span(D, a0, a1), r = {};
  for (let i = lo; i < hi; i++) { if (D.oi[i] !== ap || !cm[D.ci[i]]) continue; const k = D.doy[i], o = r[k] || (r[k] = {doy:k, f:0, dn:0, d15:0}); o.f += D.f[i]; o.dn += D.dn[i]; o.d15 += D.d15[i]; }
  for (const k in r) r[k].v = r[k].dn >= 30 ? r[k].d15 / r[k].dn * 100 : NaN;
  return r;
}
function tripAnswer(A, B, gA, gB){
  const one = (ap, center, grid, dir) => {
    const bs = bestSlots(grid, 1)[0], onDay = grid.cells.filter(c => c.doy === center && isFinite(c.v) && c.hh >= TH0).sort((a,b) => a.hi - b.hi)[0];
    const busy = d3.greatest(grid.cells.filter(c => c.doy === center), c => c.f);
    const td = tripDays(ap, center), ds = k => td[k], cmp = [[center, "your date"], [center - 1, "day before"], [center + 1, "day after"], [center + 7, "a week later"]].filter(([k]) => ds(k) && isFinite(ds(k).v));
    const hr = h => `${String(h).padStart(2,"0")}:00`;
    return [`<b>${dir} from ${M.origins[ap]} (${esc(M.city[M.origins[ap]])}):</b> ${bs ? `best slot in your window is <b>${dshort(bs.doy)} at ${hr(bs.hh)}</b> ${badge("late", bs.v)} (${f0(bs.v)}% late, ${fmt(bs.f)} departures).` : "too few flights for a recommendation."}${onDay ? ` On ${dshort(center)} itself, leave at <b>${hr(onDay.hh)}</b> (${f0(onDay.v)}%).` : ""}${busy && busy.f ? ` Busiest hour that day: ${hr(busy.hh)} (${fmt(busy.f)} departures).` : ""}`,
      cmp.length ? `<span class="cmp">${cmp.map(([k, t]) => `<span>${t} <small>${dnum(k)} · ${f0(ds(k).v)}%</small> ${badge("late", ds(k).v)}</span>`).join("")}</span>` : ""];
  };
  return answer("Answer for your trip", [...one(S.ta, S.out, gA, "Outbound"), ...one(S.tb, S.ret, gB, "Return")]);
}
function drawTrip(){
  const main = $("#main");
  if (S.ret < S.out) S.ret = S.out;
  const gA = tripGrid(S.ta, S.out), gB = tripGrid(S.tb, S.ret);
  const half = (id, ap, center, title) => `<section class="card" id="${id}"><h2>${title}</h2><div class="meta" id="${id}-meta"></div><div class="trip"><div class="trip-cal" id="${id}-cal"></div><div class="trip-grid" id="${id}-grid"></div></div></section>`;
  main.innerHTML = tripAnswer(S.ta, S.tb, gA, gB) +
    `<section class="card"><h2>Your round trip</h2><div class="meta">Based on what happened on the same dates in 2024 · airline filter applies · ${esc((S.car ?? []).length ? filterText().split(" · ")[0] : "all airlines")}</div>
    <ol class="look"><li>Choose where you fly from and to, and your two dates.</li><li>Say how flexible you are: the grids show every day in that range.</li><li>Pick a pale cell with a ★ (the best hours); the thin bar inside a cell is how busy that hour is.</li></ol>
    <div class="tools tripform">
      <span class="tg"><span class="fl">From</span><select id="ta">${airportOpts().map(([i,t]) => `<option value="${i}" ${i===S.ta?"selected":""}>${t}</option>`).join("")}</select></span>
      <span class="tg"><span class="fl">Outbound</span><input type="date" id="tout" min="2024-01-01" max="2024-12-31" value="${iso(S.out)}"></span>
      <span class="tg"><span class="fl">To</span><select id="tb">${airportOpts().map(([i,t]) => `<option value="${i}" ${i===S.tb?"selected":""}>${t}</option>`).join("")}</select></span>
      <span class="tg"><span class="fl">Return</span><input type="date" id="tret" min="2024-01-01" max="2024-12-31" value="${iso(S.ret)}"></span>
      <span class="tg" data-key="tflex">${seg("Flexible by", [[0,"Exact"],[1,"± 1 day"],[3,"± 3 days"],[7,"± 1 week"]], S.tflex)}</span>
      <button class="linkbtn" id="swap">⇄ swap</button></div><div class="legend" id="trip-lg"></div></section>` +
    half("tA", S.ta, S.out, `Outbound · leaving ${M.origins[S.ta]} around ${dshort(S.out)}`) + half("tB", S.tb, S.ret, `Return · leaving ${M.origins[S.tb]} around ${dshort(S.ret)}`);
  $("#ta").onchange = e => { S.ta = +e.target.value; render(); }; $("#tb").onchange = e => { S.tb = +e.target.value; render(); };
  $("#tout").onchange = e => { const k = parseIso(e.target.value); if (k) { S.out = k; if (S.ret < k) S.ret = k; render(); } };
  $("#tret").onchange = e => { const k = parseIso(e.target.value); if (k) { S.ret = Math.max(k, S.out); render(); } };
  $("#swap").onclick = () => { [S.ta, S.tb] = [S.tb, S.ta]; render(); };
  bindSeg(main, "tflex", true);
  const lg = $("#trip-lg"); gradeLegend(lg, "late", "Colour = late departures", {fewText:"under 15 departures that hour"});
  lg.insertAdjacentHTML("beforeend", `<div class="glg"><span class="glg-t">Also</span><span class="gp"><i style="background:var(--ink);height:3px;opacity:.55"></i><b>load</b><small>thin bar = scheduled departures that hour</small></span><span class="gp"><b>★</b><small>3 best hours in the window</small></span><span class="gp"><i style="background:none;border:2px solid var(--acc)"></i><b>your date</b></span></div>`);
  for (const [id, ap, center, grid, key] of [["tA", S.ta, S.out, gA, "out"], ["tB", S.tb, S.ret, gB, "ret"]]) {
    $(`#${id}-meta`).textContent = `${M.origins[ap]} · ${M.city[M.origins[ap]]} · ${dnum(grid.a0)} – ${dnum(grid.a1)} · departures from ${M.origins[ap]} by hour (${TH0}:00–${TH1}:59) · click a day in the calendar to move your date`;
    monthCal($(`#${id}-cal`), ap, center, k => { S[key] = k; if (key === "out" && S.ret < k) S.ret = k; if (key === "ret" && k < S.out) S.out = k; render(); });
    drawTripGrid(id, ap, center, grid);
  }
}

/* ---------- render ---------- */
function render(){
  hideTip(); drawFilters();
  document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-selected", b.dataset.tab === S.tab));
  $("#fbar").classList.toggle("dim", S.tab === "trip");
  const t0 = performance.now();
  if (S.tab === "airlines") drawAirlines(); else if (S.tab === "snowball") drawSnowball(); else if (S.tab === "when") drawWhen(); else drawTrip();
  const ms = Math.round(performance.now() - t0);
  $("#perf").textContent = `${fmt(M.rowsInMemory)} aggregate rows in memory · this view computed and drawn in ${ms} ms`;
  if (SCALE > 1) $("#x10").style.display = "block";
  toHash();
}
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); window.scrollTo({top:0}); });
$("#reset").onclick = () => { S = structuredClone(DEF); render(); };
$("#copy").onclick = async () => { try { await navigator.clipboard.writeText(location.href); $("#copy").textContent = "Copied"; } catch(e) { $("#copy").textContent = "Copy the address bar"; } setTimeout(() => $("#copy").textContent = "Copy link", 1600); };
$("#carAll").onclick = () => { S.car = null; render(); $("#carDD").open = true; };
document.addEventListener("click", e => { const d = $("#carDD"); if (d.open && !d.contains(e.target)) d.open = false; });
$("#d0").onchange = e => { const k = parseIso(e.target.value); if (k) { S.d0 = k; if (S.d1 < k) S.d1 = k; S.day = null; render(); } };
$("#d1").onchange = e => { const k = parseIso(e.target.value); if (k) { S.d1 = k; if (S.d0 > k) S.d0 = k; S.day = null; render(); } };
$("#stepsX").onclick = () => { S.steps = 0; render(); }; $("#stepsBtn").onclick = () => { S.steps = 1; render(); };
document.querySelectorAll("#steps [data-go]").forEach(b => b.onclick = () => { S.tab = b.dataset.go; render(); });
let rT, lastW = 0; const ro = new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width); if (Math.abs(w - lastW) < 8) return; lastW = w; clearTimeout(rT); rT = setTimeout(() => M && T.day && render(), 150); });
fromHash();
load().then(() => { ro.observe($("#main")); render(); window.__ready = true; }).catch(e => { $("#loading").textContent = "Could not load the data: " + e.message; });
window.__S = () => S; window.__set = o => { S = Object.assign(structuredClone(DEF), o); render(); };
}

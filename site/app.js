"use strict";
const $ = id => document.getElementById(id);
const TZ = "America/New_York", IN = 1 / 25.4, SNOW = 10 / 25.4; // mm liquid -> inches, inches of snow at 10:1

/* ---------- color scales: [threshold, color]; below the first is clear ---------- */
const PRECIP = [[.01,"#c9e8c1"],[.05,"#97d391"],[.1,"#5db665"],[.25,"#2b8c46"],[.5,"#4aa3df"],[.75,"#2273c3"],[1,"#1d489b"],[1.5,"#7b55b8"],[2,"#a93fa6"],[2.5,"#d4458a"],[3,"#ea6a55"],[4,"#f29f3f"],[6,"#f6d84c"]];
const STEP = [.01,.05,.1,.25,.5,1,2], ramp = c => c.split(" ").map((x, i) => [STEP[i], "#"+x]);
const TYPES = [ // order matches the type codes used in paint()
  ["Rain", ramp("b9e6b0 7fce7c 3faa52 16793a f2dc4a ef9234 cf3030")],
  ["Snow", ramp("c3ecfa 86d3f3 45aee8 2380d3 1b4fae 3c2b92 7a1f8a")],
  ["Sleet", ramp("ddd0f5 c2a8ee a37fe0 8557cc 6a37b0 4f2090 351067")],
  ["Freezing rain", ramp("fbcfdc f79db8 ef6b93 dc3d6c b81f4b 8c1233 5c0a20")],
];
const SNOWC = [[.1,"#dfeaf4"],[1,"#b7d3ec"],[2,"#86b6e0"],[3,"#5593cf"],[4,"#2f6db5"],[6,"#1b4791"],[8,"#6a4bb0"],[12,"#9a3fae"],[18,"#cf4a93"],[24,"#ea7a5c"],[30,"#f4ad46"],[36,"#f8e16a"]];
const TEMPS = [[-60,"#f3e6fa"],[-20,"#c79be0"],[-10,"#9a62c4"],[0,"#6446b0"],[10,"#3f63c4"],[20,"#3f97d8"],[28,"#86cbe6"],[32,"#d9f1ee"],[36,"#bfe3b4"],[45,"#7cc576"],[55,"#cfdc62"],[65,"#f3cf4e"],[75,"#ee9a3c"],[85,"#dc5a35"],[95,"#ae2a35"],[105,"#701a3c"]];
const f2 = v => v < .005 ? "0" : v.toFixed(2) + " in", f1 = v => v < .05 ? "0" : v.toFixed(1) + " in";
const PRODUCTS = {
  mslp:   {name: "MSLP & precip", unit: r => `Precip in ${r} h (in), pressure (hPa)`, scale: PRECIP, types: true, lines: true, window: "step", field: "pcp", k: IN},
  pcp24:  {name: "24 h precip", unit: () => "Precip in past 24 h (in)", scale: PRECIP, window: 24, field: "pcp", k: IN},
  pcp:    {name: "Total precip", unit: () => "Precip since start of run (in)", scale: PRECIP, window: "all", field: "pcp", k: IN},
  snow24: {name: "24 h snow", unit: () => "Snow in past 24 h, 10:1 (in)", scale: SNOWC, window: 24, field: "snw", k: SNOW},
  snow:   {name: "Total snow", unit: () => "Snow since start of run, 10:1 (in)", scale: SNOWC, window: "all", field: "snw", k: SNOW},
  t2m:    {name: "2 m temperature", unit: () => "Temperature (°F)", scale: TEMPS, field: "t2m", smooth: true},
};
const CITIES = [["Boston",42.36,-71.06,0],["New York",40.71,-74.01,0],["Philadelphia",39.95,-75.17,0],["Albany",42.65,-73.75,0],["Burlington",44.48,-73.21,0],["Portland",43.66,-70.26,0],["Buffalo",42.89,-78.88,0],["Montréal",45.50,-73.57,0],["Washington",38.90,-77.04,0],["Syracuse",43.05,-76.15,0],["Bangor",44.80,-68.77,0],["Québec",46.81,-71.21,0],["Hartford",41.76,-72.67,1],["Providence",41.82,-71.41,1],["Worcester",42.26,-71.80,1],["Concord",43.21,-71.54,1],["Scranton",41.41,-75.66,1],["Harrisburg",40.27,-76.88,1],["Rochester",43.16,-77.61,1],["Binghamton",42.10,-75.91,1],["Ottawa",45.42,-75.70,1],["Toronto",43.65,-79.38,1],["Caribou",46.86,-68.01,1],["Hyannis",41.65,-70.28,1],["Springfield",42.10,-72.59,2],["Montpelier",44.26,-72.58,2],["Plattsburgh",44.70,-73.45,2],["Watertown",43.97,-75.91,2],["Poughkeepsie",41.70,-73.92,2],["Atlantic City",39.36,-74.42,2],["State College",40.79,-77.86,2],["Manchester",42.99,-71.46,2],["North Conway",44.05,-71.13,2],["Rutland",43.61,-72.97,2],["Augusta",44.31,-69.78,2],["New London",41.36,-72.10,2],["Pittsfield",42.45,-73.25,2],["Utica",43.10,-75.23,2],["Allentown",40.60,-75.47,2],["Baltimore",39.29,-76.61,2]];

/* ---------- state ---------- */
const raw = new Map(); // compressed files already downloaded
let M, S = {model: null, run: null, h: 0, prod: "mslp"}, timer = null, shown = 0;
const cache = new Map();
const run = () => M.models[S.model].runs.find(r => r.id === S.run);
const t0 = id => Date.UTC(+id.slice(0,4), id.slice(4,6)-1, +id.slice(6,8), +id.slice(8,10));
const valid = (id, h) => t0(id) + h * 36e5;
const fmt = (t, o) => new Intl.DateTimeFormat("en-US", {timeZone: TZ, ...o}).format(t);
const runName = id => `${id.slice(8)}Z ${new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"}).format(t0(id))}`;
function say(msg) { $("note").hidden = !msg; $("note").textContent = msg || ""; }

/* ---------- data ---------- */
async function getBytes(path) {
  if (window.EMBED) return Uint8Array.from(atob(window.EMBED[path]), c => c.charCodeAt(0));
  const r = await fetch(path, path.endsWith("manifest.json") ? {cache: "no-cache"} : {});
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
const getJSON = async p => JSON.parse(new TextDecoder().decode(await getBytes(p)));

const pathOf = (model, id, h) => `data/${model}/${id}/${String(h).padStart(3,"0")}.bin`;
function bytes(path) {
  if (!raw.has(path)) {
    const p = getBytes(path).then(b => { p.done = true; loaded(); return b; });
    p.catch(() => raw.delete(path)); raw.set(path, p);
    if (raw.size > 400) raw.delete(raw.keys().next().value);
  }
  return raw.get(path);
}
/* Download the rest of this run in the background, nearest hours first, so scrubbing is smooth. */
let loading = 0;
async function preload() {
  const id = ++loading, r = run(), m = S.model;
  const todo = [...r.hours].sort((a, b) => Math.abs(a-S.h) - Math.abs(b-S.h));
  await Promise.all([0,1,2,3].map(async () => { while (todo.length && id === loading) await bytes(pathOf(m, r.id, todo.shift())).catch(() => {}); }));
}
function loaded() {
  const hs = usable(); let n = 0; for (const h of hs) if (raw.get(pathOf(S.model, S.run, h))?.done) n++;
  $("slider").style.setProperty("--got", (hs.length ? n / hs.length * 100 : 0) + "%");
}
const usable = () => run().hours.filter(h => baseHour(S.prod, run(), h) !== null);
function frame(model, id, h) {
  const path = pathOf(model, id, h);
  if (cache.has(path)) { const v = cache.get(path); cache.delete(path); cache.set(path, v); return v; }
  const p = bytes(path).then(async b => {
    const buf = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const n = new DataView(buf).getUint32(0, true), g = M.models[model].grid, size = g.nx * g.ny;
    const F = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    F.fields.forEach(([k, scale, off], q) => {
      const d = new Int16Array(buf, 4 + n + q * size * 2, size), out = new Float32Array(size);
      for (let j = 0, p = 0; j < g.ny; j++) for (let i = 0, a = 0; i < g.nx; i++, p++) {
        a = (a + d[p]) << 16 >> 16; out[p] = a === -32768 ? NaN : a * scale + off;
      }
      F[k] = out;
    });
    return F;
  });
  p.catch(() => cache.delete(path));
  cache.set(path, p);
  if (cache.size > 48) cache.delete(cache.keys().next().value);
  return p;
}

/* Hour to subtract for a product at hour h: a number, 0 for run totals, null if impossible. */
function baseHour(prod, r, h) {
  const w = PRODUCTS[prod].window, i = r.hours.indexOf(h);
  if (!w || w === "all") return 0;
  if (w === "step") return i > 0 ? r.hours[i-1] : 0;
  return h >= w && r.hours.includes(h - w) ? h - w : null;
}
async function values(prod, h) {
  const P = PRODUCTS[prod], r = run(), b = baseHour(prod, r, h);
  if (b === null) return null;
  const [A, B] = await Promise.all([frame(S.model, r.id, h), b ? frame(S.model, r.id, b) : null]);
  const a = A[P.field], out = new Float32Array(a.length);
  if (P.field === "t2m") for (let i = 0; i < a.length; i++) out[i] = a[i] * 1.8 + 32;
  else for (let i = 0; i < a.length; i++) out[i] = Math.max(0, a[i] - (B ? B[P.field][i] : 0)) * P.k;
  let kind = null;
  if (P.types) { // 0 rain, 1 snow, 2 sleet, 3 freezing rain
    kind = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const wet = a[i] - (B ? B.pcp[i] : 0), snow = wet > 0 ? (A.snw[i] - (B ? B.snw[i] : 0)) / wet : 0;
      const ice = A.ice[i] || (B ? B.ice[i] : 0);
      kind[i] = ice && snow < .75 ? (ice === 1 ? 3 : 2) : snow >= .5 ? 1 : 0;
    }
  }
  return {out, kind, F: A, hours: h - b};
}

/* ---------- map ---------- */
const map = L.map("map", {zoomControl: false, minZoom: 5, maxZoom: 11, zoomSnap: .25, attributionControl: false, maxBounds: [[33,-90],[53,-56]]});
L.control.zoom({position: "topright"}).addTo(map);
map.createPane("base").style.zIndex = 200; map.createPane("wx").style.zIndex = 300;
map.createPane("lines").style.zIndex = 400; map.createPane("iso").style.zIndex = 450;
for (const p of ["base","wx","lines","iso"]) map.getPane(p).style.pointerEvents = "none";
const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
let overlay, iso = L.layerGroup().addTo(map), cities = L.layerGroup().addTo(map), counties, last = null, popup = null;
const icon = (cls, html, size) => L.divIcon({className: "", html: `<div class="${cls}">${html}</div>`, iconSize: size || [0,0]});

async function drawBase() {
  const b = await getJSON("basemap.json"), flip = l => l.map(([x,y]) => [y,x]);
  const R = p => L.canvas({pane: p, padding: .4}), rb = R("base"), rl = R("lines");
  L.polygon(b.land.map(p => p.map(flip)), {renderer: rb, stroke: false, fillColor: "#f4f5f2", fillOpacity: 1}).addTo(map);
  L.polygon(b.lakes.map(p => p.map(flip)), {renderer: rb, stroke: false, fillColor: "#cfdde7", fillOpacity: 1}).addTo(map);
  counties = L.polyline(b.counties.map(flip), {renderer: rl, color: "#33475b", weight: .5, opacity: .45, smoothFactor: .6}).addTo(map);
  L.polyline([...b.states.map(flip), ...b.lakes.flatMap(p => p.map(flip)), ...b.land.map(p => flip(p[0]))], {renderer: rl, color: "#14263a", weight: 1.1, opacity: .85, smoothFactor: .6}).addTo(map);
}
function drawCities() {
  cities.clearLayers();
  const lv = map.getZoom() < 6.5 ? 0 : map.getZoom() < 7.75 ? 1 : 2;
  for (const [n, y, x, l] of CITIES) if (l <= lv) L.marker([y,x], {icon: icon("city", n), interactive: false, keyboard: false}).addTo(cities);
}
map.on("zoomend", drawCities);

const rgb = c => [1,3,5].map(i => parseInt(c.slice(i, i+2), 16));
function paint(vals, P, g, kind) {
  const up = Math.max(1, Math.round(1150 / g.nx)), W = (g.nx-1)*up+1, H = (g.ny-1)*up+1;
  cv.width = W; cv.height = H;
  const img = ctx.createImageData(W, H), px = new Uint32Array(img.data.buffer);
  const th = P.scale.map(s => s[0]), col = P.scale.map(s => rgb(s[1])), pack = c => (255<<24 | c[2]<<16 | c[1]<<8 | c[0]) >>> 0;
  const solid = col.map(pack), typed = kind && TYPES.map(t => t[1].map(s => pack(rgb(s[1]))));
  // temperature: blended colors from a lookup table, half-degree steps
  const lut = P.smooth && Uint32Array.from({length: 400}, (_, i) => {
    const t = i/2 - 60; let k = th.findLastIndex(x => x <= t); k = Math.max(0, Math.min(k, th.length-2));
    const f = Math.min(1, Math.max(0, (t-th[k])/(th[k+1]-th[k]))); return pack(col[k].map((c, q) => Math.round(c+(col[k+1][q]-c)*f)));
  });
  for (let y = 0; y < H; y++) {
    const j = Math.min(g.ny-2, y/up|0), fy = y/up - j, r0 = j*g.nx, r1 = r0+g.nx;
    for (let x = 0; x < W; x++) {
      const i = Math.min(g.nx-2, x/up|0), fx = x/up - i;
      const v = (vals[r0+i]*(1-fx)+vals[r0+i+1]*fx)*(1-fy)+(vals[r1+i]*(1-fx)+vals[r1+i+1]*fx)*fy;
      if (lut) { if (v === v) px[y*W+x] = lut[Math.max(0, Math.min(399, Math.round((v+60)*2)))]; }
      else if (kind) {
        if (v >= STEP[0]) { let k = 0; while (k+1 < STEP.length && v >= STEP[k+1]) k++; px[y*W+x] = typed[kind[(fy < .5 ? r0 : r1) + i + (fx < .5 ? 0 : 1)]][k]; }
      }
      else if (v >= th[0]) { let k = 0; while (k+1 < th.length && v >= th[k+1]) k++; px[y*W+x] = solid[k]; }
    }
  }
  ctx.putImageData(img, 0, 0);
  const [w, e, s, n] = g.bounds, bb = [[s,w],[n,e]];
  if (!overlay) overlay = L.svgOverlay(cv, bb, {pane: "wx", opacity: $("opacity").value/100}).addTo(map); // accepts any element
}
function drawPressure(F) {
  iso.clearLayers();
  if (!F) return;
  const lv = map.getZoom() < 6.5 ? 0 : 1, taken = CITIES.filter(c => c[3] <= lv).map(c => [c[1], c[2] + .35]);
  const room = p => Math.min(...taken.map(t => Math.hypot(t[0]-p[0], (t[1]-p[1])*.72)));
  const r = drawPressure.r ||= L.canvas({pane: "iso", padding: .4});
  for (const [lev, flat] of F.lines) {
    const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i+1], flat[i]]);
    L.polyline(pts, {renderer: r, color: "#101820", weight: lev % 4 ? .8 : 1.6, opacity: .85, smoothFactor: .5, interactive: false}).addTo(iso);
    if (lev % 4 || pts.length < 15) continue;
    // put the number where it is farthest from cities and other labels
    const at = [.2,.3,.4,.5,.6,.7,.8].map(q => pts[pts.length*q|0]).reduce((a, p) => room(p) > room(a) ? p : a);
    taken.push(at); L.marker(at, {icon: icon("iso", lev), interactive: false, keyboard: false}).addTo(iso);
  }
  for (const [k, y, x, p] of F.centers) L.marker([y,x], {icon: icon("hl "+k, `${k}<small>${p}</small>`), interactive: false, keyboard: false}).addTo(iso);
}
function sample(arr, g, ll) {
  const m = y => Math.log(Math.tan(Math.PI/4 + y*Math.PI/360)), [w,e,s,n] = g.bounds;
  const x = (ll.lng-w)/(e-w)*(g.nx-1), y = (m(n)-m(ll.lat))/(m(n)-m(s))*(g.ny-1);
  if (x < 0 || y < 0 || x > g.nx-1 || y > g.ny-1) return null;
  const i = Math.min(g.nx-2, x|0), j = Math.min(g.ny-2, y|0), a = x-i, b = y-j, p = j*g.nx+i;
  return (arr[p]*(1-a)+arr[p+1]*a)*(1-b)+(arr[p+g.nx]*(1-a)+arr[p+g.nx+1]*a)*b;
}
async function readout(ll) {
  const g = M.models[S.model].grid, rows = [], F = await frame(S.model, S.run, S.h);
  if (sample(F.msl, g, ll) === null) return null;
  rows.push(["Temperature", Math.round(sample(F.t2m, g, ll)*1.8+32)+" °F"], ["Pressure", sample(F.msl, g, ll).toFixed(1)+" hPa"]);
  for (const k of ["pcp24","pcp","snow24","snow"]) {
    const v = await values(k, S.h), P = PRODUCTS[k];
    rows.push([P.name, v ? (P.field === "snw" ? f1 : f2)(sample(v.out, g, ll)) : "needs 24 h"]);
  }
  return `<b>${ll.lat.toFixed(2)}, ${ll.lng.toFixed(2)}</b><table>${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join("")}</table>`;
}
map.on("click", async e => {
  const html = await readout(e.latlng);
  if (html) { popup = L.popup({autoPan: false}).setLatLng(e.latlng).setContent(html).openOn(map); }
});
map.on("popupclose", () => popup = null);

/* ---------- controls ---------- */
function buttons(el, items, on, pick) {
  el.replaceChildren(...items.map(([k, label, title]) => {
    const b = document.createElement("button"); b.textContent = label; b.title = title || "";
    b.className = k === on ? "on" : ""; b.setAttribute("aria-pressed", k === on); b.onclick = () => pick(k); return b;
  }));
}
function controls() {
  buttons($("models"), Object.entries(M.models).map(([k,m]) => [k, m.label, m.detail]), S.model, k => change(k, null));
  buttons($("products"), Object.entries(PRODUCTS).map(([k,p]) => [k, p.name]), S.prod, k => {
    S.prod = k; if (baseHour(k, run(), S.h) === null) S.h = run().hours.find(h => baseHour(k, run(), h) !== null) ?? S.h; controls(); show(); });
  const rs = M.models[S.model].runs, i = rs.findIndex(r => r.id === S.run);
  $("run").replaceChildren(...rs.map(r => new Option(runName(r.id) + (r.hours.at(-1) < r.last ? ` (to hour ${r.hours.at(-1)})` : ""), r.id, false, r.id === S.run)));
  $("older").disabled = i >= rs.length-1; $("newer").disabled = i <= 0;
  const days = []; let cur = null;
  for (const h of run().hours) {
    const t = valid(S.run, h), d = fmt(t, {weekday: "short", month: "short", day: "numeric"});
    if (!cur || cur.d !== d) days.push(cur = {d, hs: []});
    cur.hs.push([h, t]);
  }
  $("strip").replaceChildren(...days.map(({d, hs}) => {
    const el = document.createElement("div"), b = document.createElement("b"), row = document.createElement("div");
    el.className = "day"; b.textContent = d;
    for (const [h, t] of hs) {
      const x = document.createElement("button"), hr = +fmt(t, {hour: "numeric", hourCycle: "h23"});
      x.innerHTML = `${fmt(t, {hour: "numeric"}).replace(/\s?([AP])M/, (_, a) => a.toLowerCase())}<small>${h}</small>`;
      x.title = `Forecast hour ${h}`; x.dataset.h = h; x.onclick = () => { stop(); S.h = h; show(); };
      if (hr < 6 || hr >= 18) x.classList.add("night");
      if (baseHour(S.prod, run(), h) === null) x.classList.add("off");
      row.append(x);
    }
    el.append(b, row); return el;
  }));
  loaded(); preload();
}
/* Switch model or run but keep looking at the same valid time. */
function change(model, id) {
  const want = valid(S.run, S.h), rs = M.models[model].runs;
  S.model = model; S.run = id || rs[0].id;
  S.h = run().hours.reduce((a, h) => Math.abs(valid(S.run,h)-want) < Math.abs(valid(S.run,a)-want) ? h : a);
  controls(); show();
}
function shiftRun(d) { const rs = M.models[S.model].runs, r = rs[rs.findIndex(r => r.id === S.run)+d]; if (r) change(S.model, r.id); }
function shiftHour(d, wrap) {
  const hs = usable(); if (!hs.length) return;
  let i = hs.indexOf(S.h) + d; if (wrap) i = (i + hs.length) % hs.length;
  if (hs[i] !== undefined) { S.h = hs[i]; return show(); }
}
const bar = (scale, nums = true) => `<div class="bar">${scale.map(([v,c]) => `<div><i style="background:${c}"></i>${nums ? `<span>${String(v).replace(/^0\./, ".")}</span>` : ""}</div>`).join("")}</div>`;
function legend(P, r) {
  if (P.types) return $("legend").innerHTML = `<div class="unit">${P.unit(r)}</div><div class="types">${TYPES.map(([n, s], i) => `<span>${n}</span>${bar(s, i === TYPES.length-1)}`).join("")}</div>`;
  $("legend").innerHTML = `<div class="unit">${P.unit(r)}</div>${bar(P.scale.slice(P.smooth ? 1 : 0))}`;
}
async function show() {
  const id = ++shown, P = PRODUCTS[S.prod], m = M.models[S.model], t = valid(S.run, S.h);
  $("t1").textContent = `${m.label} ${runName(S.run)}, ${P.name}`;
  $("t2").textContent = `Valid ${fmt(t, {weekday:"short",month:"short",day:"numeric",hour:"numeric",timeZoneName:"short"})} (hour ${S.h})`;
  for (const b of $("strip").querySelectorAll("button")) {
    const on = +b.dataset.h === S.h; b.classList.toggle("on", on); b.toggleAttribute("aria-current", on);
    if (on) { const s = $("strip"), x = b.getBoundingClientRect(), y = s.getBoundingClientRect(); if (x.left < y.left || x.right > y.right) s.scrollLeft += x.left - y.left - y.width/2; }
  }
  const us = usable(), sl = $("slider"); sl.max = Math.max(0, us.length-1); sl.disabled = us.length < 2;
  if (us.includes(S.h)) sl.value = us.indexOf(S.h);
  $("when").textContent = `${fmt(t, {weekday:"short", hour:"numeric"})}, +${S.h} h`; sl.setAttribute("aria-valuetext", $("t2").textContent);
  clearTimeout(show.url); show.url = setTimeout(() => history.replaceState(null, "", `#${S.model}-${S.run}-${S.h}-${S.prod}`), 250);
  try {
    const v = await values(S.prod, S.h);
    if (id !== shown) return;
    if (!v) { say("24-hour totals start at forecast hour 24. Pick a later time below."); if (overlay) ctx.clearRect(0,0,cv.width,cv.height); drawPressure(null); legend(P, 24); return; }
    say(""); paint(v.out, P, m.grid, v.kind); drawPressure(P.lines && v.F); legend(P, v.hours);
    if (popup) readout(popup.getLatLng()).then(h => h && id === shown && popup?.setContent(h));
  } catch (e) { if (id === shown) say(`Could not load this map (${e.message}). Check your connection, or reload the page if it has been open a long time.`); }
}
function stop() { clearTimeout(timer); timer = null; playIcon(false); }
function playIcon(on) {
  $("play").innerHTML = `<svg viewBox="0 0 24 24"><path class="f" d="${on ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4v16l13-8z"}"/></svg>`;
  $("play").setAttribute("aria-label", on ? "Pause" : "Play");
}
function play() {
  if (timer) return stop();
  playIcon(true);
  const tick = async () => { await shiftHour(1, true); if (timer) timer = setTimeout(tick, 380); };
  timer = setTimeout(tick, 50);
}
$("play").onclick = play; $("prev").onclick = () => { stop(); shiftHour(-1); }; $("next").onclick = () => { stop(); shiftHour(1); };
/* Dragging: draw one frame at a time and always finish on the newest position. */
let busy = false;
$("slider").oninput = async e => {
  stop(); S.h = usable()[+e.target.value];
  if (busy) return;
  busy = true;
  for (let h = null; h !== S.h;) { h = S.h; await show(); await new Promise(requestAnimationFrame); }
  busy = false;
};
$("older").onclick = () => shiftRun(1); $("newer").onclick = () => shiftRun(-1);
$("run").onchange = e => change(S.model, e.target.value);
$("opacity").oninput = e => overlay?.setOpacity(e.target.value/100);
addEventListener("keydown", e => {
  if ((/INPUT|SELECT/.test(e.target.tagName) && e.target.id !== "slider") || e.metaKey || e.ctrlKey || e.altKey) return;
  const f = {ArrowLeft: () => { stop(); shiftHour(-1); }, ArrowRight: () => { stop(); shiftHour(1); }, ArrowUp: () => shiftRun(-1), ArrowDown: () => shiftRun(1), " ": play}[e.key];
  if (f) { e.preventDefault(); e.stopPropagation(); f(); }
}, true);

(async () => {
  map.fitBounds([[39.6,-79.5],[47.2,-67.2]]); drawCities();
  drawBase().catch(e => console.error("basemap", e));
  try { M = await getJSON("data/manifest.json"); } catch { return say("No model data yet. The first update has not finished. Check the Actions tab in the GitHub repository."); }
  const names = Object.keys(M.models); if (!names.length) return say("No model runs are stored yet. Check the latest update in the Actions tab.");
  const [m, r, h, p] = location.hash.slice(1).split("-");
  S.model = M.models[m] ? m : names[0]; const rs = M.models[S.model].runs;
  S.run = rs.some(x => x.id === r) ? r : rs[0].id; if (PRODUCTS[p]) S.prod = p;
  const hs = run().hours; S.h = M.models[m] && hs.includes(+h) ? +h : hs.reduce((a, x) => Math.abs(valid(S.run,x)-Date.now()) < Math.abs(valid(S.run,a)-Date.now()) ? x : a);
  playIcon(false);
  $("updated").textContent = `Updated ${fmt(new Date(M.updated), {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}.`;
  controls(); show();
})();

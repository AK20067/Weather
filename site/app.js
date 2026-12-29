"use strict";
const $ = id => document.getElementById(id);
const TZ = "America/New_York", IN = 1 / 25.4, MPH = 2.23694, KT = 1.94384, SNOW = 10 / 25.4; // mm liquid -> inches, inches of snow at 10:1

/* ---------- color scales: [threshold, color]; below the first is clear ---------- */
const PRECIP = [[.01,"#c9e8c1"],[.05,"#97d391"],[.1,"#5db665"],[.25,"#2b8c46"],[.5,"#4aa3df"],[.75,"#2273c3"],[1,"#1d489b"],[1.5,"#7b55b8"],[2,"#a93fa6"],[2.5,"#d4458a"],[3,"#ea6a55"],[4,"#f29f3f"],[6,"#f6d84c"]];
// Precip type colors and steps (mm/h) follow Tropical Tidbits. Order matches the type codes used in render().
const RAIN_AT = [.1,.25,.5,1,1.5,2,2.5,3,4,5,6,8,10,13,16,20,24,30], ICE_AT = [.1,.25,.5,.75,1,1.5,2,2.5,3,3.5,4,5,6,8,10,12,14];
const ramp = (at, c) => c.split(" ").map((x, i) => [at[i], "#"+x]);
const TYPES = [
  ["Rain", ramp(RAIN_AT, "00fb4c 00e445 00cd3e 00b537 009e2e 008528 006e20 00571a ffff50 ffd248 ffa442 ff763a ff232c df1324 b9093a 97124c bd0e9d ff00dc")],
  ["Snow", ramp(ICE_AT, "00ffff 00eaff 00d3ff 00c0ff 00aaff 0093ff 016ae9 0152dd 0342d1 082bbf 010ea8 050ea5 240d94 55078f aa0a86 d30085 fd007f")],
  ["Sleet", ramp(ICE_AT, "b49dff ba86ff bd79fe c05ff9 c24ef7 ba3aeb b327e0 a715d1 9a07b3 9b07b1 aa0a86 b61692 bb2288 c52a78 ce3472 d83e64 e14656")],
  ["Frz rain", ramp(ICE_AT, "ff9dc0 f487b2 ec78a7 df5e96 da518a cd387e c72973 bc1064 ae0d4e b70a3e bb0c36 c51923 ce211a dc2f0a e13108 f83f03 fc4102")],
];
const WINDS = [[5,"#d6ebf5"],[10,"#a9d5ea"],[15,"#79b8dc"],[20,"#5aa77f"],[25,"#8fc255"],[30,"#e6d84a"],[35,"#f2ad3b"],[40,"#ea7a33"],[45,"#d9472f"],[50,"#b51f3f"],[60,"#8a1a6b"],[70,"#5b1a86"]]; // mph
const ADVS = [[-99,"#2b1a78"],[-4,"#2340a8"],[-3,"#2f72cf"],[-2,"#5ba3e6"],[-1,"#9accf2"],[-.5,"#d0e8f8"],[-.2,null],[.2,"#fde3cf"],[.5,"#f9b98f"],[1,"#f08a5c"],[2,"#df5539"],[3,"#b9252c"],[4,"#7d0f26"]]; // deg C per hour
// Same steps as Tropical Tidbits' snow maps: every 0.5" to 12, every 1" to 24, every 2" to 48
const SNOWC = "36459c 4b5ea9 5f78b6 7491c4 88aad1 9dc4de adbfe4 a99fdd a482d7 9f64d0 9c45c8 9727c2 c23e98 c54c9f cb59a6 cf67ad d274b5 d782bb dc8fc3 df9dca e4aad1 e8b8d9 ecc5df f1d2e7 d2f1e7 beeadb a8e3cf 92ddc4 7dd5b8 67ceab 49b892 42a985 399a79 328a6c 2a785f 216b52 464682 525283 5f5f86 6c6c8a 78788c 85858e 9d9d93 aaaa9f b7b7ac c4c4b9 d1d1c6 ddddd3 eaeadf"
  .split(" ").map((c, i) => [i === 0 ? .1 : i <= 24 ? i/2 : i <= 36 ? i-12 : 24 + (i-36)*2, "#"+c]);
const SNOW_LABELS = [.1,2,4,6,8,10,12,16,20,24,36,48];
const TEMPS = [[-60,"#f3e6fa"],[-20,"#c79be0"],[-10,"#9a62c4"],[0,"#6446b0"],[10,"#3f63c4"],[20,"#3f97d8"],[28,"#86cbe6"],[32,"#d9f1ee"],[36,"#bfe3b4"],[45,"#7cc576"],[55,"#cfdc62"],[65,"#f3cf4e"],[75,"#ee9a3c"],[85,"#dc5a35"],[95,"#ae2a35"],[105,"#701a3c"]];
const f2 = v => v < .005 ? "0" : v.toFixed(2) + " in", f1 = v => v < .05 ? "0" : v.toFixed(1) + " in";
const PRODUCTS = {
  mslp:   {name: "MSLP & precip", unit: r => `Precip rate, ${r} h average (mm/h)`, scale: TYPES[0][1], types: true, lines: true, window: "step", field: "pcp", k: 1},
  pcp24:  {name: "24 h precip", unit: () => "Precip in past 24 h (in)", scale: PRECIP, window: 24, field: "pcp", k: IN},
  pcp:    {name: "Total precip", unit: () => "Precip since start of run (in)", scale: PRECIP, window: "all", field: "pcp", k: IN},
  snow24: {name: "24 h snow", unit: () => "Snow in past 24 h, 10:1 (in)", scale: SNOWC, window: 24, field: "snw", k: SNOW},
  snow:   {name: "Total snow", unit: () => "Snow since start of run, 10:1 (in)", scale: SNOWC, window: "all", field: "snw", k: SNOW},
  wind:   {name: "MSLP & 10 m wind", unit: () => "10 m wind (mph), barbs in knots", scale: WINDS, lines: true, wind: ["u10", "v10"]},
  t2m:    {name: "2 m temperature", unit: () => "Temperature (°F)", scale: TEMPS, field: "t2m", smooth: true},
  adv:    {name: "850 mb temp. adv. & FGEN", unit: () => "850 mb temp. advection (°C/h)", scale: ADVS, fronts: true, wind: ["u85", "v85"]},
};
const CITIES = [["Boston",42.36,-71.06,0],["New York",40.71,-74.01,0],["Philadelphia",39.95,-75.17,0],["Albany",42.65,-73.75,0],["Burlington",44.48,-73.21,0],["Portland",43.66,-70.26,0],["Buffalo",42.89,-78.88,0],["Montréal",45.50,-73.57,0],["Washington",38.90,-77.04,0],["Syracuse",43.05,-76.15,0],["Bangor",44.80,-68.77,0],["Québec",46.81,-71.21,0],["Hartford",41.76,-72.67,1],["Providence",41.82,-71.41,1],["Worcester",42.26,-71.80,1],["Concord",43.21,-71.54,1],["Scranton",41.41,-75.66,1],["Harrisburg",40.27,-76.88,1],["Rochester",43.16,-77.61,1],["Binghamton",42.10,-75.91,1],["Ottawa",45.42,-75.70,1],["Toronto",43.65,-79.38,1],["Caribou",46.86,-68.01,1],["Hyannis",41.65,-70.28,1],["Springfield",42.10,-72.59,2],["Montpelier",44.26,-72.58,2],["Plattsburgh",44.70,-73.45,2],["Watertown",43.97,-75.91,2],["Poughkeepsie",41.70,-73.92,2],["Atlantic City",39.36,-74.42,2],["State College",40.79,-77.86,2],["Manchester",42.99,-71.46,2],["North Conway",44.05,-71.13,2],["Rutland",43.61,-72.97,2],["Augusta",44.31,-69.78,2],["New London",41.36,-72.10,2],["Pittsfield",42.45,-73.25,2],["Utica",43.10,-75.23,2],["Allentown",40.60,-75.47,2],["Baltimore",39.29,-76.61,2]];

const PINS = [[42.296, -71.713], [44.258, -71.441]]; // Shrewsbury MA, Bretton Woods NH
const USGS = "https://basemap.nationalmap.gov/arcgis/rest/services/";
const BASES = {map: ["Map"], satellite: ["Satellite", USGS + "USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"], topo: ["Topo", USGS + "USGSTopo/MapServer/tile/{z}/{y}/{x}"]};

/* ---------- state ---------- */
const raw = new Map(); // compressed files already downloaded
let M, S = {model: null, run: null, h: 0, prod: "mslp"}, timer = null, shown = 0;
const cache = new Map();
const run = () => M.models[S.model].runs.find(r => r.id === S.run);
const t0 = id => Date.UTC(+id.slice(0,4), id.slice(4,6)-1, +id.slice(6,8), +id.slice(8,10));
const valid = (id, h) => t0(id) + h * 36e5;
const fmt = (t, o) => new Intl.DateTimeFormat("en-US", {timeZone: TZ, ...o}).format(t);
const runName = id => `${id.slice(8)}Z ${new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"}).format(t0(id))}`;
const runShort = id => `${id.slice(8)}Z ${+id.slice(4,6)}/${+id.slice(6,8)}`, small = () => innerWidth < 640 || innerHeight < 480;
function say(msg) { $("note").hidden = !msg; $("note").textContent = msg || ""; }

/* ---------- data ---------- */
async function getBytes(path) {
  if (window.EMBED) return Uint8Array.from(atob(window.EMBED[path]), c => c.charCodeAt(0));
  // a run can be replaced by a higher-resolution one under the same name, so tag the address
  const [, m, id] = path.split("/"), res = M?.models[m]?.runs.find(r => r.id === id)?.res;
  const r = await fetch(path + (res ? "?v=" + encodeURIComponent(res) : ""), path.endsWith("manifest.json") ? {cache: "no-cache"} : {});
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}
const getJSON = async p => JSON.parse(new TextDecoder().decode(await getBytes(p)));

const pathOf = (model, id, h, ext = "bin") => `data/${model}/${id}/${String(h).padStart(3,"0")}.${ext}`;
const ext = () => PRODUCTS[S.prod].wind ? ["wnd", "bin"] : ["bin"]; // files the current map needs
function bytes(path) {
  if (!raw.has(path)) {
    const p = getBytes(path).then(b => { p.done = true; loaded(); return b; });
    p.catch(() => raw.delete(path)); raw.set(path, p);
    if (raw.size > 600) raw.delete(raw.keys().next().value);
  }
  return raw.get(path);
}
/* Download the rest of this run in the background, nearest hours first, so scrubbing is smooth. */
let loading = 0;
async function preload() {
  const id = ++loading, r = run(), m = S.model;
  const todo = [...r.hours].sort((a, b) => Math.abs(a-S.h) - Math.abs(b-S.h)).flatMap(h => ext().map(e => pathOf(m, r.id, h, e)));
  await Promise.all([0,1,2,3].map(async () => { while (todo.length && id === loading) await bytes(todo.shift()).catch(() => {}); }));
}
function loaded() {
  const hs = usable(); let n = 0; for (const h of hs) if (ext().every(e => raw.get(pathOf(S.model, S.run, h, e))?.done)) n++;
  $("slider").style.setProperty("--got", (hs.length ? n / hs.length * 100 : 0) + "%");
}
const usable = () => run().hours.filter(h => baseHour(S.prod, run(), h) !== null);
function frame(model, id, h, kind = "bin") {
  const path = pathOf(model, id, h, kind);
  if (cache.has(path)) { const v = cache.get(path); cache.delete(path); cache.set(path, v); return v; }
  const p = bytes(path).then(async b => {
    const buf = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const n = new DataView(buf).getUint32(0, true), g = M.models[model][kind === "wnd" ? "wgrid" : "grid"], size = g.nx * g.ny;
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
  if (cache.size > 60) cache.delete(cache.keys().next().value);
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
  if (P.wind) {
    const [W, A] = await Promise.all([frame(S.model, r.id, h, "wnd").catch(e => { throw /404/.test(e.message) ? Error("nowind") : e; }), P.lines ? frame(S.model, r.id, h) : null]);
    const u = W[P.wind[0]], v = W[P.wind[1]];
    return {out: P.fronts ? W.adv : u.map((x, i) => Math.hypot(x, v[i]) * MPH), F: A, W, barbs: [u, v], hours: 0, g: M.models[S.model].wgrid};
  }
  const [A, B] = await Promise.all([frame(S.model, r.id, h), b ? frame(S.model, r.id, b) : null]);
  const k = P.types ? 1 / Math.max(1, h - b) : P.k; // types: mm per hour
  const a = A[P.field], out = new Float32Array(a.length);
  if (P.field === "t2m") for (let i = 0; i < a.length; i++) out[i] = a[i] * 1.8 + 32;
  else for (let i = 0; i < a.length; i++) out[i] = Math.max(0, a[i] - (B ? B[P.field][i] : 0)) * k;
  let mix = null;
  if (P.types) { // step snow liquid, and freezing rain / sleet flags as 0-1 fields so their edges can be smoothed
    const n = a.length, snow = new Float32Array(n), fz = new Float32Array(n), sl = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      snow[i] = Math.max(0, A.snw[i] - (B ? B.snw[i] : 0)) * k;
      const ice = A.ice[i] || (B ? B.ice[i] : 0); if (ice === 1) fz[i] = 1; else if (ice === 2) sl[i] = 1;
    }
    mix = [snow, fz, sl];
  }
  return {out, mix, F: A, hours: h - b};
}

/* ---------- map ---------- */
const map = L.map("map", {zoomControl: false, minZoom: 5, maxZoom: 13, zoomSnap: .25, attributionControl: false, maxBounds: [[33,-90],[53,-56]]});
L.control.zoom({position: "topright"}).addTo(map);
map.createPane("base").style.zIndex = 200; map.createPane("tiles").style.zIndex = 250; map.createPane("pins").style.zIndex = 470; map.createPane("wx").style.zIndex = 300;
map.createPane("lines").style.zIndex = 400; map.createPane("iso").style.zIndex = 450;
for (const p of ["base","tiles","pins","wx","lines","iso"]) map.getPane(p).style.pointerEvents = "none";
const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
let iso = L.layerGroup().addTo(map), cities = L.layerGroup().addTo(map), popup = null;
const borders = {}; let base = "map", tiles = null;
try { if (BASES[localStorage.getItem("base")]) base = localStorage.getItem("base"); } catch {}
const icon = (cls, html, size) => L.divIcon({className: "", html: `<div class="${cls}">${html}</div>`, iconSize: size || [0,0]});

async function drawBase() {
  const b = await getJSON("basemap.json"), flip = l => l.map(([x,y]) => [y,x]);
  const R = p => L.canvas({pane: p, padding: .4}), rb = R("base"), rl = R("lines");
  L.polygon(b.land.map(p => p.map(flip)), {renderer: rb, stroke: false, fillColor: "#f4f5f2", fillOpacity: 1}).addTo(map);
  L.polygon(b.lakes.map(p => p.map(flip)), {renderer: rb, stroke: false, fillColor: "#cfdde7", fillOpacity: 1}).addTo(map);
  borders.counties = L.polyline(b.counties.map(flip), {renderer: rl, color: "#33475b", weight: .5, opacity: .45, smoothFactor: .6}).addTo(map);
  borders.states = L.polyline([...b.states.map(flip), ...b.lakes.flatMap(p => p.map(flip)), ...b.land.map(p => flip(p[0]))], {renderer: rl, color: "#14263a", weight: 1.1, opacity: .85, smoothFactor: .6}).addTo(map);
  setBase(base);
}
for (const p of PINS) L.marker(p, {pane: "pins", interactive: false, keyboard: false, icon: L.divIcon({className: "pin", iconSize: [14,20], iconAnchor: [7,19.5],
  html: '<svg viewBox="0 0 14 20"><path d="M7 19.3C7 19.3 1 11.6 1 7a6 6 0 0 1 12 0c0 4.6-6 12.3-6 12.3z"/><circle cx="7" cy="7" r="2.1"/></svg>'})}).addTo(map);

/* Base maps. The built-in map stays underneath, so it shows wherever tiles are missing or fail. */
const baseBox = L.DomUtil.create("div", "leaflet-bar bases"), baseCtl = L.control({position: "topright"});
baseCtl.onAdd = () => { L.DomEvent.disableClickPropagation(baseBox); return baseBox; }; baseCtl.addTo(map);
function setBase(k) {
  const url = BASES[k][1], was = base; base = k;
  if (k !== was || (url && !tiles)) {
    tiles?.remove(); tiles = url ? L.tileLayer(url, {pane: "tiles", maxNativeZoom: 16, maxZoom: 13}) : null;
    if (tiles) {
      let ok = 0, bad = 0; const t = tiles;
      t.on("tileload", () => ok++).on("tileerror", () => {
        if (++bad < 4 || ok || t !== tiles) return;
        setBase("map"); say(`${BASES[k][0]} images are not loading right now, so the standard map is shown.`); setTimeout(say, 5000);
      }).addTo(map);
    }
  }
  try { localStorage.setItem("base", k); } catch {}
  buttons(baseBox, Object.entries(BASES).map(([id, [n]]) => [id, n]), k, id => setTimeout(setBase, 0, id)); // deferred so the map does not also see the click
  const sat = k === "satellite";
  borders.counties?.setStyle({color: sat ? "#ffffff" : "#33475b", opacity: sat ? .35 : .45});
  borders.states?.setStyle({color: sat ? "#ffffff" : "#14263a", opacity: .85});
  $("map").classList.toggle("sat", sat);
  drawCities(); if (was !== k && scene && PRODUCTS[S.prod].lines) show();
}
function drawCities() {
  cities.clearLayers();
  const lv = map.getZoom() < 6.5 ? 0 : map.getZoom() < 7.75 ? 1 : 2;
  if (base === "topo") return; // the topo map has its own place names
  for (const [n, y, x, l] of CITIES) if (l <= lv) L.marker([y,x], {icon: icon("city", n), interactive: false, keyboard: false}).addTo(cities);
}
map.on("zoomend", drawCities);

const rgb = c => [1,3,5].map(i => parseInt(c.slice(i, i+2), 16));
const pack = c => (255<<24 | c[2]<<16 | c[1]<<8 | c[0]) >>> 0;
/* Enlarge a grid with cubic (Catmull-Rom) curves. Passes through the model's own values,
   and is held between neighbors so it cannot invent higher peaks or negative precip. */
function enlarge(src, nx, ny, up) {
  const W = (nx-1)*up+1, H = (ny-1)*up+1, tmp = new Float32Array(W*ny), out = new Float32Array(W*H);
  const wt = Array.from({length: up}, (_, k) => { const t = k/up, t2 = t*t, t3 = t2*t; return [-.5*t+t2-.5*t3, 1-2.5*t2+1.5*t3, .5*t+2*t2-1.5*t3, .5*t3-.5*t2]; });
  const pass = (inp, dst, n, lines, si, sl, di, dl) => {
    for (let l = 0; l < lines; l++) for (let i = 0, base = l*sl, o = l*dl; i < n-1; i++) {
      const p = base+i*si, b = inp[p], c = inp[p+si], a = i ? inp[p-si] : b, d = i < n-2 ? inp[p+2*si] : c;
      const lo = b < c ? b : c, hi = b < c ? c : b;
      for (let k = 0; k < up; k++, o += di) { const w = wt[k], v = a*w[0]+b*w[1]+c*w[2]+d*w[3]; dst[o] = v < lo ? lo : v > hi ? hi : v; }
      if (i === n-2) dst[o] = c;
    }
  };
  pass(src, tmp, nx, ny, 1, nx, 1, W); pass(tmp, out, ny, W, W, 1, W, 1);
  return out;
}
/* Yes/no flags have stair-step borders; averaging with neighbors (1-2-1) rounds them by under one grid cell. */
function soften(f, nx, ny) {
  const t = new Float32Array(f.length), o = new Float32Array(f.length);
  for (let j = 0, p = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) t[p] = (f[i ? p-1 : p] + 2*f[p] + f[i < nx-1 ? p+1 : p]) / 4;
  for (let j = 0, p = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) o[p] = (t[j ? p-nx : p] + 2*t[p] + t[j < ny-1 ? p+nx : p]) / 4;
  return o;
}
let scene = null, fine = 0;
function paint(vals, P, g, mix, barbs) {
  const th = P.scale.map(s => s[0]), col = P.scale.map(s => s[1] && rgb(s[1]));
  scene = {g, P, th, barbs, W: g.nx, H: g.ny, f: vals, mix,
    solid: col.map(c => c ? pack(c) : 0), typed: TYPES.map(t => t[1].map(s => pack(rgb(s[1])))),
    // temperature: blended colors from a lookup table, half-degree steps
    lut: P.smooth && Uint32Array.from({length: 400}, (_, i) => {
      const t = i/2 - 60; let k = th.findLastIndex(x => x <= t); k = Math.max(0, Math.min(k, th.length-2));
      const f = Math.min(1, Math.max(0, (t-th[k])/(th[k+1]-th[k]))); return pack(col[k].map((c, q) => Math.round(c+(col[k+1][q]-c)*f)));
    })};
  render(1.1e6); refine();
}
/* Quick pass first so scrubbing stays fluid, then full screen resolution once things settle. */
function refine() { clearTimeout(fine); fine = setTimeout(() => { smooth(); render(6e6); }, 160); }
function smooth() {
  if (!scene || scene.smooth) return;
  const {nx, ny} = scene.g, up = nx > 350 ? 2 : nx > 200 ? 3 : 5, E = f => enlarge(f, nx, ny, up);
  Object.assign(scene, {smooth: true, W: (nx-1)*up+1, H: (ny-1)*up+1, f: E(scene.f), mix: scene.mix && scene.mix.map((f, i) => E(i ? soften(f, nx, ny) : f))});
}
/* Draw only the visible part of the map, pixel for pixel. */
function render(maxPixels) {
  if (!scene) return;
  const {g, P, th, W, H, f, mix, solid, typed, lut} = scene, z = map.getZoom(), [w,e,s,n] = g.bounds;
  const nw = map.project([n,w], z), se = map.project([s,e], z), view = map.getPixelBounds(), size = map.getSize(), pad = .15;
  const x0 = Math.floor(Math.max(nw.x, view.min.x-size.x*pad)), x1 = Math.ceil(Math.min(se.x, view.max.x+size.x*pad));
  const y0 = Math.floor(Math.max(nw.y, view.min.y-size.y*pad)), y1 = Math.ceil(Math.min(se.y, view.max.y+size.y*pad));
  if (x1 <= x0 || y1 <= y0) { cv.width = 0; return; }
  const q = Math.min(devicePixelRatio || 1, Math.sqrt(maxPixels/((x1-x0)*(y1-y0)))), cw = Math.max(1, Math.round((x1-x0)*q)), ch = Math.max(1, Math.round((y1-y0)*q));
  cv.width = cw; cv.height = ch; cv.style.width = x1-x0+"px"; cv.style.height = y1-y0+"px";
  cv._z = z; cv._nw = map.unproject([x0,y0], z);
  L.DomUtil.setPosition(cv, L.point(x0,y0).subtract(map.getPixelOrigin()));
  const img = ctx.createImageData(cw, ch), px = new Uint32Array(img.data.buffer);
  const I = new Int32Array(cw), FX = new Float32Array(cw);
  for (let x = 0; x < cw; x++) { const u = Math.max(0, Math.min(W-1.001, (x0+(x+.5)/cw*(x1-x0)-nw.x)/(se.x-nw.x)*(W-1))); I[x] = u|0; FX[x] = u-I[x]; }
  const t0 = th[0], top = th.length;
  for (let y = 0; y < ch; y++) {
    const u = Math.max(0, Math.min(H-1.001, (y0+(y+.5)/ch*(y1-y0)-nw.y)/(se.y-nw.y)*(H-1))), j = u|0, b = u-j, r = j*W, o = y*cw;
    for (let x = 0; x < cw; x++) {
      const p = r+I[x], a = FX[x], w00 = (1-a)*(1-b), w01 = a*(1-b), w10 = (1-a)*b, w11 = a*b;
      const v = f[p]*w00+f[p+1]*w01+f[p+W]*w10+f[p+W+1]*w11;
      if (lut) { if (v === v) px[o+x] = lut[Math.max(0, Math.min(399, Math.round((v+60)*2)))]; continue; }
      if (!(v >= t0)) continue;
      if (!mix) { let k = 0; while (k+1 < top && v >= th[k+1]) k++; px[o+x] = solid[k]; continue; }
      const at = m => m[p]*w00+m[p+1]*w01+m[p+W]*w10+m[p+W+1]*w11, snow = at(mix[0])/v, fz = at(mix[1]), sl = at(mix[2]);
      const type = snow < .75 && fz+sl >= .45 ? (fz >= sl ? 3 : 2) : snow >= .5 ? 1 : 0, at2 = type ? ICE_AT : RAIN_AT;
      let k = 0; while (k+1 < at2.length && v >= at2[k+1]) k++;
      px[o+x] = typed[type][k];
    }
  }
  ctx.putImageData(img, 0, 0);
  if (scene.barbs) drawBarbs(x0, y0, x1, y1, q, nw, se);
}
/* Standard wind barbs in knots (half 5, full 10, flag 50), pointing into the wind. */
function drawBarbs(x0, y0, x1, y1, q, nw, se) {
  const {g, barbs: [U, V]} = scene, gap = innerWidth < 640 ? 38 : 46, p = new Path2D(), flags = new Path2D(), len = 21;
  // fixed to the map, so barbs do not jump around while panning
  for (let Y = Math.ceil(y0/gap)*gap; Y < y1; Y += gap) for (let X = Math.ceil(x0/gap)*gap; X < x1; X += gap) {
    const i = Math.round((X-nw.x)/(se.x-nw.x)*(g.nx-1)), j = Math.round((Y-nw.y)/(se.y-nw.y)*(g.ny-1)), n = j*g.nx+i;
    if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) continue;
    const u = U[n], v = V[n], cx = X-x0, cy = Y-y0; let kt = Math.round(Math.hypot(u, v)*KT/5)*5;
    if (!kt) { p.moveTo(cx+2.5, cy); p.arc(cx, cy, 2.5, 0, 7); continue; }
    const m = Math.hypot(u, v), dx = -u/m, dy = v/m, nx = -dy, ny = dx; // d points upwind (screen y is down), n to its side
    const at = (s, o) => [cx+dx*s+nx*o, cy+dy*s+ny*o];
    p.moveTo(cx, cy); p.lineTo(...at(len, 0));
    let s = len;
    for (; kt >= 50; kt -= 50, s -= 5) { flags.moveTo(...at(s, 0)); flags.lineTo(...at(s-2, 9)); flags.lineTo(...at(s-4.5, 0)); flags.closePath(); }
    for (; kt >= 10; kt -= 10, s -= 3.6) { p.moveTo(...at(s, 0)); p.lineTo(...at(s+3, 9)); }
    if (kt >= 5) { if (s === len) s -= 3.6; p.moveTo(...at(s, 0)); p.lineTo(...at(s+1.5, 4.8)); }
  }
  ctx.save(); ctx.scale(q, q); ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 2.8; ctx.stroke(p);
  ctx.strokeStyle = ctx.fillStyle = "#14263a"; ctx.lineWidth = 1.15; ctx.stroke(p); ctx.fill(flags); ctx.restore();
}
cv.className = "leaflet-zoom-animated"; cv.style.opacity = .82; map.getPane("wx").append(cv);
// keep the last drawing stretched in place while zooming, then redraw it sharp
map.on("zoomanim", ev => { if (cv._nw) L.DomUtil.setTransform(cv, map._latLngToNewLayerPoint(cv._nw, ev.zoom, ev.center), map.getZoomScale(ev.zoom, cv._z)); });
map.on("zoom", () => { if (cv._nw) L.DomUtil.setTransform(cv, map.latLngToLayerPoint(cv._nw), map.getZoomScale(map.getZoom(), cv._z)); });
map.on("moveend resize", () => { render(1.1e6); refine(); });
function drawLines(F, W) {
  iso.clearLayers();
  if (W) drawFronts(W);
  if (!F) return;
  const lv = map.getZoom() < 6.5 ? 0 : 1, taken = CITIES.filter(c => c[3] <= lv).map(c => [c[1], c[2] + .35]);
  const room = p => Math.min(...taken.map(t => Math.hypot(t[0]-p[0], (t[1]-p[1])*.72)));
  const r = isoRenderer();
  for (const [lev, flat] of F.lines) {
    const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i+1], flat[i]]);
    if (base === "satellite") L.polyline(pts, {renderer: r, color: "#fff", weight: lev % 4 ? 2.6 : 3.8, opacity: .55, smoothFactor: .5, interactive: false}).addTo(iso);
    L.polyline(pts, {renderer: r, color: "#101820", weight: lev % 4 ? .8 : 1.6, opacity: .85, smoothFactor: .5, interactive: false}).addTo(iso);
    if (lev % 4 || pts.length < 15) continue;
    // put the number where it is farthest from cities and other labels
    const at = [.2,.3,.4,.5,.6,.7,.8].map(q => pts[pts.length*q|0]).reduce((a, p) => room(p) > room(a) ? p : a);
    taken.push(at); L.marker(at, {icon: icon("iso", lev), interactive: false, keyboard: false}).addTo(iso);
  }
  for (const [k, y, x, p] of F.centers) L.marker([y,x], {icon: icon("hl "+k, `${k}<small>${p}</small>`), interactive: false, keyboard: false}).addTo(iso);
}
const isoRenderer = () => isoRenderer.r ||= L.canvas({pane: "iso", padding: .4});
/* Frontogenesis contours, plus the 850 mb freezing line. */
function drawFronts(W) {
  const add = (flat, o) => { const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i+1], flat[i]]);
    L.polyline(pts, {renderer: isoRenderer(), color: "#fff", weight: o.weight+2, opacity: .6, interactive: false}).addTo(iso);
    L.polyline(pts, {renderer: isoRenderer(), interactive: false, smoothFactor: .5, ...o}).addTo(iso); return pts; };
  for (const [, flat] of W.zero) add(flat, {color: "#0a4fb5", weight: 1.8, dashArray: "7 5"});
  for (const [lev, flat] of W.fronts) {
    const pts = add(flat, {color: "#7a0fa8", weight: lev >= 4 ? 2.2 : 1.4});
    if (pts.length > 14) L.marker(pts[pts.length>>1], {icon: icon("iso fg", lev), interactive: false, keyboard: false}).addTo(iso);
  }
}
function sample(arr, g, ll) {
  const m = y => Math.log(Math.tan(Math.PI/4 + y*Math.PI/360)), [w,e,s,n] = g.bounds;
  const x = (ll.lng-w)/(e-w)*(g.nx-1), y = (m(n)-m(ll.lat))/(m(n)-m(s))*(g.ny-1);
  if (x < 0 || y < 0 || x > g.nx-1 || y > g.ny-1) return null;
  const i = Math.min(g.nx-2, x|0), j = Math.min(g.ny-2, y|0), a = x-i, b = y-j, p = j*g.nx+i;
  return (arr[p]*(1-a)+arr[p+1]*a)*(1-b)+(arr[p+g.nx]*(1-a)+arr[p+g.nx+1]*a)*b;
}
const COMPASS = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ");
async function readout(ll) {
  const g = M.models[S.model].grid, wg = M.models[S.model].wgrid, rows = [];
  const [F, W] = await Promise.all([frame(S.model, S.run, S.h), frame(S.model, S.run, S.h, "wnd").catch(() => null)]);
  if (sample(F.msl, g, ll) === null) return null;
  rows.push(["Temperature", Math.round(sample(F.t2m, g, ll)*1.8+32)+" °F"], ["Pressure", sample(F.msl, g, ll).toFixed(1)+" hPa"]);
  if (W) {
    const at = k => sample(W[k], wg, ll), wind = (a, b) => { const u = at(a), v = at(b), s = Math.hypot(u, v);
      return s*MPH < 1 ? "calm" : `${COMPASS[Math.round((Math.atan2(-u, -v)*180/Math.PI+360)/22.5)%16]} ${Math.round(s*MPH)} mph (${Math.round(s*KT)} kt)`; };
    rows.push(["10 m wind", wind("u10", "v10")]);
    if (PRODUCTS[S.prod].fronts) rows.push(["850 mb temp.", at("t85").toFixed(1)+" °C"], ["850 mb wind", wind("u85", "v85")], ["Temp. advection", at("adv").toFixed(1)+" °C/h"], ["Frontogenesis", at("fgn").toFixed(1)]);
  } else rows.push(["10 m wind", "not available"]);
  if (!PRODUCTS[S.prod].fronts) for (const k of ["pcp24","pcp","snow24","snow"]) {
    const v = await values(k, S.h), P = PRODUCTS[k];
    rows.push([P.name, v ? (P.field === "snw" ? f1 : f2)(sample(v.out, g, ll)) : "needs 24 h"]);
  }
  return `<b>${ll.lat.toFixed(2)}, ${ll.lng.toFixed(2)}</b><table>${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join("")}</table>`;
}
map.on("click", async e => {
  const html = await readout(e.latlng);
  if (html) { popup = L.popup({autoPan: true, autoPanPaddingTopLeft: [8, 64], autoPanPaddingBottomRight: [82, 8], maxWidth: 260}).setLatLng(e.latlng).setContent(html).openOn(map); }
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
  buttons($("products"), Object.entries(PRODUCTS).map(([k,p]) => [k, p.name]), S.prod, setProduct);
  $("product").replaceChildren(...Object.entries(PRODUCTS).map(([k,p]) => new Option(p.name, k, false, k === S.prod)));
  const rs = M.models[S.model].runs, i = rs.findIndex(r => r.id === S.run);
  $("run").replaceChildren(...rs.map(r => new Option((small() ? runShort(r.id) : runName(r.id)) + (r.hours.at(-1) < r.last ? (small() ? ` (+${r.hours.at(-1)})` : ` (to hour ${r.hours.at(-1)})`) : ""), r.id, false, r.id === S.run)));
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
function setProduct(k) {
  S.prod = k; if (baseHour(k, run(), S.h) === null) S.h = run().hours.find(h => baseHour(k, run(), h) !== null) ?? S.h; controls(); show();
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
const fineBar = (scale, labels) => `<div class="fine">${scale.map(([v, c]) => `<i style="background:${c}">${labels.includes(v) ? `<span>${String(v).replace(/^0/, "")}</span>` : ""}</i>`).join("")}</div>`;
function legend(P, r) {
  $("unit").textContent = P.unit(r);
  $("legend").innerHTML = P.types ? `<div class="types">${TYPES.map(([n, s], i) => `<span>${n}</span>${fineBar(s, i === 0 ? (small() ? [.1,1.5,4,10,24] : [.1,.5,1.5,2.5,4,6,10,16,24]) : i === 3 ? (small() ? [.1,1,3,6] : [.1,.5,1,2,3,4,6,10]) : [])}`).join("")}</div>`
    : P.scale === SNOWC ? fineBar(SNOWC, SNOW_LABELS)
    : P.fronts ? `<div class="bar">${ADVS.map(([v, c]) => `<div><i style="background:${c || "transparent"}"></i><span>${v < -9 ? "" : String(v).replace("0.", ".")}</span></div>`).join("")}</div><div class="keys"><span class="k fg"></span>FGEN (°C/100 km/3 h) <span class="k zero"></span>850 mb 0 °C</div>`
    : bar(P.scale.slice(P.smooth ? 1 : 0));
}
async function show() {
  const id = ++shown, P = PRODUCTS[S.prod], m = M.models[S.model], t = valid(S.run, S.h);
  $("t1").textContent = `${m.label}${run().res ? ` ${run().res}` : ""} ${runName(S.run)}, ${P.name}`;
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
    if (!v) { say("24-hour totals start at forecast hour 24. Pick a later time below."); clearMap(); legend(P, 24); return; }
    say(""); paint(v.out, P, v.g || m.grid, v.mix, v.barbs); drawLines(P.lines && v.F, P.fronts && v.W); legend(P, v.hours);
    if (popup) readout(popup.getLatLng()).then(h => h && id === shown && popup?.setContent(h));
  } catch (e) {
    if (id !== shown) return;
    clearMap();
    say(e.message === "nowind" ? `${m.label} wind data is missing for this hour. Try another hour or model.` : `Could not load this map (${e.message}). Check your connection, or reload the page if it has been open a long time.`);
  }
}
function clearMap() { scene = null; clearTimeout(fine); cv.width = 0; drawLines(null); }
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
$("product").onchange = e => setProduct(e.target.value);
$("fold").onclick = () => { const f = document.querySelector(".legend").classList.toggle("folded"); $("fold").setAttribute("aria-expanded", !f); };
$("run").onchange = e => change(S.model, e.target.value);
$("opacity").oninput = e => cv.style.opacity = e.target.value/100;
addEventListener("keydown", e => {
  if ((/INPUT|SELECT/.test(e.target.tagName) && e.target.id !== "slider") || e.metaKey || e.ctrlKey || e.altKey) return;
  const f = {ArrowLeft: () => { stop(); shiftHour(-1); }, ArrowRight: () => { stop(); shiftHour(1); }, ArrowUp: () => shiftRun(-1), ArrowDown: () => shiftRun(1), " ": play}[e.key];
  if (f) { e.preventDefault(); e.stopPropagation(); f(); }
}, true);

(async () => {
  map.fitBounds(innerWidth < 640 ? [[40.6,-75.2],[45.4,-69.6]] : [[39.6,-79.5],[47.2,-67.2]]); // phones start closer in drawCities();
  drawBase().catch(e => console.error("basemap", e));
  try { M = await getJSON("data/manifest.json"); } catch { return say("No model data yet. The first update has not finished. Check the Actions tab in the GitHub repository."); }
  const names = Object.keys(M.models); if (!names.length) return say("No model runs are stored yet. Check the latest update in the Actions tab.");
  const [m, r, h, p] = location.hash.slice(1).split("-");
  S.model = M.models[m] ? m : names[0]; const rs = M.models[S.model].runs;
  S.run = rs.some(x => x.id === r) ? r : rs[0].id; if (PRODUCTS[p]) S.prod = p;
  const hs = run().hours; S.h = M.models[m] && hs.includes(+h) ? +h : hs.reduce((a, x) => Math.abs(valid(S.run,x)-Date.now()) < Math.abs(valid(S.run,a)-Date.now()) ? x : a);
  playIcon(false);
  if (innerHeight < 480) $("fold").click(); // sideways phone: start with the legend tucked away
  $("updated").textContent = `Updated ${fmt(new Date(M.updated), {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}.`;
  controls(); show();
})();

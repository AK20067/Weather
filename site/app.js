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
let view = "models", M, S = {model: null, run: null, h: 0, prod: "mslp"}, timer = null, shown = 0;
const cache = new Map();
const run = () => M.models[S.model].runs.find(r => r.id === S.run);
const t0 = id => Date.UTC(+id.slice(0,4), id.slice(4,6)-1, +id.slice(6,8), +id.slice(8,10));
const valid = (id, h) => t0(id) + h * 36e5;
const fmt = (t, o) => new Intl.DateTimeFormat("en-US", {timeZone: TZ, ...o}).format(t);
const runName = id => `${id.slice(8)}Z ${new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric"}).format(t0(id))}`;
const runShort = id => `${id.slice(8)}Z ${+id.slice(4,6)}/${+id.slice(6,8)}`, small = () => innerWidth < 640 || innerHeight < 480;
const major = id => +id.slice(8) % 6 === 0; // 00, 06, 12, 18Z; HRRR also has shorter runs every hour in between
const kin = () => M.models[S.model].runs.filter(r => major(r.id) === major(S.run)); // prev/next stay within the same kind of run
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
let loading = 0, eager = false;
async function preload() {
  const id = ++loading, r = run(), m = S.model;
  const todo = [...r.hours].sort((a, b) => Math.abs(a-S.h) - Math.abs(b-S.h)).slice(0, small() && !eager ? 8 : 999).flatMap(h => ext().map(e => pathOf(m, r.id, h, e)));
  await Promise.all([0,1,2,3].map(async () => { while (todo.length && id === loading) await bytes(todo.shift()).catch(() => {}); }));
}
function loaded() {
  if (view !== "models") return;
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
    // unpack each field only when something asks for it
    F.fields.forEach(([k, scale, off], q) => Object.defineProperty(F, k, {configurable: true, get() {
      const d = new Int16Array(buf, 4 + n + q * size * 2, size), out = new Float32Array(size);
      for (let j = 0, p = 0; j < g.ny; j++) for (let i = 0, a = 0; i < g.nx; i++, p++) {
        a = (a + d[p]) << 16 >> 16; out[p] = a === -32768 ? NaN : a * scale + off;
      }
      Object.defineProperty(F, k, {value: out}); return out;
    }}));
    return F;
  });
  p.catch(() => cache.delete(path));
  cache.set(path, p);
  if (cache.size > (small() ? 14 : 60)) cache.delete(cache.keys().next().value);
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
  else if (B) { const z = B[P.field]; for (let i = 0; i < a.length; i++) { const x = (a[i]-z[i])*k; out[i] = x > 0 ? x : 0; } }
  else for (let i = 0; i < a.length; i++) out[i] = a[i]*k;
  let mix = null;
  if (P.types) { // step snow liquid, and freezing rain / sleet flags as 0-1 fields so their edges can be smoothed
    const n = a.length, snow = new Float32Array(n), fz = new Float32Array(n), sl = new Float32Array(n);
    const sn = A.snw, s0 = B ? B.snw : new Float32Array(n), ic = A.ice, i0 = B ? B.ice : ic;
    for (let i = 0; i < n; i++) {
      const x = (sn[i]-s0[i])*k; snow[i] = x > 0 ? x : 0;
      const ice = ic[i] || i0[i]; if (ice === 1) fz[i] = 1; else if (ice === 2) sl[i] = 1;
    }
    mix = [snow, fz, sl];
  }
  return {out, mix, F: A, hours: h - b};
}

/* ---------- map ---------- */
const map = L.map("map", {zoomControl: false, minZoom: 5, maxZoom: 13, zoomSnap: .25, attributionControl: false, maxBounds: [[33,-90],[53,-56]]});
L.control.zoom({position: "topright"}).addTo(map);
for (const [p, z] of Object.entries({base: 200, tiles: 250, wx: 300, lines: 400, iso: 450, pins: 470})) { map.createPane(p).style.zIndex = z; map.getPane(p).style.pointerEvents = "none"; }
let popup = null;
let base = "map", tiles = null;
try { if (BASES[localStorage.getItem("base")]) base = localStorage.getItem("base"); } catch {}

/* ---------- drawing: four stacked canvases covering the visible map ----------
   base: land and lakes | wx: colors, drawn by the graphics chip | lines: borders, city names | ink: isobars, barbs
   Outlines are turned into reusable paths once, so moving the map only re-strokes them. */
const Z0 = 8, ORG = map.project([43, -73], Z0); // paths are stored in zoom-8 pixels around this point
const layer = Object.fromEntries([["base","base"],["wx","wx"],["lines","lines"],["ink","iso"]].map(([k, pane]) => {
  const c = document.createElement("canvas"); c.className = "leaflet-zoom-animated"; map.getPane(pane).append(c); return [k, c];
}));
layer.wx.style.opacity = .82;
const TAU = Math.PI*2, px8 = (lng, lat) => [(lng+180)/360*256*2**Z0 - ORG.x, (.5 - Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/TAU)*256*2**Z0 - ORG.y];
function pathOfLines(lines, close) { const p = new Path2D(); for (const l of lines) { l.forEach(([x, y], i) => p[i ? "lineTo" : "moveTo"](...px8(x, y))); if (close) p.closePath(); } return p; }
const shapes = {};
async function drawBase() {
  const b = await getJSON("basemap.json");
  shapes.land = pathOfLines(b.land.flat(), true); shapes.lakes = pathOfLines(b.lakes.flat(), true);
  shapes.counties = pathOfLines(b.counties); shapes.states = pathOfLines([...b.states, ...b.lakes.flat(), ...b.land.map(p => p[0])]);
  setBase(base);
}
/* The visible area plus a margin, so small drags show no gaps. */
function area() {
  const v = map.getPixelBounds(), s = map.getSize(), pad = .18, x0 = Math.floor(v.min.x-s.x*pad), y0 = Math.floor(v.min.y-s.y*pad);
  return {x0, y0, w: Math.ceil(s.x*(1+2*pad)), h: Math.ceil(s.y*(1+2*pad)), z: map.getZoom(), q: Math.min(devicePixelRatio || 1, 2), k: 2**(map.getZoom()-Z0)};
}
function place(c, a) {
  const w = Math.round(a.w*a.q), h = Math.round(a.h*a.q);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.style.width = a.w+"px"; c.style.height = a.h+"px"; }
  c._z = a.z; c._nw = map.unproject([a.x0, a.y0], a.z);
  L.DomUtil.setPosition(c, L.point(a.x0, a.y0).subtract(map.getPixelOrigin()));
}
function pen(c, a) { // 2D context in screen pixels, plus a function that switches to path coordinates
  place(c, a); const x = c.getContext("2d"); x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, c.width, c.height);
  const screen = () => x.setTransform(a.q,0,0,a.q,0,0), world = () => x.setTransform(a.q*a.k,0,0,a.q*a.k,(ORG.x*a.k-a.x0)*a.q,(ORG.y*a.k-a.y0)*a.q);
  const stroke = (path, color, width, dash) => { world(); x.setLineDash((dash || []).map(d => d/a.k)); x.strokeStyle = color; x.lineWidth = width/a.k; x.stroke(path); };
  const at = (lng, lat) => { const [u, v] = px8(lng, lat); return [(u+ORG.x)*a.k-a.x0, (v+ORG.y)*a.k-a.y0]; };
  const text = (str, X, Y, font, color, halo) => { screen(); x.font = font+' "Open Sans",Verdana,sans-serif'; x.lineJoin = "round"; x.lineWidth = 3; x.strokeStyle = halo; x.strokeText(str, X, Y); x.fillStyle = color; x.fillText(str, X, Y); };
  x.lineJoin = x.lineCap = "round"; screen(); return {x, screen, world, stroke, at, text};
}
function drawGround() {
  if (!shapes.land) return;
  const a = area(), sat = base === "satellite", b = pen(layer.base, a), l = pen(layer.lines, a);
  b.world(); b.x.fillStyle = "#f4f5f2"; b.x.fill(shapes.land, "evenodd"); b.x.fillStyle = "#cfdde7"; b.x.fill(shapes.lakes, "evenodd");
  if (a.z >= 6.5 || !small()) l.stroke(shapes.counties, sat ? "rgba(255,255,255,.35)" : "rgba(51,71,91,.4)", .6);
  l.stroke(shapes.states, sat ? "rgba(255,255,255,.9)" : "rgba(20,38,58,.85)", 1.1);
  if (base === "topo") return; // the topo map has its own place names
  const lv = a.z < 6.5 ? 0 : a.z < 7.75 ? 1 : 2, ink = sat ? "#fff" : "#14263a", halo = sat ? "rgba(0,0,0,.8)" : "rgba(255,255,255,.85)";
  l.x.textBaseline = "middle"; l.x.textAlign = "left";
  for (const [n, y, x, c] of CITIES) if (c <= lv) { const [X, Y] = l.at(x, y); l.x.beginPath(); l.x.arc(X, Y, 2, 0, 7); l.x.fillStyle = ink; l.x.strokeStyle = halo; l.x.lineWidth = 1.5; l.x.stroke(); l.x.fill(); l.text(n, X+6, Y, "500 13px", ink, halo); }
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
  drawGround(); drawInk();
}

const rgb = c => [1,3,5].map(i => parseInt(c.slice(i, i+2), 16));
/* Yes/no flags have stair-step borders; averaging with neighbors (1-2-1) rounds them by under one grid cell. */
function soften(f, nx, ny) {
  const t = new Float32Array(f.length), o = new Float32Array(f.length);
  for (let j = 0, p = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) t[p] = (f[i ? p-1 : p] + 2*f[p] + f[i < nx-1 ? p+1 : p]) / 4;
  for (let j = 0, p = 0; j < ny; j++) for (let i = 0; i < nx; i++, p++) o[p] = (t[j ? p-nx : p] + 2*t[p] + t[j < ny-1 ? p+nx : p]) / 4;
  return o;
}
let scene = null;
function paint(v, P, g) {
  if (view !== "models") return; // switched away while this was loading
  const n = g.nx*g.ny, d = new Float32Array(n*4), f = v.out;
  if (v.mix) { const a = v.mix[0], b = soften(v.mix[1], g.nx, g.ny), c = soften(v.mix[2], g.nx, g.ny); for (let i = 0, o = 0; i < n; i++, o += 4) { d[o] = f[i]; d[o+1] = a[i]; d[o+2] = b[i]; d[o+3] = c[i]; } }
  else for (let i = 0, o = 0; i < n; i++, o += 4) d[o] = f[i];
  scene = {g, P, d, barbs: v.barbs, F: P.lines && v.F, W: P.fronts && v.W, scales: P.types ? TYPES.map(t => t[1]) : [P.scale], mode: P.types ? 1 : P.smooth ? 2 : 0, fresh: true};
  drawColors(); drawInk();
}

/* Graphics-chip renderer: smooth curves between grid points (Catmull-Rom, held between neighbors so it
   cannot invent higher peaks), then a color lookup, for every screen pixel. */
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D D, C; uniform vec4 m; uniform ivec2 size; uniform int mode; uniform ivec4 count; out vec4 o;
vec4 wt(float t) { float t2 = t*t, t3 = t2*t; return vec4(-.5*t+t2-.5*t3, 1.-2.5*t2+1.5*t3, .5*t+2.*t2-1.5*t3, .5*t3-.5*t2); }
void main() {
  vec2 g = gl_FragCoord.xy*m.xy+m.zw;
  if (g.x < 0. || g.y < 0. || g.x > float(size.x-1) || g.y > float(size.y-1)) { o = vec4(0); return; }
  ivec2 b = min(ivec2(g), size-2); vec4 wx = wt(g.x-float(b.x)), wy = wt(g.y-float(b.y)), v = vec4(0), lo = vec4(1e9), hi = vec4(-1e9);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec4 s = texelFetch(D, clamp(b+ivec2(i-1, j-1), ivec2(0), size-1), 0); v += s*wx[i]*wy[j];
    if (i > 0 && i < 3 && j > 0 && j < 3) { lo = min(lo, s); hi = max(hi, s); }
  }
  v = clamp(v, lo, hi); int row = 0;
  if (mode == 1 && v.x > 0.) { float snow = v.y/v.x; row = snow < .75 && v.z+v.w >= .45 ? (v.z >= v.w ? 3 : 2) : snow >= .5 ? 1 : 0; }
  int k = -1, n = count[row];
  for (int i = 0; i < 64; i++) { if (i >= n || v.x < texelFetch(C, ivec2(i, row), 0).a) break; k = i; }
  if (mode == 2) { k = clamp(k, 0, n-2); vec4 p = texelFetch(C, ivec2(k, 0), 0), q = texelFetch(C, ivec2(k+1, 0), 0); o = vec4(mix(p.rgb, q.rgb, clamp((v.x-p.a)/(q.a-p.a), 0., 1.)), 1); return; }
  if (k < 0) { o = vec4(0); return; }
  vec4 c = texelFetch(C, ivec2(k, row), 0); o = c.r < 0. ? vec4(0) : vec4(c.rgb, 1);
}`;
let gpu = null;
function startGPU() {
  const gl = layer.wx.getContext("webgl2", {antialias: false, depth: false, powerPreference: "low-power"}); if (!gl) return null;
  const pr = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3:-1,gl_VertexID==2?3:-1),0,1);}"], [gl.FRAGMENT_SHADER, FRAG]]) {
    const sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(pr, sh);
  }
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return null; }
  gl.useProgram(pr); gl.bindVertexArray(gl.createVertexArray());
  const tex = [0,1].map(i => { gl.activeTexture(gl.TEXTURE0+i); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST); return t; });
  const u = Object.fromEntries(["D","C","m","size","mode","count"].map(n => [n, gl.getUniformLocation(pr, n)])); gl.uniform1i(u.D, 0); gl.uniform1i(u.C, 1);
  const put = (i, w, h, d) => { gl.activeTexture(gl.TEXTURE0+i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, d); };
  return {gl, u, put, tex};
}
gpu = startGPU();
layer.wx.addEventListener("webglcontextlost", e => { e.preventDefault(); gpu = null; });
layer.wx.addEventListener("webglcontextrestored", () => { gpu = startGPU(); if (scene) { scene.fresh = true; drawColors(); } });
function drawColors() {
  if (!scene || view !== "models") return;
  const {g, d, scales, mode} = scene, a = area(), [w,e,s,n] = g.bounds, nw = map.project([n,w], a.z), se = map.project([s,e], a.z);
  place(layer.wx, a);
  const ax = (g.nx-1)/(se.x-nw.x), ay = (g.ny-1)/(se.y-nw.y), W = layer.wx.width, H = layer.wx.height;
  const m = [ax*a.w/W, -ay*a.h/H, (a.x0-nw.x)*ax, (a.y0+a.h-nw.y)*ay];
  if (!gpu) return drawColorsSlow(m, W, H);
  const {gl, u, put} = gpu;
  if (scene.fresh) {
    scene.fresh = false; put(0, g.nx, g.ny, d);
    const c = new Float32Array(64*4*4); scales.forEach((sc, row) => sc.forEach(([at, col], i) => c.set([...(col ? rgb(col).map(x => x/255) : [-1,0,0]), at], (row*64+i)*4)));
    put(1, 64, 4, c); gl.uniform1i(u.mode, mode); gl.uniform2i(u.size, g.nx, g.ny); gl.uniform4i(u.count, ...[0,1,2,3].map(i => scales[i]?.length || 0));
  }
  gl.viewport(0, 0, W, H); gl.uniform4f(u.m, ...m); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
/* For the rare browser without WebGL 2: same colors, simpler smoothing, lower resolution. */
function drawColorsSlow(m, W, H) {
  const x = layer.wx.getContext("2d"); if (!x) return;
  const {g, d, scales, mode} = scene, f = Math.max(1, Math.ceil(Math.sqrt(W*H/3e5))), w = W/f|0, h = H/f|0, img = new ImageData(w, h);
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
    const u = (X+.5)*f*m[0]+m[2], v = (H-(Y+.5)*f)*m[1]+m[3]; if (u < 0 || v < 0 || u > g.nx-1 || v > g.ny-1) continue;
    const i = Math.min(g.nx-2, u|0), j = Math.min(g.ny-2, v|0), a = u-i, b = v-j, p = (j*g.nx+i)*4, q = p+g.nx*4;
    const at = c => (d[p+c]*(1-a)+d[p+4+c]*a)*(1-b)+(d[q+c]*(1-a)+d[q+4+c]*a)*b, val = at(0); let row = 0;
    if (mode === 1 && val > 0) { const sn = at(1)/val, fz = at(2), sl = at(3); row = sn < .75 && fz+sl >= .45 ? (fz >= sl ? 3 : 2) : sn >= .5 ? 1 : 0; }
    const c = scales[row].findLast(t => val >= t[0])?.[1]; if (c) img.data.set([...rgb(c), 255], (Y*w+X)*4);
  }
  const t = document.createElement("canvas"); t.width = w; t.height = h; t.getContext("2d").putImageData(img, 0, 0); x.clearRect(0, 0, W, H); x.drawImage(t, 0, 0, W, H);
}
/* Isobars, highs and lows, fronts and barbs for the current map. */
function drawInk() {
  const a = area(), p = pen(layer.ink, a); if (!scene) return;
  const {F, W} = scene, sat = base === "satellite";
  const flat2 = f => { const l = []; for (let i = 0; i < f.length; i += 2) l.push([f[i], f[i+1]]); return l; };
  if (scene.barbs) drawBarbs(p, a);
  p.x.textAlign = "center"; p.x.textBaseline = "middle";
  if (W) {
    W.paths ||= {zero: pathOfLines(W.zero.map(z => flat2(z[1]))), thin: pathOfLines(W.fronts.filter(f => f[0] < 4).map(f => flat2(f[1]))), bold: pathOfLines(W.fronts.filter(f => f[0] >= 4).map(f => flat2(f[1])))};
    for (const [k, c, w, dash] of [["zero","#0a4fb5",1.8,[7,5]],["thin","#7a0fa8",1.4],["bold","#7a0fa8",2.3]]) { p.stroke(W.paths[k], "rgba(255,255,255,.6)", w+2); p.stroke(W.paths[k], c, w, dash); }
    for (const [lev, f] of W.fronts) if (f.length > 28) { const i = (f.length>>2)*2; p.text(String(lev), ...p.at(f[i], f[i+1]), "600 12px", "#7a0fa8", "#fff"); }
  }
  if (!F) return;
  F.paths ||= [pathOfLines(F.lines.filter(l => l[0] % 4).map(l => flat2(l[1]))), pathOfLines(F.lines.filter(l => l[0] % 4 === 0).map(l => flat2(l[1])))];
  if (sat) { p.stroke(F.paths[0], "rgba(255,255,255,.55)", 2.6); p.stroke(F.paths[1], "rgba(255,255,255,.55)", 3.8); }
  p.stroke(F.paths[0], "rgba(16,24,32,.85)", .8); p.stroke(F.paths[1], "rgba(16,24,32,.85)", 1.6);
  // put each number where it is farthest from cities and other labels
  const taken = CITIES.filter(c => c[3] <= (a.z < 6.5 ? 0 : 1)).map(c => [c[2]+.35, c[1]]), room = q => Math.min(...taken.map(t => Math.hypot((t[0]-q[0])*.72, t[1]-q[1])));
  for (const [lev, f] of F.lines) {
    if (lev % 4 || f.length < 30) continue;
    const at = [.2,.3,.4,.5,.6,.7,.8].map(t => { const i = (f.length*t>>1)*2; return [f[i], f[i+1]]; }).reduce((b, q) => room(q) > room(b) ? q : b);
    taken.push(at); p.text(String(lev), ...p.at(...at), "600 12px", "#101820", "#fff");
  }
  for (const [k, y, x, v] of F.centers) { const [X, Y] = p.at(x, y), c = k === "L" ? "#b3201e" : "#12479c"; p.text(k, X, Y-6, "600 27px", c, "#fff"); p.text(String(v), X, Y+13, "600 13px", c, "#fff"); }
}
/* Standard wind barbs in knots (half 5, full 10, flag 50), pointing into the wind. */
function drawBarbs(pn, a) {
  const {g, barbs: [U, V]} = scene, [w,e,so,no] = g.bounds, nw = map.project([no,w], a.z), se = map.project([so,e], a.z), {x0, y0} = a, x1 = x0+a.w, y1 = y0+a.h, ctx = pn.x, gap = innerWidth < 640 ? 38 : 46, p = new Path2D(), flags = new Path2D(), len = 21;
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
  pn.screen(); ctx.setLineDash([]); ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 2.8; ctx.stroke(p);
  ctx.strokeStyle = ctx.fillStyle = "#14263a"; ctx.lineWidth = 1.15; ctx.stroke(p); ctx.fill(flags);
}
// keep the last drawing stretched in place while zooming, then redraw it sharp
const stretch = (at, z) => { for (const c of Object.values(layer)) if (c._nw) L.DomUtil.setTransform(c, at(c._nw), map.getZoomScale(z, c._z)); };
map.on("zoomanim", e => stretch(ll => map._latLngToNewLayerPoint(ll, e.zoom, e.center), e.zoom));
map.on("zoom", () => stretch(ll => map.latLngToLayerPoint(ll), map.getZoom()));
map.on("moveend resize", () => { drawGround(); drawColors(); drawInk(); });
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
  if (view !== "models" || !M) return;
  const html = await readout(e.latlng);
  if (html) { popup = L.popup({autoPan: true, autoPanPaddingTopLeft: [small() ? 8 : 192, 64], autoPanPaddingBottomRight: [82, 8], maxWidth: 260}).setLatLng(e.latlng).setContent(html).openOn(map); }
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
  const all = M.models[S.model].runs, rs = kin(), i = rs.findIndex(r => r.id === S.run);
  const option = r => new Option((small() ? runShort(r.id) : runName(r.id)) + (r.hours.at(-1) < r.last ? (small() ? ` (+${r.hours.at(-1)})` : ` (to hour ${r.hours.at(-1)})`) : ""), r.id, false, r.id === S.run);
  const group = (label, list) => { const g = document.createElement("optgroup"); g.label = label; g.append(...list.map(option)); return g; };
  const between = all.filter(r => !major(r.id));
  $("run").replaceChildren(...(between.length ? [group("Major runs (48 h)", all.filter(r => major(r.id))), group("Hourly runs (18 h)", between)] : all.map(option)));
  $("older").disabled = i >= rs.length-1; $("newer").disabled = i <= 0;
  loaded(); preload();
  if (small()) return; // phones use the slider instead of the hour strip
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
}
function setProduct(k) {
  S.prod = k;
  if (baseHour(k, run(), S.h) === null) {
    const h = run().hours.find(h => baseHour(k, run(), h) !== null);
    if (h !== undefined) S.h = h;
    else return change(S.model, null); // an hourly HRRR run is too short for 24 h maps: use the newest run that is not
  }
  controls(); show();
}
/* Switch model or run but keep looking at the same valid time. */
function change(model, id) {
  const want = valid(S.run, S.h), rs = M.models[model].runs, can = r => r.hours.filter(h => baseHour(S.prod, r, h) !== null);
  S.model = model;
  // no run picked: take the newest one that reaches the time on screen and can make this map
  S.run = id || (rs.find(r => can(r).some(h => Math.abs(valid(r.id, h)-want) <= 3*36e5)) || rs.find(r => can(r).length) || rs[0]).id;
  const hs = usable().length ? usable() : run().hours;
  S.h = hs.reduce((a, h) => Math.abs(valid(S.run,h)-want) < Math.abs(valid(S.run,a)-want) ? h : a);
  controls(); show();
}
function shiftRun(d) { const rs = kin(), r = rs[rs.findIndex(r => r.id === S.run)+d]; if (r) change(S.model, r.id); }
function shiftHour(d, wrap) {
  const hs = usable(); if (!hs.length) return;
  let i = hs.indexOf(S.h) + d; if (wrap) i = (i + hs.length) % hs.length;
  if (hs[i] !== undefined) { S.h = hs[i]; return show(); }
}
const bar = (scale, nums = true) => `<div class="bar">${scale.map(([v,c]) => `<div><i style="background:${c}"></i>${nums ? `<span>${String(v).replace(/^0\./, ".")}</span>` : ""}</div>`).join("")}</div>`;
const fineBar = (scale, labels) => `<div class="fine">${scale.map(([v, c]) => `<i style="background:${c}">${labels.includes(v) ? `<span>${String(v).replace(/^0/, "")}</span>` : ""}</i>`).join("")}</div>`;
function legend(P, r) {
  const key = P.name + r + small(); if (legend.key === key) return; legend.key = key;
  $("unit").textContent = P.unit(r);
  $("legend").innerHTML = P.types ? `<div class="types">${TYPES.map(([n, s], i) => `<span>${n}</span>${fineBar(s, i === 0 ? (small() ? [.1,1.5,4,10,24] : [.1,.5,1.5,2.5,4,6,10,16,24]) : i === 3 ? (small() ? [.1,1,3,6] : [.1,.5,1,2,3,4,6,10]) : [])}`).join("")}</div>`
    : P.scale === SNOWC ? fineBar(SNOWC, SNOW_LABELS)
    : P.fronts ? `<div class="bar">${ADVS.map(([v, c]) => `<div><i style="background:${c || "transparent"}"></i><span>${v < -9 ? "" : String(v).replace("0.", ".")}</span></div>`).join("")}</div><div class="keys"><span class="k fg"></span>FGEN (°C/100 km/3 h) <span class="k zero"></span>850 mb 0 °C</div>`
    : bar(P.scale.slice(P.smooth ? 1 : 0));
}
async function show() {
  if (view !== "models" || !M) return;
  const id = ++shown, P = PRODUCTS[S.prod], m = M.models[S.model], t = valid(S.run, S.h);
  $("t1").textContent = `${m.label}${run().res ? ` ${run().res}` : ""} ${runName(S.run)}${major(S.run) ? "" : " (hourly run)"}, ${P.name}`;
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
    if (!v) { say(run().last < 24 ? "Hourly HRRR runs stop at 18 hours, so they have no 24-hour maps. Pick a major run instead." : "24-hour totals start at forecast hour 24. Pick a later time."); clearMap(); legend(P, 24); return; }
    say(""); paint(v, P, v.g || m.grid); legend(P, v.hours);
    if (popup) readout(popup.getLatLng()).then(h => h && id === shown && popup?.setContent(h));
  } catch (e) {
    if (id !== shown) return;
    clearMap();
    say(e.message === "nowind" ? `${m.label} wind data is missing for this hour. Try another hour or model.` : `Could not load this map (${e.message}). Check your connection, or reload the page if it has been open a long time.`);
  }
}
function clearMap() { shown++; scene = null; layer.wx.width = 0; drawInk(); }
function stop() { clearTimeout(timer); timer = null; playIcon(false); }
function playIcon(on) {
  $("play").innerHTML = `<svg viewBox="0 0 24 24"><path class="f" d="${on ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4v16l13-8z"}"/></svg>`;
  $("play").setAttribute("aria-label", on ? "Pause" : "Play");
}
function wantAll() { if (!eager) { eager = true; preload(); } } // phones: fetch the whole run once it is being looped or scrubbed
function play() {
  if (timer) return stop();
  playIcon(true);
  if (view === "models") wantAll();
  const tick = async () => { const wait = view === "models" ? (await shiftHour(1, true), 200) : await live.tick(); if (timer) timer = setTimeout(tick, wait); };
  timer = setTimeout(tick, 50);
}
const step = d => { stop(); view === "models" ? shiftHour(d) : live.step(d); };
$("play").onclick = play; $("prev").onclick = () => step(-1); $("next").onclick = () => step(1);
/* Dragging: draw one frame at a time and always finish on the newest position. */
let busy = false;
$("slider").oninput = async e => {
  stop();
  if (view !== "models") return live.set(+e.target.value);
  wantAll(); S.h = usable()[+e.target.value];
  if (busy) return;
  busy = true;
  for (let h = null; h !== S.h;) { h = S.h; await show(); await new Promise(requestAnimationFrame); }
  busy = false;
};
$("older").onclick = () => shiftRun(1); $("newer").onclick = () => shiftRun(-1);
$("product").onchange = e => setProduct(e.target.value);
$("fold").onclick = () => { const f = document.querySelector(".legend").classList.toggle("folded"); $("fold").setAttribute("aria-expanded", !f); };
$("run").onchange = e => change(S.model, e.target.value);
$("opacity").oninput = e => { layer.wx.style.opacity = e.target.value/100; live.fade(e.target.value/100); };
addEventListener("keydown", e => {
  if (view === "webcams" || (/INPUT|SELECT/.test(e.target.tagName) && e.target.id !== "slider") || e.metaKey || e.ctrlKey || e.altKey) return;
  const f = {ArrowLeft: () => step(-1), ArrowRight: () => step(1), ...(view === "models" && {ArrowUp: () => shiftRun(-1), ArrowDown: () => shiftRun(1)}), " ": play}[e.key];
  if (f) { e.preventDefault(); e.stopPropagation(); f(); }
}, true);

const HOME = small() ? [[40.6,-75.2],[45.4,-69.6]] : [[39.6,-79.5],[47.2,-67.2]]; // phones start closer in
function stamp() { $("updated").textContent = $("updated2").textContent = `Updated ${fmt(new Date(M.updated), {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}`; }
/* An app left open on a home screen would go stale, so look for new runs when it is reopened. */
let checked = Date.now();
async function freshen() {
  if (document.hidden || Date.now()-checked < 5*6e4) return; checked = Date.now();
  if (view !== "models") return live.refresh();
  try {
    const m = await getJSON("data/manifest.json"); if (!M || m.updated === M.updated) return;
    const newest = S.run === kin()[0].id; M = m; stamp();
    if (!M.models[S.model]) S.model = Object.keys(M.models)[0];
    if (newest || !run()) change(S.model, null); else controls();
  } catch {}
}
document.addEventListener("visibilitychange", freshen); setInterval(freshen, 6e4);
async function startModels() {
  try { M = await getJSON("data/manifest.json"); } catch { return say("No model data could be loaded. Check your connection, or the Actions tab if this is a new site."); }
  const names = Object.keys(M.models); if (!names.length) { M = null; return say("No model runs are stored yet. Check the latest update in the Actions tab."); }
  const [m, r, h, p] = location.hash.slice(1).split("-");
  S.model = M.models[m] ? m : names[0]; const rs = M.models[S.model].runs;
  S.run = rs.some(x => x.id === r) ? r : rs[0].id; if (PRODUCTS[p]) S.prod = p;
  const hs = run().hours; S.h = M.models[m] && hs.includes(+h) ? +h : hs.reduce((a, x) => Math.abs(valid(S.run,x)-Date.now()) < Math.abs(valid(S.run,a)-Date.now()) ? x : a);
  stamp(); controls(); show();
}

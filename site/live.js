"use strict";
/* Radar and satellite loops, and switching between the three views. */
const VIEWS = {models: "Models", radar: "Radar", satellite: "Satellite", webcams: "Webcams"};
const SITES = [["USCOMP","Northeast (all sites)",43,-73.4],["BOX","Boston, MA",41.956,-71.137],["GYX","Portland, ME",43.891,-70.256],["CBW","Houlton, ME",46.039,-67.806],["CXX","Burlington, VT",44.511,-73.166],["ENX","Albany, NY",42.586,-74.064],["TYX","Fort Drum, NY",43.756,-75.68],["BGM","Binghamton, NY",42.2,-75.985],["BUF","Buffalo, NY",42.949,-78.737],["OKX","New York City, NY",40.866,-72.864],["DIX","Philadelphia, PA",39.947,-74.411],["CCX","State College, PA",40.923,-78.004],["PBZ","Pittsburgh, PA",40.532,-80.218],["DOX","Dover, DE",38.826,-75.44],["LWX","Washington, DC",38.976,-77.478]];
const IEM = "https://mesonet.agron.iastate.edu", STAR = "https://cdn.star.nesdis.noaa.gov/GOES19/";
const SATS = {color: ["Color", "ABI/SECTOR/ne/GEOCOLOR/", "ABI-ne-GEOCOLOR"], lightning: ["Color + lightning", "GLM/SECTOR/ne/EXTENT3/", "GLM-ne-EXTENT3"]};
const DBZ = [[5,"#04e9e7"],[10,"#019ff4"],[15,"#0300f4"],[20,"#02fd02"],[25,"#01c501"],[30,"#008e00"],[35,"#fdf802"],[40,"#e5bc00"],[45,"#fd9500"],[50,"#fd0000"],[55,"#d40000"],[60,"#bc0000"],[65,"#f800fd"],[70,"#9854c6"]];
const two = n => String(n).padStart(2, "0"), utc = t => { const d = new Date(t); return [d.getUTCFullYear(), two(d.getUTCMonth()+1), two(d.getUTCDate()), two(d.getUTCHours()), two(d.getUTCMinutes())]; };
const recall = (k, ok, or) => { try { const v = localStorage.getItem(k); return ok(v) ? v : or; } catch { return or; } }, keep = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

/* Satellite pictures are plain photos without map coordinates, so they get their own pan-and-zoom viewer. */
const satMap = L.map("sat", {crs: L.CRS.Simple, zoomControl: false, attributionControl: false, zoomSnap: .1, minZoom: -4, maxZoom: 3, maxBoundsViscosity: .8}).setView([500, 500], 0);
L.control.zoom({position: "topright"}).addTo(satMap);
const BOX = [[0,0],[1000,1000]], satCv = document.createElement("canvas"); L.svgOverlay(satCv, BOX).addTo(satMap); satMap.setMaxBounds(L.latLngBounds(BOX).pad(.1));

const live = {
  frames: [], i: 0, shown: null, job: 0, filling: 0, alpha: .82,
  site: recall("site", v => SITES.some(s => s[0] === v), "USCOMP"), sat: recall("satKind", v => SATS[v], "color"), span: +recall("span", v => [1,3,6].includes(+v), 1),
  max: () => small() ? 14 : 24,

  /* ----- lists of available times ----- */
  async times() {
    const now = Date.now(), from = now - this.span*36e5;
    if (view === "radar") {
      const iso = t => { const u = utc(t); return `${u[0]}-${u[1]}-${u[2]}T${u[3]}:${u[4]}Z`; }, prod = this.site === "USCOMP" ? "N0Q" : "N0B";
      const j = await persist(`${IEM}/json/radar.py?operation=list&product=${prod}&radar=${this.site}&start=${iso(from)}&end=${iso(now)}`);
      if (!j) { // time list unavailable: the mosaic is made every 5 minutes, and each site has a "latest" picture
        if (this.site !== "USCOMP") return [LATEST];
        const end = Math.floor((now-6e5)/3e5)*3e5; return thin(Array.from({length: this.span*12}, (_, k) => end-k*3e5).reverse(), this.max());
      }
      const list = (Array.isArray(j.scans) ? j.scans : Object.values(j).find(Array.isArray) || []).map(x => Date.parse(x.ts)).filter(Boolean);
      return thin(list, this.max());
    }
    // Satellite: a picture every 5 minutes, at minutes ending in 1 and 6. Find the newest one that exists.
    let t = Math.floor((now - 6e4)/3e5)*3e5 + 6e4;
    for (let n = 0; ; n++, t -= 3e5) { if (await picture(satURL(t, small() ? 600 : 1200))) break; if (n > 14) return []; }
    const every = {1: 5, 3: small() ? 15 : 10, 6: small() ? 30 : 15}[this.span]*6e4, out = [];
    for (let k = t; k >= t - this.span*36e5; k -= every) out.unshift(k);
    return out;
  },
  async open(keepPlace) {
    const id = ++this.job, atEnd = !keepPlace || this.i >= this.frames.length-1, was = this.frames[this.i]?.t, old = new Map(keepPlace ? this.frames.map(f => [f.t, f]) : []);
    if (!keepPlace) { this.drop(); say("Loading…"); }
    let list; try { list = await this.times(); } catch (e) { list = null; }
    if (id !== this.job) return;
    if (!list?.length) {
      if (keepPlace) return;
      return say(view === "radar" ? (list ? `${this.name()} has no recent radar scans. It may be down for maintenance. Try a nearby site.` : "Radar is not loading right now. Try again in a minute.") : "NOAA's satellite pictures are not loading right now. Try again in a few minutes.");
    }
    say("");
    this.frames = list.map(t => old.get(t) || {t, ready: false}); for (const f of old.values()) if (!list.includes(f.t)) f.layer?.remove();
    this.set(atEnd ? list.length-1 : Math.max(0, list.findIndex(t => t >= was)));
    this.fill();
  },
  refresh() { if ((view === "radar" || view === "satellite") && !timer) this.open(true); },
  drop() { this.filling++; for (const f of this.frames) f.layer?.remove(); this.crisp?.remove(); this.crisp = null; clearTimeout(this.hi); this.frames = []; this.i = 0; this.shown = null; this.bar(); },
  name() { return SITES.find(s => s[0] === this.site)[1] + (this.site === "USCOMP" ? "" : ` (K${this.site})`); },

  /* ----- loading ----- */
  load(f) {
    return f.wait ||= new Promise(done => {
      const end = ok => { f.ready = ok; f.bad = !ok; if (!ok) f.wait = null; this.bar(); done(ok); };
      if (view === "satellite") return picture(satURL(f.t, small() ? 600 : 1200)).then(img => { f.img = img; end(!!img); });
      const b = this.reach(), url = radarURL(f.t, b, small() ? 1100 : 1600);
      sure(url).then(img => { if (img && view === "radar" && this.frames.includes(f)) f.layer = L.imageOverlay(img, latLngs(b), {pane: "wx", opacity: 0}).addTo(map); end(!!f.layer); });
    });
  },
  /* Area of a loop picture, in web-map meters: 350 km around one radar, or the whole Northeast. */
  reach() {
    const m = ([y, x]) => { const p = L.CRS.EPSG3857.project(L.latLng(y, x)); return [p.x, p.y]; };
    if (this.site === "USCOMP") return [...m([38, -83]), ...m([48, -66])];
    const s = SITES.find(s => s[0] === this.site), [x, y] = m([s[2], s[3]]), d = 35e4/Math.cos(s[2]*Math.PI/180); return [x-d, y-d, x+d, y+d];
  },
  /* Fetch the other frames in the background, newest first, a few at a time. */
  async fill() {
    const id = ++this.filling;
    for (let pass = 0; pass < 4 && id === this.filling; pass++) { // frames that failed get another chance
      const todo = [...this.frames].reverse().filter(f => !f.ready); if (!todo.length) return;
      if (pass) await new Promise(ok => setTimeout(ok, 3000*pass));
      await Promise.all(Array.from({length: 3}, async () => { while (todo.length && id === this.filling) await this.load(todo.shift()); }));
    }
  },
  bar() {
    if (view === "models") return;
    const n = this.frames.length; $("slider").max = Math.max(0, n-1); $("slider").disabled = n < 2; $("slider").value = this.i;
    $("slider").style.setProperty("--got", (n ? this.frames.filter(f => f.ready).length/n*100 : 0) + "%");
  },

  /* ----- showing ----- */
  async set(i) {
    this.i = Math.max(0, Math.min(this.frames.length-1, i)); const f = this.frames[this.i]; if (!f) return;
    $("slider").value = this.i; this.label(f);
    if (!f.ready && !await this.load(f)) return; // keep the previous picture up if this one is missing
    if (this.frames[this.i] !== f) return;
    if (view === "radar") { if (this.shown !== f) this.dull(); for (const o of this.frames) o.layer?.setOpacity(o === f && !this.crisp ? this.alpha : 0); }
    else this.draw(f.img);
    clearTimeout(this.hi); this.hi = setTimeout(() => this.sharpen(f), 600); this.shown = f; this.bar();
  },
  draw(img) { if (satCv.width !== img.naturalWidth) satCv.width = satCv.height = img.naturalWidth; satCv.getContext("2d").drawImage(img, 0, 0); },
  async sharpen(f) { // once paused, swap in full resolution for the frame on screen
    if (timer || this.frames[this.i] !== f) return;
    if (view === "radar") {
      // only worth it when zoomed in past the detail of the loop picture
      const b = this.reach(), z = map.getZoom(), perPixel = 40075016.7/256/2**z, q = Math.min(devicePixelRatio || 1, 2);
      if ((b[2]-b[0])/(small() ? 1100 : 1600) < perPixel/q*1.3) return this.dull(f);
      const v = map.getBounds().pad(.1), P = p => L.CRS.EPSG3857.project(p), sw = P(v.getSouthWest()), ne = P(v.getNorthEast()), box = [sw.x, sw.y, ne.x, ne.y], img = await sure(radarURL(f.t, box, Math.min(2000, Math.round((ne.x-sw.x)/perPixel*q))));
      if (!img || timer || view !== "radar" || this.frames[this.i] !== f) return;
      const old = this.crisp; this.crisp = L.imageOverlay(img, latLngs(box), {pane: "wx", opacity: this.alpha}).addTo(map); old?.remove(); f.layer?.setOpacity(0); return;
    }
    if (view !== "satellite") return;
    const img = await picture(satURL(f.t, small() ? 1200 : 2400)); if (img && !timer && this.frames[this.i] === f) this.draw(img);
  },
  dull(f) { this.crisp?.remove(); this.crisp = null; f?.layer?.setOpacity(this.alpha); },
  label(f) {
    if (f.t === LATEST) { $("t1").textContent = `${this.name()} radar`; $("t2").textContent = "Latest scan. The loop is unavailable right now."; $("when").textContent = "Latest"; return; }
    const old = Math.round((Date.now()-f.t)/6e4), ago = old < 60 ? `${old} min ago` : `${Math.floor(old/60)} h ${old%60} min ago`;
    $("t1").textContent = view === "radar" ? `${this.name()} radar` : `GOES-19 ${SATS[this.sat][0].toLowerCase()}`;
    $("t2").textContent = `${fmt(f.t, {weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short"})} (${ago})`;
    $("when").textContent = fmt(f.t, {hour: "numeric", minute: "2-digit"}); $("slider").setAttribute("aria-valuetext", $("t2").textContent);
  },
  fade(a) { this.alpha = a; if (view === "radar") (this.crisp || this.shown?.layer)?.setOpacity(a); },
  step(d) { this.set(this.i+d); },
  async tick() { // next frame that has loaded; pause on the newest
    const n = this.frames.length; if (n < 2) return 300;
    for (let k = 1; k <= n; k++) { const i = (this.i+k)%n; if (this.frames[i].ready) { await this.set(i); return i === n-1 ? 1100 : 160; } }
    return 300;
  },
};
const LATEST = -1;
/* The radar list service is sometimes slow or busy: allow each try 7 seconds, and try three times. */
async function persist(url) {
  for (let n = 0; n < 3; n++) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 7000);
    try { const r = await fetch(url, {signal: stop.signal}); if (r.ok) return await r.json(); } catch {} finally { clearTimeout(t); }
    await new Promise(ok => setTimeout(ok, 700*(n+1)));
  }
  return null;
}
const latLngs = ([x0, y0, x1, y1]) => [L.CRS.EPSG3857.unproject(L.point(x0, y0)), L.CRS.EPSG3857.unproject(L.point(x1, y1))];
/* One complete radar picture from Iowa Environmental Mesonet (https://mesonet.agron.iastate.edu/ogc/). */
function radarURL(t, b, w) {
  const u = t === LATEST ? null : utc(t), size = `&srs=EPSG:3857&bbox=${b.map(x => x.toFixed(1)).join(",")}&width=${w}&height=${Math.round(w*(b[3]-b[1])/(b[2]-b[0]))}`, ask = "service=WMS&version=1.1.1&request=GetMap&format=image/png&transparent=true&styles=" + size;
  if (live.site === "USCOMP") return `${IEM}/cgi-bin/wms/nexrad/n0q-t.cgi?${ask}&layers=nexrad-n0q-wmst&time=${u[0]}-${u[1]}-${u[2]}T${u[3]}:${u[4]}:00Z`;
  return `${IEM}/cgi-bin/wms/nexrad/ridge.cgi?${ask}&sector=${live.site}&prod=N0B` + (u ? `&layers=single-archive&year=${u[0]}&month=${u[1]}&day=${u[2]}&time=${u[3]}${u[4]}` : "&layers=single");
}
/* Load a picture, giving up on a stuck try after 20 seconds and trying up to three times. Recent ones are remembered. */
const stash = new Map();
async function sure(url) {
  if (stash.has(url)) return stash.get(url);
  for (let n = 0; n < 3; n++) {
    const img = await Promise.race([picture(url), new Promise(ok => setTimeout(ok, 2e4, null))]);
    if (img) { stash.set(url, img); if (stash.size > 60) stash.delete(stash.keys().next().value); return img; }
    await new Promise(ok => setTimeout(ok, 600*(n+1)));
  }
  return null;
}
const satURL = (t, px) => { const d = new Date(t), day = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0))/864e5), [, dir, tag] = SATS[live.sat];
  return `${STAR}${dir}${d.getUTCFullYear()}${String(day).padStart(3,"0")}${two(d.getUTCHours())}${two(d.getUTCMinutes())}_GOES19-${tag}-${px}x${px}.jpg`; };
const picture = src => new Promise(ok => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = () => ok(null); i.src = src; });
const thin = (a, n) => a.length <= n ? a : Array.from({length: n}, (_, i) => a[Math.round(i*(a.length-1)/(n-1))]);

/* The loop pictures stay put when the map moves; only the close-up needs replacing. */
map.on("moveend", () => { if (view !== "radar" || !live.shown) return; clearTimeout(live.hi); live.hi = setTimeout(() => live.sharpen(live.frames[live.i]), 500); });

/* Tap a radar dot to switch to that site. */
const dots = L.layerGroup(SITES.slice(1).map(([id, name, y, x]) => L.marker([y, x], {title: name, alt: `${name} radar`, icon: L.divIcon({className: "dot", html: `<b></b><span>${id}</span>`, iconSize: [40, 34]})}).on("click", () => pickSite(id))));
function pickSite(id) { live.site = id; keep("site", id); aim(); bars(); live.open(); }
function aim() { const s = SITES.find(s => s[0] === live.site); live.site === "USCOMP" ? map.fitBounds(HOME, {animate: false}) : map.setView([s[2], s[3]], small() ? 7 : 7.75, {animate: false}); }

function bars() {
  for (const n of document.querySelectorAll(".views")) buttons(n, Object.entries(VIEWS), view, setView);
  $("site").replaceChildren(...SITES.map(([id, n]) => new Option(id === "USCOMP" ? n : `${n} (K${id})`, id, false, id === live.site)));
  buttons($("satkind"), Object.entries(SATS).map(([k, [n]]) => [k, n]), live.sat, k => { live.sat = k; keep("satKind", k); bars(); live.open(); });
  buttons($("span"), [1,3,6].map(h => [h, `${h} h`, `Loop the past ${h} hours`]), live.span, h => { live.span = h; keep("span", h); bars(); live.open(); });
  dots.eachLayer(d => d.getElement()?.classList.toggle("on", d.options.alt.startsWith(SITES.find(s => s[0] === live.site)[1])));
  history.replaceState(null, "", view === "radar" ? `#radar-${live.site}` : view === "satellite" ? `#satellite-${live.sat}` : view === "webcams" ? `#webcams-${cams.pick}` : location.hash);
  if (view === "models" || view === "webcams") return;
  legend.key = ""; $("unit").textContent = view === "radar" ? "Reflectivity (dBZ), approximate" : live.sat === "lightning" ? "Colored patches are lightning" : "";
  $("legend").innerHTML = view === "radar" ? fineBar(DBZ, small() ? [5,20,35,50,65] : DBZ.map(d => d[0]).filter((_, i) => i % 2 === 0)) : "";
}
function setView(v, first) {
  if (v === view && !first) return;
  stop(); live.job++; live.drop(); loading++; view = v; document.body.dataset.view = v; map.closePopup(); say("");
  if (v !== "models") clearMap();
  if (v !== "webcams") cams.close();
  v === "radar" ? dots.addTo(map) : dots.remove();
  bars(); map.invalidateSize({animate: false}); satMap.invalidateSize({animate: false});
  if (v === "models") { if (!M) return startModels(); controls(); return show(); }
  if (v === "webcams") return cams.open();
  if (v === "radar") aim();
  if (v === "satellite") { const s = satMap.getSize(); satMap.fitBounds(BOX, {animate: false}); if (small() && s.y > s.x) satMap.setView([500, 500], Math.log2(Math.min(s.y, s.x*1.25)/1000), {animate: false}); }
  live.open();
}
$("site").onchange = e => pickSite(e.target.value);

/* ---------- start ---------- */
playIcon(false); map.fitBounds(HOME, small() ? {} : {paddingTopLeft: [182, 0]}); // keep the view clear of the side list
drawBase().catch(e => console.error("basemap", e));
if (innerHeight < 480) $("fold").click(); // sideways phone: start with the legend tucked away
{ const [v, k] = location.hash.slice(1).split("-"); if (v === "radar" && SITES.some(s => s[0] === k)) live.site = k; if (v === "satellite" && SATS[k]) live.sat = k; if (v === "webcams" && CAMS[k]) cams.pick = k; setView(VIEWS[v] ? v : "models", true); }
if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "127.0.0.1") navigator.serviceWorker?.register("sw.js").catch(() => {});

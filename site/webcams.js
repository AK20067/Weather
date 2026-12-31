"use strict";
/* Webcams tab. Links below are a starting point; data/webcams.json, refreshed by scripts/webcams.py, overrides them. */
const CAMS = {
  bretton: {name: "Bretton Woods", about: "Mount Washington, the Cog Railway and the hotel, from Bretton Woods ski area", page: "view-from-bretton-woods", yt: "lszYWqVLg9w"},
  bwmountain: {name: "BW mountain", about: "Bretton Woods ski area camera", url: "https://share.earthcam.net/public/tJ90CoLmq7TzrY396Yd88OU2Ku2wsJIhhIYM-honxgs/bretton_woods"},
  bwbase: {name: "BW base lodge", about: "Bretton Woods base lodge", url: "https://share.earthcam.net/public/tJ90CoLmq7TzrY396Yd88MlGBqOqJTN_pjTjufj7dk4/base_lodge"},
  deck: {name: "Observation deck", about: "Summit of Mount Washington, looking east", page: "observation-deck-weather-camera", yt: "XLP41GH-amE"},
  tower: {name: "Summit tower", about: "From the top of the Observatory tower", page: "tower-weather-camera", yt: "qFuFV3qrVho"},
  cogup: {name: "Cog (up)", about: "Waumbek Station, looking up the tracks toward the summit", page: "cog-waumbek-station-upthetracks", yt: "1jiuJY7McAU"},
  cogdown: {name: "Cog (down)", about: "Waumbek Station, looking down the tracks", page: "waumbek-station-cam", yt: "V1933u4lyQY"},
  cannon: {name: "Cannon", about: "Near the summit of Cannon Mountain, Franconia Notch", page: "cannon-mountain-weather-cam", yt: "NNF7tXuJUSs"},
  cranmore: {name: "Cranmore", about: "North Conway from the top of Cranmore Mountain", page: "cranmore-mountain-mesiter-cam", yt: "TMwZInXDfvI"},
};
const MWO = "https://mountwashington.org/weather-cams/", BW = "https://www.brettonwoods.com/live-cam-forecast/";
const cams = {
  pick: "all", timer: null,
  async open() {
    this.show();
    try { // newer links, if the updater has found any
      const j = await getJSON("data/webcams.json"); let changed = false;
      for (const [k, v] of Object.entries(j.cams)) if (CAMS[k] && v.yt && v.yt !== CAMS[k].yt) { CAMS[k].yt = v.yt; changed = true; }
      if (changed && view === "webcams") this.show();
    } catch {}
  },
  close() { clearInterval(this.timer); $("camview").replaceChildren(); }, // removing the players stops the video
  choose(k) { this.pick = k; history.replaceState(null, "", `#webcams-${k}`); this.show(); },
  show() {
    this.close();
    const list = [["all", "All cameras"], ...Object.entries(CAMS).map(([k, c]) => [k, c.name])];
    buttons($("cams"), list, this.pick, k => this.choose(k));
    $("cam").replaceChildren(...list.map(([k, n]) => new Option(n, k, false, k === this.pick)));
    this.pick === "all" ? this.grid() : this.single(CAMS[this.pick]);
  },
  still: c => `https://i.ytimg.com/vi/${c.yt}/hqdefault_live.jpg?t=${Math.floor(Date.now()/6e4)}`,
  /* Several live videos at once would swamp a phone, so the overview uses still pictures that refresh every minute. */
  grid() {
    const g = document.createElement("div"); g.className = "camgrid";
    for (const [k, c] of Object.entries(CAMS)) {
      const b = document.createElement("button"), i = document.createElement(c.yt ? "img" : "span"), n = document.createElement("b"), a = document.createElement("small");
      if (c.yt) { i.alt = ""; i.onerror = () => i.classList.add("none"); i.onload = () => i.classList.remove("none"); i.src = this.still(c); i._c = c; }
      else { i.className = "nostill"; i.textContent = "Live video"; } // EarthCam gives no still picture to show here
      n.textContent = c.name; a.textContent = c.about; b.append(i, n, a); b.onclick = () => this.choose(k); g.append(b);
    }
    $("camview").append(g, this.thanks());
    this.timer = setInterval(() => { if (!document.hidden) for (const i of g.querySelectorAll("img")) i.src = this.still(i._c); }, 6e4);
  },
  single(c) {
    const bar = document.createElement("div"), txt = document.createElement("p"), n = document.createElement("b"), box = document.createElement("div"), f = document.createElement("iframe");
    bar.className = "cambar"; box.className = "cambox";
    n.textContent = c.name; txt.append(n, " " + c.about); bar.append(txt);
    f.title = `${c.name} live camera`; f.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media"; f.allowFullscreen = true; f.referrerPolicy = "strict-origin-when-cross-origin"; // YouTube refuses to play without a referrer
    f.src = c.url || `https://www.youtube.com/embed/${c.yt}?autoplay=1&mute=1&playsinline=1&rel=0`;
    box.append(f); $("camview").append(bar, box, this.thanks(c));
  },
  thanks(c) {
    const p = document.createElement("p"); p.className = "camnote";
    const link = (t, u) => { const a = document.createElement("a"); a.textContent = t; a.href = u; a.target = "_blank"; a.rel = "noopener"; return a; };
    if (c?.url) p.append("Not loading? ", link("Open this stream in a new tab", c.url), " or ", link("see it on the Bretton Woods site", BW), ". Camera by Bretton Woods and EarthCam.");
    else p.append("Not loading? ", link(c ? "Open this camera on the Observatory\u2019s site" : "See the cameras on the Observatory\u2019s site", c ? `${MWO}${c.page}/` : "https://mountwashington.org/webcams/"), c ? ". Camera by the nonprofit Mount Washington Observatory. " : ". BW cameras are from Bretton Woods; the rest are run by the nonprofit Mount Washington Observatory. ", link("Donate to the Observatory", "https://mountwashington.org/donate/"));
    return p;
  },
};
$("cam").onchange = e => cams.choose(e.target.value);

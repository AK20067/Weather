"""Download new model runs and write compact grids for the web page.

For each forecast hour this stores two files:
  HHH.bin  sea level pressure, 2 m temperature, run-total precip, run-total snow
           liquid, freezing rain/sleet flag
  HHH.wnd  10 m wind, and at 850 mb: wind, temperature, temperature advection and
           frontogenesis (coarser grid; loaded by the page only when needed) The page derives every
product from those, e.g. 24 h snow = (total now - total 24 h ago) x 10.

Usage: python scripts/update.py [--models gfs,hrrr] [--max-hour 24] [--runs 2]
"""
import argparse, gzip, json, os, re, shutil, struct, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

import contourpy
import eccodes as ec
import numpy as np
import requests
from pyproj import Proj
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, minimum_filter
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from webcams import update_webcams
from models import MAX_MB, MODELS, REGION

DATA = Path(__file__).resolve().parent.parent / "site" / "data"
# name: (scale, offset); stored = round((value - offset) / scale) as int16
PACK = {"msl": (0.2, 1000.0), "t2m": (0.2, 0.0), "pcp": (0.04, 0.0), "snw": (0.04, 0.0), "ice": (1, 0)}
# ice: precip type flag at this hour: 0 none, 1 freezing rain, 2 sleet
WIND = {"u10": (0.1, 0.0), "v10": (0.1, 0.0), "u85": (0.5, 0.0), "v85": (0.5, 0.0),
        "t85": (0.2, 0.0), "adv": (0.02, 0.0), "fgn": (0.1, 0.0)}
FORMAT = "3"  # change when the file layout changes; stored runs are then downloaded again
NODATA = -32768

http = requests.Session()
http.mount("https://", HTTPAdapter(pool_maxsize=32, max_retries=Retry(
    total=1, backoff_factor=1, status_forcelist=(429, 500, 502, 503, 504))))


class NotReady(Exception):
    """The file is not on the server (yet)."""


# ---------- finding and downloading single fields ----------

resting = {}  # server -> time until which it is skipped after an error


def bases_for(name):
    """Servers to try, in order. Ones that just failed go last."""
    local = os.environ.get("WX_TEST_BASE")
    bases = [f"{b}/{name}" for b in local.split(",")] if local else MODELS[name]["bases"]
    return sorted(bases, key=lambda b: resting.get(b, 0) > time.time())


def rest(base, why):
    if resting.get(base, 0) < time.time():
        print(f"    {base.split('/')[2]} is busy or unreachable ({why}), using another server for 2 minutes")
    resting[base] = time.time() + 120


def download(name, path, ok, headers=None, timeout=120):
    """Get a file (or part of one) from whichever server works. NotReady if none has it."""
    for attempt in range(7):
        trouble, absent = None, False
        for base in bases_for(name):
            try:
                r = http.get(f"{base}/{path}", headers=headers, timeout=timeout)
            except requests.RequestException as e:
                trouble = type(e).__name__
                rest(base, trouble)
                continue
            if r.status_code == ok:
                return r
            if r.status_code in (403, 404):
                absent = True
                continue
            trouble = f"HTTP {r.status_code}"
            rest(base, trouble)
        # one server saying "no such file" is enough after a second look at the busy ones
        if not trouble or (absent and attempt >= 1):
            raise NotReady
        time.sleep(float(os.environ.get("WX_TEST_WAIT", min(20, 4 * (attempt + 1)))))
    raise RuntimeError(f"no server could deliver {path} ({trouble})")


def get_index(name, run, h, path="path"):
    """Return (path of the grib file, [record, ...])."""
    m = MODELS[name]
    p = m[path](run, h)
    js = m["index"] == "json"
    r = download(name, p[: -len("grib2")] + "index" if js else p + ".idx", 200, timeout=30)
    return p, (parse_json_index if js else parse_idx)(r.text)


def parse_json_index(text):
    out = []
    for line in filter(None, text.splitlines()):
        j = json.loads(line)
        if j.get("levtype") == "sfc" or (j.get("levtype") == "pl" and str(j.get("levelist")) == "850"):
            out.append(dict(var=j["param"], start=j["_offset"], end=j["_offset"] + j["_length"] - 1,
                            level="850 mb" if j["levtype"] == "pl" else "", span=None))
    return out


def parse_span(s):
    """'0-6 hour acc fcst' -> (0, 6); '0-1 day acc' -> (0, 24); '6 hour fcst' -> None"""
    m = re.match(r"(\d+)-(\d+) (hour|day) (acc|ave)", s)
    if not m:
        return None
    k = 24 if m[3] == "day" else 1
    return int(m[1]) * k, int(m[2]) * k, m[4]


def parse_idx(text):
    rows = [l.split(":") for l in text.splitlines() if l.count(":") >= 5]
    off = [int(r[1]) for r in rows]
    out = []
    for i, r in enumerate(rows):
        end = next((o - 1 for o in off[i + 1:] if o > off[i]), "")
        out.append(dict(var=r[3], level=r[4], start=off[i], end=end, span=parse_span(r[5]), text=r[5]))
    return out


def pick(recs, var, level=None, span="any"):
    for r in recs:
        if r["var"] == var and (level is None or r["level"] == level) and (span == "any" or r["span"] == span):
            return r
    return None


def need(rec, what):
    if rec is None:
        raise RuntimeError(f"field not found in index: {what}")
    return rec


def choose(name, recs, h):
    """Map our field names to index records for forecast hour h."""
    m = MODELS[name]
    if m["index"] == "json":
        want = {"msl": need(pick(recs, m["msl"]), "msl"), "t2m": need(pick(recs, "2t"), "2t")}
        if h:
            want["pcp"] = need(pick(recs, "tp"), "tp")
            want["snw"] = need(pick(recs, m["snow_name"]), m["snow_name"])
            want["ptype"] = pick(recs, "ptype")
        return want
    want = {"msl": need(pick(recs, m["msl"], "mean sea level"), m["msl"]),
            "t2m": need(pick(recs, "TMP", "2 m above ground"), "2 m TMP")}
    if h:
        total = (0, h, "acc")
        want["pcp"] = need(pick(recs, "APCP", "surface", total), f"APCP 0-{h} h")
        if m["snow"] == "total":
            want["snw"] = need(pick(recs, m["snow_name"], "surface", total), f"{m['snow_name']} 0-{h} h")
        want["frzr"] = pick(recs, "CFRZR", "surface", None)
        want["sleet"] = pick(recs, "CICEP", "surface", None)
    if m["snow"] == "csnow":
        want["csnow"] = pick(recs, "CSNOW", "surface", None)
        if want["csnow"] is None:
            if h:
                raise RuntimeError("field not found in index: CSNOW")
            del want["csnow"]
    return want


def fetch_field(name, path, rec):
    # the mirrors hold identical files, so byte positions work on any of them
    return download(name, path, 206, {"Range": f"bytes={rec['start']}-{rec['end']}"}).content


# ---------- decoding and regridding ----------

class Grid:
    """Output grid: regular in Web Mercator, so it lines up with the web map."""

    def __init__(self, dx):
        w, e, s, n = REGION
        merc = lambda lat: np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))
        self.nx = int(round((e - w) / dx)) + 1
        self.ny = int(round((merc(n) - merc(s)) / np.radians(dx))) + 1
        self.lon = np.linspace(w, e, self.nx)
        self.y = np.linspace(merc(n), merc(s), self.ny)  # north to south
        self.lat = np.degrees(2 * np.arctan(np.exp(self.y)) - np.pi / 2)
        self.dx = dx
        self._ij = {}

    def meta(self):
        return dict(nx=self.nx, ny=self.ny, bounds=REGION)

    def indices(self, g):
        """Fractional (row, col) in the source grid for each output point."""
        key = json.dumps(g, sort_keys=True)
        if key not in self._ij:
            lon, lat = np.meshgrid(self.lon, self.lat)
            if g["type"] == "regular_ll":
                i = ((lon - g["lon1"]) % 360) / g["di"]
                j = (lat - g["lat1"]) / g["dj"]
            else:
                p = Proj(proj="lcc", lat_1=g["l1"], lat_2=g["l2"], lat_0=g["lad"], lon_0=g["lov"], R=g["R"])
                x0, y0 = p(g["lon1"], g["lat1"])
                x, y = p(lon, lat)
                i, j = (x - x0) / g["di"], (y - y0) / g["dj"]
            if i.min() < 0 or j.min() < 0 or i.max() > g["nx"] - 1 or j.max() > g["ny"] - 1:
                raise RuntimeError(f"map area falls outside the model grid: {g}")
            self._ij[key] = np.array([j, i])
        return self._ij[key]


def decode(buf):
    """GRIB message -> (2D array, grid description, units)"""
    gid = ec.codes_new_from_message(buf)
    try:
        G = lambda k: ec.codes_get(gid, k)
        nx, ny, kind = G("Ni") if G("gridType") == "regular_ll" else G("Nx"), None, G("gridType")
        ny = G("Nj") if kind == "regular_ll" else G("Ny")
        sy = 1 if G("jScansPositively") else -1
        g = dict(type=kind, nx=nx, ny=ny, lat1=G("latitudeOfFirstGridPointInDegrees"),
                 lon1=G("longitudeOfFirstGridPointInDegrees"))
        if kind == "regular_ll":
            g |= dict(di=G("iDirectionIncrementInDegrees"), dj=sy * G("jDirectionIncrementInDegrees"))
        elif kind == "lambert":
            g |= dict(di=G("DxInMetres"), dj=sy * G("DyInMetres"), l1=G("Latin1InDegrees"),
                      l2=G("Latin2InDegrees"), lad=G("LaDInDegrees"), lov=G("LoVInDegrees"))
            try:
                g["R"] = float(G("radius"))
            except ec.CodesInternalError:
                g["R"] = 6371229.0
        else:
            raise RuntimeError(f"unsupported grid type {kind}")
        ec.codes_set(gid, "missingValue", 9.999e20)
        v = ec.codes_get_values(gid).reshape(ny, nx)
        return np.where(v > 9e20, np.nan, v), g, G("units")
    finally:
        ec.codes_release(gid)


def to_grid(buf, grid, convert=None):
    v, g, units = decode(buf)
    if convert:
        v = convert(v)
    ij = grid.indices(g)
    # crop first: 3 km fields cover the whole US
    lo = np.floor(ij.min(axis=(1, 2))).astype(int)
    hi = np.ceil(ij.max(axis=(1, 2))).astype(int) + 1
    sub = v[lo[0]:hi[0], lo[1]:hi[1]]
    out = map_coordinates(sub, ij - lo[:, None, None], order=1, mode="nearest")
    return out, units


def to_earth(u, v, buf, grid):
    """HRRR/RRFS winds point along the model grid, which is tilted from true north in the
    Northeast by about 15 degrees. Turn them to true east/north when the file says so."""
    gid = ec.codes_new_from_message(buf)
    try:
        if ec.codes_get(gid, "gridType") != "lambert" or not ec.codes_get(gid, "uvRelativeToGrid"):
            return u, v
        cone, lov = np.sin(np.radians(ec.codes_get(gid, "Latin1InDegrees"))), ec.codes_get(gid, "LoVInDegrees")
    finally:
        ec.codes_release(gid)
    a = np.radians(cone * ((grid.lon[None, :] - lov + 180) % 360 - 180))
    return np.cos(a) * u + np.sin(a) * v, -np.sin(a) * u + np.cos(a) * v


def front_fields(w, grid):
    """850 mb temperature advection (deg C per hour) and Petterssen frontogenesis
    (deg C per 100 km per 3 h). All models are smoothed to the same ~25 km scale first,
    otherwise the 3 km models show mostly noise."""
    sm = lambda f: gaussian_filter(np.nan_to_num(f), 0.25 / grid.dx, mode="nearest")
    t, u, v = sm(w["t85"]), sm(w["u85"]), sm(w["v85"])
    R = 6371229.0
    y, lon, cos = R * np.radians(grid.lat), np.radians(grid.lon), np.cos(np.radians(grid.lat))[:, None]
    ddx = lambda f: np.gradient(f, lon, axis=1) / (R * cos)
    ddy = lambda f: np.gradient(f, y, axis=0)
    adv = -(u * ddx(t) + v * ddy(t)) * 3600
    th = (t + 273.15) * (1000 / 850) ** 0.2857
    tx, ty = ddx(th), ddy(th)
    mag = np.maximum(np.hypot(tx, ty), 1e-9)
    f = -(tx * (ddx(u) * tx + ddx(v) * ty) + ty * (ddy(u) * tx + ddy(v) * ty)) / mag
    return dict(t85=t, u85=u, v85=v, adv=adv, fgn=f * 1e5 * 10800)


def contour(f, grid, levels):
    cg, out = contourpy.contour_generator(grid.lon, grid.lat, f), []
    for lev in levels:
        for ln in cg.lines(lev):
            if len(ln) > 7:
                pts = np.vstack([ln[:-1:2], ln[-1:]])
                out.append([lev, np.round(pts, 2).ravel().tolist()])
    return out


def to_mm(v, units, name):
    """ECMWF accumulations are in metres of water. NCEP's are kg/m2 (= mm), per its
    published inventories; ecCodes may not know NCEP's local fields, so don't ask it."""
    if MODELS[name]["index"] == "files" and units == "m":
        v = v * 1000.0
    if MODELS[name]["index"] == "json":
        if units == "m" or units.startswith("m of water"):
            v = v * 1000.0
        elif not units.startswith("kg m"):
            raise RuntimeError(f"unexpected precipitation units: {units!r}")
    return np.maximum(v, 0)


# ---------- pressure lines, highs and lows ----------

def pressure_shapes(msl, grid):
    step = max(1, round(0.125 / grid.dx))
    s = gaussian_filter(msl, 0.18 / grid.dx, mode="nearest")[::step, ::step]
    lon, lat = grid.lon[::step], grid.lat[::step]
    cg = contourpy.contour_generator(lon, lat, s)
    lines = []
    for lev in range(int(np.ceil(np.nanmin(s) / 2) * 2), int(np.nanmax(s)) + 1, 2):
        for ln in cg.lines(lev):
            if len(ln) > 7:
                pts = np.vstack([ln[:-1: 2 if len(ln) > 30 else 1], ln[-1:]])
                lines.append([lev, np.round(pts, 2).ravel().tolist()])
    centers, n = [], int(4.0 / (lon[1] - lon[0])) | 1
    for kind, f in (("L", minimum_filter), ("H", maximum_filter)):
        for j, i in zip(*np.where(f(s, n, mode="nearest") == s)):
            if 3 < j < len(lat) - 4 and 3 < i < len(lon) - 4:
                centers.append([kind, round(float(lat[j]), 2), round(float(lon[i]), 2), round(float(s[j, i]))])
    return lines, centers


# ---------- frame files ----------

def write_hour(folder, h, f, grid, wgrid):
    """Wind file first: the page treats an hour as available once its .bin exists."""
    if f.get("wind"):
        w = {**f["wind"], **front_fields(f["wind"], wgrid)}
        pack(folder / f"{h:03d}.wnd", dict(
            h=h, fronts=contour(w["fgn"], wgrid, (1, 2, 4, 8, 16, 32)), zero=contour(w["t85"], wgrid, (0,))), WIND, w, wgrid)
    lines, centers = pressure_shapes(f["msl"], grid)
    pack(folder / f"{h:03d}.bin", dict(h=h, lines=lines, centers=centers), PACK, f, grid)


def pack(path, head, spec, fields, grid):
    head = json.dumps({**head, "fields": [[k, *spec[k]] for k in spec]}, separators=(",", ":")).encode()
    head += b" " * (len(head) % 2)
    planes = []
    for k, (scale, off) in spec.items():
        q = np.where(np.isfinite(fields[k]), np.clip(np.round((fields[k] - off) / scale), -32000, 32000), NODATA)
        q = q.astype("<i2")
        # store differences along each row: compresses far better
        planes.append(np.diff(q, axis=1, prepend=np.zeros((grid.ny, 1), "<i2")).astype("<i2").tobytes())
    tmp = path.with_suffix(".tmp")
    tmp.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(planes), 7))
    tmp.replace(path)


def read_plane(path, name, grid):
    raw = gzip.decompress(path.read_bytes())
    n = struct.unpack("<I", raw[:4])[0]
    k = list(PACK).index(name)
    size = grid.nx * grid.ny
    d = np.frombuffer(raw, "<i2", size, 4 + n + 2 * size * k).reshape(grid.ny, grid.nx)
    return np.cumsum(d, axis=1, dtype="<i2") * PACK[name][0] + PACK[name][1]


def fetch_whole(name, path):
    return download(name, path, 200).content


def load_cmc(name, run, h, grid, wgrid):
    get = lambda var, g=grid: to_grid(fetch_whole(name, MODELS[name]["path"](run, h, var)), g)
    zero = np.zeros((grid.ny, grid.nx))
    out = dict(msl=get("Pressure_MSL")[0] / 100, t2m=get("AirTemp_AGL-2m")[0] - 273.15,
               pcp=zero, snw=zero, frz=zero, slt=zero, ice=zero)
    if h:
        for k, var in dict(pcp="Precip", snw="Snow", frz="FreezingRain", slt="IcePellets").items():
            out[k] = to_mm(*get(f"{var}-Accum_Sfc"), name)
    try:
        w = {k: get(var, wgrid)[0] for k, var in dict(
            u10="WindU_AGL-10m", v10="WindV_AGL-10m", u85="WindU_IsbL-0850", v85="WindV_IsbL-0850",
            t85="AirTemp_IsbL-0850").items()}
        w["t85"] = w["t85"] - 273.15
        out["wind"] = w
    except NotReady:
        print(f"    {name} hour {h}: wind files missing")
    return out


def load_wind(name, run, h, wgrid, url, recs, path):
    """10 m and 850 mb wind, 850 mb temperature. Returns None if they are not published."""
    m, js = MODELS[name], MODELS[name]["index"] == "json"
    if "upper_path" in m or path == "fine_path":  # 850 mb is in another file
        try:
            uurl, urecs = get_index(name, run, h, "upper_path" if "upper_path" in m else "path")
        except NotReady:
            if datetime.now(timezone.utc) - run < timedelta(hours=9):
                raise  # probably still being published
            uurl, urecs = url, []
    else:
        uurl, urecs = url, recs
    ten, up = ("", "850 mb") if js else ("10 m above ground", "850 mb")
    want = dict(u10=(url, recs, "10u" if js else "UGRD", ten), v10=(url, recs, "10v" if js else "VGRD", ten),
                u85=(uurl, urecs, "u" if js else "UGRD", up), v85=(uurl, urecs, "v" if js else "VGRD", up),
                t85=(uurl, urecs, "t" if js else "TMP", up))
    got = {k: (u, pick(r, var, lev)) for k, (u, r, var, lev) in want.items()}
    missing = [k for k, (_, rec) in got.items() if rec is None]
    if missing or got["u10"][1]["start"] == got["v10"][1]["start"]:
        print(f"    {name} hour {h}: wind map skipped, no {missing or 'separate u/v records'}")
        return None
    w = {}
    for a, b in (("u10", "v10"), ("u85", "v85")):
        bu, bv = fetch_field(name, *got[a]), fetch_field(name, *got[b])
        w[a], w[b] = to_earth(to_grid(bu, wgrid)[0], to_grid(bv, wgrid)[0], bu, wgrid)
    w["t85"] = to_grid(fetch_field(name, *got["t85"]), wgrid)[0] - 273.15
    return w


def load_hour(name, run, h, grid, path="path", wgrid=None):
    if MODELS[name]["index"] == "files":
        return load_cmc(name, run, h, grid, wgrid or grid)
    url, recs = get_index(name, run, h, path)
    want = choose(name, recs, h)
    out = {}
    flags = {}
    for k, rec in want.items():
        if k in ("ptype", "frzr", "sleet"):
            if rec is None:  # the map still works, icy precip just shows as rain or snow
                print(f"    {name} hour {h}: no {k} field")
                continue
            buf = fetch_field(name, url, rec)
            if k == "ptype":  # WMO codes: 3 freezing rain, 12 freezing drizzle, 8 ice pellets
                flags["frzr"] = to_grid(buf, grid, lambda v: np.isin(np.round(v), (3, 12)) * 1.0)[0]
                flags["sleet"] = to_grid(buf, grid, lambda v: (np.round(v) == 8) * 1.0)[0]
            else:
                flags[k] = to_grid(buf, grid, np.nan_to_num)[0]
            continue
        v, units = to_grid(fetch_field(name, url, rec), grid)
        out[k] = v / 100 if k == "msl" else v - 273.15 if k == "t2m" else v if k == "csnow" else to_mm(v, units, name)
    zero = np.zeros((grid.ny, grid.nx))
    out["ice"] = np.where(flags.get("frzr", zero) >= 0.5, 1, np.where(flags.get("sleet", zero) >= 0.5, 2, 0))
    if wgrid is not None:
        out["wind"] = load_wind(name, run, h, wgrid, url, recs, path)
    if h == 0:
        out["pcp"] = out["snw"] = zero
        out.setdefault("csnow", zero)
    return out


def upgrade_run(name, run, grid, wgrid, args, deadline):
    """Switch a run to the higher-resolution files once all of them are published.
    Built in a side folder and swapped in whole, so a run never mixes resolutions.
    Returns the number of new frames, or None if the normal files should be used."""
    m = MODELS[name]
    rid = run.strftime("%Y%m%d%H")
    folder = DATA / name / rid
    if (folder / "fine").exists():
        return 0
    hours = [h for h in m["hours"](run.hour) if h <= args.max_hour]
    try:
        get_index(name, run, hours[-1], "fine_path")
    except (NotReady, RuntimeError):  # not published, or servers down: use the normal files
        return None
    side = DATA / "_fine" / rid  # kept between updates, so an interrupted run continues
    side.mkdir(parents=True, exist_ok=True)
    todo = [h for h in hours if not (side / f"{h:03d}.bin").exists()]
    try:
        with ThreadPoolExecutor(4) as pool:
            for k in range(0, len(todo), 4):
                if time.time() > deadline:
                    print(f"  {name} {rid}: time limit reached during {m['fine_res']}, will continue next time")
                    return None
                jobs = [(h, pool.submit(load_hour, name, run, h, grid, "fine_path", wgrid)) for h in todo[k:k + 4]]
                for h, job in jobs:
                    f = job.result()
                    f["snw"] = np.minimum(f["snw"], f["pcp"])
                    write_hour(side, h, f, grid, wgrid)
        (side / "fine").write_text(m["fine_res"])
        shutil.rmtree(folder, ignore_errors=True)
        folder.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(side, folder)
    except Exception as e:
        print(f"  {name} {rid}: {m['fine_res']} FAILED, using {m['res']}: {type(e).__name__}: {e}")
        return None
    print(f"  {name} {rid}: +{len(hours)} hours at {m['fine_res']}, complete")
    return len(hours)


def update_run(name, run, grid, wgrid, args, deadline):
    """Fetch whatever hours of this run are missing. Returns number of new frames."""
    m = MODELS[name]
    rid = run.strftime("%Y%m%d%H")
    folder = DATA / name / rid
    hours = [h for h in m["hours"](run.hour) if h <= args.max_hour]
    have = {int(p.stem) for p in folder.glob("*.bin")}
    todo = [h for h in hours if h not in have]
    if not todo:
        return 0
    prev = None  # previous hour's fields, needed for GFS snow and CMC precip type
    if m["index"] == "files" and have:
        prev = load_hour(name, run, hours[hours.index(todo[0]) - 1], grid)
    if m["snow"] == "csnow" and have:
        last = hours[hours.index(todo[0]) - 1]
        prev = dict(pcp=read_plane(folder / f"{last:03d}.bin", "pcp", grid),
                    snw=read_plane(folder / f"{last:03d}.bin", "snw", grid),
                    csnow=load_hour(name, run, last, grid)["csnow"])
    new = 0
    with ThreadPoolExecutor(6) as pool:
        for k in range(0, len(todo), 6):
            if time.time() > deadline:
                print(f"  {name} {rid}: time limit reached, will continue next time")
                return new
            jobs = [(h, pool.submit(load_hour, name, run, h, grid, "path", wgrid)) for h in todo[k:k + 6]]
            for h, job in jobs:
                try:
                    f = job.result()
                except NotReady:
                    print(f"  {name} {rid}: +{new} hours, hour {h} not available yet")
                    return new
                if m["snow"] == "csnow" and h:
                    step = np.maximum(f["pcp"] - prev["pcp"], 0)
                    f["snw"] = prev["snw"] + step * np.clip((prev["csnow"] + f["csnow"]) / 2, 0, 1)
                if m["index"] == "files" and h:  # icy where it makes up a quarter of the step's precip
                    step = np.maximum(f["pcp"] - prev["pcp"], 0)
                    icy = lambda k: (f[k] - prev[k] >= 0.1) & (f[k] - prev[k] >= 0.25 * step)
                    f["ice"] = np.where(icy("frz"), 1, np.where(icy("slt"), 2, 0))
                f["snw"] = np.minimum(f["snw"], f["pcp"])
                folder.mkdir(parents=True, exist_ok=True)
                write_hour(folder, h, f, grid, wgrid)
                prev = f
                new += 1
    print(f"  {name} {rid}: +{new} hours, complete")
    return new


def stored_mb():
    return sum(p.stat().st_size for p in DATA.rglob("*.*") if p.is_file()) / 1e6


def trim():
    """Drop the oldest runs (always keeping each model's newest) to stay under MAX_MB."""
    size = {d: sum(p.stat().st_size for p in d.glob("*.*")) / 1e6 for d in DATA.glob("*/*") if d.is_dir()}
    newest = {max(ds) for n in MODELS if (ds := [d for d in size if d.parent.name == n])}
    for d in sorted(size.keys() - newest, key=lambda d: d.name):
        if sum(size.values()) <= MAX_MB:
            break
        print(f"  over {MAX_MB} MB: removing {d.parent.name} {d.name}")
        shutil.rmtree(d)
        del size[d]


def check_layout():
    """Delete a model's stored runs if its grid or the file layout has changed."""
    want = {n: f"{FORMAT} {m['dx']} {REGION}" for n, m in MODELS.items()}
    mark, old = DATA / "format.json", DATA / "format.txt"
    have = json.loads(mark.read_text()) if mark.exists() else {}
    if old.exists():  # first version of this check; only ECMWF's grid changed since
        if old.read_text() == FORMAT:
            have = {n: w for n, w in want.items() if n != "ecmwf"}
        old.unlink()
    for n in MODELS:
        if have.get(n) != want[n] and (DATA / n).exists():
            print(f"{n}: grid or file layout changed, downloading its runs again")
            shutil.rmtree(DATA / n)
    DATA.mkdir(parents=True, exist_ok=True)
    mark.write_text(json.dumps(want))


def runs_wanted(name, now):
    """Run times to look for, newest first. One extra, in case the newest is not out yet."""
    m = MODELS[name]
    step = m.get("every", 6)
    first = now.replace(hour=now.hour // step * step, minute=0, second=0, microsecond=0)
    out = {first - timedelta(hours=step * k) for k in range(m["keep"] + 1)}
    out |= {now.replace(minute=0, second=0, microsecond=0) - timedelta(hours=k) for k in range(m.get("hourly", 0))}
    return sorted((r for r in out if now - r >= timedelta(hours=m.get("delay", 0))), reverse=True)


def prune(now):
    """Delete runs past their keep limit."""
    for name, m in MODELS.items():
        dirs = sorted((d for d in (DATA / name).glob("*") if d.is_dir()), reverse=True)
        between = [d for d in dirs if "hourly" in m and int(d.name[8:]) % 6]
        old = [d for d in dirs if d not in between][m["keep"]:]
        cutoff = f"{now - timedelta(hours=m.get('hourly', 0)):%Y%m%d%H}"
        for d in old + [d for d in between if d.name <= cutoff]:
            shutil.rmtree(d)


def write_manifest(grids, wgrids):
    models = {}
    for name, m in MODELS.items():
        runs = []
        for d in sorted((DATA / name).glob("*"), reverse=True):
            hrs = sorted(int(p.stem) for p in d.glob("*.bin"))
            if hrs:
                res = m.get("fine_res" if (d / "fine").exists() else "res", "")
                runs.append(dict(id=d.name, hours=hrs, last=m["hours"](int(d.name[8:]))[-1], res=res))
        if runs:
            models[name] = dict(label=m["label"], detail=m["detail"], grid=grids[name].meta(), wgrid=wgrids[name].meta(), runs=runs)
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "manifest.json").write_text(json.dumps(
        dict(updated=datetime.now(timezone.utc).isoformat(timespec="seconds"), models=models)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default=",".join(MODELS))
    ap.add_argument("--max-hour", type=int, default=999)
    ap.add_argument("--runs", type=int, default=99, help="limit how many recent runs to fetch")
    ap.add_argument("--minutes", type=float, default=40, help="stop downloading after this long")
    ap.add_argument("--now", help="pretend it is this UTC time, YYYYMMDDHH (for testing)")
    args = ap.parse_args()
    deadline = time.time() + args.minutes * 60
    now = (datetime.strptime(args.now, "%Y%m%d%H").replace(tzinfo=timezone.utc) if args.now
           else datetime.now(timezone.utc))
    names = args.models.split(",")
    grids = {n: Grid(m["dx"]) for n, m in MODELS.items()}
    wgrids = {n: Grid(max(m["dx"], 0.07)) for n, m in MODELS.items()}
    new, failed = 0, []
    check_layout()
    # newest run of every model first, then work backwards through older runs
    wanted = {n: runs_wanted(n, now)[: args.runs] for n in names}
    for back in range(max(map(len, wanted.values()))):
        for n in names:
            if back >= len(wanted[n]) or time.time() > deadline:
                continue
            run = wanted[n][back]
            if back and not (DATA / n / f"{run:%Y%m%d%H}").exists() and stored_mb() > MAX_MB * 0.85:
                continue  # nearly full: do not fetch old runs that trim() would delete again
            try:
                got = upgrade_run(n, run, grids[n], wgrids[n], args, deadline) if "fine_path" in MODELS[n] else None
                new += update_run(n, run, grids[n], wgrids[n], args, deadline) if got is None else got
            except Exception as e:  # one broken model must not stop the others
                failed.append(n)
                print(f"  {n} {run:%Y%m%d%H}: FAILED: {type(e).__name__}: {e}")
    try:
        def page(url):
            r = http.get(url, timeout=20, headers={"User-Agent": "Mozilla/5.0 (compatible; northeast-forecast-models; +https://github.com/AK20067/Weather)"})
            r.raise_for_status()
            return r.text
        new += update_webcams(DATA, page)  # counts as new, so changed links get published
    except Exception as e:  # never let a camera problem stop the forecasts
        print(f"webcams: skipped ({type(e).__name__}: {e})")
    prune(now)
    for d in (DATA / "_fine").glob("*"):  # leftovers from runs that are gone or finished
        if (DATA / "ecmwf" / d.name / "fine").exists() or not (DATA / "ecmwf" / d.name).exists():
            shutil.rmtree(d)
    trim()
    write_manifest(grids, wgrids)
    size = stored_mb()
    print(f"{new} new hours, {size:.0f} MB stored" + (f"; problems with: {sorted(set(failed))}" if failed else ""))
    if out := os.environ.get("GITHUB_OUTPUT"):
        with open(out, "a") as f:
            f.write(f"new={new}\n")
    if failed and not new:
        sys.exit(1)


if __name__ == "__main__":
    main()

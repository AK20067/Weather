"""Make synthetic GRIB2 files + indexes for a made-up coastal storm, laid out like
the real servers, so the pipeline can be tested offline. NOT real weather."""
import json, sys
from datetime import datetime, timedelta
from pathlib import Path
import eccodes as ec, numpy as np
from pyproj import Proj
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from models import MODELS

T0 = datetime(2026, 12, 28, 0)  # storm clock

def storm(lon, lat, t, shift):
    """t = hours since T0. Returns msl Pa, t2m K, precip mm/h, snow fraction."""
    s = t - 40
    clon, clat = -73.5 + 0.17 * s + shift, 39.6 + 0.10 * s
    dx, dy = (lon - clon) * np.cos(np.radians(lat)), lat - clat
    r2 = dx**2 + dy**2
    amp = 34 * np.exp(-(s / 38.0) ** 2) + 4
    msl = 1019 - amp * np.exp(-r2 / 22) + 7 * np.exp(-((lon + 79) ** 2 + (lat - 47) ** 2) / 40)
    diurnal = 3 * np.sin(2 * np.pi * (t - 13) / 24)
    t2 = 4.5 - 1.55 * (lat - 40.5) + 7 * np.tanh(dx / 2.5) * np.exp(-r2 / 40) + diurnal + 1.2 * np.sin(lon * 2.1) * np.cos(lat * 2.7)
    band = np.exp(-((np.sqrt(r2) - 2.2) / 1.5) ** 2) * (0.55 + 0.45 * np.tanh((dy - .4 * dx) / 1.2))
    rate = 2.6 * band * np.exp(-(s / 30.0) ** 2) * (1 + .3 * np.sin(5 * lon + lat * 3) * np.cos(4 * lat))
    frac = 1 / (1 + np.exp((t2 - 1.0) / .5))
    return msl * 100, t2 + 273.15, np.maximum(rate, 0), frac

def message(vals, grid, bits=14, short=None):
    g = ec.codes_grib_new_from_samples("regular_ll_sfc_grib2")
    for k, v in grid.items(): ec.codes_set(g, k, v)
    if short: ec.codes_set(g, "shortName", short)
    ec.codes_set(g, "bitsPerValue", bits)
    ec.codes_set_values(g, vals.ravel().astype(float))
    b = ec.codes_get_message(g); ec.codes_release(g); return b

def ll(lon1):
    lon = (lon1 + np.arange(1440) * .25); lat = 90 - np.arange(721) * .25
    g = dict(gridType="regular_ll", Ni=1440, Nj=721, latitudeOfFirstGridPointInDegrees=90, latitudeOfLastGridPointInDegrees=-90,
             longitudeOfFirstGridPointInDegrees=lon1, longitudeOfLastGridPointInDegrees=(lon1 + 359.75) % 360,
             iDirectionIncrementInDegrees=.25, jDirectionIncrementInDegrees=.25, jScansPositively=0)
    L, A = np.meshgrid((lon + 180) % 360 - 180, lat); return g, L, A

def lcc():
    g = dict(gridType="lambert", shapeOfTheEarth=6, Nx=1799, Ny=1059, latitudeOfFirstGridPointInDegrees=21.138123,
             longitudeOfFirstGridPointInDegrees=237.280472, LaDInDegrees=38.5, LoVInDegrees=262.5, DxInMetres=3000, DyInMetres=3000,
             Latin1InDegrees=38.5, Latin2InDegrees=38.5, iScansNegatively=0, jScansPositively=1)
    p = Proj(proj="lcc", lat_1=38.5, lat_2=38.5, lat_0=38.5, lon_0=262.5, R=6371229)
    x0, y0 = p(237.280472, 21.138123)
    L, A = p(*np.meshgrid(x0 + np.arange(1799) * 3000, y0 + np.arange(1059) * 3000), inverse=True); return g, L, A

def span(a, b):
    return f"{a//24}-{b//24} day" if b % 24 == 0 and a % 24 == 0 else f"{a}-{b} hour"

def build(root, runs, maxh):
    grids = dict(gfs=ll(0), ecmwf=ll(180), hrrr=lcc()); grids["rrfs"] = grids["hrrr"]
    for name, m in MODELS.items():
        g, L, A = grids[name]
        box = (L > -83) & (L < -63) & (A > 36) & (A < 50)
        for n, run in enumerate(runs):
            off = (run - T0).total_seconds() / 3600
            shift = dict(gfs=.5, ecmwf=-.2, hrrr=0, rrfs=.2)[name] + .35 * n
            tot = np.zeros_like(L); sn = np.zeros_like(L); prevh = 0
            for h in [x for x in m["hours"](run.hour) if x <= maxh]:
                for k in range(prevh + 1, h + 1):
                    _, _, r, f = storm(L, A, off + k - .5, shift); tot += r * box; sn += r * f * box
                msl, t2, r, f = storm(L, A, off + h, shift)
                path = Path(root) / name / m["path"](run, h); path.parent.mkdir(parents=True, exist_ok=True)
                rec = []; fc = f"{h} hour fcst" if h else "anl"; ac = span(0, h) + " acc fcst"
                if name == "ecmwf":
                    rec = [("msl", msl), ("2t", t2)] + ([("tp", tot / 1000), ("sf", sn / 1000)] if h else [])
                    out, idx = b"", []
                    for s, v in rec:
                        b = message(v, g, short=s); idx.append(json.dumps({"param": s, "levtype": "sfc", "_offset": len(out), "_length": len(b)})); out += b
                    path.write_bytes(out); path.with_suffix(".index").write_text("\n".join(idx))
                else:
                    rec = [(m["msl"], "mean sea level", fc, msl), ("TMP", "surface", fc, t2 + 9), ("TMP", "2 m above ground", fc, t2)]
                    if h:  # decoys first: last-bucket accumulations, snow on the ground
                        rec += [("WEASD", "surface", fc, sn + 99)]
                        if h > 1: rec += [("APCP", "surface", f"{prevh}-{h} hour acc fcst", tot * 0 + 77)]
                        rec += [("APCP", "surface", ac, tot)]
                        if m["snow"] == "total": rec += [(m["snow_name"], "surface", ac, sn)]
                    if m["snow"] == "csnow": rec += [("CSNOW", "surface", f"0-{h} hour ave fcst", f * 0)] * bool(h) + [("CSNOW", "surface", fc, (f > .5) * 1.)]
                    out, idx = b"", []
                    for i, (v, l, t, a) in enumerate(rec, 1):
                        idx.append(f"{i}:{len(out)}:d={run:%Y%m%d%H}:{v}:{l}:{t}:"); out += message(a, g)
                    path.write_bytes(out); Path(str(path) + ".idx").write_text("\n".join(idx) + "\n")
                prevh = h
        print("made", name, flush=True)

if __name__ == "__main__":
    build(sys.argv[1], [T0 + timedelta(hours=12), T0 + timedelta(hours=6)], int(sys.argv[2]))

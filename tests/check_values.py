"""Compare pipeline output with the formula that generated the synthetic data."""
import sys; from pathlib import Path; from datetime import datetime
import numpy as np
R = Path(__file__).resolve().parent.parent; sys.path[:0] = [str(R/"scripts"), str(R/"tests")]
import update as u; from fake_server_data import storm, T0
rid = datetime(2026,12,28,12); off = 12
for name, sh in dict(gfs=.5, ecmwf=-.2, hrrr=0, rrfs=.2).items():
    g = u.Grid(u.MODELS[name]["dx"]); f = u.DATA/name/"2026122812"/"036.bin"; L, A = np.meshgrid(g.lon, g.lat)
    tot = sn = 0
    for k in range(1, 37):
        _, _, r, fr = storm(L, A, off+k-.5, sh); tot = tot+r; sn = sn+r*fr
    m, t, _, _ = storm(L, A, off+36, sh)
    e = {k: np.abs(u.read_plane(f, k, g)-v) for k, v in dict(msl=m/100, t2m=t-273.15, pcp=tot, snw=sn).items()}
    print(name, {k: f"mean {v.mean():.3f} max {v.max():.2f}" for k, v in e.items()}, f"peak snow liquid {sn.max():.0f} mm")

"""Model settings. Most things you would want to change live in this file."""
from datetime import datetime

# Map area: west, east, south, north. Must stay inside the HRRR/RRFS grid, whose
# eastern edge cuts through the ocean near 66 W, 38 N. The updater reports an error
# if you go past it.
REGION = (-83.0, -66.0, 38.4, 47.8)

# GitHub Pages sites may be up to 1 GB. Oldest runs are dropped beyond this many MB.
MAX_MB = 850


def steps(*parts):
    """steps((0, 144, 3), (150, 360, 6)) -> [0, 3, ... 144, 150, ... 360]"""
    out = []
    for a, b, s in parts:
        out += range(a, b + 1, s)
    return out


def ymdh(t: datetime):
    return t.strftime("%Y%m%d"), t.strftime("%H")


def gfs_path(t, h):
    d, c = ymdh(t)
    return f"gfs.{d}/{c}/atmos/gfs.t{c}z.pgrb2.0p25.f{h:03d}"


def hrrr_path(t, h):
    d, c = ymdh(t)
    return f"hrrr.{d}/conus/hrrr.t{c}z.wrfsfcf{h:02d}.grib2"


def rrfs_path(t, h):
    d, c = ymdh(t)
    return f"rrfs.{d}/{c}/rrfs.t{c}z.2dfld.3km.f{h:03d}.conus.grib2"


def ecmwf_path(t, h):
    # Since IFS cycle 50r1 (May 2026) all four cycles use the "oper" stream.
    d, c = ymdh(t)
    return f"{d}/{c}z/ifs/0p25/oper/{d}{c}0000-{h}h-oper-fc.grib2"


def ecmwf_fine_path(t, h):
    # 0.1 degree, published about 2 hours after 0.25; surface fields have their own file
    d, c = ymdh(t)
    return f"{d}/{c}z/ifs/0p1/oper/{d}{c}0000-{h}h-oper-fc-sfc.grib2"


def rrfs_upper_path(t, h):
    # pressure levels (850 mb) are in a different file from the surface fields
    d, c = ymdh(t)
    return f"rrfs.{d}/{c}/rrfs.t{c}z.prslev.3km.f{h:03d}.conus.grib2"


def cmc_path(t, h, var):
    # Canada's GDPS publishes one small file per field
    d, c = ymdh(t)
    return f"{d}/WXO-DD/model_gdps/15km/{c}/{h:03d}/{d}T{c}Z_MSC_GDPS_{var}_LatLon0.15_PT{h:03d}H.grib2"


# snow:  "total" = the model reports run-total snow liquid directly
#        "csnow" = precip in each step x fraction of the step flagged as snow
# fine_path: optional higher-resolution files; a run is switched over once all are published
# every: hours between runs (default 6); delay: hours after the run time before it is complete
# upper_path: file holding 850 mb fields, if different
# hourly: also fetch the runs between 00/06/12/18 UTC, and keep them for this many hours
# keep:  number of runs stored on the site
# dx:    output grid spacing in degrees of longitude
MODELS = {
    "gfs": dict(
        label="GFS", detail="0.25°, to 16 days", index="idx", dx=0.125, keep=8,
        hours=lambda c: steps((0, 240, 3), (246, 384, 6)), path=gfs_path,
        bases=["https://noaa-gfs-bdp-pds.s3.amazonaws.com",
               "https://nomads.ncep.noaa.gov/pub/data/nccf/com/gfs/prod"],
        msl="PRMSL", snow="csnow"),
    "ecmwf": dict(
        label="ECMWF", detail="0.1° (newest run may be 0.25°), to 15 days", index="json", dx=0.07, keep=8,
        hours=lambda c: steps((0, 144, 3), (150, 360, 6)) if c in (0, 12) else steps((0, 144, 3)),
        path=ecmwf_path, res="0.25°", fine_path=ecmwf_fine_path, fine_res="0.1°",
        bases=["https://storage.googleapis.com/ecmwf-open-data",
               "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com",
               "https://data.ecmwf.int/forecasts"],
        msl="msl", snow="total", snow_name="sf"),
    "cmc": dict(
        label="CMC", detail="GDPS, 15 km, to 10 days", index="files", dx=0.1, keep=4, every=12, delay=5.25,
        hours=lambda c: steps((0, 240, 3)), path=cmc_path,
        bases=["https://dd.weather.gc.ca", "https://dd.meteo.gc.ca"], snow="total"),
    "hrrr": dict(
        label="HRRR", detail="3 km, major runs to 48 hours, hourly runs to 18", index="idx", dx=0.035, keep=6,
        hourly=12, hours=lambda c: steps((0, 48 if c % 6 == 0 else 18, 1)), path=hrrr_path,
        bases=["https://noaa-hrrr-bdp-pds.s3.amazonaws.com",
               "https://nomads.ncep.noaa.gov/pub/data/nccf/com/hrrr/prod"],
        msl="MSLMA", snow="total", snow_name="WEASD"),
    "rrfs": dict(
        label="RRFS", detail="3 km, to 84 hours", index="idx", dx=0.035, keep=4,
        hours=lambda c: steps((0, 84, 1)), path=rrfs_path, upper_path=rrfs_upper_path,
        bases=["https://noaa-rrfs-ops-pds.s3.amazonaws.com",
               "https://nomads.ncep.noaa.gov/pub/data/nccf/com/rrfs/prod"],
        msl="MSLET", snow="total", snow_name="TSNOWP"),
}

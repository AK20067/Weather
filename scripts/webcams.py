"""Keep webcam links current.

YouTube gives a live stream a new address every time it restarts, so fixed links go
dead. This reads Mount Washington Observatory's public camera pages every few hours
and saves the current YouTube ids for the Webcams tab.
"""
import json, re, time

SITE = "https://mountwashington.org/weather-cams/"
PAGES = {
    "bretton": "view-from-bretton-woods", "deck": "observation-deck-weather-camera", "tower": "tower-weather-camera",
    "cogup": "cog-waumbek-station-upthetracks",
    "cogdown": "waumbek-station-cam", "cannon": "cannon-mountain-weather-cam", "cranmore": "cranmore-mountain-mesiter-cam",
}
EVERY = 3 * 3600  # seconds between checks


def find_ids(html):
    yt = re.search(r"youtube(?:-nocookie)?\.com/embed/([\w-]{11})", html)
    return {"yt": yt[1]} if yt else {}


def update_webcams(folder, get):
    """get(url) -> page text. Returns True if any link changed."""
    path = folder / "webcams.json"
    old = json.loads(path.read_text()) if path.exists() else {"checked": 0, "cams": {}}
    if time.time() - old["checked"] < EVERY:
        return False
    cams, missed = {k: v for k, v in old["cams"].items() if k in PAGES}, []
    for name, slug in PAGES.items():
        try:
            ids = find_ids(get(f"{SITE}{slug}/"))
        except Exception as e:
            missed.append(f"{name} ({type(e).__name__})")
            continue
        if ids:
            cams[name] = ids
        else:
            missed.append(f"{name} (no video on page)")
    path.write_text(json.dumps({"checked": int(time.time()), "cams": cams}))
    changed = cams != old["cams"]
    print(f"webcams: {len(PAGES) - len(missed)} of {len(PAGES)} pages read" + (", links changed" if changed else "")
          + (f"; kept old links for: {', '.join(missed)}" if missed else ""))
    return changed

# Northeast Forecast Models

Interactive maps of GFS, ECMWF, CMC, HRRR and RRFS forecasts, updated hourly by GitHub Actions and hosted on GitHub Pages.

## Setup

1. Create a new **public** repository on GitHub. Leave it empty. (Public repositories get free Actions minutes.)
2. In the repository: **Settings > Pages > Source: GitHub Actions**. Do this before uploading, or the first deploy fails.
3. **Add file > Upload files**. Drag in everything from the unzipped folder and commit to `main`.
4. Check that `.github/workflows/update.yml` arrived. Computers hide folders starting with a dot, so it is easy to miss. If it is missing: **Add file > Create new file**, type `.github/workflows/update.yml` as the name, and paste in the contents of `update-workflow-copy.txt`.
5. Open the **Actions** tab and watch "Update weather maps". When it finishes, the site address is shown on the run's page and under Settings > Pages.

The first run downloads several past runs of every model. It stops at 40 minutes and continues in the next hourly update if needed.

## Views

- **Models:** the forecast maps below.
- **Radar:** NWS NEXRAD base reflectivity, one site or all of the Northeast, looped over the past 1, 3 or 6 hours. Tiles and scan times come from Iowa Environmental Mesonet and load directly in the browser.
- **Satellite:** GOES-19 Northeast pictures from NOAA/NESDIS/STAR, also loaded directly. `site/live.js` holds both.

- **Webcams:** Mount Washington Observatory cameras. YouTube changes a live stream's address when it restarts, so `scripts/webcams.py` re-reads the Observatory's pages every 3 hours and saves the current links.

The site can be added to a phone home screen (`site/manifest.webmanifest`, `site/sw.js`). When changing `sw.js` caching, raise the number in its cache names.

## Using the page

- Arrow left/right: forecast hour. Arrow up/down: newer/older run at the same valid time. Space: play.
- Click the map for values at a point.
- The address bar always links to the current map.

## HRRR runs

HRRR runs every hour. The 00, 06, 12 and 18Z runs go to 48 hours; the ones in between go to 18. The page keeps 6 major runs plus the last 12 hours of hourly runs, lists them separately, and steps through one kind at a time. `hourly=12` in `scripts/models.py` controls this.

## How each product is made

| Product | Method |
|---|---|
| MSLP & precip | Pressure lines every 2 hPa, colored by type: rain, snow, sleet, freezing rain; average precip rate (mm/h) since the previous available hour (1 h for HRRR/RRFS, 3 or 6 h for GFS/ECMWF) |
| MSLP & 10 m wind | Wind speed in mph, barbs in knots |
| 850 mb temp. adv. & FGEN | Advection in °C per hour; Petterssen frontogenesis contours (1, 2, 4, 8... °C per 100 km per 3 h); dashed line is 0 °C. Computed by `update.py` after smoothing every model to about 25 km |
| 24 h precip / snow | Run total now minus run total 24 h earlier |
| Total precip | Run total from the model |
| Snow, 10:1 | Liquid-equivalent snow x 10 |

Precip type: snow where at least half the liquid in the step fell as snow, otherwise rain. Sleet and freezing rain come from the model's own flags at the start or end of the step, so with 3 and 6 h steps brief icing in between can be missed.

ECMWF: a new run appears at 0.25° first and is replaced by the 0.1° version once that is fully published, about 2 hours later. The map title shows which one you are looking at.

Colors are drawn at screen resolution with smooth curves between grid points. That makes edges cleaner; it does not add forecast detail.

Satellite and topo backgrounds are USGS National Map tiles, loaded from USGS when selected. Pins are set by `PINS` at the top of `site/app.js`.

Snow liquid source: ECMWF `sf`, CMC `Snow-Accum`, HRRR accumulated `WEASD`, RRFS `TSNOWP`. GFS has no snow total, so each step's precip is multiplied by the share of the step flagged as snow (average of the snow flag at its start and end). GFS snow is therefore the roughest of the four, mainly near the rain/snow line.

## Changing things

`scripts/models.py`: map area, number of stored runs, forecast hours. `site/app.js` (top): colors, products, cities.

Run locally: `pip install -r requirements.txt`, `python scripts/update.py --models gfs --runs 1 --max-hour 48`, then `python -m http.server -d site` and open http://localhost:8000.

## If it stops updating

- GitHub turns off scheduled workflows in public repositories after 60 days without repository activity. Re-enable it in the Actions tab.
- A model provider may have renamed files or fields. The "Download new model data" log says which model failed and why; the other models keep working.

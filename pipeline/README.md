# Weather suitability and statewide bird observations

This standalone release publishes two independent, timestamped datasets. All Python code uses
the standard library (Python 3.11+); no API key, database or credential is required.

## Collect locally

From the repository root:

```bash
python3 -m unittest discover -s pipeline/tests -v
python3 -u -m pipeline --region US --output pipeline/output/latest.json
python3 -m pipeline.publish
python3 -m pipeline.bird_observations
npm --prefix web ci
npm --prefix web run dev
```

Use the URL printed by Vite. The weather collector generates a manifest, one national overview,
and 51 state-sized snapshots (all 50 states and D.C.). Generated weather data remain under
`pipeline/output/` until the publisher validates and copies only referenced JSON files to
`web/public/data/ecology/`. A missing file or rejected payload preserves the previous public
manifest. Raw provider responses, collection caches, credentials and individual sightings are
not published. The weather collector no longer calls eBird or the tick-record API, and the
historical radar-adjusted model and collector are not part of this release.

The separate bird command writes `web/public/data/bird-observations.json` atomically.
It makes no weather requests and changes no model value. Both pipelines can be run separately.
The generated public assets are ignored by Git, not source code. GitHub Pages receives them
from a successful scheduled or manual collection, without exposing secrets.

## Weather model

Open-Meteo supplies hourly forecasts at the same reference sampling policy for every
state and D.C. A uniform **150 km** reference lattice currently yields **501 samples**
using the bundled boundaries, including fallback points for missed islands and small land
components. It retains the HackRPI weather-only experimental formula.
Weather reference values are not field measurements or probabilities of tick survival,
occurrence, bite or disease.

For an hour, `clip(x)` bounds x to [0,1]:

```text
temperature_factor = min(clip((soil_temperature_c - 7) / 8), clip((35 - soil_temperature_c) / 10))
humidity_factor = clip((relative_humidity_percent - 60) / 22)
vpd_factor = clip((1.2 - vapour_pressure_deficit_kpa) / 1.2)
moisture_factor = clip(soil_moisture_fraction / 0.3)
questing_suitability = temperature_factor × humidity_factor × vpd_factor × moisture_factor
```

The daily sample value is the maximum hourly suitability from at least 18 distinct valid
UTC hours; 100 times that value is the 0–100 index. The map summarizes eligible reference
samples by state. A zero is a calculated value; null means insufficient/missing inputs,
not a zero-risk prediction. The coefficients are an unvalidated heuristic for exploratory
tick questing suitability. The model does not estimate abundance, health risk or infection.
Rain and low clouds inform a separate, experimental weather-only stopover proxy, not
observed bird landings. These inputs never adjust the weather suitability score.

The weather date window is pinned at run start. It supports seven explicit UTC days;
days 4–7 are lower-confidence outlooks. Source freshness is 12 hours after the oldest
underlying retrieval (caches do not reset timestamps). Delayed or failed updates may be
stale and should be labeled as such. Snapshot point values represent the provider model,
not trail or county precision. No individual bird/tick records, measured migration
density or bird-adjustment score is admitted to the public weather publisher.

**Weather budget.** [Open-Meteo API](https://open-meteo.com/en/docs), CC BY 4.0,
[free service terms](https://open-meteo.com/en/terms) for noncommercial use.
Ten variables include air temperature, humidity, soil temperature at 6 cm,
soil moisture at 1–3 cm, VPD, precipitation, clouds, wind and day/night.
Requests are paced below 600 location-quota units/minute and batched at most 64 locations.
A full 150 km refresh uses about 501 location units; two planned daily runs use about
1,002, below the published 10,000/day free-service limit. At most one transient retry
adds up to 64 extra location units per run. Requests are paced at no more than four
locations per second (~240/min). Transport failures and HTTP 500/502/503/504 receive
one delayed retry across the full run; throttling (429), other HTTP errors, and
invalid response contracts fail without retries. Manual requests also count;
actual limits are subject to the provider. A weather grid response must match requested
units/hours and be within 25 km of the reference point. A failed refresh never replaces
the previous snapshot. Shared use of the service outside this project is not controlled
by the collector.

For a small local check, e.g. a single state:

```bash
python3 -u -m pipeline --region US-NY --forecast-days 1 --output pipeline/output/new-york.json
```

The single-state output is diagnostic and is not a national atlas. To change sampling
spacing for local experiments, pass `--grid-spacing-km` (25–250). Do not schedule finer
national grids without recalculating rate budgets. The inherited cache recovery utility
is not used by the release workflow; automatic deployment fails closed on a weather
failure rather than publishing spatially predicted gaps.

## Statewide bird observation counts

Source: [iNaturalist](https://www.inaturalist.org/), [API documentation](https://api.inaturalist.org/v1/docs/),
[recommended API practices](https://www.inaturalist.org/pages/api+recommended+practices).
Use the provider's standard state/DC place IDs, Aves (taxon 3), Research Grade, CC0,
and seven complete observation-local calendar dates (a common window ending at the
previous day in the latest U.S. timezone, UTC−10). Each request uses `per_page=0` and
reads only `total_results`; no images, account names, coordinates, record identifiers,
or individual records are retrieved or retained. The 51 place queries are rate-limited
below the requested 60 requests/minute and stop on HTTP 429 or repeated failures.

These are **reported observation records**, not birds counted, abundance, migration
flow, landing locations, or evidence of a bird carrying a tick. The CC0 filter,
observation effort, identification and reporting delays influence counts. State counts
are not corrected for survey effort, population or area; no result establishes absence.
The source timestamp and observation window are distinct; after 24 hours the counts
must be labeled stale. The date window does not change when the user selects a future
weather forecast day.

The sidecar is a small JSON document:

```json
{
  "generated_at": "2026-12-22T12:00:00Z",
  "stale_after": "2026-12-23T12:00:00Z",
  "window_start": "2026-12-15",
  "window_end": "2026-12-21",
  "source": {"name":"iNaturalist","url":"https://www.inaturalist.org/","status":"partial"},
  "states": {
    "US-NY": {"count":null,"status":"unavailable"},
    "US-DC": {"count":0,"status":"available"}
  }
}
```

The snippet illustrates the format only; a successful collection includes all 51
state keys. Actual zero counts and unavailable nulls remain separate. Partial collection
publishes new counts with explicit nulls, never mixes old and new counts; a totally
failed refresh preserves the prior sidecar and its timestamp. BirdCast's seasonal
[Migration Dashboard](https://dashboard.birdcast.org/) is an external reference for
estimated nocturnal overflight, not a data feed used by the calculations. We do not
redistribute radar products or claim to know where birds landed.

## Exit codes and operational safety

Weather CLI: **0** successful, **1** failed (prior snapshot retained).
Weather publisher: **0** successful, **1** rejected or incomplete manifest.
Bird CLI: **0** all 51 state counts available, **2** partial with explicit nulls,
**1** failed (prior sidecar retained). A hosting run must preserve the last successfully
deployed site on any exit 1. On a partial bird success, publish the timestamped data
with explicit gaps. Weather and bird counts are independent; no coefficient uses bird
counts to raise or lower the score.

The [TypeScript contract](contracts.ts) describes the existing weather atlas shape.
`latest.json` references a generation directory with an overview and state snapshots.
The old observation feature arrays exist for compatibility but are always empty in
release data. The browser's state summary should use `questing_suitability` only,
excluding nulls and retaining zero. Details of the state boundary assets and attributions
are in [geography provenance](../web/public/data/README.md).
